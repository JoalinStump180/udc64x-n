// ==UserScript==
// @name         Image IDB Logger (jpg/jpeg/webp)
// @namespace    https://grok.local/userscripts
// @version      1.0.0
// @description  Log qualifying jpg/jpeg/webp to IndexedDB. Panel: res limit, site filter, zip/jpg export, ranges, filtered preview.
// @author       Grok
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const DB_NAME = "imgIdbLogger";
  const DB_VER = 1;
  const STORE = "photos";
  const LS = "imgIdbLogger.settings";

  const defaultSettings = {
    lowres: "640x480",
    sites: "",
    format: "zip",
    range: "1-9999",
    showFiltered: true,
    showPath: false,
    showUrl: true,
  };

  function loadSettings() {
    try {
      return Object.assign({}, defaultSettings, JSON.parse(localStorage.getItem(LS) || "{}"));
    } catch {
      return Object.assign({}, defaultSettings);
    }
  }
  function saveSettings(s) {
    localStorage.setItem(LS, JSON.stringify(s));
  }
  let S = loadSettings();

  function parseRes(s) {
    const m = String(s || "").trim().match(/(\d+)\s*[x×]\s*(\d+)/i);
    if (!m) return { a: 640, b: 480 };
    return { a: Math.max(1, +m[1]), b: Math.max(1, +m[2]) };
  }
  function meetsRes(w, h) {
    if (!w || !h) return false;
    const long = Math.max(w, h);
    const short = Math.min(w, h);
    const { a, b } = parseRes(S.lowres);
    const needLong = Math.max(a, b);
    const needShort = Math.min(a, b);
    return long >= needLong && short >= needShort;
  }

  function siteOk() {
    const raw = String(S.sites || "").trim();
    if (!raw) return true;
    const hay = location.href.toLowerCase();
    return raw.split(/[\s,;]+/).filter(Boolean).some((t) => hay.includes(t.toLowerCase()));
  }

  function isWantedUrl(url) {
    if (!url || url.startsWith("blob:")) return false;
    if (/^data:image\/(jpeg|jpg|webp)/i.test(url)) return true;
    try {
      const path = url.split("?")[0].split("#")[0];
      return /\.(jpe?g|webp)$/i.test(path);
    } catch {
      return false;
    }
  }

  function isWantedMime(m) {
    m = String(m || "").toLowerCase();
    return m.includes("jpeg") || m.includes("jpg") || m.includes("webp");
  }

  function parseRange(spec, max) {
    const out = new Set();
    const s = String(spec || "").trim() || "1-9999";
    for (const part of s.split(/[\s,]+/).filter(Boolean)) {
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        let a = +m[1], b = +m[2];
        if (a > b) [a, b] = [b, a];
        for (let i = a; i <= b && i <= max; i++) if (i >= 1) out.add(i);
      } else if (/^\d+$/.test(part)) {
        const n = +part;
        if (n >= 1 && n <= max) out.add(n);
      }
    }
    return [...out].sort((a, b) => a - b);
  }

  function domPath(el) {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      const name = n.tagName.toLowerCase();
      if (n.id) {
        parts.unshift(name + "#" + CSS.escape(n.id));
        break;
      }
      let i = 1;
      let sib = n.previousElementSibling;
      while (sib) {
        if (sib.tagName === n.tagName) i++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(name + ":nth-of-type(" + i + ")");
      n = n.parentElement;
    }
    return (n && n.tagName === "HTML" ? "html > " : "") + parts.join(" > ");
  }

  function imgUrl(img) {
    return img.currentSrc || img.src || "";
  }

  // ----- IndexedDB -----
  let dbp;
  function openDb() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
          os.createIndex("byUrl", "url", { unique: false });
          os.createIndex("byCreated", "createdAt");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  async function getAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id - b.id);
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function findByUrl(url) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).index("byUrl").getAll(url);
      req.onsuccess = () => resolve((req.result || [])[0] || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function addPhoto(rec) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).add(rec);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteIds(ids) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const os = tx.objectStore(STORE);
      ids.forEach((id) => os.delete(id));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  function fetchBlob(url) {
    return new Promise((resolve) => {
      if (url.startsWith("data:")) {
        fetch(url).then((r) => r.blob()).then(resolve).catch(() => resolve(null));
        return;
      }
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          responseType: "blob",
          timeout: 20000,
          onload: (res) => resolve(res.response || null),
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
        return;
      }
      fetch(url, { mode: "cors" }).then((r) => r.blob()).then(resolve).catch(() => resolve(null));
    });
  }

  async function logOne(img) {
    if (!siteOk()) return false;
    const url = imgUrl(img);
    if (!url || url.startsWith("blob:")) return false;
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    if (!meetsRes(w, h)) return false;
    if (!isWantedUrl(url)) return false;
    if (await findByUrl(url)) return false;

    let blob = await fetchBlob(url);
    let mime = blob && blob.type;
    if (blob && mime && !isWantedMime(mime) && !isWantedUrl(url)) return false;
    if (!blob) {
      // still log the URL so export list is complete; file bytes filled later if possible
      blob = null;
      mime = guessMime(url);
    } else if (!isWantedMime(mime) && isWantedUrl(url)) {
      mime = guessMime(url);
    }

    await addPhoto({
      url,
      pageUrl: location.href,
      width: w,
      height: h,
      mime: mime || "image/jpeg",
      bytes: blob,
      domPath: domPath(img),
      createdAt: Date.now(),
    });
    return true;
  }

  function guessMime(url) {
    if (/webp/i.test(url)) return "image/webp";
    return "image/jpeg";
  }

  function collectImgs() {
    return [...document.images].filter((img) => {
      const url = imgUrl(img);
      if (!isWantedUrl(url)) return false;
      return meetsRes(img.naturalWidth, img.naturalHeight);
    });
  }

  // ----- ZIP (store only) -----
  function crc32(u8) {
    let c = ~0 >>> 0;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (~c) >>> 0;
  }
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function u16(n) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b; }
  function u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; }

  async function buildZip(files) {
    // files: [{name, u8}]
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = new TextEncoder().encode(f.name);
      const data = f.u8;
      const crc = crc32(data);
      const local = concat(
        u32(0x04034b50),
        u16(20), u16(0), u16(0),
        u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length),
        u16(name.length), u16(0),
        name, data
      );
      const central = concat(
        u32(0x02014b50),
        u16(20), u16(20), u16(0), u16(0),
        u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length),
        u16(name.length), u16(0), u16(0), u16(0), u16(0),
        u32(0), u32(offset),
        name
      );
      locals.push(local);
      centrals.push(central);
      offset += local.length;
    }
    const center = concat(...centrals);
    const end = concat(
      u32(0x06054b50), u16(0), u16(0),
      u16(files.length), u16(files.length),
      u32(center.length), u32(offset), u16(0)
    );
    return new Blob([concat(...locals, center, end)], { type: "application/zip" });
  }
  function concat(...parts) {
    const len = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function extOf(rec) {
    if ((rec.mime || "").includes("webp") || /\.webp/i.test(rec.url || "")) return "webp";
    return "jpg";
  }

  async function blobToU8(blob) {
    const buf = await blob.arrayBuffer();
    return new Uint8Array(buf);
  }

  // ----- UI -----
  const CSS = `
    #iil-panel {
      position: fixed; right: 8px; top: 8px; width: 360px; max-height: min(88vh, 720px);
      overflow: auto; z-index: 2147483646;
      background: rgba(18,18,18,.62); color: #f2f2f2;
      border: 1px solid rgba(255,255,255,.28); border-radius: 8px;
      font: 12px/1.35 "Segoe UI", Tahoma, sans-serif;
      backdrop-filter: blur(6px);
    }
    #iil-panel * { box-sizing: border-box; }
    #iil-panel .hd {
      cursor: move; padding: 6px 8px; font-weight: 600;
      border-bottom: 1px solid rgba(255,255,255,.18);
      display: flex; justify-content: space-between; align-items: center;
    }
    #iil-panel .bd { padding: 8px; }
    #iil-panel label.row { display: flex; align-items: center; gap: 6px; margin: 4px 0; }
    #iil-panel label.row > span { width: 92px; flex: 0 0 92px; opacity: .9; }
    #iil-panel input[type="text"], #iil-panel select {
      flex: 1; min-width: 0; height: 22px; border: 1px solid rgba(255,255,255,.3);
      background: rgba(255,255,255,.12); color: #fff; padding: 0 6px;
    }
    #iil-panel .btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
    #iil-panel button {
      height: 24px; padding: 0 8px; border: 1px solid rgba(255,255,255,.35);
      background: rgba(255,255,255,.16); color: #fff; cursor: pointer; font: inherit;
    }
    #iil-panel button:hover { background: rgba(255,255,255,.28); }
    #iil-panel .sec { margin-top: 8px; border-top: 1px solid rgba(255,255,255,.18); padding-top: 6px; }
    #iil-panel .item { padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,.08); word-break: break-all; }
    #iil-panel .idx { color: #9cf; margin-right: 6px; }
    #iil-panel .muted { opacity: .7; font-size: 11px; }
    #iil-panel .st { opacity: .8; margin-top: 6px; }
    #iil-file { display: none; }
  `;

  function el(html) {
    const d = document.createElement("div");
    d.innerHTML = html.trim();
    return d.firstElementChild;
  }

  function mount() {
    if (document.getElementById("iil-panel")) return;
    const st = document.createElement("style");
    st.textContent = CSS;
    document.documentElement.appendChild(st);

    const panel = el(`
      <div id="iil-panel">
        <div class="hd"><span>Image IDB Logger</span><span class="muted" id="iil-count"></span></div>
        <div class="bd">
          <label class="row"><span>lowreslimit</span><input id="iil-lowres" type="text" /></label>
          <label class="row"><span>site filter</span><input id="iil-sites" type="text" placeholder="empty = all sites" /></label>
          <label class="row"><span>export as</span>
            <select id="iil-format"><option value="zip">zip</option><option value="jpg">jpg (multiple)</option></select>
          </label>
          <label class="row"><span>index range</span><input id="iil-range" type="text" placeholder="1-9999 or 1-3 9-13" /></label>
          <label class="row"><input id="iil-showf" type="checkbox" /> show filtered jpgs</label>
          <label class="row"><input id="iil-showp" type="checkbox" /> show DOM path</label>
          <label class="row"><input id="iil-showu" type="checkbox" /> show URL</label>
          <div class="btns">
            <button type="button" id="iil-refresh">Refresh</button>
            <button type="button" id="iil-scan">Scan+Log</button>
            <button type="button" id="iil-del">Delete</button>
            <button type="button" id="iil-imp">Import</button>
            <button type="button" id="iil-exp">Export</button>
          </div>
          <input id="iil-file" type="file" accept="application/json" />
          <div class="st" id="iil-status"></div>
          <div class="sec" id="iil-logged"></div>
          <div class="sec" id="iil-filtered"></div>
        </div>
      </div>`);
    document.documentElement.appendChild(panel);
    bind(panel);
    drag(panel, panel.querySelector(".hd"));
    paintForm();
    refreshUi();
  }

  function paintForm() {
    $("iil-lowres").value = S.lowres;
    $("iil-sites").value = S.sites;
    $("iil-format").value = S.format === "jpg" ? "jpg" : "zip";
    $("iil-range").value = S.range;
    $("iil-showf").checked = !!S.showFiltered;
    $("iil-showp").checked = !!S.showPath;
    $("iil-showu").checked = !!S.showUrl;
  }

  function readForm() {
    S.lowres = $("iil-lowres").value.trim() || "640x480";
    S.sites = $("iil-sites").value;
    S.format = $("iil-format").value;
    S.range = $("iil-range").value.trim() || "1-9999";
    S.showFiltered = $("iil-showf").checked;
    S.showPath = $("iil-showp").checked;
    S.showUrl = $("iil-showu").checked;
    saveSettings(S);
  }

  function $(id) { return document.getElementById(id); }
  function status(t) { const n = $("iil-status"); if (n) n.textContent = t; }

  function itemHtml(idx, rec, kind) {
    const bits = [`<span class="idx">#${idx}</span>`];
    if (S.showUrl || kind === "logged") bits.push(esc(rec.url || ""));
    const extra = [];
    if (rec.width && rec.height) extra.push(`${rec.width}×${rec.height}`);
    if (S.showPath && rec.domPath) extra.push(rec.domPath);
    if (extra.length) bits.push(`<div class="muted">${esc(extra.join("  ·  "))}</div>`);
    return `<div class="item">${bits.join(" ")}</div>`;
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  async function refreshUi() {
    readForm();
    const rows = await getAll();
    $("iil-count").textContent = rows.length + " logged";
    $("iil-logged").innerHTML =
      `<div class="muted">Logged (${rows.length}) — index from 1</div>` +
      rows.map((r, i) => itemHtml(i + 1, r, "logged")).join("");

    const box = $("iil-filtered");
    if (!S.showFiltered) {
      box.innerHTML = "";
      return;
    }
    if (!siteOk()) {
      box.innerHTML = `<div class="muted">Filtered: this page misses site filter.</div>`;
      return;
    }
    const imgs = collectImgs();
    box.innerHTML =
      `<div class="muted">Filtered on this page (${imgs.length}) — index from 1</div>` +
      imgs.map((img, i) => itemHtml(i + 1, {
        url: imgUrl(img),
        width: img.naturalWidth,
        height: img.naturalHeight,
        domPath: S.showPath ? domPath(img) : "",
      }, "filtered")).join("");
  }

  async function scanLog() {
    readForm();
    if (!siteOk()) {
      status("Site filter excludes this page.");
      await refreshUi();
      return;
    }
    const imgs = collectImgs();
    let n = 0;
    for (const img of imgs) {
      try { if (await logOne(img)) n++; } catch (e) { console.warn(e); }
    }
    status("Logged " + n + " new / scanned " + imgs.length);
    await refreshUi();
  }

  async function doDelete() {
    readForm();
    const rows = await getAll();
    const idx = parseRange(S.range, rows.length);
    if (!idx.length) { status("No indices in range."); return; }
    if (!confirm("Delete logged items " + idx.join(",") + " ?")) return;
    const ids = idx.map((i) => rows[i - 1].id);
    await deleteIds(ids);
    status("Deleted " + ids.length);
    await refreshUi();
  }

  async function doExport() {
    readForm();
    const rows = await getAll();
    const idx = parseRange(S.range, rows.length);
    const pick = idx.map((i) => rows[i - 1]).filter(Boolean);
    if (!pick.length) { status("Nothing to export."); return; }

    const files = [];
    for (let i = 0; i < pick.length; i++) {
      const rec = pick[i];
      let blob = rec.bytes;
      if (!blob) blob = await fetchBlob(rec.url);
      if (!blob) continue;
      const u8 = await blobToU8(blob);
      const name = String(idx[i]).padStart(4, "0") + "." + extOf(rec);
      files.push({ name, u8, blob });
    }
    if (!files.length) { status("No image bytes (CORS?)."); return; }

    if (S.format === "jpg") {
      files.forEach((f) => downloadBlob(new Blob([f.u8], { type: "application/octet-stream" }), f.name));
      status("Started " + files.length + " downloads (several Download-manager rows).");
    } else {
      const zip = await buildZip(files.map((f) => ({ name: f.name, u8: f.u8 })));
      downloadBlob(zip, "img-idb-logger.zip");
      status("Exported zip of " + files.length);
    }
  }

  async function doImport(file) {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : (data.photos || data.rows || []);
    let n = 0;
    for (const row of list) {
      const url = row.url;
      if (!url || await findByUrl(url)) continue;
      let blob = row.bytes || null;
      if (!blob && row.jpg) {
        const b64 = String(row.jpg).includes(",") ? row.jpg.split(",")[1] : row.jpg;
        const bin = atob(b64);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        blob = new Blob([u8], { type: row.mime || "image/jpeg" });
      }
      await addPhoto({
        url,
        pageUrl: row.pageUrl || "",
        width: row.width || 0,
        height: row.height || 0,
        mime: row.mime || guessMime(url),
        bytes: blob,
        domPath: row.domPath || "",
        createdAt: row.createdAt || Date.now(),
      });
      n++;
    }
    status("Imported " + n);
    await refreshUi();
  }

  function bind() {
    ["iil-lowres", "iil-sites", "iil-format", "iil-range", "iil-showf", "iil-showp", "iil-showu"].forEach((id) => {
      $(id).addEventListener("change", () => { readForm(); refreshUi(); });
    });
    $("iil-refresh").onclick = () => refreshUi();
    $("iil-scan").onclick = () => scanLog();
    $("iil-del").onclick = () => doDelete();
    $("iil-exp").onclick = () => doExport();
    $("iil-imp").onclick = () => $("iil-file").click();
    $("iil-file").onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (f) await doImport(f);
    };
  }

  function drag(panel, handle) {
    let x = 0, y = 0, sl = 0, st = 0, on = false;
    handle.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      on = true;
      x = e.clientX; y = e.clientY;
      const r = panel.getBoundingClientRect();
      sl = r.left; st = r.top;
      panel.style.right = "auto";
      panel.style.left = sl + "px";
      panel.style.top = st + "px";
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!on) return;
      panel.style.left = sl + (e.clientX - x) + "px";
      panel.style.top = st + (e.clientY - y) + "px";
    });
    window.addEventListener("mouseup", () => { on = false; });
  }

  // auto: when site matches, log new qualifying images
  let ticking = false;
  async function autoPass() {
    if (ticking) return;
    ticking = true;
    try {
      if (siteOk()) {
        for (const img of collectImgs()) {
          try { await logOne(img); } catch (_) {}
        }
      }
    } finally {
      ticking = false;
    }
  }

  function arm() {
    mount();
    autoPass();
    const mo = new MutationObserver(() => {
      clearTimeout(arm._t);
      arm._t = setTimeout(autoPass, 800);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(autoPass, 5000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm);
  else arm();
})();
