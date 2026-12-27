// ==UserScript==
// @name         Hover Link Info
// @namespace    local.hover-link-info
// @version      1.0.0
// @description  Hover any link to see its visible text and its target address in a small balloon.
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  // ---- settings you may want to change ----
  const SHOW_DELAY_MS = 120;   // wait this long over a link before the balloon appears
  const MAX_TEXT = 300;        // longest link text shown (characters)
  const MAX_URL = 600;         // longest address shown (characters)
  const OFFSET = 14;           // distance between the cursor and the balloon (px)

  // The balloon lives in its own shadow root so the page's CSS cannot restyle it.
  const host = document.createElement("div");
  host.style.cssText = "all:initial; position:fixed; left:0; top:0; z-index:2147483647; pointer-events:none;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
    <style>
      .tip {
        position: fixed; display: none; max-width: min(480px, calc(100vw - 16px));
        box-sizing: border-box; padding: 6px 9px; border-radius: 4px;
        background: #1f2328; color: #f0f3f6; border: 1px solid #4a5159;
        box-shadow: 0 6px 20px rgba(0,0,0,.35);
        font: 12px/1.4 "Segoe UI", Tahoma, sans-serif;
        pointer-events: none; overflow-wrap: anywhere;
      }
      .label { color: #8b949e; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
      .text { margin-bottom: 4px; white-space: pre-wrap; }
      .url  { font: 11px/1.4 Consolas, "Courier New", monospace; color: #79c0ff; }
    </style>
    <div class="tip" id="tip">
      <div class="label">Text</div><div class="text" id="text"></div>
      <div class="label">Address</div><div class="url" id="url"></div>
    </div>`;
  const tip = root.getElementById("tip");
  const textEl = root.getElementById("text");
  const urlEl = root.getElementById("url");

  let current = null;     // the link the pointer is over
  let showTimer = 0;
  let mouse = { x: 0, y: 0 };
  let raf = 0;

  function attach() {
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
  }

  function clip(value, max) {
    const chars = Array.from(value);
    return chars.length > max ? chars.slice(0, max).join("") + "\u2026" : value;
  }

  function describeLink(link) {
    // Visible text first; for image-only links fall back to alt / title / aria-label.
    let text = (link.innerText || link.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) {
      const img = link.querySelector && link.querySelector("img[alt]");
      text = (img && img.getAttribute("alt")) || link.getAttribute("aria-label") ||
             link.getAttribute("title") || "";
      text = text.replace(/\s+/g, " ").trim();
      if (text) text = "(" + text + ")";
    }
    if (!text) text = "(no text)";

    const raw = link.getAttribute("href") || "";
    let address = raw;
    try { address = new URL(raw, document.baseURI).href; } catch (_) {}
    return { text: clip(text, MAX_TEXT), address: clip(address, MAX_URL) };
  }

  function position() {
    raf = 0;
    if (tip.style.display === "none" || !tip.style.display) return;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = mouse.x + OFFSET;
    let y = mouse.y + OFFSET;
    if (x + w > window.innerWidth - 8) x = Math.max(8, mouse.x - w - OFFSET);   // flip to the left
    if (y + h > window.innerHeight - 8) y = Math.max(8, mouse.y - h - OFFSET);  // flip above
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }

  function schedulePosition() {
    if (!raf) raf = requestAnimationFrame(position);
  }

  function show(link) {
    const info = describeLink(link);
    textEl.textContent = info.text;      // textContent only: page text is never parsed as HTML
    urlEl.textContent = info.address;
    attach();
    tip.style.display = "block";
    position();
  }

  function hide() {
    clearTimeout(showTimer);
    showTimer = 0;
    current = null;
    tip.style.display = "none";
  }

  function linkFromEvent(event) {
    // composedPath() also finds links inside open shadow roots.
    const path = event.composedPath ? event.composedPath() : [];
    for (const node of path) {
      if (node instanceof Element && node.matches("a[href]")) return node;
    }
    return null;
  }

  document.addEventListener("mouseover", event => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    const link = linkFromEvent(event);
    if (!link) { if (current) hide(); return; }
    if (link === current) return;
    hide();
    current = link;
    showTimer = setTimeout(() => { if (current === link) show(link); }, SHOW_DELAY_MS);
  }, true);

  document.addEventListener("mousemove", event => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    if (current) schedulePosition();
  }, true);

  document.addEventListener("mouseout", event => {
    if (!current) return;
    const to = event.relatedTarget;
    if (to && current.contains(to)) return;      // moved onto a child of the same link
    hide();
  }, true);

  window.addEventListener("scroll", hide, true);
  window.addEventListener("blur", hide);
  document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); }, true);
})();
