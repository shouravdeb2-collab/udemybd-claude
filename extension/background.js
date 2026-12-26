// Only place in the extension that actually writes cookies.
// Messages only ever arrive here from content.js, which itself only
// runs on the Tool.Pendolux.Com app's own origin — so a random website
// cannot trigger this.

// Paths that an employee should not be able to reach on a tool
// account they only have borrowed, cookie-based access to — these
// are where they'd be able to see/change the real account's email,
// password or billing details.
// Matched with .includes() against the full path (not just a prefix),
// so a nested route like "/user/edit-account/" or
// "/settings/payment-methods" is still caught — not just a top-level
// "/account".
const RESTRICTED_PATH_PATTERNS = [
  "billing",
  "payment",
  "upgrade",
  "subscription",
  "setting",
  "account",
  "profile",
  "password",
  "security",
  "email",
  "plan",
  "invoice",
];

// Extra pages blocked on one particular site only. Each entry covers
// that page and everything below it ("/cart" also blocks "/cart/x", but
// not "/cartoons"); "/" blocks the whole host.
const SITE_BLOCKED_PATHS = {
  "udemy.com": [
    "/cart",
    "/dashboard/purchase-history",
    "/dashboard/credit-history",
    "/support",
    "/message",
    "/user/view-notifications",
    "/teaching",
    "/instructor", // where "Teach on Udemy" leads
    "/home/my-courses/wishlist",
    "/oauth", // includes /oauth/consent
  ],
  "support.udemy.com": ["/"], // where "/support" leads
};

function isRestrictedPage(hostname, rawPath, rawHash) {
  // Some sites open settings as a hash route, e.g. ChatGPT's
  // "#settings/Security" (where the password is changed). Hashes that
  // carry data ("#access_token=...") are not routes and are ignored.
  const hash = rawHash.toLowerCase();
  if (/^#!?[\w/-]+$/.test(hash) && RESTRICTED_PATH_PATTERNS.some((p) => hash.includes(p))) return true;
  const path = rawPath.toLowerCase().replace(/\/+$/, "") + "/";
  if (RESTRICTED_PATH_PATTERNS.some((p) => path.includes(p))) return true;
  return Object.entries(SITE_BLOCKED_PATHS).some(
    ([site, paths]) =>
      hostMatchesDomain(hostname, site) && paths.some((p) => path.startsWith(p.replace(/\/$/, "") + "/"))
  );
}

// The cookie we inject lives in the browser's shared cookie jar, not
// in a single tab — so once it's set, ANY tab the employee opens on
// that domain is already signed in, not just the one "Connect"
// originally opened. That means the restricted-path guard has to key
// off the tool's *domain*, not a specific tab id.
//
// guardedDomains is synced from the web app itself (see Dashboard.tsx
// -> syncDomains()) with the domains of the tools the signed-in
// employee actually has access to, each time the dashboard loads.
// Stored in chrome.storage.local (not .session) so it survives not
// just the service worker idling, but full browser restarts too —
// .session is wiped on every browser restart, which left this empty
// until the employee happened to reopen the dashboard.
async function getGuardedDomains() {
  const { guardedDomains } = await chrome.storage.local.get("guardedDomains");
  return guardedDomains || [];
}

function hostMatchesDomain(hostname, domain) {
  const h = hostname.toLowerCase();
  const d = domain.toLowerCase().replace(/^\./, "");
  return h === d || h.endsWith("." + d);
}

// --- Cookie-reading extension check -------------------------------
// Refuse to place a company session in a browser profile where another
// enabled extension could read it, and sign the tools out again if one
// is installed or enabled later. Employees use their own PCs, so this
// never disables or removes their extensions, and the extension list
// is only checked locally: it is never sent to the server.
const RISKY_PERMISSIONS = ["cookies", "debugger"];

function isRisky(ext) {
  return (
    ext.type === "extension" &&
    ext.enabled &&
    ext.id !== chrome.runtime.id &&
    (ext.permissions || []).some((p) => RISKY_PERMISSIONS.includes(p))
  );
}

async function findRiskyExtensions() {
  return (await chrome.management.getAll()).filter(isRisky);
}

// --- Session lease --------------------------------------------------
// An extension gets no chance to run code when it is disabled or
// removed, so it cannot delete cookies at that moment. Instead every
// cookie on a launched domain only ever lives LEASE_SECONDS, and is
// renewed while this extension is running. Once it stops, the cookies
// expire in THIS browser only. The site's own logout is never called,
// so everyone else using the same account stays signed in.
//
// The lease (last renewal + cookie snapshot) is kept in storage.session:
// it survives the PC sleeping, but Chrome wipes it when the browser
// restarts or the extension is disabled or reloaded.
const LEASE_SECONDS = 90;
const LEASE_ALARM = "renew-lease";

const nowSeconds = () => Date.now() / 1000;
const cookieKey = (c) => [c.storeId, c.partitionKey?.topLevelSite, c.domain, c.path, c.name].join("|");

// One cookie operation at a time, so a renewal can't interleave with a
// launch or a cleanup.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch((err) => console.warn("Tool.Pendolux.Com:", err));
  return run;
}

async function getLaunchedDomains() {
  const { launchedDomains } = await chrome.storage.local.get("launchedDomains");
  return launchedDomains || [];
}

function setLeasedCookie(c) {
  const host = c.domain.replace(/^\./, "");
  return chrome.cookies.set({
    url: `http${c.secure ? "s" : ""}://${host}${c.path}`,
    name: c.name,
    value: c.value,
    domain: c.hostOnly ? undefined : c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    storeId: c.storeId,
    partitionKey: c.partitionKey,
    expirationDate: nowSeconds() + LEASE_SECONDS,
  });
}

async function readLaunchedCookies() {
  const found = new Map();
  for (const domain of await getLaunchedDomains()) {
    // An empty partitionKey includes partitioned cookies as well.
    for (const c of await chrome.cookies.getAll({ domain, partitionKey: {} })) found.set(cookieKey(c), c);
  }
  return found;
}

// Only domains this extension itself placed cookies on, so personal
// logins on other sites are never touched.
async function removeLaunchedCookies() {
  for (const c of (await readLaunchedCookies()).values()) {
    const url = `http${c.secure ? "s" : ""}://${c.domain.replace(/^\./, "")}${c.path}`;
    await chrome.cookies.remove({ url, name: c.name, storeId: c.storeId, partitionKey: c.partitionKey });
  }
}

async function clearLaunchedSessions() {
  await removeLaunchedCookies();
  await chrome.storage.local.set({ launchedDomains: [] });
  await chrome.storage.session.remove("lease");
  await chrome.alarms.clear(LEASE_ALARM);
}

// Replaces open tool pages with a notice, then signs the tools out in
// this browser.
async function closeToolSessions(reason) {
  const domains = await getLaunchedDomains();
  if (domains.length === 0) return;
  const open = (await chrome.tabs.query({})).filter((t) => {
    const hostname = URL.canParse(t.url || "") ? new URL(t.url).hostname : "";
    return domains.some((d) => hostMatchesDomain(hostname, d));
  });
  for (const t of open) {
    await chrome.tabs.update(t.id, { url: chrome.runtime.getURL("popup.html#" + reason) }).catch(() => {});
  }
  if (open.length > 0) {
    await removeLaunchedCookies();
    // Responses still in flight can write a cookie back: sweep again.
    await new Promise((r) => setTimeout(r, 2500));
  }
  await clearLaunchedSessions();
}

// Shows the paused state on the toolbar icon, and closes the tools if a
// cookie-reading extension is enabled. Returns the extensions responsible.
async function pauseIfRisky() {
  const risky = await findRiskyExtensions();
  await chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  await chrome.action.setBadgeText({ text: risky.length > 0 ? "OFF" : "" });
  if (risky.length > 0) await closeToolSessions("paused");
  return risky;
}

// Each employee has one login at a time. Closes the tools here once the
// server says a newer login replaced ours. If the server can't be
// reached, nothing is closed. Returns true if the tools were closed.
let lastSessionCheck = 0;
async function closeIfReplaced() {
  const { lease } = await chrome.storage.session.get("lease");
  if (!lease?.session?.token) return false;
  lastSessionCheck = Date.now();
  let active = true;
  try {
    const res = await fetch(`${lease.session.apiBase}/api/extension/session`, {
      headers: { Authorization: `Bearer ${lease.session.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) active = (await res.json()).active !== false;
  } catch (err) {
    console.warn("Tool.Pendolux.Com: session check failed", err);
  }
  if (active) return false;
  await closeToolSessions("replaced");
  return true;
}

async function renewLease() {
  if ((await pauseIfRisky()).length > 0) return;
  if (await closeIfReplaced()) return;
  if ((await getLaunchedDomains()).length === 0) return;
  const { lease } = await chrome.storage.session.get("lease");
  if (!lease) {
    // Browser restarted, or the extension was off: Connect again.
    await clearLaunchedSessions();
    return;
  }
  const cookies = await readLaunchedCookies();
  // The PC slept past the expiry while the extension stayed enabled.
  if (nowSeconds() - lease.at > LEASE_SECONDS) {
    for (const c of lease.cookies) if (!cookies.has(cookieKey(c))) cookies.set(cookieKey(c), c);
  }
  for (const c of cookies.values()) {
    await setLeasedCookie(c).catch((err) => console.warn("Tool.Pendolux.Com: renew failed", c.name, err));
  }
  await chrome.storage.session.set({ lease: { ...lease, at: nowSeconds(), cookies: [...cookies.values()] } });
}

// The site itself may refresh a cookie with a long lifetime; shorten it.
async function shortenCookie(changed) {
  const domains = await getLaunchedDomains();
  if (!domains.some((d) => hostMatchesDomain(changed.domain.replace(/^\./, ""), d))) return;
  for (const c of await chrome.cookies.getAll({ domain: changed.domain, name: changed.name, storeId: changed.storeId, partitionKey: {} })) {
    if (!c.expirationDate || c.expirationDate > nowSeconds() + LEASE_SECONDS + 5) await setLeasedCookie(c);
  }
}

chrome.cookies.onChanged.addListener(({ removed, cookie }) => {
  if (removed) return;
  if (cookie.expirationDate && cookie.expirationDate <= nowSeconds() + LEASE_SECONDS + 5) return;
  enqueue(() => shortenCookie(cookie)).catch(() => {});
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LEASE_ALARM) enqueue(renewLease).catch(() => {});
});

const recheck = () => void enqueue(pauseIfRisky).catch(() => {});
chrome.management.onInstalled.addListener(recheck);
chrome.management.onEnabled.addListener(recheck);
chrome.management.onDisabled.addListener(recheck);
chrome.management.onUninstalled.addListener(recheck);
chrome.runtime.onStartup.addListener(recheck);
enqueue(renewLease).catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "LAUNCH_TOOL") {
    // The page only ever hands us a domain/launchUrl plus an opaque,
    // single-use, 30-second launchToken — never the real cookie
    // value. We redeem that ticket ourselves, here in the background
    // script, which is not visible in the page's own DevTools Network
    // tab the way an in-page fetch would be.
    const { domain, launchUrl, launchToken, apiBase } = message.payload || {};
    if (!domain || !launchToken || !apiBase) {
      sendResponse({ ok: false, error: "Malformed launch payload" });
      return;
    }

    enqueue(async () => {
      try {
        const risky = await pauseIfRisky();
        if (risky.length > 0) {
          throw new Error(
            `Blocked: these extensions can read cookies: ${risky.map((e) => e.name).join(", ")}. Turn them off, or use a separate Chrome profile for work, then click Connect again.`
          );
        }

        const redeemRes = await fetch(`${apiBase}/api/extension/launch/${encodeURIComponent(launchToken)}`, {
          headers: { "X-Tool-Vault-Version": chrome.runtime.getManifest().version },
        });
        if (!redeemRes.ok) {
          const body = await redeemRes.json().catch(() => ({}));
          throw new Error(body.error || `Launch link rejected (${redeemRes.status})`);
        }
        const { cookies, sessionToken } = await redeemRes.json();
        if (!Array.isArray(cookies)) throw new Error("Server did not return cookies");

        const leased = cookies
          .filter((c) => !c.expirationDate || c.expirationDate > nowSeconds())
          .map((c) => ({
            name: c.name,
            value: c.value,
            domain: c.domain || domain,
            hostOnly: c.hostOnly ?? !c.domain,
            path: c.path || "/",
            secure: c.secure !== false,
            httpOnly: !!c.httpOnly,
            sameSite: c.sameSite || "lax",
          }));
        if (leased.length === 0) throw new Error("The saved cookies have expired. Ask your admin to update them.");

        const placed = leased.map((c) => c.domain.replace(/^\./, ""));
        const launchedDomains = [...new Set([...(await getLaunchedDomains()), ...placed])];
        await chrome.storage.local.set({ launchedDomains });
        for (const c of leased) await setLeasedCookie(c);
        await chrome.storage.session.set({
          lease: {
            at: nowSeconds(),
            cookies: [...(await readLaunchedCookies()).values()],
            session: { apiBase, token: sessionToken },
          },
        });
        await chrome.alarms.create(LEASE_ALARM, { periodInMinutes: 0.5 });
        await chrome.tabs.create({ url: launchUrl || `https://${domain}` });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || String(err) });
      }
    });

    return true; // keep the message channel open for the async response
  }

  if (message?.type === "CHECK_SESSION") {
    // Several open tool tabs may ask at once.
    if (Date.now() - lastSessionCheck > 3000) enqueue(closeIfReplaced).catch(() => {});
    return;
  }

  if (message?.type === "GET_STATUS") {
    enqueue(pauseIfRisky).then(
      (risky) => sendResponse({ blockedBy: risky.map((e) => e.name) }),
      () => sendResponse({ blockedBy: [] })
    );
    return true;
  }

  if (message?.type === "SYNC_DOMAINS") {
    const domains = Array.isArray(message.domains) ? message.domains.filter((d) => typeof d === "string") : [];
    chrome.storage.local.set({ guardedDomains: domains }).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === "CHECK_RESTRICTED") {
    (async () => {
      const domains = await getGuardedDomains();
      const hostname = message.hostname || "";
      const managed = (await getLaunchedDomains()).some((d) => hostMatchesDomain(hostname, d));
      const onGuardedDomain = domains.some((d) => hostMatchesDomain(hostname, d));
      if (!onGuardedDomain) {
        sendResponse({ restricted: false, managed });
        return;
      }
      sendResponse({ restricted: isRestrictedPage(hostname, message.path || "", message.hash || ""), managed });
    })();
    return true;
  }
});
