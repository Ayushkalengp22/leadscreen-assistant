/**
 * Everything that depends on IndiaMART's page structure lives in this file.
 *
 * It was written against the mock page (mock/buyleads.html, built from screenshots) and
 * deliberately leans on visible text ("Contact Buyer Now", "Quantity", "I want this for")
 * rather than class names, which change more often. When real page samples arrive, adjust
 * the constants and heuristics here; nothing else should need to change.
 */
import type { ContactChannel, Lead } from '@bla/shared';
import type { PageState } from '../messages';

export const UI_ATTR = 'data-bla-ui'; // marks elements the extension injects (badges)

const CONTACT_BUTTON_TEXT = /^contact buyer now$/i;
const ALSO_VIEWED_TEXT = /^buyer also viewed/i;
const AGE_TEXT = /^(\d+\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|day|days)\b|just now|yesterday)/i;
const MEMBER_SINCE_TEXT = /^member since\s+(.+)$/i;
/** Page-level layout that is never part of a lead card. */
const PAGE_CHROME = 'header, nav, aside, footer, [role="navigation"], [role="banner"]';

/** Labels shown on cards as "Label : value". Matching is case-insensitive. */
const KNOWN_LABELS = [
  'Quantity',
  'Strength',
  'I want this for',
  'Preferred Payment Mode',
  'Port of Destination',
  'Preferred Incoterms',
  'Order Value',
  'Usage',
  'Dosage Form',
  'Packaging Size',
  'Buys',
  'Engagement',
  'Available',
].map((l) => l.toLowerCase());

/** Attribute words that reveal which contact channel an icon stands for. Order matters. */
const CONTACT_PATTERNS: [ContactChannel, RegExp][] = [
  ['whatsapp', /whatsapp|wa\.me/],
  ['email', /e-?mail|envelope|mailto/],
  ['mobile', /mobile|phone|call|tel:/],
];

function textOf(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isOurUi(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement;
  return !!el?.closest(`[${UI_ATTR}]`);
}

/** Text nodes matching `re`, scanned once (cheaper than reading every element's textContent). */
function textNodeParents(root: Node, re: RegExp): Element[] {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const out: Element[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement && re.test((n.textContent ?? '').replace(/\s+/g, ' ').trim()) && !isOurUi(n)) {
      out.push(n.parentElement);
    }
  }
  return out;
}

/** Prefer the real clickable element when the text sits in a span inside a button. */
function clickableFor(el: Element): Element {
  return el.closest('button, a, [role="button"]') ?? el;
}

/** Clickable elements labelled "Contact Buyer Now". */
export function findContactButtons(root: Document | Element): Element[] {
  const out = new Set<Element>(textNodeParents(root, CONTACT_BUTTON_TEXT).map(clickableFor));
  root.querySelectorAll('input[type="button"], input[type="submit"]').forEach((el) => {
    if (CONTACT_BUTTON_TEXT.test((el as HTMLInputElement).value.trim())) out.add(el);
  });
  return [...out];
}

/**
 * A card is the largest ancestor of a Contact Buyer Now button that contains no other such
 * button. This works whatever the card's markup or class names are.
 */
const SIGNATURE_KEY = 'bla-card-signature';

const cssEscape = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);

function signatureOf(el: Element): string {
  return [el.tagName.toLowerCase(), ...[...el.classList].sort().map((c) => `.${cssEscape(c)}`)].join('');
}

function learnedSelector(): string | null {
  try {
    return localStorage.getItem(SIGNATURE_KEY);
  } catch {
    return null;
  }
}

export function findCards(root: Document | Element): Element[] {
  const buttons = findContactButtons(root);
  const learned = learnedSelector();
  const cards = new Set<Element>();
  for (const btn of buttons) {
    const known = learned ? btn.closest(learned) : null;
    if (known && buttons.filter((b) => known.contains(b)).length === 1) {
      cards.add(known);
      continue;
    }
    let card: Element = btn;
    while (card.parentElement && card.parentElement !== root) {
      const parent = card.parentElement;
      if (buttons.some((b) => b !== btn && parent.contains(b))) break;
      // With a single card on the page, don't swallow the page layout (header, sidebar...).
      if (parent === parent.ownerDocument.body || parent.querySelector(PAGE_CHROME)) break;
      card = parent;
    }
    cards.add(card);
  }
  // Remember the card's shape when 2+ cards agree, for pages that show a single card.
  const list = [...cards];
  const sigs = new Set(list.map(signatureOf));
  if (list.length >= 2 && sigs.size === 1) {
    const sig = [...sigs][0]!;
    if (sig.includes('.') && sig !== learned) {
      try {
        localStorage.setItem(SIGNATURE_KEY, sig);
      } catch {
        /* storage unavailable */
      }
    }
  }
  return list;
}

export function findContactButton(card: Element): HTMLElement | null {
  const leaf = findContactButtons(card)[0];
  return leaf ? (clickableFor(leaf) as HTMLElement) : null;
}

/** The "Buyer also viewed" block. Its products must never trigger a keyword match. */
function findAlsoViewed(card: Element, button: Element | null): Element | null {
  const heading = textNodeParents(card, ALSO_VIEWED_TEXT)[0];
  if (!heading) return null;
  let region: Element = heading;
  for (let p = region.parentElement; p && p !== card; p = p.parentElement) {
    if (button && p.contains(button)) break;
    if (p.querySelector('h1, h2, h3, h4') || textNodeParents(p, AGE_TEXT).length > 0) break;
    region = p;
  }
  return region;
}

/** Visible text fragments of the card in document order, minus our UI and the excluded region. */
function tokens(card: Element, exclude: Element | null): string[] {
  const doc = card.ownerDocument;
  const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) continue;
    if (exclude?.contains(n) || isOurUi(n)) continue;
    const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (t) out.push(t);
  }
  return out;
}

function stripColon(s: string): string {
  return s.replace(/^:\s*/, '').replace(/\s*:$/, '').trim();
}

/** Turn the token stream into label → value pairs. */
function labelValues(toks: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < toks.length; i++) {
    const raw = toks[i]!;
    const label = stripColon(raw);
    const next = toks[i + 1];
    const isLabel = KNOWN_LABELS.includes(label.toLowerCase()) || raw.endsWith(':') || (next?.startsWith(':') ?? false);
    if (!isLabel || !label || label.length > 40) continue;
    let j = i + 1;
    let value = stripColon(toks[j] ?? '');
    if (!value && toks[j] !== undefined) value = stripColon(toks[++j] ?? '');
    if (value && !KNOWN_LABELS.includes(value.toLowerCase())) {
      out[label] = value;
      i = j;
    }
  }
  return out;
}

function findCategory(toks: string[]): string[] {
  const i = toks.findIndex((t) => t === '>' || t === '›');
  if (i <= 0) return [];
  const path = [toks[i - 1]!];
  for (let j = i; toks[j] === '>' || toks[j] === '›'; j += 2) {
    if (toks[j + 1]) path.push(toks[j + 1]!);
  }
  return path;
}

function findContacts(card: Element, exclude: Element | null): ContactChannel[] {
  const found = new Set<ContactChannel>();
  card.querySelectorAll('*').forEach((el) => {
    if (exclude?.contains(el) || isOurUi(el)) return;
    const attrs = ['class', 'title', 'aria-label', 'alt', 'src', 'href', 'data-icon']
      .map((a) => el.getAttribute(a) ?? '')
      .join(' ')
      .toLowerCase();
    if (!attrs.trim()) return;
    for (const [channel, re] of CONTACT_PATTERNS) {
      if (re.test(attrs)) {
        found.add(channel);
        break;
      }
    }
  });
  return (['mobile', 'email', 'whatsapp'] as ContactChannel[]).filter((c) => found.has(c));
}

const ci = (obj: Record<string, string>, key: string): string | null => {
  const k = Object.keys(obj).find((x) => x.toLowerCase() === key.toLowerCase());
  return k ? obj[k]! : null;
};

export function parseCard(card: Element): Lead {
  const button = findContactButton(card);
  const alsoViewed = findAlsoViewed(card, button);
  const toks = tokens(card, alsoViewed);

  const titleEl = card.querySelector('h1, h2, h3, h4, [class*="title" i]');
  const title = (titleEl && !alsoViewed?.contains(titleEl) ? textOf(titleEl) : null) || toks[0] || '';

  const ageIdx = toks.findIndex((t) => AGE_TEXT.test(t));
  const ageText = ageIdx >= 0 ? toks[ageIdx]! : null;
  // The country follows the age on the card ("15 mins ago  🇦🇹 Austria"); flags are skipped.
  const after = ageIdx >= 0 ? toks.slice(ageIdx + 1, ageIdx + 3).find((t) => /\p{L}/u.test(t)) : undefined;
  const country = after && !after.startsWith(':') && !KNOWN_LABELS.includes(stripColon(after).toLowerCase()) ? after : null;

  const details = labelValues(toks);
  const memberTok = toks.find((t) => MEMBER_SINCE_TEXT.test(t));
  const reqMatch = (ci(details, 'Engagement') ?? '').match(/requirements?\s*:?\s*(\d+)/i);

  return {
    title,
    category: findCategory(toks),
    country,
    ageText,
    quantityText: ci(details, 'Quantity'),
    intent: ci(details, 'I want this for'),
    details,
    buyer: {
      memberSince: memberTok ? memberTok.match(MEMBER_SINCE_TEXT)![1]!.trim() : null,
      buys: ci(details, 'Buys'),
      requirements: reqMatch ? Number(reqMatch[1]) : null,
    },
    contacts: findContacts(card, alsoViewed),
  };
}

export function detectPageState(doc: Document): PageState {
  const body = (doc.body?.textContent ?? '').toLowerCase();
  if (doc.querySelector('iframe[src*="captcha" i], iframe[src*="recaptcha" i], .g-recaptcha') || /verify (that )?you are (a )?human|security check/.test(body)) {
    return 'verification';
  }
  const password = doc.querySelector('input[type="password"]');
  if (password || /\/login|signin/i.test(doc.location?.pathname ?? '')) return 'login';
  return findContactButtons(doc).length > 0 ? 'ok' : 'no_cards';
}

/** Card HTML with images, scripts and contact details stripped, for tuning this file. */
export function samplePageHtml(doc: Document, max = 6): string {
  const cards = findCards(doc).slice(0, max);
  const cleaned = cards.map((card) => {
    const clone = card.cloneNode(true) as Element;
    clone.querySelectorAll(`[${UI_ATTR}], script, style, svg`).forEach((e) => e.remove());
    clone.querySelectorAll('img').forEach((img) => img.setAttribute('src', ''));
    clone.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
    return clone.outerHTML
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, 'x@x.x')
      .replace(/\+?\d[\d\s-]{8,}\d/g, '0000000000');
  });
  return `<!-- ${doc.location?.href} | ${new Date().toISOString()} | ${cards.length} cards -->\n${cleaned.join('\n\n')}`;
}
