// ==UserScript==
// @name         Pre-Load Viewport Cover Snapshot Downloader
// @namespace    local.preload-cover-snap
// @version      0.1.0
// @description  Automatically captures a static cover snapshot when no ad is active and video is not loaded/playing, then downloads via downloadBlob.
// @match        https://*/*
// @match        http://*/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const TRIED_URLS = new Set();
  let downloadedOnce = false;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function dataUrlToBlob(dataUrl, mime = "image/jpeg") {
    const idx = String(dataUrl || "").indexOf(",");
    if (idx < 0) throw new Error("bad dataUrl");
    const bin = atob(dataUrl.slice(idx + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new Blob([out], { type: mime });
  }

  function gmFetchBlob(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== "function") {
        reject(new Error("GM_xmlhttpRequest unavailable"));
        return;
      }
      GM_xmlhttpRequest({
        method: "GET",
        url,
        responseType: "blob",
        onload: (res) => {
          if (res.status >= 200 && res.status < 300 && res.response) {
            resolve(res.response);
          } else {
            reject(new Error("HTTP " + res.status));
          }
        },
        onerror: () => reject(new Error("GM_xmlhttpRequest network error")),
        ontimeout: () => reject(new Error("GM_xmlhttpRequest timeout"))
      });
    });
  }

  function isAdOn() {
    if (document.querySelector(".ad-showing, .ytp-ad-player-overlay, .ytp-ad-text")) {
      return true;
    }
    for (const el of document.querySelectorAll("[data-ad], [data-is-ad], [class*='ad-slot' i], [class*='sponsored' i]")) {
      const r = el.getBoundingClientRect();
      if (r.width > 120 && r.height > 60) return true;
    }
    return false;
  }

  function isVideoNotLoadedOrPlaying() {
    const videos = [...document.querySelectorAll("video")];
    if (!videos.length) return true;
    for (const v of videos) {
      if (!v.paused || v.currentTime > 0 || v.readyState >= 2 || v.networkState === 2) {
        return false;
      }
    }
    return true;
  }

  function isMostlyBlankOrSolid(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const { width: w, height: h } = canvas;
    if (!w || !h) return true;
    const data = ctx.getImageData(0, 0, w, h).data;
    const step = 16;
    let n = 0, dark = 0, same = 0;
    let r0 = null, g0 = null, b0 = null;

    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        n++;
        if (r < 14 && g < 14 && b < 14) dark++;
        if (r0 === null) { r0 = r; g0 = g; b0 = b; }
        if (Math.abs(r - r0) <= 10 && Math.abs(g - g0) <= 10 && Math.abs(b - b0) <= 10) same++;
      }
    }
    return n > 0 && (dark / n >= 0.96 || same / n >= 0.96);
  }

  function findStaticCoverImg() {
    const imgs = [...document.querySelectorAll("img")].filter((img) => {
      if (!img.complete || img.naturalWidth < 160 || img.naturalHeight < 90) return false;
      const r = img.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      return r.width >= 200 && r.height >= 110 && r.top < vh && r.bottom > 0 && r.left < vw && r.right > 0;
    });
    imgs.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (rb.width * rb.height) - (ra.width * ra.height);
    });
    return imgs[0] || null;
  }

  function makeSnapFilename(ext = "jpg") {
    const host = location.hostname.replace(/[^a-z0-9.-]+/gi, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    return `snap_${host}_${stamp}.${ext}`;
  }

  async function tryDownloadSnapshot() {
    if (downloadedOnce) return;
    if (isAdOn() || !isVideoNotLoadedOrPlaying()) return;

    const img = findStaticCoverImg();
    if (!img) return;

    const src = (img.currentSrc || img.src || "").trim();
    if (!src || src.startsWith("data:") || TRIED_URLS.has(src)) return;

    const r = img.getBoundingClientRect();
    const w = Math.min(Math.round(r.width), 1280);
    const h = Math.min(Math.round(r.height), 720);
    if (w < 40 || h < 40) return;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    try {
      ctx.drawImage(img, 0, 0, w, h);
      if (isMostlyBlankOrSolid(canvas)) return;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      const blob = dataUrlToBlob(dataUrl, "image/jpeg");
      const filename = makeSnapFilename("jpg");
      TRIED_URLS.add(src);
      downloadedOnce = true;
      downloadBlob(blob, filename);
      console.log("[snap-download] saved via canvas:", filename, { size: blob.size });
    } catch (err) {
      TRIED_URLS.add(src);
      try {
        const blob = await gmFetchBlob(src);
        const ext = (blob.type && blob.type.includes("png")) ? "png" : "jpg";
        const filename = makeSnapFilename(ext);
        downloadedOnce = true;
        downloadBlob(blob, filename);
        console.log("[snap-download] saved via GM_xmlhttpRequest:", filename, { size: blob.size, type: blob.type });
      } catch (gmErr) {
        console.log("[snap-download] failed both canvas and GM_xmlhttpRequest:", gmErr.message || gmErr);
      }
    }
  }

  setInterval(() => {
    tryDownloadSnapshot().catch(() => {});
  }, 500);
  tryDownloadSnapshot().catch(() => {});
})();