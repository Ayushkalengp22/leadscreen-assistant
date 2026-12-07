import type { Attempt, Limits } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export type BlockReason =
  | 'pending_review'
  | 'duplicate'
  | 'session_allocation'
  | 'daily_limit'
  | 'weekly_limit';

export interface LedgerCheck {
  ok: boolean;
  reason?: BlockReason;
  message?: string;
  usage: { session: number; today: number; rolling7d: number };
}

/** Start of the local calendar day containing `now`. */
export function startOfLocalDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * A credit is considered spent unless the user has reviewed the attempt and marked it
 * "not captured". Unresolved attempts count against the limits (conservative by design).
 */
export function isChargeable(a: Attempt): boolean {
  return a.status !== 'not_captured';
}

export function usage(attempts: Attempt[], sessionStart: number, now: number) {
  return {
    session: attempts.filter((a) => a.at >= sessionStart && isChargeable(a)).length,
    today: attempts.filter((a) => a.at >= startOfLocalDay(now)).length,
    rolling7d: attempts.filter((a) => a.at > now - WEEK_MS && isChargeable(a)).length,
  };
}

/** Decide whether one more Contact Buyer Now dispatch is allowed. Checked before every click. */
export function canAttempt(
  attempts: Attempt[],
  fingerprint: string,
  limits: Limits,
  sessionStart: number,
  now: number = Date.now(),
): LedgerCheck {
  const u = usage(attempts, sessionStart, now);
  const block = (reason: BlockReason, message: string): LedgerCheck => ({ ok: false, reason, message, usage: u });

  if (attempts.some((a) => a.status === 'pending_review')) {
    return block('pending_review', 'Review the last attempt in Lead Manager before continuing');
  }
  if (attempts.some((a) => a.fingerprint === fingerprint)) {
    return block('duplicate', 'This enquiry was already attempted');
  }
  if (u.rolling7d >= limits.weeklyMax) {
    return block('weekly_limit', `Reached ${limits.weeklyMax} attempts in the last 7 days`);
  }
  if (u.today >= limits.dailyAttemptLimit) {
    return block('daily_limit', `Reached the daily limit of ${limits.dailyAttemptLimit}`);
  }
  if (u.session >= limits.sessionAllocation) {
    return block('session_allocation', `Used all ${limits.sessionAllocation} credits allocated to this run`);
  }
  return { ok: true, usage: u };
}

/** Drop attempts older than `keepDays` (default 30) so storage stays small. */
export function pruneAttempts(attempts: Attempt[], now: number = Date.now(), keepDays = 30): Attempt[] {
  return attempts.filter((a) => a.at > now - keepDays * DAY_MS || a.status === 'pending_review');
}
