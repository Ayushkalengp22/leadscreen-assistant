// Fills ONE existing account with sample leads for the last 8 days, for local demos only.
// Usage: npm run seed-demo -w @bla/server -- demo@example.com
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DEFAULT_LIMITS, DEFAULT_RULES, createEvaluator, parseKeywordList, type ContactChannel, type Lead } from '@bla/shared';
import { db } from '../lib/db';
import { newDeviceToken } from '../lib/auth';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run seed-demo -- <email of an existing account>');
  process.exit(1);
}
const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
if (!user) {
  console.error(`No account ${email}. Create it first with npm run create-user.`);
  process.exit(1);
}
if (await db.seenLead.count({ where: { userId: user.id } })) {
  console.error('This account already has leads; refusing to add demo data to it.');
  process.exit(1);
}

const keywords = parseKeywordList(readFileSync(new URL('../../../data/positive-keywords.txt', import.meta.url), 'utf8'));
const rules = { ...DEFAULT_RULES, positiveKeywords: keywords, negativeKeywords: ['Peptides', 'Api', 'Azelaic Acid Cream', 'Creams'] };
await db.settings.upsert({ where: { userId: user.id }, create: { userId: user.id, rules: rules as object, limits: DEFAULT_LIMITS as object }, update: {} });

const POOL: [string, string, string, string | null, ContactChannel[]][] = [
  ['Imatinib Mesylate 400mg Tablets', 'United Kingdom', '30 Box', 'Business Use', ['mobile', 'email']],
  ['Modalert 200 Modafinil Tablets', 'USA', '100 Strip', 'Resale', ['mobile', 'email', 'whatsapp']],
  ['URENONE 25mg Eplerenone', 'Norway', '10 Strip', 'Business Use', ['mobile', 'whatsapp']],
  ['Letrozole 2.5mg Tablets', 'Australia', '50 Strip', 'Business Use', ['mobile', 'whatsapp']],
  ['5000iu Lupin Hcg Injection', 'Austria', '1 Piece', null, ['email']],
  ['Sevmed - 800', 'Austria', '2 Box', 'Personal Use', ['mobile', 'email', 'whatsapp']],
  ['Weight Gain Capsule', 'Switzerland', '3 Bottle', 'Personal Use', ['email']],
  ['Collagen Peptides Powder', 'Canada', '100 Kg', 'Business Use', ['mobile', 'email']],
  ['Ivermectin 12mg Tablets', 'Peru', '500 Strip', 'Resale', ['email']],
  ['Azelaic Acid Cream', 'Australia', '50 Piece', null, ['mobile']],
  ['Abiraterone Acetate 250mg Tablets', 'USA', '20 Box', 'Business Use', ['mobile', 'email', 'whatsapp']],
  ['Vitamin C Effervescent Tablets', 'UAE', '200 Box', 'Business Use', ['mobile']],
];

const evaluator = createEvaluator(rules);
const deviceToken = newDeviceToken();
const device = await db.device.create({
  data: { userId: user.id, name: 'Demo Chrome (sample data)', tokenHash: deviceToken.hash, lastSeenAt: new Date(Date.now() - 20 * 60_000), lastMode: 'idle' },
});

let seen = 0;
let attempts = 0;
for (let daysAgo = 7; daysAgo >= 0; daysAgo--) {
  const perDay = 4 + ((daysAgo * 5) % 7);
  let capturedToday = 0;
  for (let i = 0; i < perDay; i++) {
    const [title, country, qty, intent, contacts] = POOL[(daysAgo * 3 + i) % POOL.length]!;
    const lead: Lead = {
      title,
      category: [],
      country,
      ageText: `${5 + i * 7} mins ago`,
      quantityText: qty,
      intent,
      details: {},
      buyer: { memberSince: null, buys: null, requirements: null },
      contacts,
    };
    const d = evaluator.evaluate(lead);
    const at = new Date(Date.now() - daysAgo * 86_400_000 - (perDay - i) * 47 * 60_000);
    const fingerprint = `${d.fingerprint}-${daysAgo}-${i}`;
    await db.seenLead.create({
      data: {
        userId: user.id,
        fingerprint,
        title: lead.title,
        country,
        category: [],
        quantityText: qty,
        intent,
        ageText: lead.ageText,
        contacts,
        decision: d.decision,
        reasons: d.reasons.map((r) => r.message),
        matchedKeywords: d.matchedKeywords,
        firstSeenAt: at,
        lastSeenAt: at,
      },
    });
    seen++;
    if (d.decision === 'match' && capturedToday < 3 && daysAgo > 0) {
      await db.attempt.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          deviceId: device.id,
          fingerprint,
          title: lead.title,
          at: new Date(at.getTime() + 60_000),
          status: capturedToday === 2 ? 'not_captured' : 'confirmed',
          reviewedAt: new Date(at.getTime() + 5 * 60_000),
        },
      });
      capturedToday++;
      attempts++;
    }
  }
}
console.log(`Demo data added to ${user.email}: ${seen} seen leads, ${attempts} attempts, 1 sample device.`);
await db.$disconnect();
