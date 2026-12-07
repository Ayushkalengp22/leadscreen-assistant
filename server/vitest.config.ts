import { defineConfig } from 'vitest/config';
import { parseEnv } from 'node:util';
import { readFileSync } from 'node:fs';

// Tests use the "test" schema of the dev database (see .env.test). Nothing is deleted: every
// test creates its own accounts and ids, so runs don't interfere.
const env = parseEnv(readFileSync(new URL('./.env.test', import.meta.url), 'utf8')) as Record<string, string>;

export default defineConfig({
  test: {
    env: { ...env, LOGIN_RATE_LIMIT: '1000' },
    globalSetup: './test/global-setup.ts',
    fileParallelism: false,
  },
});
