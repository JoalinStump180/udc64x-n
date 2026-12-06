const EVENTS_KEY = "eventExplorer.events";
const CONFIG_KEY = "eventExplorer.config";

const rowsEl = document.getElementById("eventRows");
const emptyEl = document.getElementById("emptyState");
const detailsEl = document.getElementById("details");
const searchEl = document.getElementById("searchInput");
const sourceEl = document.getElementById("sourceFilter");
const countEl = document.getElementById("countLabel");
const statusEl = document.getElementById("statusText");
const dialog = document.getElementById("configDialog");
const configText = document.getElementById("configText");
const configErrors = document.getElementById("configErrors");
const importFile = document.getElementById("importFile");

let allEvents = [];
let selectedId = null;
let sortKey = "timestamp";
let sortDirection = -1;

function send(type, extra = {}) {
  return chrome.runtime.sendMessage({ type, ...extra });
}

function parseConfig(text) {
  const rules = [];
  const errors = [];
  let account = "";
  let accountSeen = false;

  String(text).split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;

    const match = line.match(/^([a-z][a-z0-9_-]*)\s*:\s*(.+)$/i);
    if (!match) {
      errors.push(`Line ${index + 1}: expected "directive: value"`);
      return;
    }

    const directive = match[1].toLowerCase();
    const value = match[2].trim();

    if (directive === "thisaccount") {
      if (accountSeen) errors.push(`Line ${index + 1}: only one thisaccount directive is allowed`);
      else { account = value; accountSeen = true; }
      return;
    }

    if (directive !== "logdiv") {
      errors.push(`Line ${index + 1}: unsupported directive "${match[1]}"`);
      return;
    }
    try {
      document.querySelector(value);
      rules.push({ directive: "logdiv", selector: value });
    } catch (error) {
      errors.push(`Line ${index + 1}: invalid selector — ${error.message}`);
    }
  });

  return { rules, account, errors };
}

function safeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function render() {
  const query = searchEl.value.toLowerCase().trim();
  const source = sourceEl.value;

  let visible = allEvents.filter(event => {
    if (source && event.source !== source) return false;
    if (!query) return true;
    return [
      event.account, event.source, event.type, event.selector, event.pageUrl,
      event.pageTitle, event.target?.text, event.target?.tag,
      event.target?.id, event.target?.className
    ].some(value => String(value || "").toLowerCase().includes(query));
  });

  visible.sort((a, b) => {
    const av = sortKey === "selector" ? a.selector : a[sortKey];
    const bv = sortKey === "selector" ? b.selector : b[sortKey];
    return String(av || "").localeCompare(String(bv || "")) * sortDirection;
  });

  rowsEl.replaceChildren();
  for (const event of visible) {
    const tr = document.createElement("tr");
    if (event.id === selectedId) tr.classList.add("selected");

    //const time = event.timestamp ? new Date(event.timestamp).toLocaleTimeString() : "";
    const time = event.timestamp
    ? new Date(event.timestamp)
        .toISOString()
        .replace("T", " ")
        .slice(0, 19)
        .replace(/-/g, "")
    : "";
    const values = [
      time, event.account || "", event.source || "", event.type || "",
      event.selector || "", safeText(event.target?.text || "")
    ];

    values.forEach(value => {
      const td = document.createElement("td");
      td.textContent = value;
      td.title = value;
      tr.appendChild(td);
    });

    tr.addEventListener("click", () => {
      selectedId = event.id;
      detailsEl.textContent = JSON.stringify(event, null, 2);
      render();
    });
    rowsEl.appendChild(tr);
  }

  emptyEl.hidden = visible.length > 0;
  countEl.textContent = `${visible.length} / ${allEvents.length} events`;
  if (selectedId && !visible.some(e => e.id === selectedId)) {
    selectedId = null;
    detailsEl.textContent = "Select an event row to inspect its full record.";
  }
}

async function loadState() {
  const state = await send("EVENT_EXPLORER_GET_STATE");
  allEvents = Array.isArray(state?.events) ? state.events : [];
  configText.value = state?.config || "";
  document.getElementById("monitorState").textContent = "Ready";
  statusEl.textContent = "Configuration loaded";
  render();
}

document.getElementById("configBtn").addEventListener("click", () => {
  configErrors.textContent = "";
  dialog.showModal();
});
function closeDialog() { dialog.close(); }
document.getElementById("closeConfigBtn").addEventListener("click", closeDialog);
document.getElementById("cancelConfigBtn").addEventListener("click", closeDialog);

document.getElementById("applyConfigBtn").addEventListener("click", async () => {
  const result = parseConfig(configText.value);
  if (result.errors.length) {
    configErrors.textContent = result.errors.join("\n");
    return;
  }
  await send("EVENT_EXPLORER_SET_CONFIG", { config: configText.value });
  configErrors.textContent = "";
  statusEl.textContent = `${result.rules.length} logdiv rule(s); account: ${result.account || "(not set)"}`;
  closeDialog();
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  await send("EVENT_EXPLORER_CLEAR_EVENTS");
  allEvents = [];
  selectedId = null;
  detailsEl.textContent = "Select an event row to inspect its full record.";
  statusEl.textContent = "Event log cleared";
  render();
});

document.getElementById("exportBtn").addEventListener("click", async () => {
  const config = configText.value;
  const payload = {
    format: "event-explorer",
    version: 1,
    exportedAt: new Date().toISOString(),
    config,
    events: allEvents
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `event-explorer-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.getElementById("importBtn").addEventListener("click", () => {
  importFile.value = "";
  importFile.click();
});

importFile.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  if (!file) return;

  try {
    const parsed = JSON.parse(await file.text());
    const importedEvents = Array.isArray(parsed) ? parsed : parsed?.events;
    if (!Array.isArray(importedEvents)) {
      throw new Error("JSON must be an event array or an Event Explorer export containing an events array.");
    }

    // For legacy event arrays, use the account from the current config as a fallback.
    // For Event Explorer exports, each event's own account field is preserved.
    const currentConfig = parseConfig(configText.value);
    const importAccount = currentConfig.account || "";
    const result = await send("EVENT_EXPLORER_IMPORT_EVENTS", {
      events: importedEvents,
      importAccount
    });

    if (!result?.ok) throw new Error(result?.error || "Import failed");
    statusEl.textContent = `Import complete: ${result.added} added, ${result.skipped} duplicates/skipped`;
  } catch (error) {
    statusEl.textContent = `Import error: ${error.message}`;
  }
});

searchEl.addEventListener("input", render);
sourceEl.addEventListener("change", render);

document.querySelectorAll("thead th[data-sort]").forEach(th => {
  th.addEventListener("click", () => {
    const next = th.dataset.sort;
    if (sortKey === next) sortDirection *= -1;
    else { sortKey = next; sortDirection = 1; }
    render();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes[EVENTS_KEY]) {
    allEvents = changes[EVENTS_KEY].newValue || [];
    render();
  }
});

loadState().catch(error => {
  statusEl.textContent = `Error: ${error.message}`;
  document.getElementById("monitorState").textContent = "Error";
});