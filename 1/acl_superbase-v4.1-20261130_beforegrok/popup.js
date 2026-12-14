
function parseRange(s) {
  const m = String(s || "1:10").trim().match(/^(\d+)\s*:\s*(\d+)$/);
  if (!m) return { from: 1, to: 10 };
  let a = Math.max(1, parseInt(m[1], 10));
  let b = Math.max(a, parseInt(m[2], 10));
  return { from: a, to: b };
}

document.getElementById("syncBtn")?.addEventListener("click", async () => {
  const range = parseRange(document.getElementById("syncRange")?.value);
  await chrome.storage.local.set({ syncRange: range.from + ":" + range.to });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = chrome.runtime.getURL("sync.html") +
    "?tabId=" + encodeURIComponent(tab ? tab.id : "") +
    "&from=" + range.from + "&to=" + range.to;
  chrome.windows.create({ url, type: "popup", width: 640, height: 520 });
});

document.getElementById("openExplorer")?.addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("explorer2.html") });
});

async function loadOpts() {
  const bag = await chrome.storage.local.get(["showStamps", "logAsks", "logSeenAsks", "logSeenAnswers", "showSeenDebug"]);
  const showStamps = bag.showStamps !== false;
  const logAsks = bag.logAsks !== false;
  const elShow = document.getElementById("optShowStamps");
  const elLog = document.getElementById("optLogAsks");
  const elSeenAsk = document.getElementById("optSeenAsks");
  const elSeenAns = document.getElementById("optSeenAnswers");
  if (elShow) elShow.checked = showStamps;
  if (elLog) elLog.checked = logAsks;
  if (elSeenAsk) elSeenAsk.checked = bag.logSeenAsks !== false;
  if (elSeenAns) elSeenAns.checked = bag.logSeenAnswers !== false;
  const elDbg = document.getElementById("optSeenDebug");
  if (elDbg) elDbg.checked = bag.showSeenDebug !== false;
}

async function saveOpts() {
  const showStamps = !!document.getElementById("optShowStamps")?.checked;
  const logAsks = !!document.getElementById("optLogAsks")?.checked;
  const logSeenAsks = !!document.getElementById("optSeenAsks")?.checked;
  const logSeenAnswers = !!document.getElementById("optSeenAnswers")?.checked;
  const showSeenDebug = !!document.getElementById("optSeenDebug")?.checked;
  await chrome.storage.local.set({ showStamps, logAsks, logSeenAsks, logSeenAnswers, showSeenDebug });
  chrome.runtime.sendMessage({ type: "settings-changed", showStamps, logAsks, logSeenAsks, logSeenAnswers, showSeenDebug }, () => void chrome.runtime.lastError);
}

document.getElementById("optShowStamps")?.addEventListener("change", saveOpts);
document.getElementById("optLogAsks")?.addEventListener("change", saveOpts);
document.getElementById("optSeenAsks")?.addEventListener("change", saveOpts);
document.getElementById("optSeenAnswers")?.addEventListener("change", saveOpts);
document.getElementById("optSeenDebug")?.addEventListener("change", saveOpts);


const flags = ["flag1", "flag2", "flag3"];

// Load
chrome.storage.local.get(flags, (bag) => {
  flags.forEach(id => {
    document.getElementById(id).checked = !!bag[id];
  });
});

// Save on change
flags.forEach(id => {
  document.getElementById(id).addEventListener("change", (e) => {
    chrome.storage.local.set({ [id]: e.target.checked });
  });
});




loadOpts();

(async () => {
  const box = document.getElementById("list");
  try {
    let rows = [];
    try {
      const db = await openDb();
      rows = await new Promise((resolve, reject) => {
        const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
        req.onerror = () => reject(req.error);
      });
    } catch (_) {}
    if (!rows.length) {
      const bag = await chrome.storage.local.get("recordsCache");
      rows = Array.isArray(bag.recordsCache) ? bag.recordsCache : [];
    }
    if (!rows.length) {
      box.textContent = "No chats yet. Open ChatGPT, Gemini, or Grok and send an ask.";
      return;
    }
    box.innerHTML = rows.slice(0, 40).map((r) => {
      const who = r.account ? ` · ${escapeHtml(r.account)}` : "";
      return `<div class="row"><div class="meta">${escapeHtml(r.date || "")} ${escapeHtml(r.time || "")} · ${escapeHtml(r.platform || "")}${who} · ${r.askCount || 0} asks</div><b>${escapeHtml(r.title || r.conversationId || "")}</b><br>${escapeHtml(r.url || r.conversationId || "")}</div>`;
    }).join("");
  } catch (err) {
    box.textContent = "DB error: " + err;
  }
})();

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}


// ---------------- Supabase settings / archive migration ----------------
async function sbPopupStatus() {
  const box = document.getElementById("sbStatus");
  if (!box) return;
  try {
    const status = await chrome.runtime.sendMessage({ type: "supabase-status" });
    if (!status) { box.textContent = "No response from background worker."; return; }
    const lines = [
      status.loggedIn ? ("Signed in" + (status.email ? " as " + status.email : "")) :
        (status.configured ? "Project configured; not signed in." : "Not connected."),
      "Pending sync batches: " + (status.pending || 0)
    ];
    if (status.error) lines.push("Last error: " + status.error);
    box.textContent = lines.join("\n");
  } catch (err) {
    box.textContent = "Status error: " + String(err);
  }
}

async function sbPopupLoad() {
  const bag = await chrome.storage.local.get(["sbProjectUrl", "sbAnonKey"]);
  const url = document.getElementById("sbProjectUrl");
  const key = document.getElementById("sbAnonKey");
  if (url) url.value = bag.sbProjectUrl || "";
  if (key) key.value = bag.sbAnonKey || "";
  await sbPopupStatus();
}

document.getElementById("sbConnect")?.addEventListener("click", async () => {
  const button = document.getElementById("sbConnect");
  const box = document.getElementById("sbStatus");
  button.disabled = true;
  box.textContent = "Saving settings / signing in…";
  try {
    const result = await chrome.runtime.sendMessage({
      type: "supabase-configure-login",
      url: document.getElementById("sbProjectUrl").value,
      anonKey: document.getElementById("sbAnonKey").value,
      email: document.getElementById("sbEmail").value,
      password: document.getElementById("sbPassword").value
    });
    if (!result || !result.ok) throw new Error(result && result.error || "Configuration failed.");
    document.getElementById("sbPassword").value = "";
    box.textContent = result.loggedIn
      ? "Connected and signed in as " + (result.email || "your account") + "."
      : "Project settings saved. Enter your Supabase Auth email/password to sign in.";
    await sbPopupStatus();
  } catch (err) {
    box.textContent = "Supabase setup error: " + String(err);
  } finally {
    button.disabled = false;
  }
});

document.getElementById("sbUpload")?.addEventListener("click", async () => {
  const button = document.getElementById("sbUpload");
  const box = document.getElementById("sbStatus");
  button.disabled = true;
  box.textContent = "Uploading existing IndexedDB archive…";
  try {
    const result = await chrome.runtime.sendMessage({ type: "supabase-upload-local" });
    if (!result || !result.ok) throw new Error(result && result.error || "Upload failed.");
    box.textContent = "Archive uploaded: " + result.conversations + " conversations, " +
      result.asks + " asks, " + result.answers + " answers, " + result.recycle + " recycle items.";
    await sbPopupStatus();
  } catch (err) {
    box.textContent = "Archive upload error: " + String(err);
  } finally {
    button.disabled = false;
  }
});

document.getElementById("sbFlush")?.addEventListener("click", async () => {
  const box = document.getElementById("sbStatus");
  box.textContent = "Retrying queued sync…";
  try {
    const result = await chrome.runtime.sendMessage({ type: "supabase-flush" });
    box.textContent = result && result.ok
      ? "Sync queue is clear."
      : "Sync still pending: " + (result && result.pending != null ? result.pending : "unknown") +
        (result && result.reason ? " (" + result.reason + ")" : "");
    await sbPopupStatus();
  } catch (err) {
    box.textContent = "Retry error: " + String(err);
  }
});

document.getElementById("sbLogout")?.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "supabase-logout" });
  await sbPopupStatus();
});

sbPopupLoad();
