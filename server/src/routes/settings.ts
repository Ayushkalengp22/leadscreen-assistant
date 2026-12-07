import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { db } from '../lib/db';
import { authOf, requireAuth } from '../lib/auth';
import { handle, HttpError } from '../lib/http';
import { DEFAULT_LIMITS, DEFAULT_RULES, settingsUpdateSchema } from '../lib/schemas';

export const settingsRouter = Router();
settingsRouter.use(requireAuth());

async function current(userId: string) {
  const s = await db.settings.findUnique({ where: { userId } });
  return s
    ? { rules: s.rules, limits: s.limits, version: s.version, updatedAt: s.updatedAt }
    : { rules: DEFAULT_RULES, limits: DEFAULT_LIMITS, version: 0, updatedAt: null };
}

/** Rules and limits, shared by the dashboard and the extension. */
settingsRouter.get(
  '/',
  handle(async (req, res) => {
    res.json(await current(authOf(req).userId));
  }),
);

/**
 * Save rules and limits. The client sends the version it edited; if someone else saved in the
 * meantime the request fails with 409 and the current settings, so nothing is silently lost.
 */
settingsRouter.put(
  '/',
  handle(async (req, res) => {
    const { userId } = authOf(req);
    const parsed = settingsUpdateSchema.parse(req.body);
    const { version } = parsed;
    // Validated plain objects; Prisma's Json input type just needs the cast.
    const rules = parsed.rules as unknown as Prisma.InputJsonObject;
    const limits = parsed.limits as unknown as Prisma.InputJsonObject;
    const saved = await db.$transaction(async (tx) => {
      const existing = await tx.settings.findUnique({ where: { userId } });
      const currentVersion = existing?.version ?? 0;
      if (version !== currentVersion) return null;
      if (!existing) return tx.settings.create({ data: { userId, rules, limits, version: 1 } });
      // Compare-and-set on the version, so two concurrent saves can't both win.
      const { count } = await tx.settings.updateMany({
        where: { userId, version: currentVersion },
        data: { rules, limits, version: { increment: 1 } },
      });
      return count === 1 ? tx.settings.findUnique({ where: { userId } }) : null;
    });
    if (!saved) throw new HttpError(409, 'Settings were changed elsewhere', { current: await current(userId) });
    res.json({ rules: saved.rules, limits: saved.limits, version: saved.version, updatedAt: saved.updatedAt });
  }),
);
