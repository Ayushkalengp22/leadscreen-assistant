import {
  DEFAULT_LIMITS,
  DEFAULT_RULES,
  canAttempt,
  createEvaluator,
  pruneAttempts,
  type Attempt,
  type AttemptStatus,
  type Decision,
  type Lead,
  type Limits,
  type Rules,
} from '@bla/shared';
import type { ClickResult, HighlightItem, PageState, ScanResult } from '../messages';

/** How the side panel talks to the IndiaMART tab. Swapped for a fake in tests. */
export interface PageAdapter {
  bind(): Promise<void>;
  scan(): Promise<ScanResult>;
  highlight(items: HighlightItem[]): Promise<void>;
  click(key: string, fingerprint: string): Promise<ClickResult>;
}

export interface Store {
  get<T>(key: string, fallback: T): Promise<T>;
  set<T>(key: string, value: T): Promise<void>;
}

/** Optional listeners used by server sync. */
export interface ControllerHooks {
  /** Every lead evaluated in a pass. */
  onSeen?(items: { lead: Lead; decision: Decision }[]): void;
  /** Rules or limits were changed by the user in this panel. */
  onLocalSettingsChange?(): void;
}

export type Mode = 'idle' | 'preview' | 'capture' | 'awaiting_review' | 'paused';

export interface DecisionRow {
  key: string;
  title: string;
  country: string | null;
  ageText: string | null;
  decision: 'match' | 'skip' | 'attempted';
  reasons: string[];
  matched: string[];
}

export interface RunState {
  mode: Mode;
  message: string | null;
  pageState: PageState | null;
  sessionStart: number | null;
  decisions: DecisionRow[];
  rules: Rules;
  limits: Limits;
  attempts: Attempt[];
  loaded: boolean;
}

const PAGE_MESSAGES: Record<Exclude<PageState, 'ok'>, string> = {
  no_cards: 'No BuyLead cards found on this page.',
  login: 'IndiaMART is asking you to log in. Log in, then press Resume.',
  verification: 'IndiaMART is showing a verification check. Complete it, then press Resume.',
  wrong_page: 'Open the IndiaMART BuyLeads page in this tab (reload it if the extension was just installed).',
};

export class Controller {
  private state: RunState = {
    mode: 'idle',
    message: null,
    pageState: null,
    sessionStart: null,
    decisions: [],
    rules: DEFAULT_RULES,
    limits: DEFAULT_LIMITS,
    attempts: [],
    loaded: false,
  };
  private listeners = new Set<() => void>();
  private busy = false;
  private again = false;
  private hooks: ControllerHooks = {};
  /** Set by sync when capture is not allowed (e.g. plan expired). Preview still works. */
  private captureBlock: string | null = null;

  constructor(
    private page: PageAdapter,
    private store: Store,
    private now: () => number = Date.now,
    private newId: () => string = () => crypto.randomUUID(),
  ) {}

  // ---- state plumbing (used by React through useSyncExternalStore) ----
  getState = (): RunState => this.state;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<RunState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  async load(): Promise<void> {
    const [rules, limits, attempts, sessionStart] = await Promise.all([
      this.store.get('rules', DEFAULT_RULES),
      this.store.get('limits', DEFAULT_LIMITS),
      this.store.get<Attempt[]>('attempts', []),
      this.store.get<number | null>('sessionStart', null),
    ]);
    const pruned = pruneAttempts(attempts, this.now());
    this.set({ rules: { ...DEFAULT_RULES, ...rules }, limits: { ...DEFAULT_LIMITS, ...limits }, attempts: pruned, sessionStart, loaded: true });
  }

  setHooks(hooks: ControllerHooks): void {
    this.hooks = hooks;
  }

  setCaptureBlock(message: string | null): void {
    this.captureBlock = message;
    if (message && (this.state.mode === 'capture' || this.state.mode === 'paused')) this.pause(message);
  }

  async saveRules(rules: Rules): Promise<void> {
    this.set({ rules });
    await this.store.set('rules', rules);
    this.hooks.onLocalSettingsChange?.();
  }

  async saveLimits(limits: Limits): Promise<void> {
    const clamped = { ...limits, weeklyMax: Math.min(Math.max(0, limits.weeklyMax), 25) };
    this.set({ limits: clamped });
    await this.store.set('limits', clamped);
    this.hooks.onLocalSettingsChange?.();
  }

  /** Settings that came from the server. The run allocation stays local to this panel. */
  async applyRemoteSettings(rules: Rules, limits: Limits): Promise<void> {
    const merged = { ...limits, sessionAllocation: this.state.limits.sessionAllocation };
    this.set({ rules, limits: merged });
    await Promise.all([this.store.set('rules', rules), this.store.set('limits', merged)]);
  }

  /**
   * Merge attempts known to the server (e.g. after a reinstall) so the limits stay correct.
   * For the same id, a reviewed status wins over pending_review.
   */
  async mergeAttempts(remote: Attempt[]): Promise<void> {
    const byId = new Map(this.state.attempts.map((a) => [a.id, a]));
    let changed = false;
    for (const r of remote) {
      const local = byId.get(r.id);
      if (!local || (local.status === 'pending_review' && r.status !== 'pending_review')) {
        byId.set(r.id, r);
        changed = true;
      }
    }
    if (changed) await this.saveAttempts(pruneAttempts([...byId.values()].sort((a, b) => a.at - b.at), this.now()));
  }

  private async saveAttempts(attempts: Attempt[]): Promise<void> {
    this.set({ attempts });
    await this.store.set('attempts', attempts);
  }

  // ---- user actions ----
  async preview(): Promise<void> {
    await this.page.bind();
    this.set({ mode: 'preview', message: 'Preview: no credits are used.' });
    await this.run();
  }

  async startCapture(): Promise<void> {
    if (this.captureBlock) {
      this.set({ message: this.captureBlock });
      return;
    }
    if (this.state.limits.sessionAllocation <= 0) {
      this.set({ message: 'Enter the credits allocated to this run first.' });
      return;
    }
    await this.page.bind();
    const sessionStart = this.now();
    await this.store.set('sessionStart', sessionStart);
    this.set({ mode: 'capture', sessionStart, message: 'Capture running.' });
    await this.run();
  }

  async resume(): Promise<void> {
    if (this.state.mode !== 'paused') return;
    if (this.captureBlock) {
      this.set({ message: this.captureBlock });
      return;
    }
    this.set({ mode: 'capture', message: 'Capture running.' });
    await this.run();
  }

  stop(): void {
    this.set({ mode: 'idle', message: 'Stopped.' });
  }

  /** User reviewed an attempt in Lead Manager. A pending review is what pauses capture. */
  async review(id: string, status: Exclude<AttemptStatus, 'pending_review'>): Promise<void> {
    const attempts = this.state.attempts.map((a) => (a.id === id ? { ...a, status, reviewedAt: this.now() } : a));
    await this.saveAttempts(attempts);
    if (this.state.mode === 'awaiting_review' && !attempts.some((a) => a.status === 'pending_review')) {
      this.set({ mode: 'capture', message: 'Capture running.' });
      await this.run();
    }
  }

  /** Called when the content script reports new cards or a page change, and on a timer. */
  async onPageChanged(): Promise<void> {
    if (this.state.mode === 'preview' || this.state.mode === 'capture') await this.run();
  }

  // ---- the loop ----
  /** Serialises runs: a change that arrives mid-run triggers exactly one more pass. */
  private async run(): Promise<void> {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      do {
        this.again = false;
        await this.pass();
      } while (this.again && (this.state.mode === 'preview' || this.state.mode === 'capture'));
    } finally {
      this.busy = false;
    }
  }

  private pause(message: string): void {
    this.set({ mode: 'paused', message });
  }

  private async pass(): Promise<void> {
    const capturing = this.state.mode === 'capture';
    let scan: ScanResult;
    try {
      scan = await this.page.scan();
    } catch {
      scan = { url: '', state: 'wrong_page', cards: [] };
    }
    this.set({ pageState: scan.state });

    if (scan.state !== 'ok') {
      const msg = PAGE_MESSAGES[scan.state];
      if (capturing && scan.state !== 'no_cards') this.pause(msg);
      else this.set({ message: msg, decisions: [] });
      return;
    }

    const evaluator = createEvaluator(this.state.rules);
    const attempted = new Set(this.state.attempts.map((a) => a.fingerprint));
    const evaluated = scan.cards.map((c) => ({ card: c, d: evaluator.evaluate(c.lead) }));
    this.hooks.onSeen?.(evaluated.map(({ card, d }) => ({ lead: card.lead, decision: d })));
    const rows: DecisionRow[] = evaluated.map(({ card, d }) => ({
      key: card.key,
      title: card.lead.title,
      country: card.lead.country,
      ageText: card.lead.ageText,
      decision: attempted.has(d.fingerprint) ? 'attempted' : d.decision,
      reasons: d.reasons.map((r) => r.message),
      matched: d.matchedKeywords,
    }));
    this.set({ decisions: rows });
    await this.page.highlight(
      rows.map((r) => ({
        key: r.key,
        kind: r.decision,
        label:
          r.decision === 'match'
            ? `Match: ${r.matched.join(', ') || 'all rules passed'}`
            : r.decision === 'attempted'
              ? 'Already attempted'
              : `Skipped: ${r.reasons.join(' · ')}`,
      })),
    );

    if (!capturing) {
      const n = rows.filter((r) => r.decision === 'match').length;
      this.set({ message: `Preview: ${n} of ${rows.length} leads match. No credits are used.` });
      return;
    }

    for (const { card, d } of evaluated) {
      if (d.decision !== 'match' || !card.hasButton) continue;
      const check = canAttempt(this.state.attempts, d.fingerprint, this.state.limits, this.state.sessionStart ?? this.now(), this.now());
      if (!check.ok) {
        if (check.reason === 'duplicate') continue;
        this.pause(check.message ?? 'Limit reached.');
        return;
      }
      // Record first, so the attempt counts even if the panel closes right after the click.
      const attempt: Attempt = { id: this.newId(), fingerprint: d.fingerprint, title: card.lead.title, at: this.now(), status: 'pending_review' };
      await this.saveAttempts([...this.state.attempts, attempt]);
      let result: ClickResult;
      try {
        result = await this.page.click(card.key, d.fingerprint);
      } catch {
        // The click may or may not have happened: keep it unresolved and let the user check.
        this.set({
          mode: 'awaiting_review',
          message: `Lost contact with the page while clicking "${card.lead.title}". Check Lead Manager and record the result.`,
        });
        return;
      }
      if (!result.ok) {
        // Nothing was dispatched, so no credit was used: drop the record and pause.
        await this.saveAttempts(this.state.attempts.filter((a) => a.id !== attempt.id));
        this.pause(`Could not click "${card.lead.title}": ${result.error}.`);
        return;
      }
      this.set({
        mode: 'awaiting_review',
        message: `Clicked Contact Buyer Now on "${card.lead.title}". Check Lead Manager, then record the result.`,
      });
      return;
    }
    this.set({ message: 'Capture running. Waiting for new matching leads…' });
  }
}
