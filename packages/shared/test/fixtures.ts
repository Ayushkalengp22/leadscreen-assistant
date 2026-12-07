import type { Lead } from '../src';

export function lead(partial: Partial<Lead>): Lead {
  return {
    title: '',
    category: [],
    country: null,
    ageText: null,
    quantityText: null,
    intent: null,
    details: {},
    buyer: { memberSince: null, buys: null, requirements: null },
    contacts: [],
    ...partial,
  };
}

/** Cards copied from the client's BuyLeads screenshots (Dec 2026). */
export const sevmed = lead({
  title: 'Sevmed - 800',
  category: ['Kidney Drugs', 'Sevelamer Carbonate Tablet'],
  country: 'Austria',
  ageText: '15 mins ago',
  quantityText: '2 Box',
  intent: 'Personal Use',
  details: { Quantity: '2 Box', Strength: '800 mg', 'I want this for': 'Personal Use' },
  buyer: { memberSince: '2 months', buys: 'Anti Cancer Medicines', requirements: 3 },
  contacts: ['mobile', 'email', 'whatsapp'],
});

export const lupinHcg = lead({
  title: '5000iu Lupin Hcg Injection',
  country: 'Austria',
  ageText: '2 hr ago',
  quantityText: '1 Piece',
  contacts: ['email'],
});

export const andractim = lead({
  title: 'Andractim Androstanolone 2.5% Gel',
  country: 'Finland',
  ageText: '2 hr ago',
});

export const urenone = lead({
  title: 'URENONE 25mg Eplerenone',
  country: 'Norway',
  ageText: '1 hr ago',
  quantityText: '10 Strip',
  contacts: ['mobile', 'whatsapp'],
});

export const nebimax = lead({
  title: 'Nebimax-2.5 Nebivolol Tablets I.p.',
  country: 'Croatia',
  ageText: '1 hr ago',
  quantityText: '4 Stripe',
  contacts: ['mobile'],
});

export const sildalist = lead({
  title: 'Sildalist 140mg Tablets',
  category: ['Erectile Dysfunction Medicine', 'Sildalist Tablets'],
  country: 'Canada',
  ageText: '0 sec',
  quantityText: '2 Box',
  intent: 'Personal Use',
  contacts: ['email'],
});
