# Viewport-Based Text Inspector2Add largest image preview

> Platform: chatgpt · Model: auto · Updated: 2026-12-01T05:49:25.024Z

## ?? User

User A.T.: 20261201-13:17:54

ok, is that possible to also fetch the 'major size' image in it ,and disp on the hovering UI?
Yes! We can add this to v0.6. The hovering UI can display the major (largest-resolution) image associated with the current viewport, alongside the extracted text.

I suggest displaying it like this:

Viewport Inspector

4k paysages : vidéos HD et en 4K à télécharger | Magnific
Major-size image preview (illustrative)

Title: Example video title

Author: Example channel

Image information:

Original image URL

Natural width × height

Displayed width × height

Image source type

How I'd find the major-size image
Rather than simply using the currently displayed thumbnail, the script should:

Collect image candidates inside the detected viewport and its surrounding card.

Check currentSrc, src, srcset, and data-* image attributes.

Compare their natural dimensions and select the largest available image.

Display that image in the floating inspector.

Fall back to the current thumbnail if no larger version is available.

For YouTube, this is particularly useful because a thumbnail may have several resolutions, such as:

default.jpg — 120 × 90

mqdefault.jpg — 320 × 180

hqdefault.jpg — 480 × 360

maxresdefault.jpg — often 1280 × 720

These are examples, not guaranteed available sizes.

One important distinction
Do you mean:

A. The largest-resolution image available for that thumbnail/video.

B. The largest image element physically displayed inside the viewport.

I recommend A. It gives you a better-quality image preview, even when the page itself displays a small thumbnail.

. The largest-resolution image in curr bounding box

Got it. You mean the largest-resolution image among all images inside the current cyan bounding box, not the largest image available elsewhere on the website.

I'll use this rule for v0.7:

Collect all IMG elements inside the cyan viewport.

Read each image's naturalWidth and naturalHeight.

Rank them by natural pixel area (naturalWidth × naturalHeight).

Select the largest-resolution image.

Display it inside the hovering balloon, above the text information.

Show its original dimensions and image URL.

If there are no valid images, display the current media preview as a fallback.

Important: A VIDEO element isn't an image, so it won't compete with images in this ranking.

One detail: I'll use the image's natural resolution, not its CSS display size. That way a 1280 × 720 image displayed at 160 × 90 still wins over a 320 × 180 image.

This will be the image-selection rule for the next version.

This might also interest you.



Ads do not influence the answers you get from ChatGPT. Your chats stay private. 
Learn about ads and personalization
move the card text to top , then the image , then other info
Absolutely. I'll arrange the v0.7 hovering panel in this order:

1. Card text Top

Video title, channel name, and all text extracted from the card.
2. Largest-resolution image

4k paysages : vidéos HD et en 4K à télécharger | Magnific
Image selected from inside the cyan bounding box.

3. Other information

Media element type

Image natural dimensions

Image URL

Viewport dimensions and DOM details

Pointer element information

I'll preserve the Ctrl+7 pause/resume and scrolling behavior.

One additional improvement: the card text should remain fully readable and scrollable even when the image is very large.

move the card text to top , then the image , then other info . do ?

## ?? Assistant

Assistant A.T.: 20261201-13:18:57


[L2] // ==UserScript==
[L3] // @name         Viewport-Based Text Inspector 0.6
[L4] // @namespace    viewport-text-inspector
[L5] // @version      0.6
[L6] // @description  Detect media viewports and inspect nearby text
[L7] // @match        *://*/*
[L8] // @run-at       document-idle
[L9] // @grant        none
[L10] // ==/UserScript==

[L12] (() => {
[L13]     'use strict';

[L15]     const CONFIG = {
[L16]         minWidth: 48,
[L17]         minHeight: 30,
[L18]         maxWidth: 1800,
[L19]         maxHeight: 1400,
[L20]         maxAncestorDepth: 7,
[L21]         maxTextLength: 1800,
[L22]         updateDelay: 70
    };

[L25]     let paused = false;
[L26]     let lastPoint = { x: 0, y: 0 };
[L27]     let timer = null;
[L28]     let lastSignature = '';

[L30]     // --------------------------------------------------
    // UI
[L32]     // --------------------------------------------------

[L34]     const balloon = document.createElement('div');
[L35]     Object.assign(balloon.style, {
[L36]         position: 'fixed',
[L37]         zIndex: '2147483647',
[L38]         maxWidth: '520px',
[L39]         maxHeight: '155vh',
[L40]         overflow: 'auto',
[L41]         padding: '10px',
[L42]         background: 'rgba(20,20,20,.96)',
[L43]         color: '#fff',
[L44]         border: '1px solid #888',
[L45]         borderRadius: '7px',
[L46]         font: '12px/1.45 Consolas, monospace',
[L47]         whiteSpace: 'pre-wrap',
[L48]         overflowWrap: 'anywhere',
[L49]         pointerEvents: 'none',
[L50]         display: 'none'
    });

[L53]     const viewportBox = document.createElement('div');
[L54]     Object.assign(viewportBox.style, {
[L55]         position: 'fixed',
[L56]         zIndex: '2147483645',
[L57]         border: '2px solid cyan',
[L58]         pointerEvents: 'none',
[L59]         display: 'none',
[L60]         boxSizing: 'border-box'
    });

[L63]     const mediaBox = document.createElement('div');
[L64]     Object.assign(mediaBox.style, {
[L65]         position: 'fixed',
[L66]         zIndex: '2147483646',
[L67]         border: '2px solid red',
[L68]         pointerEvents: 'none',
[L69]         display: 'none',
[L70]         boxSizing: 'border-box'
    });

[L73]     document.documentElement.append(
[L74]         viewportBox,
[L75]         mediaBox,
[L76]         balloon
    );

[L79]     function setBox(box, rect) {
[L80]         if (!rect || rect.width <= 0 || rect.height <= 0) {
[L81]             box.style.display = 'none';
[L82]             return;
        }

[L85]         Object.assign(box.style, {
[L86]             display: 'block',
[L87]             left: rect.left + 'px',
[L88]             top: rect.top + 'px',
[L89]             width: rect.width + 'px',
[L90]             height: rect.height + 'px'
        });
    }

[L94]     function moveBalloon(x, y) {
[L95]         const margin = 15;
[L96]         let left = x + 18;
[L97]         let top = y + 18;

[L99]         if (left + 530 > innerWidth) left = x - 535;
[L100]         if (top + 250 > innerHeight) top = y - 260;

[L102]         balloon.style.left = Math.max(margin, left) + 'px';
[L103]         balloon.style.top = Math.max(margin, top) + 'px';
    }

[L106]     // --------------------------------------------------
[L107]     // Helpers
[L108]     // --------------------------------------------------

[L110]     const MEDIA_SELECTOR = 'img, video, canvas';

[L112]     function visible(el) {
[L113]         if (!el || !el.getBoundingClientRect) return false;

[L115]         const r = el.getBoundingClientRect();
[L116]         const s = getComputedStyle(el);

[L118]         return (
[L119]             r.width >= CONFIG.minWidth &&
[L120]             r.height >= CONFIG.minHeight &&
[L121]             r.width <= CONFIG.maxWidth &&
[L122]             r.height <= CONFIG.maxHeight &&
[L123]             s.display !== 'none' &&
[L124]             s.visibility !== 'hidden' &&
[L125]             Number(s.opacity) > 0
        );
    }

[L129]     function containsPoint(rect, x, y) {
[L130]         return (
[L131]             x >= rect.left &&
[L132]             x <= rect.right &&
[L133]             y >= rect.top &&
[L134]             y <= rect.bottom
        );
    }

[L138]     function getMediaFromHit(hit, x, y) {
[L139]         if (!hit) return null;

[L141]         // First: the element actually receiving the pointer.
[L142]         if (hit.matches?.(MEDIA_SELECTOR) && visible(hit)) {
[L143]             const r = hit.getBoundingClientRect();
[L144]             if (containsPoint(r, x, y)) return hit;
        }

[L147]         // Next: media inside the hit element or its ancestors.
[L148]         let node = hit;

[L150]         for (let depth = 0;
[L151]              node && depth <= CONFIG.maxAncestorDepth;
[L152]              depth++, node = node.parentElement) {

[L154]             if (node.matches?.(MEDIA_SELECTOR) && visible(node)) {
[L155]                 const r = node.getBoundingClientRect();
[L156]                 if (containsPoint(r, x, y)) return node;
            }

[L159]             if (!node.querySelectorAll) continue;

[L161]             const candidates = node.querySelectorAll(MEDIA_SELECTOR);

[L163]             // Avoid searching enormous page sections.
[L164]             for (let i = 0; i < Math.min(candidates.length, 30); i++) {
[L165]                 const media = candidates[i];

[L167]                 if (!visible(media)) continue;

[L169]                 const r = media.getBoundingClientRect();

[L171]                 if (containsPoint(r, x, y)) return media;
            }
        }

[L175]         return null;
    }

[L178]     // --------------------------------------------------
[L179]     // Stage 1: identify the media under the pointer
[L180]     // --------------------------------------------------

[L182]     function findMediaAtPoint(x, y) {
[L183]         const hits = document.elementsFromPoint(x, y);

[L185]         for (const hit of hits) {
[L186]             const media = getMediaFromHit(hit, x, y);
[L187]             if (media) return media;
        }

[L190]         return null;
    }

[L193]     // --------------------------------------------------
[L194]     // Stage 2: discover the viewport object
[L195]     // --------------------------------------------------

[L197]     function findViewport(media, x, y) {
[L198]         const mediaRect = media.getBoundingClientRect();

[L200]         let best = {
[L201]             element: media,
[L202]             rect: mediaRect,
[L203]             score: Infinity
        };

[L206]         let node = media.parentElement;

[L208]         for (let depth = 1;
[L209]              node && depth <= CONFIG.maxAncestorDepth;
[L210]              depth++, node = node.parentElement) {

[L212]             if (node === document.body ||
[L213]                 node === document.documentElement) break;

[L215]             const r = node.getBoundingClientRect();

[L217]             if (!visible(node)) continue;
[L218]             if (!containsPoint(r, x, y)) continue;

[L220]             // Candidate must contain the media rectangle.
[L221]             const tolerance = 8;

[L223]             const containsMedia =
[L224]                 r.left <= mediaRect.left + tolerance &&
[L225]                 r.top <= mediaRect.top + tolerance &&
[L226]                 r.right >= mediaRect.right - tolerance &&
[L227]                 r.bottom >= mediaRect.bottom - tolerance;

[L229]             if (!containsMedia) continue;

[L231]             const area = r.width * r.height;
[L232]             const mediaArea = mediaRect.width * mediaRect.height;

[L234]             // Reject containers much larger than the media.
[L235]             if (area > mediaArea * 5) continue;

[L237]             const score =
[L238]                 area +
[L239]                 depth * mediaArea * 0.015;

[L241]             if (score < best.score) {
[L242]                 best = {
[L243]                     element: node,
[L244]                     rect: r,
                    score
                };
            }
        }

[L250]         return best;
    }

[L253]     // --------------------------------------------------
[L254]     // Stage 3: find the surrounding card
[L255]     // --------------------------------------------------

[L257]     function findCard(viewport) {
[L258]         let node = viewport;
[L259]         let best = viewport;

[L261]         for (let i = 0; node && i < 7; i++) {
[L262]             const text = (node.innerText || '').trim();

[L264]             if (text.length >= 10 && text.length <= 2500) {
[L265]                 best = node;
[L266]                 break;
            }

[L269]             node = node.parentElement;
        }

[L272]         return best;
    }

[L275]     function cleanText(value) {
[L276]         return (value || '')
[L277]             .replace(/\s+/g, ' ')
[L278]             .trim();
    }

[L281]     // --------------------------------------------------
[L282]     // Stage 4: extract title and author
[L283]     // --------------------------------------------------

[L285]     function extractMetadata(card, media) {
[L286]         const titleSelectors = [
[L287]             '#video-title',
            'h1',
            'h2',
            'h3',
[L291]             '[class*="Title"]',
[L292]             '[class*="title"]',
[L293]             '[title]'
        ];

[L296]         const authorSelectors = [
[L297]             '#channel-name',
[L298]             'ytd-channel-name',
[L299]             '[class*="ChannelName"]',
[L300]             '[class*="channel-name"]',
[L301]             '[class*="Author"]',
[L302]             '[class*="author"]',
[L303]             '[class*="Uploader"]',
[L304]             '[class*="uploader"]'
        ];

[L307]         let title = '';
[L308]         let author = '';

[L310]         for (const selector of titleSelectors) {
[L311]             const el = card.querySelector(selector);
[L312]             if (!el) continue;

[L314]             title = cleanText(
[L315]                 el.getAttribute('title') ||
[L316]                 el.getAttribute('aria-label') ||
[L317]                 el.innerText ||
[L318]                 el.textContent
            );

[L321]             if (title.length >= 3 && title.length < 300) break;
[L322]             title = '';
        }

[L325]         // YouTube modern lockup / Shorts support.
[L326]         if (!title) {
[L327]             const ytTitle = card.querySelector(
[L328]                 '.ytLockupMetadataViewModelTitle,' +
[L329]                 '.yt-core-attributed-string'
            );

[L332]             if (ytTitle) {
[L333]                 title = cleanText(ytTitle.innerText || ytTitle.textContent);
            }
        }

[L337]         for (const selector of authorSelectors) {
[L338]             const el = card.querySelector(selector);
[L339]             if (!el) continue;

[L341]             author = cleanText(el.innerText || el.textContent);

[L343]             if (author.length >= 2 && author.length < 150) break;
[L344]             author = '';
        }

[L347]         const link =
[L348]             media.closest('a[href]') ||
[L349]             card.querySelector('a[href]');

[L351]         return {
[L352]             title,
[L353]             author,
[L354]             link: link?.href || ''
        };
    }

[L358]     // --------------------------------------------------
[L359]     // Diagnostic output
[L360]     // --------------------------------------------------

[L362]     function describeElement(el) {
[L363]         if (!el) return '(none)';

[L365]         const r = el.getBoundingClientRect();

[L367]         return [
[L368]             `Tag: ${el.tagName}`,
[L369]             `ID: ${el.id || '(none)'}`,
[L370]             `Class: ${String(el.className || '').toString().slice(0, 180)}`,
[L371]             `Size: ${Math.round(r.width)} x ${Math.round(r.height)}`
[L372]         ].join('\n');
    }

[L375]     function report(media, viewport, card, pointerElement) {
[L376]         const meta = extractMetadata(card, media);

[L378]         const mediaRect = media.getBoundingClientRect();
[L379]         const viewportRect = viewport.getBoundingClientRect();

[L381]         const mediaSource =
[L382]             media.currentSrc ||
[L383]             media.src ||
[L384]             media.getAttribute('src') ||
[L385]             media.getAttribute('poster') ||
[L386]             '(no direct src)';

[L388]         const cardText = cleanText(
[L389]             card.innerText || card.textContent
[L390]         ).slice(0, CONFIG.maxTextLength);

[L392]         const output = [
[L393]             '=== VIEWPORT INSPECTOR v0.6 ===',
            '',
[L395]             `Status: ${paused ? 'PAUSED' : 'RUNNING'}`,
            '',
[L397]             '--- POINTER ELEMENT ---',
[L398]             describeElement(pointerElement),
            '',
[L400]             '--- MEDIA ELEMENT (RED) ---',
[L401]             describeElement(media),
[L402]             `Source: ${mediaSource}`,
            '',
[L404]             '--- VIEWPORT OBJECT (CYAN) ---',
[L405]             describeElement(viewport),
[L406]             `Rect: ${Math.round(viewportRect.left)}, ${Math.round(viewportRect.top)}`,
            '',
[L408]             '--- METADATA ---',
[L409]             `Title: ${meta.title || '(not found)'}`,
[L410]             `Author: ${meta.author || '(not found)'}`,
[L411]             `Link: ${meta.link || '(not found)'}`,
            '',
[L413]             '--- CARD TEXT ---',
[L414]             cardText || '(no text found)',
            '',
[L416]             'Ctrl+7 = pause / resume'
[L417]         ].join('\n');

[L419]         if (output !== lastSignature) {
[L420]             balloon.textContent = output;
[L421]             lastSignature = output;
        }
    }

[L425]     // --------------------------------------------------
[L426]     // Main pointer inspection
[L427]     // --------------------------------------------------

[L429]     function update() {
[L430]         timer = null;

[L432]         if (paused) return;

[L434]         const { x, y } = lastPoint;
[L435]         const hits = document.elementsFromPoint(x, y);
[L436]         const pointerElement = hits[0] || null;

[L438]         const media = findMediaAtPoint(x, y);

[L440]         if (!media) {
[L441]             viewportBox.style.display = 'none';
[L442]             mediaBox.style.display = 'none';
[L443]             balloon.style.display = 'none';
[L444]             lastSignature = '';
[L445]             return;
        }

[L448]         const viewportInfo = findViewport(media, x, y);
[L449]         const viewport = viewportInfo.element;
[L450]         const card = findCard(viewport);

[L452]         setBox(mediaBox, media.getBoundingClientRect());
[L453]         setBox(viewportBox, viewport.getBoundingClientRect());

[L455]         report(media, viewport, card, pointerElement);

[L457]         balloon.style.display = 'block';
[L458]         moveBalloon(x, y);
    }

[L461]     document.addEventListener('mousemove', event => {
[L462]         lastPoint = {
[L463]             x: event.clientX,
[L464]             y: event.clientY
        };

[L467]         if (!paused && !timer) {
[L468]             timer = setTimeout(update, CONFIG.updateDelay);
        }
[L470]     }, true);

[L472]     // --------------------------------------------------
[L473]     // Ctrl+7 pause / resume
[L474]     // --------------------------------------------------

[L476]     document.addEventListener('keydown', event => {
[L477]         if (event.ctrlKey && event.code === 'Digit7') {
[L478]             event.preventDefault();
[L479]             event.stopPropagation();

[L481]             paused = !paused;

[L483]             if (paused) {
[L484]                 balloon.textContent += '\n\n[ PAUSED — Ctrl+7 to resume ]';
[L485]             } else {
[L486]                 lastSignature = '';
[L487]                 update();
            }
        }
[L490]     }, true);

[L492]     console.log('[Viewport Inspector] v0.6 loaded');
})();

Use ref_id "turn0file0" to reference this file. For broad questions or unknown locations, retrieve relevant chunks with `files.search` scoped to this file. Use `files.find` only for exact text, and use `files.read` for a known range or to expand relevant results. F

## ?? Assistant

Assistant A.T.: 20261201-13:19:04

Yes. I've checked your uploaded **Viewport-Based Text Inspector 0.6.js**.

I'll update it to v0.7 with this exact hovering-card arrangement:

1. **Card text** — at the very top, including the extracted title, author and card text.
2. **Largest-resolution image** — selected from images inside the cyan bounding box, ranked by `naturalWidth × naturalHeight`.
3. **Other information** — image URL, natural dimensions, media details, viewport details and pointer element.

I'll also preserve Ctrl+7 pause/resume and make the hovering panel scrollable so a large image doesn't push the text out of reach.

<badge color="success">v0.7 created</badge>

<row align="center" gap={2}>
  <icon name="file-code" size="2xl"/>
  **Viewport-Based Text Inspector 0.7.js**
  <spacer/>
  <badge>JavaScript</badge>
</row>

[Download v0.7](sandbox:/mnt/data/Viewport-Based%20Text%20Inspector%200.7.js)

**Additional improvements:**
- The image preview is limited to 260px high, so it won't overwhelm the panel.
- Panel maximum height is 80% of the screen.
- Mouse interaction inside the panel won't cause it to disappear.
- Scrolling works inside the hovering panel.
- Ctrl+7 still pauses and resumes inspection.

I've also checked the JavaScript syntax.

One thing to test: whether the largest image has finished loading when you hover over the cyan box. Unloaded images are skipped rather than incorrectly ranked.

## ?? User

User A.T.: 20261201-13:19:26

pack to zip

## ?? Assistant

Assistant A.T.: 20261201-13:20:40

<row align="center" gap={3}>
  <icon name="file-zip" size="3xl" color="success"/>
  <box flex="1" gap={1}>
    **Viewport-Based Text Inspector 0.7.zip**
    <text color="secondary" size="xs">ZIP archive · 4.8 KB · Contains v0.7 JavaScript</text>
  </box>
  <badge color="success">Ready</badge>
</row>

[**Download v0.7 ZIP**](sandbox:/mnt/data/Viewport-Based%20Text%20Inspector%200.7.zip)

You can extract it and install the `.js` file in Tampermonkey.

## Attachments

- Viewport-Based Text Inspector 0.6.js
