// Runs on every page, but only ever blocks something if the current
// hostname is one of the tool domains the signed-in employee has
// Vault access to (synced from the dashboard — see background.js
// guardedDomains). A cookie lives in the browser's shared cookie jar,
// not a single tab, so this has to be domain-scoped rather than
// tied to the one tab "Connect" happened to open — any tab on that
// domain is guarded, not just that one.
//
// Generic, not site-specific: many tool sites are single-page apps
// where clicking "Account settings" changes the URL via
// history.pushState() without a full page reload, so a one-time check
// at document_start would miss it. This re-checks on every URL change
// (same technique any SPA-aware extension uses, not a per-site
// "detector" that reads a particular site's menu DOM).
(() => {
  let lastPath = null;
  let managed = false; // is this tab on a session Tool.Pendolux.Com opened?

  function check() {
    // chrome.runtime.id disappears once the extension is disabled,
    // removed or reloaded, while this script lives on in the open tab.
    if (!chrome.runtime?.id) {
      clearInterval(timer);
      if (managed) closeSession();
      return;
    }
    const { pathname: path, hash } = window.location;
    if (path + hash === lastPath) return;
    lastPath = path + hash;
    chrome.runtime.sendMessage(
      { type: "CHECK_RESTRICTED", path, hash, hostname: window.location.hostname },
      (response) => {
        if (chrome.runtime.lastError) return;
        managed = !!response?.managed;
        if (response?.restricted) showBlockedNotice();
      }
    );
  }

  // While a tool page is open, notice quickly if the employee signed in
  // on another browser (the background also checks every 30s).
  const sessionTimer = setInterval(() => {
    if (!chrome.runtime?.id) return clearInterval(sessionTimer);
    if (managed) chrome.runtime.sendMessage({ type: "CHECK_SESSION" });
  }, 5000);

  const timer = setInterval(check, 1000);
  check();

  // Patch pushState/replaceState so SPA client-side navigations are
  // observed too, not just full page loads.
  for (const fn of ["pushState", "replaceState"]) {
    const original = history[fn];
    history[fn] = function (...args) {
      const result = original.apply(this, args);
      check();
      return result;
    };
  }
  window.addEventListener("popstate", check);
  window.addEventListener("hashchange", check);

  // The 1s interval above is the fallback for sites that change the visible "page" without ever
  // touching the History API (rare, but some SPAs do this) — a light
  // poll, cheap enough at this interval.

  // Leave the tool's page entirely, so its scripts stop running and
  // can't refresh the login while the cookies expire.
  function closeSession() {
    const html =
      '<!DOCTYPE html><meta charset="utf-8"><title>Tool.Pendolux.Com</title><h1>Signed out</h1>' +
      "<p>The Tool.Pendolux.Com extension was turned off or removed. Turn it on, then click Connect on your dashboard again.</p>";
    window.location.replace(URL.createObjectURL(new Blob([html], { type: "text/html" })));
  }

  function showBlockedNotice() {
    document.documentElement.innerHTML = "";
    const style = document.createElement("style");
    style.textContent = `
      html, body { margin: 0; height: 100%; background: #0b0f14; }
      .tv-blocked {
        height: 100%; display: flex; align-items: center; justify-content: center;
        font-family: system-ui, sans-serif; color: #e6edf3; text-align: center; padding: 24px;
      }
      .tv-blocked .card { max-width: 420px; }
      .tv-blocked h1 { font-size: 18px; margin: 0 0 8px; }
      .tv-blocked p { font-size: 14px; color: #9aa7b0; margin: 0 0 16px; }
      .tv-blocked button {
        background: #4f46e5; color: white; border: none; border-radius: 6px;
        padding: 8px 16px; font-size: 14px; cursor: pointer;
      }
    `;
    document.head.appendChild(style);
    const wrap = document.createElement("div");
    wrap.className = "tv-blocked";
    wrap.innerHTML = `
      <div class="card">
        <h1>This page is restricted</h1>
        <p>This page isn't available through a shared Tool.Pendolux.Com session. Ask your admin if you need something changed here.</p>
        <button id="tv-back">Go back</button>
      </div>
    `;
    document.documentElement.appendChild(wrap);
    document.getElementById("tv-back").addEventListener("click", () => {
      history.back();
      // Going back inside a single-page app doesn't reload the page we
      // just replaced with this notice, so do it ourselves.
      setTimeout(() => window.location.reload(), 300);
    });
  }
})();
