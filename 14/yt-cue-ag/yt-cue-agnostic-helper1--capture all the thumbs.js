(() => {
  "use strict";

  const TESTED_SRC = new WeakMap();
  const MIN_BOX = 60;
  const MIN_VISIBLE_RATIO = 0.5;

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function showThumbInConsole(src, w = 160, h = 90) {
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

  function visibleRatio(el) {
    const r = el.getBoundingClientRect();
    if (r.width < MIN_BOX || r.height < MIN_BOX) return 0;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;

    const ix = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const iy = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const visibleArea = ix * iy;
    const totalArea = r.width * r.height;
    return totalArea > 0 ? visibleArea / totalArea : 0;
  }

  function pickSrc(img) {
    return (
      img.currentSrc ||
      img.src ||
      img.dataset.src ||
      img.dataset.original ||
      ""
    ).trim();
  }

  async function testFetchThumbnail(img, src) {
    if (!src || src.startsWith("data:")) {
      return { ok: false, mode: "skip", reason: "empty or data-url", src };
    }

    try {
      const res = await fetch(src, { mode: "cors", credentials: "omit" });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await blobToDataUrl(blob);
        return {
          ok: true,
          mode: "fetch-cors",
          size: blob.size,
          type: blob.type,
          dataUrl,
          src
        };
      }
      return { ok: false, mode: "fetch-cors", reason: "HTTP " + res.status, src };
    } catch (fetchErr) {
      try {
        if (!img.complete || !img.naturalWidth) {
          return { ok: false, mode: "img-not-loaded", reason: String(fetchErr), src };
        }
        const c = document.createElement("canvas");
        c.width = Math.min(img.naturalWidth, 128);
        c.height = Math.min(img.naturalHeight, 128);
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        ctx.getImageData(0, 0, 1, 1);
        const dataUrl = c.toDataURL("image/jpeg", 0.8);
        return {
          ok: true,
          mode: "canvas-read",
          natural: `${img.naturalWidth}x${img.naturalHeight}`,
          dataUrl,
          src
        };
      } catch (canvasErr) {
        return {
          ok: false,
          mode: "blocked",
          reason: `fetch: ${fetchErr.message || fetchErr} | canvas: ${canvasErr.message || canvasErr}`,
          src
        };
      }
    }
  }

  async function scanViewport() {
    const imgs = [...document.querySelectorAll("img")];
    for (const img of imgs) {
      const ratio = visibleRatio(img);
      if (ratio < MIN_VISIBLE_RATIO) continue;

      const src = pickSrc(img);
      if (!src || TESTED_SRC.get(img) === src) continue;
      if (!img.complete || !img.naturalWidth) continue;

      TESTED_SRC.set(img, src);
      const result = await testFetchThumbnail(img, src);
      console.log(`[thumb-noplay] vis=${Math.round(ratio * 100)}%`, result, img);
      if (result.ok && result.dataUrl) {
        showThumbInConsole(result.dataUrl, 160, 90);
      }
    }
  }

  const timer = setInterval(scanViewport, 500);
  scanViewport();
  console.log("Thumbnail test started. Run window.__stopThumbTest() to stop.");
  window.__stopThumbTest = () => {
    clearInterval(timer);
    console.log("Thumbnail test stopped.");
  };
})();