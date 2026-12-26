// Talks to the companion browser extension (see /extension folder).
// The extension's content script is injected ONLY on this app's own
// origin (see extension/manifest.json matches), listens for these
// window.postMessage events, and relays them to its background
// script — which is the only place cookies actually get set.
export const BRIDGE_SOURCE = "tool-vault-app";

export function pingExtension(timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window) return;
      if (e.data?.source === "tool-vault-extension" && e.data?.type === "PONG" && e.data?.id === id) {
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        resolve(true);
      }
    };
    window.addEventListener("message", onMsg);
    const timer = setTimeout(() => {
      window.removeEventListener("message", onMsg);
      resolve(false);
    }, timeoutMs);
    window.postMessage({ source: BRIDGE_SOURCE, type: "PING", id }, window.location.origin);
  });
}

// Tells the extension which domains the signed-in employee currently
// has access to, so its restricted-path guard knows which domains to
// watch. Call this once the employee's tool list has loaded.
export function syncDomains(domains: string[]) {
  window.postMessage({ source: BRIDGE_SOURCE, type: "SYNC_DOMAINS", domains }, window.location.origin);
}

// Asks the extension to check right away whether this login was replaced
// by one in another browser, and if so close the tools it opened.
export function recheckToolSessions() {
  window.postMessage({ source: BRIDGE_SOURCE, type: "CHECK_SESSION" }, window.location.origin);
}

// Reports failures from the extension (e.g. a cookie-reading extension
// is enabled). Returns an unsubscribe function.
export function onLaunchResult(cb: (result: { ok: boolean; error?: string }) => void) {
  const onMsg = (e: MessageEvent) => {
    if (e.source !== window) return;
    if (e.data?.source === "tool-vault-extension" && e.data?.type === "LAUNCH_RESULT") {
      cb({ ok: !!e.data.ok, error: e.data.error });
    }
  };
  window.addEventListener("message", onMsg);
  return () => window.removeEventListener("message", onMsg);
}

export function requestLaunch(payload: { launchToken: string; domain: string; launchUrl: string }) {
  // apiBase lets the extension's background script redeem the ticket
  // directly against the API — it never flows through this page's own
  // JS beyond the opaque, single-use token itself.
  window.postMessage(
    { source: BRIDGE_SOURCE, type: "LAUNCH_TOOL", payload: { ...payload, apiBase: window.location.origin } },
    window.location.origin
  );
}
