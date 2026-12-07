import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type Lead } from '@bla/shared';
import { Controller, type PageAdapter, type Store } from '../src/sidepanel/controller';
import type { CardInfo, ClickResult, PageState, ScanResult } from '../src/messages';

const lead = (title: string, extra: Partial<Lead> = {}): Lead => ({
  title,
  category: [],
  country: 'USA',
  ageText: '5 mins ago',
  quantityText: '10 Box',
  intent: 'Business Use',
  details: {},
  buyer: { memberSince: null, buys: null, requirements: null },
  contacts: ['mobile'],
  ...extra,
});

class FakePage implements PageAdapter {
  cards: CardInfo[] = [];
  state: PageState = 'ok';
  clicks: string[] = [];
  clickResult: ClickResult = { ok: true };
  async bind() {}
  async scan(): Promise<ScanResult> {
    return { url: 'x', state: this.state, cards: this.state === 'ok' ? this.cards : [] };
  }
  async highlight() {}
  async click(key: string): Promise<ClickResult> {
    this.clicks.push(key);
    return this.clickResult;
  }
}

class MemStore implements Store {
  data = new Map<string, unknown>();
  async get<T>(k: string, f: T) {
    return (this.data.has(k) ? this.data.get(k) : f) as T;
  }
  async set<T>(k: string, v: T) {
    this.data.set(k, v);
  }
}

async function setup(allocation = 3) {
  const page = new FakePage();
  page.cards = [
    { key: 'a', lead: lead('Imatinib 400mg'), hasButton: true },
    { key: 'b', lead: lead('Vitamin C syrup'), hasButton: true },
    { key: 'c', lead: lead('Letrozole 2.5mg'), hasButton: true },
  ];
  const store = new MemStore();
  let id = 0;
  const c = new Controller(page, store, () => new Date(2026, 11, 7, 12).getTime(), () => `id${++id}`);
  await c.load();
  await c.saveRules({ ...DEFAULT_RULES, positiveKeywords: ['Imatinib', 'Letrozole'] });
  await c.saveLimits({ sessionAllocation: allocation, dailyAttemptLimit: 5, weeklyMax: 25 });
  return { c, page, store };
}

describe('Controller', () => {
  it('preview never clicks', async () => {
    const { c, page } = await setup();
    await c.preview();
    expect(page.clicks).toEqual([]);
    expect(c.getState().decisions.map((d) => d.decision)).toEqual(['match', 'skip', 'match']);
  });

  it('capture clicks one match, then waits for review', async () => {
    const { c, page, store } = await setup();
    await c.startCapture();
    expect(page.clicks).toEqual(['a']);
    expect(c.getState().mode).toBe('awaiting_review');
    expect((store.data.get('attempts') as unknown[]).length).toBe(1);

    await c.onPageChanged(); // a page change must not cause a second click
    expect(page.clicks).toEqual(['a']);

    await c.review('id1', 'confirmed');
    expect(page.clicks).toEqual(['a', 'c']); // continues with the next match, skips the done one
  });

  it('pauses when the run allocation is used up', async () => {
    const { c, page } = await setup(1);
    await c.startCapture();
    await c.review('id1', 'confirmed');
    expect(page.clicks).toEqual(['a']);
    expect(c.getState().mode).toBe('paused');
    expect(c.getState().message).toMatch(/allocated/);
  });

  it('refuses to start without an allocation', async () => {
    const { c, page } = await setup(0);
    await c.startCapture();
    expect(page.clicks).toEqual([]);
    expect(c.getState().mode).toBe('idle');
  });

  it('pauses on a login screen', async () => {
    const { c, page } = await setup();
    page.state = 'login';
    await c.startCapture();
    expect(c.getState().mode).toBe('paused');
    expect(page.clicks).toEqual([]);
  });

  it('drops the attempt record when the click was refused by the page', async () => {
    const { c, page } = await setup();
    page.clickResult = { ok: false, error: 'Card details changed' };
    await c.startCapture();
    expect(c.getState().attempts).toEqual([]);
    expect(c.getState().mode).toBe('paused');
  });

  it('keeps the attempt unresolved when the connection drops mid-click', async () => {
    const { c, page } = await setup();
    page.click = async () => {
      throw new Error('disconnected');
    };
    await c.startCapture();
    expect(c.getState().attempts[0]?.status).toBe('pending_review');
    expect(c.getState().mode).toBe('awaiting_review');
  });

  it('an unreviewed attempt from an earlier run blocks a new run', async () => {
    const { c, page } = await setup();
    await c.startCapture();
    c.stop();
    await c.startCapture();
    expect(page.clicks).toEqual(['a']);
    expect(c.getState().mode).toBe('paused');
    expect(c.getState().message).toMatch(/Review/);
  });
});
