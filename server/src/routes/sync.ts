import { Router } from 'express';
import { db } from '../lib/db';
import { authOf, requireAuth } from '../lib/auth';
import { handle } from '../lib/http';
import { eventsSchema } from '../lib/schemas';

export const syncRouter = Router();
syncRouter.use(requireAuth('device'));

/**
 * Batch upload from the extension: heartbeat, evaluated leads and capture attempts.
 * Safe to retry: leads are keyed by fingerprint and attempts by their client-made id.
 */
syncRouter.post(
  '/events',
  handle(async (req, res) => {
    const { userId, deviceId } = authOf(req);
    const { heartbeat, seen, attempts } = eventsSchema.parse(req.body);
    const now = new Date();

    // Attempts whose id already belongs to another account are ignored.
    const ids = attempts.map((a) => a.id);
    const foreign = new Set(
      (await db.attempt.findMany({ where: { id: { in: ids }, userId: { not: userId } }, select: { id: true } })).map((a) => a.id),
    );

    await db.$transaction([
      ...(heartbeat
        ? [db.device.update({ where: { id: deviceId! }, data: { lastSeenAt: now, lastMode: heartbeat.mode, lastMessage: heartbeat.message } })]
        : [db.device.update({ where: { id: deviceId! }, data: { lastSeenAt: now } })]),
      ...seen.map((l) =>
        db.seenLead.upsert({
          where: { userId_fingerprint: { userId, fingerprint: l.fingerprint } },
          create: { ...l, userId, firstSeenAt: now, lastSeenAt: now },
          update: { ...l, lastSeenAt: now },
        }),
      ),
      ...attempts
        .filter((a) => !foreign.has(a.id))
        .map((a) => {
          const data = {
            fingerprint: a.fingerprint,
            title: a.title,
            at: new Date(a.at),
            status: a.status,
            reviewedAt: a.reviewedAt ? new Date(a.reviewedAt) : null,
          };
          return db.attempt.upsert({ where: { id: a.id }, create: { id: a.id, userId, deviceId, ...data }, update: data });
        }),
    ]);

    res.json({ ok: true, accepted: { seen: seen.length, attempts: attempts.length - foreign.size } });
  }),
);

/** Attempts known to the server, so a reinstalled extension still respects the 7-day limit. */
syncRouter.get(
  '/attempts',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const rows = await db.attempt.findMany({ where: { userId, at: { gte: since } }, orderBy: { at: 'asc' } });
    res.json(
      rows.map((a) => ({
        id: a.id,
        fingerprint: a.fingerprint,
        title: a.title,
        at: a.at.getTime(),
        status: a.status,
        ...(a.reviewedAt ? { reviewedAt: a.reviewedAt.getTime() } : {}),
      })),
    );
  }),
);
