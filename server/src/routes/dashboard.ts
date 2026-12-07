import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { config } from '../lib/config';
import { db } from '../lib/db';
import { authOf, requireAuth } from '../lib/auth';
import { handle, HttpError } from '../lib/http';
import { DEFAULT_LIMITS } from '../lib/schemas';
import type { Limits } from '@bla/shared';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth('user'));

const DAY_MS = 24 * 60 * 60 * 1000;
const tz = () => config.timeZone;

/** Local-day expression ("YYYY-MM-DD" in the app time zone) for a UTC timestamp column. */
const localDay = (column: string) => Prisma.raw(`to_char(("${column}" AT TIME ZONE 'UTC') AT TIME ZONE '${tz().replace(/'/g, '')}', 'YYYY-MM-DD')`);

function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Header cards: bot status, today's leads, 7-day credits, plan. */
dashboardRouter.get(
  '/summary',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const [user, settings, devices] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: userId } }),
      db.settings.findUnique({ where: { userId } }),
      db.device.findMany({ where: { userId, revokedAt: null }, orderBy: { lastSeenAt: { sort: 'desc', nulls: 'last' } } }),
    ]);
    const limits = { ...DEFAULT_LIMITS, ...((settings?.limits as Partial<Limits> | undefined) ?? {}) };
    const today = todayLocal();

    const [todayRows, week, pending, seenToday] = await Promise.all([
      db.$queryRaw<{ total: number; confirmed: number }[]>`
        SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed
        FROM "Attempt" WHERE "userId" = ${userId} AND ${localDay('at')} = ${today}`,
      db.attempt.count({ where: { userId, status: { not: 'not_captured' }, at: { gt: new Date(Date.now() - 7 * DAY_MS) } } }),
      db.attempt.count({ where: { userId, status: 'pending_review' } }),
      db.$queryRaw<{ seen: number; matched: number }[]>`
        SELECT count(*)::int AS seen, count(*) FILTER (WHERE decision = 'match')::int AS matched
        FROM "SeenLead" WHERE "userId" = ${userId} AND ${localDay('firstSeenAt')} = ${today}`,
    ]);

    const device = devices[0];
    const online = !!device?.lastSeenAt && Date.now() - device.lastSeenAt.getTime() < config.onlineWindowMs;
    res.json({
      user: { name: user.name, email: user.email, planExpiresAt: user.planExpiresAt, planActive: !user.planExpiresAt || user.planExpiresAt > new Date() },
      bot: device
        ? { online, mode: online ? device.lastMode : 'offline', message: device.lastMessage, lastSeenAt: device.lastSeenAt, deviceName: device.name }
        : { online: false, mode: 'not_connected', message: null, lastSeenAt: null, deviceName: null },
      today: { date: today, attempts: todayRows[0]?.total ?? 0, captured: todayRows[0]?.confirmed ?? 0, dailyLimit: limits.dailyAttemptLimit },
      week: { used: week, max: limits.weeklyMax },
      pendingReview: pending,
      seenToday: { seen: seenToday[0]?.seen ?? 0, matched: seenToday[0]?.matched ?? 0 },
      timeZone: tz(),
    });
  }),
);

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(31).default(5),
  q: z.string().trim().max(100).optional(),
});

/** "Successful Leads": confirmed captures grouped by local day, newest first. */
dashboardRouter.get(
  '/successful',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const { page, pageSize, q } = pageQuery.parse(req.query);
    const search = q ? Prisma.sql`AND (title ILIKE ${'%' + q + '%'} OR ${localDay('at')} LIKE ${'%' + q + '%'})` : Prisma.empty;
    const where = Prisma.sql`"userId" = ${userId} AND status = 'confirmed' ${search}`;

    const days = await db.$queryRaw<{ day: string; count: number }[]>`
      SELECT ${localDay('at')} AS day, count(*)::int AS count FROM "Attempt" WHERE ${where}
      GROUP BY day ORDER BY day DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const total = (
      await db.$queryRaw<{ total: number }[]>`
        SELECT count(DISTINCT ${localDay('at')})::int AS total FROM "Attempt" WHERE ${where}`
    )[0]?.total ?? 0;
    const leads = days.length
      ? await db.$queryRaw<{ id: string; title: string; at: Date; day: string }[]>`
          SELECT id, title, at, ${localDay('at')} AS day FROM "Attempt"
          WHERE ${where} AND ${localDay('at')} IN (${Prisma.join(days.map((d) => d.day))}) ORDER BY at DESC`
      : [];

    res.json({
      page,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      days: days.map((d) => ({ ...d, leads: leads.filter((l) => l.day === d.day).map(({ day: _d, ...l }) => l) })),
    });
  }),
);

const seenFilters = ['matched', 'unmatched', 'mobile', 'email', 'whatsapp', 'clicked'] as const;
const seenQuery = pageQuery.extend({
  filters: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',') : []))
    .pipe(z.array(z.enum(seenFilters))),
});

/** "Seen Leads": every evaluated lead grouped by local day, with LeadFlexAI-style filters. */
dashboardRouter.get(
  '/seen',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const { page, pageSize, q, filters } = seenQuery.parse(req.query);
    if (filters.includes('matched') && filters.includes('unmatched')) throw new HttpError(400, 'Choose matched or unmatched, not both');

    const parts: Prisma.Sql[] = [Prisma.sql`s."userId" = ${userId}`];
    if (q) parts.push(Prisma.sql`s.title ILIKE ${'%' + q + '%'}`);
    if (filters.includes('matched')) parts.push(Prisma.sql`cardinality(s."matchedKeywords") > 0`);
    if (filters.includes('unmatched')) parts.push(Prisma.sql`cardinality(s."matchedKeywords") = 0`);
    for (const c of ['mobile', 'email', 'whatsapp'] as const) {
      if (filters.includes(c)) parts.push(Prisma.sql`${c} = ANY(s.contacts)`);
    }
    if (filters.includes('clicked')) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "Attempt" a WHERE a."userId" = s."userId" AND a.fingerprint = s.fingerprint)`);
    }
    const where = Prisma.join(parts, ' AND ');
    const day = Prisma.raw(`to_char((s."firstSeenAt" AT TIME ZONE 'UTC') AT TIME ZONE '${tz().replace(/'/g, '')}', 'YYYY-MM-DD')`);

    const days = await db.$queryRaw<{ day: string; count: number }[]>`
      SELECT ${day} AS day, count(*)::int AS count FROM "SeenLead" s WHERE ${where}
      GROUP BY day ORDER BY day DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const total = (
      await db.$queryRaw<{ total: number }[]>`
        SELECT count(DISTINCT ${day})::int AS total FROM "SeenLead" s WHERE ${where}`
    )[0]?.total ?? 0;
    const leads = days.length
      ? await db.$queryRaw<Record<string, unknown>[]>`
          SELECT s.id, s.title, s.country, s.category, s."quantityText", s.intent, s."ageText", s.contacts, s.decision,
                 s.reasons, s."matchedKeywords", s."firstSeenAt", ${day} AS day,
                 EXISTS (SELECT 1 FROM "Attempt" a WHERE a."userId" = s."userId" AND a.fingerprint = s.fingerprint) AS clicked
          FROM "SeenLead" s WHERE ${where} AND ${day} IN (${Prisma.join(days.map((d) => d.day))})
          ORDER BY s."firstSeenAt" DESC`
      : [];

    res.json({
      page,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      days: days.map((d) => ({ ...d, leads: leads.filter((l) => l.day === d.day).map(({ day: _d, ...l }) => l) })),
    });
  }),
);

/** Installed extensions, so the client can see and revoke them. */
dashboardRouter.get(
  '/devices',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const devices = await db.device.findMany({
      where: { userId, revokedAt: null },
      select: { id: true, name: true, lastSeenAt: true, lastMode: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(devices);
  }),
);

dashboardRouter.delete(
  '/devices/:id',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const { count } = await db.device.updateMany({ where: { id: req.params.id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count === 0) throw new HttpError(404, 'Device not found');
    res.status(204).end();
  }),
);
