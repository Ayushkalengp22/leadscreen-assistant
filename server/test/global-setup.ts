import { execSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { readFileSync } from 'node:fs';

export default function setup() {
  const env = parseEnv(readFileSync(new URL('../.env.test', import.meta.url), 'utf8')) as Record<string, string>;
  execSync('npx prisma db push --skip-generate', {
    env: { ...process.env, ...env },
    stdio: 'pipe',
    cwd: new URL('..', import.meta.url),
  });
}
