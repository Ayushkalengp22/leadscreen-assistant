import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { db } from './db';
import { HttpError } from './http';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

/** Dashboard sessions: short-lived JWT. */
export function signUserToken(userId: string): string {
  return jwt.sign({ sub: userId, typ: 'user' }, config.jwtSecret, { expiresIn: '7d' });
}

/** Extension installs: random opaque token; only its SHA-256 is stored. */
export function newDeviceToken(): { token: string; hash: string } {
  const token = `bla_${randomBytes(32).toString('base64url')}`;
  return { token, hash: hashDeviceToken(token) };
}

export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: { userId: string; deviceId?: string };
  }
}

/** Accepts a dashboard JWT or an extension device token. */
async function resolve(req: Request): Promise<{ userId: string; deviceId?: string } | null> {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  if (token.startsWith('bla_')) {
    const device = await db.device.findUnique({ where: { tokenHash: hashDeviceToken(token) } });
    if (!device || device.revokedAt) return null;
    return { userId: device.userId, deviceId: device.id };
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (payload.typ !== 'user' || typeof payload.sub !== 'string') return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

export function requireAuth(kind: 'any' | 'user' | 'device' = 'any') {
  return (req: Request, _res: Response, next: NextFunction) => {
    resolve(req)
      .then((auth) => {
        if (!auth) throw new HttpError(401, 'Not signed in');
        if (kind === 'device' && !auth.deviceId) throw new HttpError(403, 'Extension token required');
        if (kind === 'user' && auth.deviceId) throw new HttpError(403, 'Dashboard login required');
        req.auth = auth;
        next();
      })
      .catch(next);
  };
}

export function authOf(req: Request): { userId: string; deviceId?: string } {
  if (!req.auth) throw new HttpError(401, 'Not signed in');
  return req.auth;
}
