# WL_Thumb_Capture_ YouTube Button Debugging

> Platform: chatgpt · Model: auto · Updated: 2026-12-01T05:49:06.234Z

## ?? User

User A.T.: 20261201-11:20:12

---hi why still no button gen'd along each youtube front page 's video thumb   ?

## ?? Assistant

Assistant A.T.: 20261201-11:21:15

[L1] // ==UserScript==
[L2] // @name         WL Thumb Capture (standalone)
[L3] // @namespace    local.wl-thumb-capture
[L4] // @version      0.2.0
[L5] // @description  Standalone watch-later [WL] button on video list thumbnails with seen-pruned upward/downward extraction, UI-tunable walk cap & multi-thumb guard, zzcc toggle, and ZIP export.
[L6] // @match        https://*/*
[L7] // @match        http://*/*
[L8] // @match        *://*/*
[L9] // @grant        GM_getValue
[L10] // @grant        GM_setValue
[L11] // @run-at       document-idle
[L12] // ==/UserScript==

[L14] (function () {
[L15]   "use strict";

[L17]   const ITEMS_KEY = "wlThumbItems";
[L18]   const RULES_KEY = "wlThumbSiteRules";
[L19]   const ENABLED_KEY = "wl-thumb-capture-enabled";
[L20]   const MAX_STEPS_KEY = "wl-thumb-max-walk-steps";
[L21]   const STOP_MULTI_KEY = "wl-thumb-stop-multi-thumb";
[L22]   const MAX_CARD_THUMBS_KEY = "wl-thumb-max-card-thumbs";
[L23]   const MIN_THUMB_W_KEY = "wl-thumb-min-thumb-w";
[L24]   const MIN_THUMB_H_KEY = "wl-thumb-min-thumb-h";

[L26]   const DEFAULT_RULES = [
[L27]     "www.youtube.com; video-thumb-add-watch-later-button",
[L28]     "www.site2.com; 5%-10%, 15%-30%; video-thumb-add-watch-later-button",
[L29]     "disp-url-exclude:",
[L30]     "disp-title-exclude:"
  ];

[L33]   function clampInt(raw, def, min, max) {
[L34]     const n = Number.parseInt(String(raw ?? "").trim(), 10);
[L35]     if (!Number.isInteger(n)) return def;
[L36]     return Math.max(min, Math.min(max, n));
  }

[L39]   let enabled = GM_getValue(ENABLED_KEY, true) !== false;
[L40]   let maxWalkSteps = clampInt(GM_getValue(MAX_STEPS_KEY, 7), 7, 1, 20);
[L41]   let stopMultiThumb = GM_getValue(STOP_MULTI_KEY, true) !== false;
[L42]   let maxCardThumbs = clampInt(GM_getValue(MAX_CARD_THUMBS_KEY, 1), 1, 1, 20);
[L43]   let minThumbW = clampInt(GM_getValue(MIN_THUMB_W_KEY, 110), 110, 40, 2000);
[L44]   let minThumbH = clampInt(GM_getValue(MIN_THUMB_H_KEY, 60), 60, 30, 2000);

[L46]   let panel = null;
[L47]   let bodyEl = null;
[L48]   let listEl = null;
[L49]   let minBtn = null;
[L50]   let enabledBox = null;
[L51]   let maxStepsBox = null;
[L52]   let stopMultiBox = null;
[L53]   let maxCardThumbsBox = null;
[L54]   let minThumbWBox = null;
[L55]   let minThumbHBox = null;
[L56]   let rulesBox = null;
[L57]   let searchBox = null;
[L58]   let rangeBox = null;
[L59]   let hitCountEl = null;
[L60]   let pageLabel = null;
[L61]   let goBox = null;
[L62]   let expanded = false;
[L63]   let pageIndex = 0;
[L64]   const PAGE = 10;
[L65]   let collected = [];

[L67]   function styleBtn(b) {
[L68]     Object.assign(b.style, {
[L69]       display: "inline-block",
[L70]       background: "#e1e1e1",
[L71]       color: "#222",
[L72]       border: "1px solid #888",
[L73]       borderRadius: "4px",
[L74]       padding: "2px 8px",
[L75]       margin: "0 4px 4px 0",
[L76]       height: "24px",
[L77]       font: "12px/20px Segoe UI, sans-serif",
[L78]       cursor: "pointer",
[L79]       visibility: "visible",
[L80]       opacity: "1",
[L81]       boxSizing: "border-box"
    });
[L83]     return b;
  }

[L86]   function extractTokens(raw) {
[L87]     const tokens = [];
[L88]     const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
[L89]     let m;
[L90]     while ((m = re.exec(String(raw || ""))) !== null) {
[L91]       const tok = (m[1] ?? m[2] ?? m[3] ?? "").trim().toLowerCase();
[L92]       if (tok) tokens.push(tok);
    }
[L94]     return tokens;
  }

[L97]   function normalizeHost(raw) {
[L98]     const s = String(raw || "").trim().toLowerCase();
[L99]     if (!s) return "";
    try {
[L101]       if (s.includes("://")) return new URL(s).hostname.toLowerCase();
[L102]       return new URL("https://" + s).hostname.toLowerCase();
[L103]     } catch {
[L104]       return s.replace(/^https?:\/\//, "").split("/")[0];
    }
  }

[L108]   function parseRuleLine(line) {
[L109]     const clean = String(line || "").trim();
[L110]     if (!clean || clean.startsWith("#")) return null;

[L112]     const urlExMatch = clean.match(/^disp-url-exclude\s*:\s*(.*)$/i);
[L113]     if (urlExMatch) {
[L114]       return { kind: "disp-url-exclude", tokens: extractTokens(urlExMatch[1]) };
    }

[L117]     const titleExMatch = clean.match(/^disp-title-exclude\s*:\s*(.*)$/i);
[L118]     if (titleExMatch) {
[L119]       return { kind: "disp-title-exclude", tokens: extractTokens(titleExMatch[1]) };
    }

[L122]     const parts = clean.split(";");
[L123]     if (parts.length < 2) return null;

[L125]     const host = normalizeHost(parts[0]);
[L126]     if (!host) return null;

[L128]     const ranges = [];
[L129]     for (const part of String(parts[1] || "").split(",")) {
[L130]       const token = part.trim();
[L131]       if (!token) continue;
[L132]       const m = token.match(/^(\d+(?:\.\d+)?)\s*%?\s*-\s*(\d+(?:\.\d+)?)\s*%?$/);
[L133]       if (!m) continue;
[L134]       const min = Math.max(0, Math.min(100, parseFloat(m[1])));
[L135]       const max = Math.max(0, Math.min(100, parseFloat(m[2])));
[L136]       if (max > min) ranges.push({ min, max });
    }

[L139]     const tail = parts.slice(2).join(";").toLowerCase();
[L140]     const tnCover = /\btn_cover\b/.test(tail);
[L141]     const addWatchLaterButton = /\bvideo-thumb-add-watch-later-button\b/.test(tail);

[L143]     return ranges.length || tnCover || addWatchLaterButton
[L144]       ? { kind: "site", host, ranges, tnCover, addWatchLaterButton }
[L145]       : null;
  }

[L148]   function parseRulesConfig(vecOrText) {
[L149]     const lines = Array.isArray(vecOrText)
[L150]       ? vecOrText
[L151]       : String(vecOrText || "").split(/\r?\n/);

[L153]     const siteMap = new Map();
[L154]     const urlExclude = [];
[L155]     const titleExclude = [];

[L157]     for (const line of lines) {
[L158]       const parsed = parseRuleLine(line);
[L159]       if (!parsed) continue;
[L160]       if (parsed.kind === "site") {
[L161]         const existing = siteMap.get(parsed.host);
[L162]         if (!existing) {
[L163]           siteMap.set(parsed.host, {
[L164]             kind: "site",
[L165]             host: parsed.host,
[L166]             ranges: parsed.ranges.slice(),
[L167]             tnCover: parsed.tnCover,
[L168]             addWatchLaterButton: parsed.addWatchLaterButton
          });
[L170]         } else {
[L171]           existing.ranges.push(...parsed.ranges);
[L172]           existing.tnCover = existing.tnCover || parsed.tnCover;
[L173]           existing.addWatchLaterButton = existing.addWatchLaterButton || parsed.addWatchLaterButton;
        }
[L175]       } else if (parsed.kind === "disp-url-exclude") {
[L176]         urlExclude.push(...parsed.tokens);
[L177]       } else if (parsed.kind === "disp-title-exclude") {
[L178]         titleExclude.push(...parsed.tokens);
      }
    }

[L182]     return {
[L183]       siteRules: [...siteMap.values()],
[L184]       urlExclude,
[L185]       titleExclude
    };
  }

[L189]   function loadRawRuleLines() {
[L190]     const saved = GM_getValue(RULES_KEY, DEFAULT_RULES);
[L191]     if (Array.isArray(saved)) return saved;
[L192]     return String(saved || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }

[L195]   function loadRulesConfig() {
[L196]     return parseRulesConfig(loadRawRuleLines());
  }

[L199]   function saveRawRuleLines(lines) {
[L200]     GM_setValue(RULES_KEY, lines);
  }

[L203]   function findRuleForLocation(rules = loadRulesConfig().siteRules) {
[L204]     const host = location.hostname.toLowerCase();
[L205]     const bare = host.replace(/^www\./, "");
[L206]     return (
[L207]       rules.find((r) => r.host === host) ||
[L208]       rules.find((r) => r.host.replace(/^www\./, "") === bare) ||
      null
    );
  }

[L213]   function isExcluded(url, title, cfg) {
[L214]     const u = String(url || "").toLowerCase();
[L215]     const t = String(title || "").toLowerCase();
[L216]     return cfg.urlExclude.some((tok) => u.includes(tok)) || cfg.titleExclude.some((tok) => t.includes(tok));
  }

[L219]   function loadItems() {
    try {
[L221]       const rows = GM_getValue(ITEMS_KEY, []);
[L222]       return Array.isArray(rows) ? rows : [];
[L223]     } catch {
[L224]       return [];
    }
  }

[L228]   function saveItems(rows) {
[L229]     GM_setValue(ITEMS_KEY, Array.isArray(rows) ? rows : []);
  }

[L232]   function videoIdFromUrl(rawUrl) {
    try {
[L234]       const u = new URL(rawUrl, location.href);
[L235]       const host = u.hostname.toLowerCase();
[L236]       if (/(^|\.)youtube\.com$/.test(host)) {
[L237]         if (u.searchParams.get("v")) return u.searchParams.get("v");
[L238]         const parts = u.pathname.split("/").filter(Boolean);
[L239]         if (["shorts", "embed", "live"].includes(parts[0])) return parts[1] || "";
      }
[L241]       if (host === "youtu.be") {
[L242]         const p = u.pathname.split("/").filter(Boolean)[0];
[L243]         if (p) return p;
      }
[L245]       const qId = u.searchParams.get("v") || u.searchParams.get("id") || u.searchParams.get("video_id") || "";
[L246]       const path = u.pathname.replace(/\/+$/, "") || "/";
[L247]       return qId ? `${host}${path}?${qId}` : `${host}${path}`;
[L248]     } catch {
[L249]       return String(rawUrl || "").trim();
    }
  }

[L253]   function isVisible(el) {
[L254]     if (!el || el.nodeType !== 1) return false;
[L255]     const r = el.getBoundingClientRect();
[L256]     if (r.width <= 0 || r.height <= 0) return false;
[L257]     const st = getComputedStyle(el);
[L258]     return st.display !== "none" && st.visibility !== "hidden" && parseFloat(st.opacity || "1") > 0;
  }

[L261]   function isThumbImg(img) {
[L262]     if (!img || img.tagName !== "IMG" || !isVisible(img)) return false;
[L263]     if (img.closest("#wl-thumb-panel, #wl-toggle-btn")) return false;
[L264]     const r = img.getBoundingClientRect();
[L265]     if (r.width < minThumbW || r.height < minThumbH) return false;
[L266]     if (r.width > window.innerWidth * 0.88) return false;
[L267]     return true;
  }

[L270]   function countThumbImgs(root) {
[L271]     if (!root || !root.querySelectorAll) return 0;
[L272]     let count = 0;
[L273]     for (const img of root.querySelectorAll("img")) {
[L274]       if (isThumbImg(img)) {
[L275]         count++;
[L276]         if (count > maxCardThumbs) return count;
      }
    }
[L279]     return count;
  }

[L282]   function cleanText(s) {
[L283]     return String(s || "").replace(/\s+/g, " ").trim();
  }

[L286]   function looksLikeDurationOrStat(s) {
[L287]     const t = cleanText(s);
[L288]     if (!t) return true;
[L289]     if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) return true;
[L290]     if (/^(\d+(\.\d+)?[kKmMbB]?|\d[\d,]*)\s*(views?|watching|ago|hours?|days?|weeks?|months?|years?|min|sec)$/i.test(t)) {
[L291]       return true;
    }
[L293]     return false;
  }

[L296]   function classAndIdStr(el) {
[L297]     if (!el || el.nodeType !== 1) return "";
[L298]     const id = typeof el.id === "string" ? el.id : "";
[L299]     const cls = typeof el.className === "string"
[L300]       ? el.className
[L301]       : (el.classList ? [...el.classList].join(" ") : "");
[L302]     return `${id} ${cls}`.toLowerCase();
  }

[L305]   function extractCandidateValue(el) {
[L306]     if (!el || el.nodeType !== 1) return "";
[L307]     const candidates = [
[L308]       el.getAttribute("title"),
[L309]       el.getAttribute("aria-label"),
[L310]       el.textContent
    ];
[L312]     for (const raw of candidates) {
[L313]       const txt = cleanText(raw);
[L314]       if (txt && txt.length >= 2 && !looksLikeDurationOrStat(txt)) {
[L315]         return txt;
      }
    }
[L318]     return "";
  }

[L321]   function findDownForPatterns(root, patterns, seen, rejectValue = "") {
[L322]     if (!root || root.nodeType !== 1 || seen.has(root)) return "";
[L323]     if (root.closest && root.closest("#wl-thumb-panel, #wl-toggle-btn")) {
[L324]       seen.add(root);
[L325]       return "";
    }

[L328]     const stack = [root];
[L329]     while (stack.length > 0) {
[L330]       const node = stack.pop();
[L331]       if (!node || node.nodeType !== 1 || seen.has(node)) continue;
[L332]       seen.add(node);

[L334]       if (node.closest && node.closest("#wl-thumb-panel, #wl-toggle-btn")) {
[L335]         continue;
      }

[L338]       const sig = classAndIdStr(node);
[L339]       if (sig && patterns.some((p) => sig.includes(p))) {
[L340]         const val = extractCandidateValue(node);
[L341]         if (val && val !== rejectValue && val.length <= 160) {
[L342]           return val;
        }
      }

[L346]       const children = node.children;
[L347]       if (children && children.length) {
[L348]         for (let i = children.length - 1; i >= 0; i--) {
[L349]           const ch = children[i];
[L350]           if (!seen.has(ch)) stack.push(ch);
        }
      }
    }
[L354]     return "";
  }

[L357]   function walkUpAndSearch(startEl, patterns, rejectValue = "") {
[L358]     const seen = new Set();
[L359]     if (startEl && startEl.nodeType === 1) {
[L360]       seen.add(startEl);
    }

[L363]     let cur = startEl ? startEl.parentElement : null;
[L364]     for (let step = 1; step <= maxWalkSteps; step++) {
[L365]       if (!cur || cur === document.body || cur === document.documentElement) break;

[L367]       if (stopMultiThumb && countThumbImgs(cur) > maxCardThumbs) {
[L368]         break;
      }

[L371]       const found = findDownForPatterns(cur, patterns, seen, rejectValue);
[L372]       if (found) {
[L373]         seen.clear();
[L374]         return found;
      }

[L377]       cur = cur.parentElement;
    }

[L380]     seen.clear();
[L381]     return "";
  }

[L384]   function findCardContainer(thumbEl, linkEl) {
[L385]     let cur = thumbEl || linkEl;
[L386]     let lastValid = (linkEl && linkEl.parentElement) || (thumbEl && thumbEl.parentElement) || document.body;
[L387]     for (let step = 1; step <= maxWalkSteps; step++) {
[L388]       if (!cur || !cur.parentElement || cur.parentElement === document.body || cur.parentElement === document.documentElement) {
[L389]         break;
      }
[L391]       const parent = cur.parentElement;
[L392]       if (stopMultiThumb && countThumbImgs(parent) > maxCardThumbs) {
[L393]         break;
      }
[L395]       lastValid = parent;
[L396]       cur = parent;
    }
[L398]     return lastValid;
  }

[L401]   function extractVideoUrl(card, thumbEl, linkEl) {
[L402]     if (linkEl && linkEl.href) return linkEl.href;
[L403]     if (thumbEl) {
[L404]       const parentA = thumbEl.closest("a[href]");
[L405]       if (parentA && parentA.href) return parentA.href;
    }
[L407]     if (card && card.querySelectorAll) {
[L408]       const links = [...card.querySelectorAll("a[href]")].filter((a) => {
[L409]         const h = a.getAttribute("href") || "";
[L410]         if (!h || h.startsWith("#") || h.startsWith("javascript:")) return false;
[L411]         if (/\/(@|channel|user|c|uploader|author)\b/i.test(h)) return false;
[L412]         return true;
      });
[L414]       const scored = links
[L415]         .map((a) => {
[L416]           const txt = cleanText(a.textContent || a.getAttribute("title") || a.getAttribute("aria-label") || "");
[L417]           let score = 0;
[L418]           if (/watch\?v=|\/video|\/v\/|\/shorts\//i.test(a.href)) score += 4;
[L419]           if (a.querySelector("img")) score += 2;
[L420]           if (txt.length >= 6 && !looksLikeDurationOrStat(txt)) score += 3;
[L421]           return { a, score };
        })
[L423]         .sort((x, y) => y.score - x.score);
[L424]       if (scored[0]) return scored[0].a.href;
    }
[L426]     return location.href;
  }

[L429]   function extractVideoTitle(thumbEl, card, videoUrl) {
[L430]     const byAttr = walkUpAndSearch(thumbEl, ["title", "video-title", "heading", "headline"]);
[L431]     if (byAttr && byAttr.length >= 3) return byAttr;

[L433]     if (card && card.querySelectorAll) {
[L434]       for (const a of card.querySelectorAll("a[href]")) {
[L435]         if (/\/(@|channel|user|c|uploader|author)\b/i.test(a.getAttribute("href") || "")) continue;
[L436]         if (a.href === videoUrl) {
[L437]           const t = cleanText(a.getAttribute("title") || a.getAttribute("aria-label") || a.textContent || "");
[L438]           if (t.length >= 3 && !looksLikeDurationOrStat(t)) return t;
        }
      }
[L4

## ?? Assistant

Assistant A.T.: 20261201-11:21:15

I checked your uploaded Tampermonkey script, **WL Thumb Capture v0.2.0**. I found a likely reason why the `WL` buttons are not appearing on YouTube's front-page thumbnails.

There are actually **three potential problems**, with the first one being particularly important.

## 1. Your YouTube rule looks correct

At lines 26–30:

```javascript
const DEFAULT_RULES = [
    "www.youtube.com; video-thumb-add-watch-later-button",
    "www.site2.com; 5%-10%, 15%-30%; video-thumb-add-watch-later-button",
    "disp-url-exclude:",
    "disp-title-exclude:"
];
```

And at lines 534–538:

```javascript
function attachWatchLaterButtons() {
    if (!enabled) return;
    const rule = findRuleForLocation();
    if (!rule || !rule.addWatchLaterButton) return;
```

This should recognize `www.youtube.com`.

So the rule itself isn't obviously wrong.

## 2. The biggest problem: YouTube dynamically creates thumbnails

Your script calls:

```javascript
attachWatchLaterButtons();

setInterval(() => {
    ensureUi();
    attachWatchLaterButtons();
}, 1200);
```

This is a reasonable attempt to handle dynamically loaded thumbnails.

However, YouTube uses custom elements and dynamically updates its thumbnail DOM.

Your detection relies on:

```javascript
const imgs = [...document.querySelectorAll("img")].filter(isThumbImg);
```

And:

```javascript
function isThumbImg(img) {
    if (!img || img.tagName !== "IMG" || !isVisible(img)) return false;

    const r = img.getBoundingClientRect();

    if (r.width < minThumbW || r.height < minThumbH) return false;
```

There are two possible problems:

- YouTube thumbnail images might not meet your minimum 110 × 60 pixel requirement at the time of scanning.
- Some thumbnails may be represented by DOM structures that your image detection doesn't recognize.

## 3. Another problem: button insertion container

At lines 487–492:

```javascript
const container =
    (link &&
      link.querySelector("img") === img &&
      link.getBoundingClientRect().height <= img.getBoundingClientRect().height * 1.45)
      ? link
      : img.parentElement;
```

You are sometimes inserting the button directly into the image's parent rather than the thumbnail link.

This can cause positioning problems, depending on YouTube's DOM structure.

---

## My recommended fix

Rather than relying on a 1.2-second full-page scan, I recommend introducing a `MutationObserver`.

It will detect when YouTube adds new thumbnail elements and immediately attempt to attach buttons.

<CodeBlock language="javascript" editable>
// Replace the existing startup + setInterval section:

ensureUi();
armSecretToggle();

attachWatchLaterButtons();

let attachScheduled = false;

const observer = new MutationObserver(() => {
    if (attachScheduled) return;

    attachScheduled = true;

    requestAnimationFrame(() => {
        attachScheduled = false;
        attachWatchLaterButtons();
    });
});

observer.observe(document.documentElement, {
    childList: true,
    subtree: true
});
</CodeBlock>

This eliminates the need for the repeated 1200ms scanning interval.

**Important:** This addresses dynamic loading, but it does not by itself fix thumbnail detection or insertion-container problems.

## One thing I'd like to establish first

Can you tell me which situation you're experiencing?

- A. No `WL` buttons anywhere on YouTube's front page.
- B. Buttons appear on some thumbnails but not others.
- C. Buttons appear initially, but disappear when scrolling.
- D. Buttons work on individual video pages but not the homepage.

This distinction will help me make a proper fix to your v0.2.0 rather than unnecessarily rewriting its working components.

## ?? User

User A.T.: 20261201-11:20:37

No `WL` buttons anywhere on YouTube's front page.

## ?? Assistant

Assistant A.T.: 20261201-11:21:41

Good. Since **no `WL` buttons appear anywhere on YouTube's front page**, let's focus on why the script fails to enter the button-insertion process.

I re-examined your v0.2.0 code. There is one important distinction:

- The 1.2-second scanning interval is already present.
- Therefore, YouTube dynamically loading thumbnails is not necessarily the root cause.
- We should first verify whether your script recognizes the YouTube hostname and passes its site-rule check.

## Step 1. Check the YouTube rule

Your default rule is:

```javascript
"www.youtube.com; video-thumb-add-watch-later-button"
```

Your parser should interpret it as:

```javascript
{
    host: "www.youtube.com",
    addWatchLaterButton: true
}
```

However, Tampermonkey may already have an older saved `RULES_KEY` value. Because `GM_getValue()` prefers saved data over `DEFAULT_RULES`, changing the default in your source code does not automatically update existing settings.

This is a particularly important possibility.

## Step 2. I found a more fundamental bug in your parser

Actually, there is a definite bug in the supplied code.

Look at `parseRuleLine()`:

```javascript
const parts = clean.split(";");

// ...

const tail = parts.slice(2).join(";").toLowerCase();

const addWatchLaterButton =
    /\bvideo-thumb-add-watch-later-button\b/.test(tail);
```

Notice that the parser looks for `video-thumb-add-watch-later-button` **after the second semicolon**.

But your YouTube rule places it before the second semicolon!

Consequently:

```javascript
addWatchLaterButton === false
```

And this condition prevents all button insertion:

```javascript
if (!rule || !rule.addWatchLaterButton) return;
```

<badge color="success">Root cause identified</badge>

## Step 3. The fix

Change your YouTube rule from:

<CodeBlock language="javascript">
"www.youtube.com; video-thumb-add-watch-later-button"
</CodeBlock>

to:

<CodeBlock language="javascript">
"www.youtube.com; ; video-thumb-add-watch-later-button"
</CodeBlock>

The empty second field represents an empty percentage-range configuration.

Now the parser correctly recognizes the third field as a button instruction.

## Step 4. Important: update your saved rules too!

Your script uses:

```javascript
GM_getValue(RULES_KEY, DEFAULT_RULES);
```

So changing `DEFAULT_RULES` alone might not be sufficient.

Do this:

1. Open YouTube.
2. Type `zzcc` on the page to reveal your WL panel.
3. Find the rules textarea.
4. Change its YouTube line to:

```text
www.youtube.com; ; video-thumb-add-watch-later-button
```

5. Click elsewhere to trigger the textarea's `change` event.
6. Refresh YouTube.

You should now see the `WL` buttons on qualifying thumbnails.

---

**My recommendation:** Fix this rule first, without changing your thumbnail detection, MutationObserver, or other code. This is a precise parser bug, and there's no reason to rewrite working components before testing it.

## ?? User

User A.T.: 20261201-11:21:04

try do

## ?? Assistant

Assistant A.T.: 20261201-11:22:28

I fixed the parser bug in your original userscript and created **version 0.2.1**.

<badge color="success">JavaScript syntax check passed</badge>

**What I changed:**
- The parser now searches for feature flags in both the second field and subsequent fields.
- Your original YouTube rule now works without changing its format.
- Existing saved rules should also work; you don't need to manually edit the settings panel.
- Updated the script version to `0.2.1`.

<box border radius="lg" padding={3} gap={2}>
  **Download the corrected userscript**

  <row align="center">
    <icon name="file-code" size="2xl" color="success" />
    <box flex="1" gap={0}>
      **WL_Thumb_Capture_v0.2.1.user.js**
      <caption>Ready to install in Tampermonkey</caption>
    </box>
    <badge color="success">Fixed</badge>
  </row>
  [Download corrected script](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.1.user.js)
</box>

Install it in Tampermonkey, replace the old script, save, and refresh YouTube.

The next thing to check is whether the WL buttons now appear on the homepage.

## ?? User

User A.T.: 20261201-11:21:50

pack to zip

## ?? Assistant

Assistant A.T.: 20261201-11:23:01

<badge color="success">ZIP created</badge>

[Download WL_Thumb_Capture_v0.2.1.zip](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.1.zip)

The ZIP contains `WL_Thumb_Capture_v0.2.1.user.js`.

You can extract it and import the script into Tampermonkey.

## ?? User

User A.T.: 20261201-11:27:11

hi now the WL button is shown ,but a bit small , ; and click it , ---but where i check for the result  ? i think u can let it pop up a dialogue , to disp the detected author and title ; and on the UI pane , where is the 'show all' button --- i need this

## ?? Assistant

Assistant A.T.: 20261201-11:28:16

Yes — I’d improve both parts of the script:

1. **Make the `WL` thumbnail button larger**, so it is easier to see and click.
2. **Show a result dialog after clicking `WL`**, displaying the detected video title and channel/author, so you can confirm what was captured.
3. **Restore or add a `Show All` button in the UI pane**, so you can view all captured entries rather than only the current or filtered entries.

I’ll base the changes on the working v0.2.1 script, preserving its existing capture and storage behavior.

<badge color="success">Version 0.2.2 ready</badge> <badge color="success">Syntax check passed</badge>

I’ve updated your script.

## Changes

**1. Larger WL button**

- Increased font from 11px to 14px.
- Increased button height to 30px.
- Increased clickable width and padding.

**2. Capture-result dialog**

After clicking `WL`, a dialog appears showing:

- Video title
- Author / channel name
- Video URL (clickable)
- Capture date and time

If the author cannot be detected, it explicitly displays `(author not detected)`.

**3. Show All button**

Added two controls to the UI pane:

- `show all` — clears the search and date filters, then displays every saved entry in one scrollable list.
- `paged view` — returns to the normal 10-entries-per-page display.

## Download

<box border radius="lg" padding={3} gap={3}>
  <row align="center">
    <icon name="file-archive" size="2xl" />
    <box flex="1" gap={0}>
      **WL_Thumb_Capture_v0.2.2.zip**
      <caption>ZIP package</caption>
    </box>
    <badge color="success">Ready</badge>
  </row>
  [Download ZIP](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.2.zip)
  <divider color="subtle"/>
  <row align="center">
    <icon name="file-code" size="2xl" />
    **WL_Thumb_Capture_v0.2.2.user.js**
  </row>
  [Download standalone userscript](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.2.user.js)
</box>

Install v0.2.2 in Tampermonkey, replacing v0.2.1.

One useful next test: click several different YouTube thumbnails and check whether the detected author and title are accurate. That will help us improve the extraction logic if YouTube's DOM produces occasional incorrect results.

## ?? User

User A.T.: 20261201-11:38:14

just try aggressive use the textContent to dump  ? and why the 'show all' does not pop anything  ? however the export does have the WL infos,  but i also want it dump the thumbnail image

## ?? Assistant

Assistant A.T.: 20261201-11:41:11

I've made **version 0.2.3**. I found why `Show All` appeared to do nothing, and fixed it.

<badge color="success">v0.2.3 ready</badge> <badge color="success">JavaScript syntax check passed</badge>

## What changed

### 1. Aggressive text extraction

When you click `WL`, the script now collects:

- The card's `innerText`
- The card's full `textContent`
- Thumbnail `alt`, `title` and `src`
- Thumbnail link's `href`, `title`, `aria-label` and `textContent`

The result dialog displays this raw text dump underneath the detected title and author.

It also saves the raw dump with the WL entry, so you can inspect it later in the exported data.

### 2. Why Show All didn't work

I found the problem:

The button changed `showAllRows` and called `renderPanel()`, but the result list was inside `bodyEl`, which remained hidden when the panel was collapsed.

So it was rendering the entries into an invisible area!

Now clicking `show all` also:
- Expands the panel's result area.
- Clears the search and date filters.
- Displays all saved entries in one scrollable list.

### 3. Export actual thumbnail images

<AsyncImage query="YouTube video thumbnail sample colorful video preview" aspectRatio="16:9" maxWidth="220px" />

The ZIP export now attempts to download each thumbnail image and place it alongside its metadata:

```text
wl-export/
  watch_later.json
  video001_Title__Author/
    info.txt
    thumbnail.jpg
  video002_Title__Author/
    info.txt
    thumbnail.webp
```

It uses Tampermonkey's cross-origin request permission for thumbnail downloads. If an image cannot be downloaded, it creates a `thumbnail-download-failed.txt` containing its URL.

The panel also has a new thumbnail preview column.

## Download

<box border radius="lg" padding={3} gap={3}>
  <row align="center">
    <icon name="file-archive" size="2xl" />
    <box flex="1" gap={0}>
      **WL_Thumb_Capture_v0.2.3.zip**
      <caption>ZIP package — recommended</caption>
    </box>
    <badge color="success">Ready</badge>
  </row>
  [Download v0.2.3 ZIP](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.3.zip)
  <divider color="subtle"/>
  [Download standalone userscript](sandbox:/mnt/data/WL_Thumb_Capture_v0.2.3.user.js)
</box>

**Important:** Existing entries can export their thumbnails if they already have a saved `thumbSrc`. The new raw text dump will be available for entries captured after installing v0.2.3.

I'd test with two or three new videos first, then export the ZIP and inspect the `info.txt` and thumbnail files.

## ?? User

User A.T.: 20261201-11:53:39

are u utilizing the textContent of each father  ?

## ?? Assistant

Assistant A.T.: 20261201-11:54:51

Yes, but **not of every parent element individually**. There is an important distinction in v0.2.3.

Currently, the script does this:

```javascript
const content = card ? String(card.textContent || "") : "";
```

Here, `card` is the container selected by `findCardContainer()`.

`card.textContent` already concatenates the text of all its descendant elements, including nested elements.

It also dumps:

```javascript
linkEl.textContent
```

So the current extraction covers:

| Element | Uses `textContent`? |
|---|---|
| Selected video card | Yes |
| Thumbnail link | Yes |
| Every descendant inside the card | Yes, aggregated |
| Each parent/ancestor individually | No |
| Entire YouTube page | No |

## What I suggest

For more aggressive debugging, I'd change it to walk upward from the thumbnail, collecting the `textContent` of **every parent**, one level at a time.

For example:

```javascript
function dumpParentTextContent(thumbEl, maxSteps = 8) {
    const result = [];
    let el = thumbEl;

    for (let i = 0; el && i < maxSteps; i++) {
        result.push(
            `===== LEVEL ${i} =====\n` +
            `TAG: ${el.tagName}\n` +
            `CLASS: ${el.className}\n` +
            `TEXT:\n${el.textContent || ""}`
        );

        el = el.parentElement;
    }

    return result.join("\n\n");
}
```

This would let us compare the text at each DOM level and discover exactly which parent contains the video title and author.

**I'd use this approach for v0.2.4.** It will give us much better diagnostic evidence than relying on a single guessed card container.

## ?? User

User A.T.: 20261201-11:55:15

just give me a small tm snippet that do&#x20;
```
dumpParentTextContent   
```

this for el under mouse pointer , and use an hovering balllon displaying it   ?

## ?? Assistant

Assistant A.T.: 20261201-11:56:22

Here is a small standalone Tampermonkey script. Move your mouse over any element, and a floating balloon will display the `textContent` of that element and each of its parent elements, level by level.

<CodeBlock language="javascript" editable>
// ==UserScript==
// @name         DOM Parent TextContent Inspector
// @namespace    local.dom.inspector
// @version      0.1
// @description  Show textContent of hovered element and its parents
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MAX_LEVELS = 8;
    const MAX_TEXT = 3000;

    // Create floating balloon
    const balloon = document.createElement('div');

    Object.assign(balloon.style, {
        position: 'fixed',
        zIndex: '2147483647',
        display: 'none',
        width: '520px',
        maxHeight: '65vh',
        overflow: 'auto',
        padding: '10px',
        background: '#171717',
        color: '#eeeeee',
        border: '1px solid #888',
        borderRadius: '7px',
        boxShadow: '0 4px 15px #0009',
        font: '12px/1.45 Consolas, monospace',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'none'
    });

    document.documentElement.appendChild(balloon);

    function dumpParentTextContent(el) {
        const result = [];
        let current = el;

        for (let i = 0; current && i < MAX_LEVELS; i++) {

            const tag = current.tagName;
            const id = current.id ? '#' + current.id : '';

            const classes = typeof current.className === 'string'
                ? '.' + current.className.trim().replace(/\s+/g, '.')
                : '';

            const text = (current.textContent || '')
                .trim()
                .slice(0, MAX_TEXT);

            result.push(
                `========== LEVEL ${i} ==========\n` +
                `TAG: ${tag}${id}${classes}\n` +
                `SIZE: ${current.getBoundingClientRect().width.toFixed(0)} x ` +
                `${current.getBoundingClientRect().height.toFixed(0)}\n` +
                `TEXTCONTENT:\n${text}`
            );

            current = current.parentElement;
        }

        return result.join('\n\n');
    }

    let scheduled = false;
    let mouseX = 0;
    let mouseY = 0;

    document.addEventListener('mousemove', function (e) {
        mouseX = e.clientX;
        mouseY = e.clientY;

        if (scheduled) return;
        scheduled = true;

        requestAnimationFrame(() => {
            scheduled = false;

            const el = document.elementFromPoint(mouseX, mouseY);

            if (!el || el === balloon || balloon.contains(el)) return;

            balloon.textContent = dumpParentTextContent(el);
            balloon.style.display = 'block';

            // Keep balloon inside viewport
            const left = Math.min(
                mouseX + 18,
                window.innerWidth - balloon.offsetWidth - 10
            );

            const top = Math.min(
                mouseY + 18,
                window.innerHeight - balloon.offsetHeight - 10
            );

            balloon.style.left = Math.max(5, left) + 'px';
            balloon.style.top = Math.max(5, top) + 'px';
        });

    }, true);

})();
</CodeBlock>

### What the balloon displays

For example, when hovering over a YouTube thumbnail:

```text
========== LEVEL 0 ==========
TAG: IMG
TEXTCONTENT:

========== LEVEL 1 ==========
TAG: A#thumbnail
TEXTCONTENT:
...

========== LEVEL 2 ==========
TAG: YTD-THUMBNAIL
TEXTCONTENT:
...

========== LEVEL 3 ==========
TAG: YT-LOCKUP-VIEW-MODEL
TEXTCONTENT:
Video title
Channel name
...
```

**Useful detail:** `textContent` includes all descendant text, not just the text visually displayed. Therefore, comparing each parent level should help identify exactly which YouTube container holds the title and author.

You can change `MAX_LEVELS` to 12 if you want to inspect more ancestors.

## ?? User

User A.T.: 20261201-11:56:36

let it be , when i press ctrl+7 toggle pause of it ,so that i can view the text   ?

## ?? Assistant

Assistant A.T.: 20261201-11:57:39

Yes. I'll make `Ctrl + 7` toggle **pause / resume**:

- **Normal mode:** The balloon follows your mouse and updates continuously.
- **Paused mode:** The balloon freezes in place, preserving the text so you can read or select it.
- **Press Ctrl + 7 again:** Resume live inspection.

Replace the previous script with this version:

<CodeBlock language="javascript" editable>
// ==UserScript==
// @name         DOM Parent TextContent Inspector
// @namespace    local.dom.inspector
// @version      0.2
// @description  Inspect parent textContent with Ctrl+7 pause toggle
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MAX_LEVELS = 8;
    const MAX_TEXT = 3000;

    let paused = false;
    let scheduled = false;
    let mouseX = 0;
    let mouseY = 0;

    const balloon = document.createElement('div');

    Object.assign(balloon.style, {
        position: 'fixed',
        zIndex: '2147483647',
        display: 'none',
        width: '520px',
        maxHeight: '65vh',
        overflow: 'auto',
        padding: '10px',
        background: '#171717',
        color: '#eeeeee',
        border: '1px solid #888',
        borderRadius: '7px',
        boxShadow: '0 4px 15px #0009',
        font: '12px/1.45 Consolas, monospace',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'auto'
    });

    document.documentElement.appendChild(balloon);

    function dumpParentTextContent(el) {
        const result = [];
        let current = el;

        for (let i = 0; current && i < MAX_LEVELS; i++) {
            const rect = current.getBoundingClientRect();

            const tag = current.tagName;
            const id = current.id ? '#' + current.id : '';

            const classes = typeof current.className === 'string'
                ? '.' + current.className.trim().replace(/\s+/g, '.')
                : '';

            const text = (current.textContent || '')
                .trim()
                .slice(0, MAX_TEXT);

            result.push(
                `========== LEVEL ${i} ==========\n` +
                `TAG: ${tag}${id}${classes}\n` +
                `SIZE: ${rect.width.toFixed(0)} x ${rect.height.toFixed(0)}\n` +
                `TEXTCONTENT:\n${text}`
            );

            current = current.parentElement;
        }

        return result.join('\n\n');
    }

    function updateBalloon() {
        if (paused) return;

        const el = document.elementFromPoint(mouseX, mouseY);

        if (!el || el === balloon || balloon.contains(el)) return;

        balloon.textContent =
            dumpParentTextContent(el) +
            '\n\n========== CTRL + 7: PAUSE / RESUME ==========';

        balloon.style.display = 'block';

        const left = Math.min(
            mouseX + 18,
            window.innerWidth - balloon.offsetWidth - 10
        );

        const top = Math.min(
            mouseY + 18,
            window.innerHeight - balloon.offsetHeight - 10
        );

        balloon.style.left = Math.max(5, left) + 'px';
        balloon.style.top = Math.max(5, top) + 'px';
    }

    document.addEventListener('mousemove', function (e) {
        mouseX = e.clientX;
        mouseY = e.clientY;

        if (paused || scheduled) return;

        scheduled = true;

        requestAnimationFrame(() => {
            scheduled = false;
            updateBalloon();
        });
    }, true);

    document.addEventListener('keydown', function (e) {
        if (!e.ctrlKey || e.altKey || e.shiftKey || e.key !== '7') return;

        e.preventDefault();
        e.stopPropagation();

        paused = !paused;

        if (paused) {
            balloon.style.border = '2px solid #22c55e';
            balloon.textContent += '\n\n[ PAUSED — Ctrl+7 to resume ]';
        } else {
            balloon.style.border = '1px solid #888';
            updateBalloon();
        }
    }, true);

})();
</CodeBlock>

<badge color="success">Ctrl + 7</badge> Pause / resume.

One small improvement worth adding later: a copy-to-clipboard shortcut for the entire parent-text dump.

## Attachments

- Pasted text.txt
