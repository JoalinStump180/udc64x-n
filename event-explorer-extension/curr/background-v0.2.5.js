const EVENTS_KEY = "eventExplorer.events";
const CONFIG_KEY = "eventExplorer.config";
const MAX_EVENTS = 1500;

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
 const firstThreeActive = Boolean(
        URL_KEYWORD_SETTINGS.enabled &&
        URL_KEYWORD_SETTINGS.showPrompt &&
        URL_KEYWORD_SETTINGS.blockNavigation
      );

      if (
        !/^https?:\/\//i.test(url) ||
        !URL_KEYWORD_SETTINGS.enabled ||
        !URL_KEYWORD_SETTINGS.showPrompt ||
        (!firstThreeActive && !URL_KEYWORD_SETTINGS.inPageSelectionEnabled)
      ) {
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

    if (message.type === "EVENT_EXPLORER_GET_STATE") {
      const data = await chrome.storage.local.get([CONFIG_KEY, EVENTS_KEY]);
      sendResponse({ config: data[CONFIG_KEY] || "", events: Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [] });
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
      const data = await chrome.storage.local.get(EVENTS_KEY);
      const events = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];
      const event = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(), tabId: sender.tab?.id ?? null,
        pageUrl: sender.tab?.url || message.event?.pageUrl || "", ...message.event
      };
      events.push(event);
      if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
      await chrome.storage.local.set({ [EVENTS_KEY]: events });
      sendResponse({ ok: true, event }); return;
    }
    if (message.type === "EVENT_EXPLORER_IMPORT_EVENTS") {
      const incoming = Array.isArray(message.events) ? message.events : [];
      const data = await chrome.storage.local.get(EVENTS_KEY);
      const existing = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];
      const identity = event => event?.id != null
        ? `${String(event.account || "")}::id::${String(event.id)}`
        : `${String(event.account || "")}::fallback::${[event?.timestamp, event?.source, event?.type, event?.selector, event?.pageUrl, event?.target?.text].map(v => String(v ?? "")).join("|")}`;
      const seen = new Set(existing.map(identity));
      let added = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const event = { ...raw };
        if (!event.account && message.importAccount) event.account = String(message.importAccount);
        const key = identity(event);
        if (seen.has(key)) continue;
        seen.add(key); existing.push(event); added++;
      }
      if (existing.length > MAX_EVENTS) existing.splice(0, existing.length - MAX_EVENTS);
      await chrome.storage.local.set({ [EVENTS_KEY]: existing });
      sendResponse({ ok: true, added, skipped: incoming.length - added, total: existing.length }); return;
    }
    if (message.type === "EVENT_EXPLORER_CLEAR_EVENTS") {
      await chrome.storage.local.set({ [EVENTS_KEY]: [] });
      sendResponse({ ok: true }); return;
    }
  })().catch(error => sendResponse({ ok: false, error: String(error) }));
  return true;
});

