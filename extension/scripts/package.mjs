// Production build + zip for the Chrome Web Store or manual install.
// Usage: API_URL=https://your-server.example.com npm run package -w @bla/extension
import { execSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const apiUrl = process.env.API_URL;
if (!apiUrl || !/^https:\/\//.test(apiUrl)) {
  console.error('Set API_URL to the deployed server, e.g. API_URL=https://buylead-assistant.onrender.com');
  process.exit(1);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, API_URL: apiUrl } });

run('npm run build');
const manifest = JSON.parse(readFileSync(new URL('../dist/manifest.json', import.meta.url), 'utf8'));
if (manifest.host_permissions.some((h) => h.includes('localhost'))) throw new Error('Production manifest must not include localhost');
const zip = `buylead-assistant-${manifest.version}.zip`;
rmSync(new URL(`../${zip}`, import.meta.url), { force: true });
execSync(`zip -qr ../${zip} .`, { cwd: new URL('../dist', import.meta.url) });
console.log(`\nCreated extension/${zip} (server: ${apiUrl})`);
