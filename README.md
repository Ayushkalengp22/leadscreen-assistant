# LeadScreen Assistant

A Chrome extension that screens IndiaMART BuyLeads against your rules (product keywords,
country, quantity, buyer intent, contact availability, lead age) and helps with
**Contact Buyer Now**: it clicks once for a matching lead, then pauses so you can confirm the
lead in Lead Manager. Credit limits (per run, per day, per 7 days) are enforced throughout.

It comes with an optional Node.js server and a React web dashboard, so rules and history are
saved online and can be viewed from any browser.

> **Status:** the page reader was built against a **mock** IndiaMART page (included). Before
> using it on a real account, follow [Using it on real IndiaMART](#8-using-it-on-real-indiamart).

---

## Contents

1. [What you need](#1-what-you-need)
2. [Get the code](#2-get-the-code)
3. [Try the extension on the mock page](#3-try-the-extension-on-the-mock-page)
4. [How to use the extension](#4-how-to-use-the-extension)
5. [Run the server (optional)](#5-run-the-server-optional)
6. [Run the dashboard (optional)](#6-run-the-dashboard-optional)
7. [Your own keyword list](#7-your-own-keyword-list)
8. [Using it on real IndiaMART](#8-using-it-on-real-indiamart)
9. [Deploying to production](#9-deploying-to-production)
10. [Troubleshooting](#10-troubleshooting)
11. [For developers](#11-for-developers)

---

## 1. What you need

| Tool | Why | Check |
|---|---|---|
| **Node.js 22 or newer** (includes npm) | build and run everything | `node -v` |
| **Google Chrome** | the extension runs here | — |
| **Git** | download the code | `git --version` |
| **Docker Desktop** | only for the server (runs PostgreSQL) | `docker -v` |

Only Node.js, Chrome and Git are needed to try the extension on its own.

## 2. Get the code

```bash
git clone https://github.com/Ayushkalengp22/leadscreen-assistant.git
cd leadscreen-assistant
npm install
```

Got the code as a **zip file** instead? Unzip it, open a terminal in the unzipped
`leadscreen-assistant` folder and run `npm install`.

`npm install` installs everything for all parts (extension, server, dashboard) in one go.

## 3. Try the extension on the mock page

The mock page looks like the IndiaMART BuyLeads page, so you can test without an IndiaMART
account and without spending any credits.

**Step 1: build the extension (development build).**

```bash
npm run build:dev -w @bla/extension
```

This creates the folder `extension/dist`.

**Step 2: start the mock page.** Keep this terminal open.

```bash
npm run mock -w @bla/extension
```

The mock page is now at http://localhost:5555/buyleads.html

**Step 3: load the extension into Chrome.**

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/dist` folder.
4. Optional: click the puzzle icon in the toolbar and pin **BuyLead Assistant (dev)**.

**Step 4: open the side panel.**

1. Open http://localhost:5555/buyleads.html
2. Click the extension icon. The side panel opens on the right.

**Step 5: try it.**

1. **Rules** tab → click **Load sample list** (fills the product keywords).
2. **Run** tab → click **Preview matches**. Every lead card gets a badge showing match or
   skip, with the reasons. No credits are used.
3. In **Credits for this run**, enter `1` → click **Start capture**.
   The extension clicks **Contact Buyer Now** on the first matching lead and stops.
4. Open http://localhost:5555/lead-manager.html to see the lead, then answer
   **Is this buyer now in Lead Manager?** in the panel: **Yes, captured** or **No, not captured**.

The black toolbar on the mock page lets you test special cases:
**+ New lead**, **Show login screen**, **Show verification**, **Set credits to 0**, **Reset mock**.

## 4. How to use the extension

The side panel has four tabs: **Run**, **Rules**, **History** and **Account**.

### Run tab

| Item | What it does |
|---|---|
| **This run / Today / Last 7 days** | credit meters (used / allowed) |
| **Credits for this run** | how many leads this run may try to capture |
| **Preview matches** | marks every lead on the page as match or skip. Uses no credits. |
| **Start capture** | clicks **Contact Buyer Now** on the next matching lead, then waits for your review |
| **Stop** | stops a running capture |
| **Resume capture** | continues after a pause (for example after you signed in again) |
| **Live decisions** | the leads seen on the page, with the reasons for each skip |
| **Download page sample (for support)** | saves a copy of the page with emails and phone numbers hidden, used to fix the page reader |

**How a capture works**

1. The extension finds the first lead that matches all rules and has not been tried before.
2. It clicks **Contact Buyer Now** once, then **pauses**.
3. You check Lead Manager and answer **Yes, captured** or **No, not captured**.
4. Only then does it move on to the next lead, until the run's credits are used up.
   While it waits, new leads that appear on the page are checked automatically.

It also pauses by itself if IndiaMART shows a login screen or a verification check. Sign in or
complete the check yourself, then press **Resume capture**.

**Credit limits.** A capture is refused when any of these is reached:

- the credits you set for this run,
- the **Daily attempt limit** (default 5),
- **25 per rolling 7 days** (cannot be set higher),
- a lead that is still waiting for your review.

A lead marked **No, not captured** does not count toward the run or the 7-day limit. The same
lead is never tried twice. These counts are kept by the extension, so also check your real
BuyLead balance on IndiaMART, especially if leads are bought outside the extension.

### Rules tab

| Rule | Meaning |
|---|---|
| **Product keywords** | one per line. A lead must contain at least one in its title or category. Whole words only, case does not matter, plurals are fine (`Tablet` matches `Tablets`). Buttons: **Load sample list**, **Import .txt/.csv**, **Clear**. |
| **Negative keywords** | a lead containing any of these is skipped, even if a product keyword matches |
| **Countries / locations** | comma separated, e.g. `USA, Canada`. Blank = all countries |
| **Minimum quantity** | e.g. at least 10 Box. Units are not converted (10 Strip is not 1 Box). **Any unit** compares the number only. |
| **Exclude personal, retail and sample use** | on by default; skips leads whose stated use is personal, retail or sample |
| **Contact availability** | **Don't filter**, **At least one of** or **All of** mobile / email / WhatsApp. Uses the icons shown on the card only; it does not verify the details. |
| **Maximum lead age (minutes)** | skips leads older than this. Blank = no limit |
| **Daily attempt limit / 7-day maximum** | see credit limits above |

Rules cannot be changed while a capture is running; press **Stop** first.

### History tab

All capture attempts with their status: **Waiting for review**, **Captured** or **Not captured**.

### Account tab

Connect to the server (section 5) to save rules and history online. Fill in **Server**,
**Email** and **Password**, then **Connect**. The extension keeps working offline and uploads
later; **Waiting to upload** and **Last sync** show the sync state.

## 5. Run the server (optional)

The server stores rules, seen leads and capture history, and powers the dashboard.

**Step 1: start PostgreSQL** (Docker Desktop must be running).

```bash
docker compose up -d
```

The database runs on `localhost:5434`.

**Step 2: create the settings file.**

```bash
cp server/.env.example server/.env
openssl rand -hex 32
```

Open `server/.env` and replace the value of `JWT_SECRET` with the random string printed above.
Never commit `server/.env`.

**Step 3: create the tables.**

```bash
npm run db:push -w @bla/server
```

**Step 4: create a login.** Arguments: email, name, password, and an optional plan end date
(`YYYY-MM-DD`). Running it again with the same email updates that account.

```bash
npm run create-user -w @bla/server -- demo@example.com "Demo Pharma" 'choose-a-password' 2027-01-31
```

**Step 5: start the server.** Keep this terminal open.

```bash
npm run dev -w @bla/server
```

The API is now at http://localhost:4000

**Step 6: connect the extension.** Side panel → **Account** tab → Server `http://localhost:4000`,
the email and password from step 4 → **Connect**.

**Optional: demo data.** Fills an account that has no leads yet with 8 days of sample leads, so
the dashboard has something to show:

```bash
npm run seed-demo -w @bla/server -- demo@example.com
```

## 6. Run the dashboard (optional)

Needs the server from section 5 running.

```bash
npm run dev -w @bla/dashboard
```

Open http://localhost:5173 and log in with the account from section 5.

| Page | What you see |
|---|---|
| **Overview** | bot status, today's numbers, 7-day credits, plan end date, Successful Leads and Seen Leads by day with search and filters |
| **Rules & keywords** | edit the same rules as the extension. If the extension changed them in the meantime, your save is refused and the latest version is loaded, so nothing is overwritten. |
| **Extensions** | Chrome installs signed in to the account. **Remove** signs one out. |

## 7. Your own keyword list

The repository ships only a short **sample** list in `data/positive-keywords.txt`.
To use your own:

- **Quick:** Rules tab → **Import .txt/.csv** and pick your file (one keyword per line, or
  comma separated).
- **Built in:** replace `data/positive-keywords.txt` with your list and rebuild the extension.
  **Load sample list** then loads your list. Do not commit a private list to a public repository.

## 8. Using it on real IndiaMART

The page reader (`extension/src/content/dom.ts`) was written against the mock page. The real
page may differ, so go step by step:

1. **Check the page.** Load the extension, open the real BuyLeads page and press
   **Download page sample (for support)** in the Run tab. Send that file to the developer; it is
   used to adjust `dom.ts` and add a test. Contact details in it are hidden.
2. **Preview only for a few days.** Use **Preview matches** and compare its decisions with your
   own. Preview spends no credits.
3. **One supervised capture.** Set **Credits for this run** to `1`, start capture and watch it.
4. Then increase slowly.

## 9. Deploying to production

See [DEPLOY.md](DEPLOY.md) for full details. In short:

- **Server + dashboard:** one Docker image (`Dockerfile`) runs the API and serves the dashboard,
  with one PostgreSQL database. `render.yaml` sets it up on Render; any VPS with Docker works too.
  HTTPS is required.
- **Extension:** build a zip that points at your server:

  ```bash
  API_URL=https://your-server.example.com npm run package -w @bla/extension
  ```

  This writes `extension/buylead-assistant-<version>.zip`. Unzip it and use **Load unpacked**,
  or upload it to the Chrome Web Store. The production build only runs on IndiaMART (not on the
  mock page) and only accepts an `https://` server.

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| *Open the IndiaMART BuyLeads page in the active tab first* | Open the BuyLeads page (or the mock page) in the current tab. |
| No badges after **Preview matches** | Reload the page once after installing or updating the extension. |
| *Enter the credits allocated to this run first.* | Set **Credits for this run** before **Start capture**. |
| *Limit reached.* or capture will not start | Check the three meters in the Run tab and the History tab for a lead waiting for review. |
| Code changed but Chrome shows the old version | Rebuild, press the reload icon on the extension card in `chrome://extensions`, then reload the page. |
| **Connect** fails in the Account tab | The server must be running and the address exact, e.g. `http://localhost:4000`. |
| `db:push` cannot reach the database | Start Docker Desktop and run `docker compose up -d`. Port 5434 must be free. |
| `cd` fails on a folder name with spaces | Put the path in quotes, and keep `~` outside the quotes. |

## 11. For developers

```
packages/shared/   rule engine, keyword matcher, parsers, credit ledger (pure TS, tested)
server/            Node.js API: Express + Prisma + PostgreSQL
dashboard/         React web dashboard (Vite + Tailwind + TanStack Query)
extension/         Chrome MV3 extension: content script + React side panel
  src/content/dom.ts           ← the ONLY file that knows IndiaMART's page structure
  src/sidepanel/controller.ts  Preview / Capture / review / limits logic
  mock/                        mock IndiaMART pages
data/positive-keywords.txt     sample keyword list
```

**Tests and type checks**

```bash
npm test            # all parts
npm run typecheck
```

The server tests need the database from section 5. They use a separate `test` schema and never
delete data.

**API**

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

Days are grouped in `APP_TIME_ZONE` (default `Asia/Kolkata`). A dashboard hosted on a different
domain needs `VITE_API_URL` at build time and its origin in the server's `CORS_ORIGINS`.
