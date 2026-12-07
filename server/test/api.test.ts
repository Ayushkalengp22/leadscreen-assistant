import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS, DEFAULT_RULES } from '@bla/shared';
import { api, newAccount, seen } from './helpers';
import { db } from '../src/lib/db';

/** Unique per run: the test schema is never wiped. */
const uid = (s: string) => `${s}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe('auth', () => {
  it('rejects a wrong password with a generic message', async () => {
    const { email } = await newAccount();
    const res = await api().post('/api/auth/login').send({ email, password: 'nope' }).expect(401);
    expect(res.body.error).toBe('Wrong email or password');
    await api().post('/api/auth/login').send({ email: 'unknown@example.com', password: 'nope' }).expect(401);
  });

  it('requires a token, and keeps device and dashboard tokens apart', async () => {
    const { userAuth, deviceAuth } = await newAccount();
    await api().get('/api/dashboard/summary').expect(401);
    await api().get('/api/dashboard/summary').set(deviceAuth).expect(403);
    await api().post('/api/sync/events').set(userAuth).send({}).expect(403);
    await api().get('/api/auth/me').set(deviceAuth).expect(200);
  });

  it('stores only a hash of the device token, and revoked devices are locked out', async () => {
    const { userAuth, deviceAuth, deviceId } = await newAccount();
    const device = await db.device.findUniqueOrThrow({ where: { id: deviceId } });
    expect(device.tokenHash).not.toContain('bla_');
    await api().delete(`/api/dashboard/devices/${deviceId}`).set(userAuth).expect(204);
    await api().get('/api/settings').set(deviceAuth).expect(401);
  });
});

describe('settings', () => {
  it('returns defaults, saves, and rejects stale versions with 409', async () => {
    const { userAuth, deviceAuth } = await newAccount();
    const first = await api().get('/api/settings').set(deviceAuth).expect(200);
    expect(first.body).toMatchObject({ rules: DEFAULT_RULES, limits: DEFAULT_LIMITS, version: 0 });

    const rules = { ...DEFAULT_RULES, positiveKeywords: ['Imatinib', 'Letrozole'] };
    const saved = await api().put('/api/settings').set(userAuth).send({ rules, limits: DEFAULT_LIMITS, version: 0 }).expect(200);
    expect(saved.body.version).toBe(1);

    // The extension still holds version 0: its save must not overwrite the dashboard's.
    const stale = await api().put('/api/settings').set(deviceAuth).send({ rules: DEFAULT_RULES, limits: DEFAULT_LIMITS, version: 0 }).expect(409);
    expect(stale.body.current.rules.positiveKeywords).toEqual(['Imatinib', 'Letrozole']);
  });

  it('validates input and caps the 7-day maximum at 25', async () => {
    const { userAuth } = await newAccount();
    const res = await api()
      .put('/api/settings')
      .set(userAuth)
      .send({ rules: DEFAULT_RULES, limits: { ...DEFAULT_LIMITS, weeklyMax: 30 }, version: 0 })
      .expect(400);
    expect(res.body.issues[0].path).toBe('limits.weeklyMax');
  });
});

describe('sync and dashboard', () => {
  it('records heartbeat, seen leads and attempts; uploads are idempotent', async () => {
    const { userAuth, deviceAuth } = await newAccount();
    const now = Date.now();
    const attId = uid('att');
    const body = {
      heartbeat: { mode: 'capture', message: 'Capture running.' },
      seen: [seen('fp1'), seen('fp2', { decision: 'skip', matchedKeywords: [], contacts: ['email'], reasons: ['No product keyword matched'] })],
      attempts: [{ id: attId, fingerprint: 'fp1', title: 'Lead fp1', at: now, status: 'pending_review' }],
    };
    await api().post('/api/sync/events').set(deviceAuth).send(body).expect(200);
    await api().post('/api/sync/events').set(deviceAuth).send(body).expect(200); // retry

    let summary = (await api().get('/api/dashboard/summary').set(userAuth).expect(200)).body;
    expect(summary.bot).toMatchObject({ online: true, mode: 'capture' });
    expect(summary.today).toMatchObject({ attempts: 1, captured: 0 });
    expect(summary.pendingReview).toBe(1);
    expect(summary.seenToday).toEqual({ seen: 2, matched: 1 });

    // User reviews the attempt in the extension.
    await api()
      .post('/api/sync/events')
      .set(deviceAuth)
      .send({ attempts: [{ ...body.attempts[0], status: 'confirmed', reviewedAt: now + 1000 }] })
      .expect(200);
    summary = (await api().get('/api/dashboard/summary').set(userAuth).expect(200)).body;
    expect(summary.today).toMatchObject({ attempts: 1, captured: 1 });
    expect(summary.week).toEqual({ used: 1, max: 25 });

    const successful = (await api().get('/api/dashboard/successful').set(userAuth).expect(200)).body;
    expect(successful.days).toHaveLength(1);
    expect(successful.days[0].leads.map((l: { title: string }) => l.title)).toEqual(['Lead fp1']);

    const pulled = (await api().get('/api/sync/attempts').set(deviceAuth).expect(200)).body;
    expect(pulled).toEqual([{ id: attId, fingerprint: 'fp1', title: 'Lead fp1', at: now, status: 'confirmed', reviewedAt: now + 1000 }]);
  });

  it('filters seen leads like the LeadFlexAI dashboard', async () => {
    const { userAuth, deviceAuth } = await newAccount();
    await api()
      .post('/api/sync/events')
      .set(deviceAuth)
      .send({
        seen: [
          seen('a', { contacts: ['mobile', 'whatsapp'] }),
          seen('b', { decision: 'skip', matchedKeywords: [], contacts: ['email'] }),
          seen('c', { title: 'Letrozole 2.5mg', contacts: ['email', 'mobile'] }),
        ],
        attempts: [{ id: uid('x-c'), fingerprint: 'c', title: 'Letrozole 2.5mg', at: Date.now(), status: 'confirmed' }],
      })
      .expect(200);

    const titles = async (query: string) => {
      const res = await api().get(`/api/dashboard/seen?${query}`).set(userAuth).expect(200);
      return (res.body.days[0]?.leads ?? []).map((l: { title: string }) => l.title).sort();
    };
    expect(await titles('')).toEqual(['Lead a', 'Lead b', 'Letrozole 2.5mg']);
    expect(await titles('filters=matched')).toEqual(['Lead a', 'Letrozole 2.5mg']);
    expect(await titles('filters=unmatched')).toEqual(['Lead b']);
    expect(await titles('filters=whatsapp')).toEqual(['Lead a']);
    expect(await titles('filters=email,mobile')).toEqual(['Letrozole 2.5mg']);
    expect(await titles('filters=clicked')).toEqual(['Letrozole 2.5mg']);
    expect(await titles('q=letro')).toEqual(['Letrozole 2.5mg']);
    await api().get('/api/dashboard/seen?filters=bogus').set(userAuth).expect(400);
  });

  it('never lets one account touch another account’s data', async () => {
    const a = await newAccount();
    const b = await newAccount();
    const clash = uid('clash');
    await api()
      .post('/api/sync/events')
      .set(a.deviceAuth)
      .send({ seen: [seen('shared')], attempts: [{ id: clash, fingerprint: 'shared', title: 'A lead', at: Date.now(), status: 'confirmed' }] })
      .expect(200);
    // B tries to overwrite A's attempt by reusing its id.
    const res = await api()
      .post('/api/sync/events')
      .set(b.deviceAuth)
      .send({ attempts: [{ id: clash, fingerprint: 'x', title: 'hijack', at: Date.now(), status: 'not_captured' }] })
      .expect(200);
    expect(res.body.accepted.attempts).toBe(0);
    expect((await db.attempt.findUniqueOrThrow({ where: { id: clash } })).title).toBe('A lead');

    const bSeen = (await api().get('/api/dashboard/seen').set(b.userAuth).expect(200)).body;
    expect(bSeen.days).toEqual([]);
    await api().delete(`/api/dashboard/devices/${a.deviceId}`).set(b.userAuth).expect(404);
  });

  it('reports an expired plan and a device that went quiet as offline', async () => {
    const { userAuth, deviceId } = await newAccount(new Date('2026-12-01T04:30:00Z'));
    await db.device.update({ where: { id: deviceId }, data: { lastSeenAt: new Date(Date.now() - 10 * 60 * 1000), lastMode: 'capture' } });
    const summary = (await api().get('/api/dashboard/summary').set(userAuth).expect(200)).body;
    expect(summary.user.planActive).toBe(false);
    expect(summary.bot).toMatchObject({ online: false, mode: 'offline' });
  });
});
