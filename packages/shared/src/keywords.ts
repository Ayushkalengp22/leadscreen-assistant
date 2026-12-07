import { normalize } from './text';

export interface KeywordMatcher {
  /** Keywords (as originally written) found in the text. */
  find(text: string): string[];
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-word / whole-phrase matcher. "Hcg" matches "Lupin Hcg Injection" but not "Hcgx".
 * A trailing plural ("s"/"es") on the last word is tolerated: "Tablet" matches "Tablets".
 */
export function createKeywordMatcher(keywords: string[]): KeywordMatcher {
  const compiled: { original: string; re: RegExp }[] = [];
  const seen = new Set<string>();
  for (const original of keywords) {
    const norm = normalize(original);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const pattern = norm.split(' ').map(escape).join(' ');
    compiled.push({ original, re: new RegExp(`(?:^| )${pattern}(?:e?s)?(?= |$)`) });
  }
  return {
    find(text: string): string[] {
      const norm = normalize(text);
      if (!norm) return [];
      return compiled.filter((k) => k.re.test(norm)).map((k) => k.original);
    },
  };
}
