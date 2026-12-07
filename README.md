# BuyLead Assistant

Chrome extension that screens IndiaMART BuyLeads against the client's rules and assists with
**Contact Buyer Now** (one click, then pause for review in Lead Manager). Scope: `Dev_Scope_V1`.

```
packages/shared/   rule engine, keyword matcher, parsers, credit ledger (pure TS, tested)
server/            Node.js API: Express + Prisma + PostgreSQL
dashboard/         React web dashboard (Vite + Tailwind + TanStack Query)
extension/         MV3 extension: content script + React side panel
  src/content/dom.ts      ← the ONLY file that knows IndiaMART's page structure
  src/sidepanel/controller.ts  Preview / Capture / review / limits logic
  mock/                   mock IndiaMART pages built from screenshots
data/positive-keywords.txt   sample keyword list (replace with the real list before building)
```

## Run against the mock page

```bash
npm install
npm run build:dev -w @bla/extension     # dev build also runs on localhost:5555
npm run mock -w @bla/extension          # http://localhost:5555/buyleads.html
```

1. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick `extension/dist`.
2. Open http://localhost:5555/buyleads.html and click the extension icon to open the side panel.
3. **Rules** tab → *Load sample list*. **Run** tab → *Preview matches*.
4. Enter credits for the run → *Start capture*. Check http://localhost:5555/lead-manager.html, then
   answer the review prompt in the panel.
5. Use the black mock toolbar to add new leads, show a login screen or a verification check,
   or set credits to 0.

After code changes: rebuild, then press reload on the extension card in `chrome://extensions`
and reload the page.

## Backend (server)

```bash
docker compose up -d                       # PostgreSQL on localhost:5434
cp server/.env.example server/.env         # then set JWT_SECRET (already done on the dev machine)
npm run db:push -w @bla/server             # create tables
npm run create-user -w @bla/server -- demo@example.com "Demo Pharma" demo12345 2027-01-31
npm run dev -w @bla/server                 # http://localhost:4000
```

Then in the extension: **Account** tab → server `http://localhost:4000`, the email and password
above → **Connect**.

| Endpoint | Who | What |
|---|---|---|
| `POST /api/auth/login` | dashboard | email + password → JWT (7 days) |
| `POST /api/auth/device` | extension | email + password → long-lived device token (only its hash is stored) |
| `GET/PUT /api/settings` | both | rules + limits; PUT needs the current `version`, stale → 409 |
| `POST /api/sync/events` | extension | heartbeat, seen leads, attempts (idempotent) |
| `GET /api/sync/attempts` | extension | last 30 days, so limits survive a reinstall |
| `GET /api/dashboard/summary` | dashboard | bot status, today, 7-day credits, plan |
| `GET /api/dashboard/successful` | dashboard | confirmed captures by day (`page`, `q`) |
| `GET /api/dashboard/seen` | dashboard | seen leads by day (`filters=matched,unmatched,mobile,email,whatsapp,clicked`, `q`) |
| `GET/DELETE /api/dashboard/devices` | dashboard | list / revoke extension installs |

Sample data for a local demo account (refuses to touch an account that already has leads):

```bash
npm run seed-demo -w @bla/server -- demo@example.com
```

## Dashboard

```bash
npm run dev -w @bla/dashboard              # http://localhost:5173 (proxies /api to :4000)
```

Pages: **Overview** (bot status, today, 7-day credits, plan, Successful Leads, Seen Leads with
filters, rules and keywords), **Rules & keywords** (editor; a save made while the extension
changed the rules is refused and the latest version is loaded), **Extensions** (revoke a
signed-in extension). For production, build with `VITE_API_URL=https://api.example.com npm run build -w @bla/dashboard`
and add that dashboard origin to the server's `CORS_ORIGINS`.

Days are grouped in `APP_TIME_ZONE` (default Asia/Kolkata). The server tests use the `test`
schema of the same database and never delete data.

## Tests

```bash
npm test          # all workspaces
npm run typecheck
```

## Production build

`npm run build -w @bla/extension` builds without the localhost permission.

## Before going live

`src/content/dom.ts` was written against a mock. Install the extension on the client's
machine, open BuyLeads, press **Download page sample** in the Run tab, and use that file to
adjust `dom.ts` and add a test fixture. Then run Preview only (no credits) before any capture.
