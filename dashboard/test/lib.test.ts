import { describe, expect, it } from 'vitest';
import { query } from '../src/lib/api';
import { formatDay, plural } from '../src/lib/format';

describe('dashboard helpers', () => {
  it('builds query strings and drops empty values', () => {
    expect(query({ page: 2, q: '', filters: [] })).toBe('?page=2');
    expect(query({ page: 1, q: 'hcg', filters: ['email', 'mobile'] })).toBe('?page=1&q=hcg&filters=email%2Cmobile');
    expect(query({})).toBe('');
  });
  it('formats IST day strings without shifting the date', () => {
    expect(formatDay('2026-11-30')).toBe('Nov 30, 2026');
    expect(formatDay('2026-12-01')).toBe('Dec 1, 2026');
  });
  it('pluralises', () => {
    expect(plural(1, 'lead')).toBe('1 lead');
    expect(plural(3, 'lead')).toBe('3 leads');
  });
});
