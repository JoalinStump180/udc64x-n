/* Bible dictionary interaction demo.
 * Requires ../dictionary_data.js to be loaded before this file.
 * Works on #textBody and deliberately skips Chinese .ce-append spans.
 */
(function () {
  'use strict';

  if (!window.DICTIONARY_DATA || !document.getElementById('textBody')) {
    console.warn('[BibleDict] Dictionary data or #textBody is missing.');
    return;
  }

  const entries = new Map();
  for (const row of window.DICTIONARY_DATA) {
    const raw = String(row.en_word || '').trim();
    // The source includes a few headwords with trailing punctuation (e.g. "Ah!").
    const key = normalize(raw);
    if (key && !entries.has(key)) {
      entries.set(key, { word: raw, definition: String(row.bn_word || '').trim() });
    }
  }

  function normalize(value) {
    return String(value).toLocaleLowerCase('en-US').replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
  }

  const root = document.getElementById('textBody');
  const popup = document.createElement('aside');
  popup.id = 'bible-dictionary-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-live', 'polite');
  popup.hidden = true;
  popup.innerHTML = '<div class="bd-popup-head"><strong class="bd-popup-word"></strong><button type="button" class="bd-popup-close" aria-label="Close dictionary">×</button></div><div class="bd-popup-definition"></div>';
  document.body.appendChild(popup);

  function showDefinition(wordSpan) {
    const key = wordSpan && wordSpan.dataset.dictKey;
    const entry = key && entries.get(key);
    if (!entry) return;
    popup.querySelector('.bd-popup-word').textContent = entry.word;
    popup.querySelector('.bd-popup-definition').textContent = entry.definition || 'No explanation is available for this entry.';
    popup.hidden = false;

    const rect = wordSpan.getBoundingClientRect();
    const margin = 12;
    const width = Math.min(380, window.innerWidth - margin * 2);
    popup.style.width = width + 'px';
    // First place below the selected word; then clamp to the viewport.
    let left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
    popup.style.left = left + 'px';
    popup.style.top = '0px';
    const h = popup.getBoundingClientRect().height;
    let top = rect.bottom + 9;
    if (top + h > window.innerHeight - margin) top = rect.top - h - 9;
    top = Math.max(margin, Math.min(top, window.innerHeight - h - margin));
    popup.style.top = top + 'px';
    popup.dataset.open = '1';
  }

  function closePopup() {
    popup.hidden = true;
    delete popup.dataset.open;
  }

  // Wrap only actual English word tokens in text nodes. Existing tags, verse
  // numbers, and Chinese translations are preserved as they are.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !/[A-Za-z]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent || parent.closest('.ce-append, .verse, script, style, textarea, .dict-word')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  const tokenPattern = /[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g;
  let highlighted = 0;
  for (const node of textNodes) {
    const text = node.nodeValue;
    tokenPattern.lastIndex = 0;
    let match, last = 0;
    const fragment = document.createDocumentFragment();
    let changed = false;
    while ((match = tokenPattern.exec(text))) {
      const key = normalize(match[0]);
      const entry = entries.get(key);
      if (!entry) continue;
      if (match.index > last) fragment.appendChild(document.createTextNode(text.slice(last, match.index)));
      const span = document.createElement('span');
      span.className = 'dict-word';
      span.dataset.dictKey = key;
      span.textContent = match[0];
      span.setAttribute('role', 'button');
      span.setAttribute('tabindex', '0');
      span.setAttribute('aria-label', match[0] + ', show dictionary definition');
      fragment.appendChild(span);
      last = match.index + match[0].length;
      changed = true;
      highlighted++;
    }
    if (changed) {
      if (last < text.length) fragment.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(fragment, node);
    }
  }

  // Long-press works with touch, pen, and mouse. A click is also supported
  // for desktop users; keyboard users can activate with Enter or Space.
  let pressTimer = null;
  let longPressFired = false;
  let pressedWord = null;
  root.addEventListener('pointerdown', event => {
    const word = event.target.closest && event.target.closest('.dict-word');
    if (!word) return;
    pressedWord = word;
    longPressFired = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      longPressFired = true;
      showDefinition(word);
    }, 550);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => root.addEventListener(type, () => {
    clearTimeout(pressTimer);
  }));
  root.addEventListener('click', event => {
    const word = event.target.closest && event.target.closest('.dict-word');
    if (!word) return;
    if (longPressFired) {
      event.preventDefault();
      longPressFired = false;
      return;
    }
    showDefinition(word);
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.classList.contains('dict-word')) {
      event.preventDefault();
      showDefinition(event.target);
    }
  });
  popup.querySelector('.bd-popup-close').addEventListener('click', closePopup);
  document.addEventListener('pointerdown', event => {
    if (!popup.hidden && !popup.contains(event.target) && !event.target.closest('.dict-word')) closePopup();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closePopup(); });
  window.addEventListener('scroll', closePopup, { passive: true });
  window.addEventListener('resize', closePopup);

  console.info('[BibleDict] Ready:', entries.size, 'dictionary entries;', highlighted, 'word occurrences highlighted.');
})();
