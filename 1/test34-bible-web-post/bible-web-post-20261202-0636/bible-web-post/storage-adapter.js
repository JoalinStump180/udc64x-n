/**
 * bible-web-post storage adapter
 * Drop-in replacement for the localStorage loadAll/saveAll in likes.js
 *
 * Usage:
 *   1. Include this script after likes.js (or merge the functions).
 *   2. After login, set window.BIBLE_TOKEN = "<jwt>";
 *   3. The functions below talk to the FastAPI backend.
 */

const API_BASE = "http://localhost:8000";  // change if needed

function authHeaders() {
  const token = window.BIBLE_TOKEN;
  return token
    ? { "Authorization": "Bearer " + token, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

async function loadAll() {
  if (!window.BIBLE_TOKEN) {
    // fallback to localStorage when not logged in
    try {
      const raw = localStorage.getItem("ce_likes_v1");
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }
  const res = await fetch(API_BASE + "/api/notes", { headers: authHeaders() });
  if (!res.ok) return {};
  const rows = await res.json();
  const data = {};
  for (const r of rows) {
    const key = `${r.book}:${r.chapter}:${r.verse}`;
    data[key] = {
      liked: !!r.liked,
      unliked: !!r.unliked,
      notes: r.notes || [],
      ref: r.ref || "",
      ts: r.ts || Date.now()
    };
  }
  return data;
}

async function saveAll(data) {
  if (!window.BIBLE_TOKEN) {
    try {
      localStorage.setItem("ce_likes_v1", JSON.stringify(data));
    } catch (e) {}
    return;
  }
  // upsert every key (simple approach; can be optimized later)
  for (const key of Object.keys(data)) {
    const [book, chapter, verse] = key.split(":");
    const entry = data[key];
    await fetch(API_BASE + "/api/notes", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        book,
        chapter: parseInt(chapter, 10),
        verse,
        liked: !!entry.liked,
        unliked: !!entry.unliked,
        notes: entry.notes || [],
        ref: entry.ref || ""
      })
    });
  }
}

// expose so likes.js can use them if it checks for window.loadAllFromServer etc.
window.bibleLoadAll = loadAll;
window.bibleSaveAll = saveAll;

// ---------- simple login helpers ----------
async function bibleRegister(username, password) {
  const res = await fetch(API_BASE + "/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });
  return res.json();
}

async function bibleLogin(username, password) {
  const body = new URLSearchParams();
  body.append("username", username);
  body.append("password", password);
  const res = await fetch(API_BASE + "/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!res.ok) throw new Error("Login failed");
  const data = await res.json();
  window.BIBLE_TOKEN = data.access_token;
  localStorage.setItem("bible_token", data.access_token);
  return data;
}

function bibleLogout() {
  window.BIBLE_TOKEN = null;
  localStorage.removeItem("bible_token");
}

// restore token on page load
(function () {
  const t = localStorage.getItem("bible_token");
  if (t) window.BIBLE_TOKEN = t;
})();

// Pull server data into localStorage (call after login)
async function biblePullFromServer() {
  if (!window.BIBLE_TOKEN) return;
  const data = await loadAll(); // the adapter’s loadAll
  try {
    localStorage.setItem("ce_likes_v1", JSON.stringify(data));
  } catch (e) {}
  // optional: trigger a UI refresh if the pane is open
  if (typeof renderLikesPage === "function") {
    try { renderLikesPage(0); } catch (e) {}
  }
  return data;
}
window.biblePullFromServer = biblePullFromServer;
