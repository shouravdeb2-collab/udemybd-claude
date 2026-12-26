if (location.hash === "#replaced") {
  const status = document.getElementById("status");
  status.className = "blocked";
  status.textContent = "Signed out because your account signed in on another browser.";
}

chrome.runtime.sendMessage({ type: "GET_STATUS" }, (response) => {
  if (chrome.runtime.lastError || !response?.blockedBy?.length) return;
  const status = document.getElementById("status");
  status.className = "blocked";
  status.textContent = `Paused. Tools are signed out because these extensions can read cookies: ${response.blockedBy.join(", ")}. Turn them off, then click Connect on your dashboard again.`;
});

chrome.storage.local.get("guardedDomains", ({ guardedDomains }) => {
  const list = document.getElementById("domains");
  list.innerHTML = "";
  if (!guardedDomains || guardedDomains.length === 0) {
    list.innerHTML = '<li class="empty">none yet — open the Tool.Pendolux.Com dashboard once to sync</li>';
    return;
  }
  for (const d of guardedDomains) {
    const li = document.createElement("li");
    li.textContent = d;
    list.appendChild(li);
  }
});
