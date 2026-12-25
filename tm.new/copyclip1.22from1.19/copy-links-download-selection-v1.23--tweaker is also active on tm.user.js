// ==UserScript==
// @name         Copy links / Download selection 1.22 from 1.19 modified 
// @namespace    local.copy-links-in-selection
// @version      1.23+tweaker
// @description  v1.22: route every selection action through one fragment builder and capture selections inside frames.
// @match        *://*/*
// @run-at       document-end
// @allFrames    true
// @grant        none
// ==/UserScript==





//this is ok , now summary why the past version fails to copy text   ?9:01 PMWhy the earlier version failedThe old check was:JavaScriptconst hasSel = !!(window.getSelection && String(window.getSelection()).trim());This fails on many pages (especially YouTube) for two reasons:
//Timing

//On contextmenu the browser or the site has often already cleared or collapsed the selection.

//By the time your listener runs, window.getSelection() is empty even though you just highlighted text.
//String(selection) is unreliable

//String(window.getSelection()) does not always return the selected text.

//On some sites / shadow-DOM / custom elements it returns "" even when a real range exists.

//So a perfectly valid single-line selection looked like “nothing selected”.
//The v1.3 fix stores the selection on mouseup / selectionchange (while it is still alive) and re-uses those saved ranges when the right-click happens. That is why it now works.


(function () {
  "use strict";

  const MENU_ID = "__copy_links_menu__";
  const BAR_ID = "__copy_links_bar__";

  // Store the last non-collapsed selection so contextmenu can still see it
  let lastSelectionText = "";
  let lastRanges = [];
  // Frozen snapshot of the selection that triggered the current Ctrl+right-click menu.
  let menuSelectionSnapshot = null;

  function captureSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      lastRanges = [];
      for (let i = 0; i < sel.rangeCount; i++) {
        lastRanges.push(sel.getRangeAt(i).cloneRange());
      }
      // Range text is a useful fallback on pages where String(selection) is empty.
      lastSelectionText = String(sel) || lastRanges.map((r) => r.toString()).join("");
    }
  }

  // Capture as early as possible
  document.addEventListener("selectionchange", captureSelection, true);
  document.addEventListener("mouseup", captureSelection, true);
  document.addEventListener("pointerup", captureSelection, true);
  document.addEventListener("keyup", captureSelection, true);
  window.addEventListener("blur", captureSelection, true);

  // The single selection entry point for every action. It prefers the frozen
  // menu snapshot (so clicking the menu cannot replace the selection), then
  // the browser's current live selection, and finally the last captured ranges.
  // Metadata is attached to the fragment so link/text actions use the same
  // selection source rather than taking a separate selection-getter path.
  function selectionFragmentFromLiveSelection_ori(withStyles = false) {
    let ranges = menuSelectionSnapshot?.ranges?.length
      ? menuSelectionSnapshot.ranges.map((r) => {
          try { return r.cloneRange(); } catch { return null; }
        }).filter(Boolean)
      : null;

    let liveText = menuSelectionSnapshot?.text || "";
    if (!ranges?.length) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        ranges = Array.from({ length: sel.rangeCount }, (_, i) => {
          try { return sel.getRangeAt(i).cloneRange(); } catch { return null; }
        }).filter(Boolean);
        liveText = String(sel) || ranges.map((r) => r.toString()).join("");
      }
    }

    // The saved-selection fallback is intentionally resolved HERE, inside this
    // fragment builder. No caller receives { text, ranges } or has a second
    // selection path to follow.
    if (!ranges?.length) {
      ranges = lastRanges.map((r) => {
        try { return r.cloneRange(); } catch { return null; }
      }).filter(Boolean);
      liveText = liveText || lastSelectionText;
    }

    ranges = (ranges || []).filter((range) => {
      try {
        return range.startContainer?.isConnected && range.endContainer?.isConnected;
      } catch {
        return false;
      }
    });

    const tagged = [];
    if (withStyles) {
      for (const range of ranges) {
        const root = range.commonAncestorContainer.nodeType === 1
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
        if (!root) continue;
        const candidates = [root, ...root.querySelectorAll("*")];
        for (const el of candidates) {
          try {
            if (range.intersectsNode(el) && !el.hasAttribute("data-saved-style")) {
              el.setAttribute("data-saved-style", getInlineCss(el));
              tagged.push(el);
            }
          } catch {}
        }
      }
    }

    const frag = document.createDocumentFragment();
    let hasContent = false;
    for (const range of ranges) {
      try {
        if (!range.collapsed) {
          frag.appendChild(range.cloneContents());
          hasContent = true;
        }
      } catch {}
    }
    for (const el of tagged) el.removeAttribute("data-saved-style");

    const text = liveText || ranges.map((r) => r.toString()).join("") || lastSelectionText;
    if (!hasContent && text.trim()) frag.appendChild(document.createTextNode(text));

    // All downstream actions consume this fragment and its associated metadata.
    frag.__selectionRanges = ranges;
    frag.__selectionText = text;
    return hasContent || text.trim() ? frag : null;
  }
  
  
  
  
  
    const MAX_STYLE_NODES = 1500;

  function selectionFragmentFromLiveSelection(withStyles = false) {
    // Prefer the live selection first when it is non-collapsed so multi-comment
    // highlights do not get stuck on a stale or empty menu snapshot.
    let ranges = null;
    let liveText = "";

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      ranges = Array.from({ length: sel.rangeCount }, (_, i) => {
        try { return sel.getRangeAt(i).cloneRange(); } catch { return null; }
      }).filter(Boolean);
      liveText = String(sel) || ranges.map((r) => r.toString()).join("");
    }

    if (!ranges?.length && menuSelectionSnapshot?.ranges?.length) {
      ranges = menuSelectionSnapshot.ranges.map((r) => {
        try { return r.cloneRange(); } catch { return null; }
      }).filter(Boolean);
      liveText = menuSelectionSnapshot.text || liveText;
    }

    if (!ranges?.length) {
      ranges = lastRanges.map((r) => {
        try { return r.cloneRange(); } catch { return null; }
      }).filter(Boolean);
      liveText = liveText || lastSelectionText;
    }

    ranges = (ranges || []).filter((range) => {
      try {
        return range.startContainer?.isConnected && range.endContainer?.isConnected;
      } catch {
        return false;
      }
    });

    const tagged = [];
    if (withStyles) {
      let styledCount = 0;
      for (const range of ranges) {
        const root = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
        if (!root || typeof root.querySelectorAll !== "function") continue;

        const candidates = [root, ...root.querySelectorAll("*")];
        if (candidates.length > MAX_STYLE_NODES) {
          console.warn("[CopyLinks] Skipping inline style walk for large selection:", candidates.length);
          continue;
        }

        for (const el of candidates) {
          if (styledCount >= MAX_STYLE_NODES) break;
          if (el.nodeType !== Node.ELEMENT_NODE) continue;
          const tag = el.tagName;
          if (tag === "SVG" || tag === "PATH" || tag === "USE" || tag === "G") continue;
          try {
            if (range.intersectsNode(el) && !el.hasAttribute("data-saved-style")) {
              el.setAttribute("data-saved-style", getInlineCss(el));
              tagged.push(el);
              styledCount++;
            }
          } catch {}
        }
      }
    }

    const frag = document.createDocumentFragment();
    let hasContent = false;
    for (const range of ranges) {
      try {
        if (!range.collapsed) {
          frag.appendChild(range.cloneContents());
          hasContent = true;
        }
      } catch (err) {
        console.warn("[CopyLinks] range.cloneContents() failed:", err);
      }
    }

    for (const el of tagged) {
      try { el.removeAttribute("data-saved-style"); } catch {}
    }

    const text = liveText || ranges.map((r) => r.toString()).join("") || lastSelectionText;
    if (!hasContent && text.trim()) frag.appendChild(document.createTextNode(text));

    frag.__selectionRanges = ranges;
    frag.__selectionText = text;
    return hasContent || text.trim() ? frag : null;
  }

  function hasRealSelection() {
    const frag = selectionFragmentFromLiveSelection(false);
    return !!(frag && (frag.__selectionText || frag.textContent || "").trim());
  }

  function absUrl(href) {
    try {
      return new URL(href, location.href).href;
    } catch {
      return "";
    }
  }

  function closestLink(node) {
    while (node && node !== document && node !== document.documentElement) {
      if (node.nodeType === 1 && node.tagName === "A" && node.hasAttribute("href")) {
        return node;
      }
      node = node.parentNode || node.parentElement;
    }
    return null;
  }

  function linksInSelection() {
    const frag = selectionFragmentFromLiveSelection(false);
    const ranges = frag?.__selectionRanges || [];
    const urls = [];
    const seen = new Set();

    function add(href) {
      const u = absUrl(href);
      if (!u || seen.has(u)) return;
      seen.add(u);
      urls.push(u);
    }

    if (!ranges.length) return urls;

    frag.querySelectorAll?.("a[href]").forEach((a) => add(a.getAttribute("href")));
    for (const range of ranges) {
      add(closestLink(range.startContainer)?.getAttribute?.("href"));
      add(closestLink(range.endContainer)?.getAttribute?.("href"));
      add(closestLink(range.commonAncestorContainer)?.getAttribute?.("href"));
    }
    return urls;
  }






  function selectionFragment_original() {
    return selectionFragmentFromLiveSelection(false);
  }

  function fragmentToHtml_original(frag) {
    if (!frag) return "";
    const div = document.createElement("div");
    div.appendChild(frag.cloneNode(true));
    div.querySelectorAll("a[href]").forEach((a) => {
      const abs = absUrl(a.getAttribute("href"));
      if (abs) a.setAttribute("href", abs);
    });
    div.querySelectorAll("img[src]").forEach((img) => {
      const abs = absUrl(img.getAttribute("src"));
      if (abs) img.setAttribute("src", abs);
    });
    return div.innerHTML;
  }
const STYLE_PROPS = [
  "color", "background-color", "font-family", "font-size", "font-weight",
  "font-style", "text-decoration", "line-height", "letter-spacing",
  "text-align", "border", "border-radius"
];

function getInlineCss(el) {
  const cs = window.getComputedStyle(el);
  const rules = [];
  for (const prop of STYLE_PROPS) {
    const val = cs.getPropertyValue(prop);
    // Skip transparent backgrounds to avoid ugly overlapping boxes
    if (prop === "background-color" && (val === "rgba(0, 0, 0, 0)" || val === "transparent")) {
      continue;
    }
    if (val) rules.push(`${prop}:${val}`);
  }
  return rules.join(";");
}

function fragmentToHtml(frag) {
  if (!frag) return "";
  const div = document.createElement("div");
  div.appendChild(frag.cloneNode(true));

  // Promote captured typography/visual styles to real inline styles.
  div.querySelectorAll("[data-saved-style]").forEach((el) => {
    const saved = el.getAttribute("data-saved-style");
    const existing = el.getAttribute("style") || "";
    el.setAttribute("style", existing ? `${saved};${existing}` : saved);
    el.removeAttribute("data-saved-style");
  });

  // Always vertical serialization: no side-by-side pane reconstruction.
  // Content stays in document order; export CSS owns all layout.

  // Always strip layout geometry so the export CSS owns positioning.
  // This keeps buttons small and vertical stacks vertical.
  const layoutProps = [
    "display", "position", "top", "right", "bottom", "left", "inset",
    "width", "min-width", "max-width", "height", "min-height", "max-height",
    "flex", "flex-basis", "flex-grow", "flex-shrink", "flex-flow", "flex-direction",
    "align-items", "align-self", "justify-content", "justify-self",
    "order", "grid", "grid-area", "grid-template-columns", "grid-template-rows",
    "grid-column", "grid-row", "gap", "column-gap", "row-gap",
    "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
    "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
    "overflow", "overflow-x", "overflow-y", "transform", "translate",
    "z-index", "contain", "float", "box-sizing", "white-space"
  ];
  div.querySelectorAll("[style]").forEach(el => {
    layoutProps.forEach(prop => el.style.removeProperty(prop));
    if (!el.getAttribute("style") || !el.getAttribute("style").trim()) el.removeAttribute("style");
  });

  div.querySelectorAll("a[href]").forEach((a) => {
    const abs = absUrl(a.getAttribute("href"));
    if (abs) a.setAttribute("href", abs);
  });
  div.querySelectorAll("img[src]").forEach((img) => {
    const abs = absUrl(img.getAttribute("src"));
    if (abs) img.setAttribute("src", abs);
  });
  return div.innerHTML;
}
  function fragmentToMarkdown(frag) {
    if (!frag) return "";
    const div = document.createElement("div");
    div.appendChild(frag.cloneNode(true));

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.nodeValue || "")
          .replace(/[ \t]+/g, " ")
          .replace(/\r\n/g, "\n")
          .replace(/\r/g, "\n");
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";

      const tag = node.tagName;
      const children = Array.from(node.childNodes).map(walk).join("");

      if (tag === "BR") return "\n";
      if (tag === "P" || tag === "DIV" || tag === "ARTICLE" || tag === "SECTION") {
        const trimmed = children.replace(/^\s+|\s+$/g, "");
        return trimmed ? trimmed + "\n\n" : "";
      }
      if (/^H[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        return "#".repeat(level) + " " + children.trim() + "\n\n";
      }
      if (tag === "STRONG" || tag === "B") return "**" + children.trim() + "**";
      if (tag === "EM" || tag === "I") return "*" + children.trim() + "*";
      if (tag === "CODE") return "`" + children.trim() + "`";
      if (tag === "PRE") return "```\n" + children.replace(/^\s+|\s+$/g, "") + "\n```\n\n";
      if (tag === "A") {
        const href = absUrl(node.getAttribute("href")) || node.getAttribute("href") || "";
        const text = children.trim() || href;
        return href ? `[${text}](${href})` : text;
      }
      if (tag === "IMG") {
        const src = absUrl(node.getAttribute("src")) || node.getAttribute("src") || "";
        const alt = node.getAttribute("alt") || "";
        return src ? `![${alt}](${src})` : "";
      }
      if (tag === "LI") return "- " + children.trim() + "\n";
      if (tag === "UL" || tag === "OL") return children + "\n";
      if (tag === "BLOCKQUOTE") {
        return children.trim().split("\n").map(line => "> " + line).join("\n") + "\n\n";
      }
      return children;
    }

    return walk(div).replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  function ensureBar() {
    let bar = document.getElementById(BAR_ID);
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.style.cssText = [
      "position:fixed","top:8px","left:50%","transform:translateX(-50%)",
      "z-index:2147483647","max-width:min(90vw,720px)","padding:8px 14px",
      "border-radius:10px","background:rgba(12,12,12,.75)","color:#f3f3f3",
      "font:12px/1.35 Segoe UI,system-ui,sans-serif","pointer-events:none",
      "box-shadow:0 4px 18px rgba(0,0,0,.28)"
    ].join(";");
    document.documentElement.appendChild(bar);
    return bar;
  }

  function toast(main, detail) {
    const bar = ensureBar();
    // YouTube enforces Trusted Types, so assigning a string to innerHTML throws.
    const head = document.createElement("div");
    head.style.cssText = "font-weight:700;font-size:13px";
    head.textContent = main;
    const sub = document.createElement("div");
    sub.style.cssText = "opacity:.8;margin-top:2px;word-break:break-all";
    sub.textContent = detail || "";
    bar.replaceChildren(head, sub);
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { if (bar.parentNode) bar.remove(); }, 3500);
  }

  function escapeHtml(s) {
    const map = { "\u0026": "\u0026amp;", "<": "\u0026lt;", ">": "\u0026gt;", '"': "\u0026quot;" };
    return String(s).replace(/[\u0026<>"]/g, (c) => map[c]);
  }

  function filenameBase() {
    const title = (document.title || "page").replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/[. ]+$/g, "").trim().slice(0, 80) || "page";
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const stamp = now.getFullYear() + pad(now.getMonth()+1) + pad(now.getDate()) + "-" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    return `${title} - ${stamp}`;
  }

  /* ---- long-press layout tweaker, embedded into exported HTML ---- */
  function lpTweakerMain() {
    'use strict';
    if (window.__lpTweaker2) return;
    window.__lpTweaker2 = true;

    const HOLD_MS = 2000;   // hold time
    const MOVE_TOL = 6;     // px of movement that cancels the hold

    let timer = null, sx = 0, sy = 0, holdFired = false;
    let host = null, shadow = null, base = null, trail = [];
    let checked = new Set(), tagOn = false;
    const rules = new Map();            // selector -> { w, l }   (lives until page reload)
    let ruleStyle = null, hlStyle = null;

    /* ---------- long-press detection ---------- */
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };

    document.addEventListener('pointerdown', (e) => {
      if (host && e.composedPath().includes(host)) return;
      if (host) closePanel();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!(e.target instanceof Element)) return;
      cancel();
      sx = e.clientX; sy = e.clientY;
      const t = e.target;
      timer = setTimeout(() => { timer = null; holdFired = true; openPanel(pickBlock(t), sx, sy); }, HOLD_MS);
    }, true);
    document.addEventListener('pointermove', (e) => {
      if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > MOVE_TOL) cancel();
    }, true);
    ['pointerup', 'pointercancel', 'dragstart', 'scroll'].forEach(ev =>
      document.addEventListener(ev, () => { cancel(); if (ev === 'pointerup') setTimeout(() => (holdFired = false), 60); }, true));
    document.addEventListener('click', (e) => { if (holdFired) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('contextmenu', (e) => { if (holdFired) e.preventDefault(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && host) closePanel(); }, true);

    function pickBlock(t) {                       // inline elements ignore width -> climb to a block
      let el = t;
      while (el && el !== document.body) {
        const d = getComputedStyle(el).display;
        if (d !== 'inline' && d !== 'contents') break;
        el = el.parentElement;
      }
      return el || t;
    }

    /* ---------- selector + injected CSS ---------- */
    function selector() {
      const parts = [];
      if (tagOn) parts.push(base.tagName.toLowerCase());
      checked.forEach(c => parts.push('.' + CSS.escape(c)));
      return parts.join('');
    }
    function styleEl(id) {
      const s = document.createElement('style');
      s.id = id;
      (document.head || document.documentElement).appendChild(s);
      return s;
    }
    function renderRules() {
      if (!ruleStyle || !ruleStyle.isConnected) ruleStyle = styleEl('__lp_rules');
      let css = '';
      rules.forEach((r, sel) => {
        const d = [];
        if (r.w != null) d.push(`width:${r.w}px!important`, `max-width:${r.w}px!important`,
                                `min-width:${r.w}px!important`, `flex:0 0 ${r.w}px!important`);
        if (r.l != null) d.push(`line-height:${r.l}!important`);
        if (r.b != null) {
          const txt = r.b < 50 ? '#eee' : '#111';             // keep text readable on the chosen background
          d.push(`background-color:hsl(0 0% ${r.b}%)!important`, 'background-image:none!important', `color:${txt}!important`);
          css += `${sel} *{color:${txt}!important}\n`;
        }
        if (d.length) css += `${sel}{${d.join(';')}}\n`;
      });
      ruleStyle.textContent = css;
    }
    function renderHl(sel) {                      // dashed outline on every match while the panel is open
      if (!hlStyle || !hlStyle.isConnected) hlStyle = styleEl('__lp_hl');
      hlStyle.textContent = sel ? `${sel}{outline:2px dashed #ff9f1a!important;outline-offset:-2px!important}` : '';
    }

    /* ---------- panel UI (shadow DOM) ---------- */
    function openPanel(el, x, y) {
      closePanel();
      trail = [];
      host = document.createElement('div');
      host.style.cssText = 'all:initial;position:fixed;left:0;top:0;z-index:2147483647;';
      shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          .p{position:fixed;font:12px/1.4 system-ui,sans-serif;color:#eee;background:#222;border:1px solid #555;
             border-radius:8px;padding:8px 10px;width:290px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
          .top{display:flex;gap:4px;align-items:center;margin-bottom:6px}
          .cnt{flex:1;color:#9cf}.cnt.warn{color:#ff7b72}
          button{font:inherit;color:#eee;background:#444;border:1px solid #666;border-radius:4px;padding:1px 6px;cursor:pointer}
          button:hover{background:#555}
          .chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;max-height:70px;overflow:auto}
          .chips label{display:inline-flex;gap:3px;align-items:center;background:#333;border:1px solid #555;border-radius:10px;padding:0 6px;cursor:pointer}
          .chips label.on{background:#3a4a2a;border-color:#7a5}
          .row{display:grid;grid-template-columns:62px 1fr 46px;gap:6px;align-items:center;margin:4px 0}
          input[type=range]{width:100%;margin:0}
          .v{text-align:right;color:#ccc}
        </style>
        <div class="p">
          <div class="top">
            <span class="cnt" id="cnt"></span>
            <button data-a="up" title="use the parent element">&uarr;</button>
            <button data-a="down" title="back to the child">&darr;</button>
            <button data-a="reset" title="remove the rule for this selector">Reset</button>
            <button data-a="resetall" title="remove all rules from this session">All</button>
            <button data-a="close">&times;</button>
          </div>
          <div class="chips" id="chips"></div>
          <div class="row"><span>X width</span><input id="w" type="range" min="40" max="2000" step="1"><span class="v" id="wv"></span></div>
          <div class="row"><span>Y line-h</span><input id="l" type="range" min="0.8" max="3.5" step="0.05"><span class="v" id="lv"></span></div>
          <div class="row"><span title="background: light (left) to dark (right); text colour flips automatically">Bg shade</span><input id="b" type="range" min="0" max="100" step="1"><span class="v" id="bv"></span></div>
        </div>`;
      document.documentElement.appendChild(host);

      const $ = (s) => shadow.querySelector(s);
      $('#w').addEventListener('input', () => setRule('w', +$('#w').value));
      $('#l').addEventListener('input', () => setRule('l', +$('#l').value));
      $('#b').addEventListener('input', () => setRule('b', 100 - +$('#b').value));   // slider = darkness, rule stores lightness
      shadow.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('button')?.dataset.a;
        if (!a) return;
        if (a === 'close') closePanel();
        else if (a === 'reset') { rules.delete(selector()); renderRules(); refresh(); }
        else if (a === 'resetall') { rules.clear(); renderRules(); refresh(); }
        else if (a === 'up' && base.parentElement && base !== document.documentElement) { trail.push(base); setBase(base.parentElement); }
        else if (a === 'down' && trail.length) setBase(trail.pop());
      });
      shadow.addEventListener('change', (e) => {            // chip checkboxes
        const k = e.target.dataset.k;
        if (k === undefined) return;
        if (k === '__tag') tagOn = e.target.checked;
        else e.target.checked ? checked.add(k) : checked.delete(k);
        e.target.parentElement.classList.toggle('on', e.target.checked);
        refresh();
      });
      ['pointerdown', 'mousedown', 'click', 'keydown'].forEach(ev => host.addEventListener(ev, (e) => e.stopPropagation()));

      const p = $('.p');
      p.style.left = Math.max(8, Math.min(x + 12, innerWidth - 310)) + 'px';
      p.style.top = Math.max(8, Math.min(y + 12, innerHeight - 230)) + 'px';

      setBase(el);
    }

    function setBase(el) {                       // choose the element whose classes define the selector
      base = el;
      const classes = [...el.classList];
      checked = new Set(classes);                // default: every class -> "same class combination"
      tagOn = classes.length === 0;              // no classes -> fall back to the tag name
      const chips = shadow.querySelector('#chips');
      chips.innerHTML = '';
      const mk = (key, text, on) => {
        const l = document.createElement('label');
        l.className = on ? 'on' : '';
        const i = document.createElement('input');
        i.type = 'checkbox'; i.checked = on; i.dataset.k = key;
        l.append(i, text);
        chips.appendChild(l);
      };
      mk('__tag', '<' + el.tagName.toLowerCase() + '>', tagOn);
      classes.forEach(c => mk(c, '.' + c, true));
      refresh();
    }

    function refresh() {                         // selector changed -> update count, outline, sliders
      if (!shadow) return;
      const $ = (s) => shadow.querySelector(s);
      const sel = selector();
      let n = 0;
      if (sel) { try { n = document.querySelectorAll(sel).length; } catch (_) { n = 0; } }
      const cnt = $('#cnt');
      cnt.textContent = sel ? `${n} match${n === 1 ? '' : 'es'}` : 'select a class or tag';
      cnt.classList.toggle('warn', n > 150);
      renderHl(sel);
      $('#w').disabled = $('#l').disabled = $('#b').disabled = !sel;

      const r = (sel && rules.get(sel)) || {};
      const rect = base.getBoundingClientRect(), cs = getComputedStyle(base);
      const wpx = r.w ?? Math.round(rect.width);
      const fs = parseFloat(cs.fontSize) || 14;
      const lhPx = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight) || fs * 1.2;
      const lh = r.l ?? +(lhPx / fs).toFixed(2);
      const w = $('#w'), l = $('#l'), b = $('#b');
      b.value = 100 - Math.round(r.b ?? effectiveLightness(base));
      w.max = Math.max(Math.round(innerWidth * 1.5), wpx + 200);
      w.value = wpx;
      l.min = Math.min(0.8, lh); l.max = Math.max(3.5, lh);
      l.value = lh;
      readout();
    }
    function effectiveLightness(el) {            // lightness (0-100) of the background the element really sits on
      for (let n = el; n; n = n.parentElement) {
        const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
        if (!m) continue;
        const [r, g, b, a = 1] = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        if (a > 0.5) return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 * 100;
      }
      return 100;                                 // nothing opaque found -> assume white
    }
    function readout() {
      shadow.querySelector('#wv').textContent = shadow.querySelector('#w').value + 'px';
      shadow.querySelector('#lv').textContent = shadow.querySelector('#l').value;
      shadow.querySelector('#bv').textContent = shadow.querySelector('#b').value + '%';
    }
    function setRule(key, val) {
      const sel = selector();
      if (!sel) return;
      const r = rules.get(sel) || {};
      r[key] = val;
      rules.set(sel, r);
      renderRules();
      readout();
    }
    function closePanel() {
      if (hlStyle) hlStyle.textContent = '';     // keep the applied rules, drop only the outline
      if (host) host.remove();
      host = shadow = base = null; trail = [];
    }
  }
  const LP_TWEAKER_TAG = "<script>(" + lpTweakerMain.toString() + ")();<\/script>";

  function downloadBlob(content, mime, ext) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filenameBase() + ext;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
    toast(`downloaded ${ext}`, a.download);
  }

  async function copyUrls(urls) {
    const text = urls.join("\n");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function doCopyLinks() {
    const urls = linksInSelection();
    if (!urls.length) {
      toast("no links in selection", "highlight text that contains <a> links, then try again");
      return;
    }
    const ok = await copyUrls(urls);
    toast(ok ? `copied ${urls.length} link${urls.length === 1 ? "" : "s"}` : "copy failed",
          urls.slice(0, 6).join("  ·  ") + (urls.length > 6 ? " …" : ""));
  }



  // Export builder: walks the LIVE DOM and creates plain elements in an inert
  // document, so no site custom element (ytd-*) is ever cloned or upgraded.
  function getSelectionRanges() {
    const sel = window.getSelection();
    let ranges = [];
    if (sel && !sel.isCollapsed) {
      for (let i = 0; i < sel.rangeCount; i++) ranges.push(sel.getRangeAt(i).cloneRange());
    }
    if (!ranges.length) ranges = menuSelectionSnapshot?.ranges?.length ? menuSelectionSnapshot.ranges : lastRanges;
    return ranges.filter((r) => !r.collapsed && r.startContainer.isConnected && r.endContainer.isConnected);
  }

  function buildExportBody(ranges) {
    const out = document.implementation.createHTMLDocument("");
    const SKIP = /^(script|style|noscript|template|iframe|button|input|textarea|select)$/i;
    function walk(node, range, parent) {
      if (!range.intersectsNode(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        let start = 0, end = node.length;
        if (node === range.startContainer) start = range.startOffset;
        if (node === range.endContainer) end = range.endOffset;
        if (end > start) parent.appendChild(out.createTextNode(node.data.slice(start, end)));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP.test(node.localName)) return;
      if (node.id === MENU_ID || node.id === BAR_ID) return;
      const cs = window.getComputedStyle(node);
      if (cs.display === "none") return;
      let el;
      if (node.localName.includes("-")) {
        el = out.createElement(cs.display.startsWith("inline") || cs.display === "contents" ? "span" : "div");
        // The tweaker groups blocks by class, so keep the tag name and classes.
        el.setAttribute("class", `${node.localName} ${node.getAttribute("class") || ""}`.trim());
      } else {
        el = out.createElementNS(node.namespaceURI, node.localName);
        for (const a of node.attributes) {
          if (a.name === "style" || a.name === "id" || a.name.startsWith("on")) continue;
          try { el.setAttributeNS(a.namespaceURI, a.name, a.value); } catch {}
        }
      }
      for (const name of ["href", "src"]) {
        if (el.hasAttribute(name)) el.setAttribute(name, absUrl(el.getAttribute(name)));
      }
      if (node.namespaceURI === "http://www.w3.org/1999/xhtml") {
        const css = ["color", "font-weight", "font-style", "font-size", "text-decoration"]
          .map((p) => `${p}:${cs.getPropertyValue(p)}`);
        if (cs.whiteSpace.startsWith("pre")) css.push("white-space:pre-wrap");
        el.setAttribute("style", css.join(";"));
      }
      for (const child of node.childNodes) walk(child, range, el);
      parent.appendChild(el);
    }
    const holder = out.createElement("div");
    for (const range of ranges) {
      let root = range.commonAncestorContainer;
      if (root.nodeType === Node.TEXT_NODE) root = root.parentNode;
      walk(root, range, holder);
    }
    return holder.textContent.trim() || holder.querySelector("img,svg,math") ? holder.innerHTML : "";
  }

  function doDownloadHtml(codeTheme = "original") {
    const body = buildExportBody(getSelectionRanges());
    if (!body) {
      toast("nothing selected", "highlight some content first");
      return;
    }
    const themeClass = codeTheme === "dark"
      ? "gemini-code-theme-dark"
      : codeTheme === "light"
        ? "gemini-code-theme-light"
        : "gemini-code-theme-original";
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(document.title || "selection")}</title>
<style>
  :root{--export-max-width:1100px}
  *{box-sizing:border-box}
  html{width:100%;min-width:0}
  body{font:14px/1.55 system-ui,sans-serif;margin:0 auto;padding:24px;color:#202124;background:#fff;width:100%;max-width:var(--export-max-width);min-width:0}
  img,video,canvas,svg{max-width:100%;height:auto}
  /* cap every icon-like svg, including ones with only width or only height */
svg:not([width]), svg:not([height]) {
  width: 24px !important;
  height: 24px !important;
  max-width: 24px !important;
  max-height: 24px !important;
  flex: 0 0 auto !important;
}
  pre,code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
  pre{max-width:100%;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere}
  /* code blocks: inline computed styles (white-space:pre, min-width:max-content) and the
     [class*="chat"] nowrap rule above would otherwise clip long lines -> !important wins */
  pre, pre *, code { white-space: pre-wrap !important; overflow-wrap: anywhere !important; word-break: break-word !important; min-width: 0 !important; text-overflow: clip !important; }
  pre { max-width: 100% !important; overflow: visible !important; }
  [class*="scrollport"], [class*="code-block"], [class*="codeblock"] { overflow: visible !important; max-width: 100% !important; min-width: 0 !important; white-space: normal !important; text-overflow: clip !important; }
  table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}
</style>
</head>
<body class="${themeClass}">
${body}
${LP_TWEAKER_TAG}
</body>
</html>`;
    downloadBlob(html, "text/html;charset=utf-8", ".html");
  }

  function doDownloadHtml_ori(codeTheme = "original") {
    const frag = selectionFragmentFromLiveSelection(true);
    if (!frag) {
      toast("nothing selected", "highlight some content first");
      return;
    }
    const body = fragmentToHtml(frag);
    const themeClass = codeTheme === "dark"
      ? "gemini-code-theme-dark"
      : codeTheme === "light"
        ? "gemini-code-theme-light"
        : "gemini-code-theme-original";
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(document.title || "selection")}</title>
<style>
  :root{--export-max-width:1100px}
  *{box-sizing:border-box}
  html{width:100%;min-width:0}
  body{font:14px/1.55 system-ui,sans-serif;margin:0 auto;padding:24px;color:#202124;background:#fff;width:100%;max-width:var(--export-max-width);min-width:0}
  img,video,canvas,svg{max-width:100%;height:auto}
  /* Tight suppression: only small action buttons/icons, not whole panes */
  button[aria-label*="more" i],
  button[aria-label*="options" i],
  button[aria-label*="menu" i],
  button[aria-label*="thumbs" i],
  button[aria-label*="like" i],
  button[aria-label*="dislike" i],
  button[aria-label*="feedback" i],
  [role="button"][aria-label*="more" i],
  [role="button"][aria-label*="options" i],
  [class*="more-options"], [class*="thumbs-up"], [class*="thumbs-down"],
  svg[aria-label*="more" i], svg[aria-label*="thumbs" i] {
    display: none !important;
  }
  
  /* let text containers use the available width */
body :where(div, section, article, main, p, li, span, a, h1, h2, h3, h4, h5, h6):not(#__copy_links_menu__ *):not(#__copy_links_bar__ *) {
  width: auto !important;
  max-width: 100% !important;
  min-width: 0 !important;
}

/* flex/grid parents that squeeze children: stack them instead */
body :where(div, section, article):not(#__copy_links_menu__ *):not(#__copy_links_bar__ *) {
  display: block !important;
  float: none !important;
}

/* normal wrapping */
body * {
  white-space: normal;
  word-break: normal;
  overflow-wrap: anywhere;
  writing-mode: horizontal-tb;
  -webkit-line-clamp: unset;
}
    /* Dirty fix: shrink exported action/reply buttons & icons without collapsing text blocks */
  body :is(button, [role="button"], .yt-spec-button-shape-next, .yt-icon-button):not(#__copy_links_menu__ *):not(#__copy_links_bar__ *) {
    display: inline-flex !important;
    align-items: center !important;
    width: auto !important;
    min-width: 0 !important;
    max-width: 14em !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: 2.2em !important;
    padding: 2px 6px !important;
    font-size: 11px !important;
    line-height: 1.2 !important;
    overflow: hidden !important;
    white-space: nowrap !important;
    text-overflow: ellipsis !important;
  }
  body :is(svg, .icon):not(#__copy_links_menu__ *):not(#__copy_links_bar__ *) {
    width: 1em !important;
    height: 1em !important;
    max-width: 1em !important;
    max-height: 1em !important;
    flex: 0 0 auto !important;
  }

  
  /* Force any remaining buttons/icons to stay small */
 /* button, [role="button"], svg, .icon {
    max-width: 1.2em !important;
    max-height: 1.2em !important;
    width: 1.2em !important;
    height: 1.2em !important;
    vertical-align: middle;
  }
  */
  /* Force normal vertical stacking */
  div, section, article, main, aside, header, footer, nav { display: block; }
  /* Brutal-force: keep sidebar / chat titles on one line */
  aside, nav, [role="navigation"], [class*="sidebar"], [class*="sidenav"],
  [class*="chat"], [class*="title"], [class*="conversation"],
  .sidebar a, nav a, aside a, [role="navigation"] a {
    min-width: 40ch;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  pre,code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
  pre{max-width:100%;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere}
  /* code blocks: inline computed styles (white-space:pre, min-width:max-content) and the
     [class*="chat"] nowrap rule above would otherwise clip long lines -> !important wins */
  pre, pre *, code { white-space: pre-wrap !important; overflow-wrap: anywhere !important; word-break: break-word !important; min-width: 0 !important; text-overflow: clip !important; }
  pre { max-width: 100% !important; overflow: visible !important; }
  [class*="scrollport"], [class*="code-block"], [class*="codeblock"] { overflow: visible !important; max-width: 100% !important; min-width: 0 !important; white-space: normal !important; text-overflow: clip !important; }
  :not(pre)>code{white-space:pre-wrap;overflow-wrap:anywhere}
  table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}
  blockquote{margin:0 0 1em 1em;padding-left:1em;border-left:3px solid #ddd;color:#444}
  *, *::before, *::after {
  border-radius: 0 !important;
}



/* titles: heading inside a link → block, drop the stray <br> */
a > :is(h1,h2,h3,h4) { display:block; font-weight:400; line-height:1.3; margin:0 0 4px; }
a > :is(h1,h2,h3,h4) + br { display:none; }

/* line-clamped snippets: show normally */
[style*="line-clamp"] { display:block !important; -webkit-line-clamp:unset !important; max-width:100%; }

/* any element that directly holds an icon/favicon next to other content → icon + text row */
:is(div,span):has(> :is(img,svg)),
:is(div,span):has(> :is(div,span) > :is(img,svg):only-child) {
  display:flex; align-items:center; gap:8px; min-width:0;
}

/* size-less images are almost always icons or favicons; images with width/height attrs (maps, photos) are untouched */
img:not([width]):not([height]) { width:18px; height:18px; max-width:24px; max-height:24px; }

/* UI-only controls make no sense in a static export */
[role="button"], button, [aria-label*="feedback" i], [aria-label*="About this" i] { display:none !important; }

/* never squeeze text into narrow flex/grid children */
:is(div,section,article,p,span,li) { min-width:0; }








</style>
</head>
<body class="${themeClass}">
${body}
${LP_TWEAKER_TAG}
</body>
</html>`;
    downloadBlob(html, "text/html;charset=utf-8", ".html");
  }
  
  
  
  
  function doDownloadMd() {
    const frag = selectionFragmentFromLiveSelection(false);
    if (!frag) {
      toast("nothing selected", "highlight some content first");
      return;
    }
    const md = fragmentToMarkdown(frag);
    downloadBlob(md, "text/markdown;charset=utf-8", ".md");
  }

  async function doCopyMd() {
    const frag = selectionFragmentFromLiveSelection(false);
    if (!frag) {
      toast("nothing selected", "highlight some content first");
      return;
    }
    const md = fragmentToMarkdown(frag);
    const ok = await copyUrls([md]);
    toast(ok ? "copied Markdown" : "copy failed", md.slice(0, 80).replace(/\n/g, " "));
  }

  async function doCopyPlainText() {
    const frag = selectionFragmentFromLiveSelection(false);
    const text = frag?.__selectionText || frag?.textContent || "";
    if (!text || !text.trim()) {
      toast("nothing selected", "highlight some content first");
      return;
    }
    const ok = await copyUrls([text]);
    toast(ok ? "copied plain text" : "copy failed", text.slice(0, 80).replace(/\n/g, " "));
  }

  function hideMenu() {
    document.getElementById(MENU_ID)?.remove();
  }

  function showMenu(x, y) {
    hideMenu();
    const urls = linksInSelection();
    const hasSel = hasRealSelection();

    const menu = document.createElement("div");
    menu.id = MENU_ID;
    menu.style.cssText = [
      "position:fixed",
      `left:${Math.min(x, window.innerWidth - 280)}px`,
      `top:${Math.min(y, window.innerHeight - 140)}px`,
      "z-index:2147483647","min-width:240px","background:#fff","color:#111",
      "border:1px solid #d0d0d0","border-radius:8px","box-shadow:0 8px 24px rgba(0,0,0,.18)",
      "font:13px/1.4 Segoe UI,system-ui,sans-serif","overflow:hidden"
    ].join(";");

    const items = [
{ label: "Copy plain text", enabled: hasSel, action: doCopyPlainText },
      {
        label: urls.length ? `Copy ${urls.length} link${urls.length === 1 ? "" : "s"} in selection` : "Copy links in selection (none found)",
        enabled: urls.length > 0,
        action: doCopyLinks,
      },
      { label: "Download selection as HTML", enabled: hasSel, action: doDownloadHtml },
      { label: "Download HTML — original code colors", enabled: hasSel, action: () => doDownloadHtml("original") },
      { label: "Download HTML — dark code blocks", enabled: hasSel, action: () => doDownloadHtml("dark") },
      { label: "Download HTML — light code blocks", enabled: hasSel, action: () => doDownloadHtml("light") },
      { label: "Download selection as Markdown", enabled: hasSel, action: doDownloadMd },
      { label: "Copy Markdown to clipboard", enabled: hasSel, action: doCopyMd },
      { label: "Copy plain text", enabled: hasSel, action: doCopyPlainText },
    ];

    for (const it of items) {
      const item = document.createElement("div");
      item.textContent = it.label;
      item.style.cssText = "padding:9px 12px;cursor:" + (it.enabled ? "pointer" : "default") + ";" + (it.enabled ? "" : "opacity:.45;");
      if (it.enabled) {
        item.onmouseenter = () => { item.style.background = "#f0f4ff"; };
        item.onmouseleave = () => { item.style.background = "transparent"; };
        item.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); };
        item.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideMenu();
          try {
            await it.action();
          } catch (err) {
            console.error("[CopyLinks]", err);
            toast("action failed", String(err && err.message || err));
          }
        };
      }
      menu.appendChild(item);
    }

    document.documentElement.appendChild(menu);
    // Keep every item on screen (the menu is much taller than 140px).
    menu.style.maxHeight = "calc(100vh - 16px)";
    menu.style.overflowY = "auto";
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + "px";
  }

  document.addEventListener("contextmenu", (e) => {
    if (!e.ctrlKey) return;

    // Reset any prior snapshot, then capture the Ctrl+right-click selection
    // through the same fragment builder used by every export/copy action.
    menuSelectionSnapshot = null;
    captureSelection();
    const selectedFragment = selectionFragmentFromLiveSelection(false);
    const currentRanges = selectedFragment?.__selectionRanges || [];
    const currentText = selectedFragment?.__selectionText || selectedFragment?.textContent || "";
    menuSelectionSnapshot = {
      text: currentText,
      ranges: currentRanges.map((r) => {
        try { return r.cloneRange(); } catch { return null; }
      }).filter(Boolean)
    };

    if (!currentText.trim() || !menuSelectionSnapshot.ranges.length) {
      menuSelectionSnapshot = null;
      hideMenu();
      return;
    }

    // Capture-phase handling prevents the site's own contextmenu handler from
    // replacing the browser menu or interfering with this userscript menu.
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
    showMenu(e.clientX + 4, e.clientY + 4);
  }, true);

  document.addEventListener("click", hideMenu, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideMenu();
  });
  window.addEventListener("scroll", (e) => { if (e.target.id !== MENU_ID) hideMenu(); }, true);

  console.log("%c[CopyLinks] v1.22 loaded — unified selection fragment path", "color:#0a0", { href: location.href, isTopFrame: window.top === window });
})();
