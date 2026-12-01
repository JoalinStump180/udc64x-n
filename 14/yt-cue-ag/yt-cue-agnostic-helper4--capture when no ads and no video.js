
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




(() => {
  "use strict";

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

  function makeSnapFilename() {
    const host = location.hostname.replace(/[^a-z0-9.-]+/gi, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    return `snap_${host}_${stamp}.jpg`;
  }

  function tryDownloadSnapshot() {
    if (downloadedOnce) return;
    if (isAdOn() || !isVideoNotLoadedOrPlaying()) return;

    const img = findStaticCoverImg();
    if (!img) return;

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
      const filename = makeSnapFilename();
      downloadedOnce = true;
      downloadBlob(blob, filename);
      console.log("[snap-download] saved to Downloads:", filename, { size: blob.size });
    } catch (err) {
      // Cross-origin image without CORS headers taints canvas -> cannot export pixels via canvas.toDataURL()
      console.log("[snap-download] skipped (canvas CORS-tainted):", err && err.message ? err.message : err);
    }
  }

  const timer = setInterval(tryDownloadSnapshot, 500);
  tryDownloadSnapshot();
  window.__stopSnapDownload = () => clearInterval(timer);
})();