/**
 * agnostic-fetch.js
 * Fetches or serializes HTML while preserving layout CSS and converting/retaining
 * math structures agnostically without hardcoding renderer-specific class names.
 */
 


const COLOR_STYLE_PROPS = [
  "color",
  "background-color",
  "font-weight",
  "font-style",
  "text-decoration"
];

function appendStyleProps(el, propsMap) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
  const existing = (el.getAttribute("style") || "").trim();
  const additions = [];

  for (const [prop, val] of Object.entries(propsMap)) {
    if (!val) continue;
    if (
      prop === "background-color" &&
      (val === "rgba(0, 0, 0, 0)" || val === "transparent")
    ) {
      continue;
    }
    additions.push(`${prop}: ${val}`);
  }

  if (!additions.length) return;
  const addedStr = additions.join("; ");
  el.setAttribute(
    "style",
    existing ? `${existing.replace(/;+$/, "")}; ${addedStr}` : addedStr
  );
}

function getComputedColorMap(liveEl) {
  const cs = window.getComputedStyle(liveEl);
  const map = {};
  for (const prop of COLOR_STYLE_PROPS) {
    const v = cs.getPropertyValue(prop);
    if (v) map[prop] = v.trim();
  }
  return map;
}

function applyColorsToClonedFragment(range, container) {
  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!root) return;

  // Collect candidate live elements that intersect the selection
  const liveCandidates = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  if (range.intersectsNode(root)) liveCandidates.push(root);
  let cur;
  while ((cur = walker.nextNode())) {
    if (range.intersectsNode(cur) && !isNonCodeUi(cur)) {
      liveCandidates.push(cur);
    }
  }

  // Track which live candidates have already been matched so repeated tags/lines
  // map in order without reusing the wrong node
  let liveCursor = 0;

  const cloneWalker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
  const toRemove = [];
  let cEl;

  while ((cEl = cloneWalker.nextNode())) {
    const targetText = (cEl.textContent || "").trim();
    let matchedLive = null;

    for (let j = liveCursor; j < liveCandidates.length; j++) {
      const cand = liveCandidates[j];
      if (cand.tagName !== cEl.tagName) continue;
      const candText = (cand.textContent || "").trim();

      // Match when live text contains the cloned element's text (handles partial line/token selections)
      if (!targetText || candText.includes(targetText) || targetText.includes(candText)) {
        matchedLive = cand;
        liveCursor = j;
        break;
      }
    }

    if (matchedLive) {
      appendStyleProps(cEl, getComputedColorMap(matchedLive));
    } else {
      // Fallback to nearest ancestor style if no direct element match was found
      const fallbackRef = liveCandidates[Math.min(liveCursor, liveCandidates.length - 1)] || root;
      appendStyleProps(cEl, { color: window.getComputedStyle(fallbackRef).color });
    }
  }

  for (const node of toRemove) node.remove();
}

function copyComputedColorsToClone(liveNode, clonedNode) {
  if (!liveNode || !clonedNode) return;

  if (
    liveNode.nodeType === Node.ELEMENT_NODE &&
    clonedNode.nodeType === Node.ELEMENT_NODE
  ) {
    if (isNonCodeUi(liveNode)) {
      clonedNode.remove();
      return;
    }

    const cs = window.getComputedStyle(liveNode);
    const rules = [];
    for (const prop of COLOR_STYLE_PROPS) {
      const val = cs.getPropertyValue(prop);
      if (!val) continue;
      if (
        prop === "background-color" &&
        (val === "rgba(0, 0, 0, 0)" || val === "transparent")
      ) {
        continue;
      }
      rules.push(`${prop}: ${val}`);
    }

    if (rules.length) {
      const existing = clonedNode.getAttribute("style");
      clonedNode.setAttribute(
        "style",
        existing ? `${existing}; ${rules.join("; ")}` : rules.join("; ")
      );
    }
  }

  const liveElChildren = Array.from(liveNode.children || []);
  const clonedElChildren = Array.from(clonedNode.children || []);
  const count = Math.min(liveElChildren.length, clonedElChildren.length);
  for (let i = 0; i < count; i++) {
    copyComputedColorsToClone(liveElChildren[i], clonedElChildren[i]);
  }
}
function selectionFragmentWithColors() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  const frag = range.cloneContents();
  if (!frag || !(frag.textContent || "").trim()) return null;

  const wrapper = document.createElement("div");
  wrapper.style.whiteSpace = "pre-wrap";
  wrapper.appendChild(frag);

  applyColorsToClonedFragment(range, wrapper);

  const refEl =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (refEl) {
    appendStyleProps(wrapper, { color: window.getComputedStyle(refEl).color });
  }

  return wrapper;
}
function selectionFragmentWithColors2() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  const frag = range.cloneContents();
  if (!frag || !(frag.textContent || "").trim()) return null;

  const container = document.createElement("div");
  container.appendChild(frag);

  const startRef =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;

  if (startRef) {
    const baseStyle = window.getComputedStyle(startRef);
    if (baseStyle.color) {
      container.style.color = baseStyle.color;
    }
    copyComputedColorsToClone(startRef, container);
  }

  return container;
}



const LAYOUT_STYLE_PROPS = [
  "display",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "vertical-align",
  "text-align",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "margin",
  "padding",
  "grid-template-columns",
  "grid-template-rows",
  "gap",
  "flex",
  "flex-direction",
  "align-items",
  "justify-content",
  "transform",
  "overflow",
  "overflow-x",
  "overflow-y",
  "white-space",
  "font-size",
  "font-weight",
  "font-style",
  "font-family",
  "line-height",
  "color",
  "background",
  "background-color",
  "border",
  "border-top",
  "border-bottom",
  "border-left",
  "border-right"
];

const PRUNE_TAGS = new Set(["SCRIPT", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED"]);
const UI_CHROME_ROLES = new Set(["navigation", "banner", "complementary", "toolbar"]);


/**
 * Returns a detached wrapper element containing only the active user selection,
 * or null if nothing is selected.
 */
function getSelectionContainer() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return null;
  }

  const range = sel.getRangeAt(0);
  const wrapper = document.createElement("div");
  wrapper.appendChild(range.cloneContents());

  // If selection starts/ends mid-element, include ancestor layout/math context
  // when needed by cloning from the common ancestor if it's small/inline.
  const common = range.commonAncestorContainer;
  const startEl =
    common.nodeType === Node.ELEMENT_NODE ? common : common.parentElement;

  if (startEl) {
    const ancestorStyle = getComputedStyle(startEl);
    if (ancestorStyle.display && ancestorStyle.display !== "block") {
      wrapper.style.display = ancestorStyle.display;
    }
  }

  return wrapper;
}



/**
 * Extracts layout-relevant inline declarations from an element's style attribute/declaration.
 */
function extractLayoutStyle(el) {
  if (!el || !el.style || el.style.length === 0) return "";
  const parts = [];
  for (const prop of LAYOUT_STYLE_PROPS) {
    const val = el.style.getPropertyValue(prop);
    if (val && val.trim()) {
      const priority = el.style.getPropertyPriority(prop);
      parts.push(`${prop}: ${val.trim()}${priority ? ` !${priority}` : ""}`);
    }
  }
  return parts.join("; ");
}

/**
 * Checks if a subtree represents a math construct (e.g., <math> or an ancestor of <math>
 * / TeX annotation) without relying on renderer-specific class names.
 */
function containsMathNode(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (el.tagName === "MATH" || el.tagName === "ANNOTATION") return true;
  return Boolean(el.querySelector("math, annotation"));
}

/**
 * Finds a TeX source annotation inside a math container if present.
 */
function findTexAnnotation(el) {
  if (!el || !el.querySelector) return null;
  const ann = el.querySelector('annotation[encoding*="tex" i], annotation[encoding*="latex" i]');
  if (ann && ann.textContent && ann.textContent.trim()) {
    return ann.textContent.trim();
  }
  return null;
}

/**
 * Heuristic check for obvious non-content UI chrome (menus, navbars, toolbars)
 * without hardcoding site or math class names.
 */
function isObviousUiChrome(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (containsMathNode(el)) return false;

  const tag = el.tagName;
  if (tag === "NAV" || tag === "ASIDE") return true;

  const role = (el.getAttribute("role") || "").toLowerCase();
  if (UI_CHROME_ROLES.has(role)) return true;

  if (tag === "BUTTON" && !el.closest("table, pre, code")) {
    const label = (el.getAttribute("aria-label") || el.textContent || "").trim();
    if (label.length <= 40) return true;
  }

  return false;
}

/**
 * Clones and cleans a DOM subtree while preserving CSS rules, layout styles,
 * and math fidelity.
 *
 * @param {Element} sourceEl
 * @param {Object} [options]
 * @param {boolean} [options.keepStyles=true] - Keep <style> elements and layout inline styles.
 * @param {boolean} [options.preserveMathml=true] - Keep <math> elements; if false, replace with TeX text when available.
 * @param {boolean} [options.stripUiChrome=true] - Remove obvious nav/aside/toolbar elements.
 * @returns {Element|null}
 */
 function sanitizeAgnosticNode(sourceEl, options = {}) {
  const {
    keepStyles = true,
    preserveMathml = true,
    stripUiChrome = true
  } = options;

  if (!sourceEl || sourceEl.nodeType !== Node.ELEMENT_NODE) return null;

  const tag = sourceEl.tagName;
  if (PRUNE_TAGS.has(tag)) return null;
  if (stripUiChrome && isObviousUiChrome(sourceEl)) return null;

  // Preserve <style> blocks directly
  if (tag === "STYLE") {
    if (!keepStyles) return null;
    const styleClone = sourceEl.cloneNode(true);
    return styleClone;
  }

  // Handle <math> elements agnostically
  if (tag === "MATH") {
    if (!preserveMathml) {
      const tex = findTexAnnotation(sourceEl);
      if (tex) {
        const span = document.createElement("span");
        span.setAttribute("data-math-source", "tex");
        span.textContent = `$$${tex}$$`;
        return span;
      }
    }
    const mathClone = sourceEl.cloneNode(true);
    if (!keepStyles) {
      mathClone.removeAttribute("style");
    }
    return mathClone;
  }

  const clone = document.createElement(tag.toLowerCase());

  // Copy safe attributes without dropping layout/accessibility/data attributes
  for (const attr of sourceEl.attributes) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on")) continue; // strip inline event handlers
    if (name === "style") continue; // handled below via layout style filter
    if (name === "srcset" || name === "href" || name === "src") {
      clone.setAttribute(attr.name, attr.value);
      continue;
    }
    if (
      name === "class" ||
      name === "id" ||
      name === "role" ||
      name === "dir" ||
      name === "lang" ||
      name === "colspan" ||
      name === "rowspan" ||
      name === "aria-hidden" ||
      name.startsWith("data-")
    ) {
      clone.setAttribute(attr.name, attr.value);
    }
  }

 if (0) if (keepStyles) {
    const layoutCss = extractLayoutStyle(sourceEl);
    if (layoutCss) {
      clone.setAttribute("style", layoutCss);
    }
  }
  
  if (keepStyles) {
  const existingStyle = (sourceEl.getAttribute("style") || "").trim();
  const layoutCss = extractLayoutStyle(sourceEl);
  const merged = [existingStyle, layoutCss].filter(Boolean).join("; ");
  if (merged) {
    clone.setAttribute("style", merged);
  }
}

  for (const child of sourceEl.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      clone.appendChild(document.createTextNode(child.nodeValue));
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const cleanedChild = sanitizeAgnosticNode(child, options);
      if (cleanedChild) {
        clone.appendChild(cleanedChild);
      }
    }
  }

  return clone;
}

/**
 * Wraps cleaned content in a self-contained HTML document with non-destructive
 * overflow guardrails so wide math or tables do not clip or break page width.
 */
 function buildAgnosticDocument(rootElement, title = "Exported Document", options = {}) {
  const doc = document.implementation.createHTMLDocument(title);
  const cleanedRoot = sanitizeAgnosticNode(rootElement, options);

  // Collect any <style> nodes from inside the cleaned root and place them in <head>
  const collectedStyles = [];
  if (cleanedRoot && options.keepStyles !== false) {
    const styleEls = Array.from(cleanedRoot.querySelectorAll("style"));
    for (const s of styleEls) {
      collectedStyles.push(s.textContent || "");
      s.remove();
    }
  }

  const guardrailStyle = doc.createElement("style");
  guardrailStyle.textContent = `
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      max-width: 100%;
      overflow-x: auto;
      line-height: 1.5;
    }
    img, svg, video, canvas, table, pre {
      max-width: 100%;
    }
    table, pre {
      overflow-x: auto;
    }
  `;
  doc.head.appendChild(guardrailStyle);

  if (collectedStyles.length > 0) {
    const userStyle = doc.createElement("style");
    userStyle.textContent = collectedStyles.join("\n\n");
    doc.head.appendChild(userStyle);
  }

  if (cleanedRoot) {
    doc.body.appendChild(cleanedRoot);
  }

  return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
}

/**
 * Fetches a URL and returns cleaned HTML while preserving CSS and math layout.
 */
 async function agnosticFetch(url, options = {}) {
  const {
    selector = "main, article, body",
    fetchInit = {},
    title = document.title || "Fetched Content",
    ...cleanOptions
  } = options;

  const response = await fetch(url, fetchInit);
  if (!response.ok) {
    throw new Error(`Fetch failed (${response.status}) for ${url}`);
  }

  const htmlText = await response.text();
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(htmlText, "text/html");

  const target = parsedDoc.querySelector(selector) || parsedDoc.body;
  return buildAgnosticDocument(target, title, {
    keepStyles: true,
    preserveMathml: true,
    stripUiChrome: true,
    ...cleanOptions
  });
}



//import { buildAgnosticDocument } from "./agnostic-fetch.js";

function exportCurrentPage(filename = "exported-page.html") {
  const target =
    document.querySelector("main") ||
    document.querySelector("article") ||
    document.body;

  const html = buildAgnosticDocument(target, document.title || "Current Page", {
    keepStyles: true,
    preserveMathml: true,
    stripUiChrome: true
  });

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
//usage: 
//exportCurrentPage();

//-----------
//import { buildAgnosticDocument } from "./agnostic-fetch.js";

const STYLE_PROPS = [
  "color",
  "background-color",
  "font-weight",
  "font-style",
  "text-decoration",
];

function isNonCodeUi(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (
    el.matches?.(
      'textarea, input, select, button, [role="button"], svg, path, script, style, noscript, [contenteditable="true"]'
    )
  ) {
    return true;
  }
  const ariaHidden = el.getAttribute?.("aria-hidden");
  if (ariaHidden === "true") return true;
  return false;
}

function inlineComputedStylesDeep(srcNode, tgtNode) {
  if (!srcNode || !tgtNode) return;
  if (isNonCodeUi(srcNode)) {
    tgtNode.remove?.();
    return;
  }

  if (srcNode.nodeType === Node.ELEMENT_NODE && tgtNode.nodeType === Node.ELEMENT_NODE) {
    const cs = window.getComputedStyle(srcNode);
    const rules = [];
    for (const prop of STYLE_PROPS) {
      const val = cs.getPropertyValue(prop);
      if (!val) continue;
      if (
        prop === "background-color" &&
        (val === "rgba(0, 0, 0, 0)" || val === "transparent")
      ) {
        continue;
      }
      rules.push(`${prop}:${val}`);
    }
    if (rules.length) {
      const prev = tgtNode.getAttribute("style") || "";
      tgtNode.setAttribute("style", prev ? `${rules.join(";")};${prev}` : rules.join(";"));
    }
  }

  const sKids = Array.from(srcNode.children || []);
  const tKids = Array.from(tgtNode.children || []);
  const len = Math.min(sKids.length, tKids.length);
  for (let i = 0; i < len; i++) {
    inlineComputedStylesDeep(sKids[i], tKids[i]);
  }
}

function findBestCodeContainer(startNode, wantedLines) {
  let el =
    startNode && startNode.nodeType === Node.ELEMENT_NODE
      ? startNode
      : startNode?.parentElement;

  while (el && el !== document.body && el !== document.documentElement) {
    if (!isNonCodeUi(el)) {
      const txt = (el.textContent || "").trim();
      if (txt && wantedLines.every((w) => txt.includes(w))) {
        // Prefer a container that isn't the entire page
        const rect = el.getBoundingClientRect?.();
        if (rect && rect.height > 20 && rect.width > 100) {
          return el;
        }
      }
    }
    el = el.parentElement;
  }

  // Fallback: scan containers on the page that hold at least the first wanted line
  if (wantedLines.length) {
    const first = wantedLines[0];
    const all = Array.from(document.querySelectorAll("div, table, pre, section, article"));
    for (const cand of all) {
      if (isNonCodeUi(cand)) continue;
      const t = (cand.textContent || "").trim();
      if (!t || !t.includes(first)) continue;
      if (t.length < 200000 && wantedLines.every((w) => t.includes(w))) {
        return cand;
      }
    }
  }

  return document.body;
}

function getLineElementsAgnostic(container, range, wantedLines) {
  if (!container || !wantedLines.length) return [];

  // Look at element descendants that hold text, preferring smaller line-sized elements
  const candidates = Array.from(container.querySelectorAll("*")).filter((el) => {
    if (isNonCodeUi(el)) return false;
    const tag = el.tagName;
    if (tag === "BR" || tag === "SPAN" || tag === "CODE" || tag === "A") return false;
    const t = (el.textContent || "").replace(/\r\n?/g, "\n").trim();
    if (!t || t.length > 2000) return false;
    return wantedLines.some((w) => t === w || t.includes(w) || w.includes(t));
  });

  // Remove outer wrappers if a more specific child element already matches the same text
  const leafMatches = candidates.filter((el) => {
    const t = (el.textContent || "").trim();
    return !candidates.some(
      (other) =>
        other !== el &&
        el.contains(other) &&
        (other.textContent || "").trim() === t
    );
  });

  // Sort in visual/DOM order and deduplicate
  leafMatches.sort((a, b) => {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });

  const unique = [];
  const seenText = new Set();
  for (const el of leafMatches) {
    const key = `${el.tagName}:${(el.textContent || "").trim()}`;
    if (!seenText.has(key)) {
      seenText.add(key);
      unique.push(el);
    }
  }

  return unique;
}

function selectionFragmentAgnostic() {
  const sel = window.getSelection();
  const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  const rawText = (
    (range && !range.collapsed ? range.toString() : "") ||
    String(sel || "") ||
    ""
  ).replace(/\r\n?/g, "\n");

  if (!rawText.trim()) return null;

  const wantedLines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const container = findBestCodeContainer(
    range?.commonAncestorContainer || sel?.anchorNode,
    wantedLines
  );

  const lineEls = getLineElementsAgnostic(container, range, wantedLines);
  const wrapper = document.createElement("div");

  if (lineEls.length > 0) {
    for (const srcLine of lineEls) {
      const cloned = srcLine.cloneNode(true);
      inlineComputedStylesDeep(srcLine, cloned);
      const lineWrapper = document.createElement("div");
      lineWrapper.appendChild(cloned);
      wrapper.appendChild(lineWrapper);
    }
    return wrapper;
  }

  // Last-resort fallback if no DOM line nodes matched.
  for (const line of rawText.split("\n")) {
    const div = document.createElement("div");
    div.style.whiteSpace = "pre";
    div.textContent = line.length ? line : "\u00A0";
    wrapper.appendChild(div);
  }
  return wrapper;
}
function exportSelectedPart(filename = "selected-part.html", fallbackToAll = false) {
  let selectionWrapper = selectionFragmentWithColors();

  if (!selectionWrapper) {
    const fallbackText = String(window.getSelection() || "");
    if (fallbackText.trim()) {
      selectionWrapper = document.createElement("pre");
      selectionWrapper.style.whiteSpace = "pre-wrap";
      selectionWrapper.textContent = fallbackText;
    }
  }

  if (!selectionWrapper) {
    if (!fallbackToAll) {
      console.warn("No text or elements selected on the page.");
      return null;
    }

    const fullTarget =
      document.querySelector("main") ||
      document.querySelector("article") ||
      document.body;

    const fullHtml = buildAgnosticDocument(
      fullTarget,
      document.title || "Exported Page",
      {
        keepStyles: true,
        preserveMathml: true,
        stripUiChrome: true
      }
    );

    return downloadAgnosticHtml(fullHtml, filename);
  }

  const html = buildAgnosticDocument(
    selectionWrapper,
    document.title || "Selected Content",
    {
      keepStyles: true,
      preserveMathml: true,
      stripUiChrome: true
    }
  );

  return downloadAgnosticHtml(html, filename);
}

function exportSelectedPart2(filename = "selected-part.html", fallbackToAll = false) {
  let selectionWrapper = selectionFragmentWithColors();

  if (!selectionWrapper) {
    if (!fallbackToAll) {
      console.warn("No text or elements selected on the page.");
      return null;
    }

    const fullTarget =
      document.querySelector("main") ||
      document.querySelector("article") ||
      document.body;

    const fullHtml = buildAgnosticDocument(
      fullTarget,
      document.title || "Exported Page",
      {
        keepStyles: true,
        preserveMathml: true,
        stripUiChrome: true
      }
    );

    return downloadAgnosticHtml(fullHtml, filename);
  }

  const html = buildAgnosticDocument(
    selectionWrapper,
    document.title || "Selected Content",
    {
      keepStyles: true,
      preserveMathml: true,
      stripUiChrome: true
    }
  );

  downloadAgnosticHtml(html, filename);
  return html;
}

function downloadAgnosticHtml(html, filename) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.toLowerCase().endsWith(".html")
    ? filename
    : `${filename}.html`;

  document.body.appendChild(a);
  a.click();
  a.remove();

  // Give the browser time to start consuming the blob URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return html;
}

