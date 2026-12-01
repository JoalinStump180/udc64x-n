
// ==UserScript==
// @name         Image Nearest Text Inspector (Universal)  0.5
// @namespace    local.img.nearest-text
// @version      0.5
// @description  Inspect image, title, author and nearby text across websites
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const BANDS = [5, 10, 20, 50, 70];
  const MAX_TEXT = 220;
  const MAX_ANCESTORS = 10;

  let paused = false;
  let scheduled = false;
  let mouseX = 0;
  let mouseY = 0;

  // --------------------------------------------------
  // BALLOON
  // --------------------------------------------------

  const balloon = document.createElement('div');

  Object.assign(balloon.style, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    width: '560px',
    maxHeight: '75vh',
    overflow: 'auto',
    padding: '10px 12px',
    background: '#171717',
    color: '#eee',
    border: '1px solid #888',
    borderRadius: '7px',
    boxShadow: '0 4px 15px #0009',
    font: '12px/1.5 Consolas, monospace',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    pointerEvents: 'auto'
  });

  document.documentElement.appendChild(balloon);

  // --------------------------------------------------
  // UTILITIES
  // --------------------------------------------------

  function clean(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function textOf(el) {
    if (!el) return '';

    return clean(
      el.innerText ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.textContent
    );
  }

  function isVisible(el) {
    if (!el || el === balloon || balloon.contains(el))
      return false;

    const st = getComputedStyle(el);

    if (
      st.display === 'none' ||
      st.visibility === 'hidden' ||
      +st.opacity === 0
    ) return false;

    const r = el.getBoundingClientRect();

    return r.width > 2 && r.height > 2;
  }

  function rectGap(a, b) {
    const dx = Math.max(
      0,
      a.left - b.right,
      b.left - a.right
    );

    const dy = Math.max(
      0,
      a.top - b.bottom,
      b.top - a.bottom
    );

    return Math.hypot(dx, dy);
  }

  function shortText(s, max = MAX_TEXT) {
    return s.length > max
      ? s.slice(0, max) + '...'
      : s;
  }

  // --------------------------------------------------
  // IMAGE LINK
  // --------------------------------------------------

  function getImageLink(img) {
    return img.closest('a[href]');
  }

  function sameURL(a, b) {
    if (!a || !b) return false;

    try {
      const x = new URL(a, location.href);
      const y = new URL(b, location.href);

      return x.origin === y.origin &&
             x.pathname === y.pathname &&
             x.search === y.search;
    } catch {
      return a === b;
    }
  }

  // --------------------------------------------------
  // FIND THE SMALLEST COMMON CONTENT CARD
  // --------------------------------------------------

  function findCard(img) {
    const thumbLink = getImageLink(img);

    let node = img.parentElement;
    let best = null;
    let bestScore = -Infinity;

    for (let depth = 0;
         node && node !== document.body && depth < MAX_ANCESTORS;
         depth++, node = node.parentElement) {

      if (balloon.contains(node)) continue;

      const links = [...node.querySelectorAll('a[href]')];

      const related = thumbLink
        ? links.filter(a =>
            a !== thumbLink &&
            sameURL(a.href, thumbLink.href) &&
            textOf(a)
          )
        : [];

      const headings = node.querySelectorAll(
        'h1,h2,h3,h4,[role="heading"]'
      );

      const textLength = (node.innerText || '').length;

      let score = 0;

      // A separate link to the same destination
      // is a strong indication of a title.
      if (related.length) score += 100;

      if (headings.length) score += 15;

      // Prefer smaller, more focused containers.
      score -= depth * 3;

      // Avoid entire page sections.
      if (textLength > 1500) score -= 50;
      if (textLength > 5000) score -= 100;

      if (score > bestScore) {
        bestScore = score;
        best = node;
      }

      // Once we find a strong matching card,
      // do not keep expanding unnecessarily.
      if (related.length && depth >= 1) break;
    }

    return best;
  }

  // --------------------------------------------------
  // FIND TITLE
  // --------------------------------------------------

  function findTitle(card, img) {
    if (!card) return null;

    const thumbLink = getImageLink(img);

    // 1. Same destination link as thumbnail.
    if (thumbLink) {
      const links = [...card.querySelectorAll('a[href]')];

      const match = links.find(a =>
        a !== thumbLink &&
        sameURL(a.href, thumbLink.href) &&
        textOf(a).length > 2
      );

      if (match) {
        return {
          text: textOf(match),
          method: 'same destination link',
          element: match
        };
      }
    }

    // 2. Semantic heading.
    const headings = [
      ...card.querySelectorAll(
        'h1,h2,h3,h4,[role="heading"]'
      )
    ].filter(isVisible);

    if (headings.length) {
      headings.sort((a, b) =>
        rectGap(
          img.getBoundingClientRect(),
          a.getBoundingClientRect()
        ) -
        rectGap(
          img.getBoundingClientRect(),
          b.getBoundingClientRect()
        )
      );

      const h = headings[0];

      if (textOf(h)) {
        return {
          text: textOf(h),
          method: 'heading',
          element: h
        };
      }
    }

    // 3. Image's enclosing link title / aria-label.
    const link = getImageLink(img);

    if (link) {
      const value =
        link.getAttribute('aria-label') ||
        link.getAttribute('title');

      if (value) {
        return {
          text: clean(value),
          method: 'image-link attribute',
          element: link
        };
      }
    }

    return null;
  }

  // --------------------------------------------------
  // FIND AUTHOR / CHANNEL / CREATOR
  // --------------------------------------------------

  function findAuthor(card, img, title) {
    if (!card) return null;

    const candidates = [];
    const titleEl = title && title.element;

    const nodes = card.querySelectorAll(
      'a[href],span,p,[class],[aria-label]'
    );

    for (const el of nodes) {
      if (!isVisible(el)) continue;
      if (el === titleEl) continue;

      const txt = textOf(el);

      if (txt.length < 2 || txt.length > 90) continue;

      // Avoid nested duplicates.
      if ([...el.children].some(child =>
        textOf(child) === txt
      )) continue;

      if (title && txt === title.text) continue;

      const cls = (
        typeof el.className === 'string'
          ? el.className
          : ''
      ).toLowerCase();

      const attrs = [
        cls,
        el.id || '',
        el.getAttribute('aria-label') || '',
        el.getAttribute('title') || ''
      ].join(' ').toLowerCase();

      let score = 0;

      // Semantic clues, used across websites.
      if (/author|channel|creator|uploader|byline|owner|publisher/.test(attrs))
        score += 60;

      if (el.matches('a[href]')) score += 12;

      if (el.closest('h1,h2,h3,h4,[role="heading"]'))
        score -= 50;

      // Common irrelevant metadata.
      if (/views?|ago|minutes?|hours?|seconds?|days?|weeks?|months?|years?|subscribers?|likes?/.test(txt))
        score -= 40;

      if (/verified|subscribe|more actions/.test(txt.toLowerCase()))
        score -= 30;

      const r = el.getBoundingClientRect();
      const ir = img.getBoundingClientRect();

      // Prefer elements near the image.
      score -= rectGap(ir, r) * 0.08;

      // Prefer a separate link rather than
      // an arbitrary text fragment.
      if (el.matches('a[href]')) {
        score += 5;
      }

      // Short names are generally more plausible
      // than long metadata paragraphs.
      if (txt.length <= 40) score += 5;

      candidates.push({
        text: txt,
        score,
        element: el,
        hint: attrs.slice(0, 100)
      });
    }

    candidates.sort((a, b) => b.score - a.score);

    if (!candidates.length) return null;

    return {
      text: candidates[0].text,
      score: candidates[0].score,
      method: 'generic semantic heuristic',
      candidates: candidates.slice(0, 4)
    };
  }

  // --------------------------------------------------
  // UNIVERSAL METADATA EXTRACTION
  // --------------------------------------------------

  function extractMetadata(img) {
    const card = findCard(img);

    const title = findTitle(card, img);

    const author = findAuthor(card, img, title);

    const link = getImageLink(img);

    return {
      card,
      title,
      author,
      href: link ? link.href : '',
      cardTag: card
        ? card.tagName.toLowerCase()
        : '(not found)',
      cardClass: card
        ? String(card.className).slice(0, 180)
        : '',
    };
  }

  // --------------------------------------------------
  // ORIGINAL GEOMETRIC TEXT ENGINE
  // --------------------------------------------------

  function collect(img, imgRect) {
    let root = img;

    for (let i = 0; i < 6 && root.parentElement; i++) {
      root = root.parentElement;

      if (
        root.querySelectorAll('img').length > 8
      ) break;
    }

    const out = [];
    const seen = new Set();

    const nodes = root.querySelectorAll(
      'h1,h2,h3,h4,p,a,span,div,li'
    );

    for (const el of nodes) {
      if (el === img || img.contains(el) || el.contains(img))
        continue;

      if (!isVisible(el)) continue;

      // Avoid huge parent text blocks.
      const childrenWithText = [...el.children]
        .filter(child => textOf(child));

      if (childrenWithText.length > 3) continue;

      const text = textOf(el);

      if (
        text.length < 2 ||
        text.length > MAX_TEXT ||
        seen.has(text)
      ) continue;

      const rect = el.getBoundingClientRect();

      if (rect.width < 4 || rect.height < 4)
        continue;

      const dist = rectGap(imgRect, rect);

      const maxDist =
        Math.max(imgRect.width, imgRect.height) * 1.5;

      if (dist > maxDist) continue;

      seen.add(text);

      out.push({
        text,
        dist,
        el
      });
    }

    out.sort((a, b) => a.dist - b.dist);

    return out;
  }

  // --------------------------------------------------
  // REPORT
  // --------------------------------------------------

  function report(img) {
    const imgRect = img.getBoundingClientRect();

    if (imgRect.width < 16 || imgRect.height < 16)
      return 'Image too small';

    const larger = Math.max(
      imgRect.width,
      imgRect.height
    );

    const meta = extractMetadata(img);
    const cands = collect(img, imgRect);

    const lines = [
      '========== IMAGE ==========',
      `Size: ${imgRect.width.toFixed(0)} × ${imgRect.height.toFixed(0)}`,
      `Alt : ${shortText(img.alt || '(empty)', 120)}`,
      `Src : ${shortText(img.currentSrc || img.src, 180)}`,
      '',
      '========== METADATA ==========',
      `Title : ${meta.title?.text || '(not found)'}`,
      `T-Method: ${meta.title?.method || '(none)'}`,
      `Author: ${meta.author?.text || '(not found)'}`,
      `A-Method: ${meta.author?.method || '(none)'}`,
      `A-Score: ${meta.author?.score?.toFixed(1) || '(none)'}`,
      `Link  : ${shortText(meta.href, 180)}`,
      '',
      '========== CARD ==========',
      `Tag  : ${meta.cardTag}`,
      `Class: ${meta.cardClass || '(none)'}`,
      '',
      '========== AUTHOR CANDIDATES =========='
    ];

    if (meta.author?.candidates) {
      for (const c of meta.author.candidates) {
        lines.push(
          `${c.score.toFixed(1)} | ${c.text}`
        );
      }
    } else {
      lines.push('(none)');
    }

    lines.push('');
    lines.push('========== DISTANCE BANDS ==========');

    for (const pct of BANDS) {
      const limit = larger * pct / 100;

      const hit = cands.find(
        c => c.dist <= limit
      );

      if (hit) {
        lines.push(
          `-- ${pct}% (<=${limit.toFixed(0)}px) --`
        );

        lines.push(
          `${hit.dist.toFixed(0)}px`
        );

        lines.push(hit.text.slice(0, 200));
      } else {
        lines.push(`-- ${pct}% --`);
        lines.push('(none)');
      }

      lines.push('');
    }

    if (cands[0]) {
      lines.push(
        `Closest overall: ${cands[0].dist.toFixed(0)}px`
      );
    }

    lines.push('');
    lines.push('Ctrl+7 pause/resume');

    return lines.join('\n');
  }

  // --------------------------------------------------
  // MOUSE
  // --------------------------------------------------

  function update() {
    if (paused) return;

    const el = document.elementFromPoint(
      mouseX,
      mouseY
    );

    const img = el &&
      (el.tagName === 'IMG'
        ? el
        : el.closest('img'));

    if (!img) {
      balloon.style.display = 'none';
      return;
    }

    balloon.textContent = report(img);
    balloon.style.display = 'block';

    balloon.style.left =
      Math.max(
        4,
        Math.min(mouseX + 16, innerWidth - 580)
      ) + 'px';

    balloon.style.top =
      Math.max(
        4,
        Math.min(mouseY + 16, innerHeight - 200)
      ) + 'px';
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

  // --------------------------------------------------
  // CTRL + 7
  // --------------------------------------------------

  document.addEventListener('keydown', e => {
    if (
      !e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      e.key !== '7'
    ) return;

    e.preventDefault();
    e.stopPropagation();

    paused = !paused;

    balloon.style.border = paused
      ? '2px solid #22c55e'
      : '1px solid #888';

    if (paused) {
      balloon.textContent += '\n\n[PAUSED]';
    } else {
      update();
    }
  }, true);

})();
