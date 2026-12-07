import { fingerprintLead } from '@bla/shared';
import type { ClickResult, FromContent, HighlightItem, ScanResult, ToContent } from '../messages';
import { UI_ATTR, detectPageState, findCards, findContactButton, parseCard, samplePageHtml } from './dom';

const KEY_ATTR = 'data-bla-key';
let seq = 0;

function keyFor(card: Element): string {
  let key = card.getAttribute(KEY_ATTR);
  if (!key) {
    key = `c${++seq}`;
    card.setAttribute(KEY_ATTR, key);
  }
  return key;
}

function cardByKey(key: string): Element | null {
  return document.querySelector(`[${KEY_ATTR}="${key}"]`);
}

function scan(): ScanResult {
  const state = detectPageState(document);
  const cards =
    state === 'ok'
      ? findCards(document).map((el) => ({ key: keyFor(el), lead: parseCard(el), hasButton: !!findContactButton(el) }))
      : [];
  return { url: location.href, state, cards };
}

const COLORS = { match: '#16a34a', skip: '#9ca3af', attempted: '#7c3aed' } as const;

function highlight(items: HighlightItem[]): void {
  document.querySelectorAll(`[${UI_ATTR}="badge"]`).forEach((b) => b.remove());
  document.querySelectorAll<HTMLElement>(`[${KEY_ATTR}]`).forEach((c) => (c.style.outline = ''));
  for (const item of items) {
    const card = cardByKey(item.key) as HTMLElement | null;
    if (!card) continue;
    const color = COLORS[item.kind];
    card.style.outline = `3px solid ${color}`;
    card.style.outlineOffset = '-3px';
    // Float the badge over the card's corner so it never changes the page's own layout.
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    const badge = document.createElement('div');
    badge.setAttribute(UI_ATTR, 'badge');
    badge.textContent = item.label;
    badge.style.cssText =
      `position:absolute;top:0;left:0;z-index:2147483646;max-width:70%;pointer-events:none;` +
      `background:${color};color:#fff;font:600 12px/1.4 system-ui,sans-serif;padding:3px 10px;border-bottom-right-radius:6px;`;
    card.append(badge);
  }
}

/** One click on Contact Buyer Now, only if the card is still there with the same details. */
function click(key: string, fingerprint: string): ClickResult {
  const card = cardByKey(key);
  if (!card || !card.isConnected) return { ok: false, error: 'Card is no longer on the page' };
  if (detectPageState(document) !== 'ok') return { ok: false, error: 'Page needs attention' };
  if (fingerprintLead(parseCard(card)) !== fingerprint) return { ok: false, error: 'Card details changed' };
  const button = findContactButton(card);
  if (!button) return { ok: false, error: 'Contact Buyer Now button not found' };
  if ((button as HTMLButtonElement).disabled || button.getAttribute('aria-disabled') === 'true') {
    return { ok: false, error: 'Contact Buyer Now button is disabled' };
  }
  button.click();
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg: ToContent, _sender, sendResponse) => {
  switch (msg.type) {
    case 'SCAN':
      sendResponse(scan());
      break;
    case 'HIGHLIGHT':
      highlight(msg.items);
      sendResponse(true);
      break;
    case 'CLICK':
      sendResponse(click(msg.key, msg.fingerprint));
      break;
    case 'SAMPLE':
      sendResponse(samplePageHtml(document));
      break;
  }
  return false;
});

// Tell the side panel when the set of cards or the page state changes (new leads, login screen...).
let lastSignature = '';
let timer: ReturnType<typeof setTimeout> | undefined;
new MutationObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const state = detectPageState(document);
    const cards = state === 'ok' ? findCards(document) : [];
    const signature = `${state}|${cards.length}|${cards.map((c) => c.getAttribute(KEY_ATTR) ?? '?').join(',')}`;
    if (signature === lastSignature) return;
    lastSignature = signature;
    const msg: FromContent = { type: 'PAGE_CHANGED', state, cardCount: cards.length };
    chrome.runtime.sendMessage(msg).catch(() => {
      /* side panel closed */
    });
  }, 600);
}).observe(document.documentElement, { childList: true, subtree: true });
