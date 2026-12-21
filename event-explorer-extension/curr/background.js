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
