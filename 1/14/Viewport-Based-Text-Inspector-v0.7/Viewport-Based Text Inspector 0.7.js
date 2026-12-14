
// ==UserScript==
// @name         Viewport-Based Text Inspector 0.7
// @namespace    viewport-text-inspector
// @version      0.7
// @description  Inspect viewport text and preview its largest-resolution image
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
        width: 'min(520px, calc(100vw - 30px))',
        maxHeight: '80vh',
        overflow: 'auto',
        padding: '10px',
        background: 'rgba(20,20,20,.96)',
        color: '#fff',
        border: '1px solid #888',
        borderRadius: '7px',
        font: '12px/1.45 Consolas, monospace',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'auto',
        display: 'none',
        boxSizing: 'border-box',
        whiteSpace: 'normal'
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
        const panelWidth = Math.min(520, innerWidth - margin * 2);
        const panelHeight = Math.min(Math.round(innerHeight * 0.8), 600);
        if (left + panelWidth > innerWidth - margin) left = x - panelWidth - 18;
        if (top + panelHeight > innerHeight - margin) top = y - panelHeight - 18;

        balloon.style.left = Math.max(margin, Math.min(left, innerWidth - panelWidth - margin)) + 'px';
        balloon.style.top = Math.max(margin, Math.min(top, innerHeight - panelHeight - margin)) + 'px';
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
    // Stage 5: choose the largest image inside the cyan viewport
    // --------------------------------------------------

    function findLargestImage(viewport) {
        const images = [];
        if (viewport.matches?.('img')) images.push(viewport);
        images.push(...viewport.querySelectorAll('img'));

        return images
            .filter(img => visible(img) && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)
            .sort((a, b) =>
                (b.naturalWidth * b.naturalHeight) -
                (a.naturalWidth * a.naturalHeight)
            )[0] || null;
    }

    // --------------------------------------------------
    // Diagnostic output and ordered panel rendering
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

    function addSection(parent, heading, content) {
        const section = document.createElement('div');
        section.style.marginBottom = '10px';

        const title = document.createElement('div');
        title.textContent = heading;
        Object.assign(title.style, {
            color: '#7fe7ff',
            fontWeight: 'bold',
            borderBottom: '1px solid #666',
            marginBottom: '5px',
            paddingBottom: '3px'
        });
        section.appendChild(title);

        if (typeof content === 'string') {
            const body = document.createElement('div');
            body.textContent = content;
            body.style.whiteSpace = 'pre-wrap';
            body.style.overflowWrap = 'anywhere';
            section.appendChild(body);
        } else if (content) {
            section.appendChild(content);
        }

        parent.appendChild(section);
    }

    function report(media, viewport, card, pointerElement) {
        const meta = extractMetadata(card, media);
        const largestImage = findLargestImage(viewport);

        const mediaRect = media.getBoundingClientRect();
        const viewportRect = viewport.getBoundingClientRect();
        const mediaSource =
            media.currentSrc || media.src || media.getAttribute('src') ||
            media.getAttribute('poster') || '(no direct src)';

        const cardText = (card.innerText || card.textContent || '')
            .trim().slice(0, CONFIG.maxTextLength);

        // Rebuild in the requested order: text, image, then diagnostics.
        balloon.replaceChildren();

        const header = document.createElement('div');
        header.textContent = `VIEWPORT INSPECTOR v0.7  |  ${paused ? 'PAUSED' : 'RUNNING'}`;
        Object.assign(header.style, {
            fontWeight: 'bold',
            fontSize: '13px',
            color: '#fff',
            marginBottom: '9px'
        });
        balloon.appendChild(header);

        const topText = [
            `Title: ${meta.title || '(not found)'}`,
            `Author: ${meta.author || '(not found)'}`,
            `Link: ${meta.link || '(not found)'}`,
            '',
            'Card text:',
            cardText || '(no text found)'
        ].join('\n');
        addSection(balloon, '1. CARD TEXT', topText);

        const imageContent = document.createElement('div');
        if (largestImage) {
            const preview = document.createElement('img');
            preview.src = largestImage.currentSrc || largestImage.src;
            preview.alt = 'Largest-resolution image inside the cyan viewport';
            Object.assign(preview.style, {
                display: 'block',
                maxWidth: '100%',
                maxHeight: '260px',
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
                margin: '4px auto',
                background: '#111'
            });
            imageContent.appendChild(preview);
            const dimensions = document.createElement('div');
            dimensions.textContent = `Natural size: ${largestImage.naturalWidth} × ${largestImage.naturalHeight}`;
            dimensions.style.marginTop = '5px';
            imageContent.appendChild(dimensions);
        } else {
            imageContent.textContent = '(No loaded image found inside the cyan viewport)';
        }
        addSection(balloon, '2. LARGEST IMAGE IN CYAN VIEWPORT', imageContent);

        const imageSource = largestImage
            ? (largestImage.currentSrc || largestImage.src || '(no URL)')
            : '(none)';
        const otherInfo = [
            '--- LARGEST IMAGE ---',
            `URL: ${imageSource}`,
            `Natural dimensions: ${largestImage ? `${largestImage.naturalWidth} x ${largestImage.naturalHeight}` : '(none)'}`,
            `Displayed dimensions: ${largestImage ? `${Math.round(largestImage.getBoundingClientRect().width)} x ${Math.round(largestImage.getBoundingClientRect().height)}` : '(none)'}`,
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
            `Viewport dimensions: ${Math.round(viewportRect.width)} x ${Math.round(viewportRect.height)}`,
            '',
            'Ctrl+7 = pause / resume'
        ].join('\n');
        addSection(balloon, '3. OTHER INFORMATION', otherInfo);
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
        if (balloon.contains(event.target)) return;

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
                const status = document.createElement('div');
                status.textContent = '[ PAUSED — Ctrl+7 to resume ]';
                status.style.color = '#ffd166';
                status.style.marginTop = '8px';
                balloon.appendChild(status);
            } else {
                lastSignature = '';
                update();
            }
        }
    }, true);

    console.log('[Viewport Inspector] v0.7 loaded');
})();
