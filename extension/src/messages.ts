import type { Lead } from '@bla/shared';

/** Login / verification screens and wrong pages pause the run. */
export type PageState = 'ok' | 'no_cards' | 'login' | 'verification' | 'wrong_page';

export interface CardInfo {
  /** Stable key for this card element while the page is open. */
  key: string;
  lead: Lead;
  hasButton: boolean;
}

export interface ScanResult {
  url: string;
  state: PageState;
  cards: CardInfo[];
}

export type HighlightKind = 'match' | 'skip' | 'attempted';

export interface HighlightItem {
  key: string;
  kind: HighlightKind;
  label: string;
}

export type ToContent =
  | { type: 'SCAN' }
  | { type: 'HIGHLIGHT'; items: HighlightItem[] }
  | { type: 'CLICK'; key: string; fingerprint: string }
  | { type: 'SAMPLE' };

export type ClickResult = { ok: true } | { ok: false; error: string };

export type FromContent = { type: 'PAGE_CHANGED'; state: PageState; cardCount: number };
