import { z } from 'zod';
import { DEFAULT_LIMITS, DEFAULT_RULES, type Limits, type Rules } from '@bla/shared';

const channel = z.enum(['mobile', 'email', 'whatsapp']);

export const rulesSchema: z.ZodType<Rules> = z.object({
  positiveKeywords: z.array(z.string().trim().min(1).max(200)).max(5000),
  negativeKeywords: z.array(z.string().trim().min(1).max(200)).max(2000),
  countries: z.array(z.string().trim().min(1).max(100)).max(300),
  minQuantity: z.object({ enabled: z.boolean(), value: z.number().min(0), unit: z.string().max(30).nullable() }),
  excludeIntents: z.object({ enabled: z.boolean(), terms: z.array(z.string().max(50)).max(20) }),
  contact: z.object({ mode: z.enum(['off', 'any', 'all']), channels: z.array(channel).max(3) }),
  maxAgeMinutes: z.number().int().min(0).nullable(),
});

export const limitsSchema: z.ZodType<Limits> = z.object({
  sessionAllocation: z.number().int().min(0).max(25),
  dailyAttemptLimit: z.number().int().min(0).max(100),
  weeklyMax: z.number().int().min(0).max(25),
});

export const settingsUpdateSchema = z.object({
  rules: rulesSchema,
  limits: limitsSchema,
  /** The version the client edited. A stale version is rejected with 409. */
  version: z.number().int().min(0),
});

export const seenLeadSchema = z.object({
  fingerprint: z.string().min(1).max(64),
  title: z.string().max(500),
  country: z.string().max(100).nullable(),
  category: z.array(z.string().max(200)).max(10),
  quantityText: z.string().max(100).nullable(),
  intent: z.string().max(100).nullable(),
  ageText: z.string().max(50).nullable(),
  contacts: z.array(channel).max(3),
  decision: z.enum(['match', 'skip']),
  reasons: z.array(z.string().max(300)).max(10),
  matchedKeywords: z.array(z.string().max(200)).max(50),
});

export const attemptSchema = z.object({
  id: z.string().min(1).max(64),
  fingerprint: z.string().min(1).max(64),
  title: z.string().max(500),
  at: z.number().int().positive(),
  status: z.enum(['pending_review', 'confirmed', 'not_captured']),
  reviewedAt: z.number().int().positive().optional(),
});

export const eventsSchema = z.object({
  heartbeat: z.object({ mode: z.string().max(30), message: z.string().max(500).nullable() }).optional(),
  seen: z.array(seenLeadSchema).max(300).default([]),
  attempts: z.array(attemptSchema).max(200).default([]),
});

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

export const deviceLoginSchema = credentialsSchema.extend({
  deviceName: z.string().trim().min(1).max(100).default('Chrome extension'),
});

export { DEFAULT_LIMITS, DEFAULT_RULES };
