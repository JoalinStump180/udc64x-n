
// ==UserScript==
// @name         Viewport-Based Text Inspector 0.6
// @namespace    viewport-text-inspector
// @version      0.6
// @description  Detect media viewports and inspect nearby text
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const CONFIG = {
        minWidth: 48,
        minHeight: 30,
        maxWidth: 1800,
        maxHeight: 1400,
        maxAncestorDepth: 7,
        maxTextLength: 1800,
        updateDelay: 70
    };

    let paused = false;
    let lastPoint = { x: 0, y: 0 };
    let timer = null;
    let lastSignature = '';

    // --------------------------------------------------
    // UI
    // --------------------------------------------------

    const balloon = document.createElement('div');
    Object.assign(balloon.style, {
        position: 'fixed',
        zIndex: '2147483647',
        maxWidth: '520px',
        maxHeight: '155vh',
        overflow: 'auto',
        padding: '10px',
        background: 'rgba(20,20,20,.96)',
        color: '#fff',
        border: '1px solid #888',
        borderRadius: '7px',
        font: '12px/1.45 Consolas, monospace',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'none',
        display: 'none'
    });

    const viewportBox = document.createElement('div');
    Object.assign(viewportBox.style, {
        position: 'fixed',
        zIndex: '2147483645',
        border: '2px solid cyan',
        pointerEvents: 'none',
        display: 'none',
        boxSizing: 'border-box'
    });

    const mediaBox = document.createElement('div');
    Object.assign(mediaBox.style, {
        position: 'fixed',
        zIndex: '2147483646',
        border: '2px solid red',
        pointerEvents: 'none',
        display: 'none',
        boxSizing: 'border-box'
    });

    document.documentElement.append(
        viewportBox,
        mediaBox,
        balloon
    );

    function setBox(box, rect) {
        if (!rect || rect.width <= 0 || rect.height <= 0) {
            box.style.display = 'none';
            return;
        }

        Object.assign(box.style, {
            display: 'block',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px'
        });
    }

    function moveBalloon(x, y) {
        const margin = 15;
        let left = x + 18;
        let top = y + 18;

        if (left + 530 > innerWidth) left = x - 535;
        if (top + 250 > innerHeight) top = y - 260;

        balloon.style.left = Math.max(margin, left) + 'px';
        balloon.style.top = Math.max(margin, top) + 'px';
    }

    // --------------------------------------------------
    // Helpers
    // --------------------------------------------------

    const MEDIA_SELECTOR = 'img, video, canvas';

    function visible(el) {
        if (!el || !el.getBoundingClientRect) return false;

        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);

        return (
            r.width >= CONFIG.minWidth &&
            r.height >= CONFIG.minHeight &&
            r.width <= CONFIG.maxWidth &&
            r.height <= CONFIG.maxHeight &&
            s.display !== 'none' &&
            s.visibility !== 'hidden' &&
            Number(s.opacity) > 0
        );
    }

    function containsPoint(rect, x, y) {
        return (
            x >= rect.left &&
            x <= rect.right &&
            y >= rect.top &&
            y <= rect.bottom
        );
    }

    function getMediaFromHit(hit, x, y) {
        if (!hit) return null;

        // First: the element actually receiving the pointer.
        if (hit.matches?.(MEDIA_SELECTOR) && visible(hit)) {
            const r = hit.getBoundingClientRect();
            if (containsPoint(r, x, y)) return hit;
        }

        // Next: media inside the hit element or its ancestors.
        let node = hit;

        for (let depth = 0;
             node && depth <= CONFIG.maxAncestorDepth;
             depth++, node = node.parentElement) {

            if (node.matches?.(MEDIA_SELECTOR) && visible(node)) {
                const r = node.getBoundingClientRect();
                if (containsPoint(r, x, y)) return node;
            }

            if (!node.querySelectorAll) continue;

            const candidates = node.querySelectorAll(MEDIA_SELECTOR);

            // Avoid searching enormous page sections.
            for (let i = 0; i < Math.min(candidates.length, 30); i++) {
                const media = candidates[i];

                if (!visible(media)) continue;

                const r = media.getBoundingClientRect();

                if (containsPoint(r, x, y)) return media;
            }
        }

        return null;
    }

    // --------------------------------------------------
    // Stage 1: identify the media under the pointer
    // --------------------------------------------------

    function findMediaAtPoint(x, y) {
        const hits = document.elementsFromPoint(x, y);

        for (const hit of hits) {
            const media = getMediaFromHit(hit, x, y);
            if (media) return media;
        }

        return null;
    }

    // --------------------------------------------------
    // Stage 2: discover the viewport object
    // --------------------------------------------------

    function findViewport(media, x, y) {
        const mediaRect = media.getBoundingClientRect();

        let best = {
            element: media,
            rect: mediaRect,
            score: Infinity
        };

        let node = media.parentElement;

        for (let depth = 1;
             node && depth <= CONFIG.maxAncestorDepth;
             depth++, node = node.parentElement) {

            if (node === document.body ||
                node === document.documentElement) break;

            const r = node.getBoundingClientRect();

            if (!visible(node)) continue;
            if (!containsPoint(r, x, y)) continue;

            // Candidate must contain the media rectangle.
            const tolerance = 8;

            const containsMedia =
                r.left <= mediaRect.left + tolerance &&
                r.top <= mediaRect.top + tolerance &&
                r.right >= mediaRect.right - tolerance &&
                r.bottom >= mediaRect.bottom - tolerance;

            if (!containsMedia) continue;

            const area = r.width * r.height;
            const mediaArea = mediaRect.width * mediaRect.height;

            // Reject containers much larger than the media.
            if (area > mediaArea * 5) continue;

            const score =
                area +
                depth * mediaArea * 0.015;

            if (score < best.score) {
                best = {
                    element: node,
                    rect: r,
                    score
                };
            }
        }

        return best;
    }

    // --------------------------------------------------
    // Stage 3: find the surrounding card
    // --------------------------------------------------

    function findCard(viewport) {
        let node = viewport;
        let best = viewport;

        for (let i = 0; node && i < 7; i++) {
            const text = (node.innerText || '').trim();

            if (text.length >= 10 && text.length <= 2500) {
                best = node;
                break;
            }

            node = node.parentElement;
        }

        return best;
    }

    function cleanText(value) {
        return (value || '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // --------------------------------------------------
    // Stage 4: extract title and author
    // --------------------------------------------------

    function extractMetadata(card, media) {
        const titleSelectors = [
            '#video-title',
            'h1',
            'h2',
            'h3',
            '[class*="Title"]',
            '[class*="title"]',
            '[title]'
        ];

        const authorSelectors = [
            '#channel-name',
            'ytd-channel-name',
            '[class*="ChannelName"]',
            '[class*="channel-name"]',
            '[class*="Author"]',
            '[class*="author"]',
            '[class*="Uploader"]',
            '[class*="uploader"]'
        ];

        let title = '';
        let author = '';

        for (const selector of titleSelectors) {
            const el = card.querySelector(selector);
            if (!el) continue;

            title = cleanText(
                el.getAttribute('title') ||
                el.getAttribute('aria-label') ||
                el.innerText ||
                el.textContent
            );

            if (title.length >= 3 && title.length < 300) break;
            title = '';
        }

        // YouTube modern lockup / Shorts support.
        if (!title) {
            const ytTitle = card.querySelector(
                '.ytLockupMetadataViewModelTitle,' +
                '.yt-core-attributed-string'
            );

            if (ytTitle) {
                title = cleanText(ytTitle.innerText || ytTitle.textContent);
            }
        }

        for (const selector of authorSelectors) {
            const el = card.querySelector(selector);
            if (!el) continue;

            author = cleanText(el.innerText || el.textContent);

            if (author.length >= 2 && author.length < 150) break;
            author = '';
        }

        const link =
            media.closest('a[href]') ||
            card.querySelector('a[href]');

        return {
            title,
            author,
            link: link?.href || ''
        };
    }

    // --------------------------------------------------
    // Diagnostic output
    // --------------------------------------------------

    function describeElement(el) {
        if (!el) return '(none)';

        const r = el.getBoundingClientRect();

        return [
            `Tag: ${el.tagName}`,
            `ID: ${el.id || '(none)'}`,
            `Class: ${String(el.className || '').toString().slice(0, 180)}`,
            `Size: ${Math.round(r.width)} x ${Math.round(r.height)}`
        ].join('\n');
    }

    function report(media, viewport, card, pointerElement) {
        const meta = extractMetadata(card, media);

        const mediaRect = media.getBoundingClientRect();
        const viewportRect = viewport.getBoundingClientRect();

        const mediaSource =
            media.currentSrc ||
            media.src ||
            media.getAttribute('src') ||
            media.getAttribute('poster') ||
            '(no direct src)';

        const cardText = cleanText(
            card.innerText || card.textContent
        ).slice(0, CONFIG.maxTextLength);

        const output = [
            '=== VIEWPORT INSPECTOR v0.6 ===',
            '',
            `Status: ${paused ? 'PAUSED' : 'RUNNING'}`,
            '',
            '--- POINTER ELEMENT ---',
            describeElement(pointerElement),
            '',
            '--- MEDIA ELEMENT (RED) ---',
            describeElement(media),
            `Source: ${mediaSource}`,
            '',
            '--- VIEWPORT OBJECT (CYAN) ---',
            describeElement(viewport),
            `Rect: ${Math.round(viewportRect.left)}, ${Math.round(viewportRect.top)}`,
            '',
            '--- METADATA ---',
            `Title: ${meta.title || '(not found)'}`,
            `Author: ${meta.author || '(not found)'}`,
            `Link: ${meta.link || '(not found)'}`,
            '',
            '--- CARD TEXT ---',
            cardText || '(no text found)',
            '',
            'Ctrl+7 = pause / resume'
        ].join('\n');

        if (output !== lastSignature) {
            balloon.textContent = output;
            lastSignature = output;
        }
    }

    // --------------------------------------------------
    // Main pointer inspection
    // --------------------------------------------------

    function update() {
        timer = null;

        if (paused) return;

        const { x, y } = lastPoint;
        const hits = document.elementsFromPoint(x, y);
        const pointerElement = hits[0] || null;

        const media = findMediaAtPoint(x, y);

        if (!media) {
            viewportBox.style.display = 'none';
            mediaBox.style.display = 'none';
            balloon.style.display = 'none';
            lastSignature = '';
            return;
        }

        const viewportInfo = findViewport(media, x, y);
        const viewport = viewportInfo.element;
        const card = findCard(viewport);

        setBox(mediaBox, media.getBoundingClientRect());
        setBox(viewportBox, viewport.getBoundingClientRect());

        report(media, viewport, card, pointerElement);

        balloon.style.display = 'block';
        moveBalloon(x, y);
    }

    document.addEventListener('mousemove', event => {
        lastPoint = {
            x: event.clientX,
            y: event.clientY
        };

        if (!paused && !timer) {
            timer = setTimeout(update, CONFIG.updateDelay);
        }
    }, true);

    // --------------------------------------------------
    // Ctrl+7 pause / resume
    // --------------------------------------------------

    document.addEventListener('keydown', event => {
        if (event.ctrlKey && event.code === 'Digit7') {
            event.preventDefault();
            event.stopPropagation();

            paused = !paused;

            if (paused) {
                balloon.textContent += '\n\n[ PAUSED — Ctrl+7 to resume ]';
            } else {
                lastSignature = '';
                update();
            }
        }
    }, true);

    console.log('[Viewport Inspector] v0.6 loaded');
})();
