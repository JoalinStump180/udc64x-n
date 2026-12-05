const EVENTS_KEY = "eventExplorer.events";
const CONFIG_KEY = "eventExplorer.config";
const MAX_EVENTS = 1500;

chrome.runtime.onInstalled.addListener(async () => {
  const saved = await chrome.storage.local.get([CONFIG_KEY, EVENTS_KEY]);
  if (saved[CONFIG_KEY] === undefined) {
    await chrome.storage.local.set({
      [CONFIG_KEY]: "thisaccount: chrome-154\nlogdiv: ytd-account-item-renderer\n"
    });
  }
  if (!Array.isArray(saved[EVENTS_KEY])) {
    await chrome.storage.local.set({ [EVENTS_KEY]: [] });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "EVENT_EXPLORER_GET_STATE") {
      const data = await chrome.storage.local.get([CONFIG_KEY, EVENTS_KEY]);
      sendResponse({
        config: data[CONFIG_KEY] || "",
        events: Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : []
      });
      return;
    }

    if (message.type === "EVENT_EXPLORER_SET_CONFIG") {
      const config = String(message.config || "");
      await chrome.storage.local.set({ [CONFIG_KEY]: config });

      const tabs = await chrome.tabs.query({});
      await Promise.all(tabs.map(async tab => {
        if (!tab.id || !tab.url || !/^https?:/.test(tab.url)) return;
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: "EVENT_EXPLORER_CONFIG_UPDATE",
            config
          });
        } catch (_) {}
      }));

      sendResponse({ ok: true });
      return;
    }

    if (message.type === "EVENT_EXPLORER_ADD_EVENT") {
      const data = await chrome.storage.local.get(EVENTS_KEY);
      const events = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];
      const event = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        tabId: sender.tab?.id ?? null,
        pageUrl: sender.tab?.url || message.event?.pageUrl || "",
        ...message.event
      };
      events.push(event);
      if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
      await chrome.storage.local.set({ [EVENTS_KEY]: events });
      sendResponse({ ok: true, event });
      return;
    }

    if (message.type === "EVENT_EXPLORER_IMPORT_EVENTS") {
      const incoming = Array.isArray(message.events) ? message.events : [];
      const data = await chrome.storage.local.get(EVENTS_KEY);
      const existing = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];

      const identity = event => {
        if (event?.id != null) {
          return `${String(event.account || "")}::id::${String(event.id)}`;
        }
        return `${String(event.account || "")}::fallback::${[
          event?.timestamp, event?.source, event?.type, event?.selector,
          event?.pageUrl, event?.target?.text
        ].map(v => String(v ?? "")).join("|")}`;
      };

      const seen = new Set(existing.map(identity));
      let added = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const event = { ...raw };
        if (!event.account && message.importAccount) {
          event.account = String(message.importAccount);
        }
        const key = identity(event);
        if (seen.has(key)) continue;
        seen.add(key);
        existing.push(event);
        added++;
      }

      if (existing.length > MAX_EVENTS) {
        existing.splice(0, existing.length - MAX_EVENTS);
      }
      await chrome.storage.local.set({ [EVENTS_KEY]: existing });
      sendResponse({
        ok: true,
        added,
        skipped: incoming.length - added,
        total: existing.length
      });
      return;
    }

    if (message.type === "EVENT_EXPLORER_CLEAR_EVENTS") {
      await chrome.storage.local.set({ [EVENTS_KEY]: [] });
      sendResponse({ ok: true });
      return;
    }
  })().catch(error => {
    sendResponse({ ok: false, error: String(error) });
  });

  return true;
});

chrome.action.onClicked.addListener(async tab => {
  if (tab?.windowId != null) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  }
});