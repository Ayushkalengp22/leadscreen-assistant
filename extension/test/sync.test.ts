import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIMITS, DEFAULT_RULES, type Attempt, type Lead } from '@bla/shared';
import { Controller, type PageAdapter, type Store } from '../src/sidepanel/controller';
import { Sync } from '../src/sidepanel/sync';
import type { ScanResult } from '../src/messages';

const lead = (title: string): Lead => ({
  title,
  category: [],
  country: 'USA',
  ageText: '5 mins ago',
  quantityText: '10 Box',
  intent: 'Business Use',
  details: {},
  buyer: { memberSince: null, buys: null, requirements: null },
  contacts: ['mobile'],
});

class MemStore implements Store {
  data = new Map<string, unknown>();
  async get<T>(k: string, f: T) {
    return (this.data.has(k) ? this.data.get(k) : f) as T;
  }
  async set<T>(k: string, v: T) {
    this.data.set(k, v);
  }
}

const page: PageAdapter = {
  async bind() {},
  async scan(): Promise<ScanResult> {
    return { url: 'x', state: 'ok', cards: [{ key: 'a', lead: lead('Imatinib 400mg'), hasButton: true }] };
  },
  async highlight() {},
  async click() {
    return { ok: true };
  },
};

/** A tiny in-memory stand-in for the API. */
function fakeServer(opts: { settings?: { rules: unknown; limits: unknown; version: number }; attempts?: Attempt[]; planExpiresAt?: string | null; down?: boolean } = {}) {
  const calls: { method: string; path: string; body: any }[] = [];
  let settings = opts.settings ?? { rules: DEFAULT_RULES, limits: DEFAULT_LIMITS, version: 0 };
  const user = { name: 'Demo Pharma', email: 'c@example.com', planExpiresAt: opts.planExpiresAt ?? null };
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
    if (opts.down) throw new TypeError('Failed to fetch');
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ method: init.method!, path, body });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
    if (path === '/api/auth/device') return json(201, { deviceToken: 'bla_x', user });
    if (path === '/api/auth/me') return json(200, { user });
    if (path === '/api/settings' && init.method === 'GET') return json(200, settings);
    if (path === '/api/settings' && init.method === 'PUT') {
      if (body.version !== settings.version) return json(409, { error: 'conflict', current: settings });
      settings = { rules: body.rules, limits: body.limits, version: settings.version + 1 };
      return json(200, settings);
    }
    if (path === '/api/sync/attempts') return json(200, opts.attempts ?? []);
    if (path === '/api/sync/events') return json(200, { ok: true });
    return json(404, { error: 'nope' });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, calls, get settings() {
    return settings;
  } };
}

async function setup(server: ReturnType<typeof fakeServer>) {
  const store = new MemStore();
  const controller = new Controller(page, store, Date.now, () => `id-${Math.random()}`);
  await controller.load();
  const sync = new Sync(controller, store, server.fetchFn);
  await sync.init();
  return { controller, sync, store };
}

afterEach(() => vi.useRealTimers());

describe('Sync', () => {
  it('first connect uploads the extension rules when the server has none', async () => {
    const server = fakeServer();
    const { controller, sync } = await setup(server);
    await controller.saveRules({ ...DEFAULT_RULES, positiveKeywords: ['Imatinib'] });
    await sync.connect('http://api.test/', 'c@example.com', 'pw');
    expect(sync.getState().account?.apiUrl).toBe('http://api.test');
    expect(server.settings.version).toBe(1);
    expect((server.settings.rules as typeof DEFAULT_RULES).positiveKeywords).toEqual(['Imatinib']);
    sync.dispose();
  });

  it('adopts dashboard rules but keeps the run allocation local', async () => {
    const server = fakeServer({
      settings: { rules: { ...DEFAULT_RULES, positiveKeywords: ['Letrozole'] }, limits: { ...DEFAULT_LIMITS, dailyAttemptLimit: 2, sessionAllocation: 9 }, version: 4 },
    });
    const { controller, sync } = await setup(server);
    await controller.saveLimits({ ...DEFAULT_LIMITS, sessionAllocation: 3 });
    await sync.connect('http://api.test', 'c@example.com', 'pw');
    expect(controller.getState().rules.positiveKeywords).toEqual(['Letrozole']);
    expect(controller.getState().limits).toMatchObject({ dailyAttemptLimit: 2, sessionAllocation: 3 });
    sync.dispose();
  });

  it('merges server attempts so the 7-day limit survives a reinstall', async () => {
    const at = Date.now() - 60_000;
    const server = fakeServer({ attempts: [{ id: 'old', fingerprint: 'fp', title: 'Earlier lead', at, status: 'confirmed' }] });
    const { controller, sync } = await setup(server);
    await sync.connect('http://api.test', 'c@example.com', 'pw');
    expect(controller.getState().attempts.map((a) => a.id)).toEqual(['old']);
    sync.dispose();
  });

  it('uploads seen leads and attempts with a heartbeat', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
    const server = fakeServer();
    const { controller, sync } = await setup(server);
    await sync.connect('http://api.test', 'c@example.com', 'pw');
    await controller.saveRules({ ...DEFAULT_RULES, positiveKeywords: ['Imatinib'] });
    await controller.saveLimits({ ...DEFAULT_LIMITS, sessionAllocation: 1 });
    await controller.startCapture();
    await vi.advanceTimersByTimeAsync(3000);

    const events = server.calls.filter((c) => c.path === '/api/sync/events');
    const seen = events.flatMap((e) => e.body.seen);
    const attempts = events.flatMap((e) => e.body.attempts);
    expect(seen.map((s: { title: string }) => s.title)).toContain('Imatinib 400mg');
    expect(attempts.map((a: Attempt) => a.status)).toContain('pending_review');
    expect(events.at(-1)!.body.heartbeat.mode).toBe('awaiting_review');
    expect(sync.getState().pending).toBe(0);
    sync.dispose();
  });

  it('blocks capture when the plan has expired, but preview still works', async () => {
    const server = fakeServer({ planExpiresAt: '2026-12-01T04:30:00Z' });
    const { controller, sync } = await setup(server);
    await sync.connect('http://api.test', 'c@example.com', 'pw');
    await controller.saveLimits({ ...DEFAULT_LIMITS, sessionAllocation: 2 });
    await controller.startCapture();
    expect(controller.getState().mode).toBe('idle');
    expect(controller.getState().message).toMatch(/plan expired/);
    await controller.preview();
    expect(controller.getState().mode).toBe('preview');
    sync.dispose();
  });

  it('keeps working offline and reports it', async () => {
    const server = fakeServer({ down: true });
    const { sync } = await setup(server);
    await sync.connect('http://api.test', 'c@example.com', 'pw');
    expect(sync.getState().account).toBeNull();
    expect(sync.getState().error).toMatch(/Failed to fetch/);
    sync.dispose();
  });
});
