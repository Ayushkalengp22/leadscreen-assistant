// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { detectPageState, findCards, findContactButton, parseCard, samplePageHtml } from '../src/content/dom';

const html = readFileSync(join(__dirname, '../mock/buyleads.html'), 'utf8');

beforeEach(() => {
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/i, '').replace(/<\/html>\s*$/i, '');
});

describe('mock BuyLeads page', () => {
  it('finds one card per lead, not the page layout', () => {
    const cards = findCards(document);
    expect(cards).toHaveLength(10);
    expect(cards.every((c) => c.classList.contains('bl-card'))).toBe(true);
    expect(detectPageState(document)).toBe('ok');
  });

  it('reads every field of a full card', () => {
    const lead = parseCard(findCards(document)[0]!);
    expect(lead).toEqual({
      title: 'Sevmed - 800',
      category: ['Kidney Drugs', 'Sevelamer Carbonate Tablet'],
      country: 'Austria',
      ageText: '15 mins ago',
      quantityText: '2 Box',
      intent: 'Personal Use',
      details: {
        Quantity: '2 Box',
        Strength: '800 mg',
        'I want this for': 'Personal Use',
        Buys: 'Anti Cancer Medicines',
        Engagement: 'Requirements: 3',
        Available: '📱',
      },
      buyer: { memberSince: '2 months', buys: 'Anti Cancer Medicines', requirements: 3 },
      contacts: ['mobile', 'email', 'whatsapp'],
    });
  });

  it('copes with a sparse card', () => {
    const lead = parseCard(findCards(document)[3]!);
    expect(lead.title).toBe('Andractim Androstanolone 2.5% Gel');
    expect(lead.country).toBe('Finland');
    expect(lead.quantityText).toBeNull();
    expect(lead.category).toEqual([]);
    expect(lead.contacts).toEqual([]);
  });

  it('ignores "Buyer also viewed" products', () => {
    const lead = parseCard(findCards(document)[6]!);
    expect(lead.title).toBe('Sildalist 140mg Tablets');
    expect(JSON.stringify(lead)).not.toMatch(/Tadalafil\)|120mg/);
    expect(lead.contacts).toEqual(['email']); // the GST icon is not a contact channel
    expect(lead.details['Port of Destination']).toBe('Toronto');
  });

  it('finds the button and pauses on login / verification screens', () => {
    expect(findContactButton(findCards(document)[0]!)?.tagName).toBe('BUTTON');
    document.getElementById('main')!.innerHTML = '<input type="password" />';
    expect(detectPageState(document)).toBe('login');
    document.body.insertAdjacentHTML('beforeend', '<div>Please verify you are human</div>');
    expect(detectPageState(document)).toBe('verification');
  });

  it('treats a single card on the page as a card, not the whole page', () => {
    const cards = findCards(document);
    cards.slice(1).forEach((c) => c.remove());
    expect(findCards(document)[0]?.classList.contains('bl-card')).toBe(true);
  });

  it('masks contact details in the support sample', () => {
    document.querySelector('.bl-title')!.textContent = 'Call +91 98765 43210 or a@b.com';
    const s = samplePageHtml(document);
    expect(s).not.toMatch(/98765|a@b\.com/);
    expect(s).toContain('Contact Buyer Now');
  });
});
