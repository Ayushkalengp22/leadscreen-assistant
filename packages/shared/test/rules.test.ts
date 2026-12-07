import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  createEvaluator,
  createKeywordMatcher,
  parseAgeMinutes,
  parseKeywordList,
  parseQuantity,
  type Rules,
} from '../src';
import { andractim, lupinHcg, nebimax, sevmed, sildalist, urenone } from './fixtures';

const sampleKeywords = parseKeywordList(
  readFileSync(new URL('../../../data/positive-keywords.txt', import.meta.url), 'utf8'),
);
const sampleNegatives = ['Peptides', 'Api', 'Andractim 2.5% Androstanolone Gel', 'Azelaic Acid Cream', 'Creams'];

const rules = (over: Partial<Rules> = {}): Rules => ({ ...DEFAULT_RULES, ...over });

describe('keyword matcher', () => {
  const m = createKeywordMatcher(['Hcg', 'Eplerenone', 'Nebivolol', 'Tablet', 'Bacillus Calmette-Guerin']);

  it('matches whole words, case-insensitively', () => {
    expect(m.find('5000iu Lupin Hcg Injection')).toEqual(['Hcg']);
    expect(m.find('URENONE 25mg Eplerenone')).toEqual(['Eplerenone']);
  });
  it('does not match inside another word', () => {
    expect(m.find('Hcgx booster')).toEqual([]);
  });
  it('tolerates plurals and punctuation', () => {
    expect(m.find('Nebimax-2.5 Nebivolol Tablets I.p.')).toEqual(['Nebivolol', 'Tablet']);
    expect(m.find('bacillus calmette guerin vaccine')).toEqual(['Bacillus Calmette-Guerin']);
  });
});

describe('parsers', () => {
  it('reads quantities without converting units', () => {
    expect(parseQuantity('2 Box')).toEqual({ value: 2, unit: 'box' });
    expect(parseQuantity('10 Strip')).toEqual({ value: 10, unit: 'strip' });
    expect(parseQuantity('4 Stripe')).toEqual({ value: 4, unit: 'strip' });
    expect(parseQuantity('1,000 Pieces')).toEqual({ value: 1000, unit: 'piece' });
    expect(parseQuantity('5 Boxes')).toEqual({ value: 5, unit: 'box' });
    expect(parseQuantity('as required')).toBeNull();
  });
  it('reads card ages', () => {
    expect(parseAgeMinutes('0 sec')).toBe(0);
    expect(parseAgeMinutes('15 mins ago')).toBe(15);
    expect(parseAgeMinutes('2 hr ago')).toBe(120);
    expect(parseAgeMinutes('14 hrs ago')).toBe(840);
    expect(parseAgeMinutes('Yesterday')).toBe(1440);
    expect(parseAgeMinutes('6th Dec')).toBeNull();
  });
});

describe('evaluator with the sample keyword list', () => {
  const ev = createEvaluator(
    rules({ positiveKeywords: sampleKeywords, negativeKeywords: sampleNegatives }),
  );

  it('loads the list', () => {
    expect(sampleKeywords.length).toBeGreaterThanOrEqual(20);
  });
  it('matches leads for listed products', () => {
    expect(ev.evaluate(lupinHcg)).toMatchObject({ decision: 'match', matchedKeywords: ['Hcg'] });
    expect(ev.evaluate(urenone).decision).toBe('match');
    expect(ev.evaluate(nebimax).decision).toBe('match');
  });
  it('skips personal-use enquiries by default', () => {
    const d = ev.evaluate(sevmed);
    expect(d.decision).toBe('skip');
    expect(d.reasons.map((r) => r.rule)).toContain('intent');
  });
  it('skips a lead hit by a negative keyword', () => {
    const d = ev.evaluate(andractim);
    expect(d.decision).toBe('skip');
    expect(d.reasons.map((r) => r.rule)).toContain('keyword');
  });
});

describe('individual rules', () => {
  it('negative keyword wins over a positive one', () => {
    const ev = createEvaluator(rules({ positiveKeywords: ['Androstanolone'], negativeKeywords: ['Gel'] }));
    const d = ev.evaluate(andractim);
    expect(d.matchedKeywords).toEqual(['Androstanolone']);
    expect(d.reasons).toEqual([{ rule: 'negative', message: 'Excluded keyword: Gel' }]);
  });

  it('location: blank allows all, list restricts', () => {
    expect(createEvaluator(rules()).evaluate(urenone).decision).toBe('match');
    const ev = createEvaluator(rules({ countries: ['Canada', 'USA'] }));
    expect(ev.evaluate(urenone).reasons[0]?.rule).toBe('location');
  });

  it('quantity: below minimum, unit mismatch, unreadable', () => {
    const ev = createEvaluator(rules({ minQuantity: { enabled: true, value: 5, unit: 'strip' } }));
    expect(ev.evaluate(urenone).decision).toBe('match'); // 10 Strip
    expect(ev.evaluate(nebimax).reasons[0]?.message).toMatch(/below 5/); // 4 Stripe
    expect(ev.evaluate(lupinHcg).reasons[0]?.message).toMatch(/not comparable/); // Piece
    expect(ev.evaluate(andractim).reasons[0]?.message).toMatch(/not readable/); // no quantity
  });

  it('contact: any vs all', () => {
    const any = createEvaluator(rules({ contact: { mode: 'any', channels: ['mobile', 'email'] } }));
    expect(any.evaluate(sildalist).reasons.map((r) => r.rule)).not.toContain('contact');
    const all = createEvaluator(rules({ contact: { mode: 'all', channels: ['mobile', 'email'] } }));
    expect(all.evaluate(sildalist).reasons.find((r) => r.rule === 'contact')?.message).toBe(
      'Missing contact: mobile',
    );
  });

  it('age: max minutes', () => {
    const ev = createEvaluator(rules({ maxAgeMinutes: 60 }));
    expect(ev.evaluate(sevmed).reasons.map((r) => r.rule)).not.toContain('age'); // 15 min
    expect(ev.evaluate(lupinHcg).reasons.map((r) => r.rule)).toContain('age'); // 2 hr
  });

  it('reports every failing rule, not just the first', () => {
    const ev = createEvaluator(
      rules({ positiveKeywords: ['Tadalafil'], countries: ['USA'], maxAgeMinutes: 60 }),
    );
    expect(ev.evaluate(lupinHcg).reasons.map((r) => r.rule)).toEqual(['keyword', 'location', 'age']);
  });
});
