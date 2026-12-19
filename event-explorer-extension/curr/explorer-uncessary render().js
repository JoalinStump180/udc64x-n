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
const deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const saveImagesBtn = document.getElementById("saveImagesBtn");
const zoomEl = document.getElementById("zoomPreview");

let allEvents = [];
let selectedId = null;
// Multi-selection is UI-only. IDs refer to the underlying event records.
let selectedEventIds = new Set();
let selectionAnchorId = null;
let sortKey = "timestamp";
let sortDirection = -1;
let searchMode = "RAW";
let activeGoTimeId = null;
let goTimeMatches = [];
let goTimeIndex = -1;
let suppressStorageRefresh = false;
// A row-local edit changes Chrome storage, but should not cause the storage listener
// to reload/rebuild the entire table. Match the day keys touched by that one edit.
const pendingLocalEditStorageKeys = new Set();

function storageDayKeyForTimestamp(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = number => String(number).padStart(2, "0");
  return EVENTS_PREFIX + `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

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
      // Mirror content.js grammar so old events can be formatted consistently.
      const attrMatch = value.match(/\s+attr\s*:\s*/i);
      const beforeAttr = (attrMatch ? value.slice(0, attrMatch.index) : value).trim();
      const urlMatch = beforeAttr.match(/\s+urlf(?:ilter|liter)\s*:\s*(.*)$/i);
      const selectorSpec = (urlMatch ? beforeAttr.slice(0, urlMatch.index) : beforeAttr).trim();
      const urlTerms = urlMatch ? urlMatch[1].trim().split(/\s+/).filter(Boolean) : [];
      const urlFilterAll = urlTerms.includes("*");
      const urlFilters = urlFilterAll ? [] : urlTerms.map(term => term.toLowerCase());
      let selector = selectorSpec;
      let nearestMax = 0;
      const autoMatch = selectorSpec.match(/^autotest1\s+(.+?)\s+(\d+)$/i);
      if (autoMatch) { selector = autoMatch[1].trim(); nearestMax = Number(autoMatch[2]); }
      let textTemplate = "";
      if (attrMatch) {
        for (const rawPart of value.slice(attrMatch.index + attrMatch[0].length).split(";")) {
          const textMatch = rawPart.trim().match(/^text\s+(.+)$/i);
          if (textMatch) textTemplate = textMatch[1].trim();
        }
      }
      rules.push({ directive: "logdiv", selector, textTemplate, nearestMax, urlFilters, urlFilterAll });
    }
    // msg and everything else are silently ignored here
  });

  return { rules, account, errors };
}

function safeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

// ---------- Text column templates (evaluated at display time) ----------
// Same logic as resolveEventPath() in background.js; keep the two in sync.
// Optional character range suffix: $target.text[0:20]  [:20]  [5:]  [-10:]  (end exclusive)
function resolveEventPath(event, rawPath) {
  let path = String(rawPath || "");
  let range = null;
  const rangeMatch = path.match(/^(.*)\[(-?\d*):(-?\d*)\]$/);
  if (rangeMatch) {
    path = rangeMatch[1];
    range = [
      rangeMatch[2] === "" ? undefined : Number(rangeMatch[2]),
      rangeMatch[3] === "" ? undefined : Number(rangeMatch[3])
    ];
  }
  let value = event;
  for (const part of path.split(".")) {
    if (value == null || (typeof value !== "object" && typeof value !== "function")) return "";
    if (!Object.prototype.hasOwnProperty.call(value, part)) return "";
    value = value[part];
  }
  if (value == null) return "";
  if (typeof value === "object") {
    try { return JSON.stringify(value); } catch (_) { return String(value); }
  }
  const text = String(value).replace(/\s+/g, " ").trim();
  return range ? Array.from(text).slice(range[0], range[1]).join("") : text;
}

// The two characters \n in a template become a real line break; values are never altered by that.
function expandTemplate(template, event) {
  return String(template)
    .replace(/\\n/g, "\n")
    .replace(/\$([A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*(?:\[-?\d*:-?\d*\])?)/g,
      (_, path) => resolveEventPath(event, path))
    .slice(0, 5000);
}

// selector -> text template from the CURRENT saved config (first rule with a template wins).
let textTemplates = new Map();

function applyLiveRules(configString) {
  textTemplates = new Map();
  for (const rule of parseConfig(configString).rules) {
    if (rule.textTemplate && !textTemplates.has(rule.selector)) {
      textTemplates.set(rule.selector, rule.textTemplate);
    }
  }
}

function eventDisplayText(event) {
  if (event?.source === "DOM_INDEX") return safeText(event?.target?.text || event?.text || "");
  const template = event?.selector ? textTemplates.get(event.selector) : undefined;
  return template ? expandTemplate(template, event) : safeText(event?.target?.text || "");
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
    event.pageTitle, event.target?.text, eventDisplayText(event), event.target?.tag,
    event.target?.id, event.target?.className, event.relativeSelector, event.groupId,
    event.depth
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

function eventSelectionKey(event) {
  // Include account and timestamp so imported records with a reused ID do not
  // accidentally select/delete another account's record.
  if (event?.id != null) return JSON.stringify([String(event.account || ""), String(event.id), String(event.timestamp || "")]);
  return JSON.stringify(["legacy", event || {}]);
}

function clearEventSelection() {
  selectedEventIds.clear();
  selectionAnchorId = null;
}

function updateSelectionControls() {
  const count = selectedEventIds.size;
  deleteSelectedBtn.disabled = count === 0;
  deleteSelectedBtn.textContent = `Delete selected (${count})`;
  clearSelectionBtn.disabled = count === 0;

  const imageCount = count === 0 ? 0
    : allEvents.filter(event => eventImageUrl(event) && selectedEventIds.has(eventSelectionKey(event))).length;
  saveImagesBtn.disabled = imageCount === 0;
  saveImagesBtn.textContent = `Save images (${imageCount})`;
}

// ---------- Event images: thumbnail column, hover zoom, save to disk ----------
function eventImageUrl(event) {
  return event?.target?.imageUrl || "";
}

const IMAGE_EXTENSIONS = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
  "image/avif": "avif", "image/bmp": "bmp", "image/svg+xml": "svg"
};

function imageFilename(event, blob, url) {
  const digits = String(event.localTimestamp || "").replace(/\D/g, "");
  const base = digits.length >= 14
    ? `${digits.slice(0, 8)}_${digits.slice(8, 14)}`
    : "image";
  const tail = String(event.id || "").split("-").pop().replace(/\W/g, "");
  const urlExt = (String(url).split(/[?#]/)[0].match(/\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i) || [])[1];
  const ext = IMAGE_EXTENSIONS[blob.type] || (urlExt ? urlExt.toLowerCase().replace("jpeg", "jpg") : "img");
  return `${base}${tail ? "_" + tail : ""}.${ext}`;
}

async function fetchImageBlob(url) {
  const response = await fetch(url, { credentials: "include", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  if (/^text\//i.test(blob.type)) throw new Error("not an image");
  return blob;
}

function downloadBlob(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}

async function saveOneImage(event) {
  const url = eventImageUrl(event);
  if (!url) return;
  try {
    const blob = await fetchImageBlob(url);
    downloadBlob(blob, imageFilename(event, blob, url));
    statusEl.textContent = "Image saved.";
  } catch (error) {
    statusEl.textContent = `Image save failed: ${error.message}`;
  }
}

async function saveSelectedImages() {
  const items = allEvents.filter(event => eventImageUrl(event) && selectedEventIds.has(eventSelectionKey(event)));
  if (!items.length) return;

  // Pick a folder once when the browser supports it; otherwise use normal downloads.
  let dir = null;
  if (typeof window.showDirectoryPicker === "function") {
    try {
      dir = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (error) {
      if (error?.name === "AbortError") {
        statusEl.textContent = "Save images cancelled.";
        return;
      }
      dir = null;
    }
  }

  saveImagesBtn.disabled = true;
  const usedNames = new Set();
  let saved = 0;
  let failed = 0;
  for (const event of items) {
    const url = eventImageUrl(event);
    try {
      const blob = await fetchImageBlob(url);
      let name = imageFilename(event, blob, url);
      if (usedNames.has(name)) {
        const dot = name.lastIndexOf(".");
        let n = 2;
        while (usedNames.has(`${name.slice(0, dot)}-${n}${name.slice(dot)}`)) n++;
        name = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
      }
      usedNames.add(name);
      if (dir) {
        const handle = await dir.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      } else {
        downloadBlob(blob, name);
      }
      saved++;
    } catch (_) {
      failed++;
    }
    statusEl.textContent = `Saving images... ${saved + failed} / ${items.length}`;
  }
  statusEl.textContent = `Saved ${saved} image(s)${failed ? `, ${failed} failed` : ""}.`;
  updateSelectionControls();
}

// One floating preview shows the image at natural size, shrunk only to fit the panel.
const lastMouse = { x: 0, y: 0 };

function positionZoom() {
  if (zoomEl.hidden) return;
  const pad = 14;
  const w = zoomEl.offsetWidth;
  const h = zoomEl.offsetHeight;
  let x = lastMouse.x - w - pad;
  if (x < 8) x = Math.min(lastMouse.x + pad, window.innerWidth - w - 8);
  x = Math.max(8, x);
  const y = Math.max(8, Math.min(lastMouse.y - h / 2, window.innerHeight - h - 8));
  zoomEl.style.left = `${x}px`;
  zoomEl.style.top = `${y}px`;
}

function showZoom(url, mouseEvent) {
  lastMouse.x = mouseEvent.clientX;
  lastMouse.y = mouseEvent.clientY;
  if (zoomEl.getAttribute("src") !== url) zoomEl.src = url;
  zoomEl.hidden = false;
  positionZoom();
}

function moveZoom(mouseEvent) {
  lastMouse.x = mouseEvent.clientX;
  lastMouse.y = mouseEvent.clientY;
  positionZoom();
}

function hideZoom() {
  zoomEl.hidden = true;
}

zoomEl.addEventListener("load", positionZoom);
zoomEl.addEventListener("error", hideZoom);
window.addEventListener("blur", hideZoom);

function buildImageCell(event) {
  const td = document.createElement("td");
  td.className = "imageCell";
  const url = eventImageUrl(event);
  if (!url) return td;

  const wrap = document.createElement("div");
  wrap.className = "thumbWrap";

  const img = new Image();
  img.className = "thumb";
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  img.alt = "";
  img.src = url;
  img.addEventListener("error", () => img.classList.add("broken"));
  img.addEventListener("mouseenter", mouseEvent => showZoom(url, mouseEvent));
  img.addEventListener("mousemove", moveZoom);
  img.addEventListener("mouseleave", hideZoom);
  img.addEventListener("dblclick", mouseEvent => {
    mouseEvent.stopPropagation();
    window.open(url, "_blank", "noopener");
  });

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "imgSave";
  saveBtn.textContent = "\u2913";
  saveBtn.title = "Save image";
  saveBtn.addEventListener("click", clickEvent => {
    clickEvent.stopPropagation();
    saveOneImage(event);
  });

  wrap.append(img, saveBtn);
  td.appendChild(wrap);
  return td;
}
function formatEventDetails(event) {
  const { target, ...rest } = event || {};
  const { text, ...targetRest } = target || {};

  const ordered = {};
  let inserted = false;
  for (const [key, value] of Object.entries(rest)) {
    ordered[key] = value;
    if (key === "pageUrl") {          // put text directly beneath pageUrl
      ordered.text = text ?? "";
      inserted = true;
    }
  }
  if (!inserted) ordered.text = text ?? "";   // events with no pageUrl: text goes last among the top fields
  ordered.target = targetRest;                // the rest of target (tag, id, className, outerHTML, imageUrl)

  return JSON.stringify(ordered, null, 2);
}
function selectEventFromClick(event, visible, mouseEvent) {
  const clickedKey = eventSelectionKey(event);
  const indexById = new Map(visible.map((item, index) => [eventSelectionKey(item), index]));

  if (mouseEvent.shiftKey && selectionAnchorId != null && indexById.has(selectionAnchorId)) {
    const anchorIndex = indexById.get(selectionAnchorId);
    const clickedIndex = indexById.get(clickedKey);
    const start = Math.min(anchorIndex, clickedIndex);
    const end = Math.max(anchorIndex, clickedIndex);
    if (!mouseEvent.ctrlKey && !mouseEvent.metaKey) selectedEventIds.clear();
    for (let i = start; i <= end; i++) selectedEventIds.add(eventSelectionKey(visible[i]));
  } else if (mouseEvent.ctrlKey || mouseEvent.metaKey) {
    if (selectedEventIds.has(clickedKey)) selectedEventIds.delete(clickedKey);
    else selectedEventIds.add(clickedKey);
    selectionAnchorId = clickedKey;
  } else {
    selectedEventIds.clear();
    selectedEventIds.add(clickedKey);
    selectionAnchorId = clickedKey;
  }

  selectedId = event.id;
  detailsEl.textContent = formatEventDetails(event);
  //detailsEl.textContent = JSON.stringify(event, null, 2);
}

const EDITABLE_FIELDS = ["type", "selector", "pageUrl", "pageTitle", "timestamp", "localTimestamp", "tabId", "target.text", "target.selector", "target.tag"];

function eventEditText(event) {
  const values = {
    type: event.type, selector: event.selector, pageUrl: event.pageUrl, pageTitle: event.pageTitle,
    timestamp: event.timestamp, localTimestamp: event.localTimestamp, tabId: event.tabId,
    "target.text": event.target?.text, "target.selector": event.target?.selector || event.relativeSelector,
    "target.tag": event.target?.tag || event.tagName
  };
  return EDITABLE_FIELDS.map(field => `${field}\n${String(values[field] ?? "")}`).join("\n");
}

function parseEventEditText(text) {
  const headers = new Map(EDITABLE_FIELDS.map(field => [field.toLowerCase(), field]));
  const lines = String(text).replace(/\r/g, "").split("\n");
  const patch = {};
  let current = null;
  let chunks = [];
  const flush = () => {
    if (!current) return;
    const value = chunks.join("\n");
    if (current.startsWith("target.")) {
      patch.target ||= {};
      patch.target[current.slice(7)] = value;
    } else patch[current] = value;
  };
  for (const line of lines) {
    const key = headers.get(line.trim().toLowerCase());
    if (key) { flush(); current = key; chunks = []; }
    else if (current) chunks.push(line);
  }
  flush();
  return patch;
}

function makeRowEditor(event, textCell, row) {
  const originalText = eventEditText(event);
  const wrap = document.createElement("div");
  wrap.className = "textCellWrap";
  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "rowEditBtn";
  editBtn.textContent = "Edit";
  editBtn.title = "Edit this event record";
  const display = document.createElement("div");
  display.className = "cellClamp";
  display.textContent = eventDisplayText(event);
  const editor = document.createElement("div");
  editor.className = "rowEditor";
  editor.hidden = true;
  const area = document.createElement("textarea");
  area.className = "rowEditArea";
  area.value = originalText;
  const actions = document.createElement("div");
  actions.className = "rowEditActions";
  const save = document.createElement("button");
  save.type = "button"; save.textContent = "Save";
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.textContent = "Cancel";
  actions.append(save, cancel);
  editor.append(area, actions);
  wrap.append(editBtn, display, editor);
  textCell.append(wrap);

  const stop = callback => mouseEvent => { mouseEvent.stopPropagation(); callback(mouseEvent); };
  editBtn.addEventListener("click", stop(() => {
    area.value = eventEditText(event);
    display.hidden = true; editBtn.hidden = true; editor.hidden = false;
    area.focus();
  }));
  cancel.addEventListener("click", stop(() => {
    area.value = eventEditText(event);
    editor.hidden = true; display.hidden = false; editBtn.hidden = false;
  }));
  save.addEventListener("click", stop(async () => {
    const patch = parseEventEditText(area.value);
    if (!Object.keys(patch).length) {
      editor.hidden = true; display.hidden = false; editBtn.hidden = false;
      statusEl.textContent = "No recognized field headers found; nothing was saved.";
      return;
    }
    save.disabled = cancel.disabled = true;
    const pendingKeys = [];
    if (!String(event.id || "").startsWith("domidx:")) {
      const oldKey = storageDayKeyForTimestamp(event.timestamp);
      const newKey = patch.timestamp !== undefined ? storageDayKeyForTimestamp(patch.timestamp) : oldKey;
      for (const key of new Set([oldKey, newKey].filter(Boolean))) {
        pendingLocalEditStorageKeys.add(key);
        pendingKeys.push(key);
      }
    }
    try {
      const result = await send("EVENT_EXPLORER_UPDATE_EVENT", {
        id: event.id, account: event.account || "", timestamp: event.timestamp || "", patch
      });
      if (!result?.ok) throw new Error(result?.error || "Save failed.");
      // Chrome emits onChanged for the storage write. Keep the matching keys marked
      // until that notification is consumed, with a timeout as a safety cleanup.
      if (pendingKeys.length) setTimeout(() => pendingKeys.forEach(key => pendingLocalEditStorageKeys.delete(key)), 5000);
      const updated = result.record || {};
      Object.assign(event, updated);
      if (patch.target) {
        event.target = { ...(event.target || {}), ...patch.target };
        if (patch.target.tag !== undefined) event.tagName = patch.target.tag;
        if (patch.target.selector !== undefined) event.relativeSelector = patch.target.selector;
      }
      if (patch.selector !== undefined) event.selector = patch.selector;
      if (patch.type !== undefined) event.type = patch.type;
      if (patch.pageUrl !== undefined) event.pageUrl = patch.pageUrl;
      if (patch.pageTitle !== undefined) event.pageTitle = patch.pageTitle;
      if (patch.timestamp !== undefined) event.timestamp = patch.timestamp;
      if (patch.localTimestamp !== undefined) event.localTimestamp = patch.localTimestamp;
      if (patch.tabId !== undefined) event.tabId = patch.tabId;
      display.textContent = eventDisplayText(event);
      display.title = display.textContent;
      const date = event.timestamp ? new Date(event.timestamp) : null;
      const validDate = date && !Number.isNaN(date.getTime());
      const utcTime = validDate ? date.toISOString().replace("T", " ").slice(0, 19).replace(/-/g, "") : "";
      const rowValues = [utcTime, event.localTimestamp || "n/a", event.account || "", event.source || "", event.type || "",
        event.selector || "", event.tagName || event.target?.tag || "", event.idAttribute || event.target?.id || "",
        event.className || event.target?.className || "", event.depth == null ? "" : String(event.depth), event.groupId || ""];
      rowValues.forEach((value, index) => {
        if (row.cells[index]) { row.cells[index].textContent = value; row.cells[index].title = value; }
      });
      const pageUrlCell = row.querySelector('[data-col="pageUrl"]');
      if (pageUrlCell) { pageUrlCell.textContent = event.pageUrl || ""; pageUrlCell.title = event.pageUrl || ""; }
      area.value = eventEditText(event);
      editor.hidden = true; display.hidden = false; editBtn.hidden = false;
      if (selectedId === event.id) detailsEl.textContent = formatEventDetails(event);
      statusEl.textContent = "Event updated.";
    } catch (error) {
      pendingKeys.forEach(key => pendingLocalEditStorageKeys.delete(key));
      statusEl.textContent = `Save failed: ${error.message}`;
    } finally {
      save.disabled = cancel.disabled = false;
    }
  }));
}

function render() {
  hideZoom();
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
    if (selectedEventIds.has(eventSelectionKey(event))) tr.classList.add("multi-selected");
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
      event.selector || "", event.tagName || event.target?.tag || "", event.idAttribute || event.target?.id || "",
      event.className || event.target?.className || "", event.depth == null ? "" : String(event.depth),
      event.groupId || "", event.pageUrl || "", eventDisplayText(event)];

    //jcxn:  each item only on a single line, exceeding part is truncated,
   if (0) values.forEach(value => {
      const td = document.createElement("td");
      td.textContent = value;
      td.title = value;
      tr.appendChild(td);
    });
    
    const rowColumnKeys = ["timestamp", "localTimestamp", "account", "source", "type", "selector", "tag", "id", "class", "depth", "groupId", "pageUrl", "text"];
    values.forEach((value, i) => {
      const td = document.createElement("td");
      td.dataset.col = rowColumnKeys[i];
      td.title = value;
      if (i === 12) {                             // Text column + row-local editor
        makeRowEditor(event, td, tr);
      } else {
        td.textContent = value;
      }
      tr.appendChild(td);
    });
    
    const imageCell = buildImageCell(event);
    imageCell.dataset.col = "image";
    tr.appendChild(imageCell);

    tr.addEventListener("click", mouseEvent => {
      selectEventFromClick(event, visible, mouseEvent);
      render();
    });
    rowsEl.appendChild(tr);
  }

  // New row cells must inherit the persisted visibility and widths after every render.
  applyColumnSettings();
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
  // A selection must never silently retain IDs that are no longer in the
  // currently loaded/visible result set (for example after changing date range).
  const visibleIds = new Set(visible.map(eventSelectionKey));
  for (const id of selectedEventIds) {
    if (!visibleIds.has(id)) selectedEventIds.delete(id);
  }
  if (selectionAnchorId != null && !visibleIds.has(selectionAnchorId)) selectionAnchorId = null;
  updateSelectionControls();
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
  const [state, indexedState] = await Promise.all([
    send("EVENT_EXPLORER_GET_STATE", { fromMs, toMs }),
    send("EVENT_EXPLORER_GET_INDEXED_ANCESTORS")
  ]);
  const loggedEvents = Array.isArray(state?.events) ? state.events : [];
  const indexedEvents = indexedState?.ok && Array.isArray(indexedState.records)
    ? indexedState.records.map(record => {
        const date = new Date(record.indexedAt || "");
        const validDate = Number.isFinite(date.getTime());
        return {
          id: `domidx:${record.id}`,
          account: "IndexedDB",
          source: "DOM_INDEX",
          type: record.type || "DOM_INDEX",
          tabId: record.tabId ?? null,
          selector: record.selector || "",
          relativeSelector: record.relativeSelector || "",
          groupId: record.groupId || "",
          depth: Number(record.depth) || 0,
          timestamp: validDate ? date.toISOString() : "",
          localTimestamp: record.localTimestamp || (validDate ? formatTimestampInput(date) : "n/a"),
          pageUrl: record.pageUrl || "",
          pageTitle: record.pageTitle || "",
          tagName: record.tagName || "",
          idAttribute: record.idAttribute || "",
          className: record.className || "",
          target: {
            text: record.text || "",
            tag: record.tagName || "",
            id: record.idAttribute || "",
            className: record.className || ""
          }
        };
      })
    : [];
  allEvents = [...loggedEvents, ...indexedEvents];
  if (state?.config != null) {
    configText.value = state.config;
    applyLiveRules(state.config);
  }
  return state;
}

async function loadState() {
  await loadColumnSettings();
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
  applyLiveRules(configText.value);   // existing rows re-expand with the new text templates
  render();
  configErrors.textContent = "";
  statusEl.textContent = `${result.rules.length} logdiv rule(s); account: ${result.account || "(not set)"}`;
  closeDialog();
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  await send("EVENT_EXPLORER_CLEAR_EVENTS");
  allEvents = [];
  selectedId = null;
  clearEventSelection();
  detailsEl.textContent = "Select an event row to inspect its full record.";
  statusEl.textContent = "Event log cleared";
  render();
});

saveImagesBtn.addEventListener("click", saveSelectedImages);

clearSelectionBtn.addEventListener("click", () => {
  clearEventSelection();
  render();
});

deleteSelectedBtn.addEventListener("click", async () => {
  const keys = [...selectedEventIds];
  if (!keys.length) return;
  const noun = keys.length === 1 ? "event" : "events";
  if (!confirm(`Permanently delete ${keys.length} selected ${noun}?`)) return;

  const visibleBefore = getVisibleEvents().slice().sort((a, b) => {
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
  const deletedKeys = new Set(keys);
  const anchorEvent = visibleBefore.find(event => deletedKeys.has(eventSelectionKey(event)));
  const anchorIndex = anchorEvent ? visibleBefore.indexOf(anchorEvent) : 0;
  const keepSelectedId = selectedId && !visibleBefore.some(event => event.id === selectedId && deletedKeys.has(eventSelectionKey(event))) ? selectedId : null;
  const activeGoTimeKeyBefore = allEvents.find(event => event.id === activeGoTimeId);
  const activeGoTimeSelectionKey = activeGoTimeKeyBefore ? eventSelectionKey(activeGoTimeKeyBefore) : null;

  deleteSelectedBtn.disabled = true;
  suppressStorageRefresh = true;
  statusEl.textContent = `Deleting ${keys.length} selected ${noun}…`;
  try {
    const result = await send("EVENT_EXPLORER_DELETE_EVENTS", { keys });
    if (!result?.ok) throw new Error(result?.error || "Deletion failed");

    clearEventSelection();
    if (activeGoTimeSelectionKey && deletedKeys.has(activeGoTimeSelectionKey)) activeGoTimeId = null;
    if (!activeGoTimeId) { goTimeMatches = []; goTimeIndex = -1; }
    await loadEventsForCurrentRange();
    suppressStorageRefresh = false;

    const visibleAfter = getVisibleEvents().slice().sort((a, b) => {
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

    if (keepSelectedId && visibleAfter.some(event => event.id === keepSelectedId)) {
      selectedId = keepSelectedId;
    } else {
      const next = visibleAfter[Math.min(anchorIndex, Math.max(0, visibleAfter.length - 1))];
      selectedId = next?.id || null;
    }
    const selectedEvent = allEvents.find(event => event.id === selectedId);
    detailsEl.textContent = selectedEvent
      ? JSON.stringify(selectedEvent, null, 2)
      : "Select an event row to inspect its full record.";
    statusEl.textContent = `Deleted ${result.deleted || 0} of ${keys.length} selected ${noun}`;
    render();
  } catch (error) {
    suppressStorageRefresh = false;
    statusEl.textContent = `Delete failed: ${error.message}`;
    // Restore the selected IDs so the user can retry.
    selectedEventIds = new Set(keys);
    render();
  }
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

let searchTimer = null;
searchEl.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    clearEventSelection();
    activeGoTimeId = null;
    goTimeMatches = [];
    goTimeIndex = -1;
    goTimeStatusEl.textContent = "";
    render();
  }, 500);
});
searchModeEl.addEventListener("change", () => { clearEventSelection(); searchMode = searchModeEl.value; render(); });
sourceEl.addEventListener("change", () => { clearEventSelection(); render(); });
[fromEl, toEl].forEach(input => input.addEventListener("change", async () => {
  clearEventSelection();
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

const COLUMN_SETTINGS_KEY = "eventExplorer.columns.v1";
const COLUMN_DEFS = [
  ["timestamp", "Timestamp (UTC)"], ["localTimestamp", "LocalTS"], ["account", "Account"],
  ["source", "Source"], ["type", "Type"], ["selector", "Selector"], ["tag", "Tag"],
  ["id", "ID"], ["class", "Class"], ["depth", "Depth"], ["groupId", "Group"],
  ["pageUrl", "URL"], ["text", "Text"], ["image", "Image"]
];
let columnSettings = { visible: {}, widths: {} };
let columnMenuEl = null;

function applyColumnSettings() {
  for (const [key] of COLUMN_DEFS) {
    const visible = columnSettings.visible[key] !== false;
    document.querySelectorAll(`[data-col="${key}"]`).forEach(el => {
      el.style.display = visible ? "" : "none";
      const width = Number(columnSettings.widths[key]);
      if (Number.isFinite(width) && width >= 40 && width <= 1200) el.style.width = `${width}px`;
    });
  }
}

async function saveColumnSettings() {
  try { await chrome.storage.local.set({ [COLUMN_SETTINGS_KEY]: columnSettings }); }
  catch (error) { statusEl.textContent = `Could not save column settings: ${error.message}`; }
}

async function loadColumnSettings() {
  try {
    const saved = await chrome.storage.local.get(COLUMN_SETTINGS_KEY);
    const value = saved[COLUMN_SETTINGS_KEY];
    if (value && typeof value === "object") {
      columnSettings = {
        visible: value.visible && typeof value.visible === "object" ? value.visible : {},
        widths: value.widths && typeof value.widths === "object" ? value.widths : {}
      };
    }
  } catch (_) {}
  applyColumnSettings();
}

function closeColumnMenu() {
  if (columnMenuEl) columnMenuEl.hidden = true;
}

function openColumnMenu(x, y) {
  if (!columnMenuEl) {
    columnMenuEl = document.createElement("div");
    columnMenuEl.id = "columnMenu";
    columnMenuEl.hidden = true;
    const heading = document.createElement("div");
    heading.textContent = "Visible columns";
    heading.style.fontWeight = "bold";
    heading.style.marginBottom = "5px";
    columnMenuEl.appendChild(heading);
    for (const [key, label] of COLUMN_DEFS) {
      const item = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.dataset.colToggle = key;
      cb.addEventListener("change", async () => {
        columnSettings.visible[key] = cb.checked;
        applyColumnSettings();
        await saveColumnSettings();
      });
      const span = document.createElement("span");
      span.textContent = label;
      item.append(cb, span);
      columnMenuEl.appendChild(item);
    }
    const hint = document.createElement("div");
    hint.className = "columnMenuHint";
    hint.textContent = "Drag a header's right edge to resize. Settings are saved automatically.";
    columnMenuEl.appendChild(hint);
    document.body.appendChild(columnMenuEl);
  }
  columnMenuEl.querySelectorAll("input[data-col-toggle]").forEach(cb => {
    const key = cb.dataset.colToggle;
    cb.checked = columnSettings.visible[key] !== false;
  });
  columnMenuEl.hidden = false;
  const rect = columnMenuEl.getBoundingClientRect();
  columnMenuEl.style.left = `${Math.max(4, Math.min(x, window.innerWidth - rect.width - 4))}px`;
  columnMenuEl.style.top = `${Math.max(4, Math.min(y, window.innerHeight - rect.height - 4))}px`;
}

function installColumnControls() {
  document.querySelectorAll("thead th[data-col]").forEach(th => {
    th.style.position = "sticky";
    const handle = document.createElement("span");
    handle.className = "columnResizeHandle";
    handle.title = "Drag to resize this column";
    handle.addEventListener("click", ev => ev.stopPropagation());
    handle.addEventListener("pointerdown", ev => {
      ev.preventDefault(); ev.stopPropagation();
      const key = th.dataset.col;
      const startX = ev.clientX;
      const startWidth = th.getBoundingClientRect().width;
      handle.setPointerCapture?.(ev.pointerId);
      const move = moveEvent => {
        const width = Math.max(40, Math.min(1200, Math.round(startWidth + moveEvent.clientX - startX)));
        columnSettings.widths[key] = width;
        document.querySelectorAll(`[data-col="${key}"]`).forEach(el => { el.style.width = `${width}px`; });
      };
      const up = async () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        await saveColumnSettings();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
    th.appendChild(handle);
    th.addEventListener("contextmenu", ev => {
      ev.preventDefault();
      openColumnMenu(ev.clientX, ev.clientY);
    });
  });
  document.addEventListener("click", ev => {
    if (columnMenuEl && !columnMenuEl.contains(ev.target)) closeColumnMenu();
  });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape") closeColumnMenu(); });
  window.addEventListener("blur", closeColumnMenu);
}

installColumnControls();

document.querySelectorAll("thead th[data-sort]").forEach(th => {
  th.addEventListener("click", () => {
    const next = th.dataset.sort;
    if (sortKey === next) sortDirection *= -1;
    else { sortKey = next; sortDirection = 1; }
    render();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || suppressStorageRefresh) return;
  const touchedDayKeys = Object.keys(changes).filter(k => k.startsWith(EVENTS_PREFIX) || k === EVENTS_KEY);
  if (!touchedDayKeys.length) return;
  const isOnlyPendingRowEdit = touchedDayKeys.every(key => pendingLocalEditStorageKeys.has(key));
  touchedDayKeys.forEach(key => pendingLocalEditStorageKeys.delete(key));
  if (isOnlyPendingRowEdit) return;
  loadEventsForCurrentRange().then(() => render()).catch(() => {});
});


window.addEventListener("focus", () => {
  loadEventsForCurrentRange().then(() => render()).catch(error => {
    statusEl.textContent = `Refresh failed: ${error.message}`;
  });
});

loadState().catch(error => {
  statusEl.textContent = `Error: ${error.message}`;
});