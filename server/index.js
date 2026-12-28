import "dotenv/config"; // first: the modules below read process.env
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "./db.js";
import { encrypt, decrypt } from "./crypto.js";
import { signToken, signExtensionToken, isExtensionTokenCurrent, requireAuth, requireAdmin, readLogin } from "./auth.js";
import { startSession } from "./sessions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 8787;
const ORIGIN = process.env.APP_ORIGIN || "http://localhost:5173";

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(cors({ origin: ORIGIN, credentials: true }));

// Served directly by the API (not Vite's dev middleware) so the
// download can't be interrupted by a frontend HMR reload.
// res.download() (not express.static) explicitly sets
// Content-Disposition: attachment — without it, some browsers ignore
// an <a download> link entirely once it's served from a dev proxy.
const DOWNLOADS_DIR = path.join(__dirname, "..", "public", "downloads");
app.get("/downloads/:file", (req, res) => {
  const file = path.basename(req.params.file); // no traversal
  res.download(path.join(DOWNLOADS_DIR, file), file, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Access periods run on whole days in this time zone, wherever the
// server itself happens to be hosted.
const TIMEZONE = process.env.APP_TIMEZONE || "Asia/Dhaka";
const today = sql`(now() AT TIME ZONE ${TIMEZONE}::text)::date`;
// NULL dates (no limit) come out as 'active'.
const grantPeriod = sql`
  ag.start_date::text AS start_date,
  ag.end_date::text AS end_date,
  CASE WHEN ag.end_date < ${today} THEN 'expired'
       WHEN ag.start_date > ${today} THEN 'upcoming'
       ELSE 'active' END AS period`;

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

function periodError({ start_date, end_date }) {
  if (!isDate(start_date) || !isDate(end_date)) return "Choose a start date and an end date";
  if (end_date < start_date) return "The end date can't be before the start date";
  return null;
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 12 * 60 * 60 * 1000,
};

// ---------------------------------------------------------------
// Auth
// ---------------------------------------------------------------
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  const [user] = await sql`SELECT * FROM users WHERE email = ${email.toLowerCase()} AND is_active = true`;
  if (!user) return res.status(401).json({ error: "Invalid email or password" });

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: "Invalid email or password" });

  // Employees get one login at a time; this signs out any earlier browser.
  const sessionId = user.role === "admin" ? undefined : await startSession(user.id);
  const token = signToken(user, sessionId);
  res.cookie("session", token, cookieOpts);
  res.json({ id: user.id, email: user.email, full_name: user.full_name, role: user.role });
});

app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("session", cookieOpts);
  res.json({ ok: true });
});

// Polled by open pages; answers from memory, without a database query.
app.get("/api/session", requireAuth, (req, res) => res.json({ ok: true }));

async function findMe(userId) {
  const [user] = await sql`SELECT id, email, full_name, role FROM users WHERE id = ${userId}`;
  return user;
}

app.get("/api/me", requireAuth, async (req, res) => {
  const user = await findMe(req.user.sub);
  if (!user) return res.status(401).json({ error: "Not found" });
  res.json(user);
});

// ---------------------------------------------------------------
// Employee: tools assigned to me + connect (cookie launch)
// ---------------------------------------------------------------
function findTools(userId) {
  return sql`
    SELECT t.id AS tool_id, t.name, t.icon_url, t.launch_url, t.domain,
           ta.id AS tool_account_id, ta.label, ta.status, ${grantPeriod}
    FROM access_grants ag
    JOIN tool_accounts ta ON ta.id = ag.tool_account_id
    JOIN tools t ON t.id = ta.tool_id
    WHERE ag.user_id = ${userId} AND t.is_active = true
    ORDER BY t.name
  `;
}

app.get("/api/tools", requireAuth, async (req, res) => {
  res.json(await findTools(req.user.sub));
});

// What the dashboard shows first, kept in memory per user so it can be sent
// along with the page. The page fetches it again right away, so an old copy
// is corrected at once; access itself is always checked on Connect.
const bootCache = new Map();

async function refreshBoot(userId) {
  try {
    const [user, tools] = await Promise.all([findMe(userId), findTools(userId)]);
    if (!user) return void bootCache.delete(userId);
    bootCache.set(userId, { user, tools });
    return bootCache.get(userId);
  } catch (err) {
    console.error("Could not prepare the page data:", err);
  }
}

// Any admin change can alter what someone sees, so start over after one.
app.use("/api/admin", (req, res, next) => {
  if (req.method !== "GET") {
    bootCache.clear();
    res.on("finish", () => bootCache.clear());
  }
  next();
});

// Step 1 (called from the web page): checks access, but hands back
// only an opaque, single-use, 30-second ticket — never the real
// cookie value. That way the actual session cookie never passes
// through the page's own JS / DevTools Network tab at all.
app.post("/api/tools/:toolAccountId/launch", requireAuth, async (req, res) => {
  const { toolAccountId } = req.params;

  const [grant] = await sql`
    SELECT ta.*, t.domain, t.launch_url, t.name AS tool_name, ${grantPeriod}
    FROM access_grants ag
    JOIN tool_accounts ta ON ta.id = ag.tool_account_id
    JOIN tools t ON t.id = ta.tool_id
    WHERE ag.user_id = ${req.user.sub} AND ag.tool_account_id = ${toolAccountId}
  `;
  if (!grant) return res.status(403).json({ error: "You don't have access to this tool" });
  if (grant.period === "expired") {
    return res.status(403).json({ error: "Your access to this tool has expired. Ask your admin to extend it." });
  }
  if (grant.period === "upcoming") {
    return res.status(403).json({ error: `Your access to this tool starts on ${grant.start_date}.` });
  }
  if (grant.status !== "active") return res.status(409).json({ error: "This account is currently paused" });

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 30_000);

  await sql`
    INSERT INTO launch_tickets (tool_account_id, user_id, token_hash, expires_at, session_id)
    VALUES (${toolAccountId}, ${req.user.sub}, ${tokenHash}, ${expiresAt}, ${req.user.sid ?? null})
  `;

  res.json({
    launchToken: rawToken,
    domain: grant.domain,
    launchUrl: grant.launch_url || `https://${grant.domain}`,
  });
});

// Step 2 (called only from the extension's background script, never
// from page JS): redeems the ticket exactly once and returns the real
// cookies. No session cookie / JWT needed here — the random,
// single-use, short-lived token itself is the credential, like a
// pre-signed URL.
// This route is reached by the extension's background script, whose
// origin is chrome-extension://... — not the web app's own origin —
// so the normal origin-locked CORS policy above doesn't apply here.
// Security instead comes from the token itself: random (256-bit),
// single-use, and expires in 30 seconds.
// Older extensions lack protections employees must not skip (signing
// tools out when a login is replaced, the full blocked-page list), so
// they no longer receive cookies. Raise this when adding more.
const MIN_EXTENSION_VERSION = "1.8.0";
function isSupportedExtension(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version || "")) return false;
  return version.localeCompare(MIN_EXTENSION_VERSION, "en", { numeric: true }) >= 0;
}

app.get("/api/extension/launch/:token", cors({ origin: true }), async (req, res) => {
  if (!isSupportedExtension(req.headers["x-tool-vault-version"])) {
    return res.status(426).json({
      error: `Your Tool.Pendolux.Com extension is out of date. Remove it from chrome://extensions, refresh this page, and install version ${MIN_EXTENSION_VERSION} from the download link.`,
    });
  }
  const tokenHash = crypto.createHash("sha256").update(req.params.token || "").digest("hex");

  const [ticket] = await sql`
    UPDATE launch_tickets
    SET consumed_at = now()
    WHERE token_hash = ${tokenHash}
      AND consumed_at IS NULL
      AND expires_at > now()
    RETURNING tool_account_id, user_id, session_id
  `;
  if (!ticket) return res.status(410).json({ error: "Launch link expired or already used" });

  const [account] = await sql`SELECT cookies_encrypted, status FROM tool_accounts WHERE id = ${ticket.tool_account_id}`;
  if (!account || account.status !== "active") {
    return res.status(409).json({ error: "This account is currently paused" });
  }

  const cookies = decrypt(account.cookies_encrypted);

  await sql`
    INSERT INTO usage_logs (user_id, tool_account_id, action, ip_address, user_agent)
    VALUES (${ticket.user_id}, ${ticket.tool_account_id}, 'connect', ${req.ip}, ${req.headers["user-agent"] || ""})
  `;

  res.json({
    cookies,
    // Admin logins aren't limited to one browser, so they have no id.
    sessionToken: ticket.session_id ? signExtensionToken(ticket.user_id, ticket.session_id) : null,
  });
});

// Lets the extension notice that the employee signed in elsewhere.
app.get("/api/extension/session", cors({ origin: true }), async (req, res) => {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  try {
    res.json({ active: await isExtensionTokenCurrent(token) });
  } catch (err) {
    console.error("Extension session check failed:", err);
    res.status(503).json({ error: "Could not check session" });
  }
});

// ---------------------------------------------------------------
// Admin: users
// ---------------------------------------------------------------
app.get("/api/admin/users", requireAuth, requireAdmin, async (req, res) => {
  const rows = await sql`SELECT id, email, full_name, role, is_active, created_at FROM users ORDER BY created_at`;
  res.json(rows);
});

app.post("/api/admin/users", requireAuth, requireAdmin, async (req, res) => {
  const { email, full_name, password, role } = req.body || {};
  if (!email || !full_name || !password) return res.status(400).json({ error: "Missing fields" });
  const password_hash = await bcrypt.hash(password, 12);
  const [user] = await sql`
    INSERT INTO users (email, full_name, password_hash, role)
    VALUES (${email.toLowerCase()}, ${full_name}, ${password_hash}, ${role === "admin" ? "admin" : "employee"})
    RETURNING id, email, full_name, role, is_active, created_at
  `;
  res.status(201).json(user);
});

app.patch("/api/admin/users/:id", requireAuth, requireAdmin, async (req, res) => {
  const { is_active, full_name, role, password } = req.body || {};
  if (password) {
    const password_hash = await bcrypt.hash(password, 12);
    await sql`UPDATE users SET password_hash = ${password_hash} WHERE id = ${req.params.id}`;
  }
  const [user] = await sql`
    UPDATE users SET
      is_active = COALESCE(${is_active ?? null}, is_active),
      full_name = COALESCE(${full_name ?? null}, full_name),
      role = COALESCE(${role ?? null}, role)
    WHERE id = ${req.params.id}
    RETURNING id, email, full_name, role, is_active, created_at
  `;
  res.json(user);
});

app.delete("/api/admin/users/:id", requireAuth, requireAdmin, async (req, res) => {
  await sql`DELETE FROM users WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

// ---------------------------------------------------------------
// Admin: tools
// ---------------------------------------------------------------
app.get("/api/admin/tools", requireAuth, requireAdmin, async (req, res) => {
  const rows = await sql`SELECT * FROM tools ORDER BY name`;
  res.json(rows);
});

app.post("/api/admin/tools", requireAuth, requireAdmin, async (req, res) => {
  const { name, slug, domain, launch_url, icon_url, notes } = req.body || {};
  if (!name || !slug || !domain) return res.status(400).json({ error: "Missing fields" });
  const [tool] = await sql`
    INSERT INTO tools (name, slug, domain, launch_url, icon_url, notes)
    VALUES (${name}, ${slug}, ${domain}, ${launch_url || null}, ${icon_url || null}, ${notes || null})
    RETURNING *
  `;
  res.status(201).json(tool);
});

app.patch("/api/admin/tools/:id", requireAuth, requireAdmin, async (req, res) => {
  const { name, domain, launch_url, icon_url, notes, is_active } = req.body || {};
  const [tool] = await sql`
    UPDATE tools SET
      name = COALESCE(${name ?? null}, name),
      domain = COALESCE(${domain ?? null}, domain),
      launch_url = COALESCE(${launch_url ?? null}, launch_url),
      icon_url = COALESCE(${icon_url ?? null}, icon_url),
      notes = COALESCE(${notes ?? null}, notes),
      is_active = COALESCE(${is_active ?? null}, is_active)
    WHERE id = ${req.params.id}
    RETURNING *
  `;
  res.json(tool);
});

app.delete("/api/admin/tools/:id", requireAuth, requireAdmin, async (req, res) => {
  await sql`DELETE FROM tools WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

// ---------------------------------------------------------------
// Admin: tool accounts (where the captured cookies live)
// ---------------------------------------------------------------
app.get("/api/admin/tool-accounts", requireAuth, requireAdmin, async (req, res) => {
  const rows = await sql`
    SELECT ta.id, ta.label, ta.status, ta.max_concurrent_users, ta.updated_at,
           t.id AS tool_id, t.name AS tool_name
    FROM tool_accounts ta JOIN tools t ON t.id = ta.tool_id
    ORDER BY t.name, ta.label
  `;
  res.json(rows);
});

// cookies: paste the JSON array exported from YOUR OWN logged-in browser
// session for that tool (e.g. via a cookie-export devtool), never the
// account's email/password.
app.post("/api/admin/tool-accounts", requireAuth, requireAdmin, async (req, res) => {
  const { tool_id, label, cookies, max_concurrent_users } = req.body || {};
  if (!tool_id || !label || !Array.isArray(cookies)) {
    return res.status(400).json({ error: "tool_id, label and a cookies[] array are required" });
  }
  const cookies_encrypted = encrypt(cookies);
  const [row] = await sql`
    INSERT INTO tool_accounts (tool_id, label, cookies_encrypted, max_concurrent_users, updated_by)
    VALUES (${tool_id}, ${label}, ${cookies_encrypted}, ${max_concurrent_users || 1}, ${req.user.sub})
    RETURNING id, tool_id, label, status, max_concurrent_users, updated_at
  `;
  res.status(201).json(row);
});

app.patch("/api/admin/tool-accounts/:id", requireAuth, requireAdmin, async (req, res) => {
  const { label, status, cookies, max_concurrent_users } = req.body || {};
  if (cookies && Array.isArray(cookies)) {
    const cookies_encrypted = encrypt(cookies);
    await sql`UPDATE tool_accounts SET cookies_encrypted = ${cookies_encrypted}, updated_by = ${req.user.sub} WHERE id = ${req.params.id}`;
  }
  const [row] = await sql`
    UPDATE tool_accounts SET
      label = COALESCE(${label ?? null}, label),
      status = COALESCE(${status ?? null}, status),
      max_concurrent_users = COALESCE(${max_concurrent_users ?? null}, max_concurrent_users),
      updated_at = now()
    WHERE id = ${req.params.id}
    RETURNING id, tool_id, label, status, max_concurrent_users, updated_at
  `;
  res.json(row);
});

app.delete("/api/admin/tool-accounts/:id", requireAuth, requireAdmin, async (req, res) => {
  await sql`DELETE FROM tool_accounts WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

// ---------------------------------------------------------------
// Admin: access grants
// ---------------------------------------------------------------
app.get("/api/admin/access", requireAuth, requireAdmin, async (req, res) => {
  const rows = await sql`
    SELECT ag.id, ag.user_id, u.full_name, u.email,
           ag.tool_account_id, ta.label AS account_label, t.name AS tool_name, ${grantPeriod}
    FROM access_grants ag
    JOIN users u ON u.id = ag.user_id
    JOIN tool_accounts ta ON ta.id = ag.tool_account_id
    JOIN tools t ON t.id = ta.tool_id
    ORDER BY u.full_name, t.name
  `;
  res.json(rows);
});

app.post("/api/admin/access", requireAuth, requireAdmin, async (req, res) => {
  const { user_id, tool_account_id, start_date, end_date } = req.body || {};
  if (!user_id || !tool_account_id) return res.status(400).json({ error: "Choose an employee and a tool account" });
  const invalid = periodError({ start_date, end_date });
  if (invalid) return res.status(400).json({ error: invalid });
  const [row] = await sql`
    INSERT INTO access_grants (user_id, tool_account_id, granted_by, start_date, end_date)
    VALUES (${user_id}, ${tool_account_id}, ${req.user.sub}, ${start_date}, ${end_date})
    ON CONFLICT (user_id, tool_account_id)
      DO UPDATE SET start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date
    RETURNING id
  `;
  res.status(201).json(row);
});

app.patch("/api/admin/access/:id", requireAuth, requireAdmin, async (req, res) => {
  const { start_date, end_date } = req.body || {};
  const invalid = periodError({ start_date, end_date });
  if (invalid) return res.status(400).json({ error: invalid });
  const [row] = await sql`
    UPDATE access_grants SET start_date = ${start_date}, end_date = ${end_date}
    WHERE id = ${req.params.id}
    RETURNING id
  `;
  if (!row) return res.status(404).json({ error: "This access no longer exists" });
  res.json(row);
});

app.delete("/api/admin/access/:id", requireAuth, requireAdmin, async (req, res) => {
  await sql`DELETE FROM access_grants WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

// ---------------------------------------------------------------
// Admin: usage logs
// ---------------------------------------------------------------
app.get("/api/admin/logs", requireAuth, requireAdmin, async (req, res) => {
  const rows = await sql`
    SELECT ul.id, ul.action, ul.ip_address, ul.created_at,
           u.full_name, u.email, ta.label AS account_label, t.name AS tool_name
    FROM usage_logs ul
    JOIN users u ON u.id = ul.user_id
    JOIN tool_accounts ta ON ta.id = ul.tool_account_id
    JOIN tools t ON t.id = ta.tool_id
    ORDER BY ul.created_at DESC
    LIMIT 200
  `;
  res.json(rows);
});

// ---------------------------------------------------------------
// Contact buttons. Public to read: the login page can show them.
// ---------------------------------------------------------------
const NO_CONTACTS = {
  facebook_url: "",
  facebook_label: "",
  whatsapp_number: "",
  whatsapp_label: "",
  show_on_login: true,
};

function isFacebookLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)(facebook\.com|fb\.com|fb\.me|m\.me)$/.test(url.hostname);
  } catch {
    return false;
  }
}

// Kept in memory so the contact buttons can be sent along with the page itself
// instead of waiting on the database after it has loaded.
let cachedContacts = null;

async function loadContacts() {
  try {
    const [row] = await sql`SELECT value FROM settings WHERE key = 'contacts'`;
    cachedContacts = { ...NO_CONTACTS, ...row?.value };
  } catch (err) {
    console.error("Could not read contacts:", err);
  }
  return cachedContacts;
}

app.get("/api/contacts", async (req, res) => {
  res.json((await loadContacts()) ?? NO_CONTACTS);
});

app.put("/api/admin/contacts", requireAuth, requireAdmin, async (req, res) => {
  const text = (key, max) => String(req.body?.[key] ?? "").trim().slice(0, max);
  let facebook_url = text("facebook_url", 300);
  if (facebook_url && !/^https?:\/\//i.test(facebook_url)) facebook_url = `https://${facebook_url}`;
  if (facebook_url && !isFacebookLink(facebook_url)) {
    return res.status(400).json({ error: "Enter a Facebook link, like https://facebook.com/yourpage" });
  }
  // wa.me wants digits only, starting with the country code.
  const whatsapp_number = text("whatsapp_number", 30).replace(/[\s()+-]/g, "").replace(/^00/, "");
  if (whatsapp_number && !/^[1-9]\d{7,14}$/.test(whatsapp_number)) {
    return res.status(400).json({ error: "Enter the WhatsApp number with its country code, like +8801XXXXXXXXX" });
  }
  const value = {
    facebook_url,
    facebook_label: text("facebook_label", 40),
    whatsapp_number,
    whatsapp_label: text("whatsapp_label", 40),
    show_on_login: req.body?.show_on_login !== false,
  };
  await sql`
    INSERT INTO settings (key, value) VALUES ('contacts', ${sql.json(value)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
  cachedContacts = value;
  res.json(value);
});

// In production this server also serves the built web app (npm run build).
const DIST_DIR = path.join(__dirname, "..", "dist");
app.use(express.static(DIST_DIR, { index: false }));
app.get(/^\/(?!api\/|downloads\/)/, async (req, res) => {
  let html;
  try {
    html = await readFile(path.join(DIST_DIR, "index.html"), "utf8");
  } catch {
    return res.status(404).end();
  }
  // Right after a restart nothing is saved yet: wait for it (but not for long),
  // or this page would go out without the contact buttons.
  if (!cachedContacts) {
    await Promise.race([loadContacts(), new Promise((done) => setTimeout(done, 3000))]);
  }
  const { user } = await readLogin(req.cookies?.session);
  let boot;
  if (user) {
    const fresh = refreshBoot(user.sub);
    // Without a saved copy, wait briefly; a slow database must not hold the page.
    boot = bootCache.get(user.sub) ?? (await Promise.race([fresh, new Promise((done) => setTimeout(done, 1500))]));
  }
  // "<" is escaped so saved text can't close the script tag.
  const script = [["__CONTACTS__", cachedContacts], ["__BOOT__", boot]]
    .filter(([, value]) => value)
    .map(([name, value]) => `window.${name}=${JSON.stringify(value).replace(/</g, "\\u003c")};`)
    .join("");
  if (script) html = html.replace("</head>", () => `<script>${script}</script></head>`);
  res.set("Cache-Control", "private, no-store").type("html").send(html);
});

loadContacts();

app.listen(PORT, () => {
  console.log(`Tool.Pendolux.Com API listening on http://localhost:${PORT}`);
});
