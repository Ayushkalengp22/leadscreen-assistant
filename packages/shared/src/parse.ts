import type { Quantity } from './types';

const UNIT_ALIASES: Record<string, string> = {
  pc: 'piece',
  pcs: 'piece',
  piece: 'piece',
  pieces: 'piece',
  no: 'piece',
  nos: 'piece',
  unit: 'piece',
  units: 'piece',
  stripe: 'strip',
  stripes: 'strip',
  strips: 'strip',
  boxes: 'box',
  tabs: 'tablet',
  tab: 'tablet',
  tablets: 'tablet',
  capsules: 'capsule',
  caps: 'capsule',
  vials: 'vial',
  bottles: 'bottle',
  packs: 'pack',
  packets: 'packet',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  grams: 'gram',
  gm: 'gram',
  g: 'gram',
};

/** Normalise a unit to a singular, lowercase form. Units are never converted into one another. */
export function normalizeUnit(raw: string): string {
  const u = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (UNIT_ALIASES[u]) return UNIT_ALIASES[u];
  if (u.endsWith('es') && u.length > 4 && /(x|s|ch|sh)es$/.test(u)) return u.slice(0, -2);
  if (u.endsWith('s') && u.length > 3) return u.slice(0, -1);
  return u;
}

/** "2 Box" → {2, "box"}; "1,000 Pieces" → {1000, "piece"}; "Ten boxes" → null. */
export function parseQuantity(text: string | null | undefined): Quantity | null {
  if (!text) return null;
  const m = text.trim().match(/^(\d[\d,]*(?:\.\d+)?)\s*([A-Za-z][A-Za-z .]*)?/);
  if (!m || !m[1]) return null;
  const value = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const unitRaw = m[2]?.trim().split(/\s+/)[0];
  return { value, unit: unitRaw ? normalizeUnit(unitRaw) : null };
}

/**
 * Age shown on the card, in minutes. "0 sec" → 0, "15 mins ago" → 15, "2 hr ago" → 120,
 * "Yesterday" → 1440. Returns null when the text cannot be read (e.g. a date like "6th Dec").
 */
export function parseAgeMinutes(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.toLowerCase().trim();
  if (/^(just now|now)$/.test(t)) return 0;
  if (t.startsWith('yesterday')) return 1440;
  const m = t.match(/(\d+)\s*(sec|second|min|minute|hr|hour|day|week|month)s?\b/);
  if (!m || !m[1] || !m[2]) return null;
  const n = Number(m[1]);
  const factor: Record<string, number> = {
    sec: 1 / 60,
    second: 1 / 60,
    min: 1,
    minute: 1,
    hr: 60,
    hour: 60,
    day: 1440,
    week: 10080,
    month: 43200,
  };
  return n * (factor[m[2]] ?? NaN);
}
