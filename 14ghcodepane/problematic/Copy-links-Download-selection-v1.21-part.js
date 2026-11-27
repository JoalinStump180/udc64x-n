// ==UserScript==
// @name         Copy links / Download selection for github code  (Right-click on selection)
// @namespace    local.copy-links-in-selection
// @version      1.20
// @description  Fixed selection/bubble capture, HTML escaping, code themes, and narrow-screen overflow.
// @match        *://*/*
// @run-at       document-end
// @grant        none
// ==/UserScript==


// copyclip.js — Live-selection clipboard helper + right-click context menu item

(function () {
  "use strict";

  const MENU_ID = "__copyclip_live_menu__";
  const BAR_ID = "__copyclip_live_bar__";

  function getLiveSelectionText() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return "";
    return String(sel);
  }

  function selectionFragmentFromLiveSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    const frag = document.createDocumentFragment();
    let hasContent = false;

    for (let i = 0; i < sel.rangeCount; i++) {
      const range = sel.getRangeAt(i);
      if (!range.collapsed) {
        frag.appendChild(range.cloneContents());
        hasContent = true;
      }
    }

    if (hasContent) return frag;

    // Fallback using live text only when the range itself is collapsed
    const text = String(sel);
    if (text) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    return null;
  }

  function getLiveSelectionInfo() {
    const sel = window.getSelection();
    const text = getLiveSelectionText();
    const ranges =
      sel && sel.rangeCount > 0
        ? Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i))
        : [];

    return {
      text,
      ranges,
      fragment() {
        return selectionFragmentFromLiveSelection();
      },
      toString() {
        if (this.text) return this.text;
        return this.ranges.map((r) => r.toString()).join("");
      },
    };
  }

  function liveFragmentToHtml() {
    const frag = selectionFragmentFromLiveSelection();
    if (!frag) return "";
    const holder = document.createElement("div");
    holder.appendChild(frag);
    return holder.innerHTML;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function ensureBar() {
    let bar = document.getElementById(BAR_ID);
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.style.cssText = [
      "position:fixed", "top:8px", "left:50%", "transform:translateX(-50%)",
      "z-index:2147483647", "max-width:min(90vw,640px)", "padding:8px 14px",
      "border-radius:10px", "background:rgba(12,12,12,.82)", "color:#f3f3f3",
      "font:12px/1.35 Segoe UI,system-ui,sans-serif", "pointer-events:none",
      "box-shadow:0 4px 18px rgba(0,0,0,.28)"
    ].join(";");
    document.documentElement.appendChild(bar);
    return bar;
  }

  function toast(main, detail) {
    const bar = ensureBar();
    bar.innerHTML =
      `<div style="font-weight:700;font-size:13px">${escapeHtml(main)}</div>` +
      (detail ? `<div style="opacity:.82;margin-top:2px;overflow-wrap:anywhere">${escapeHtml(detail)}</div>` : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      if (bar.parentNode) bar.remove();
    }, 3000);
  }

  async function copyTextFallback(text) {
    if (!text) return false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyLiveSelectionToClipboard() {
    const frag = selectionFragmentFromLiveSelection();
    if (!frag) return false;

    const holder = document.createElement("div");
    holder.appendChild(frag);
    const html = holder.innerHTML;
    const plainText = getLiveSelectionText() || holder.textContent || "";

    if (!plainText && !html) return false;

    if (navigator.clipboard && typeof ClipboardItem !== "undefined" && html) {
      try {
        const item = new ClipboardItem({
          "text/plain": new Blob([plainText], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        });
        await navigator.clipboard.write([item]);
        return true;
      } catch (_) {}
    }

    return copyTextFallback(plainText || holder.textContent || "");
  }

  function hideMenu() {
    document.getElementById(MENU_ID)?.remove();
  }

  function showMenu(x, y) {
    hideMenu();
    const info = getLiveSelectionInfo();
    const hasSel = Boolean(info.toString().trim() || info.ranges.length > 0);

    const menu = document.createElement("div");
    menu.id = MENU_ID;
    menu.style.cssText = [
      "position:fixed",
      `left:${Math.min(x, Math.max(8, window.innerWidth - 260))}px`,
      `top:${Math.min(y, Math.max(8, window.innerHeight - 100))}px`,
      "z-index:2147483647", "min-width:230px", "background:#fff", "color:#111",
      "border:1px solid #d0d0d0", "border-radius:8px", "box-shadow:0 8px 24px rgba(0,0,0,.18)",
      "font:13px/1.4 Segoe UI,system-ui,sans-serif", "overflow:hidden"
    ].join(";");

    const items = [
      {
        label: "Copy live selection (HTML + text)",
        enabled: hasSel,
        action: async () => {
          const ok = await copyLiveSelectionToClipboard();
          const preview = getLiveSelectionText().replace(/\s+/g, " ").trim().slice(0, 80);
          toast(ok ? "copied live selection" : "copy failed", preview);
        },
      },
    ];

    for (const it of items) {
      const row = document.createElement("div");
      row.textContent = it.label;
      row.style.cssText =
        "padding:9px 12px;cursor:" +
        (it.enabled ? "pointer" : "default") +
        ";" +
        (it.enabled ? "" : "opacity:.45;");
      if (it.enabled) {
        row.onmouseenter = () => { row.style.background = "#f0f4ff"; };
        row.onmouseleave = () => { row.style.background = "transparent"; };
        row.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); };
        row.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideMenu();
          await it.action();
        };
      }
      menu.appendChild(row);
    }

    document.documentElement.appendChild(menu);
  }

  document.addEventListener("contextmenu", (e) => {
    if (!e.ctrlKey) return;
    const info = getLiveSelectionInfo();
    if (!info.toString().trim() && !info.ranges.length) {
      hideMenu();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    showMenu(e.clientX + 4, e.clientY + 4);
  }, true);

  document.addEventListener("click", hideMenu, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideMenu();
  });
  window.addEventListener("scroll", hideMenu, true);

  window.CopyClipLive = {
    getLiveSelectionText,
    selectionFragmentFromLiveSelection,
    getLiveSelectionInfo,
    liveFragmentToHtml,
    copyLiveSelectionToClipboard,
  };
})();