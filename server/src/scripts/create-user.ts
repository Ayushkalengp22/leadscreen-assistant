// Usage: npm run create-user -w @bla/server -- <email> <name> <password> [planExpiresAt YYYY-MM-DD]
import { db } from '../lib/db';
import { hashPassword } from '../lib/auth';

const [email, name, password, plan] = process.argv.slice(2);
if (!email || !name || !password) {
  console.error('Usage: npm run create-user -- <email> <name> <password> [planExpiresAt YYYY-MM-DD]');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password must be at least 8 characters.');
  process.exit(1);
}
async function main(email: string, name: string, password: string) {
  const planExpiresAt = plan ? new Date(`${plan}T23:59:59+05:30`) : null;
  const passwordHash = await hashPassword(password);
  const user = await db.user.upsert({
    where: { email: email.toLowerCase() },
    create: { email: email.toLowerCase(), name, passwordHash, planExpiresAt },
    update: { name, passwordHash, planExpiresAt },
  });
  console.log(`User ready: ${user.email} (${user.id})`);
  await db.$disconnect();
}

main(email, name, password).catch((e) => {
  console.error(e);
  process.exit(1);
});
