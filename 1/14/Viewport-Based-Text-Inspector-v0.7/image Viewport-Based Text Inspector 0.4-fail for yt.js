// ==UserScript==
// @name         Image Nearest Text Inspector (agnostic)
// @namespace    local.img.nearest-text
// @version      0.4
// @description  Hover an image to see closest visible text in distance bands
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const BANDS = [5, 10, 20, 50, 70];
  const MAX_TEXT = 220;

  let paused = false;
  let scheduled = false;
  let mouseX = 0;
  let mouseY = 0;

  const balloon = document.createElement('div');
  Object.assign(balloon.style, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    width: '540px',
    maxHeight: '68vh',
    overflow: 'auto',
    padding: '10px 12px',
    background: '#171717',
    color: '#eee',
    border: '1px solid #888',
    borderRadius: '7px',
    boxShadow: '0 4px 15px #0009',
    font: '12px/1.4 Consolas, monospace',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    pointerEvents: 'auto'
  });
  document.documentElement.appendChild(balloon);

  function clean(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el || el === balloon || balloon.contains(el)) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function gap(a, b) {
    const dx = Math.max(0, Math.max(a.left - b.right, b.left - a.right));
    const dy = Math.max(0, Math.max(a.top - b.bottom, b.top - a.bottom));
    return Math.hypot(dx, dy);
  }

  function collect(img, imgRect) {
    const larger = Math.max(imgRect.width, imgRect.height);
    const maxDist = larger * 0.75;

    // Modest ancestor search root — still general
    let root = img;
    for (let i = 0; i < 6 && root.parentElement; i++) {
      root = root.parentElement;
      if (root.querySelectorAll('img').length > 8) break;
    }

    const out = [];
    const seen = new Set();

    const nodes = root.querySelectorAll('*');
    for (const el of nodes) {
      if (el === img || img.contains(el) || el.contains(img)) continue;
      if (!isVisible(el)) continue;

      const text = clean(el.innerText || el.textContent || '');
      if (text.length < 2 || text.length > MAX_TEXT) continue;
      if (seen.has(text)) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;

      const dist = gap(imgRect, rect);
      if (dist > maxDist) continue;

      seen.add(text);
      out.push({ text, dist, el });
    }

    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  function report(img) {
    const imgRect = img.getBoundingClientRect();
    if (imgRect.width < 16 || imgRect.height < 16) return 'Image too small';

    const larger = Math.max(imgRect.width, imgRect.height);
    const cands = collect(img, imgRect);

    const lines = [
      `IMG ${imgRect.width.toFixed(0)}×${imgRect.height.toFixed(0)}`,
      (img.alt || img.title || img.src || '').slice(0, 100),
      ''
    ];

    for (const pct of BANDS) {
      const limit = larger * (pct / 100);
      const hit = cands.find(c => c.dist <= limit);
      if (hit) {
        const actual = (hit.dist / larger * 100).toFixed(1);
        lines.push(`── ${pct}% (≤${limit.toFixed(0)}px) ──`);
        lines.push(`${hit.dist.toFixed(0)}px  ~${actual}%`);
        lines.push(hit.text.slice(0, 200));
      } else {
        lines.push(`── ${pct}% ──`);
        lines.push('(none)');
      }
      lines.push('');
    }

    if (cands[0]) {
      const c = cands[0];
      lines.push(`closest overall: ${c.dist.toFixed(0)}px`);
    }

    lines.push('\nCtrl+7 pause/resume');
    return lines.join('\n');
  }

  function update() {
    if (paused) return;
    const el = document.elementFromPoint(mouseX, mouseY);
    const img = el && (el.tagName === 'IMG' ? el : el.closest('img'));
    if (!img) {
      balloon.style.display = 'none';
      return;
    }
    balloon.textContent = report(img);
    balloon.style.display = 'block';
    balloon.style.left = Math.max(4, Math.min(mouseX + 16, innerWidth - 560)) + 'px';
    balloon.style.top  = Math.max(4, Math.min(mouseY + 16, innerHeight - 200)) + 'px';
  }

  document.addEventListener('mousemove', e => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (paused || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  }, true);

  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.key !== '7') return;
    e.preventDefault();
    e.stopPropagation();
    paused = !paused;
    balloon.style.border = paused ? '2px solid #22c55e' : '1px solid #888';
    if (paused) balloon.textContent += '\n\n[PAUSED]';
    else update();
  }, true);
})();  ---i want to use it fetch youtube video thumb 's author and title , but fail ? i want it be as site agnostic as possible , is my demand viable  ? how to fix  ?