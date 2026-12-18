// ==UserScript==
// @name         Long-press layout tweaker
// @namespace    local.longpress-layout
// @version      1.0
// @description  Hold the mouse (or finger) for 2 s on any block of text -> popup with X (width) and Y (line-height) sliders for that element.
// @match        *://*/*
// @match        file:///*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  if (window.__lpTweaker) return;
  window.__lpTweaker = true;

  const HOLD_MS = 2000;   // how long to hold
  const MOVE_TOL = 6;     // px of movement that cancels the hold

  let timer = null, sx = 0, sy = 0, holdFired = false;
  let host = null, shadow = null, current = null, trail = [];
  const originals = new WeakMap();   // el -> original style attribute (or null)

  /* ---------- long-press detection ---------- */
  function cancel() { if (timer) { clearTimeout(timer); timer = null; } }

  document.addEventListener('pointerdown', (e) => {
    if (host && e.composedPath().includes(host)) return;       // click inside our panel
    if (host) closePanel();                                    // click elsewhere closes it
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!(e.target instanceof Element)) return;
    cancel();
    sx = e.clientX; sy = e.clientY;
    const t = e.target;
    timer = setTimeout(() => {
      timer = null;
      holdFired = true;
      openPanel(pickBlock(t), sx, sy);
    }, HOLD_MS);
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > MOVE_TOL) cancel();
  }, true);
  ['pointerup', 'pointercancel', 'dragstart', 'scroll'].forEach(ev =>
    document.addEventListener(ev, () => { cancel(); if (ev === 'pointerup') setTimeout(() => (holdFired = false), 60); }, true));

  // swallow the click / context menu that follows a successful hold
  document.addEventListener('click', (e) => { if (holdFired) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (holdFired) e.preventDefault(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && host) closePanel(); }, true);

  /* inline elements ignore width, so climb to the nearest block-ish ancestor */
  function pickBlock(t) {
    let el = t;
    while (el && el !== document.body) {
      const d = getComputedStyle(el).display;
      if (d !== 'inline' && d !== 'contents') break;
      el = el.parentElement;
    }
    return el || t;
  }

  /* ---------- applying changes ---------- */
  const imp = (el, p, v) => el.style.setProperty(p, v, 'important');

  function remember(el) {
    if (!originals.has(el)) originals.set(el, el.getAttribute('style'));
  }
  function applyWidth(px) {
    remember(current);
    if (getComputedStyle(current).display === 'inline') imp(current, 'display', 'inline-block');
    imp(current, 'width', px + 'px');
    imp(current, 'max-width', px + 'px');
    imp(current, 'min-width', px + 'px');
    imp(current, 'flex', '0 0 ' + px + 'px');   // ignored unless the parent is flex
  }
  function applyLine(v) {
    remember(current);
    imp(current, 'line-height', String(v));
  }
  function resetCurrent() {
    if (!originals.has(current)) return;
    const o = originals.get(current);
    if (o === null) current.removeAttribute('style'); else current.setAttribute('style', o);
    originals.delete(current);
    sync();
  }

  /* ---------- panel UI (shadow DOM so page CSS can't touch it) ---------- */
  function openPanel(el, x, y) {
    closePanel();
    current = el; trail = [];
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;left:0;top:0;z-index:2147483647;';
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .hl{position:fixed;border:2px solid #ff9f1a;background:rgba(255,159,26,.12);pointer-events:none}
        .p{position:fixed;font:12px/1.4 system-ui,sans-serif;color:#eee;background:#222;border:1px solid #555;
           border-radius:8px;padding:8px 10px;width:270px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
        .top{display:flex;gap:4px;align-items:center;margin-bottom:6px}
        .lbl{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#9cf}
        button{font:inherit;color:#eee;background:#444;border:1px solid #666;border-radius:4px;padding:1px 6px;cursor:pointer}
        button:hover{background:#555}
        .row{display:grid;grid-template-columns:62px 1fr 46px;gap:6px;align-items:center;margin:4px 0}
        input[type=range]{width:100%;margin:0}
        .v{text-align:right;color:#ccc}
      </style>
      <div class="hl"></div>
      <div class="p">
        <div class="top">
          <span class="lbl"></span>
          <button data-a="up" title="select parent element">&uarr;</button>
          <button data-a="down" title="back to the child you came from">&darr;</button>
          <button data-a="reset">Reset</button>
          <button data-a="close">&times;</button>
        </div>
        <div class="row"><span>X width</span><input id="w" type="range" min="40" max="2000" step="1"><span class="v" id="wv"></span></div>
        <div class="row"><span>Y line-h</span><input id="l" type="range" min="0.8" max="3.5" step="0.05"><span class="v" id="lv"></span></div>
      </div>`;
    document.documentElement.appendChild(host);

    const $ = (s) => shadow.querySelector(s);
    const w = $('#w'), l = $('#l');
    w.addEventListener('input', () => { applyWidth(+w.value); readout(); });
    l.addEventListener('input', () => { applyLine(+l.value); readout(); });
    shadow.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('button')?.dataset.a;
      if (a === 'close') closePanel();
      else if (a === 'reset') resetCurrent();
      else if (a === 'up' && current.parentElement && current !== document.documentElement) {
        trail.push(current); current = current.parentElement; sync();
      } else if (a === 'down' && trail.length) { current = trail.pop(); sync(); }
    });
    ['pointerdown', 'mousedown', 'click', 'keydown'].forEach(ev =>
      host.addEventListener(ev, (e) => e.stopPropagation()));

    // place near the press point, clamped into the viewport
    const p = $('.p');
    p.style.left = Math.max(8, Math.min(x + 12, innerWidth - 290)) + 'px';
    p.style.top = Math.max(8, Math.min(y + 12, innerHeight - 140)) + 'px';

    sync();
    window.addEventListener('scroll', highlight, true);
    window.addEventListener('resize', highlight);
  }

  function sync() {                       // load slider values from the current element
    if (!shadow) return;
    const $ = (s) => shadow.querySelector(s);
    const r = current.getBoundingClientRect(), cs = getComputedStyle(current);
    const wpx = Math.round(r.width);
    const fs = parseFloat(cs.fontSize) || 14;
    const lhPx = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight) || fs * 1.2;
    const lh = +(lhPx / fs).toFixed(2);
    const w = $('#w'), l = $('#l');
    w.max = Math.max(Math.round(innerWidth * 1.5), wpx + 200);
    w.value = wpx;
    l.min = Math.min(0.8, lh); l.max = Math.max(3.5, lh);
    l.value = lh;
    const id = current.id ? '#' + current.id : '';
    const cls = current.classList[0] ? '.' + current.classList[0] : '';
    $('.lbl').textContent = current.tagName.toLowerCase() + id + cls;
    $('.lbl').title = $('.lbl').textContent;
    readout(); highlight();
  }
  function readout() {
    shadow.querySelector('#wv').textContent = shadow.querySelector('#w').value + 'px';
    shadow.querySelector('#lv').textContent = shadow.querySelector('#l').value;
    highlight();
  }
  function highlight() {
    if (!shadow || !current) return;
    const r = current.getBoundingClientRect(), h = shadow.querySelector('.hl');
    Object.assign(h.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
  function closePanel() {
    window.removeEventListener('scroll', highlight, true);
    window.removeEventListener('resize', highlight);
    if (host) host.remove();
    host = shadow = current = null; trail = [];
  }
})();
