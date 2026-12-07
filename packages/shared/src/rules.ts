import type { Decision, Lead, Rules, SkipReason } from './types';
import { createKeywordMatcher, type KeywordMatcher } from './keywords';
import { normalize } from './text';
import { parseAgeMinutes, parseQuantity } from './parse';
import { fingerprintLead } from './fingerprint';

export interface Evaluator {
  evaluate(lead: Lead): Decision;
}

/**
 * Build an evaluator once per rule set (keyword regexes are compiled here), then call
 * evaluate() for every card. Every rule runs, so the user sees all reasons a lead was skipped.
 * A rule whose input field is missing or unreadable skips the lead for that rule.
 */
export function createEvaluator(rules: Rules): Evaluator {
  const positive: KeywordMatcher = createKeywordMatcher(rules.positiveKeywords);
  const negative: KeywordMatcher = createKeywordMatcher(rules.negativeKeywords);
  const countries = new Set(rules.countries.map(normalize).filter(Boolean));
  const intentTerms = rules.excludeIntents.terms.map(normalize).filter(Boolean);

  return {
    evaluate(lead: Lead): Decision {
      const reasons: SkipReason[] = [];
      // Only the requested product title and its category count. "Buyer also viewed" cards never do.
      const matchText = [lead.title, ...lead.category].join(' | ');

      const matchedKeywords = positive.find(matchText);
      if (rules.positiveKeywords.length > 0 && matchedKeywords.length === 0) {
        reasons.push({ rule: 'keyword', message: 'No product keyword matched' });
      }

      const excluded = negative.find(matchText);
      if (excluded.length > 0) {
        reasons.push({ rule: 'negative', message: `Excluded keyword: ${excluded.join(', ')}` });
      }

      if (countries.size > 0) {
        if (!lead.country) {
          reasons.push({ rule: 'location', message: 'Location not shown' });
        } else if (!countries.has(normalize(lead.country))) {
          reasons.push({ rule: 'location', message: `Location not selected: ${lead.country}` });
        }
      }

      if (rules.minQuantity.enabled) {
        const q = parseQuantity(lead.quantityText);
        const wantUnit = rules.minQuantity.unit;
        if (!q) {
          reasons.push({ rule: 'quantity', message: 'Quantity not readable' });
        } else if (wantUnit && q.unit !== wantUnit) {
          reasons.push({
            rule: 'quantity',
            message: `Unit "${q.unit ?? 'none'}" is not comparable with "${wantUnit}"`,
          });
        } else if (q.value < rules.minQuantity.value) {
          reasons.push({
            rule: 'quantity',
            message: `Quantity ${q.value} is below ${rules.minQuantity.value}`,
          });
        }
      }

      if (rules.excludeIntents.enabled && lead.intent) {
        const intent = normalize(lead.intent);
        const hit = intentTerms.find((t) => intent.includes(t));
        if (hit) reasons.push({ rule: 'intent', message: `Buyer intent: ${lead.intent}` });
      }

      if (rules.contact.mode !== 'off' && rules.contact.channels.length > 0) {
        const has = rules.contact.channels.map((c) => lead.contacts.includes(c));
        const ok = rules.contact.mode === 'all' ? has.every(Boolean) : has.some(Boolean);
        if (!ok) {
          const missing = rules.contact.channels.filter((_, i) => !has[i]);
          reasons.push({ rule: 'contact', message: `Missing contact: ${missing.join(', ')}` });
        }
      }

      if (rules.maxAgeMinutes !== null) {
        const age = parseAgeMinutes(lead.ageText);
        if (age === null) {
          reasons.push({ rule: 'age', message: 'Lead age not readable' });
        } else if (age > rules.maxAgeMinutes) {
          reasons.push({ rule: 'age', message: `Older than ${rules.maxAgeMinutes} min (${lead.ageText})` });
        }
      }

      return {
        decision: reasons.length === 0 ? 'match' : 'skip',
        matchedKeywords,
        reasons,
        fingerprint: fingerprintLead(lead),
      };
    },
  };
}
