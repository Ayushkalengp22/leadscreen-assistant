# Deploying BuyLead Assistant

One Docker image runs the API **and** serves the dashboard, so production is one URL plus one
PostgreSQL database. On start the container applies database migrations (`prisma migrate deploy`),
which only ever adds tables or columns from `server/prisma/migrations`.

## Environment

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | 32+ random characters (`openssl rand -hex 32`). Changing it signs everyone out of the dashboard; extension tokens keep working. |
| `PORT` | no | default 4000 |
| `APP_TIME_ZONE` | no | default `Asia/Kolkata` (used for "today" and day grouping) |
| `CORS_ORIGINS` | no | only needed if the dashboard is hosted on a different domain |

## Option A: Render (simplest)

1. Fork or push this repository to your own GitHub account.
2. Render → **New → Blueprint** → pick the repository. `render.yaml` creates the web service and
   the database, and generates `JWT_SECRET`.
3. When it is live, open the service **Shell** and create the client account:
   ```bash
   node dist/create-user.cjs client@company.com "Demo Pharma" '<strong password>' 2027-01-31
   ```
   The last argument is the plan end date (IST); leave it out for no expiry. Running it again
   with the same email updates the name, password and plan date.
4. Open `https://<service>.onrender.com`, log in.

## Option B: any VPS with Docker

```bash
docker build -t buylead-assistant .
docker run -d --name buylead --restart unless-stopped -p 4000:4000 \
  -e DATABASE_URL='postgresql://…' -e JWT_SECRET="$(openssl rand -hex 32)" buylead-assistant
docker exec buylead node dist/create-user.cjs client@company.com "Demo Pharma" '<password>' 2027-01-31
```

Put it behind HTTPS (Caddy, Nginx + Let's Encrypt, or Cloudflare). The extension refuses
plain `http://` servers in production builds.

## Extension

```bash
API_URL=https://<your-server> npm run package -w @bla/extension
```

This writes `extension/buylead-assistant-<version>.zip` with only the IndiaMART host permission
and the server address pre-filled in the Account tab.

- **Private install (first client):** unzip, `chrome://extensions` → Developer mode → Load unpacked.
- **Chrome Web Store (unlisted):** upload the zip. The store also needs 128px icons, screenshots
  and a privacy policy (see "Before going live").

Bump `version` in `extension/manifest.ts` for every release.

## Before going live

1. **Real page check.** Install on the client's Chrome, open BuyLeads, press *Download page
   sample* in the Run tab, and use the file to adjust `extension/src/content/dom.ts` and add a test.
2. **Preview only** on the live account for a few days; compare its decisions with the client's.
3. **One supervised capture** with a run allocation of 1.
4. Backups: enable daily backups on the database.
5. Store listing assets if publishing: icons, screenshots, privacy policy describing what is
   uploaded (lead titles, country, quantity, contact-availability flags, decisions; no buyer
   names, phone numbers or emails).
