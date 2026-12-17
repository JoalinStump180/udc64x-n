const EVENTS_KEY = "eventExplorer.events";
const EVENTS_PREFIX = "eventExplorer.events.";
const CONFIG_KEY = "eventExplorer.config";
const FILTERS_KEY = "eventExplorer.filters";

const rowsEl = document.getElementById("eventRows");
const emptyEl = document.getElementById("emptyState");
const detailsEl = document.getElementById("details");
const searchEl = document.getElementById("searchInput");
const sourceEl = document.getElementById("sourceFilter");
const searchModeEl = document.getElementById("searchMode");
const fromEl = document.getElementById("fromTime");
const toEl = document.getElementById("toTime");
const fromPickerEl = document.getElementById("fromPicker");
const toPickerEl = document.getElementById("toPicker");
const goTimeEl = document.getElementById("goTime");
const goPickerEl = document.getElementById("goPicker");
const goTimeStatusEl = document.getElementById("goTimeStatus");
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
let searchMode = "RAW";
let activeGoTimeId = null;
let goTimeMatches = [];
let goTimeIndex = -1;

function send(type, extra = {}) {
  return chrome.runtime.sendMessage({ type, ...extra });
}

function parseConfig(text) {
  // UI accepts any text. No validation errors are produced here.
  // content.js is the only place that interprets the config.
  const rules = [];
  const errors = []; // always empty
  let account = "";
  let accountSeen = false;

  String(text).split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;

    const match = line.match(/^([a-z][a-z0-9_-]*)\s*:\s*(.+)$/i);
    if (!match) return; // ignore free-form remarks

    const directive = match[1].toLowerCase();
    const value = match[2].trim();

    if (directive === "thisaccount" && !accountSeen) {
      account = value;
      accountSeen = true;
    } else if (directive === "logdiv") {
      rules.push({ directive: "logdiv", selector: value });
    }
    // msg and everything else are silently ignored here
  });

  return { rules, account, errors };
}

function safeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function parseSearchTokens(raw) {
  // Quoted phrases are one token; whitespace inside the quotes is preserved exactly.
  const tokens = [];
  const pattern = /"([^"]*)"|(\S+)/g;
  let match;
  while ((match = pattern.exec(String(raw))) !== null) {
    tokens.push(match[1] !== undefined ? match[1] : match[2]);
  }
  return tokens;
}

function parseTimestampInput(value) {
  const match = String(value).match(/^(\d{4})(\d{2})(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), 0);
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(mo) - 1 ||
      date.getDate() !== Number(d) || date.getHours() !== Number(h) ||
      date.getMinutes() !== Number(mi) || date.getSeconds() !== Number(s)) return null;
  return date.getTime();
}

function formatTimestampInput(date) {
  const pad = value => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function pickerValueToText(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatTimestampInput(date);
}

function eventTime(event) {
  const value = new Date(event?.timestamp || "").getTime();
  return Number.isFinite(value) ? value : null;
}

function eventSearchValues(event) {
  return [
    event.account, event.source, event.type, event.selector, event.pageUrl,
    event.pageTitle, event.target?.text, event.target?.tag,
    event.target?.id, event.target?.className
  ].map(value => String(value || "").toLowerCase());
}

function matchesSearch(event, rawQuery, mode, tokens) {
  if (!rawQuery) return true;
  const values = eventSearchValues(event);
  if (mode === "RAW") {
    const query = rawQuery.toLowerCase().trim();
    return !query || values.some(value => value.includes(query));
  }
  const checks = tokens.map(token => values.some(value => value.includes(token.toLowerCase())));
  return mode === "AND" ? checks.every(Boolean) : checks.some(Boolean);
}

function getVisibleEvents() {
  const rawQuery = searchEl.value;
  const tokens = parseSearchTokens(rawQuery);
  const fromTime = fromEl.value ? parseTimestampInput(fromEl.value) : null;
  const toTime = toEl.value ? parseTimestampInput(toEl.value) : null;
  if ((fromEl.value && fromTime === null) || (toEl.value && toTime === null)) return [];
  if (fromTime !== null && toTime !== null && fromTime > toTime) return [];

  return allEvents.filter(event => {
    if (sourceEl.value && event.source !== sourceEl.value) return false;
    if (fromEl.value || toEl.value) {
      const time = eventTime(event);
      if (time === null) return false;
      if (fromTime !== null && time < fromTime) return false;
      if (toTime !== null && time > toTime) return false;
    }
    return matchesSearch(event, rawQuery, searchMode, tokens);
  });
}

function updateSearchModeControls() {
  // RAW / AND / OR is always visible.
  // Preserve the user's selected search mode.
  searchModeEl.value = searchMode;
}

function render() {
  updateSearchModeControls();
  const visible = getVisibleEvents();
  visible.sort((a, b) => {
    const valueForSort = event => {
      if (sortKey === "selector") return event.selector;
      if (sortKey === "localTimestamp") {
        if (event.localTimestamp) return event.localTimestamp;
        const date = event.timestamp ? new Date(event.timestamp) : null;
        return date && Number.isFinite(date.getTime()) ? formatTimestampInput(date) : "";
      }
      return event[sortKey];
    };
    return String(valueForSort(a) || "").localeCompare(String(valueForSort(b) || "")) * sortDirection;
  });

  rowsEl.replaceChildren();
  let activeRow = null;
  for (const event of visible) {
    const tr = document.createElement("tr");
    if (event.id === selectedId) tr.classList.add("selected");
    if (event.id === activeGoTimeId) {
      tr.classList.add("go-time-target");
      activeRow = tr;
    }

    const date = event.timestamp ? new Date(event.timestamp) : null;
    const validDate = date && !Number.isNaN(date.getTime());

    // UTC timestamp, independent of the PC's timezone.
    const time = validDate
      ? date.toISOString().replace("T", " ").slice(0, 19).replace(/-/g, "")
      : "";

    // Prefer the local wall-clock time saved by background.js at capture time.
    // Older/imported events may not have localTimestamp; fall back to viewer-local time.
//const localts = event.localTimestamp || (validDate ? formatTimestampInput(date) : "");
    const localts = event.localTimestamp ||   "n/a";

    const values = [time, localts, event.account || "", event.source || "", event.type || "",
      event.selector || "", safeText(event.target?.text || "")];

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
  if (activeGoTimeId && !visible.some(e => e.id === activeGoTimeId)) {
    activeGoTimeId = null;
    goTimeMatches = [];
    goTimeIndex = -1;
  }
  if (activeRow && activeGoTimeId) {
    requestAnimationFrame(() => activeRow.scrollIntoView({ block: "center", behavior: "smooth" }));
  }
}

function navigateGoTime(direction) {
  if (!goTimeMatches.length || goTimeIndex < 0) return;
  const nextIndex = goTimeIndex + direction;
  if (nextIndex < 0 || nextIndex >= goTimeMatches.length) {
    goTimeStatusEl.textContent = direction < 0 ? "Already at the earliest matching event." : "Already at the latest matching event.";
    return;
  }
  goTimeIndex = nextIndex;
  const event = goTimeMatches[goTimeIndex];
  activeGoTimeId = event.id;
  selectedId = event.id;
  detailsEl.textContent = JSON.stringify(event, null, 2);
  goTimeStatusEl.textContent = `Event ${goTimeIndex + 1} of ${goTimeMatches.length}`;
  render();
}

function goToNearestTime() {
  const targetTime = parseTimestampInput(goTimeEl.value);
  if (targetTime === null) {
    goTimeStatusEl.textContent = "Enter a valid timestamp: YYYYMMDD HH:MM:SS";
    return;
  }

  const candidates = getVisibleEvents()
    .map(event => ({ event, time: eventTime(event) }))
    .filter(item => item.time !== null)
    .sort((a, b) => a.time - b.time);

  if (!candidates.length) {
    activeGoTimeId = null;
    goTimeMatches = [];
    goTimeIndex = -1;
    goTimeStatusEl.textContent = "No matching events in the current search/time range.";
    render();
    return;
  }

  let bestIndex = 0;
  let bestDistance = Math.abs(candidates[0].time - targetTime);
  for (let i = 1; i < candidates.length; i++) {
    const distance = Math.abs(candidates[i].time - targetTime);
    // If equally close, choose the earlier event.
    if (distance < bestDistance || (distance === bestDistance && candidates[i].time < candidates[bestIndex].time)) {
      bestDistance = distance;
      bestIndex = i;
    }
  }

  goTimeMatches = candidates.map(item => item.event);
  goTimeIndex = bestIndex;
  const event = goTimeMatches[goTimeIndex];
  activeGoTimeId = event.id;
  selectedId = event.id;
  detailsEl.textContent = JSON.stringify(event, null, 2);
  goTimeStatusEl.textContent = `Nearest: ${formatTimestampInput(new Date(candidates[bestIndex].time))} (difference ${Math.round(bestDistance / 1000)}s)`;
  render();
}

async function saveFilters() {
  const filters = {
    from: fromEl.value || "",
    to: toEl.value || ""
  };
  try {
    await chrome.storage.local.set({ [FILTERS_KEY]: filters });
  } catch (_) {}
}

function currentRangeMs() {
  const fromMs = fromEl.value ? parseTimestampInput(fromEl.value) : null;
  const parsedToMs = toEl.value ? parseTimestampInput(toEl.value) : null;
  // The text inputs have second precision; include the entire selected To second.
  const toMs = parsedToMs === null ? null : parsedToMs + 999;

  // Null means an open boundary. The background resolves it against available day keys.
  // Invalid values and reversed ranges deliberately produce no events (never fall back to today).
  if ((fromEl.value && fromMs === null) || (toEl.value && parsedToMs === null)) {
    return { fromMs: NaN, toMs: NaN };
  }
  if (fromMs !== null && toMs !== null && fromMs > toMs) {
    return { fromMs: NaN, toMs: NaN };
  }
  return { fromMs, toMs };
}

async function loadEventsForCurrentRange() {
  const { fromMs, toMs } = currentRangeMs();
  const state = await send("EVENT_EXPLORER_GET_STATE", { fromMs, toMs });
  allEvents = Array.isArray(state?.events) ? state.events : [];
  if (state?.config != null) configText.value = state.config;
  return state;
}

async function loadState() {
  // 1. Restore From/To first
  try {
    const saved = await chrome.storage.local.get(FILTERS_KEY);
    const filters = saved[FILTERS_KEY];
    if (filters && typeof filters === "object") {
      if (typeof filters.from === "string") fromEl.value = filters.from;
      if (typeof filters.to === "string") toEl.value = filters.to;
    }
  } catch (_) {}

  // 2. Use the restored range to load only matching day keys
  await loadEventsForCurrentRange();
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

const macroHelpDialog = document.getElementById("macroHelpDialog");
const macroHelpText = document.getElementById("macroHelpText");
const macroHelpStatus = document.getElementById("macroHelpStatus");
function closeMacroHelp() { macroHelpDialog.close(); }
document.getElementById("macroHelpBtn").addEventListener("click", () => {
  macroHelpStatus.textContent = "";
  macroHelpDialog.showModal();
});
document.getElementById("closeMacroHelpBtn").addEventListener("click", closeMacroHelp);
document.getElementById("doneMacroHelpBtn").addEventListener("click", closeMacroHelp);
document.getElementById("copyMacroHelpBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(macroHelpText.value);
    macroHelpStatus.textContent = "Reference copied.";
  } catch (_) {
    macroHelpText.focus();
    macroHelpText.select();
    const copied = document.execCommand("copy");
    macroHelpStatus.textContent = copied ? "Reference copied." : "Select the text and copy it manually.";
  }
});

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

document.getElementById("selfTestBtn").addEventListener("click", async () => {
  statusEl.textContent = "Self-test: posting message on active tab…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
      statusEl.textContent = "Self-test: open a normal http(s) page first.";
      return;
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        window.postMessage({
          type: "EVENT_EXPLORER_SELF_TEST",
          text: "self-test message",
          at: new Date().toISOString()
        }, "*");
      }
    });
    statusEl.textContent = "Self-test: postMessage sent. Check events if msg: message is enabled.";
  } catch (error) {
    statusEl.textContent = `Self-test failed: ${error.message}`;
  }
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

searchEl.addEventListener("input", () => {
  activeGoTimeId = null;
  goTimeMatches = [];
  goTimeIndex = -1;
  goTimeStatusEl.textContent = "";
  render();
});
searchModeEl.addEventListener("change", () => { searchMode = searchModeEl.value; render(); });
sourceEl.addEventListener("change", render);
[fromEl, toEl].forEach(input => input.addEventListener("change", async () => {
  activeGoTimeId = null;
  goTimeMatches = [];
  goTimeIndex = -1;
  goTimeStatusEl.textContent = "";
  await saveFilters();
  await loadEventsForCurrentRange();
  render();
}));

function openPicker(picker, textInput) {
  const parsed = textInput.value ? parseTimestampInput(textInput.value) : Date.now();
  if (parsed !== null) {
    const d = new Date(parsed);
    const pad = value => String(value).padStart(2, "0");
    picker.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  if (picker.showPicker) picker.showPicker(); else picker.click();
}
document.getElementById("fromCalendarBtn").addEventListener("click", () => openPicker(fromPickerEl, fromEl));
document.getElementById("toCalendarBtn").addEventListener("click", () => openPicker(toPickerEl, toEl));
document.getElementById("goCalendarBtn").addEventListener("click", () => openPicker(goPickerEl, goTimeEl));
fromPickerEl.addEventListener("change", () => { fromEl.value = pickerValueToText(fromPickerEl.value); fromEl.dispatchEvent(new Event("change")); });
toPickerEl.addEventListener("change", () => { toEl.value = pickerValueToText(toPickerEl.value); toEl.dispatchEvent(new Event("change")); });
goPickerEl.addEventListener("change", () => { goTimeEl.value = pickerValueToText(goPickerEl.value); });
document.getElementById("goTimeBtn").addEventListener("click", goToNearestTime);
document.getElementById("prevTimeBtn").addEventListener("click", () => navigateGoTime(-1));
document.getElementById("nextTimeBtn").addEventListener("click", () => navigateGoTime(1));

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
  const touchedDay = Object.keys(changes).some(k => k.startsWith(EVENTS_PREFIX) || k === EVENTS_KEY);
  if (touchedDay) {
    loadEventsForCurrentRange().then(() => render()).catch(() => {});
  }
});

loadState().catch(error => {
  statusEl.textContent = `Error: ${error.message}`;
});