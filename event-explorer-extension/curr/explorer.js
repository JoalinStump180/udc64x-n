const EVENTS_KEY = "eventExplorer.events";
const EVENTS_PREFIX = "eventExplorer.events.";
const CONFIG_KEY = "eventExplorer.config";
const FILTERS_KEY = "eventExplorer.filters";

const rowsEl = document.getElementById("eventRows");
const tableWrapEl = document.querySelector(".tableWrap");
const moreFooterEl = document.getElementById("moreFooter");
const moreTextEl = document.getElementById("moreText");
const dispBatchEl = document.getElementById("dispBatch");
const prependIncomingEl = document.getElementById("prependIncoming");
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
const exportImagesBtn = document.getElementById("exportImagesBtn");
const zoomEl = document.getElementById("zoomPreview");

let allEvents = [];
let selectedId = null;
// Multi-selection is UI-only. IDs refer to the underlying event records.
let selectedEventIds = new Set();
let selectionAnchorId = null;
let sortKey = "timestamp";
let sortDirection = -1;
let searchMode = "RAW";

// ---- Search-in fields (left pane, "Search in" tab) --------------------------------------------
// One entry per table column (same keys as COLUMN_DEFS, minus the image column) plus a few extra
// fields that were always searched before. `get` returns what the row shows for that column.
const SEARCH_FIELDS_KEY = "eventExplorer.searchFields.v1";
const SEARCH_FIELDS = [
  { key: "timestamp",      label: "Timestamp (UTC)", group: "col", def: false, get: e => {
      const d = e.timestamp ? new Date(e.timestamp) : null;
      return d && !Number.isNaN(d.getTime()) ? d.toISOString().replace("T", " ").slice(0, 19).replace(/-/g, "") : "";
  } },
  { key: "localTimestamp", label: "LocalTS",         group: "col", def: false, get: e => e.localTimestamp || "n/a" },
  { key: "account",        label: "Account",         group: "col", def: true,  get: e => e.account || "" },
  { key: "source",         label: "Source",          group: "col", def: true,  get: e => e.source || "" },
  { key: "type",           label: "Type",            group: "col", def: true,  get: e => e.type || "" },
  { key: "selector",       label: "Selector",        group: "col", def: true,  get: e => e.selector || "" },
  { key: "tag",            label: "Tag",             group: "col", def: true,  get: e => e.tagName || e.target?.tag || "" },
  { key: "id",             label: "ID",              group: "col", def: true,  get: e => e.idAttribute || e.target?.id || "" },
  { key: "class",          label: "Class",           group: "col", def: true,  get: e => e.className || e.target?.className || "" },
  { key: "depth",          label: "Depth",           group: "col", def: true,  get: e => e.depth == null ? "" : String(e.depth) },
  { key: "groupId",        label: "Group",           group: "col", def: true,  get: e => e.groupId || "" },
  { key: "pageUrl",        label: "URL",             group: "col", def: true,  get: e => e.pageUrl || "" },
  { key: "pageTitle",      label: "Page title",      group: "col", def: true,  get: e => e.pageTitle || "" },
  { key: "text",           label: "Text (as displayed)", group: "col", def: true, get: e => eventDisplayText(e) },
  { key: "x:relSelector",  label: "Relative selector", group: "extra", def: true, get: e => e.relativeSelector || "" },
  { key: "x:rawText",      label: "Raw text (before text template)", group: "extra", def: true, get: e => e.target?.text || "" }
];
let searchFieldState = {};      // key -> boolean; missing key = field default
let activeSearchFieldsCache = null;

function isSearchFieldOn(field) {
  return field.key in searchFieldState ? searchFieldState[field.key] === true : field.def;
}

// ---- Search options, hit tracking and highlighting -------------------------------------------
const SEARCH_OPTIONS_KEY = "eventExplorer.searchOptions.v1";
const DETAILS_PLACEHOLDER = "Select an event row to inspect its full record.";
let searchOptions = { showNonHits: false, imageOnly: false, highlight: true };
let lastHitSet = new WeakSet();                 // events that matched the query in the last getVisibleEvents()
let hlState = { terms: [], keys: new Set() };   // lowercase terms + searched field keys of the last search
let lastDetails = null;                         // { event, mode } currently shown in the details pane
const rowEvents = new WeakMap();                // <tr> -> event
const SEARCH_COLUMN_KEYS = ["timestamp", "localTimestamp", "account", "source", "type", "selector", "tag", "id", "class", "depth", "groupId"];

function eventHasImage(event) {
  return eventImageAssets(event).some(asset => asset && asset.status !== "failed");
}

function hitRanges(text, terms) {
  const lower = text.toLowerCase();
  if (lower.length !== text.length) return [];   // rare Unicode case-mapping; skip highlighting, matching is unaffected
  const ranges = [];
  for (const term of terms) {
    if (!term) continue;
    let at = lower.indexOf(term);
    while (at !== -1) {
      ranges.push([at, at + term.length]);
      at = lower.indexOf(term, at + term.length);
    }
  }
  if (!ranges.length) return ranges;
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [ranges[0].slice()];
  for (const [start, end] of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    if (start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function highlightNodes(text, ranges) {
  const nodes = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    if (start > pos) nodes.push(document.createTextNode(text.slice(pos, start)));
    const mark = document.createElement("mark");
    mark.className = "hit";
    mark.textContent = text.slice(start, end);
    nodes.push(mark);
    pos = end;
  }
  if (pos < text.length) nodes.push(document.createTextNode(text.slice(pos)));
  return nodes;
}

// Fill `el` with `text`; matching parts become <mark class="hit"> (only for hit rows, in searched fields).
function fillHighlighted(el, text, key, event) {
  text = String(text ?? "");
  if (!searchOptions.highlight || !hlState.terms.length || !hlState.keys.has(key) || !lastHitSet.has(event)) {
    el.textContent = text;
    return;
  }
  const ranges = hitRanges(text, hlState.terms);
  if (!ranges.length) { el.textContent = text; return; }
  el.replaceChildren(...highlightNodes(text, ranges));
}

function showDetails(event, mode = "fmt") {
  lastDetails = { event, mode };
  const text = mode === "json" ? JSON.stringify(event, null, 2) : formatEventDetails(event);
  if (!searchOptions.highlight || !hlState.terms.length || !lastHitSet.has(event)) {
    detailsEl.textContent = text;
    return;
  }
  // Highlight inside values only, so searching e.g. "text" does not paint the JSON key names.
  const keyPrefix = /^(\s*"(?:[^"\\]|\\.)*":\s)([\s\S]*)$/;
  const fragment = document.createDocumentFragment();
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const m = keyPrefix.exec(line);
    const body = m ? m[2] : line;
    if (m) fragment.append(m[1]);
    const ranges = hitRanges(body, hlState.terms);
    if (ranges.length) fragment.append(...highlightNodes(body, ranges));
    else fragment.append(body);
    if (i < lines.length - 1) fragment.append("\n");
  });
  detailsEl.replaceChildren(fragment);
}

function clearDetails() {
  lastDetails = null;
  detailsEl.textContent = DETAILS_PLACEHOLDER;
}

function activeSearchFields() {
  if (!activeSearchFieldsCache) {
    const on = SEARCH_FIELDS.filter(isSearchFieldOn);
    // Nothing ticked would make every search empty; treat that as "search everything".
    activeSearchFieldsCache = on.length ? on : SEARCH_FIELDS;
  }
  return activeSearchFieldsCache;
}
let activeGoTimeId = null;
// ---- Row model: the table draws only a prefix of viewEvents (see render / renderUpTo) ------------------
const DISP_BATCH_KEY = "eventExplorer.dispBatch.v1";
const DISP_BATCH_DEFAULT = 200;
const LOAD_ALL_CONFIRM_ROWS = 5000;
let dispBatch = DISP_BATCH_DEFAULT;        // DISP_BATCH: rows drawn first and per scroll step; 0 = draw everything
let viewEvents = [];                       // filtered + sorted events: the full model
let viewIndex = new Map();                 // event object -> index in viewEvents
let viewIndexById = new Map();             // String(event.id) -> index in viewEvents
let viewHitIdx = [];                       // ascending indices into viewEvents of hit events (only while a query is active)
let renderedCount = 0;                     // viewEvents[0 .. renderedCount) have rows in the table
let viewSig = "";                          // what the row set depended on at the last full render
let viewSource = { arr: null, len: -1 };   // the loaded events at the last full render
const eventRows = new WeakMap();           // event -> <tr> (only for drawn rows)
const PREPEND_INCOMING_KEY = "eventExplorer.prependIncoming.v1";
let prependIncoming = false;
let incomingOrderCounter = 0;
const incomingPrependOrder = new Map();    // event identity -> arrival sequence; newest first
let loadingMore = false;
let moreObserver = null;
let goTimeRowEl = null;          // the <tr> that currently carries .go-time-target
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
      const autoMatch = selectorSpec.match(/^autotest[12]\s+(.+?)\s+(\d+)$/i);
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
  return activeSearchFields().map(field => String(field.get(event) ?? "").toLowerCase());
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

function searchTermsFor(rawQuery, tokens) {
  return searchMode === "RAW"
    ? [rawQuery.toLowerCase().trim()].filter(Boolean)
    : tokens.map(token => token.toLowerCase()).filter(Boolean);
}

function getVisibleEvents() {
  lastHitSet = new WeakSet();
  hlState = { terms: [], keys: new Set() };
  const rawQuery = searchEl.value;
  const tokens = parseSearchTokens(rawQuery);
  const fromTime = fromEl.value ? parseTimestampInput(fromEl.value) : null;
  const toTime = toEl.value ? parseTimestampInput(toEl.value) : null;
  if ((fromEl.value && fromTime === null) || (toEl.value && toTime === null)) return [];
  if (fromTime !== null && toTime !== null && fromTime > toTime) return [];

  const terms = searchTermsFor(rawQuery, tokens);
  const hits = new WeakSet();
  const result = allEvents.filter(event => {
    if (sourceEl.value && event.source !== sourceEl.value) return false;
    if (fromEl.value || toEl.value) {
      const time = eventTime(event);
      if (time === null) return false;
      if (fromTime !== null && time < fromTime) return false;
      if (toTime !== null && time > toTime) return false;
    }
    if (searchOptions.imageOnly && !eventHasImage(event)) return false;
    const isHit = matchesSearch(event, rawQuery, searchMode, tokens);
    if (isHit) hits.add(event);
    return isHit || searchOptions.showNonHits;   // with the option on, the row set does not depend on the query
  });
  lastHitSet = hits;
  hlState = { terms, keys: new Set(activeSearchFields().map(field => field.key)) };
  return result;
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
  return event?.target?.imageUrl || event?.target?.imageAssets?.find(item => item?.status === "saved")?.originalUrl || "";
}
function eventImageAssets(event) {
  const assets = Array.isArray(event?.target?.imageAssets) ? event.target.imageAssets : [];
  return assets.length ? assets : (eventImageUrl(event) ? [{ originalUrl: eventImageUrl(event), status: "remote" }] : []);
}

const imageBlobCache = new Map();
const imageObjectUrlCache = new Map();
function openExplorerImageDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("EventExplorerImageAssets", 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("images")) request.result.createObjectStore("images", { keyPath: "assetId" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Image database unavailable"));
  });
}
async function getStoredImageBlob(assetId) {
  if (!assetId) return null;
  if (imageBlobCache.has(assetId)) return imageBlobCache.get(assetId);
  const db = await openExplorerImageDb();
  try {
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction("images", "readonly");
      const request = tx.objectStore("images").get(assetId);
      request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error);
    });
    const blob = record?.blob || null;
    if (blob) imageBlobCache.set(assetId, blob);
    return blob;
  } finally { db.close(); }
}
async function getStoredImageObjectUrl(assetId) {
  if (imageObjectUrlCache.has(assetId)) return imageObjectUrlCache.get(assetId);
  const blob = await getStoredImageBlob(assetId);
  if (!blob) return "";
  const objectUrl = URL.createObjectURL(blob);
  imageObjectUrlCache.set(assetId, objectUrl);
  return objectUrl;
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
  const asset = eventImageAssets(event).find(item => item.status === "saved") || eventImageAssets(event)[0];
  const url = asset?.originalUrl || eventImageUrl(event);
  if (!url) return;
  try {
    const blob = asset?.assetId ? await getStoredImageBlob(asset.assetId) : null;
    const finalBlob = blob || await fetchImageBlob(url);
    downloadBlob(finalBlob, imageFilename(event, finalBlob, url));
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
  const assets = eventImageAssets(event);
  if (!assets.length) return td;
  const gallery = document.createElement("div");
  gallery.className = "thumbGallery";
  td.appendChild(gallery);
  for (const asset of assets) {
    if (asset.status === "failed") continue;
    const wrap = document.createElement("div");
    wrap.className = "thumbWrap";
    const img = new Image();
    img.className = "thumb";
    img.loading = "lazy";
    img.alt = "";
    img.title = asset.originalUrl || "Captured image";
    let displayUrl = asset.originalUrl || "";
    const attachImage = async () => {
      if (asset.assetId && asset.status === "saved") {
        try {
          displayUrl = await getStoredImageObjectUrl(asset.assetId);
          if (!displayUrl) img.classList.add("broken");
        } catch (_) { img.classList.add("broken"); }
      }
      if (displayUrl) img.src = displayUrl;
      else img.classList.add("broken");
    };
    img.addEventListener("error", () => img.classList.add("broken"));
    img.addEventListener("mouseenter", mouseEvent => { if (displayUrl) showZoom(displayUrl, mouseEvent); });
    img.addEventListener("mousemove", moveZoom);
    img.addEventListener("mouseleave", hideZoom);
    img.addEventListener("dblclick", mouseEvent => {
      mouseEvent.stopPropagation();
      if (displayUrl.startsWith("blob:")) window.open(displayUrl, "_blank", "noopener");
      else if (displayUrl) window.open(displayUrl, "_blank", "noopener");
    });
    const saveBtn = document.createElement("button");
    saveBtn.type = "button"; saveBtn.className = "imgSave"; saveBtn.textContent = "\u2913"; saveBtn.title = "Save image";
    saveBtn.addEventListener("click", async clickEvent => {
      clickEvent.stopPropagation();
      try {
        const blob = asset.assetId ? await getStoredImageBlob(asset.assetId) : null;
        const finalBlob = blob || (asset.originalUrl ? await fetchImageBlob(asset.originalUrl) : null);
        if (finalBlob) downloadBlob(finalBlob, imageFilename(event, finalBlob, asset.originalUrl));
      } catch (error) { statusEl.textContent = `Image save failed: ${error.message}`; }
    });
    wrap.append(img, saveBtn);
    gallery.appendChild(wrap);
    void attachImage();
  }
  if (!gallery.children.length) td.textContent = "(image capture failed)";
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
  showDetails(event);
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
  fillHighlighted(display, eventDisplayText(event), "text", event);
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
      fillHighlighted(display, eventDisplayText(event), "text", event);
      display.title = display.textContent;
      const date = event.timestamp ? new Date(event.timestamp) : null;
      const validDate = date && !Number.isNaN(date.getTime());
      const utcTime = validDate ? date.toISOString().replace("T", " ").slice(0, 19).replace(/-/g, "") : "";
      const rowValues = [utcTime, event.localTimestamp || "n/a", event.account || "", event.source || "", event.type || "",
        event.selector || "", event.tagName || event.target?.tag || "", event.idAttribute || event.target?.id || "",
        event.className || event.target?.className || "", event.depth == null ? "" : String(event.depth), event.groupId || ""];
      rowValues.forEach((value, index) => {
        if (row.cells[index]) { fillHighlighted(row.cells[index], value, SEARCH_COLUMN_KEYS[index], event); row.cells[index].title = value; }
      });
      const pageUrlCell = row.querySelector('[data-col="pageUrl"]');
      if (pageUrlCell) { fillHighlighted(pageUrlCell, event.pageUrl || "", "pageUrl", event); pageUrlCell.title = event.pageUrl || ""; }
      const pageTitleCell = row.querySelector('[data-col="pageTitle"]');
      if (pageTitleCell) { fillHighlighted(pageTitleCell, event.pageTitle || "", "pageTitle", event); pageTitleCell.title = event.pageTitle || ""; }
      area.value = eventEditText(event);
      editor.hidden = true; display.hidden = false; editBtn.hidden = false;
      if (selectedId === event.id) showDetails(event);
      statusEl.textContent = "Event updated.";
    } catch (error) {
      pendingKeys.forEach(key => pendingLocalEditStorageKeys.delete(key));
      statusEl.textContent = `Save failed: ${error.message}`;
    } finally {
      save.disabled = cancel.disabled = false;
    }
  }));
}

function syncSelectionUI() {
  for (const tr of rowsEl.rows) {
    const key = tr.dataset.selectionKey;
    const isMulti = key != null && selectedEventIds.has(key);
    const isSelected = selectedId != null && tr.dataset.eventId === String(selectedId);
    tr.classList.toggle("multi-selected", isMulti);
    tr.classList.toggle("selected", isSelected);
  }
  updateSelectionControls();
  updateHitStatus();
}

// ---- View model helpers ---------------------------------------------------------------------------
const ROW_COLUMN_KEYS = ["timestamp", "localTimestamp", "account", "source", "type", "selector", "tag", "id", "class", "depth", "groupId", "pageUrl", "pageTitle", "text"];

function lowerBound(sortedNumbers, value) {
  let lo = 0, hi = sortedNumbers.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedNumbers[mid] < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function currentViewSignature() {
  return [searchOptions.showNonHits, searchOptions.imageOnly, sourceEl.value, fromEl.value, toEl.value, sortKey, sortDirection].join("|");
}

function sortValueOf(event) {
  if (sortKey === "selector") return event.selector;
  if (sortKey === "localTimestamp") {
    if (event.localTimestamp) return event.localTimestamp;
    const date = event.timestamp ? new Date(event.timestamp) : null;
    return date && Number.isFinite(date.getTime()) ? formatTimestampInput(date) : "";
  }
  return event[sortKey];
}

function computeView() {
  const visible = getVisibleEvents();
  visible.sort((a, b) => {
    if (prependIncoming) {
      const aOrder = incomingPrependOrder.get(eventSelectionKey(a)) || 0;
      const bOrder = incomingPrependOrder.get(eventSelectionKey(b)) || 0;
      if (aOrder || bOrder) return bOrder - aOrder;
    }
    return String(sortValueOf(a) || "").localeCompare(String(sortValueOf(b) || "")) * sortDirection;
  });
  viewEvents = visible;
  viewIndex = new Map();
  viewIndexById = new Map();
  viewHitIdx = [];
  const termsOn = hlState.terms.length > 0;
  visible.forEach((event, i) => {
    viewIndex.set(event, i);
    if (event.id != null) viewIndexById.set(String(event.id), i);
    if (termsOn && lastHitSet.has(event)) viewHitIdx.push(i);
  });
  viewSig = currentViewSignature();
  viewSource = { arr: allEvents, len: allEvents.length };
}

function buildRow(event) {
  const tr = document.createElement("tr");
  const selectionKey = eventSelectionKey(event);
  const termsOn = hlState.terms.length > 0;
  tr.dataset.eventId = String(event.id ?? "");
  tr.dataset.selectionKey = selectionKey;
  rowEvents.set(tr, event);
  eventRows.set(event, tr);
  if (termsOn) {
    if (lastHitSet.has(event)) tr.dataset.hit = "1";
    else tr.classList.add("nonhit");
  }
  if (event.id === selectedId) tr.classList.add("selected");
  if (selectedEventIds.has(selectionKey)) tr.classList.add("multi-selected");
  if (event.id === activeGoTimeId) {
    tr.classList.add("go-time-target");
    goTimeRowEl = tr;
  }

  const date = event.timestamp ? new Date(event.timestamp) : null;
  const validDate = date && !Number.isNaN(date.getTime());
  // UTC timestamp, independent of the PC's timezone.
  const time = validDate ? date.toISOString().replace("T", " ").slice(0, 19).replace(/-/g, "") : "";
  // Local wall-clock time saved by background.js at capture time (older/imported events may lack it).
  const localts = event.localTimestamp || "n/a";

  const values = [time, localts, event.account || "", event.source || "", event.type || "",
    event.selector || "", event.tagName || event.target?.tag || "", event.idAttribute || event.target?.id || "",
    event.className || event.target?.className || "", event.depth == null ? "" : String(event.depth),
    event.groupId || "", event.pageUrl || "", event.pageTitle || "", eventDisplayText(event)];

  values.forEach((value, i) => {
    const td = document.createElement("td");
    td.dataset.col = ROW_COLUMN_KEYS[i];
    td.title = value;
    if (ROW_COLUMN_KEYS[i] === "text") {          // Text column + row-local editor
      makeRowEditor(event, td, tr);
    } else {
      fillHighlighted(td, value, ROW_COLUMN_KEYS[i], event);
    }
    tr.appendChild(td);
  });

  const imageCell = buildImageCell(event);
  imageCell.dataset.col = "image";
  tr.appendChild(imageCell);

  tr.addEventListener("click", mouseEvent => {
    selectEventFromClick(event, viewEvents, mouseEvent);   // also updates detailsEl
    syncSelectionUI();                                      // restyle rows only; no full render()
  });
  return tr;
}

// Draw rows viewEvents[renderedCount .. target) at the end of the table.
function renderUpTo(target) {
  target = Math.min(viewEvents.length, Math.max(renderedCount, target));
  if (target > renderedCount) {
    const fragment = document.createDocumentFragment();
    for (let i = renderedCount; i < target; i++) fragment.appendChild(buildRow(viewEvents[i]));
    applyColumnSettings(fragment);
    rowsEl.appendChild(fragment);
    renderedCount = target;
  }
  updateFooter();
  updateCountLabel();
  updateHitStatus();
}

// Make sure `event` has a row (drawing more rows if needed) and return it; null if it is not in the view.
function ensureRowDrawn(event) {
  const index = viewIndex.get(event);
  if (index == null) return null;
  if (index >= renderedCount) renderUpTo(index + 1);
  return eventRows.get(event) || null;
}

function batchStep() {
  return dispBatch > 0 ? dispBatch : DISP_BATCH_DEFAULT;
}

function loadNextBatch() {
  if (loadingMore || viewEvents.length <= renderedCount) return;
  renderUpTo(renderedCount + batchStep());
}

function loadAllRows() {
  const remaining = viewEvents.length - renderedCount;
  if (remaining <= 0 || loadingMore) return;
  if (remaining > LOAD_ALL_CONFIRM_ROWS && !window.confirm(`Draw all ${remaining} remaining rows? This may be slow.`)) return;
  loadingMore = true;
  moreTextEl.textContent = "Drawing\u2026";
  setTimeout(() => {
    try { renderUpTo(viewEvents.length); } finally { loadingMore = false; }
  }, 0);
}

function updateFooter() {
  const remaining = viewEvents.length - renderedCount;
  moreFooterEl.hidden = remaining <= 0;
  if (remaining > 0) {
    moreTextEl.textContent = `\u25BC ${remaining} more rows \u00b7 scrolling loads ${batchStep()} more \u00b7`;
  }
  if (moreObserver) {                 // re-arm: a footer that is still in view should keep loading
    moreObserver.unobserve(moreFooterEl);
    if (remaining > 0) moreObserver.observe(moreFooterEl);
  }
}

function undrawnHitCount() {
  return viewHitIdx.length - lowerBound(viewHitIdx, renderedCount);
}

function updateCountLabel() {
  const matching = viewEvents.length;
  const total = allEvents.length;
  let text = renderedCount < matching
    ? `${renderedCount} of ${matching} shown \u00b7 ${total} loaded`
    : `${matching} / ${total} events`;
  if (hlState.terms.length > 0 && searchOptions.showNonHits) {
    const undrawn = undrawnHitCount();
    text = `${viewHitIdx.length} hits${undrawn ? ` (${undrawn} not drawn yet)` : ""} \u00b7 ${text}`;
  }
  countEl.textContent = text;
}

function refreshDetailsHighlight() {
  if (!lastDetails || selectedId == null) return;
  const index = viewIndexById.get(String(selectedId));
  if (index != null) showDetails(viewEvents[index], lastDetails.mode);   // re-apply highlight for the current query
}

// ---- Keyword change without rebuilding the table ("Also show non-hit items" on) -----------------
function canApplyHitsOnly() {
  return searchOptions.showNonHits && viewSource.arr === allEvents && viewSource.len === allEvents.length &&
    viewSig === currentViewSignature();
}

function recomputeHits() {
  const rawQuery = searchEl.value;
  const tokens = parseSearchTokens(rawQuery);
  const terms = searchTermsFor(rawQuery, tokens);
  const hits = new WeakSet();
  viewHitIdx = [];
  viewEvents.forEach((event, i) => {
    if (!matchesSearch(event, rawQuery, searchMode, tokens)) return;
    hits.add(event);
    if (terms.length) viewHitIdx.push(i);
  });
  lastHitSet = hits;
  hlState = { terms, keys: new Set(activeSearchFields().map(field => field.key)) };
}

function refreshRowMarks(tr, event) {
  for (const field of SEARCH_FIELDS) {
    if (field.group !== "col") continue;
    const td = tr.querySelector(`[data-col="${field.key}"]`);
    if (!td) continue;
    const target = field.key === "text" ? (td.querySelector(".cellClamp") || td) : td;
    fillHighlighted(target, field.get(event), field.key, event);
  }
}

function applyHitsOnly() {
  const previousHits = lastHitSet;
  const wasOn = hlState.terms.length > 0;
  recomputeHits();
  const termsOn = hlState.terms.length > 0;
  for (const tr of rowsEl.rows) {
    const event = rowEvents.get(tr);
    if (!event) continue;
    const wasHit = wasOn && previousHits.has(event);
    const isHit = termsOn && lastHitSet.has(event);
    if (isHit) tr.dataset.hit = "1"; else delete tr.dataset.hit;
    tr.classList.toggle("nonhit", termsOn && !isHit);
    if (wasHit || isHit) refreshRowMarks(tr, event);       // only rows whose marks can change
  }
  updateCountLabel();
  refreshDetailsHighlight();
  updateHitStatus();
}

function onQueryChanged() {
  clearTimeout(searchTimer);
  if (canApplyHitsOnly()) { applyHitsOnly(); return; }
  clearEventSelection();
  activeGoTimeId = null;
  goTimeMatches = [];
  goTimeIndex = -1;
  goTimeStatusEl.textContent = "";
  render();
}

function render() {
  hideZoom();
  updateSearchModeControls();
  computeView();

  rowsEl.replaceChildren();
  goTimeRowEl = null;
  renderedCount = 0;
  renderUpTo(dispBatch > 0 ? dispBatch : viewEvents.length);

  // The GoTime target must be drawn (and scrolled to) even when it lies beyond the first batch.
  let activeRow = null;
  if (activeGoTimeId != null) {
    const activeIndex = viewIndexById.get(String(activeGoTimeId));
    if (activeIndex != null) activeRow = ensureRowDrawn(viewEvents[activeIndex]);
  }

  // New row cells must inherit the persisted visibility and widths after every render.
  applyColumnSettings();
  emptyEl.hidden = viewEvents.length > 0;
  updateCountLabel();
  if (selectedId && !viewIndexById.has(String(selectedId))) {
    selectedId = null;
    clearDetails();
  }
  if (activeGoTimeId && !viewIndexById.has(String(activeGoTimeId))) {
    activeGoTimeId = null;
    goTimeMatches = [];
    goTimeIndex = -1;
  }
  // A selection must never silently retain IDs that are no longer in the
  // currently loaded/visible result set (for example after changing date range).
  const visibleIds = new Set(viewEvents.map(eventSelectionKey));
  for (const id of selectedEventIds) {
    if (!visibleIds.has(id)) selectedEventIds.delete(id);
  }
  if (selectionAnchorId != null && !visibleIds.has(selectionAnchorId)) selectionAnchorId = null;
  updateSelectionControls();
  refreshDetailsHighlight();
  updateHitStatus();
  if (activeRow && activeGoTimeId) {
    requestAnimationFrame(() => activeRow.scrollIntoView({ block: "center", behavior: "smooth" }));
  }
}

// Move the GoTime marker (and selection styling) to `event` without rebuilding the table.
// Returns false when the event has no row in the current table, so the caller can fall back to render().
function markGoTimeRow(event) {
  const tr = event ? ensureRowDrawn(event) : null;
  if (goTimeRowEl && goTimeRowEl !== tr) goTimeRowEl.classList.remove("go-time-target");
  if (!tr) { goTimeRowEl = null; return false; }
  tr.classList.add("go-time-target");
  goTimeRowEl = tr;
  syncSelectionUI();                                   // selected / multi-selected classes + controls
  tr.scrollIntoView({ block: "center", behavior: "smooth" });
  return true;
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
  showDetails(event, "json");
  goTimeStatusEl.textContent = `Event ${goTimeIndex + 1} of ${goTimeMatches.length}`;
  if (!markGoTimeRow(event)) render();   // normally only two rows change; full render is the fallback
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
    markGoTimeRow(null);        // just clears the old marker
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
  showDetails(event, "json");
  goTimeStatusEl.textContent = `Nearest: ${formatTimestampInput(new Date(candidates[bestIndex].time))} (difference ${Math.round(bestDistance / 1000)}s)`;
  if (!markGoTimeRow(event)) render();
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

function parseDispBatch(raw) {
  const text = String(raw ?? "").trim();
  if (text === "") return 0;
  const n = Math.floor(Number(text));
  return Number.isFinite(n) && n >= 0 ? n : DISP_BATCH_DEFAULT;
}

async function loadDispBatch() {
  try {
    const saved = (await chrome.storage.local.get(DISP_BATCH_KEY))[DISP_BATCH_KEY];
    if (saved !== undefined) dispBatch = parseDispBatch(saved);
  } catch (_) {}
  dispBatchEl.value = String(dispBatch);
}

dispBatchEl.addEventListener("change", () => {
  dispBatch = parseDispBatch(dispBatchEl.value);
  dispBatchEl.value = String(dispBatch);
  try { chrome.storage.local.set({ [DISP_BATCH_KEY]: dispBatch }); } catch (_) {}
  render();
});
// Also store the value while typing (without redrawing), so closing the panel right after typing keeps it.
let dispBatchSaveTimer = null;
dispBatchEl.addEventListener("input", () => {
  clearTimeout(dispBatchSaveTimer);
  dispBatchSaveTimer = setTimeout(() => {
    const text = dispBatchEl.value.trim();
    if (text === "") return;                       // transient empty box while typing: do not store "draw everything"
    try { chrome.storage.local.set({ [DISP_BATCH_KEY]: parseDispBatch(text) }); } catch (_) {}
  }, 300);
});
document.getElementById("loadNextBtn").addEventListener("click", loadNextBatch);
document.getElementById("loadAllBtn").addEventListener("click", loadAllRows);
if (typeof IntersectionObserver === "function") {
  moreObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) loadNextBatch();
  }, { root: tableWrapEl, rootMargin: "400px" });
}

async function loadState() {
  await loadColumnSettings();
  await loadDispBatch();
  await loadIncomingDisplayPreference();
  await loadLeftPaneSettings();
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
  clearDetails();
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
    if (selectedEvent) showDetails(selectedEvent, "json");
    else clearDetails();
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

// Minimal ZIP writer using the ZIP "store" method (no compression). It avoids
// a third-party dependency and keeps original image bytes unchanged.
const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); table[n] = c >>> 0; }
  return table;
})();
function zipCrc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) crc = ZIP_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function zipDosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return { time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2), date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate() };
}
function makeZipBlob(entries) {
  const encoder = new TextEncoder();
  const chunks = []; const central = []; let offset = 0;
  const stamp = zipDosDateTime(new Date());
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
    const crc = zipCrc32(data);
    const local = new Uint8Array(30 + name.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, stamp.time, true); lv.setUint16(12, stamp.date, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    chunks.push(local, data);
    const cd = new Uint8Array(46 + name.length); const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, stamp.time, true); cv.setUint16(14, stamp.date, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); cd.set(name, 46);
    central.push(cd); offset += local.length + data.length;
  }
  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
  return new Blob([...chunks, ...central, end], { type: "application/zip" });
}
function urlFolderName(url) {
  let host = "unknown"; let path = "image";
  try { const parsed = new URL(url); host = parsed.hostname.replace(/[^a-z0-9.-]/gi, "_").replace(/\./g, "_"); path = (parsed.pathname.split("/").filter(Boolean).pop() || "image").replace(/[^a-z0-9._-]/gi, "_").slice(0, 36); } catch (_) {}
  let hash = 2166136261; for (let i = 0; i < url.length; i++) { hash ^= url.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return `${host}_${path}_${(hash >>> 0).toString(16).padStart(8, "0")}`.slice(0, 100);
}
function imageFileName(url, mimeType) {
  let name = "image";
  try { name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "image"); } catch (_) {}
  name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 100) || "image";
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
    const ext = ({"image/jpeg":"jpg", "image/png":"png", "image/gif":"gif", "image/webp":"webp", "image/avif":"avif", "image/svg+xml":"svg", "image/bmp":"bmp"})[mimeType] || "img";
    name += `.${ext}`;
  }
  return name;
}
async function exportImagesZip() {
  const events = getVisibleEvents();
  const byUrl = new Map();
  for (const event of events) for (const asset of eventImageAssets(event)) {
    if (asset?.originalUrl && asset.assetId && asset.status === "saved" && !byUrl.has(asset.originalUrl)) {
      byUrl.set(asset.originalUrl, { ...asset, eventIds: [] });
    }
    if (asset?.originalUrl && byUrl.has(asset.originalUrl)) byUrl.get(asset.originalUrl).eventIds.push(event.id ?? null);
  }
  if (!byUrl.size) { statusEl.textContent = "No successfully captured offline images in the current filtered events."; return; }
  exportImagesBtn.disabled = true;
  const entries = []; const manifest = { format: "event-explorer-images", version: 1, exportedAt: new Date().toISOString(), images: [] };
  let added = 0, failed = 0;
  try {
    for (const [url, asset] of byUrl) {
      try {
        const blob = await getStoredImageBlob(asset.assetId);
        if (!blob) throw new Error("Stored image blob not found");
        const folder = urlFolderName(url); const filename = imageFileName(url, asset.mimeType || blob.type);
        entries.push({ name: `${folder}/${filename}`, data: new Uint8Array(await blob.arrayBuffer()) });
        manifest.images.push({ folder, filename, originalUrl: url, mimeType: asset.mimeType || blob.type, size: blob.size, eventIds: [...new Set(asset.eventIds)] });
        added++;
      } catch (error) { failed++; manifest.images.push({ originalUrl: url, status: "failed", error: String(error.message || error) }); }
      statusEl.textContent = `Preparing image ZIP... ${added + failed} / ${byUrl.size}`;
    }
    entries.push({ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
    const zip = makeZipBlob(entries);
    const now = new Date(); const pad = n => String(n).padStart(2, "0");
    const filename = `EE_Images_${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.zip`;
    downloadBlob(zip, filename);
    statusEl.textContent = `Exported ${added} image(s)${failed ? `; ${failed} failed` : ""} to ${filename}.`;
  } catch (error) { statusEl.textContent = `Image ZIP export failed: ${error.message}`; }
  finally { exportImagesBtn.disabled = false; }
}
exportImagesBtn.addEventListener("click", exportImagesZip);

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
  searchTimer = setTimeout(onQueryChanged, 500);
});
searchModeEl.addEventListener("change", () => { searchMode = searchModeEl.value; onQueryChanged(); });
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
  ["pageUrl", "URL"], ["pageTitle", "Page title"], ["text", "Text"], ["image", "Image"]
];
let columnSettings = { visible: {}, widths: {} };
let columnMenuEl = null;

function applyColumnSettings(root = document) {
  for (const [key] of COLUMN_DEFS) {
    const visible = columnSettings.visible[key] !== false;
    root.querySelectorAll(`[data-col="${key}"]`).forEach(el => {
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

// ---- Left pane: tabs, "Search in" checkboxes and the draggable splitter -------------------------
const LEFT_PANE_KEY = "eventExplorer.leftPane.v1";
const LEFT_PANE_DEFAULT_WIDTH = 300;
const LEFT_PANE_MIN_WIDTH = 180;
const leftPaneEl = document.getElementById("leftPane");
const splitterEl = document.getElementById("paneSplitter");
const mainEl = document.querySelector(".main");
const searchInTabLabelEl = document.getElementById("searchInTabLabel");
const searchInHintEl = document.getElementById("searchInHint");
const leftTabInputs = [document.getElementById("leftTab1"), document.getElementById("leftTab2")];
const searchFieldBoxes = new Map();   // key -> checkbox
let leftPaneWidth = LEFT_PANE_DEFAULT_WIDTH;

function clampLeftPaneWidth(width) {
  const max = Math.max(LEFT_PANE_MIN_WIDTH, Math.floor(mainEl.clientWidth * 0.7));
  return Math.max(LEFT_PANE_MIN_WIDTH, Math.min(max, Math.round(width)));
}

function setLeftPaneWidth(width) {
  leftPaneWidth = clampLeftPaneWidth(width);
  leftPaneEl.style.setProperty("--pane-width", `${leftPaneWidth}px`);
}

async function saveLeftPaneSettings() {
  try {
    await chrome.storage.local.set({ [LEFT_PANE_KEY]: {
      width: leftPaneWidth,
      tab: leftTabInputs[1].checked ? 2 : 1
    } });
  } catch (_) {}
}

async function loadLeftPaneSettings() {
  try {
    const saved = (await chrome.storage.local.get(LEFT_PANE_KEY))[LEFT_PANE_KEY];
    if (saved && typeof saved === "object") {
      if (Number.isFinite(Number(saved.width))) setLeftPaneWidth(Number(saved.width));
      if (saved.tab === 2) leftTabInputs[1].checked = true;
    }
  } catch (_) {}
  try {
    const saved = (await chrome.storage.local.get(SEARCH_FIELDS_KEY))[SEARCH_FIELDS_KEY];
    if (saved && typeof saved === "object") {
      searchFieldState = {};
      for (const field of SEARCH_FIELDS) {
        if (typeof saved[field.key] === "boolean") searchFieldState[field.key] = saved[field.key];
      }
      if (typeof saved["x:pageTitle"] === "boolean" && typeof saved.pageTitle !== "boolean") searchFieldState.pageTitle = saved["x:pageTitle"];
      activeSearchFieldsCache = null;
    }
  } catch (_) {}
  try {
    const saved = (await chrome.storage.local.get(SEARCH_OPTIONS_KEY))[SEARCH_OPTIONS_KEY];
    if (saved && typeof saved === "object") {
      for (const name of Object.keys(searchOptions)) {
        if (typeof saved[name] === "boolean") searchOptions[name] = saved[name];
      }
    }
  } catch (_) {}
  syncSearchFieldBoxes();
}

function syncSearchFieldBoxes() {
  let on = 0;
  for (const field of SEARCH_FIELDS) {
    const isOn = isSearchFieldOn(field);
    searchFieldBoxes.get(field.key).checked = isOn;
    if (isOn) on++;
  }
  const total = SEARCH_FIELDS.length;
  const differsFromDefault = SEARCH_FIELDS.some(field => isSearchFieldOn(field) !== field.def);
  for (const [name, box] of Object.entries(optionBoxes)) box.checked = searchOptions[name];
  const optionsDiffer = searchOptions.showNonHits || searchOptions.imageOnly || !searchOptions.highlight;
  searchInTabLabelEl.textContent = (differsFromDefault ? `Search (${on}/${total})` : "Search") + (optionsDiffer ? " \u2022" : "");
  searchInHintEl.textContent = on === 0
    ? "Nothing ticked: searching all fields."
    : differsFromDefault ? `Searching ${on} of ${total} fields.` : "Default selection.";
}

async function onSearchFieldsChanged() {
  activeSearchFieldsCache = null;
  syncSearchFieldBoxes();
  try { await chrome.storage.local.set({ [SEARCH_FIELDS_KEY]: searchFieldState }); } catch (_) {}
  if (!searchEl.value) return;       // nothing to re-run
  rerunSearch();
}

function rerunSearch() {
  onQueryChanged();
}

function buildSearchInPanel() {
  for (const field of SEARCH_FIELDS) {
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = field.def;
    cb.addEventListener("change", () => {
      searchFieldState[field.key] = cb.checked;
      onSearchFieldsChanged();
    });
    const span = document.createElement("span");
    span.textContent = field.label;
    label.append(cb, span);
    document.getElementById(field.group === "col" ? "searchInColumns" : "searchInExtras").appendChild(label);
    searchFieldBoxes.set(field.key, cb);
  }
  const setAll = value => {
    searchFieldState = {};
    for (const field of SEARCH_FIELDS) searchFieldState[field.key] = value;
    onSearchFieldsChanged();
  };
  document.getElementById("searchInAllBtn").addEventListener("click", () => setAll(true));
  document.getElementById("searchInNoneBtn").addEventListener("click", () => setAll(false));
  document.getElementById("searchInResetBtn").addEventListener("click", () => {
    searchFieldState = {};
    onSearchFieldsChanged();
  });
  syncSearchFieldBoxes();
}

function installLeftPane() {
  buildSearchInPanel();
  leftTabInputs.forEach(input => input.addEventListener("change", saveLeftPaneSettings));

  splitterEl.addEventListener("pointerdown", ev => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startWidth = leftPaneEl.getBoundingClientRect().width;
    splitterEl.setPointerCapture?.(ev.pointerId);
    document.body.classList.add("resizingPane");
    const move = moveEvent => setLeftPaneWidth(startWidth + moveEvent.clientX - startX);
    const up = () => {
      splitterEl.removeEventListener("pointermove", move);
      splitterEl.removeEventListener("pointerup", up);
      splitterEl.removeEventListener("pointercancel", up);
      document.body.classList.remove("resizingPane");
      saveLeftPaneSettings();
    };
    splitterEl.addEventListener("pointermove", move);
    splitterEl.addEventListener("pointerup", up);
    splitterEl.addEventListener("pointercancel", up);
  });
  splitterEl.addEventListener("dblclick", () => { setLeftPaneWidth(LEFT_PANE_DEFAULT_WIDTH); saveLeftPaneSettings(); });
  splitterEl.addEventListener("keydown", ev => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    ev.preventDefault();
    setLeftPaneWidth(leftPaneWidth + (ev.key === "ArrowRight" ? 16 : -16));
    saveLeftPaneSettings();
  });
  window.addEventListener("resize", () => setLeftPaneWidth(leftPaneWidth));
}

// ---- Options (left pane) and hit navigation ----------------------------------------------------
const prevHitBtn = document.getElementById("prevHitBtn");
const nextHitBtn = document.getElementById("nextHitBtn");
const hitStatusEl = document.getElementById("hitStatus");
const optionBoxes = {
  showNonHits: document.getElementById("optShowNonHits"),
  imageOnly: document.getElementById("optImageOnly"),
  highlight: document.getElementById("optHighlight")
};

function updateHitStatus() {
  const total = hlState.terms.length ? viewHitIdx.length : 0;
  prevHitBtn.disabled = nextHitBtn.disabled = total === 0;
  let position = "\u2013";
  if (total && selectedId != null) {
    const selectedIndex = viewIndexById.get(String(selectedId));
    if (selectedIndex != null) {
      const k = lowerBound(viewHitIdx, selectedIndex);
      if (viewHitIdx[k] === selectedIndex) position = String(k + 1);
    }
  }
  hitStatusEl.textContent = total ? `${position}/${total}` : (hlState.terms.length ? "0 hits" : "");
  const undrawn = total ? undrawnHitCount() : 0;
  hitStatusEl.title = undrawn ? `${undrawn} hit(s) not drawn yet; the arrows draw rows on demand` : "";
}

// Walks the hits array (not the DOM); rows that are not drawn yet are drawn on demand.
function navigateHit(direction) {
  const total = viewHitIdx.length;
  if (!hlState.terms.length || !total) return;
  let k;
  const selectedIndex = selectedId != null ? viewIndexById.get(String(selectedId)) : undefined;
  if (selectedIndex == null) {
    k = direction > 0 ? 0 : total - 1;
  } else {
    const at = lowerBound(viewHitIdx, selectedIndex);
    const onHit = viewHitIdx[at] === selectedIndex;
    k = direction > 0 ? (onHit ? at + 1 : at) : at - 1;
  }
  for (let tries = 0; tries < total; tries++) {
    k = ((k % total) + total) % total;
    const event = viewEvents[viewHitIdx[k]];
    const tr = event ? ensureRowDrawn(event) : null;
    if (tr) {
      selectEventFromClick(event, [], {});     // plain single selection, updates the details pane
      syncSelectionUI();
      tr.scrollIntoView({ block: "center" });
      return;
    }
    k += direction > 0 ? 1 : -1;               // no row for this hit (it vanished): skip silently
  }
}

prevHitBtn.addEventListener("click", () => navigateHit(-1));
nextHitBtn.addEventListener("click", () => navigateHit(1));
document.addEventListener("keydown", ev => {
  if (ev.key !== "F3") return;
  ev.preventDefault();
  navigateHit(ev.shiftKey ? -1 : 1);
});

function onSearchOptionsChanged(changed) {
  syncSearchFieldBoxes();
  try { chrome.storage.local.set({ [SEARCH_OPTIONS_KEY]: searchOptions }); } catch (_) {}
  clearTimeout(searchTimer);
  if (changed === "highlight" && canApplyHitsOnly()) { applyHitsOnly(); return; }
  render();      // selection and GoTime marker are kept; render() drops them only if their rows vanish
}

for (const [name, box] of Object.entries(optionBoxes)) {
  box.addEventListener("change", () => {
    searchOptions[name] = box.checked;
    onSearchOptionsChanged(name);
  });
}

installLeftPane();

document.querySelectorAll("thead th[data-sort]").forEach(th => {
  th.addEventListener("click", () => {
    const next = th.dataset.sort;
    if (sortKey === next) sortDirection *= -1;
    else { sortKey = next; sortDirection = 1; }
    render();
  });
});

function eventIdentityForStorage(event) {
  return event?.id != null
    ? JSON.stringify([String(event.account || ""), String(event.id), String(event.timestamp || "")])
    : null;
}

function eventIsInCurrentRange(event) {
  const { fromMs, toMs } = currentRangeMs();
  if (!Number.isFinite(fromMs) && fromMs !== null) return false;
  if (!Number.isFinite(toMs) && toMs !== null) return false;
  if (fromMs === null && toMs === null) return true;
  const time = eventTime(event);
  if (time === null) return false;
  return (fromMs === null || time >= fromMs) && (toMs === null || time <= toMs);
}

// Fast path for append-only storage changes. Existing row elements are reused;
// only newly visible rows are created and inserted into their correct position.
function applyIncomingEventsIncrementally(incomingEvents) {
  const additions = incomingEvents.filter(event => event && typeof event === "object" && eventIsInCurrentRange(event));
  if (!additions.length) {
    // The storage changed, but none of the new events belongs to the active date range.
    return true;
  }

  const known = new Set(allEvents.map(eventIdentityForStorage).filter(Boolean));
  const genuinelyNew = additions.filter(event => {
    const identity = eventIdentityForStorage(event);
    return identity && !known.has(identity);
  });
  if (!genuinelyNew.length) return true;

  const previousRenderedCount = renderedCount;
  for (const event of genuinelyNew) {
    allEvents.push(event);
    if (prependIncoming) incomingPrependOrder.set(eventSelectionKey(event), ++incomingOrderCounter);
  }

  computeView();
  const targetCount = Math.min(previousRenderedCount, viewEvents.length);
  const wantedRows = new Set();
  for (let i = 0; i < targetCount; i++) {
    const event = viewEvents[i];
    let row = eventRows.get(event);
    if (!row) {
      row = buildRow(event);
      applyColumnSettings(row);
    }
    wantedRows.add(row);
    const current = rowsEl.rows[i] || null;
    if (current !== row) rowsEl.insertBefore(row, current);
  }
  for (const row of Array.from(rowsEl.rows)) {
    if (!wantedRows.has(row)) row.remove();
  }
  renderedCount = targetCount;
  emptyEl.hidden = viewEvents.length > 0;
  updateFooter();
  updateCountLabel();
  updateHitStatus();
  updateSelectionControls();
  refreshDetailsHighlight();
  return true;
}

function findAppendOnlyEvents(changes, dayKeys) {
  const additions = [];
  for (const key of dayKeys) {
    const change = changes[key];
    const oldEvents = Array.isArray(change?.oldValue) ? change.oldValue : [];
    const newEvents = Array.isArray(change?.newValue) ? change.newValue : [];
    const oldByIdentity = new Map();
    for (const event of oldEvents) {
      const identity = eventIdentityForStorage(event);
      if (!identity) return null;
      oldByIdentity.set(identity, event);
    }
    const newByIdentity = new Map();
    for (const event of newEvents) {
      const identity = eventIdentityForStorage(event);
      if (!identity || newByIdentity.has(identity)) return null;
      newByIdentity.set(identity, event);
    }
    // Any removal or in-place edit needs the full reconciliation path.
    for (const [identity, oldEvent] of oldByIdentity) {
      const next = newByIdentity.get(identity);
      if (!next || JSON.stringify(oldEvent) !== JSON.stringify(next)) return null;
    }
    for (const [identity, event] of newByIdentity) {
      if (!oldByIdentity.has(identity)) additions.push(event);
    }
  }
  return additions;
}

async function loadIncomingDisplayPreference() {
  try {
    const saved = await chrome.storage.local.get(PREPEND_INCOMING_KEY);
    prependIncoming = saved[PREPEND_INCOMING_KEY] === true;
  } catch (_) {}
  prependIncomingEl.checked = prependIncoming;
}

prependIncomingEl.addEventListener("change", () => {
  prependIncoming = prependIncomingEl.checked;
  if (!prependIncoming) incomingPrependOrder.clear();
  try { chrome.storage.local.set({ [PREPEND_INCOMING_KEY]: prependIncoming }); } catch (_) {}
  render();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || suppressStorageRefresh) return;
  const touchedDayKeys = Object.keys(changes).filter(k => k.startsWith(EVENTS_PREFIX) || k === EVENTS_KEY);
  if (!touchedDayKeys.length) return;
  const isOnlyPendingRowEdit = touchedDayKeys.every(key => pendingLocalEditStorageKeys.has(key));
  touchedDayKeys.forEach(key => pendingLocalEditStorageKeys.delete(key));
  if (isOnlyPendingRowEdit) return;

  // Legacy single-key writes, deletions, edits, and mixed changes use the safe full refresh.
  if (touchedDayKeys.every(key => key.startsWith(EVENTS_PREFIX))) {
    const additions = findAppendOnlyEvents(changes, touchedDayKeys);
    if (additions && additions.length) {
      applyIncomingEventsIncrementally(additions);
      return;
    }
    if (additions && additions.length === 0) return;
  }
  loadEventsForCurrentRange().then(() => render()).catch(() => {});
});


if (0) window.addEventListener("focus", () => {
  loadEventsForCurrentRange().then(() => render()).catch(error => {
    statusEl.textContent = `Refresh failed: ${error.message}`;
  });
});

loadState().catch(error => {
  statusEl.textContent = `Error: ${error.message}`;
});