# Tool Vault — internal tool-access sharing for your own team

A small internal app so you (the admin) can buy tool accounts yourself and
let 3–10 of your own employees use them, without ever handing out the
email/password. Employees sign in to this app with their own internal
account, see only the tools you've granted them, and click **Connect** —
a companion browser extension injects the captured session cookie and
opens the tool in a new tab.

## What this is / isn't

- This is an **internal credential-sharing tool**, like a lightweight
  team password vault, scoped to accounts *you* purchased.
- It does **not** eliminate the underlying risk that most of these
  services' terms of service only license a single named user — sharing
  a seat with employees is still a contractual risk you're choosing to
  take with your own accounts. This tool only solves the "don't hand out
  my password" problem, not the ToS problem.
- There is no public sign-up, no payment page, no reselling to strangers.
  Only accounts you (the admin) create exist.

## Architecture

- **Frontend**: React + TanStack Router + Tailwind (`src/`)
- **Backend**: Express + Postgres (`server/`)
- **Browser extension**: Manifest V3, cookie injection (`extension/`)

```
users            — you (admin) + employees, bcrypt password, JWT session cookie
tools            — the services (name + cookie domain + launch URL)
tool_accounts    — one captured, AES-256-GCM encrypted cookie set per paid account
access_grants    — which employee can use which tool_account
usage_logs       — who connected to what and when (for your own audit trail)
```

## Setup

1. **Database**: create a Postgres database (Neon, Supabase, Hostinger, etc.)
   and run `schema.sql` against it.

2. **Environment**: copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL`
   - `ENCRYPTION_KEY` — generate with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `JWT_SECRET` — any long random string
   - `APP_ORIGIN` — where the frontend will be served from

3. **Install & run**:
   ```
   npm install
   npm run dev
   ```
   This runs Vite (frontend, port 5173) and the API (port 8787) together.

4. **Create your admin account** (do this once, after the DB is migrated):
   ```
   node --env-file=.env server/create-admin.js you@example.com "Your Name" "a-strong-password"
   ```
   Then log in at `http://localhost:5173/login`.

## Adding a tool account (the part that replaces "giving out the password")

1. Log in to the real service (ChatGPT, Netflix, etc.) **yourself**, in
   your own browser, with your own purchased account.
2. Export that session's cookies for the relevant domain — any cookie
   manager/export extension that lets you copy cookies as JSON works.
   You need at least the auth/session cookie(s); copy them as an array:
   ```json
   [{ "name": "session", "value": "...", "domain": ".example.com", "path": "/" }]
   ```
3. In the admin panel → **Tools**, add the tool (name, slug, cookie domain).
4. In the admin panel → **Access**, paste the cookie JSON under "Add a
   captured account session" — this is encrypted at rest with
   `ENCRYPTION_KEY` and the server never stores the account's actual
   email/password.
5. Grant the account to specific employees.

When a cookie-based session expires or the account gets logged out
elsewhere, repeat steps 1–2 and update the tool account's cookies from
the admin panel.

## Browser extension

The employee-side "Connect" button only works if each employee has the
companion extension installed (`extension/` folder):

1. Edit `extension/manifest.json` and replace
   `REPLACE-WITH-YOUR-DOMAIN.com` with your deployed app's real domain
   (keep the `localhost:5173` entry for local development).
2. In Chrome: `chrome://extensions` → enable Developer mode → **Load
   unpacked** → select the `extension/` folder.
3. For a managed company rollout, package it as a `.crx`/`.zip` and push
   it to company devices (e.g. via Chrome Enterprise policy) rather than
   asking each employee to manually sideload it.

The extension only ever receives launch messages from your own app's
origin (enforced by `content_scripts.matches` in the manifest) and only
writes cookies for the domain the server tells it to — it does not
scrape or forward any other site's cookies.

**Restricted pages.** When a tab was opened via "Connect", the extension
blocks that tab (only that tab, not normal browsing) from reaching
account/billing/password/email/security-style paths on the tool's
domain, so an employee using a borrowed account can't see or change
the underlying account's real email, password or billing info. This is
a client-side convenience guard, not a real access-control boundary —
a determined employee could still disable the extension or open the
same cookies elsewhere, so don't rely on it for anything you wouldn't
also be okay with an employee technically being able to reach. Edit the
`RESTRICTED_PATH_PATTERNS` list in `extension/background.js` to adjust
which paths are blocked.

## Deployment (Hostinger Node.js app)

- Build command: `npm run build`. Start command: `npm start` (entry file
  `server/index.js`). The one process serves both the web app and the API.
- Set these environment variables in the hosting panel: `DATABASE_URL`,
  `DATABASE_SSL=require`, `ENCRYPTION_KEY`, `JWT_SECRET`,
  `APP_ORIGIN=https://your-domain`, `APP_TIMEZONE=Asia/Dhaka`,
  `NODE_ENV=production`. Keep the same `ENCRYPTION_KEY` as the database was
  used with, or saved cookies cannot be decrypted.
- Put your domain in `extension/manifest.json` (see above), rebuild
  `public/downloads/tool-vault-extension.zip`, and deploy again.

## Security notes

- Rotate `ENCRYPTION_KEY` and `JWT_SECRET` before going to production;
  never commit `.env`.
- Disable an employee's access immediately from **Admin → Employees**
  (toggle "Active") when they leave — this blocks their login
  immediately; also revoke any tool accounts they had access to.
- Check **Admin → Logs** periodically — it's your audit trail if a
  shared account gets flagged or logged out unexpectedly.
