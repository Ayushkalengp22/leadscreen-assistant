import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../lib/config';
import { db } from '../lib/db';
import { authOf, newDeviceToken, requireAuth, signUserToken, verifyPassword } from '../lib/auth';
import { handle, HttpError } from '../lib/http';
import { credentialsSchema, deviceLoginSchema } from '../lib/schemas';

export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.loginRateLimit, standardHeaders: true, legacyHeaders: false });

async function checkCredentials(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });
  // Same error for unknown email and wrong password.
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new HttpError(401, 'Wrong email or password');
  return user;
}

const publicUser = (u: { id: string; email: string; name: string; planExpiresAt: Date | null }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  planExpiresAt: u.planExpiresAt,
});

/** Dashboard login. */
authRouter.post(
  '/login',
  loginLimiter,
  handle(async (req, res) => {
    const { email, password } = credentialsSchema.parse(req.body);
    const user = await checkCredentials(email, password);
    res.json({ token: signUserToken(user.id), user: publicUser(user) });
  }),
);

/** Extension sign-in: returns a device token shown only once. */
authRouter.post(
  '/device',
  loginLimiter,
  handle(async (req, res) => {
    const { email, password, deviceName } = deviceLoginSchema.parse(req.body);
    const user = await checkCredentials(email, password);
    const { token, hash } = newDeviceToken();
    const device = await db.device.create({ data: { userId: user.id, name: deviceName, tokenHash: hash } });
    res.status(201).json({ deviceToken: token, deviceId: device.id, user: publicUser(user) });
  }),
);

authRouter.get(
  '/me',
  requireAuth(),
  handle(async (req, res) => {
    const { userId, deviceId } = authOf(req);
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(401, 'Not signed in');
    res.json({ user: publicUser(user), deviceId: deviceId ?? null });
  }),
);
