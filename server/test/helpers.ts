import request from 'supertest';
import { createApp } from '../src/app';
import { db } from '../src/lib/db';
import { hashPassword } from '../src/lib/auth';

export const app = createApp();
export const api = () => request(app);

let n = 0;
/** A fresh user with a dashboard token and an extension device token. */
export async function newAccount(planExpiresAt: Date | null = null) {
  const email = `client${++n}-${Date.now()}@example.com`;
  const password = 'correct horse battery';
  const user = await db.user.create({ data: { email, name: `Client ${n}`, passwordHash: await hashPassword(password), planExpiresAt } });
  const login = await api().post('/api/auth/login').send({ email, password }).expect(200);
  const device = await api().post('/api/auth/device').send({ email, password, deviceName: 'Test Chrome' }).expect(201);
  return {
    user,
    email,
    password,
    userAuth: { Authorization: `Bearer ${login.body.token}` },
    deviceAuth: { Authorization: `Bearer ${device.body.deviceToken}` },
    deviceId: device.body.deviceId as string,
  };
}

export const seen = (fingerprint: string, extra: Record<string, unknown> = {}) => ({
  fingerprint,
  title: `Lead ${fingerprint}`,
  country: 'USA',
  category: [],
  quantityText: '10 Box',
  intent: 'Business Use',
  ageText: '5 mins ago',
  contacts: ['mobile'],
  decision: 'match',
  reasons: [],
  matchedKeywords: ['Imatinib'],
  ...extra,
});
