importScripts("db.js");

// ---------------- Supabase sync layer ----------------
// Supabase is accessed only from the extension service worker. The content script
// sends its existing one-event messages to this worker; the worker normalizes and
// persists them locally, then upserts the affected rows remotely.
const SB_TABLE = "ai_chat_items";
const SB_QUEUE_KEY = "sbPendingOps";
const SB_PAGE_SIZE = 1000;
const sbReadCache = new Map();
let sbFlushPromise = null;

async function sbConfig() {
  const bag = await chrome.storage.local.get(["sbProjectUrl", "sbAnonKey"]);
  const url = String(bag.sbProjectUrl || "").trim().replace(/\/+$/, "");
  const anonKey = String(bag.sbAnonKey || "").trim();
  return url && anonKey ? { url, anonKey } : null;
}

async function sbSessionRaw() {
  return await chrome.storage.local.get([
    "sbAccessToken", "sbRefreshToken", "sbExpiresAt", "sbUser"
  ]);
}

async function sbSaveSession(data) {
  await chrome.storage.local.set({
    sbAccessToken: data.access_token,
    sbRefreshToken: data.refresh_token,
    sbExpiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    sbUser: data.user || null
  });
}

async function sbRefreshSession() {
  const cfg = await sbConfig();
  const old = await sbSessionRaw();
  if (!cfg || !old.sbRefreshToken) return null;
  const response = await fetch(cfg.url + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: old.sbRefreshToken })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    await chrome.storage.local.set({ sbLastError: "Session refresh failed: HTTP " + response.status + " " + detail.slice(0, 300) });
    return null;
  }
  const data = await response.json();
  await sbSaveSession(data);
  return { cfg, accessToken: data.access_token, user: data.user || old.sbUser };
}

async function sbSession() {
  const cfg = await sbConfig();
  if (!cfg) return null;
  let saved = await sbSessionRaw();
  if (!saved.sbAccessToken || !saved.sbUser || !saved.sbUser.id) return null;
  if (!saved.sbExpiresAt || Number(saved.sbExpiresAt) < Date.now() + 60000) {
    const refreshed = await sbRefreshSession();
    if (!refreshed) return null;
    return refreshed;
  }
  return { cfg, accessToken: saved.sbAccessToken, user: saved.sbUser };
}

async function sbRequest(path, options = {}, retry = true) {
  const session = await sbSession();
  if (!session) throw new Error("Supabase is not configured or signed in.");
  const headers = Object.assign({}, options.headers || {}, {
    apikey: session.cfg.anonKey,
    Authorization: "Bearer " + session.accessToken
  });
  const response = await fetch(session.cfg.url + path, Object.assign({}, options, { headers }));
  if (response.status === 401 && retry) {
    const refreshed = await sbRefreshSession();
    if (refreshed) return sbRequest(path, options, false);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const message = "Supabase HTTP " + response.status + ": " + detail.slice(0, 500);
    await chrome.storage.local.set({ sbLastError: message });
    throw new Error(message);
  }
  await chrome.storage.local.remove("sbLastError");
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch (_) { return text; }
}

function sbItem(kind, data) {
  if (!data) return null;
  let itemKey = "";
  if (kind === "conversation") itemKey = "c:" + String(data.convKey || "");
  else if (kind === "ask") itemKey = "a:" + String(data.recordKey || "");
  else if (kind === "answer") itemKey = "r:" + String(data.recordKey || "");
  else if (kind === "recycle") itemKey = "x:" + String(data.originKey || data.id || "") + ":" + String(data.deletedAt || data.ts || "");
  if (!itemKey || itemKey.endsWith(":")) return null;
  return {
    item_key: itemKey,
    kind,
    conv_key: String(data.convKey || ""),
    platform: String(data.platform || ""),
    conversation_id: String(data.conversationId || ""),
    ts: Number(data.ts || data.updatedAt || data.createdAt || data.deletedAt || Date.now()),
    data
  };
}

function sbInvalidateCache() {
  sbReadCache.clear();
}

async function sbDirectUpsert(rows) {
  if (!rows || !rows.length) return;
  const session = await sbSession();
  if (!session) throw new Error("Sign in to Supabase before syncing.");
  const payload = rows.map((row) => Object.assign({}, row, { owner_id: session.user.id }));
  await sbRequest("/rest/v1/" + SB_TABLE + "?on_conflict=owner_id,item_key", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify(payload)
  });
  sbInvalidateCache();
}

async function sbQueueUpsert(rows) {
  if (!rows || !rows.length) return { queued: 0, configured: false };
  if (!(await sbConfig())) return { queued: 0, configured: false }; // local-first until configured
  const bag = await chrome.storage.local.get(SB_QUEUE_KEY);
  const queue = Array.isArray(bag[SB_QUEUE_KEY]) ? bag[SB_QUEUE_KEY] : [];
  for (let i = 0; i < rows.length; i += 500) {
    queue.push({ op: "upsert", rows: rows.slice(i, i + 500) });
  }
  // Persist before network I/O so a suspended worker can resume from this queue.
  await chrome.storage.local.set({ [SB_QUEUE_KEY]: queue });
  void sbFlushQueue().catch(async (err) => {
    await chrome.storage.local.set({ sbLastError: String(err && err.message || err) });
  });
  return { queued: rows.length, configured: true };
}

async function sbQueueDelete(keys) {
  const unique = Array.from(new Set((keys || []).filter(Boolean).map(String)));
  if (!unique.length || !(await sbConfig())) return;
  const bag = await chrome.storage.local.get(SB_QUEUE_KEY);
  const queue = Array.isArray(bag[SB_QUEUE_KEY]) ? bag[SB_QUEUE_KEY] : [];
  for (let i = 0; i < unique.length; i += 100) queue.push({ op: "delete", keys: unique.slice(i, i + 100) });
  await chrome.storage.local.set({ [SB_QUEUE_KEY]: queue });
  sbFlushQueue().catch(() => {});
}

async function sbFlushQueue() {
  if (sbFlushPromise) return sbFlushPromise;
  sbFlushPromise = (async () => {
    if (!(await sbSession())) return { ok: false, reason: "not-signed-in" };
    let bag = await chrome.storage.local.get(SB_QUEUE_KEY);
    let queue = Array.isArray(bag[SB_QUEUE_KEY]) ? bag[SB_QUEUE_KEY] : [];
    while (queue.length) {
      const op = queue[0];
      try {
        if (op.op === "upsert") {
          await sbDirectUpsert(op.rows || []);
        } else if (op.op === "delete") {
          const session = await sbSession();
          for (const key of (op.keys || [])) {
            const query = "?owner_id=eq." + encodeURIComponent(session.user.id) +
              "&item_key=eq." + encodeURIComponent(String(key));
            await sbRequest("/rest/v1/" + SB_TABLE + query, { method: "DELETE" });
          }
          sbInvalidateCache();
        }
        queue.shift();
        await chrome.storage.local.set({ [SB_QUEUE_KEY]: queue });
      } catch (err) {
        await chrome.storage.local.set({ sbLastError: String(err && err.message || err) });
        break;
      }
    }
    return { ok: queue.length === 0, pending: queue.length };
  })().finally(() => { sbFlushPromise = null; });
  return sbFlushPromise;
}

async function sbFetchKind(kind, force = false) {
  const session = await sbSession();
  if (!session) return null;
  const cached = sbReadCache.get(kind);
  if (!force && cached && Date.now() - cached.at < 15000) return cached.rows;
  const all = [];
  for (let offset = 0; ; offset += SB_PAGE_SIZE) {
    const query = "?select=item_key,kind,conv_key,platform,conversation_id,ts,data" +
      "&owner_id=eq." + encodeURIComponent(session.user.id) +
      "&kind=eq." + encodeURIComponent(kind) +
      "&order=ts.asc&limit=" + SB_PAGE_SIZE + "&offset=" + offset;
    const page = await sbRequest("/rest/v1/" + SB_TABLE + query, { method: "GET" });
    const rows = Array.isArray(page) ? page : [];
    all.push(...rows);
    if (rows.length < SB_PAGE_SIZE) break;
  }
  sbReadCache.set(kind, { at: Date.now(), rows: all });
  return all;
}

async function sbGetOne(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(storeName, "readonly").objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function sbHydrateKind(kind, remoteRows) {
  const dataRows = (remoteRows || []).map((r) => r && r.data).filter(Boolean);
  if (kind === "conversation") {
    const out = [];
    for (const incoming of dataRows) {
      if (!incoming.convKey) continue;
      const existing = await findByConvKey(incoming.convKey);
      const merged = Object.assign({}, existing || {}, incoming);
      if (existing && existing.id != null) merged.id = existing.id;
      else delete merged.id; // let this browser assign its own local IndexedDB key
      await putRecord(merged);
      const saved = await findByConvKey(incoming.convKey);
      if (saved) out.push(saved);
    }
    return out.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  }
  const storeName = kind === "ask" ? ASK_STORE : kind === "answer" ? ANSWER_STORE : RECYCLE_STORE;
  const db = await openDb();
  const out = [];
  const recycleLocal = kind === "recycle" ? await getRecycle() : [];
  for (let i = 0; i < dataRows.length; i++) {
    const incoming = dataRows[i];
    const copy = Object.assign({}, incoming);
    if (kind === "recycle") {
      // Remote recycle keys are stable across devices; IndexedDB's numeric
      // auto-increment IDs are deliberately local to each browser.
      const remoteKey = (remoteRows[i] && remoteRows[i].item_key) || "";
      const existing = recycleLocal.find((row) => row.remoteKey === remoteKey || (sbItem("recycle", row) && sbItem("recycle", row).item_key === remoteKey));
      if (existing) {
        copy.id = existing.id;
      } else {
        delete copy.id;
      }
      if (remoteKey) copy.remoteKey = remoteKey;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        if (existing) {
          store.put(copy);
          tx.oncomplete = resolve;
        } else {
          const req = store.add(copy);
          req.onsuccess = () => { copy.id = req.result; };
          tx.oncomplete = () => {
            recycleLocal.push(copy);
            resolve();
          };
        }
        tx.onerror = () => reject(tx.error);
      });
    } else {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(copy);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }
    out.push(copy);
  }
  return out;
}

async function sbSyncEntities(convKey, askKeys = [], answerKeys = []) {
  const rows = [];
  const rec = await findByConvKey(convKey);
  if (rec) rows.push(sbItem("conversation", rec));
  for (const key of askKeys) {
    const row = await sbGetOne(ASK_STORE, key);
    if (row) rows.push(sbItem("ask", row));
  }
  for (const key of answerKeys) {
    const row = await sbGetOne(ANSWER_STORE, key);
    if (row) rows.push(sbItem("answer", row));
  }
  // Wait for durable queueing, not for the remote HTTP request to finish.
  return await sbQueueUpsert(rows);
}

async function sbConfigureAndLogin(payload) {
  const url = String(payload.url || "").trim().replace(/\/+$/, "");
  const anonKey = String(payload.anonKey || "").trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    return { ok: false, error: "Enter your project URL, e.g. https://your-project.supabase.co" };
  }
  if (!anonKey) return { ok: false, error: "Paste the Supabase publishable/anon key." };
  await chrome.storage.local.set({ sbProjectUrl: url, sbAnonKey: anonKey });
  const email = String(payload.email || "").trim();
  const password = String(payload.password || "");
  if (!email || !password) return { ok: true, configured: true, loggedIn: false };
  const response = await fetch(url + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    return { ok: false, error: "Sign-in failed (HTTP " + response.status + "): " + detail.slice(0, 300) };
  }
  const data = await response.json();
  await sbSaveSession(data);
  await chrome.storage.local.remove("sbLastError");
  sbInvalidateCache();
  sbFlushQueue().catch(() => {});
  return { ok: true, configured: true, loggedIn: true, email: data.user && data.user.email };
}

async function sbStatus() {
  const cfg = await sbConfig();
  const session = await sbSession();
  const bag = await chrome.storage.local.get([SB_QUEUE_KEY, "sbLastError"]);
  return {
    configured: !!cfg,
    loggedIn: !!session,
    email: session && session.user && session.user.email || "",
    pending: Array.isArray(bag[SB_QUEUE_KEY]) ? bag[SB_QUEUE_KEY].length : 0,
    error: bag.sbLastError || ""
  };
}

async function sbUploadLocal() {
  const session = await sbSession();
  if (!session) return { ok: false, error: "Configure Supabase and sign in first." };
  const records = await getAllRecords();
  const asks = await getAllAsks();
  const answers = await getAllAnswers();
  const recycle = await getRecycle();
  const rows = [
    ...records.map((r) => sbItem("conversation", r)),
    ...asks.map((r) => sbItem("ask", r)),
    ...answers.map((r) => sbItem("answer", r)),
    ...recycle.map((r) => sbItem("recycle", r))
  ].filter(Boolean);
  for (let i = 0; i < rows.length; i += 500) await sbDirectUpsert(rows.slice(i, i + 500));
  return { ok: true, conversations: records.length, asks: asks.length, answers: answers.length, recycle: recycle.length, total: rows.length };
}

try {
  chrome.alarms.create("supabase-retry-queue", { periodInMinutes: 1 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === "supabase-retry-queue") sbFlushQueue().catch(() => {});
  });
} catch (_) {}


function pad(n) {
  return String(n).padStart(2, "0");
}

function nowParts(d = new Date()) {
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  };
}

function stableUrl(platform, conversationId, href) {
  try {
    const u = new URL(href);
    u.hash = "";
    u.searchParams.delete("rid");
    u.searchParams.delete("ridx");
    return u.origin + u.pathname + (u.search ? u.search : "");
  } catch {
    return `${platform}:${conversationId}`;
  }
}

async function getAllRecords() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getAllAsks() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(ASK_STORE, "readonly").objectStore(ASK_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getAllAnswers() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(ANSWER_STORE, "readonly").objectStore(ANSWER_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function findByConvKey(convKey) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).index("byConv").get(convKey);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function putRecord(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    if (record.id != null) tx.objectStore(STORE).put(record);
    else tx.objectStore(STORE).add(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function refreshCache() {
  const all = await getAllRecords();
  const asks = await getAllAsks();
  let answers = [];
  try { answers = await getAllAnswers(); } catch (_) {}
  await chrome.storage.local.set({ recordsCache: all, asksCache: asks, answersCache: answers });
}

async function addAskOnce(row) {
  const recordKey = row.onMsg ? onMsgRecordKey(row.platform, row.conversationId, row.nonce || row.ts) : ((row.source === "seen" || row.source === "seen-dummy") ? seenAskRecordKey(row.platform, row.conversationId, row.ts, row.text, row.responseId) : askRecordKey(row.platform, row.conversationId, row.ts, row.text, row.responseId));
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ASK_STORE, "readwrite");
    const store = tx.objectStore(ASK_STORE);
    const getReq = store.get(recordKey);
    getReq.onsuccess = () => {
      const existing = getReq.result;
      if (existing) {
        const incoming = String(row.text || "");
        const dummy = existing.source === "seen-dummy" || existing.text === "(ask not logged)";
        if (dummy && incoming && incoming !== "(ask not logged)") {
          existing.text = incoming;
          existing.source = row.source || "seen";
          store.put(existing);
        }
        resolve({ added: false, recordKey, localIndex: existing.localIndex, filled: dummy && incoming !== "(ask not logged)" });
        return;
      }
      const countReq = store.index("byConvKey").count(row.convKey);
      countReq.onsuccess = () => {
        const localIndex = row.localIndex || (countReq.result || 0) + 1;
        store.add({
          recordKey,
          convKey: row.convKey,
          platform: row.platform,
          conversationId: row.conversationId,
          text: row.text || "",
          ts: row.ts || Date.now(),
          responseId: row.responseId || "",
          localIndex,
          source: row.source || "live",
          createdAt: Date.now()
        });
        resolve({ added: true, recordKey, localIndex });
      };
    };
    tx.onerror = () => {
      if (tx.error && /constraint/i.test(String(tx.error))) resolve({ added: false, recordKey });
      else reject(tx.error);
    };
  });
}

async function addAnswerOnce(row) {
  const recordKey = row.source === "seen" ? seenAnswerRecordKey(row.platform, row.conversationId, row.responseId, row.ts, row.text) : answerRecordKey(row.platform, row.conversationId, row.responseId, row.ts, row.text);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ANSWER_STORE, "readwrite");
    const store = tx.objectStore(ANSWER_STORE);
    const getReq = store.get(recordKey);
    getReq.onsuccess = () => {
      if (getReq.result) {
        resolve({ added: false, recordKey, localIndex: getReq.result.localIndex });
        return;
      }
      const countReq = store.index("byConvKey").count(row.convKey);
      countReq.onsuccess = () => {
        const localIndex = row.localIndex || (countReq.result || 0) + 1;
        store.add({
          recordKey,
          convKey: row.convKey,
          platform: row.platform,
          conversationId: row.conversationId,
          text: row.text || "",
          ts: row.ts || Date.now(),
          responseId: row.responseId || "",
          askKey: row.askKey || "",
          askLocalIndex: row.askLocalIndex || 0,
          localIndex,
          status: row.status || "finished",
          source: row.source || "import",
          createdAt: Date.now()
        });
        resolve({ added: true, recordKey, localIndex });
      };
    };
    tx.onerror = () => {
      if (tx.error && /constraint/i.test(String(tx.error))) resolve({ added: false, recordKey });
      else reject(tx.error);
    };
  });
}


function stripAccountPrefix(title) {
  return String(title || "").replace(/^\[[^\]]+\]\s*/, "").trim();
}

function isGenericTitle(title) {
  const bare = stripAccountPrefix(title).toLowerCase();
  return !bare || /^(grok|chatgpt|gemini|google gemini|new chat|untitled|\(untitled\))$/.test(bare);
}

function shouldReplaceTitle(current, incoming, force) {
  if (!incoming) return false;
  if (!current) return true;
  if (incoming === current) return false;
  if (isGenericTitle(incoming) && !isGenericTitle(current)) return false;
  if (force) return true;
  return stripAccountPrefix(incoming) !== stripAccountPrefix(current);
}

async function syncTitle(payload) {
  const platform = payload.platform;
  const conversationId = payload.conversationId;
  if (!platform || !conversationId || String(conversationId).startsWith("pending:")) return { ok: false, reason: "no-id" };
  return upsertConversation({ ...payload, text: "", titleSync: true, ts: payload.ts || Date.now() });
}

async function rebindPending(payload) {
  const platform = payload.platform;
  const conversationId = payload.conversationId;
  if (!platform || !conversationId || String(conversationId).startsWith("pending:")) return { ok: false, reason: "no-id" };
  const wanted = new Set((payload.texts || []).map((t) => String(t || "").replace(/\s+/g, " ").trim()).filter(Boolean));
  const asks = await getAllAsks();
  const pending = asks.filter((a) => {
    if (a.platform !== platform) return false;
    if (!String(a.conversationId || "").startsWith("pending:")) return false;
    if (wanted.size && !wanted.has(String(a.text || "").replace(/\s+/g, " ").trim())) return false;
    if (!wanted.size && payload.since && a.ts < payload.since) return false;
    return true;
  });
  let moved = 0;
  const touched = new Set();
  for (const ask of pending) {
    const next = {
      ...ask,
      conversationId,
      convKey: makeConvKey(platform, conversationId),
      recordKey: askRecordKey(platform, conversationId, ask.ts, ask.text, ask.responseId || "")
    };
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(ASK_STORE, "readwrite");
      tx.objectStore(ASK_STORE).delete(ask.recordKey);
      tx.objectStore(ASK_STORE).put(next);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    touched.add(ask.convKey);
    moved += 1;
  }
  if (moved) {
    const convKey = makeConvKey(platform, conversationId);
    await upsertConversation({
      platform,
      conversationId,
      url: payload.url || "",
      title: payload.title || "",
      account: payload.account || "",
      text: "",
      ts: payload.ts || Date.now(),
      deferSupabaseSync: true
    });
    const rec = await findByConvKey(convKey);
    if (rec) {
      const all = await getAllAsks();
      rec.askCount = all.filter((a) => a.convKey === convKey).length;
      await putRecord(rec);
    }
    void sbSyncEntities(convKey, pending.map((a) => askRecordKey(platform, conversationId, a.ts, a.text, a.responseId || "")), []);
    void sbQueueDelete(pending.map((a) => "a:" + a.recordKey));
    const records = await getAllRecords();
    for (const key of touched) {
      const left = (await getAllAsks()).filter((a) => a.convKey === key);
      if (left.length) continue;
      const stale = records.find((r) => r.convKey === key);
      if (stale && stale.id != null) await deleteRecord(stale.id);
    }
   // await refreshCache();
  }
  return { ok: true, moved };
}

async function upsertConversation(payload) {
  const platform = payload.platform;
  const conversationId = payload.conversationId;
  if (!platform || !conversationId || conversationId === "pending") return { ok: false, reason: "no-id" };
  const convKey = makeConvKey(platform, conversationId);
  const href = stableUrl(platform, conversationId, payload.url || "");
  const account = String(payload.account || "").trim();
  let title = String(payload.title || "").trim();
  const text = String(payload.text || "").trim();
  const ts = payload.ts || Date.now();
  const { date, time } = nowParts(new Date(ts));
  if (account) {
    const prefix = "[" + account + "] ";
    if (title && !title.startsWith(prefix) && !title.includes(account)) title = prefix + title;
    if (!title) title = prefix.trim();
  }

  let rec = await findByConvKey(convKey);
  if (!rec) {
    rec = {
      convKey,
      platform,
      conversationId,
      url: href,
      title: title || text.slice(0, 80) || conversationId,
      titleLocked: false,
      account: account || "",
      date,
      time,
      comments: "",
      askCount: 0,
      answerCount: 0,
      createdAt: ts,
      updatedAt: ts
    };
    await putRecord(rec);
    rec = await findByConvKey(convKey);
  } else {
    rec.url = href || rec.url;
    if (account && !rec.account) rec.account = account;
    if (!rec.titleLocked) {
      if (account && rec.title && !String(rec.title).includes(account)) {
        rec.title = "[" + account + "] " + rec.title;
      }
      if (title && shouldReplaceTitle(rec.title, title, payload.titleSync)) rec.title = title;
      if (payload.titleSync && title) rec.titleUpdatedAt = ts;
    }
    if (!(payload.titleSync && !text)) rec.updatedAt = ts;
    await putRecord(rec);
  }

  let savedAsk = false;
  let askMeta = null;
  if (text) {
    askMeta = await addAskOnce({
      platform,
      conversationId,
      convKey,
      text,
      ts,
      responseId: payload.responseId || "",
      source: "onMsg",
      onMsg: true,
      nonce: payload.nonce || ts
    });
    savedAsk = !!(askMeta && askMeta.added);
    if (savedAsk) {
      rec = await findByConvKey(convKey);
      rec.askCount = (rec.askCount || 0) + 1;
      rec.updatedAt = ts;
      await putRecord(rec);
    }
  }

 let remoteSync = { queued: 0, configured: false };
 if (!payload.deferSupabaseSync) {
   try {
     remoteSync = await sbSyncEntities(
       convKey,
       askMeta && (askMeta.added || askMeta.filled) ? [askMeta.recordKey] : [],
       []
     );
   } catch (err) {
     // Cloud queue errors must not fail a successful local capture.
     const message = "Local save succeeded; Supabase queue failed: " + String(err && err.message || err);
     await chrome.storage.local.set({ sbLastError: message }).catch(() => {});
   }
 }
 // await refreshCache();
  return {
    ok: true,
    savedAsk,
    convKey,
    askKey: askMeta && askMeta.recordKey,
    askLocalIndex: askMeta && askMeta.localIndex,
    remoteQueued: remoteSync.queued || 0,
    remoteConfigured: !!remoteSync.configured
  };
}

async function importTurns(payload) {
  const platform = payload.platform;
  const conversationId = payload.conversationId;
  const wantAsk = payload.logAsk !== false;
  const wantAnswer = payload.logAnswer !== false;
  const turns = Array.isArray(payload.turns) ? payload.turns : [];
  if (!platform || !conversationId) return { ok: false, reason: "no-id" };

  await upsertConversation({
    platform,
    conversationId,
    url: payload.url || "",
    title: payload.title || "",
    account: payload.account || "",
    text: "",
    ts: payload.ts || Date.now(),
    deferSupabaseSync: true
  });

  const convKey = makeConvKey(platform, conversationId);
  let asksAdded = 0;
  let answersAdded = 0;
  let lastAsk = null;

  for (const turn of turns) {
    const role = String(turn.role || "").toLowerCase();
    const text = String(turn.text || "").trim();
    const ts = turn.ts || Date.now();
    const responseId = String(turn.responseId || "").trim();
    if (role === "user" || role === "ask" || role === "human") {
      if (!wantAsk || !text) {
        lastAsk = null;
        continue;
      }
      const meta = await addAskOnce({
        platform, conversationId, convKey, text, ts, responseId, localIndex: turn.localIndex, source: "import"
      });
      if (!meta.added && payload.overwriteText && responseId) {
        await updateNodeText({ recordKey: meta.recordKey, kind: "ask", text });
        asksAdded += 1;
      } else if (meta.added) asksAdded += 1;
      lastAsk = meta;
    } else if (role === "assistant" || role === "answer" || role === "grok" || role === "bot") {
      if (!wantAnswer || !text) continue;
      const meta = await addAnswerOnce({
        platform,
        conversationId,
        convKey,
        text,
        ts,
        responseId,
        askKey: lastAsk && lastAsk.recordKey || "",
        askLocalIndex: lastAsk && lastAsk.localIndex || 0,
        status: turn.status || "finished",
        source: "import"
      });
      if (!meta.added && payload.overwriteText && responseId) {
        await updateNodeText({ recordKey: meta.recordKey, kind: "answer", text });
        answersAdded += 1;
      } else if (meta.added) answersAdded += 1;
    }
  }

  const rec = await findByConvKey(convKey);
  if (rec) {
    rec.askCount = (rec.askCount || 0);
    rec.answerCount = (rec.answerCount || 0);
    if (asksAdded) rec.askCount = (rec.askCount || 0); // recount below
    await putRecord(rec);
  }
  const allAsks = (await getAllAsks()).filter((a) => a.convKey === convKey);
  const allAns = (await getAllAnswers()).filter((a) => a.convKey === convKey);
  if (rec) {
    rec.askCount = allAsks.length;
    rec.answerCount = allAns.length;
    rec.updatedAt = Date.now();
    await putRecord(rec);
  }
 void sbSyncEntities(convKey, allAsks.map((a) => a.recordKey), allAns.map((a) => a.recordKey));
 // await refreshCache();
  return { ok: true, asksAdded, answersAdded, askTotal: allAsks.length, answerTotal: allAns.length };
}

async function deleteRecord(id) {
  const recs = await getAllRecords();
  const rec = recs.find((r) => r.id === id);
  const remoteDeleteKeys = [];
  if (rec) {
    remoteDeleteKeys.push("c:" + rec.convKey);
    const oldAsks = (await getAllAsks()).filter((a) => a.convKey === rec.convKey);
    const oldAnswers = (await getAllAnswers()).filter((a) => a.convKey === rec.convKey);
    oldAsks.forEach((a) => remoteDeleteKeys.push("a:" + a.recordKey));
    oldAnswers.forEach((a) => remoteDeleteKeys.push("r:" + a.recordKey));
  }
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const stores = [STORE, ASK_STORE];
    if (db.objectStoreNames.contains(ANSWER_STORE)) stores.push(ANSWER_STORE);
    const tx = db.transaction(stores, "readwrite");
    tx.objectStore(STORE).delete(id);
    if (rec) {
      const wipe = (name) => {
        if (!db.objectStoreNames.contains(name)) return;
        const idx = tx.objectStore(name).index("byConvKey");
        const req = idx.openCursor(IDBKeyRange.only(rec.convKey));
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
      };
      wipe(ASK_STORE);
      wipe(ANSWER_STORE);
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  void sbQueueDelete(remoteDeleteKeys);
 // await refreshCache();
}


async function logSeen(payload) {
  const platform = payload.platform;
  const conversationId = payload.conversationId;
  const responseId = String(payload.responseId || "").trim();
  const role = String(payload.role || "").toLowerCase();
  const text = String(payload.text || "").trim();
  if (!platform || !conversationId || !responseId || !text) return { ok: false, reason: "no-id" };
  if (String(conversationId).startsWith("pending:")) return { ok: false, reason: "pending" };
  await upsertConversation({
    platform,
    conversationId,
    url: payload.url || "",
    title: payload.title || "",
    account: payload.account || "",
    text: "",
    ts: payload.ts || Date.now(),
    deferSupabaseSync: true
  });
  const convKey = makeConvKey(platform, conversationId);
  if (role === "user" || role === "ask") {
    const meta = await addAskOnce({
      platform, conversationId, convKey, text, ts: payload.ts || Date.now(),
      responseId, source: "seen"
    });
    if (meta.added) {
      const rec = await findByConvKey(convKey);
      if (rec) { rec.askCount = (rec.askCount || 0) + 1; await putRecord(rec); }
    }
   void sbSyncEntities(convKey, [meta.recordKey], []);
   // await refreshCache();
    return { ok: true, added: meta.added, recordKey: meta.recordKey };
  }
  let askKey = "";
  let askLocalIndex = 0;
  const parentId = payload.askResponseId || ("dummy-" + responseId);
  if (parentId) {
    const askMeta = await addAskOnce({
      platform, conversationId, convKey,
      text: payload.askDummy || !payload.askResponseId ? "(ask not logged)" : (payload.askText || "(ask not logged)"),
      ts: payload.askTs || payload.ts || Date.now(),
      responseId: parentId,
      source: payload.askDummy || !payload.askResponseId ? "seen-dummy" : "seen"
    });
    askKey = askMeta.recordKey || "";
    askLocalIndex = askMeta.localIndex || 0;
    if (askMeta.added) {
      const rec = await findByConvKey(convKey);
      if (rec) { rec.askCount = (rec.askCount || 0) + 1; await putRecord(rec); }
    }
  }
  const meta = await addAnswerOnce({
    platform, conversationId, convKey, text, ts: payload.ts || Date.now(),
    responseId, askKey, askLocalIndex, status: "finished", source: "seen"
  });
  if (meta.added) {
    const rec = await findByConvKey(convKey);
    if (rec) { rec.answerCount = (rec.answerCount || 0) + 1; await putRecord(rec); }
  }
 void sbSyncEntities(convKey, askKey ? [askKey] : [], [meta.recordKey]);
 // await refreshCache();
  return { ok: true, added: meta.added, recordKey: meta.recordKey };
}

async function updateNodeText(payload) {
  const recordKey = String(payload.recordKey || "");
  const kind = String(payload.kind || "");
  const text = String(payload.text || "");
  if (!recordKey || (kind !== "ask" && kind !== "answer" && kind !== "onMsg")) return { ok: false, reason: "no-key" };
  const db = await openDb();
  const storeName = kind === "answer" ? ANSWER_STORE : ASK_STORE;
  const savedKind = recordKey.includes("|onMsg|") ? "onMsg" : kind;
  const updated = await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const getReq = store.get(recordKey);
    getReq.onsuccess = () => {
      const row = getReq.result;
      if (!row) { resolve(false); return; }
      row.text = text;
      store.put(row);
      resolve(true);
    };
    tx.onerror = () => reject(tx.error);
  });
  if (updated) {
    const row = await sbGetOne(storeName, recordKey);
    if (row) void sbQueueUpsert([sbItem(kind === "answer" ? "answer" : "ask", row)]);
  }
  return { ok: true, updated };
}


async function recycleOne(recordKey, kind) {
  const savedKind = recordKey.includes("|onMsg|") ? "onMsg" : kind;
  const storeName = savedKind === "answer" ? ANSWER_STORE : ASK_STORE;
  const db = await openDb();
  const row = await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const getReq = store.get(recordKey);
    getReq.onsuccess = () => {
      const found = getReq.result;
      if (!found) { resolve(null); return; }
      store.delete(recordKey);
      resolve(found);
    };
    tx.onerror = () => reject(tx.error);
  });
  if (!row) return null;
  const deletedAt = Date.now();
  const conv = await findByConvKey(row.convKey || makeConvKey(row.platform, row.conversationId));
  const copy = Object.assign({}, row, {
    deletedAt, kind: savedKind, originKey: recordKey,
    title: (conv && conv.title) || row.title || "",
    askLocalIndex: row.askLocalIndex || 0,
    localIndex: row.localIndex || 0
  });
  delete copy.recordKey;
  const id = await new Promise((resolve, reject) => {
    const tx = db.transaction(RECYCLE_STORE, "readwrite");
    const req = tx.objectStore(RECYCLE_STORE).add(copy);
    req.onsuccess = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
  void sbQueueDelete([(savedKind === "answer" ? "r:" : "a:") + recordKey]);
  void sbQueueUpsert([sbItem("recycle", Object.assign({}, copy, { id }))]);
  return { id, deletedAt };
}

async function recycleNode(payload) {
  const recordKey = String(payload.recordKey || "");
  const kind = String(payload.kind || "");
  if (!recordKey || (kind !== "ask" && kind !== "answer" && kind !== "onMsg")) return { ok: false, reason: "no-key" };
  const removed = [];
  if (kind !== "answer") {
    const db = await openDb();
    const kids = await new Promise((resolve, reject) => {
      const req = db.transaction(ANSWER_STORE, "readonly").objectStore(ANSWER_STORE).index("byAskKey").getAll(recordKey);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    for (const kid of kids) {
      const done = await recycleOne(kid.recordKey, "answer");
      if (done) removed.push(kid.recordKey);
    }
  }
  const savedKind = recordKey.includes("|onMsg|") ? "onMsg" : kind;
  const one = await recycleOne(recordKey, savedKind);
  if (!one) return { ok: false, reason: "missing", removed };
 // await refreshCache();
  return { ok: true, id: one.id, deletedAt: one.deletedAt, removed };
}

async function getRecycle() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(RECYCLE_STORE, "readonly").objectStore(RECYCLE_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function updateRecycleText(payload) {
  const id = payload.id;
  const text = String(payload.text || "");
  if (id == null || id === "") return { ok: false, reason: "no-id" };
  const db = await openDb();
  const updated = await new Promise((resolve, reject) => {
    const tx = db.transaction(RECYCLE_STORE, "readwrite");
    const store = tx.objectStore(RECYCLE_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const row = getReq.result;
      if (!row) { resolve(false); return; }
      row.text = text;
      store.put(row);
      resolve(true);
    };
    tx.onerror = () => reject(tx.error);
  });
  if (updated) {
    const row = await sbGetOne(RECYCLE_STORE, id);
    if (row) void sbQueueUpsert([sbItem("recycle", row)]);
  }
  return { ok: true, updated };
}


async function setLiked(payload) {
  const recordKey = String(payload.recordKey || "");
  const kind = String(payload.kind || "");
  const liked = !!payload.liked;
  if (!recordKey || (kind !== "ask" && kind !== "answer" && kind !== "onMsg")) return { ok: false, reason: "no-key" };
  const storeName = kind === "answer" ? ANSWER_STORE : ASK_STORE;
  const db = await openDb();
  const updated = await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const getReq = store.get(recordKey);
    let found = false;
    getReq.onsuccess = () => {
      const row = getReq.result;
      if (!row) return;
      found = true;
      row.liked = liked;
      store.put(row);
    };
    tx.oncomplete = () => resolve(found);
    tx.onerror = () => reject(tx.error);
  });
  if (updated) {
    const row = await sbGetOne(storeName, recordKey);
    if (row) void sbQueueUpsert([sbItem(kind === "answer" ? "answer" : "ask", row)]);
  }
  return { ok: !!updated, updated, liked };
}

async function setConversationTitle(payload) {
  const convKey = String(payload.convKey || "");
  const title = String(payload.title || "").trim();
  if (!convKey || !title) return { ok: false, error: "missing conversation key or title" };
  const rec = await findByConvKey(convKey);
  if (!rec) return { ok: false, error: "conversation not found" };
  rec.title = title;
  rec.updatedAt = Date.now();
  await putRecord(rec);
  void sbQueueUpsert([sbItem("conversation", rec)]);
  await refreshCache();
  return { ok: true, convKey, title: rec.title, titleLocked: !!rec.titleLocked };
}

async function setConversationTitleLock(payload) {
  const convKey = String(payload.convKey || "");
  if (!convKey) return { ok: false, error: "missing conversation key" };
  const rec = await findByConvKey(convKey);
  if (!rec) return { ok: false, error: "conversation not found" };
  rec.titleLocked = !!payload.locked;
  await putRecord(rec);
  void sbQueueUpsert([sbItem("conversation", rec)]);
  await refreshCache();
  return { ok: true, convKey, titleLocked: rec.titleLocked };
}

async function setAllConversationTitleLocks(payload) {
  const locked = !!payload.locked;
  const all = await getAllRecords();
  for (const rec of all) {
    rec.titleLocked = locked;
    await putRecord(rec);
  }
  void sbQueueUpsert(all.map((rec) => sbItem("conversation", rec)).filter(Boolean));
  await refreshCache();
  return { ok: true, locked, count: all.length };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "supabase-configure-login") {
    sbConfigureAndLogin(msg).then(sendResponse).catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg && msg.type === "supabase-status") {
    sbStatus().then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "supabase-logout") {
    sbInvalidateCache();
    chrome.storage.local.remove(["sbAccessToken", "sbRefreshToken", "sbExpiresAt", "sbUser"], () => sendResponse({ ok: true }));
    return true;
  }
  if (msg && msg.type === "supabase-upload-local") {
    sbUploadLocal().then(sendResponse).catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg && msg.type === "supabase-flush") {
    sbFlushQueue().then(sendResponse).catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg && msg.type === "set-liked") {
    setLiked(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }

  if (msg && msg.type === "log-ask") {
    upsertConversation(msg).then(function (result) {
      sendResponse(result);
      if (result && result.savedAsk && result.askKey) {
        // Notify open explorer pages so they can prepend the new item.
        chrome.runtime.sendMessage({
          type: "explorer-ask-added",
          convKey: result.convKey,
          askKey: result.askKey,
          askLocalIndex: result.askLocalIndex,
          platform: msg.platform,
          conversationId: msg.conversationId,
          url: msg.url || "",
          title: msg.title || "",
          text: msg.text || "",
          ts: msg.ts || Date.now(),
          source: "onMsg"
        }).catch(function () {});
      }
    }).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "sync-title") {
    syncTitle(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "set-conversation-title") {
    setConversationTitle(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "set-title-lock") {
    setConversationTitleLock(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "set-all-title-locks") {
    setAllConversationTitleLocks(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "rebind-pending") {
    rebindPending(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "log-answer") {
    (async () => {
      const conv = await upsertConversation({ ...msg, text: "", deferSupabaseSync: true });
      const convKey = makeConvKey(msg.platform, msg.conversationId);
      const meta = await addAnswerOnce({
        platform: msg.platform,
        conversationId: msg.conversationId,
        convKey,
        text: msg.text || "",
        ts: msg.ts || Date.now(),
        responseId: msg.responseId || "",
        askKey: msg.askKey || "",
        askLocalIndex: msg.askLocalIndex || 0,
        status: msg.status || "finished"
      });
      if (meta.added) {
        const rec = await findByConvKey(convKey);
        if (rec) {
          rec.answerCount = (rec.answerCount || 0) + 1;
          rec.updatedAt = Date.now();
          await putRecord(rec);
        }
      }
      void sbSyncEntities(convKey, [], [meta.recordKey]);
     // await refreshCache();
      sendResponse({ ok: true, added: meta.added, localIndex: meta.localIndex, convKey: conv.convKey });
    })().catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
    if (msg && msg.type === "log-seen") {
    logSeen(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "update-node-text") {
    updateNodeText(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "recycle-node") {
    recycleNode(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "get-recycle") {
    (async () => {
      try {
        const remote = await sbFetchKind("recycle");
        if (remote !== null) {
          const rows = await sbHydrateKind("recycle", remote);
          sendResponse({ ok: true, rows, source: "supabase" });
          return;
        }
      } catch (_) {}
      const rows = await getRecycle();
      sendResponse({ ok: true, rows, source: "local" });
    })().catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "update-recycle-text") {
    updateRecycleText(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "import-turns") {
    importTurns(msg).then(sendResponse).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "get-records") {
    (async () => {
      try {
        const remote = await sbFetchKind("conversation", !!msg.force);
        if (remote !== null) {
          const rows = await sbHydrateKind("conversation", remote);
          sendResponse({ rows, source: "supabase" });
          return;
        }
      } catch (_) {}
      let rows = [];
      try { rows = await getAllRecords(); } catch (_) {}
      if (!rows.length) {
        const bag = await chrome.storage.local.get("recordsCache");
        rows = Array.isArray(bag.recordsCache) ? bag.recordsCache : [];
      }
      sendResponse({ rows, source: "local" });
    })().catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "get-asks") {
    (async () => {
      let rows = null;
      let source = "local";
      try {
        const remote = await sbFetchKind("ask", !!msg.force);
        if (remote !== null) {
          rows = await sbHydrateKind("ask", remote);
          source = "supabase";
        }
      } catch (_) {}
      if (rows === null) {
        try { rows = await getAllAsks(); } catch (_) { rows = []; }
        if (!rows.length) {
          const bag = await chrome.storage.local.get("asksCache");
          rows = Array.isArray(bag.asksCache) ? bag.asksCache : [];
        }
      }
      if (msg.platform) rows = rows.filter((r) => r.platform === msg.platform);
      if (msg.conversationId) rows = rows.filter((r) => r.conversationId === msg.conversationId);
      sendResponse({ rows, source });
    })().catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "get-answers") {
    (async () => {
      let rows = null;
      let source = "local";
      try {
        const remote = await sbFetchKind("answer", !!msg.force);
        if (remote !== null) {
          rows = await sbHydrateKind("answer", remote);
          source = "supabase";
        }
      } catch (_) {}
      if (rows === null) {
        try { rows = await getAllAnswers(); } catch (_) { rows = []; }
        if (!rows.length) {
          const bag = await chrome.storage.local.get("answersCache");
          rows = Array.isArray(bag.answersCache) ? bag.answersCache : [];
        }
      }
      if (msg.platform) rows = rows.filter((r) => r.platform === msg.platform);
      if (msg.conversationId) rows = rows.filter((r) => r.conversationId === msg.conversationId);
      sendResponse({ rows, source });
    })().catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (msg && msg.type === "settings-changed") {
    sendResponse({ ok: true });
    return false;
  }
  if (msg && msg.type === "delete-record") {
    deleteRecord(msg.id).then(() => sendResponse({ ok: true })).catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
});
