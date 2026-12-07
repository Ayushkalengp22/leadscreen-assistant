import { describe, expect, it } from 'vitest';
import { canAttempt, fingerprintLead, type Attempt, type Limits } from '../src';
import { lead, sevmed } from './fixtures';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const now = new Date(2026, 11, 7, 15, 0).getTime(); // 7 Dec 2026, 3 pm local
const limits: Limits = { sessionAllocation: 3, dailyAttemptLimit: 5, weeklyMax: 25 };

let n = 0;
const attempt = (at: number, status: Attempt['status'] = 'confirmed', fingerprint = `fp${n++}`): Attempt => ({
  id: `a${n}`,
  fingerprint,
  title: 'x',
  at,
  status,
});

describe('canAttempt', () => {
  it('allows the first attempt', () => {
    expect(canAttempt([], 'new', limits, now - HOUR, now).ok).toBe(true);
  });

  it('blocks while an attempt is waiting for review', () => {
    const r = canAttempt([attempt(now - 60_000, 'pending_review')], 'new', limits, now - HOUR, now);
    expect(r.reason).toBe('pending_review');
  });

  it('blocks a duplicate fingerprint', () => {
    const r = canAttempt([attempt(now - 5 * DAY, 'confirmed', 'same')], 'same', limits, now - HOUR, now);
    expect(r.reason).toBe('duplicate');
  });

  it('enforces the session allocation', () => {
    const list = [attempt(now - 30 * 60_000), attempt(now - 20 * 60_000), attempt(now - 10 * 60_000)];
    expect(canAttempt(list, 'new', limits, now - HOUR, now).reason).toBe('session_allocation');
  });

  it('counts "not captured" against the daily attempt limit but not credits', () => {
    const list = Array.from({ length: 5 }, (_, i) => attempt(now - (i + 1) * HOUR, 'not_captured'));
    const r = canAttempt(list, 'new', { ...limits, sessionAllocation: 10 }, now - 6 * HOUR, now);
    expect(r.reason).toBe('daily_limit');
    expect(r.usage).toEqual({ session: 0, today: 5, rolling7d: 0 });
  });

  it('enforces 25 per rolling 7 days, and old attempts roll off', () => {
    const big: Limits = { sessionAllocation: 100, dailyAttemptLimit: 100, weeklyMax: 25 };
    const list = Array.from({ length: 25 }, (_, i) => attempt(now - DAY - i * 5 * HOUR));
    expect(canAttempt(list, 'new', big, now, now).reason).toBe('weekly_limit');
    // 8 days later the earliest have rolled off
    expect(canAttempt(list, 'new', big, now + 8 * DAY, now + 8 * DAY).ok).toBe(true);
  });
});

describe('fingerprintLead', () => {
  it('ignores the changing age text', () => {
    expect(fingerprintLead(sevmed)).toBe(fingerprintLead({ ...sevmed, ageText: '3 hrs ago' }));
  });
  it('changes when visible details change', () => {
    expect(fingerprintLead(sevmed)).not.toBe(fingerprintLead({ ...sevmed, quantityText: '5 Box' }));
    expect(fingerprintLead(lead({ title: 'A' }))).not.toBe(fingerprintLead(lead({ title: 'B' })));
  });
});
