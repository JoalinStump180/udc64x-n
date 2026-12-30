// ==UserScript==
// @name         Event Explorer (per-site)
// @namespace    ee-userscript
// @version      0.3.5.1
// @description  Event Explorer side panel, stored in this site's localStorage
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==
(function () {
'use strict';
if (window.__eeUserscript) { window.__eeUserscript.toggle(); return; }

const PREFIX = 'EE:';
const DEFAULT_CONFIG = 'thisaccount: msedge\nlogdiv: autotest2 * 70 attr:log_image\n';

const frame = document.createElement('iframe');
frame.style.cssText = 'position:fixed;top:0;right:0;width:55vw;height:100vh;border:0;border-left:2px solid #888;background:#fff;z-index:2147483646;color-scheme:light';
document.documentElement.appendChild(frame);
const win = frame.contentWindow, doc = frame.contentDocument;
const store = win.localStorage;               // same origin as the page
const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
const changeListeners = [];
const read = k => { const s = store.getItem(PREFIX + k); return s === null ? undefined : JSON.parse(s); };
const allKeys = () => Object.keys(store).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length));
const emit = changes => setTimeout(() => changeListeners.forEach(f => { try { f(changes, 'local'); } catch (e) { console.error(e); } }));
const done = (value, cb) => { if (cb) cb(value); return Promise.resolve(value); };

const local = {
  get(q, cb) {
    const out = {};
    const defaults = q && typeof q === 'object' && !Array.isArray(q) ? q : null;
    const keys = q == null ? allKeys() : typeof q === 'string' ? [q] : Array.isArray(q) ? q : Object.keys(q);
    for (const k of keys) {
      const v = read(k);
      if (v !== undefined) out[k] = v; else if (defaults) out[k] = defaults[k];
    }
    return done(out, cb);
  },
  async set(obj, cb) {
    const changes = {};
    for (const [k, v] of Object.entries(obj)) {
      const oldValue = read(k);
      try { store.setItem(PREFIX + k, JSON.stringify(v)); }
      catch (e) {
        const msg = 'Event Explorer: localStorage is full for this site. Export JSON, then delete some events.';
        toast(msg); throw new Error(msg);
      }
      changes[k] = { oldValue, newValue: clone(v) };
    }
    emit(changes); if (cb) cb();
  },
  async remove(q, cb) {
    const changes = {};
    for (const k of [].concat(q)) { changes[k] = { oldValue: read(k) }; store.removeItem(PREFIX + k); }
    emit(changes); if (cb) cb();
  }
};
window.addEventListener('storage', e => {     // changes made by other tabs of this site
  if (!e.key || !e.key.startsWith(PREFIX)) return;
  const p = s => s === null ? undefined : JSON.parse(s);
  emit({ [e.key.slice(PREFIX.length)]: { oldValue: p(e.oldValue), newValue: p(e.newValue) } });
});

const backgroundListeners = [], pageListeners = [];
const me = () => ({ id: 0, url: location.href, title: document.title });
function deliver(listeners, message) {
  return new Promise(resolve => {
    let async = false;
    const reply = v => resolve(clone(v));
    for (const f of listeners) if (f(clone(message), { id: 'ee', tab: me(), url: location.href, frameId: 0 }, reply) === true) async = true;
    if (!async) resolve(undefined);
  });
}
// Anything a userscript cannot do (omnibox, navigation blocking, popup windows) becomes a no-op.
const noop = () => new Proxy(function () {}, {
  get: (t, p) => p === 'then' ? undefined : noop(),
  apply: () => Promise.resolve([])
});
function makeChrome(mine, theirs) {
  const base = {
    storage: { local, onChanged: { addListener: f => changeListeners.push(f) } },
    runtime: new Proxy({
      id: 'ee',
      onMessage: { addListener: f => mine.push(f) },
      sendMessage: (m, cb) => deliver(theirs, m).then(v => { if (typeof cb === 'function') cb(v); return v; })
    }, { get: (t, p) => p in t ? t[p] : noop() }),
    tabs: new Proxy({
      query: async () => [me()],
      sendMessage: (id, m) => deliver(pageListeners, m)
    }, { get: (t, p) => p in t ? t[p] : noop() }),
    scripting: { executeScript: async ({ func, args = [] }) => [{ result: func(...args) }] }
  };
  return new Proxy(base, { get: (t, p) => p in t ? t[p] : noop() });
}

function toast(text) {
  const n = document.createElement('div');
  n.textContent = text;
  n.style.cssText = 'position:fixed;left:12px;bottom:12px;padding:8px 12px;background:#222;color:#fff;font:13px sans-serif;z-index:2147483647';
  document.documentElement.appendChild(n);
  setTimeout(() => n.remove(), 5000);
}

// ---- msgpatterns.js ----
// Shared string-pattern matcher for the `msg:` config directive.
// Loaded by content.js (page postMessage events, via the manifest) and by background.js
// (messages from other extensions, via importScripts).
//
//   msg: vul:visit "two words" /regex-\d+/i +required !excluded
//
//   plain        case-insensitive substring; the message is accepted if ANY plain pattern matches
//   "a b"        quotes keep spaces inside one pattern
//   /re/flags    regular expression (flags i m s u)
//   +pattern     must ALSO match (every +pattern is required)
//   !pattern     must NOT match (rejects the message)
//   * or message accept everything (the old `msg: message` meaning); combine with ! to exclude
//
// Several msg: lines are OR-ed: a message is accepted if any line accepts it.
(function (root) {
  "use strict";

  const TOKEN_RE = /([!+]?)(?:"([^"]*)"|(\S+))/g;

  function compileToken(body) {
    const slash = /^\/(.+)\/([a-z]*)$/i.exec(body);
    if (slash) return { regex: new RegExp(slash[1], slash[2].replace(/[^imsu]/gi, "")) };
    return { text: body.toLowerCase() };
  }

  function parseValue(value) {
    const filter = { all: false, any: [], must: [], not: [] };
    const errors = [];
    const re = new RegExp(TOKEN_RE.source, "g");
    let match;
    while ((match = re.exec(String(value || "")))) {
      const prefix = match[1];
      const body = match[2] !== undefined ? match[2] : match[3];
      if (!body) continue;
      if (!prefix && (body === "*" || body.toLowerCase() === "message")) { filter.all = true; continue; }
      try {
        const matcher = compileToken(body);
        (prefix === "!" ? filter.not : prefix === "+" ? filter.must : filter.any).push(matcher);
      } catch (error) {
        errors.push(`Invalid pattern "${body}": ${error.message}`);
      }
    }
    return { filter, errors };
  }

  function parseConfig(source) {
    const filters = [];
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) return;
      const match = line.match(/^msg\s*:\s*(.+)$/i);
      if (!match) return;
      const { filter, errors: lineErrors } = parseValue(match[1]);
      lineErrors.forEach(message => errors.push({ line: index + 1, message }));
      if (filter.all || filter.any.length || filter.must.length) filters.push(filter);
    });
    return { filters, errors };
  }

  function test(matcher, text, lower) {
    return matcher.regex ? matcher.regex.test(text) : lower.includes(matcher.text);
  }

  function acceptsOne(filter, text, lower) {
    if (filter.not.some(m => test(m, text, lower))) return false;
    if (!filter.must.every(m => test(m, text, lower))) return false;
    if (filter.all) return true;
    if (filter.any.length) return filter.any.some(m => test(m, text, lower));
    return filter.must.length > 0;
  }

  function accepts(filters, text) {
    const value = String(text == null ? "" : text);
    const lower = value.toLowerCase();
    return Array.isArray(filters) && filters.some(filter => acceptsOne(filter, value, lower));
  }

  root.EEMsgPatterns = { parseValue, parseConfig, accepts };
})(typeof globalThis !== "undefined" ? globalThis : self);

// ---- background.js ----
(function (chrome, importScripts) {
importScripts("msgpatterns.js");

const EVENTS_KEY = "eventExplorer.events"; // legacy single key (kept for migration)
const EVENTS_PREFIX = "eventExplorer.events.";
const CONFIG_KEY = "eventExplorer.config";
const MAX_EVENTS = 1500;

function pad2(n) { return String(n).padStart(2, "0"); }

function yyyymmdd(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function dayKeyFromDate(date) {
  const stamp = yyyymmdd(date);
  return stamp ? EVENTS_PREFIX + stamp : null;
}

function dayKeysBetween(fromMs, toMs) {
  const start = new Date(fromMs);
  const end = new Date(toMs);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const keys = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const stamp = yyyymmdd(d);
    if (stamp) keys.push(EVENTS_PREFIX + stamp);
  }
  return keys;
}

async function loadEventsForRange(fromMs, toMs) {
  const keys = dayKeysBetween(fromMs, toMs);
  if (!keys.length) return [];
  const data = await chrome.storage.local.get(keys);
  const out = [];
  for (const key of keys) {
    const arr = data[key];
    if (Array.isArray(arr)) out.push(...arr);
  }
  return out;
}

async function listAllEventDayKeys() {
  const all = await chrome.storage.local.get(null);
  return Object.keys(all)
    .filter(k => /^eventExplorer\.events\.\d{8}$/.test(k))
    .sort();
}

// Resolve open-ended date ranges using the daily keys that actually exist.
async function loadEventsForRequestedRange(fromMs, toMs) {
  const keys = await listAllEventDayKeys();
  if (!keys.length) return [];

  const firstStamp = keys[0].slice(EVENTS_PREFIX.length);
  const lastStamp = keys[keys.length - 1].slice(EVENTS_PREFIX.length);
  const stampToLocalMs = (stamp, endOfDay = false) => {
    const y = Number(stamp.slice(0, 4));
    const m = Number(stamp.slice(4, 6)) - 1;
    const d = Number(stamp.slice(6, 8));
    return new Date(y, m, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0,
      endOfDay ? 59 : 0, endOfDay ? 999 : 0).getTime();
  };

  const resolvedFrom = fromMs == null ? stampToLocalMs(firstStamp, false) : fromMs;
  const resolvedTo = toMs == null ? stampToLocalMs(lastStamp, true) : toMs;
  if (!Number.isFinite(resolvedFrom) || !Number.isFinite(resolvedTo) || resolvedFrom > resolvedTo) return [];
  return loadEventsForRange(resolvedFrom, resolvedTo);
}

// URL keyword settings and dictionary are stored in chrome.storage.local.
const URL_SETTINGS_KEY = "eventExplorer.urlSettings";
const KEYWORD_PROMPTS_KEY = "eventExplorer.keywordPrompts";
const DEFAULT_URL_SETTINGS = { enabled: true, showPrompt: true, blockNavigation: false, inPageSelectionEnabled: true };
let URL_KEYWORD_SETTINGS = { ...DEFAULT_URL_SETTINGS };
let KEYWORD_PROMPTS = {
  eporner: "This is a test prompt.",
  backup: "Are you sure you want to perform a backup?",
  danger: "Warning! You entered a restricted keyword."
};

async function loadUrlKeywordConfig() {
  const saved = await chrome.storage.local.get([URL_SETTINGS_KEY, KEYWORD_PROMPTS_KEY]);
  URL_KEYWORD_SETTINGS = { ...DEFAULT_URL_SETTINGS, ...(saved[URL_SETTINGS_KEY] || {}) };
  if (saved[KEYWORD_PROMPTS_KEY] && typeof saved[KEYWORD_PROMPTS_KEY] === "object" && !Array.isArray(saved[KEYWORD_PROMPTS_KEY])) {
    KEYWORD_PROMPTS = saved[KEYWORD_PROMPTS_KEY];
  }
}

const BLOCK_RULE_ID_BASE = 1000;
const CONTINUE_RULE_ID_BASE = 1000000;
const promptedNavigations = new Set();

function findUrlKeyword(url) {
  if (!URL_KEYWORD_SETTINGS.enabled || typeof url !== "string") return null;
  const lowerUrl = url.toLowerCase();
  for (const [keyword, prompt] of Object.entries(KEYWORD_PROMPTS)) {
    if (keyword && lowerUrl.includes(keyword.toLowerCase())) return { keyword, prompt };
  }
  return null;
}

async function syncKeywordBlockRules() {
  await loadUrlKeywordConfig();
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing
    .filter(rule => rule.id >= BLOCK_RULE_ID_BASE && rule.id < CONTINUE_RULE_ID_BASE)
    .map(rule => rule.id);
  const addRules = [];

  if (URL_KEYWORD_SETTINGS.enabled && URL_KEYWORD_SETTINGS.blockNavigation) {
    let id = BLOCK_RULE_ID_BASE;
    for (const keyword of Object.keys(KEYWORD_PROMPTS)) {
      if (!/^[a-z0-9._-]+$/i.test(keyword)) continue;
      addRules.push({
        id: id++,
        priority: 1,
        action: { type: "block" },
        condition: { urlFilter: keyword, resourceTypes: ["main_frame"] }
      });
    }
  }

  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
}

function openKeywordPrompt(details, match, blocked) {
  const key = `${details.tabId}:${details.navigationId}:${match.keyword}`;
  if (promptedNavigations.has(key)) return;
  promptedNavigations.add(key);

  const url = chrome.runtime.getURL(
    `keyword-dialog.html?keyword=${encodeURIComponent(match.keyword)}` +
    `&prompt=${encodeURIComponent(match.prompt)}` +
    `&url=${encodeURIComponent(details.url)}` +
    `&tabId=${encodeURIComponent(details.tabId)}` +
    `&blocked=${blocked ? "1" : "0"}`
  );
  chrome.windows.create({ url, type: "popup", width: 520, height: 330, focused: true })
    .catch(error => console.warn("Event Explorer: could not open keyword prompt:", error));
}

chrome.webNavigation.onBeforeNavigate.addListener(async details => {
  await loadUrlKeywordConfig();
  if (details.frameId !== 0 || !/^https?:\/\//i.test(details.url)) return;
  const match = findUrlKeyword(details.url);
  if (!match) return;
  const blocked = URL_KEYWORD_SETTINGS.enabled && (URL_KEYWORD_SETTINGS.blockNavigation || 0);
  //if (URL_KEYWORD_SETTINGS.enabled && (URL_KEYWORD_SETTINGS.showPrompt || blocked )) {
  if (URL_KEYWORD_SETTINGS.enabled && (URL_KEYWORD_SETTINGS.showPrompt )) {
    openKeywordPrompt(details, match, blocked);
  }
});

async function removeContinueRule(tabId) {
  const ruleId = CONTINUE_RULE_ID_BASE + tabId;
  try { await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [ruleId] }); } catch (_) {}
}

chrome.webNavigation.onCommitted.addListener(details => {
  if (details.frameId === 0) void removeContinueRule(details.tabId);
});
chrome.webNavigation.onErrorOccurred.addListener(details => {
  if (details.frameId === 0) void removeContinueRule(details.tabId);
});

chrome.runtime.onStartup.addListener(() => { void syncKeywordBlockRules(); });
void syncKeywordBlockRules().catch(error => console.error("Event Explorer: failed to synchronize URL keyword rules:", error));

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes[URL_SETTINGS_KEY] || changes[KEYWORD_PROMPTS_KEY]) {
    void loadUrlKeywordConfig().then(syncKeywordBlockRules).catch(error =>
      console.error("Event Explorer: failed to apply URL keyword settings:", error));
  }
});

// Original omnibox shortcut remains available: type "ee <keyword>".
chrome.omnibox.setDefaultSuggestion({
  description: "Event Explorer: enter a prompt keyword (e.g. mytest, backup, danger)"
});
chrome.omnibox.onInputEntered.addListener(async text => {
  await loadUrlKeywordConfig();
  const input = String(text || "").trim();
  if (!input) return;
  const [rawKeyword, ...rest] = input.split(/\s+/);
  const keyword = rawKeyword.toLowerCase();
  const matchedEntry = Object.entries(KEYWORD_PROMPTS).find(([configuredKeyword]) => configuredKeyword.toLowerCase() === keyword);
  const prompt = matchedEntry ? matchedEntry[1] : "No prompt is configured for this keyword.";
  await chrome.windows.create({
    url: chrome.runtime.getURL(`keyword-dialog.html?keyword=${encodeURIComponent(rawKeyword)}&prompt=${encodeURIComponent(prompt)}&extra=${encodeURIComponent(rest.join(" "))}`),
    type: "popup", width: 460, height: 280, focused: true
  });
});

chrome.runtime.onInstalled.addListener(async () => {
  const saved = await chrome.storage.local.get([CONFIG_KEY, EVENTS_KEY, URL_SETTINGS_KEY, KEYWORD_PROMPTS_KEY]);
  const defaults = {};
  if (saved[CONFIG_KEY] === undefined) defaults[CONFIG_KEY] = "thisaccount: chrome-154\nlogdiv: ytd-account-item-renderer\n";
  if (!Array.isArray(saved[EVENTS_KEY])) defaults[EVENTS_KEY] = [];
  if (saved[URL_SETTINGS_KEY] === undefined) defaults[URL_SETTINGS_KEY] = { ...DEFAULT_URL_SETTINGS };
  if (saved[KEYWORD_PROMPTS_KEY] === undefined) defaults[KEYWORD_PROMPTS_KEY] = { ...KEYWORD_PROMPTS };
  if (Object.keys(defaults).length) await chrome.storage.local.set(defaults);
  await loadUrlKeywordConfig();
  await syncKeywordBlockRules();
});

const ID_MACRO_SEEN_KEY = "eventExplorer.idMacroSeen";
let addEventQueue = Promise.resolve();

function resolveEventPath(event, rawPath) {
  // Optional character range suffix on the last value, Python-style:
  //   $target.text[0:20]  [:20]  [5:]  [-10:]   (end is exclusive)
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
  // Array.from counts real characters, so emoji / rare kanji are never cut in half.
  return range ? Array.from(text).slice(range[0], range[1]).join("") : text;
}

function hashIdentity(value) {
  // Two independent 32-bit FNV-style hashes keep the storage key compact.
  let h1 = 2166136261;
  let h2 = 2246822519;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 ^ (code + i), 3266489917);
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

async function shouldSuppressByIdMacro(event, dedup, nowMs) {
  const timeout = Number(dedup?.lastingTimeoutMs) || 0;
  const paths = Array.isArray(dedup?.macroPaths) ? dedup.macroPaths : [];
  if (timeout <= 0 || !paths.length) return false;

  const values = paths.map(path => resolveEventPath(event, path));
  // If every macro is empty, do not collapse unrelated events into one identity.
  if (!values.some(value => value !== "")) return false;

  const identity = JSON.stringify([
    String(event.account || ""),
    String(dedup.ruleKey || event.selector || ""),
    values
  ]);
  const identityKey = hashIdentity(identity);
  const stored = await chrome.storage.local.get(ID_MACRO_SEEN_KEY);
  const seen = stored[ID_MACRO_SEEN_KEY] && typeof stored[ID_MACRO_SEEN_KEY] === "object"
    ? { ...stored[ID_MACRO_SEEN_KEY] }
    : {};

  // Each record carries its own timeout; rules may use different timeout values.
  for (const [key, record] of Object.entries(seen)) {
    const at = Number(record?.at);
    const recordTimeout = Number(record?.timeout);
    if (!Number.isFinite(at) || !Number.isFinite(recordTimeout) || nowMs - at >= recordTimeout) {
      delete seen[key];
    }
  }

  const previous = seen[identityKey];
  if (previous && nowMs - Number(previous.at) < timeout) {
    await chrome.storage.local.set({ [ID_MACRO_SEEN_KEY]: seen });
    return true;
  }

  // Store only the compact hash and timing metadata, not potentially large macro values.
  seen[identityKey] = { at: nowMs, timeout };
  // Bound the persistent cache in case a site produces a very large number of unique IDs.
  const entries = Object.entries(seen);
  if (entries.length > 5000) {
    entries.sort((a, b) => Number(a[1]?.at || 0) - Number(b[1]?.at || 0));
    for (const [key] of entries.slice(0, entries.length - 5000)) delete seen[key];
  }
  await chrome.storage.local.set({ [ID_MACRO_SEEN_KEY]: seen });
  return false;
}

// Offline image asset database. Binary Blobs are kept out of chrome.storage.local
// so event metadata remains compact and image data can be retrieved independently.
const IMAGE_DB_NAME = "EventExplorerImageAssets";
const IMAGE_DB_VERSION = 1;
function openImageDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IMAGE_DB_NAME, IMAGE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("images")) db.createObjectStore("images", { keyPath: "assetId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open image database"));
  });
}
function stableUrlId(url) {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) { h ^= url.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `url-${(h >>> 0).toString(16).padStart(8, "0")}`;
}
async function storeCapturedImages(urls, pageUrl) {
  let db;
  const uniqueUrls = [...new Set((urls || []).filter(x => typeof x === "string" && (/^https?:/i.test(x) || /^data:image\//i.test(x))))];
  try { db = await openImageDb(); } catch (error) {
    return uniqueUrls.map(url => ({ originalUrl: url, assetId: stableUrlId(url), status: "failed", error: String(error.message || error) }));
  }
  const captureOne = async originalUrl => {
    const assetId = stableUrlId(originalUrl);
    try {
      const existing = await new Promise((resolve, reject) => {
        const tx = db.transaction("images", "readonly");
        const req = tx.objectStore("images").get(assetId);
        req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
      });
      if (existing?.blob && existing.originalUrl === originalUrl) {
        return { assetId, originalUrl, mimeType: existing.mimeType || existing.blob.type || "", size: existing.blob.size, status: "saved" };
      }
      const response = await fetch(originalUrl, { credentials: "include", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (!blob.size || !/^image\//i.test(blob.type)) throw new Error(`Not an image (${blob.type || "unknown type"})`);
      await new Promise((resolve, reject) => {
        const tx = db.transaction("images", "readwrite");
        tx.objectStore("images").put({ assetId, originalUrl, blob, mimeType: blob.type, size: blob.size, savedAt: new Date().toISOString(), pageUrl });
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("Image storage aborted"));
      });
      return { assetId, originalUrl, mimeType: blob.type, size: blob.size, status: "saved" };
    } catch (error) {
      return { assetId, originalUrl, status: "failed", error: String(error?.message || error) };
    }
  };
  const results = [];
  try {
    // A small concurrency window avoids serially waiting on every image while
    // also avoiding hundreds of simultaneous cross-origin requests.
    for (let i = 0; i < uniqueUrls.length; i += 4) {
      results.push(...await Promise.all(uniqueUrls.slice(i, i + 4).map(captureOne)));
    }
  } finally { db.close(); }
  return results;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "EVENT_EXPLORER_KEYWORD_CANCEL") {
      const tabId = Number(message.tabId);
      if (!Number.isInteger(tabId) || tabId < 0) {
        sendResponse({ ok: false, error: "Invalid tab ID." });
        return;
      }
      if (message.link === true) {
        if (message.newTab === true) {
          try {
            await chrome.tabs.remove(tabId);
            sendResponse({ ok: true, action: "closed" });
          } catch (error) {
            sendResponse({ ok: false, error: String(error) });
          }
        } else {
          // The click was intercepted before navigation, so simply leave the current page alone.
          sendResponse({ ok: true, action: "stayed" });
        }
        return;
      }
      try {
        await chrome.tabs.goBack(tabId);
        sendResponse({ ok: true, action: "back" });
      } catch (_) {
        // A newly opened tab may have no previous history entry.
        try {
          await chrome.tabs.remove(tabId);
          sendResponse({ ok: true, action: "closed" });
        } catch (error) {
          sendResponse({ ok: false, error: String(error) });
        }
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_KEYWORD_CONTINUE") {
      const tabId = Number(message.tabId);
      const url = String(message.url || "");
      if (!Number.isInteger(tabId) || tabId < 0 || !/^https?:\/\//i.test(url)) {
        sendResponse({ ok: false, error: "Invalid tab or URL." }); return;
      }
      if (url.length > 1800) {
        sendResponse({ ok: false, error: "URL is too long for a one-time continue rule." }); return;
      }
      const ruleId = CONTINUE_RULE_ID_BASE + tabId;
      const escapedUrl = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      try {
        await chrome.declarativeNetRequest.updateDynamicRules({
          removeRuleIds: [ruleId],
          addRules: [{
            id: ruleId, priority: 2, action: { type: "allow" },
            condition: { regexFilter: `^${escapedUrl}$`, resourceTypes: ["main_frame"] }
          }]
        });
        await chrome.tabs.update(tabId, { url });
        sendResponse({ ok: true });
      } catch (error) {
        await removeContinueRule(tabId);
        sendResponse({ ok: false, error: String(error) });
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_BLOCKED_LINK") {
      await loadUrlKeywordConfig();
      
      
         if (!URL_KEYWORD_SETTINGS.showPrompt) {
        sendResponse({
            ok: false,
            error: "Show Prompt is disabled."
        });
        return;
    }

      
      
      const url = String(message.url || "");

      //!URL_KEYWORD_SETTINGS.blockNavigation
      if (!/^https?:\/\//i.test(url) || !URL_KEYWORD_SETTINGS.enabled || 0 || !URL_KEYWORD_SETTINGS.inPageSelectionEnabled) {
        sendResponse({ ok: false, error: "The link is not eligible for confirmation." });
        return;
      }
      const match = findUrlKeyword(url);
      if (!match) {
        sendResponse({ ok: false, error: "The destination no longer matches a configured keyword." });
        return;
      }

      let targetTabId = sender.tab?.id;
      let createdTab = false;
      if (message.openInNewTab) {
        const newTab = await chrome.tabs.create({ url: "about:blank", active: true });
        targetTabId = newTab.id;
        createdTab = true;
      }
      if (!Number.isInteger(targetTabId) || targetTabId < 0) {
        sendResponse({ ok: false, error: "Could not identify the destination tab." });
        return;
      }

      const dialogUrl = chrome.runtime.getURL(
        `keyword-dialog.html?keyword=${encodeURIComponent(match.keyword)}` +
        `&prompt=${encodeURIComponent(match.prompt)}` +
        `&url=${encodeURIComponent(url)}` +
        `&tabId=${encodeURIComponent(targetTabId)}` +
        `&blocked=1&link=1&newTab=${createdTab ? "1" : "0"}`
      );
      try {
        await chrome.windows.create({ url: dialogUrl, type: "popup", width: 520, height: 330, focused: true });
        sendResponse({ ok: true });
      } catch (error) {
        if (createdTab) {
          try { await chrome.tabs.remove(targetTabId); } catch (_) {}
        }
        sendResponse({ ok: false, error: String(error) });
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_INDEX_ANCESTORS") {
      const records = Array.isArray(message.records) ? message.records : [];
      if (!records.length || records.length > 100) {
        sendResponse({ ok: false, error: "Select between 1 and 100 ancestor records." });
        return;
      }
      const clean = records.filter(record => record && typeof record === "object" && !Array.isArray(record))
        .map(record => ({
          text: String(record.text || "").slice(0, 2000),
          selector: String(record.selector || "").slice(0, 4000),
          relativeSelector: String(record.relativeSelector || "").slice(0, 1000),
          groupId: String(record.groupId || "").slice(0, 128),
          tagName: String(record.tagName || "").slice(0, 128),
          idAttribute: String(record.idAttribute || "").slice(0, 512),
          className: String(record.className || "").slice(0, 2000),
          depth: Math.max(0, Number(record.depth) || 0),
          pageUrl: String(record.pageUrl || "").slice(0, 4096),
          pageTitle: String(record.pageTitle || "").slice(0, 1024),
          indexedAt: new Date().toISOString()
        }));
      if (!clean.length) {
        sendResponse({ ok: false, error: "No valid ancestor records were supplied." });
        return;
      }
      try {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open("EventExplorerIndex", 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains("ancestors")) {
              const store = database.createObjectStore("ancestors", { keyPath: "id", autoIncrement: true });
              store.createIndex("pageUrl", "pageUrl", { unique: false });
              store.createIndex("indexedAt", "indexedAt", { unique: false });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("ancestors", "readwrite");
          const store = tx.objectStore("ancestors");
          clean.forEach(record => store.add(record));
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed."));
          tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted."));
        });
        db.close();
        sendResponse({ ok: true, added: clean.length });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_GET_INDEXED_ANCESTORS") {
      try {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open("EventExplorerIndex", 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains("ancestors")) {
              const store = database.createObjectStore("ancestors", { keyPath: "id", autoIncrement: true });
              store.createIndex("pageUrl", "pageUrl", { unique: false });
              store.createIndex("indexedAt", "indexedAt", { unique: false });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
        });
        const records = await new Promise((resolve, reject) => {
          const tx = db.transaction("ancestors", "readonly");
          const request = tx.objectStore("ancestors").getAll();
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => reject(request.error || new Error("Could not read indexed records."));
        });
        db.close();
        sendResponse({ ok: true, records });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_GET_STATE") {
      const configData = await chrome.storage.local.get(CONFIG_KEY);
      let events = [];
      const fromMs = message.fromMs == null || message.fromMs === "" ? null : Number(message.fromMs);
      const toMs = message.toMs == null || message.toMs === "" ? null : Number(message.toMs);
      const validFrom = fromMs === null || Number.isFinite(fromMs);
      const validTo = toMs === null || Number.isFinite(toMs);
      if (validFrom && validTo) {
        events = await loadEventsForRequestedRange(fromMs, toMs);
      }
      sendResponse({ config: configData[CONFIG_KEY] || "", events });
      return;
    }
    if (message.type === "EVENT_EXPLORER_SET_CONFIG") {
      const config = String(message.config || "");
      await chrome.storage.local.set({ [CONFIG_KEY]: config });
      const tabs = await chrome.tabs.query({});
      await Promise.all(tabs.map(async tab => {
        if (!tab.id || !tab.url || !/^https?:/.test(tab.url)) return;
        try { await chrome.tabs.sendMessage(tab.id, { type: "EVENT_EXPLORER_CONFIG_UPDATE", config }); } catch (_) {}
      }));
      sendResponse({ ok: true }); return;
    }
    if (message.type === "EVENT_EXPLORER_ADD_EVENT") {
      // Serialize captures so two tabs cannot both pass the same persistent ID check.
      const processCapture = async () => {
        const now = new Date();
        const nowMs = now.getTime();
        const pad = value => String(value).padStart(2, "0");
        const localTimestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())} ` +
          `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

        const event = {
          ...message.event,
          id: `${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: now.toISOString(),
          localTimestamp,
          tabId: sender.tab?.id ?? null,
          pageUrl: sender.tab?.url || message.event?.pageUrl || ""
        };

        if (await shouldSuppressByIdMacro(event, message.dedup, nowMs)) {
          return { ok: true, suppressed: true };
        }

        if (Array.isArray(event.target?.imageUrls) && event.target.imageUrls.length) {
          event.target.imageAssets = await storeCapturedImages(event.target.imageUrls, event.pageUrl);
          const firstSaved = event.target.imageAssets.find(item => item.status === "saved");
          if (firstSaved) event.target.imageUrl = firstSaved.originalUrl;
        }

        const key = dayKeyFromDate(event.timestamp);
        if (!key) return { ok: false, error: "Could not determine day key." };
        const data = await chrome.storage.local.get(key);
        const events = Array.isArray(data[key]) ? data[key] : [];
        events.push(event);
        if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
        await chrome.storage.local.set({ [key]: events });
        return { ok: true, event };
      };

      const resultPromise = addEventQueue.then(processCapture, processCapture);
      addEventQueue = resultPromise.catch(() => {});
      sendResponse(await resultPromise);
      return;
    }
    if (message.type === "EVENT_EXPLORER_IMPORT_EVENTS") {
      const incoming = Array.isArray(message.events) ? message.events : [];
      const byDay = new Map();
      for (const raw of incoming) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const event = { ...raw };
        if (!event.account && message.importAccount) event.account = String(message.importAccount);
        const key = dayKeyFromDate(event.timestamp || Date.now());
        if (!key) continue;
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(event);
      }

      let added = 0;
      const identity = event => event?.id != null
        ? `${String(event.account || "")}::id::${String(event.id)}`
        : `${String(event.account || "")}::fallback::${[event?.timestamp, event?.source, event?.type, event?.selector, event?.pageUrl, event?.target?.text].map(v => String(v ?? "")).join("|")}`;

      for (const [key, batch] of byDay) {
        const data = await chrome.storage.local.get(key);
        const existing = Array.isArray(data[key]) ? data[key] : [];
        const seen = new Set(existing.map(identity));
        for (const event of batch) {
          const idKey = identity(event);
          if (seen.has(idKey)) continue;
          seen.add(idKey);
          existing.push(event);
          added++;
        }
        if (existing.length > MAX_EVENTS) existing.splice(0, existing.length - MAX_EVENTS);
        await chrome.storage.local.set({ [key]: existing });
      }
      sendResponse({ ok: true, added, skipped: incoming.length - added, total: added });
      return;
    }
    if (message.type === "EVENT_EXPLORER_DELETE_EVENTS") {
      const requestedKeys = Array.isArray(message.keys)
        ? new Set(message.keys.filter(key => typeof key === "string" && key.length))
        : new Set();
      if (!requestedKeys.size) {
        sendResponse({ ok: true, deleted: 0 });
        return;
      }

      // DOM-index records live in IndexedDB; ordinary event records remain in chrome.storage.
      const indexedIds = [];
      for (const key of requestedKeys) {
        try {
          const parsed = JSON.parse(key);
          const id = String(parsed?.[1] || "");
          if (parsed?.[0] === "IndexedDB" && id.startsWith("domidx:")) indexedIds.push(Number(id.slice(7)));
        } catch (_) {}
      }
      let indexedDeleted = 0;
      if (indexedIds.length) {
        try {
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open("EventExplorerIndex", 1);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
          });
          await new Promise((resolve, reject) => {
            const tx = db.transaction("ancestors", "readwrite");
            const store = tx.objectStore("ancestors");
            indexedIds.forEach(id => { if (Number.isInteger(id) && id > 0) store.delete(id); });
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error || new Error("IndexedDB deletion failed."));
            tx.onabort = () => reject(tx.error || new Error("IndexedDB deletion aborted."));
          });
          indexedDeleted = indexedIds.length;
          db.close();
        } catch (error) {
          sendResponse({ ok: false, error: String(error?.message || error) });
          return;
        }
      }

      // Serialize deletion with incoming captures so a concurrent append cannot
      // be overwritten by a stale read/modify/write of the same daily bucket.
      const processDelete = async () => {
        const keys = await listAllEventDayKeys();
        let deleted = 0;
        for (const key of keys) {
          const data = await chrome.storage.local.get(key);
          const current = Array.isArray(data[key]) ? data[key] : [];
          if (!current.length) continue;
          const kept = [];
          for (const event of current) {
            const selectionKey = event?.id != null
              ? JSON.stringify([String(event.account || ""), String(event.id), String(event.timestamp || "")])
              : JSON.stringify(["legacy", event || {}]);
            if (requestedKeys.has(selectionKey)) deleted++;
            else kept.push(event);
          }
          if (kept.length === current.length) continue;
          if (kept.length) await chrome.storage.local.set({ [key]: kept });
          else await chrome.storage.local.remove(key);
        }
        return { ok: true, deleted: deleted + indexedDeleted };
      };

      const resultPromise = addEventQueue.then(processDelete, processDelete);
      addEventQueue = resultPromise.catch(() => {});
      sendResponse(await resultPromise);
      return;
    }
    if (message.type === "EVENT_EXPLORER_UPDATE_EVENT") {
      const id = String(message.id ?? "");
      const account = String(message.account ?? "");
      const timestamp = String(message.timestamp ?? "");
      const patch = message.patch && typeof message.patch === "object" ? message.patch : {};
      const allowed = new Set(["type", "selector", "pageUrl", "pageTitle", "timestamp", "localTimestamp", "tabId"]);
      const cleanPatch = {};
      for (const [key, value] of Object.entries(patch)) {
        if (allowed.has(key)) cleanPatch[key] = value == null ? "" : value;
      }
      const targetPatch = {};
      if (patch.target && typeof patch.target === "object") {
        for (const key of ["text", "selector", "tag"]) {
          if (Object.prototype.hasOwnProperty.call(patch.target, key)) targetPatch[key] = patch.target[key] == null ? "" : patch.target[key];
        }
      }
      try {
        if (id.startsWith("domidx:")) {
          const numericId = Number(id.slice(7));
          if (!Number.isInteger(numericId) || numericId <= 0) throw new Error("Invalid DOM-index record ID.");
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open("EventExplorerIndex", 1);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
          });
          const updated = await new Promise((resolve, reject) => {
            const tx = db.transaction("ancestors", "readwrite");
            const store = tx.objectStore("ancestors");
            const get = store.get(numericId);
            get.onsuccess = () => {
              if (!get.result) { tx.abort(); reject(new Error("DOM-index record no longer exists.")); return; }
              const record = get.result;
              if (Object.prototype.hasOwnProperty.call(targetPatch, "text")) record.text = String(targetPatch.text);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "selector")) record.selector = String(cleanPatch.selector);
              if (Object.prototype.hasOwnProperty.call(targetPatch, "selector")) record.relativeSelector = String(targetPatch.selector);
              if (Object.prototype.hasOwnProperty.call(targetPatch, "tag")) record.tagName = String(targetPatch.tag);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "pageUrl")) record.pageUrl = String(cleanPatch.pageUrl);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "pageTitle")) record.pageTitle = String(cleanPatch.pageTitle);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "timestamp")) record.indexedAt = String(cleanPatch.timestamp);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "localTimestamp")) record.localTimestamp = String(cleanPatch.localTimestamp);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "type")) record.type = String(cleanPatch.type);
              if (Object.prototype.hasOwnProperty.call(cleanPatch, "tabId")) record.tabId = cleanPatch.tabId;
              store.put(record);
              resolve(record);
            };
            get.onerror = () => reject(get.error || new Error("Could not read DOM-index record."));
            tx.onerror = () => reject(tx.error || new Error("IndexedDB update failed."));
          });
          db.close();
          sendResponse({ ok: true, record: updated });
          return;
        }
        const keys = await listAllEventDayKeys();
        let updated = null;
        for (const key of keys) {
          const data = await chrome.storage.local.get(key);
          const events = Array.isArray(data[key]) ? data[key] : [];
          const index = events.findIndex(event => String(event?.id ?? "") === id && String(event?.account || "") === account && String(event?.timestamp || "") === timestamp);
          if (index < 0) continue;
          const event = { ...events[index], ...cleanPatch };
          if (Object.keys(targetPatch).length) event.target = { ...(event.target || {}), ...targetPatch };
          const newKey = cleanPatch.timestamp ? dayKeyFromDate(cleanPatch.timestamp) : key;
          if (!newKey) throw new Error("The edited timestamp is invalid.");
          if (newKey === key) {
            events[index] = event;
            await chrome.storage.local.set({ [key]: events });
          } else {
            events.splice(index, 1);
            const destination = await chrome.storage.local.get(newKey);
            const destinationEvents = Array.isArray(destination[newKey]) ? destination[newKey] : [];
            destinationEvents.push(event);
            if (destinationEvents.length > MAX_EVENTS) destinationEvents.splice(0, destinationEvents.length - MAX_EVENTS);
            await chrome.storage.local.set({ [key]: events, [newKey]: destinationEvents });
          }
          updated = event;
          break;
        }
        if (!updated) throw new Error("Event record no longer exists.");
        sendResponse({ ok: true, record: updated });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
      return;
    }

    if (message.type === "EVENT_EXPLORER_CLEAR_EVENTS") {
      const keys = await listAllEventDayKeys();
      if (keys.length) await chrome.storage.local.remove(keys);
      // also clear legacy key if present
      await chrome.storage.local.remove([EVENTS_KEY, ID_MACRO_SEEN_KEY]);
      sendResponse({ ok: true });
      return;
    }
  })().catch(error => sendResponse({ ok: false, error: String(error) }));
  return true;
});



// ---- Messages from other extensions ------------------------------------------------------------
// Type-agnostic: nothing here branches on msg.type. What gets recorded is decided by the `msg:`
// lines in the config box. The text they are matched against is a short header made of the
// message's `type`, its `tag` and the sender's extension ID (or the whole text for a plain string),
// so a marker such as `tag: "vul:visit"` is predictable. Use `+<extension id>` to pin a sender.
const MAX_EXTERNAL_BYTES = 200 * 1024;

function externalHeader(msg, sender) {
  const id = sender?.id || "";
  if (typeof msg === "string") return `${msg} ${id}`;
  if (msg && typeof msg === "object" && !Array.isArray(msg)) {
    return [msg.type, msg.tag, id].filter(v => typeof v === "string" || typeof v === "number").join(" ");
  }
  return `${Array.isArray(msg) ? "array" : typeof msg} ${id}`;
}

async function handleExternalMessage(msg, sender) {
  const saved = await chrome.storage.local.get(CONFIG_KEY);
  const { filters } = EEMsgPatterns.parseConfig(saved[CONFIG_KEY] || "");
  if (!filters.length) return { ok: false, error: "ee config has no msg: line" };
  if (!EEMsgPatterns.accepts(filters, externalHeader(msg, sender))) {
    return { ok: false, error: "not matched by the msg: patterns" };
  }

  let json;
  try { json = JSON.stringify(msg); } catch (_) { json = String(msg); }
  if (json && json.length > MAX_EXTERNAL_BYTES) return { ok: false, error: "Message too large" };

  const save = async () => {
    const now = new Date();
    const pad = value => String(value).padStart(2, "0");
    const str = value => (typeof value === "string" ? value : "");
    const event = {
      id: `ext-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
      account: "ext",
      source: "EXT",
      type: String(msg?.type ?? (Array.isArray(msg) ? "array" : typeof msg)),   // label only, never dispatched on
      selector: "",
      timestamp: now.toISOString(),
      localTimestamp: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())} ` +
        `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
      pageUrl: str(msg?.url) || str(msg?.record?.url),
      pageTitle: str(msg?.title) || str(msg?.record?.customTitle) || str(msg?.record?.title),
      external: { senderId: sender?.id || "", payload: msg },
      target: { tag: "EXTERNAL", id: "", className: "", text: String(json).slice(0, 2000) }
    };
    const key = dayKeyFromDate(event.timestamp);
    if (!key) return { ok: false, error: "Could not determine day key." };
    const data = await chrome.storage.local.get(key);
    const list = Array.isArray(data[key]) ? data[key] : [];
    list.push(event);
    if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
    await chrome.storage.local.set({ [key]: list });
    return { ok: true, id: event.id };
  };
  const queued = addEventQueue.then(save, save);   // same queue as page captures
  addEventQueue = queued.catch(() => {});
  return queued;
}

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  handleExternalMessage(msg, sender).then(sendResponse, error => sendResponse({ ok: false, error: String(error) }));
  return true;   // async response
});

})(makeChrome(backgroundListeners, pageListeners), () => {});

// ---- panel ----
const rawHtml = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Event Explorer</title>\n\n\n</head>\n<body>\n  <section class=\"filterbar\">\n    <!-- ROW 1: Search + source + relation + management -->\n    <div class=\"filterRow searchToolbar\">\n      <input id=\"searchInput\" type=\"search\" placeholder=\"Search...\">\n\n      <select id=\"sourceFilter\" aria-label=\"Filter source\">\n        <option value=\"\">All sources</option>\n        <option value=\"DOM\">DOM</option>\n        <option value=\"MSG\">MSG</option>\n        <option value=\"DOM_INDEX\">Indexed DOM</option>\n      </select>\n\n      <select id=\"searchMode\" aria-label=\"Search relation\">\n        <option value=\"RAW\">RAW</option>\n        <option value=\"AND\">AND</option>\n        <option value=\"OR\">OR</option>\n      </select>\n\n      <span class=\"hitNav\">\n        <button id=\"prevHitBtn\" type=\"button\" title=\"Previous hit (Shift+F3)\" aria-label=\"Previous hit\" disabled>&#9664;</button>\n        <button id=\"nextHitBtn\" type=\"button\" title=\"Next hit (F3)\" aria-label=\"Next hit\" disabled>&#9654;</button>\n        <span id=\"hitStatus\" role=\"status\" aria-live=\"polite\"></span>\n      </span>\n    </div>\n\n    <!-- ROW 1b: management buttons, batch size and counts -->\n    <div class=\"filterRow searchToolbar\">\n      <button id=\"configBtn\" type=\"button\">Config</button>\n      <button id=\"importBtn\" type=\"button\">Import</button>\n      <button id=\"clearBtn\" type=\"button\" title=\"Clear existing logged events; Indexed DOM records are managed separately\">Clear events</button>\n      <button id=\"deleteSelectedBtn\" type=\"button\" class=\"danger\" disabled>Delete selected (0)</button>\n      <button id=\"clearSelectionBtn\" type=\"button\" disabled>Clear selection</button>\n      <button id=\"saveImagesBtn\" type=\"button\" disabled>Save images (0)</button>\n      <button id=\"exportBtn\" type=\"button\">Export</button>\n      <button id=\"exportImagesBtn\" type=\"button\">Export Images</button>\n      <button id=\"selfTestBtn\" type=\"button\">Self-test</button>\n\n      <input id=\"importFile\" type=\"file\" accept=\".json,application/json\" hidden>\n\n      <label class=\"batchLabel\" for=\"dispBatch\" title=\"DISP_BATCH: rows drawn at first and added per scroll step. 0 = draw everything\">Rows</label>\n      <input id=\"dispBatch\" type=\"number\" min=\"0\" step=\"50\" value=\"200\" aria-label=\"Rows per batch (0 = all)\">\n      <label class=\"incomingOption\" title=\"New incoming events are inserted at the top of the Explorer, ahead of the current sort order.\"><input id=\"prependIncoming\" type=\"checkbox\"><span>Prepend incoming</span></label>\n      <span id=\"countLabel\">0 events</span>\n    </div>\n\n    <!-- ROW 2: Time navigation -->\n    <div class=\"filterRow timeToolbar\">\n      <label for=\"fromTime\">From</label>\n      <input id=\"fromTime\" type=\"text\" placeholder=\"YYYYMMDD HH:MM:SS\">\n      <button id=\"fromCalendarBtn\" type=\"button\" aria-label=\"Choose From date\">\ud83d\udcc5</button>\n\n      <label for=\"toTime\">To</label>\n      <input id=\"toTime\" type=\"text\" placeholder=\"YYYYMMDD HH:MM:SS\">\n      <button id=\"toCalendarBtn\" type=\"button\" aria-label=\"Choose To date\">\ud83d\udcc5</button>\n\n      <label for=\"goTime\">GoTime</label>\n      <input id=\"goTime\" type=\"text\" placeholder=\"YYYYMMDD HH:MM:SS\">\n      <button id=\"goCalendarBtn\" type=\"button\" aria-label=\"Choose GoTime\">\ud83d\udcc5</button>\n\n      <button id=\"goTimeBtn\" type=\"button\" class=\"primary\">GoTime</button>\n      <button id=\"prevTimeBtn\" type=\"button\">Prev</button>\n      <button id=\"nextTimeBtn\" type=\"button\">Next</button>\n\n      <span id=\"goTimeStatus\" class=\"hint\" role=\"status\" aria-live=\"polite\"></span>\n\n      <input id=\"fromPicker\" type=\"datetime-local\" step=\"1\" hidden>\n      <input id=\"toPicker\" type=\"datetime-local\" step=\"1\" hidden>\n      <input id=\"goPicker\" type=\"datetime-local\" step=\"1\" hidden>\n    </div>\n  </section>\n\n  <img id=\"zoomPreview\" alt=\"\" hidden>\n\n  <main class=\"main\">\n    <aside class=\"leftPane\" id=\"leftPane\">\n      <input checked class=\"leftTabInput\" id=\"leftTab1\" name=\"leftPaneTab\" type=\"radio\">\n      <input class=\"leftTabInput\" id=\"leftTab2\" name=\"leftPaneTab\" type=\"radio\">\n      <div class=\"leftTabSwitch\" role=\"tablist\" aria-label=\"Left pane tabs\">\n        <label for=\"leftTab1\" role=\"tab\">Details</label>\n        <label for=\"leftTab2\" role=\"tab\" id=\"searchInTabLabel\">Search</label>\n      </div>\n      <div class=\"leftTabPanels\">\n        <section class=\"leftTabPanel\" id=\"leftPanel1\" role=\"tabpanel\">\n          <pre id=\"details\">Select an event row to inspect its full record.</pre>\n        </section>\n        <section class=\"leftTabPanel\" id=\"leftPanel2\" role=\"tabpanel\">\n          <div class=\"searchInGroupTitle searchInFirst\">Options</div>\n          <div class=\"searchInList\">\n            <label title=\"Keep rows that do not match visible (dimmed); matching rows are marked\"><input type=\"checkbox\" id=\"optShowNonHits\"><span>Also show non-hit items</span></label>\n            <label title=\"Only consider rows that show an image; works even with an empty search box\"><input type=\"checkbox\" id=\"optImageOnly\"><span>Search in items that have image only</span></label>\n            <label title=\"Mark the matching text in green, in the list and in the details tab\"><input type=\"checkbox\" id=\"optHighlight\" checked><span>Highlight hits (list and details)</span></label>\n          </div>\n          <div class=\"searchInGroupTitle\">Fields to search</div>\n          <div class=\"searchInTools\">\n            <button type=\"button\" id=\"searchInAllBtn\">All</button>\n            <button type=\"button\" id=\"searchInNoneBtn\">None</button>\n            <button type=\"button\" id=\"searchInResetBtn\" title=\"Back to the default selection\">Default</button>\n          </div>\n          <div class=\"hint searchInHint\" id=\"searchInHint\"></div>\n          <div class=\"searchInGroupTitle\">Columns</div>\n          <div id=\"searchInColumns\" class=\"searchInList\"></div>\n          <div class=\"searchInGroupTitle\">Other fields</div>\n          <div id=\"searchInExtras\" class=\"searchInList\"></div>\n        </section>\n      </div>\n    </aside>\n    <div class=\"paneSplitter\" id=\"paneSplitter\" role=\"separator\" aria-orientation=\"vertical\"\n         aria-label=\"Resize left pane\" tabindex=\"0\" title=\"Drag to resize (double-click to reset)\"></div>\n    <div class=\"tableWrap\">\n      <table>\n        <thead>\n          <tr>\n            <th data-col=\"timestamp\" data-sort=\"timestamp\">Timestamp (UTC)</th>\n            <th data-col=\"localTimestamp\" data-sort=\"localTimestamp\">LocalTS (captured PC)</th>\n            <th data-col=\"account\" data-sort=\"account\">Account</th>\n            <th data-col=\"source\" data-sort=\"source\">Source</th>\n            <th data-col=\"type\" data-sort=\"type\">Type</th>\n            <th data-col=\"selector\" data-sort=\"selector\">Selector</th>\n            <th data-col=\"tag\">Tag</th>\n            <th data-col=\"id\">ID</th>\n            <th data-col=\"class\">Class</th>\n            <th data-col=\"depth\" data-sort=\"depth\">Depth</th>\n            <th data-col=\"groupId\" data-sort=\"groupId\">Group</th>\n            <th data-col=\"pageUrl\">URL</th>\n            <th data-col=\"pageTitle\">Page title</th>\n            <th data-col=\"text\">Text</th>\n            <th data-col=\"image\">Image</th>\n          </tr>\n        </thead>\n        <tbody id=\"eventRows\"></tbody>\n      </table>\n      <div id=\"moreFooter\" class=\"moreFooter\" hidden>\n        <span id=\"moreText\"></span>\n        <button type=\"button\" id=\"loadNextBtn\" class=\"linkBtn\">Load next batch</button> &middot;\n        <button type=\"button\" id=\"loadAllBtn\" class=\"linkBtn\">Load all</button>\n      </div>\n      <div id=\"emptyState\" class=\"empty\">No events yet. Configure a thisaccount value and a logdiv rule, then click a matching element in a webpage.</div>\n    </div>\n\n  </main>\n\n  <footer class=\"statusbar\">\n    <span id=\"statusText\">Ready</span>\n    <span>Import is incremental; existing events are retained</span>\n  </footer>\n\n  <dialog id=\"configDialog\">\n    <form method=\"dialog\" id=\"configForm\">\n      <div class=\"dialogHeader\">\n        <div>\n          <div class=\"dialogTitle\">Monitoring configuration</div>\n          <div class=\"hint\">Any text is accepted here. Directives are interpreted by the content script. Lines starting with # or // are treated as remarks.</div>\n        </div>\n        <button type=\"button\" class=\"closeBtn\" id=\"closeConfigBtn\" aria-label=\"Close\">\u00d7</button>\n      </div>\n\n      <textarea id=\"configText\" spellcheck=\"false\" aria-label=\"Configuration\"></textarea>\n      <div class=\"syntaxHelp\">\n        <div><code>thisaccount: msedge-123</code></div>\n        <div><code>logdiv: ytd-account-item-renderer</code></div>\n        <div><code>logdiv: div.message attr: id $account$target.id$target.text ; lasting_timeout:86400000</code></div>\n        <div><code>logdiv: ytd-rich-item-renderer attr: image img#img</code></div>\n        <div><code>logdiv: .post-card attr: auto</code> \u2014 capture every image in the matched container for offline display.</div>\n        <div><code>logdiv: div.message attr: text $target.text[0:30]\\n$target.className</code></div>\n        <div><code>msg: message</code></div>\n        <div class=\"hint\">lasting_timeout is milliseconds (ms). Use ID Macro Help for available event fields and examples.</div>\n        <div class=\"helpButtonRow\"><button type=\"button\" id=\"macroHelpBtn\">ID Macro Help</button></div>\n      </div>\n      <div id=\"configErrors\" class=\"errors\" role=\"alert\"></div>\n      <div class=\"dialogActions\">\n        <button type=\"button\" id=\"cancelConfigBtn\">Cancel</button>\n        <button type=\"button\" class=\"primary\" id=\"applyConfigBtn\">Apply configuration</button>\n      </div>\n    </form>\n  </dialog>\n\n  <dialog id=\"macroHelpDialog\">\n    <form method=\"dialog\" id=\"macroHelpForm\">\n      <div class=\"dialogHeader\">\n        <div>\n          <div class=\"dialogTitle\">ID Macro Help</div>\n          <div class=\"hint\">Macro paths are resolved against the captured event object. Fields vary by event type; missing fields resolve to an empty string.</div>\n        </div>\n        <button type=\"button\" class=\"closeBtn\" id=\"closeMacroHelpBtn\" aria-label=\"Close\">\u00d7</button>\n      </div>\n      <textarea id=\"macroHelpText\" spellcheck=\"false\" readonly aria-label=\"ID macro reference\">Common event fields\n$id\n$account\n$source\n$type\n$directive (DOM events)\n$selector\n$pageUrl\n$pageTitle\n$timestamp\n$localTimestamp\n$tabId\n$target (object)\n$message (MSG events, object)\n\nDOM target fields\n$target.selector\n$target.tag\n$target.id\n$target.className\n$target.text\n$target.outerHTML\n$target.imageUrl\n\nMessage fields (when source is MSG)\n$message.origin\n$message.data\n\nNested object / array example\n$message.data.items.0.name\n\nCharacter range (any macro that ends in a text value)\n$target.text[0:20]   first 20 characters (end is exclusive)\n$target.text[:20]    first 20 characters\n$target.text[5:]     from character 5 to the end\n$target.text[-10:]   last 10 characters\nApplies to the id attribute and to the text attribute. Counted after whitespace is collapsed.\n\nText column template (attribute: text)\nlogdiv: div.message attr: text $target.text[0:30]\\n$target.className ; id $account$target.id\n- The two characters \\n become a line break. \";\" separates attributes, so do not use it inside a template.\n- The template is applied when the table is drawn, using the saved config: editing the rule re-styles old rows too.\n- Rows are matched to a rule by their selector. A row whose selector has no text template shows target.text.\n- $id, $timestamp and $localTimestamp are fine here (the warning below is only for duplicate identities).\n\nExample rule\nlogdiv: div.message attr: id $account$target.id$target.text ; lasting_timeout:86400000\n\nImportant:\n- Macro names are case-sensitive and use the exact event property spelling.\n- $id is the event's generated unique ID; use $target.id for the HTML element ID.\n- Avoid $timestamp, $localTimestamp, and $id in duplicate identities because they change for each capture.\n- lasting_timeout is milliseconds (ms); 86400000 = 24 hours.\n- A timeout of 0 disables time-based duplicate suppression.</textarea>\n      <div class=\"dialogActions\">\n        <button type=\"button\" id=\"copyMacroHelpBtn\">Copy reference</button>\n        <button type=\"button\" class=\"primary\" id=\"doneMacroHelpBtn\">Done</button>\n      </div>\n      <div id=\"macroHelpStatus\" class=\"hint\" role=\"status\" aria-live=\"polite\"></div>\n    </form>\n  </dialog>\n\n  \n</body>\n</html>";
const policy = win.trustedTypes ? win.trustedTypes.createPolicy('ee-userscript', { createHTML: s => s }) : null;
doc.open(); doc.write(policy ? policy.createHTML(rawHtml) : rawHtml); doc.close();
const sheet = new win.CSSStyleSheet();
sheet.replaceSync("* { box-sizing: border-box; }\nhtml, body { height: 100%; margin: 0; }\nbody {\n  display: flex; flex-direction: column; min-width: 360px;\n  color: #222; background: #f0f0f0;\n  font: 13px/1.35 \"Segoe UI\", Tahoma, sans-serif;\n}\nbutton, input, select, textarea { font: inherit; }\nbutton {\n  min-height: 27px; padding: 3px 10px; border: 1px solid #aaa;\n  border-radius: 3px; background: #e9e9e9; color: #222; cursor: pointer;\n}\nbutton:hover { background: #f7f7f7; }\nbutton.primary { background: #1769aa; border-color: #12578f; color: white; }\nbutton.primary:hover { background: #0f5b98; }\nbutton.danger { background: #b42318; border-color: #922018; color: #fff; }\nbutton.danger:hover:not(:disabled) { background: #941b12; }\nbutton:disabled { opacity: .48; cursor: default; }\n.toolbar {\n  display: flex; align-items: center; gap: 7px; padding: 7px 9px;\n  background: #f3f3f3; border-bottom: 1px solid #c8c8c8;\n}\n.brand { font-size: 14px; font-weight: 600; margin-right: auto; }\n.state { color: #26733b; font-size: 11px; }\n.filterbar {\n  display: flex; align-items: center; gap: 7px; padding: 7px 9px;\n  background: #fafafa; border-bottom: 1px solid #ddd;\n}\n.filterbar input { flex: 1; min-width: 90px; height: 27px; padding: 3px 7px; border: 1px solid #aaa; }\n.filterbar select { height: 27px; border: 1px solid #aaa; background: white; }\n#countLabel { color: #666; white-space: nowrap; font-size: 11px; }\n.main { display: flex; flex: 1; min-height: 0; }\n.tableWrap { flex: 1; min-width: 0; overflow: auto; background: white; }\ntable { width: 100%; border-collapse: collapse; table-layout: fixed; }\nthead th {\n  position: sticky; top: 0; z-index: 1; text-align: left; font-weight: 600;\n  background: #f5f5f5; border-bottom: 1px solid #ccc; padding: 6px 7px;\n  white-space: nowrap; cursor: pointer;\n}\n\n\n:root { --text-lines: none; }\n\n.cellClamp {\n  display: -webkit-box;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: var(--text-lines);\n  overflow: hidden;\n  white-space: pre-line;   /* keeps the \\n line breaks from a text template */\n  overflow-wrap: anywhere;\n}\n\n\n\n\n\ntbody td { vertical-align: top; }\ntbody td {\n  padding: 5px 7px; border-bottom: 1px solid #eee;\n  white-space: pre-line; overflow: hidden; text-overflow: ellipsis;\n}\ntbody tr { cursor: pointer; }\ntbody tr:hover { background: #e5f3ff; }\ntbody tr.selected { background: #cce8ff; }\ntbody tr.multi-selected { background: #dceeff; }\ntbody tr.multi-selected td { box-shadow: inset 0 1px 0 #8bbbe8, inset 0 -1px 0 #8bbbe8; }\ntbody tr.selected.multi-selected { background: #b8dcff; }\nth:nth-child(1) { width: 132px; } /* UTC Timestamp */\nth:nth-child(2) { width: 132px; } /* LocalTS */\nth:nth-child(3) { width: 105px; } /* Account */\nth:nth-child(4) { width: 62px; }  /* Source */\nth:nth-child(5) { width: 65px; }  /* Type */\nth:nth-child(6) { width: 16%; }   /* Selector */\nth:nth-child(7) { width: 65px; }  /* Tag */\nth:nth-child(8) { width: 90px; }  /* ID */\nth:nth-child(9) { width: 110px; } /* Class */\nth:nth-child(10) { width: 48px; } /* Depth */\nth:nth-child(11) { width: 105px; } /* Group */\nth:nth-child(12) { width: 220px; } /* URL */\nth:nth-child(13) { width: 200px; } /* Page title */\nth:nth-child(14) { width: 196px; } /* Text */\nth:nth-child(15) { width: 196px; } /* Image */\n.empty { padding: 25px 15px; color: #777; text-align: center; }\n.leftPane {\n  --pane-width: 300px;\n  width: var(--pane-width); flex: 0 0 var(--pane-width); min-width: 180px;\n  display: flex; flex-direction: column; min-height: 0; overflow: hidden;\n  background: #fafafa; border-right: 1px solid #ccc;\n}\n.leftTabInput { position: absolute; opacity: 0; pointer-events: none; }\n.leftTabSwitch {\n  display: flex; flex: 0 0 auto; gap: 1px; padding: 5px 4px 0;\n  background: #f3f3f3; border-bottom: 1px solid #c8c8c8;\n}\n.leftTabSwitch label {\n  flex: 1 1 0; min-width: 0; padding: 5px 4px; text-align: center; cursor: pointer;\n  border: 1px solid #c8c8c8; border-bottom: 0; background: #e5e5e5; color: #444;\n  user-select: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n}\n#leftTab1:checked ~ .leftTabSwitch label[for=\"leftTab1\"],\n#leftTab2:checked ~ .leftTabSwitch label[for=\"leftTab2\"] {\n  background: #fafafa; color: #111; font-weight: 600; border-top: 2px solid #2676b9; margin-top: -1px;\n}\n#leftTab1:focus-visible ~ .leftTabSwitch label[for=\"leftTab1\"],\n#leftTab2:focus-visible ~ .leftTabSwitch label[for=\"leftTab2\"] { outline: 2px solid #2676b9; outline-offset: -2px; }\n.leftTabPanels { display: flex; flex: 1; min-height: 0; }\n.leftTabPanel { display: none; flex: 1; min-width: 0; min-height: 0; overflow: auto; }\n#leftTab1:checked ~ .leftTabPanels #leftPanel1,\n#leftTab2:checked ~ .leftTabPanels #leftPanel2 { display: block; }\n#leftPanel1 { padding: 0; }\n#details {\n  margin: 0; padding: 9px; min-height: 100%;\n  white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.45 Consolas, monospace;\n}\n#leftPanel2 { padding: 8px 9px 12px; }\n.searchInTools { display: flex; gap: 5px; }\n.searchInTools button { min-height: 24px; padding: 1px 9px; }\n.searchInHint { margin: 6px 0 2px; min-height: 14px; }\n.searchInGroupTitle { margin: 10px 0 3px; font-weight: 600; }\n.searchInList { display: flex; flex-direction: column; }\n.searchInList label { display: flex; align-items: center; gap: 6px; padding: 2px 0; cursor: pointer; }\n.searchInList label:hover { background: #e5f3ff; }\n.searchInList input { margin: 0; }\n.paneSplitter {\n  flex: 0 0 5px; cursor: col-resize; background: #e4e4e4;\n  border-right: 1px solid #ccc; touch-action: none;\n}\n.paneSplitter:hover, .paneSplitter:focus-visible, body.resizingPane .paneSplitter { background: #9cc3e6; outline: none; }\nbody.resizingPane { cursor: col-resize; user-select: none; }\n.statusbar {\n  display: flex; justify-content: space-between; gap: 8px; padding: 5px 9px;\n  color: #555; background: #f3f3f3; border-top: 1px solid #c8c8c8; font-size: 11px;\n}\ndialog {\n  width: min(620px, calc(100vw - 28px)); max-width: 620px;\n  border: 1px solid #999; border-radius: 6px; padding: 0;\n  box-shadow: 0 12px 40px #0004; color: #222;\n}\ndialog::backdrop { background: #0006; }\n#configForm { padding: 15px; }\n.dialogHeader { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }\n.dialogTitle { font-size: 15px; font-weight: 600; }\n.hint { color: #666; font-size: 11px; margin-top: 3px; }\n.closeBtn { min-width: 28px; width: 28px; padding: 0; font-size: 20px; line-height: 20px; }\ntextarea {\n  display: block; width: 100%; height: 190px; resize: vertical; margin-top: 13px;\n  padding: 9px; border: 1px solid #999; border-radius: 3px;\n  font: 12px/1.5 Consolas, \"Courier New\", monospace; white-space: pre;\n}\n.syntaxHelp {\n  margin-top: 9px; padding: 8px; background: #f5f5f5; border: 1px solid #e1e1e1;\n  border-radius: 3px; line-height: 1.6;\n}\n.syntaxHelp code { font: 11px Consolas, monospace; }\n.errors { color: #a12622; font-size: 11px; margin-top: 8px; white-space: pre-wrap; }\n.dialogActions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 13px; }\n@media (max-width: 560px) {\n  .main { flex-direction: column; }\n  .leftPane { width: 100%; flex: 0 0 auto; max-height: 40%; border-right: 0; border-bottom: 1px solid #ccc; }\n  .paneSplitter { display: none; }\n  .filterbar { flex-wrap: wrap; }\n  .filterbar input { flex-basis: 100%; }\n}.helpButtonRow { display: flex; justify-content: flex-end; margin-top: 7px; }\n#macroHelpDialog { width: min(680px, calc(100vw - 28px)); max-width: 680px; }\n#macroHelpForm { padding: 15px; }\n#macroHelpText {\n  height: 310px; margin-top: 13px; background: #fafafa;\n  white-space: pre; overflow: auto;\n}\n\ntd.imageCell { overflow: visible; text-overflow: clip; }\n.thumbWrap { display: flex; align-items: center; gap: 4px; }\n\n/*\n.thumb {\n  display: block; width: 64px; height: 40px; object-fit: cover; background: #ddd;\n  border: 1px solid #bbb; border-radius: 2px;\n}\n*/\n\n\n.thumb {\n  display: block;\n  width: auto; height: auto;\n  min-width: 64px; min-height: 40px;\n  max-width: 160px; max-height: 100px;\n  object-fit: contain;\n  background: #ddd; border: 1px solid #bbb; border-radius: 2px;\n}\n\n.thumb.broken { opacity: .35; }\n.imgSave { min-height: 22px; padding: 0 5px; line-height: 1; }\n#zoomPreview {\n  position: fixed; z-index: 1000; pointer-events: none; background: #fff;\n  border: 1px solid #666; box-shadow: 0 6px 24px #0006; object-fit: contain;\n  max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);\n}\n#zoomPreview[hidden] { display: none; }\n\n\n/* Inline per-row event editor */\n.textCellWrap { display: flex; align-items: flex-start; gap: 5px; min-width: 180px; }\n.rowEditBtn { flex: 0 0 auto; min-height: 21px; padding: 1px 5px; font-size: 10px; }\n.textCellWrap .cellClamp { flex: 1 1 auto; min-width: 0; }\n.rowEditor { flex: 1 1 100%; min-width: 220px; }\n.rowEditArea { box-sizing: border-box; width: 100%; min-height: 190px; height: 220px; margin: 0; resize: vertical; white-space: pre-wrap; font: 11px/1.4 Consolas, monospace; }\n.rowEditActions { display: flex; justify-content: flex-end; gap: 5px; margin-top: 4px; }\n.rowEditActions button { min-height: 22px; padding: 1px 7px; font-size: 11px; }\n\n\n/* Persistent table-column controls */\nthead th { position: sticky; user-select: none; }\nthead th .columnResizeHandle { position: absolute; top: 0; right: -3px; width: 7px; height: 100%; cursor: col-resize; z-index: 3; }\nthead th .columnResizeHandle:hover { background: rgba(80, 140, 210, .35); }\n#columnMenu { position: fixed; z-index: 10000; min-width: 190px; max-height: 75vh; overflow: auto; padding: 7px 10px; background: #fff; color: #222; border: 1px solid #888; box-shadow: 0 3px 12px rgba(0,0,0,.25); font: 12px Arial, sans-serif; }\n#columnMenu[hidden] { display: none; }\n#columnMenu label { display: flex; align-items: center; gap: 7px; padding: 3px 1px; white-space: nowrap; cursor: pointer; }\n#columnMenu .columnMenuHint { color: #666; border-top: 1px solid #ddd; margin-top: 5px; padding-top: 6px; font-size: 10px; }\n\n/* Multiple offline-captured images stay together in their event row. */\n.thumbGallery { display:flex; align-items:flex-start; flex-wrap:wrap; gap:4px; max-width:420px; }\n.thumbGallery .thumbWrap { flex:0 0 auto; }\n\n/* Search hits */\nmark.hit { background: #00ff00; color: #000; padding: 0; border-radius: 2px; }\ntbody tr.nonhit td { opacity: .5; }\ntbody tr.nonhit:hover td { opacity: .85; }\n.hitNav { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }\n.hitNav button { min-width: 28px; padding: 0 6px; }\n#hitStatus { min-width: 44px; color: #555; font-size: 11px; white-space: nowrap; }\n.searchInFirst { margin-top: 0; }\n\n/* Batched list */\n#dispBatch { width: 64px; }\n.batchLabel { color: #666; font-size: 11px; }\n.moreFooter { padding: 8px 10px; color: #555; font-size: 12px; background: #f6f6f6; border-top: 1px solid #ddd; }\n.moreFooter[hidden] { display: none; }\n.linkBtn { background: none; border: 0; padding: 0; min-height: 0; color: #2676b9; text-decoration: underline; cursor: pointer; font: inherit; }\n.linkBtn:disabled { color: #888; cursor: default; text-decoration: none; }\n\n/* Incoming-event display preference */\n.incomingOption { display:inline-flex; align-items:center; gap:4px; flex-shrink:0; color:#555; font-size:11px; white-space:nowrap; }\n.incomingOption input { flex:0 0 auto; margin:0; }\n\n  [hidden] { display:none !important; }\n  .go-time-target td { background:#fff2b3 !important; border-top:2px solid #d28b00; border-bottom:2px solid #d28b00; }\n  .go-time-target td:first-child { border-left:3px solid #d28b00; }\n  .go-time-target td:last-child { border-right:3px solid #d28b00; }\n\n  .filterbar {\n    display: flex;\n    flex-direction: column;\n    gap: 6px;\n    width: 100%;\n    padding: 7px 9px;\n    background: #fafafa;\n    border-bottom: 1px solid #ddd;\n  }\n\n  .searchToolbar,\n  .timeToolbar {\n    display: flex;\n    align-items: center;\n    flex-wrap: nowrap;\n    gap: 6px;\n    overflow-x: auto;\n    white-space: nowrap;\n  }\n\n  .searchToolbar #searchInput {\n    flex: 1 1 auto;\n    min-width: 180px;\n  }\n\n  .searchToolbar select,\n  .searchToolbar button,\n  .timeToolbar input,\n  .timeToolbar button {\n    flex-shrink: 0;\n    min-height: 28px;\n    box-sizing: border-box;\n  }\n\n  .timeToolbar input[type=\"text\"] {\n    width: 150px;\n    flex-shrink: 0;\n  }\n\n  .timeToolbar label {\n    font-weight: 600;\n    white-space: nowrap;\n  }\n\n  #goTimeStatus {\n    min-width: 100px;\n    color: #666;\n    font-size: 12px;\n  }\n\n  #countLabel {\n    color: #666;\n    white-space: nowrap;\n    font-size: 11px;\n    margin-left: 4px;\n  }\n\n.toolbar,.searchToolbar,.timeToolbar{flex-wrap:wrap!important;justify-content:flex-start!important}.toolbar div{flex-wrap:wrap}");
win.document.adoptedStyleSheets = [sheet];

let shown = false;                       // start hidden
frame.style.width = '100vw';             // full screen when shown
frame.style.display = 'none';
const toggle = () => {
  shown = !shown;
  frame.style.display = shown ? '' : 'none';
  (shown ? win : window).focus();
};
const hotkey = e => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
  if (e.code !== 'Digit7' && e.code !== 'Numpad7') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!e.repeat) toggle();
};
window.addEventListener('keydown', hotkey, true);
win.addEventListener('keydown', hotkey, true);
window.__eeUserscript = { toggle };

if (read('eventExplorer.config') === undefined) store.setItem(PREFIX + 'eventExplorer.config', JSON.stringify(DEFAULT_CONFIG));

// ---- content.js ----
(function (chrome) {
(() => {
  if (window.__eventExplorerInstalled) return;
  window.__eventExplorerInstalled = true;

  let rules = [];
  let account = "";
  let messageFilters = [];   // parsed `msg:` lines; empty = page message logging is off
  let urlSettings = { enabled: true, showPrompt: true, blockNavigation: false, inPageSelectionEnabled: true };
  let keywordPrompts = {};
  const URL_SETTINGS_KEY = "eventExplorer.urlSettings";
  const KEYWORD_PROMPTS_KEY = "eventExplorer.keywordPrompts";
  const MAX_TEXT = 2000;
  const MAX_HTML = 4000;
  const MAX_DATA_URL = 2000; // inline data: images larger than this are not logged


  // Ctrl+9 ancestor picker. Text budget is cumulative across the complete list.
  const ANCESTOR_TEXT_BUDGET = 2000;
  let lastPointer = { x: 0, y: 0, seen: false };
  let ancestorPickerHost = null;
  let ancestorPickerShadow = null;
  let ancestorPickerRows = [];

  document.addEventListener("pointermove", event => {
    lastPointer = { x: event.clientX, y: event.clientY, seen: true };
  }, true);

  function normalizeAncestorText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function buildElementSelector(element) {
    if (!(element instanceof Element)) return "";
    const parts = [];
    let node = element;
    while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 8) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += `#${CSS.escape(node.id)}`;
        parts.unshift(part);
        break;
      }
      const classes = typeof node.className === "string"
        ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 3)
        : [];
      if (classes.length) part += classes.map(name => `.${CSS.escape(name)}`).join("");
      const parent = node.parentElement;
      if (parent) {
        const sameTag = [...parent.children].filter(child => child.tagName === node.tagName);
        if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      const candidate = parts.join(" > ");
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch (_) {}
      node = parent;
    }
    return parts.join(" > ");
  }

  function collectAncestorRows(startElement) {
    const rows = [];
    let total = 0;
    let node = startElement instanceof Element ? startElement : null;
    let depth = 0;
    const groupId = (globalThis.crypto?.randomUUID?.() || `dom-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    while (node && node !== document.documentElement && node !== document.body) {
      const text = normalizeAncestorText(node.innerText || node.textContent || "");
      // Exclude the next ancestor entirely if it would exceed the shared budget.
      if (total + text.length > ANCESTOR_TEXT_BUDGET) break;
      rows.push({
        depth,
        groupId,
        selector: buildElementSelector(node),
        relativeSelector: depth === 0 ? ":scope" : "",
        tagName: node.tagName.toLowerCase(),
        idAttribute: node.id || "",
        className: typeof node.className === "string" ? node.className : "",
        text
      });
      total += text.length;
      depth++;
      node = node.parentElement;
    }
    return { rows, total };
  }

  function closeAncestorPicker() {
    if (ancestorPickerHost) ancestorPickerHost.remove();
    ancestorPickerHost = null;
    ancestorPickerShadow = null;
    ancestorPickerRows = [];
  }

  function openAncestorPicker() {
    if (!lastPointer.seen) return;
    const target = document.elementFromPoint(lastPointer.x, lastPointer.y);
    if (!(target instanceof Element)) return;
    const result = collectAncestorRows(target);
    if (!result.rows.length) return;
    closeAncestorPicker();
    ancestorPickerRows = result.rows;

    ancestorPickerHost = document.createElement("div");
    ancestorPickerHost.id = "event-explorer-ancestor-picker-host";
    ancestorPickerHost.style.cssText = "all:initial;position:fixed;z-index:2147483647;inset:0;pointer-events:none;";
    ancestorPickerShadow = ancestorPickerHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      *{box-sizing:border-box} .panel{pointer-events:auto;position:fixed;right:18px;top:18px;width:min(520px,calc(100vw - 36px));max-height:min(78vh,720px);display:flex;flex-direction:column;background:#fff;color:#202124;border:1px solid #bbb;border-radius:10px;box-shadow:0 8px 32px #0005;font:13px/1.4 Arial,sans-serif;overflow:hidden}
      .head,.foot{padding:10px 12px;background:#f6f7f8;display:flex;align-items:center;gap:8px}.head{justify-content:space-between;border-bottom:1px solid #ddd}.foot{border-top:1px solid #ddd;justify-content:space-between}.title{font-weight:700;font-size:14px}.meta{color:#666;font-size:11px}.list{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:7px}.item{border:1px solid #ddd;border-radius:7px;padding:8px}.line{display:flex;align-items:center;gap:8px}.line input{margin:0}.tag{font-weight:700;overflow-wrap:anywhere}.depth{color:#777;font-size:11px}.preview{margin:6px 0 0 24px;color:#444;white-space:pre-wrap;overflow-wrap:anywhere;max-height:54px;overflow:auto}.btn{border:1px solid #bbb;border-radius:6px;background:#fff;padding:6px 10px;cursor:pointer;color:#222}.primary{background:#1769d2;color:#fff;border-color:#1769d2}.btn:disabled{opacity:.45;cursor:default}.close{font-size:18px;line-height:1;padding:2px 8px}.status{font-size:11px;color:#555;min-height:15px}
    `;
    const panel = document.createElement("section");
    panel.className = "panel";
    panel.innerHTML = `
      <div class="head"><div><div class="title">DOM ancestor picker</div><div class="meta">Ctrl+9 · cumulative text budget: ${ANCESTOR_TEXT_BUDGET.toLocaleString()} characters · ${result.total} used</div></div><button class="btn close" data-action="close" title="Close">×</button></div>
      <div class="list" id="ancestorList"></div>
      <div class="foot"><div><div class="meta" id="selectionCount">0 selected</div><div class="status" id="saveStatus" role="status"></div></div><div><button class="btn" data-action="clear">Clear</button> <button class="btn primary" data-action="save" disabled>Add selected to IndexedDB</button></div></div>`;
    ancestorPickerShadow.append(style, panel);
    const list = panel.querySelector("#ancestorList");
    result.rows.forEach((row, index) => {
      const item = document.createElement("div");
      item.className = "item";
      const line = document.createElement("label");
      line.className = "line";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.index = String(index);
      const name = document.createElement("span");
      name.className = "tag";
      name.textContent = `${index + 1}. <${row.tagName}>${row.idAttribute ? "#" + row.idAttribute : ""}${row.className ? "." + row.className.trim().split(/\s+/).join(".") : ""}`;
      const depth = document.createElement("span");
      depth.className = "depth";
      depth.textContent = index === 0 ? "current element" : `${row.depth} parent level(s)`;
      line.append(checkbox, name, depth);
      const preview = document.createElement("div");
      preview.className = "preview";
      preview.textContent = row.text || "(empty text)";
      item.append(line, preview);
      list.append(item);
    });

    const updateSelection = () => {
      const selected = panel.querySelectorAll('input[type="checkbox"]:checked').length;
      panel.querySelector("#selectionCount").textContent = `${selected} selected`;
      panel.querySelector('[data-action="save"]').disabled = selected === 0;
    };
    list.addEventListener("change", updateSelection);
    panel.addEventListener("click", async event => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "close") { closeAncestorPicker(); return; }
      if (action === "clear") {
        panel.querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = false; });
        updateSelection();
        return;
      }
      if (action === "save") {
        const indexes = [...panel.querySelectorAll('input[type="checkbox"]:checked')].map(input => Number(input.dataset.index));
        const records = indexes.map(index => ({ ...ancestorPickerRows[index], pageUrl: location.href, pageTitle: document.title }));
        button.disabled = true;
        panel.querySelector("#saveStatus").textContent = "Saving…";
        try {
          const response = await chrome.runtime.sendMessage({ type: "EVENT_EXPLORER_INDEX_ANCESTORS", records });
          if (!response?.ok) throw new Error(response?.error || "IndexedDB save failed.");
          panel.querySelector("#saveStatus").textContent = `Saved ${response.added} record(s) to IndexedDB.`;
          panel.querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = false; });
          updateSelection();
        } catch (error) {
          panel.querySelector("#saveStatus").textContent = `Save failed: ${error.message}`;
          button.disabled = false;
        }
      }
    });
    document.documentElement.append(ancestorPickerHost);
  }

  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey && event.code === "Digit9")) return;
    const active = document.activeElement;
    if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
    event.preventDefault();
    event.stopPropagation();
    openAncestorPicker();
  }, true);

  function parseConfig(source) {
    const parsed = [];
    let configuredAccount = "";
    const configuredMessageFilters = [];
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) return;

      const match = line.match(/^([a-z][a-z0-9_-]*)\s*:\s*(.+)$/i);
      if (!match) {
        errors.push({ line: index + 1, message: "Expected directive: name: value" });
        return;
      }

      const directive = match[1].toLowerCase();
      const value = match[2].trim();

      if (directive === "thisaccount") {
        if (configuredAccount) {
          errors.push({ line: index + 1, message: "Only one thisaccount directive is allowed" });
        } else {
          configuredAccount = value;
        }
        return;
      }

      if (directive === "msg") {
        // msg: patt1 "two words" /re/i +required !excluded   (see msgpatterns.js); `msg: message` or `msg: *` = everything
        const { filter, errors: patternErrors } = EEMsgPatterns.parseValue(value);
        patternErrors.forEach(message => errors.push({ line: index + 1, message }));
        if (filter.all || filter.any.length || filter.must.length) {
          configuredMessageFilters.push(filter);
        } else if (!patternErrors.length) {
          errors.push({ line: index + 1, message: "msg: needs at least one pattern (use * to accept everything)" });
        }
        return;
      }

      if (directive !== "logdiv") {
        errors.push({ line: index + 1, message: `Unknown directive "${directive}"` });
        return;
      }

      // Grammar: logdiv: [autotest1|autotest2] <selector> [maxText] [urlfilter: terms...] [attr: ...]
      // urlfliter is accepted as a backwards-compatible spelling of urlfilter.
      const attrMatch = value.match(/\s+attr\s*:\s*/i);
      const beforeAttr = (attrMatch ? value.slice(0, attrMatch.index) : value).trim();
      const urlMatch = beforeAttr.match(/\s+urlf(?:ilter|liter)\s*:\s*(.*)$/i);
      const selectorSpec = (urlMatch ? beforeAttr.slice(0, urlMatch.index) : beforeAttr).trim();
      const urlTerms = urlMatch ? urlMatch[1].trim().split(/\s+/).filter(Boolean) : [];
      const urlFilterAll = urlTerms.includes("*");
      const urlFilters = urlFilterAll ? [] : urlTerms.map(term => term.toLowerCase());
      let selector = selectorSpec;
      let nearestMax = 0;
      let chainText = false;   // autotest2: text = clicked element + its ancestors, joined with "--"
      const autoMatch = selectorSpec.match(/^autotest([12])\s+(.+?)\s+(\d+)$/i);
      if (autoMatch) {
        chainText = autoMatch[1] === "2";
        selector = autoMatch[2].trim();
        nearestMax = Number(autoMatch[3]);
      }
      const rule = {
        directive,
        selector,
        nearestMax,
        chainText,
        urlFilters,
        urlFilterAll,
        line: index + 1,
        idMacroPaths: [],
        lastingTimeoutMs: 0,
        imageSelector: "",
        logImage: false,
        autoImages: false,
        textTemplate: ""
      };

      if (!selector) {
        errors.push({ line: index + 1, message: "logdiv requires a CSS selector" });
        return;
      }

      if (attrMatch) {
        const attrText = value.slice(attrMatch.index + attrMatch[0].length);
        for (const rawPart of attrText.split(";")) {
          const part = rawPart.trim();
          const excludeMatch = part.match(/^exclude\s+(.+)$/i);
          if (excludeMatch) {
            const sel = excludeMatch[1].trim();
            try { document.querySelector(sel); }
            catch (e) { errors.push({ line: index + 1, message: `Invalid exclude selector: ${sel}` }); return; }
            rule.exclude = rule.exclude ? `${rule.exclude}, ${sel}` : sel;
            continue;
          }
          if (!part) continue;

          if (/^auto$/i.test(part)) {
            rule.autoImages = true;
            rule.logImage = true;
            continue;
          }

        if (/^log_image$/i.test(part)) {
          rule.logImage = true;
          continue;
        }


        if (0) {
        const logImageMatch = part.match(/^log_image(?:\s*:\s*|\s+(.+))?$/i);
        if (logImageMatch) {
          rule.logImage = true;
          const optionalSelector = (logImageMatch[1] || "").trim();
          if (optionalSelector) {
            try {
              document.querySelector(optionalSelector);
            } catch (error) {
              errors.push({ line: index + 1, message: `Invalid log_image selector: ${error.message}` });
              return;
            }
            rule.imageSelector = optionalSelector;
          }
          continue;
        }
        }


          const idMatch = part.match(/^id\s+(.+)$/i);
          if (idMatch) {
            const macroPattern = /\$([A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*(?:\[-?\d*:-?\d*\])?)/g;
            let macroMatch;
            while ((macroMatch = macroPattern.exec(idMatch[1])) !== null) {
              rule.idMacroPaths.push(macroMatch[1]);
            }
            if (!rule.idMacroPaths.length) {
              errors.push({ line: index + 1, message: 'attr: id requires one or more macros, e.g. id $account$target.id' });
              return;
            }
            continue;
          }

          // text <template>: evaluated by the Explorer at display time (so edits also re-style old rows);
          // accepted here only so it is not reported as an unknown attribute.
          const textMatch = part.match(/^text\s+(.+)$/i);
          if (textMatch) {
            rule.textTemplate = textMatch[1].trim();
            continue;
          }

          const imageMatch = part.match(/^image(?:\s*:\s*|\s+)(.+)$/i);
          if (imageMatch) {
            const imageSelector = imageMatch[1].trim();
            try {
              document.querySelector(imageSelector);
            } catch (error) {
              errors.push({ line: index + 1, message: `Invalid image selector: ${error.message}` });
              return;
            }
            rule.imageSelector = imageSelector;
            continue;
          }

          const timeoutMatch = part.match(/^lasting_timeout\s*:\s*(\d+)$/i);
          if (timeoutMatch) {
            const timeout = Number(timeoutMatch[1]);
            if (!Number.isSafeInteger(timeout)) {
              errors.push({ line: index + 1, message: "lasting_timeout must be a non-negative integer in milliseconds" });
              return;
            }
            rule.lastingTimeoutMs = timeout;
            continue;
          }

          errors.push({ line: index + 1, message: `Unknown logdiv attribute: ${part}` });
          return;
        }
      }

      if (rule.lastingTimeoutMs > 0 && !rule.idMacroPaths.length) {
        errors.push({ line: index + 1, message: "lasting_timeout requires attr: id with at least one macro" });
        return;
      }

      try {
        document.querySelector(selector);
        parsed.push(rule);
      } catch (error) {
        errors.push({ line: index + 1, message: `Invalid CSS selector: ${error.message}` });
      }
    });

    return {
      rules: parsed,
      account: configuredAccount,
      messageFilters: configuredMessageFilters,
      errors
    };
  }

  function applyConfig(source) {
    const result = parseConfig(source);
    rules = result.rules;
    account = result.account;
    messageFilters = result.messageFilters;
  }

  function resolveImageUrl(raw) {
    const value = String(raw || "").trim();
    if (!value) return "";
    if (/^data:/i.test(value)) return value.length <= MAX_DATA_URL ? value : "";
    if (/^blob:/i.test(value)) return ""; // blob URLs die with the page
    try { return new URL(value, location.href).href; } catch (_) { return ""; }
  }

  function imageUrlFromImg(img) {
    const candidates = [
      img.currentSrc, img.getAttribute("src"),
      img.getAttribute("data-src"), img.getAttribute("data-lazy-src"), img.getAttribute("data-original")
    ];
    const srcset = img.getAttribute("srcset") || img.getAttribute("data-srcset");
    if (srcset) candidates.push(srcset.split(",")[0].trim().split(/\s+/)[0]);
    const urls = candidates.map(resolveImageUrl).filter(Boolean);
    // Lazy-load placeholders are often tiny data: images; prefer a real URL.
    return urls.find(url => !/^data:/i.test(url)) || urls[0] || "";
  }

  function imageUrlFromElement(el) {
    if (el instanceof HTMLImageElement) return imageUrlFromImg(el);
    if (el instanceof HTMLVideoElement) return resolveImageUrl(el.getAttribute("poster"));
    if (typeof SVGImageElement !== "undefined" && el instanceof SVGImageElement) {
      return resolveImageUrl(el.getAttribute("href") || el.getAttribute("xlink:href"));
    }
    try {
      const bg = getComputedStyle(el).backgroundImage || "";
      const match = bg.match(/url\((['"]?)(.*?)\1\)/);
      return match ? resolveImageUrl(match[2]) : "";
    } catch (_) {
      return "";
    }
  }

  // Finds a thumbnail inside the clicked element. With an explicit selector the
  // first match wins; otherwise the largest rendered <img>/<video poster> wins,
  // then any CSS background-image.
  function findImageUrl(root, imageSelector) {
    try {
      if (imageSelector) {
        const list = [];
        if (root.matches(imageSelector)) list.push(root);
        list.push(...root.querySelectorAll(imageSelector));
        for (const el of list) {
          const url = imageUrlFromElement(el);
          if (url) return url;
        }
        return "";
      }

      const media = [];
      if (root instanceof HTMLImageElement || root instanceof HTMLVideoElement) media.push(root);
      media.push(...Array.from(root.querySelectorAll("img, video[poster]")).slice(0, 40));
      let best = "";
      let bestArea = -1;
      for (const el of media) {
        const url = imageUrlFromElement(el);
        if (!url) continue;
        const rect = el.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > bestArea) { best = url; bestArea = area; }
      }
      if (best) return best;

      const nodes = [root, ...Array.from(root.querySelectorAll("*")).slice(0, 80)];
      for (const el of nodes) {
        const url = imageUrlFromElement(el);
        if (url) return url;
      }
    } catch (_) {}
    return "";
  }

  // Collect every discoverable image URL within a matched logdiv. This deliberately
  // records URL candidates (including lazy-load attributes); the extension worker
  // fetches and persists the actual bytes for offline use.
  function collectAllImageUrls(root) {
    const urls = new Set();
    const nodes = [root, ...Array.from(root.querySelectorAll("*"))];
    for (const el of nodes) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) continue;
      const url = el instanceof HTMLImageElement ? imageUrlFromImg(el) : imageUrlFromElement(el);
      if (url) urls.add(url);
      // CSS permits multiple background layers, each with its own url(...).
      try {
        const bg = getComputedStyle(el).backgroundImage || "";
        const pattern = /url\((['"]?)(.*?)\1\)/g;
        let match;
        while ((match = pattern.exec(bg)) !== null) {
          const bgUrl = resolveImageUrl(match[2]);
          if (bgUrl) urls.add(bgUrl);
        }
      } catch (_) {}
    }
    return [...urls];
  }

  // autotest2: "<own text>--<parent text>--<grandparent text>--..." starting at the matched element.
  // Each level is the element's whole whitespace-collapsed innerText. Levels whose text equals the previous
  // level's text (wrapper divs) are skipped. Climbing stops before body, after CHAIN_MAX_DEPTH levels,
  // or before the total length would exceed `max` (the first level is always kept, trimmed to `max`).
  const CHAIN_DELIM = "--";
  const CHAIN_MAX_DEPTH = 30;
  function ancestorChainText(start, max) {
    const normalizedText = el => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const parts = [];
    let total = 0;
    let node = start;
    let depth = 0;
    while (node && node !== document.body && node !== document.documentElement && depth < CHAIN_MAX_DEPTH) {
      depth++;
      const text = normalizedText(node);
      if (text && text !== parts[parts.length - 1]) {
        if (!parts.length) {
          const first = text.slice(0, max);
          parts.push(first);
          total = first.length;
        } else {
          const added = CHAIN_DELIM.length + text.length;
          if (total + added > max) break;       // ancestors only get longer, so stop here
          parts.push(text);
          total += added;
        }
      }
      node = node.parentElement;
    }
    return parts.join(CHAIN_DELIM);
  }

  function nearestTextContainer(link, max) {
    const normalizedText = el => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    let best = link;
    let parent = link.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      if (normalizedText(parent).length > max) break;
      best = parent;
      parent = parent.parentElement;
    }
    return best;
  }

  // innerText of el, leaving out descendants that match the rule's exclude selector.
  function textWithout(el, exclude) {
    const hidden = exclude ? [...el.querySelectorAll(exclude)] : [];
    const saved = hidden.map(n => n.getAttribute("style"));
    try {
      hidden.forEach(n => n.style.setProperty("display", "none", "important"));
      return el.innerText || (hidden.length ? "" : el.textContent) || "";
    } finally {
      hidden.forEach((n, i) => saved[i] === null ? n.removeAttribute("style") : n.setAttribute("style", saved[i]));
    }
  }

  function describeElement(element, selector, imageSelector) {
    const matchedRule = rules.find(r => r.selector === selector);
  const logImage = Boolean(matchedRule && matchedRule.logImage);
    const text = textWithout(element, matchedRule && matchedRule.exclude)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);

    const described = {
      selector,
      tag: element.tagName || "",
      id: element.id || "",
      className: typeof element.className === "string" ? element.className : "",
      text,
      outerHTML: (element.outerHTML || "").slice(0, MAX_HTML)
    };
  if (logImage) {
    if (matchedRule.autoImages) {
      const imageUrls = collectAllImageUrls(element);
      if (imageUrls.length) {
        described.imageUrls = imageUrls;
        described.imageUrl = imageUrls[0];
      }
    } else {
      const imageUrl = findImageUrl(element, matchedRule.imageSelector);
      if (imageUrl) described.imageUrl = imageUrl;
    }
  }
    return described;
  }

  function findMatchingKeyword(url) {
  //findMatchingKeyword
    //if (!urlSettings.enabled || !urlSettings.blockNavigation|| !urlSettings.inPageSelectionEnabled || typeof url !== "string") return null;
 
    if (!urlSettings.enabled || (!urlSettings.blockNavigation&& !urlSettings.inPageSelectionEnabled) || typeof url !== "string") return null;
    const lowerUrl = url.toLowerCase();
    for (const [keyword, prompt] of Object.entries(keywordPrompts)) {
      if (keyword && lowerUrl.includes(keyword.toLowerCase())) return { keyword, prompt: String(prompt ?? "") };
    }
    return null;
  }

  function interceptLinkNavigation(event) {
    if (!urlSettings.inPageSelectionEnabled) return;
    
    console.log('[ee] content.js: interceptLinkNavigation() is called');
    if (event.defaultPrevented || (event.type === "click" && event.button !== 0) ||
        (event.type === "auxclick" && event.button !== 1)) return;

    let target = event.target;
    if (target && target.nodeType !== Node.ELEMENT_NODE) target = target.parentElement;
    if (!(target instanceof Element)) return;

    const link = target.closest("a[href], area[href]");
    if (!link || link.hasAttribute("download")) return;

    let destination;
    try { destination = new URL(link.href, location.href); } catch (_) { return; }
    if (destination.protocol !== "http:" && destination.protocol !== "https:") return;

    const match = findMatchingKeyword(destination.href);
    if (!match) console.log ('[ee] content.js: interceptLinkNavigation() findMatchingKeyword ret false');
    if (!match) return;

    // Stop the browser's default navigation synchronously, before asking the service worker.
    //if (urlSettings.blockNavigation) event.preventDefault();
    
    
    //this is the dirty logic that i wanted. 
    if (urlSettings.showPrompt) event.preventDefault();
    
    //this may control if : in a blocked site ,
    //event.stopImmediatePropagation();

    const opensNewTab = event.type === "auxclick" || event.button === 1 ||
      event.ctrlKey || event.metaKey || event.shiftKey ||
      (link.target && link.target.toLowerCase() !== "_self");

    chrome.runtime.sendMessage({
      type: "EVENT_EXPLORER_BLOCKED_LINK",
      url: destination.href,
      keyword: match.keyword,
      prompt: match.prompt,
      openInNewTab: !!opensNewTab
    }).catch(error => console.warn("Event Explorer: could not open link confirmation:", error));
  }

  // Capture ordinary clicks, keyboard-activated clicks, and middle-clicks.
  document.addEventListener("click", interceptLinkNavigation, true);
  document.addEventListener("auxclick", interceptLinkNavigation, true);

  document.addEventListener("click", event => {
    if (!rules.length) return;

    let target = event.target;
    if (target && target.nodeType !== Node.ELEMENT_NODE) {
      target = target.parentElement;
    }
    if (!(target instanceof Element)) return;

    for (const rule of rules) {
      let matched = null;
      try {
        matched = target.closest(rule.selector);
      } catch (_) {
        continue;
      }
      if (!matched) continue;
      const currentUrl = location.href.toLowerCase();
      if (!rule.urlFilterAll && rule.urlFilters.length && !rule.urlFilters.some(term => currentUrl.includes(term))) continue;

      const container = rule.nearestMax && !rule.chainText ? nearestTextContainer(matched, rule.nearestMax) : matched;
      const details = describeElement(container, rule.selector, rule.imageSelector);
      if (rule.nearestMax) {
        if (rule.chainText) details.text = ancestorChainText(matched, rule.nearestMax);
        else if (details.text.length > rule.nearestMax) details.text = details.text.slice(0, rule.nearestMax);
        details.linkText = (matched.innerText || matched.textContent || "").replace(/\s+/g, " ").trim().slice(0, 500);
        details.href = matched.href || matched.getAttribute("href") || "";
      }
      chrome.runtime.sendMessage({
        type: "EVENT_EXPLORER_ADD_EVENT",
        event: {
          account,
          source: "DOM",
          type: "click",
          directive: rule.directive,
          selector: rule.selector,
          target: details,
          pageUrl: location.href,
          pageTitle: document.title
        },
        dedup: {
          ruleKey: `${rule.selector}|${rule.idMacroPaths.join("|")}`,
          macroPaths: rule.idMacroPaths,
          lastingTimeoutMs: rule.lastingTimeoutMs
        }
      }).catch(() => {});
    }
  }, true);


  // Keep message-event logging useful while avoiding storage of obvious credentials.
  function sanitizeMessageValue(value, depth = 0) {
    if (depth > 4) return "[depth-limit]";
    if (value === null || typeof value === "boolean" || typeof value === "number") return value;
    if (typeof value === "string") {
      return value
        .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
        .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[JWT REDACTED]")
        .replace(/([?&](?:access_token|id_token|token|auth|code)=)[^&#\s]+/gi, "$1[REDACTED]")
        .slice(0, 1000);
    }
    if (Array.isArray(value)) {
      return value.slice(0, 20).map(item => sanitizeMessageValue(item, depth + 1));
    }
    if (typeof value === "object") {
      const output = {};
      for (const [key, item] of Object.entries(value).slice(0, 40)) {
        if (/(?:token|authorization|cookie|password|secret|credential)/i.test(key)) {
          output[key] = "[REDACTED]";
        } else {
          output[key] = sanitizeMessageValue(item, depth + 1);
        }
      }
      return output;
    }
    return String(value).slice(0, 300);
  }

  function describeMessageData(data) {
    if (typeof data === "string") {
      const trimmed = data.trim();
      if ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
          (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
        try { return sanitizeMessageValue(JSON.parse(trimmed)); } catch (_) {}
      }
      return sanitizeMessageValue(data);
    }
    try {
      return sanitizeMessageValue(data);
    } catch (_) {
      return "[unavailable message data]";
    }
  }

  // The listener is always installed, but only records events when a `msg:` line accepts the message
  // is present in the Event Explorer configuration.
  window.addEventListener("message", event => {
    if (!messageFilters.length) return;

    const safeData = describeMessageData(event.data);
    let dataPreview;
    try { dataPreview = JSON.stringify(safeData); }
    catch (_) { dataPreview = String(safeData); }
    if (!EEMsgPatterns.accepts(messageFilters, `${event.origin || ""} ${dataPreview}`)) return;

    chrome.runtime.sendMessage({
      type: "EVENT_EXPLORER_ADD_EVENT",
      event: {
        account,
        source: "MSG",
        type: "message",
        selector: "",
        pageUrl: location.href,
        pageTitle: document.title,
        message: {
          origin: String(event.origin || ""),
          data: safeData
        },
        target: {
          tag: "MESSAGE",
          id: "",
          className: "",
          text: `origin=${String(event.origin || "")}; data=${String(dataPreview).slice(0, 2000)}`
        }
      }
    }).catch(() => {});
  }, false);

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "EVENT_EXPLORER_CONFIG_UPDATE") {
      applyConfig(message.config);
    }
  });

  chrome.storage.local.get([
    "eventExplorer.config", URL_SETTINGS_KEY, KEYWORD_PROMPTS_KEY
  ]).then(data => {
    applyConfig(data["eventExplorer.config"] || "");
    urlSettings = { ...urlSettings, ...(data[URL_SETTINGS_KEY] || {}) };
    if (data[KEYWORD_PROMPTS_KEY] && typeof data[KEYWORD_PROMPTS_KEY] === "object" && !Array.isArray(data[KEYWORD_PROMPTS_KEY])) {
      keywordPrompts = data[KEYWORD_PROMPTS_KEY];
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[URL_SETTINGS_KEY]) {
      urlSettings = { ...urlSettings, ...(changes[URL_SETTINGS_KEY].newValue || {}) };
    }
    if (changes[KEYWORD_PROMPTS_KEY]) {
      const next = changes[KEYWORD_PROMPTS_KEY].newValue;
      keywordPrompts = next && typeof next === "object" && !Array.isArray(next) ? next : {};
    }
  });
})();
})(makeChrome(pageListeners, backgroundListeners));

// ---- explorer.js ----
(function (window, document, chrome) {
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
})(win, doc, makeChrome([], backgroundListeners));
})();
