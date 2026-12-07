export type ContactChannel = 'mobile' | 'email' | 'whatsapp';

export interface Quantity {
  value: number;
  /** Normalised singular unit, e.g. "box", "strip", "piece". Null when no unit was shown. */
  unit: string | null;
}

/** One BuyLead card, as read from the IndiaMART page before it is accessed. */
export interface Lead {
  title: string;
  /** Category path shown under the card, e.g. ["Kidney Drugs", "Sevelamer Carbonate Tablet"]. */
  category: string[];
  country: string | null;
  /** Raw age text, e.g. "15 mins ago". */
  ageText: string | null;
  quantityText: string | null;
  /** Value of "I want this for", e.g. "Personal Use". */
  intent: string | null;
  /** Every label/value pair shown on the card (Quantity, Strength, Port of Destination...). */
  details: Record<string, string>;
  buyer: {
    memberSince: string | null;
    buys: string | null;
    requirements: number | null;
  };
  contacts: ContactChannel[];
}

export interface Rules {
  positiveKeywords: string[];
  negativeKeywords: string[];
  /** Empty list allows every location. */
  countries: string[];
  minQuantity: { enabled: boolean; value: number; unit: string | null };
  excludeIntents: { enabled: boolean; terms: string[] };
  contact: { mode: 'off' | 'any' | 'all'; channels: ContactChannel[] };
  /** Null disables the age rule. */
  maxAgeMinutes: number | null;
}

export type RuleName = 'keyword' | 'negative' | 'location' | 'quantity' | 'intent' | 'contact' | 'age';

export interface SkipReason {
  rule: RuleName;
  message: string;
}

export interface Decision {
  decision: 'match' | 'skip';
  matchedKeywords: string[];
  reasons: SkipReason[];
  fingerprint: string;
}

export type AttemptStatus = 'pending_review' | 'confirmed' | 'not_captured';

export interface Attempt {
  id: string;
  fingerprint: string;
  title: string;
  /** Epoch ms when Contact Buyer Now was dispatched. */
  at: number;
  status: AttemptStatus;
  reviewedAt?: number;
}

export interface Limits {
  /** Credits the user allocated to the current run. */
  sessionAllocation: number;
  /** Max attempts (any status) per local calendar day. */
  dailyAttemptLimit: number;
  /** Max chargeable attempts in a rolling 7-day window. Default 25. */
  weeklyMax: number;
}

export const DEFAULT_RULES: Rules = {
  positiveKeywords: [],
  negativeKeywords: [],
  countries: [],
  minQuantity: { enabled: false, value: 1, unit: null },
  excludeIntents: { enabled: true, terms: ['personal', 'retail', 'sample'] },
  contact: { mode: 'off', channels: [] },
  maxAgeMinutes: null,
};

export const DEFAULT_LIMITS: Limits = {
  sessionAllocation: 0,
  dailyAttemptLimit: 5,
  weeklyMax: 25,
};
