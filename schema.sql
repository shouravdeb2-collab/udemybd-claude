-- ============================================================
-- Tool Vault — internal tool-access sharing for your own team
-- Postgres schema. Run once against your database.
--
-- Scope: you (admin) buy the accounts yourself. Employees never
-- see the raw email/password — they click "Connect" and the
-- browser extension injects the session cookie you captured.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------
-- Users: the admin (you) + your employees
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('admin','employee')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- Tools: the services you have paid accounts for
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,           -- e.g. chatgpt.com — where cookies get injected
  launch_url TEXT,                -- e.g. https://chatgpt.com — where the new tab opens
  icon_url TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- Tool accounts: one captured session per paid account you own.
-- cookies_encrypted holds an AES-256-GCM blob (see server/crypto.js),
-- never the plaintext email/password of the underlying account.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tool_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_id UUID NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  label TEXT NOT NULL,                 -- e.g. "ChatGPT seat #1"
  cookies_encrypted TEXT NOT NULL,     -- encrypted JSON array of cookie objects
  max_concurrent_users INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','expired')),
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- Access grants: which employee may use which tool account
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_account_id UUID NOT NULL REFERENCES tool_accounts(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, tool_account_id)
);

-- ------------------------------------------------------------
-- Usage log: who connected to what and when (accountability /
-- troubleshooting, so future problems are easy to trace)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_account_id UUID NOT NULL REFERENCES tool_accounts(id) ON DELETE CASCADE,
  action TEXT NOT NULL DEFAULT 'connect',
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created ON usage_logs(created_at DESC);

-- ------------------------------------------------------------
-- ------------------------------------------------------------
-- Launch tickets: short-lived, single-use handoff so the raw
-- cookie value is handed only to the browser extension's
-- background process, never to the web page's own JS/DevTools.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS launch_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_account_id UUID NOT NULL REFERENCES tool_accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_launch_tickets_expires ON launch_tickets(expires_at);

-- ------------------------------------------------------------
-- One active login per employee (see server/sessions.js). A ticket
-- remembers which login it was issued to.
-- ------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_id UUID;
ALTER TABLE launch_tickets ADD COLUMN IF NOT EXISTS session_id UUID;

-- ------------------------------------------------------------
-- Validity period of a grant; both days are included. NULL means no
-- dates were set (grants made before this existed) and no limit.
-- ------------------------------------------------------------
ALTER TABLE access_grants ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE access_grants ADD COLUMN IF NOT EXISTS end_date DATE;

-- Seed: create your own admin account manually after deploy with
-- the server's `node server/create-admin.js` helper script
-- (never seed a default password in SQL).
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- Site settings the admin can edit (currently the contact buttons)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);
