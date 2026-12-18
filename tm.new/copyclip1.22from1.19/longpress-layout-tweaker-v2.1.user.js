// ==UserScript==
// @name         Long-press layout tweaker v2 (all matches on page)
// @namespace    local.longpress-layout
// @version      2.1
// @description  Hold 2 s on a text block -> X (width) / Y (line-height) / background light-dark sliders applied to EVERY element on the page that matches its classes. Live only, nothing saved.
// @match        *://*/*
// @match        file:///*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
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
})();
