import type { Attempt, Decision, Lead, Limits, Rules } from '@bla/shared';
import type { Controller, Store } from './controller';

export interface Account {
  apiUrl: string;
  deviceToken: string;
  user: { name: string; email: string; planExpiresAt: string | null };
}

export interface SyncState {
  account: Account | null;
  lastSyncAt: number | null;
  error: string | null;
  pending: number;
  busy: boolean;
}

interface SeenUpload {
  fingerprint: string;
  title: string;
  country: string | null;
  category: string[];
  quantityText: string | null;
  intent: string | null;
  ageText: string | null;
  contacts: string[];
  decision: 'match' | 'skip';
  reasons: string[];
  matchedKeywords: string[];
}

interface SettingsDoc {
  rules: Rules;
  limits: Limits;
  version: number;
}

type Fetch = typeof fetch;

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message);
  }
}

const FLUSH_EVERY_MS = 30_000;
const PULL_EVERY_MS = 2 * 60_000;

/**
 * Keeps the extension and the server in step. The extension always works on local data;
 * uploads wait in an outbox (kept in chrome.storage) until the server can be reached.
 */
export class Sync {
  private state: SyncState = { account: null, lastSyncAt: null, error: null, pending: 0, busy: false };
  private listeners = new Set<() => void>();
  private seenOutbox = new Map<string, SeenUpload>();
  private attemptOutbox = new Map<string, Attempt>();
  private sentSeen = new Map<string, string>();
  private sentAttempts = new Map<string, string>();
  private version = 0;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  private intervals: ReturnType<typeof setInterval>[] = [];
  private started = false;

  constructor(
    private controller: Controller,
    private store: Store,
    private fetchFn: Fetch = (...args) => fetch(...args),
  ) {}

  getState = (): SyncState => this.state;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch, pending: this.seenOutbox.size + this.attemptOutbox.size };
    this.listeners.forEach((l) => l());
  }

  async init(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const [account, version, outbox] = await Promise.all([
      this.store.get<Account | null>('account', null),
      this.store.get('settingsVersion', 0),
      this.store.get<{ seen: SeenUpload[]; attempts: Attempt[] }>('outbox', { seen: [], attempts: [] }),
    ]);
    this.version = version;
    outbox.seen.forEach((s) => this.seenOutbox.set(s.fingerprint, s));
    outbox.attempts.forEach((a) => this.attemptOutbox.set(a.id, a));
    this.set({ account });

    this.controller.setHooks({
      onSeen: (items) => this.queueSeen(items),
      onLocalSettingsChange: () => this.schedulePush(),
    });
    this.controller.subscribe(() => this.queueChangedAttempts());

    if (account) await this.pull();
    this.intervals.push(
      setInterval(() => void this.flush(), FLUSH_EVERY_MS),
      setInterval(() => void this.pullSettingsIfIdle(), PULL_EVERY_MS),
    );
  }

  dispose(): void {
    this.intervals.forEach(clearInterval);
    clearTimeout(this.flushTimer);
    clearTimeout(this.pushTimer);
  }

  // ---- account ----

  async connect(apiUrl: string, email: string, password: string): Promise<void> {
    const base = apiUrl.replace(/\/+$/, '');
    this.set({ busy: true, error: null });
    try {
      const res = await this.request<{ deviceToken: string; user: Account['user'] }>(base, null, 'POST', '/api/auth/device', {
        email,
        password,
        deviceName: `Chrome extension (${navigator.platform || 'desktop'})`,
      });
      const account: Account = { apiUrl: base, deviceToken: res.deviceToken, user: res.user };
      await this.store.set('account', account);
      this.version = 0;
      await this.store.set('settingsVersion', 0);
      this.sentAttempts.clear();
      this.sentSeen.clear();
      this.set({ account });
      await this.pull();
    } catch (e) {
      this.set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      this.set({ busy: false });
    }
  }

  async disconnect(): Promise<void> {
    await this.store.set('account', null);
    this.controller.setCaptureBlock(null);
    this.set({ account: null, error: null, lastSyncAt: null });
  }

  // ---- pull ----

  /** Account status, settings and attempts from the server; then upload anything waiting. */
  async pull(): Promise<void> {
    const account = this.state.account;
    if (!account) return;
    try {
      const me = await this.api<{ user: Account['user'] }>('GET', '/api/auth/me');
      const updated = { ...account, user: me.user };
      await this.store.set('account', updated);
      this.set({ account: updated });
      this.applyPlan(me.user.planExpiresAt);

      const remote = await this.api<SettingsDoc>('GET', '/api/settings');
      if (remote.version === 0) {
        // Nothing on the server yet: the extension's rules become the account's rules.
        await this.pushSettings();
      } else {
        await this.adoptRemote(remote);
      }

      const attempts = await this.api<Attempt[]>('GET', '/api/sync/attempts');
      for (const a of attempts) this.sentAttempts.set(a.id, signature(a));
      await this.controller.mergeAttempts(attempts);
      this.queueChangedAttempts();
      await this.flush();
    } catch (e) {
      this.fail(e);
    }
  }

  private async pullSettingsIfIdle(): Promise<void> {
    const mode = this.controller.getState().mode;
    if (!this.state.account || (mode !== 'idle' && mode !== 'preview')) return;
    try {
      const remote = await this.api<SettingsDoc>('GET', '/api/settings');
      if (remote.version > this.version) await this.adoptRemote(remote);
      const me = await this.api<{ user: Account['user'] }>('GET', '/api/auth/me');
      this.applyPlan(me.user.planExpiresAt);
    } catch (e) {
      this.fail(e);
    }
  }

  private async adoptRemote(remote: SettingsDoc): Promise<void> {
    await this.controller.applyRemoteSettings(remote.rules, remote.limits);
    this.version = remote.version;
    await this.store.set('settingsVersion', remote.version);
  }

  private applyPlan(planExpiresAt: string | null): void {
    const expired = planExpiresAt !== null && new Date(planExpiresAt).getTime() < Date.now();
    this.controller.setCaptureBlock(
      expired ? `Your plan expired on ${new Date(planExpiresAt).toLocaleDateString()}. Capture is off until it is renewed; Preview still works.` : null,
    );
  }

  // ---- push settings ----

  private schedulePush(): void {
    if (!this.state.account) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.pushSettings(), 1500);
  }

  private async pushSettings(): Promise<void> {
    const { rules, limits } = this.controller.getState();
    try {
      const saved = await this.api<SettingsDoc>('PUT', '/api/settings', { rules, limits, version: this.version });
      this.version = saved.version;
      await this.store.set('settingsVersion', saved.version);
      this.set({ error: null, lastSyncAt: Date.now() });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Someone changed the rules on the dashboard first: theirs win, load them.
        const current = (e.body as { current: SettingsDoc }).current;
        await this.adoptRemote(current);
        this.set({ error: 'Rules were changed on the dashboard, so the latest version was loaded. Please redo your edit.' });
      } else {
        this.fail(e);
      }
    }
  }

  // ---- uploads ----

  private queueSeen(items: { lead: Lead; decision: Decision }[]): void {
    for (const { lead, decision } of items) {
      const upload: SeenUpload = {
        fingerprint: decision.fingerprint,
        title: lead.title.slice(0, 500),
        country: lead.country,
        category: lead.category.slice(0, 10),
        quantityText: lead.quantityText,
        intent: lead.intent,
        ageText: lead.ageText,
        contacts: lead.contacts,
        decision: decision.decision,
        reasons: decision.reasons.map((r) => r.message).slice(0, 10),
        matchedKeywords: decision.matchedKeywords.slice(0, 50),
      };
      const sig = `${upload.decision}|${upload.reasons.join(';')}|${upload.matchedKeywords.join(';')}`;
      if (this.sentSeen.get(upload.fingerprint) === sig) continue;
      this.sentSeen.set(upload.fingerprint, sig);
      this.seenOutbox.set(upload.fingerprint, upload);
    }
    this.scheduleFlush();
  }

  private queueChangedAttempts(): void {
    let added = false;
    for (const a of this.controller.getState().attempts) {
      const sig = signature(a);
      if (this.sentAttempts.get(a.id) === sig || this.attemptOutbox.get(a.id) && signature(this.attemptOutbox.get(a.id)!) === sig) continue;
      this.attemptOutbox.set(a.id, a);
      added = true;
    }
    if (added) this.scheduleFlush(300);
  }

  private scheduleFlush(delay = 2000): void {
    void this.saveOutbox();
    this.set({});
    if (!this.state.account) return;
    clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => void this.flush(), delay);
  }

  private saveOutbox(): Promise<void> {
    return this.store.set('outbox', { seen: [...this.seenOutbox.values()], attempts: [...this.attemptOutbox.values()] });
  }

  /** Send heartbeat and queued items. Called on a timer, so it also acts as the heartbeat. */
  async flush(): Promise<void> {
    if (!this.state.account) return;
    const seen = [...this.seenOutbox.values()].slice(0, 300);
    const attempts = [...this.attemptOutbox.values()].slice(0, 200);
    const { mode, message } = this.controller.getState();
    try {
      await this.api('POST', '/api/sync/events', { heartbeat: { mode, message: message?.slice(0, 500) ?? null }, seen, attempts });
      for (const s of seen) if (this.seenOutbox.get(s.fingerprint) === s) this.seenOutbox.delete(s.fingerprint);
      for (const a of attempts) {
        this.sentAttempts.set(a.id, signature(a));
        if (this.attemptOutbox.get(a.id) === a) this.attemptOutbox.delete(a.id);
      }
      await this.saveOutbox();
      this.set({ lastSyncAt: Date.now(), error: null });
      if (this.seenOutbox.size + this.attemptOutbox.size > 0) this.scheduleFlush(500);
    } catch (e) {
      this.fail(e);
    }
  }

  // ---- http ----

  private fail(e: unknown): void {
    if (e instanceof ApiError && e.status === 401) {
      this.set({ error: 'This extension was signed out (or removed on the dashboard). Connect again.' });
    } else {
      this.set({ error: `Server not reachable. Working offline; changes will upload later. (${e instanceof Error ? e.message : String(e)})` });
    }
  }

  private api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const account = this.state.account;
    if (!account) return Promise.reject(new Error('Not connected'));
    return this.request<T>(account.apiUrl, account.deviceToken, method, path, body);
  }

  private async request<T>(base: string, token: string | null, method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetchFn(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = (json as { error?: string } | null)?.error ?? `HTTP ${res.status}`;
      throw new ApiError(res.status, msg, json);
    }
    return json as T;
  }
}

const signature = (a: Attempt) => `${a.status}|${a.reviewedAt ?? ''}`;
