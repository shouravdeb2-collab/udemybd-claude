// Runs ONLY on the Tool.Pendolux.Com app's own origin (see manifest.json
// "matches"). Relays messages between the page and the background
// script. The page itself can never set cookies directly — only
// this trusted extension context can.
const BRIDGE_SOURCE = "tool-vault-app";
const EXT_SOURCE = "tool-vault-extension";

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const msg = event.data;
  if (!msg || msg.source !== BRIDGE_SOURCE) return;

  if (msg.type === "PING") {
    window.postMessage({ source: EXT_SOURCE, type: "PONG", id: msg.id }, window.location.origin);
    return;
  }

  if (msg.type === "LAUNCH_TOOL") {
    chrome.runtime.sendMessage({ type: "LAUNCH_TOOL", payload: msg.payload }, (response) => {
      window.postMessage(
        { source: EXT_SOURCE, type: "LAUNCH_RESULT", ok: !!response?.ok, error: response?.error },
        window.location.origin
      );
    });
  }

  if (msg.type === "CHECK_SESSION") {
    chrome.runtime.sendMessage({ type: "CHECK_SESSION" });
  }

  if (msg.type === "SYNC_DOMAINS") {
    chrome.runtime.sendMessage({ type: "SYNC_DOMAINS", domains: msg.domains });
  }
});
