from pathlib import Path
p=Path('/mnt/data/ee-work/background.js')
s=p.read_text(encoding='utf-8')
needle='    if (message.type === "EVENT_EXPLORER_CLEAR_EVENTS") {'
handler=r'''    if (message.type === "EVENT_EXPLORER_UPDATE_EVENT") {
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
          events[index] = event;
          await chrome.storage.local.set({ [key]: events });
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

'''
if needle not in s: raise SystemExit('background insertion point missing')
s=s.replace(needle,handler+needle,1)
p.write_text(s,encoding='utf-8')

p=Path('/mnt/data/ee-work/explorer.js')
s=p.read_text(encoding='utf-8')
# Add editor helpers before render
needle='function render() {'
helpers=r'''const EDITABLE_FIELDS = ["type", "selector", "pageUrl", "pageTitle", "timestamp", "localTimestamp", "tabId", "target.text", "target.selector", "target.tag"];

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
    try {
      const result = await send("EVENT_EXPLORER_UPDATE_EVENT", {
        id: event.id, account: event.account || "", timestamp: event.timestamp || "", patch
      });
      if (!result?.ok) throw new Error(result?.error || "Save failed.");
      const updated = result.record || {};
      Object.assign(event, updated);
      if (patch.target) event.target = { ...(event.target || {}), ...patch.target };
      if (patch.selector !== undefined) event.selector = patch.selector;
      if (patch.type !== undefined) event.type = patch.type;
      if (patch.pageUrl !== undefined) event.pageUrl = patch.pageUrl;
      if (patch.pageTitle !== undefined) event.pageTitle = patch.pageTitle;
      if (patch.timestamp !== undefined) event.timestamp = patch.timestamp;
      if (patch.localTimestamp !== undefined) event.localTimestamp = patch.localTimestamp;
      if (patch.tabId !== undefined) event.tabId = patch.tabId;
      display.textContent = eventDisplayText(event);
      display.title = display.textContent;
      area.value = eventEditText(event);
      editor.hidden = true; display.hidden = false; editBtn.hidden = false;
      if (selectedId === event.id) detailsEl.textContent = formatEventDetails(event);
      statusEl.textContent = "Event updated.";
    } catch (error) {
      statusEl.textContent = `Save failed: ${error.message}`;
    } finally {
      save.disabled = cancel.disabled = false;
    }
  }));
}

'''
if needle not in s: raise SystemExit('render insertion point missing')
s=s.replace(needle,helpers+needle,1)
old='''      if (i === 11) {                              // Text column
        const box = document.createElement("div");
        box.className = "cellClamp";
        box.textContent = value;
        td.appendChild(box);
      } else {'''
new='''      if (i === 11) {                              // Text column + row-local editor
        makeRowEditor(event, td, tr);
      } else {'''
if old not in s: raise SystemExit('text cell render block missing')
s=s.replace(old,new,1)
p.write_text(s,encoding='utf-8')

p=Path('/mnt/data/ee-work/explorer.css')
s=p.read_text(encoding='utf-8')
s += r'''

/* Inline per-row event editor */
.textCellWrap { display: flex; align-items: flex-start; gap: 5px; min-width: 180px; }
.rowEditBtn { flex: 0 0 auto; min-height: 21px; padding: 1px 5px; font-size: 10px; }
.textCellWrap .cellClamp { flex: 1 1 auto; min-width: 0; }
.rowEditor { flex: 1 1 100%; min-width: 220px; }
.rowEditArea { box-sizing: border-box; width: 100%; min-height: 190px; height: 220px; margin: 0; resize: vertical; white-space: pre-wrap; font: 11px/1.4 Consolas, monospace; }
.rowEditActions { display: flex; justify-content: flex-end; gap: 5px; margin-top: 4px; }
.rowEditActions button { min-height: 22px; padding: 1px 7px; font-size: 11px; }
'''
p.write_text(s,encoding='utf-8')
