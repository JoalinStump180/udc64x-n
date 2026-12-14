(() => {
  "use strict";

  const SEEN_COVER = new WeakSet();

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function showThumbInConsole(src, w = 200, h = 112) {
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

  function extractCssUrl(el) {
    const bg = getComputedStyle(el).backgroundImage || "";
    const m = bg.match(/url\(["']?(.*?)["']?\)/i);
    return m ? m[1].trim() : "";
  }

  function findPlayerCoverCandidates(video) {
    const vr = video.getBoundingClientRect();
    const minW = Math.max(200, vr.width * 0.4);
    const minH = Math.max(110, vr.height * 0.4);
    const candidates = [];

    // 1. Direct video.poster attribute
    const poster = (video.getAttribute("poster") || video.poster || "").trim();
    if (poster) {
      candidates.push({ kind: "video-poster", el: video, src: poster, area: vr.width * vr.height });
    }

    // 2. Large cover <img> or CSS background inside nearby player container
    const scope =
      video.closest("[class*='player' i], [id*='player' i], [class*='video' i]") ||
      video.parentElement;

    if (scope && vr.width >= 200 && vr.height >= 110) {
      for (const el of scope.querySelectorAll("img, div")) {
        if (el === video || el.contains(video)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) continue;

        const src =
          el.tagName === "IMG"
            ? (el.currentSrc || el.src || el.dataset.src || "").trim()
            : extractCssUrl(el);

        if (src) {
          candidates.push({
            kind: el.tagName === "IMG" ? "cover-img" : "cover-bg",
            el,
            src,
            area: r.width * r.height
          });
        }
      }
    }

    candidates.sort((a, b) => b.area - a.area);
    return candidates;
  }

  async function readImageDataUrl(imgOrEl, src) {
    if (!src || src.startsWith("data:")) return "";

    try {
      const res = await fetch(src, { mode: "cors", credentials: "omit" });
      if (res.ok) {
        return await blobToDataUrl(await res.blob());
      }
    } catch {}

    if (imgOrEl && imgOrEl.tagName === "IMG" && imgOrEl.complete && imgOrEl.naturalWidth > 0) {
      try {
        const c = document.createElement("canvas");
        c.width = Math.min(imgOrEl.naturalWidth, 320);
        c.height = Math.min(imgOrEl.naturalHeight, 180);
        const ctx = c.getContext("2d");
        ctx.drawImage(imgOrEl, 0, 0, c.width, c.height);
        ctx.getImageData(0, 0, 1, 1);
        return c.toDataURL("image/jpeg", 0.8);
      } catch {}
    }

    return "";
  }

  async function scanPlayerCovers() {
    for (const video of document.querySelectorAll("video")) {
      // Pre-load / before-start check: video hasn't started playing yet
      const beforeStart = video.paused && video.currentTime === 0 && video.readyState <= 2;
      if (!beforeStart) continue;

      const candidates = findPlayerCoverCandidates(video);
      for (const cand of candidates) {
        if (SEEN_COVER.has(cand.el)) continue;
        SEEN_COVER.add(cand.el);

        const dataUrl = await readImageDataUrl(cand.el, cand.src);
        console.log("[player-cover]", {
          kind: cand.kind,
          src: cand.src,
          hasPreview: Boolean(dataUrl),
          readyState: video.readyState,
          networkState: video.networkState
        }, cand.el);

        if (dataUrl) {
          showThumbInConsole(dataUrl, 200, 112);
        }
        break; // take the single largest cover candidate for this video
      }
    }
  }

  const timer = setInterval(scanPlayerCovers, 400);
  scanPlayerCovers();
  console.log("Pre-load player cover scanner started. Call window.__stopCoverScan() to stop.");
  window.__stopCoverScan = () => {
    clearInterval(timer);
    console.log("Pre-load player cover scanner stopped.");
  };
})();