import type { Limits, Rules } from '@bla/shared';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const TOKEN_KEY = 'bla.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message);
  }
}

/** Called when the server says the session is gone; set by the auth provider. */
let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, (json as { error?: string } | null)?.error ?? `HTTP ${res.status}`, json);
  }
  return json as T;
}

// ---- response types (mirror server/src/routes) ----

export interface User {
  id?: string;
  name: string;
  email: string;
  planExpiresAt: string | null;
}

export interface Summary {
  user: User & { planActive: boolean };
  bot: { online: boolean; mode: string; message: string | null; lastSeenAt: string | null; deviceName: string | null };
  today: { date: string; attempts: number; captured: number; dailyLimit: number };
  week: { used: number; max: number };
  pendingReview: number;
  seenToday: { seen: number; matched: number };
  timeZone: string;
}

export interface Day<L> {
  day: string;
  count: number;
  leads: L[];
}

export interface Paged<L> {
  page: number;
  pageCount: number;
  days: Day<L>[];
}

export interface SuccessfulLead {
  id: string;
  title: string;
  at: string;
}

export interface SeenLead {
  id: string;
  title: string;
  country: string | null;
  category: string[];
  quantityText: string | null;
  intent: string | null;
  ageText: string | null;
  contacts: ('mobile' | 'email' | 'whatsapp')[];
  decision: 'match' | 'skip';
  reasons: string[];
  matchedKeywords: string[];
  firstSeenAt: string;
  clicked: boolean;
}

export interface SettingsDoc {
  rules: Rules;
  limits: Limits;
  version: number;
  updatedAt: string | null;
}

export interface Device {
  id: string;
  name: string;
  lastSeenAt: string | null;
  lastMode: string | null;
  createdAt: string;
}

export const SEEN_FILTERS = ['matched', 'unmatched', 'mobile', 'email', 'whatsapp', 'clicked'] as const;
export type SeenFilter = (typeof SEEN_FILTERS)[number];

export function query(params: Record<string, string | number | undefined | string[]>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    sp.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}
