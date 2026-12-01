(() => {
  "use strict";

  let capturedOnce = false;

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function showThumbInConsole(src, w = 220, h = 124) {
    if (!src || !/^data:image\//i.test(src)) return;
    const safeUrl = src.replace(/"/g, "%22");
    console.log(
      "%c ",
      [
        "display:inline-block",
        `width:${w}px`,
        `height:${h}px`,
        `background-image:url("${safeUrl}")`,
        "background-size:contain",
        "background-repeat:no-repeat",
        "background-position:center",
        "border:1px solid #888",
        "line-height:0",
        "font-size:0"
      ].join(";")
    );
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
      // Consider video "on/loaded" if playing, currentTime advanced, or media data is loaded/buffering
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

  async function tryViewportShot() {
    if (capturedOnce) return;
    if (isAdOn() || !isVideoNotLoadedOrPlaying()) return;

    const img = findStaticCoverImg();
    if (!img) return;

    const r = img.getBoundingClientRect();
    const w = Math.min(Math.round(r.width), 640);
    const h = Math.min(Math.round(r.height), 360);
    if (w < 40 || h < 40) return;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    try {
      ctx.drawImage(img, 0, 0, w, h);
      if (isMostlyBlankOrSolid(canvas)) return; // wait for real static cover pixels
      const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
      capturedOnce = true;
      console.log("[viewport-shot] captured before video load/play", { w, h, src: img.currentSrc || img.src }, img);
      showThumbInConsole(dataUrl, 220, 124);
    } catch (err) {
      // Canvas tainted by cross-origin image without CORS: fallback to fetch->blob->dataUrl if allowed
      const src = img.currentSrc || img.src;
      if (!src || src.startsWith("data:")) return;
      try {
        const res = await fetch(src, { mode: "cors", credentials: "omit" });
        if (!res.ok) return;
        const dataUrl = await blobToDataUrl(await res.blob());
        capturedOnce = true;
        console.log("[viewport-shot] fallback via fetch->dataUrl", { src }, img);
        showThumbInConsole(dataUrl, 220, 124);
      } catch {}
    }
  }

  const timer = setInterval(tryViewportShot, 400);
  tryViewportShot();
  console.log("Viewport pre-load capture running. Call window.__stopVpShot() to stop.");
  window.__stopVpShot = () => {
    clearInterval(timer);
    console.log("Viewport pre-load capture stopped.");
  };
})();