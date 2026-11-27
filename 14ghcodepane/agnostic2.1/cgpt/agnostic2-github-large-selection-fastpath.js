/**
 * agnostic-fetch.js
 * Fetches or serializes HTML while preserving layout CSS and converting/retaining
 * math structures agnostically without hardcoding renderer-specific class names.
 */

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

  if (keepStyles) {
    const layoutCss = extractLayoutStyle(sourceEl);
    if (layoutCss) {
      clone.setAttribute("style", layoutCss);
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

  const sKids = Array.from(srcNode.childNodes || []);
  const tKids = Array.from(tgtNode.childNodes || []);
  const len = Math.min(sKids.length, tKids.length);

  for (let i = 0; i < len; i++) {
    const sourceChild = sKids[i];
    const targetChild = tKids[i];

    // Range/clone operations can omit nodes, so only recurse when node types
    // and (for elements) tag names still correspond.
    if (sourceChild.nodeType !== targetChild.nodeType) continue;
    if (
      sourceChild.nodeType === Node.ELEMENT_NODE &&
      sourceChild.tagName !== targetChild.tagName
    ) continue;

    inlineComputedStylesDeep(sourceChild, targetChild);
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

  const candidates = Array.from(container.querySelectorAll("*")).filter((el) => {
    if (isNonCodeUi(el)) return false;

    const tag = el.tagName;
    if (tag === "BR" || tag === "SPAN" || tag === "CODE" || tag === "A") return false;

    const text = (el.textContent || "").replace(/\r\n?/g, "\n").trim();
    if (!text) return false;

    // Do not impose the former 2,000-character ceiling. Some rendered code
    // lines or grouped blocks can legitimately be much longer.
    return wantedLines.some((line) =>
      text === line || text.includes(line) || line.includes(text)
    );
  });

  // Prefer the smallest candidate that contains each selected line.
  // Match each requested line independently and in order. Do NOT deduplicate
  // by text: repeated source lines are distinct lines and must all survive.
  const chosen = [];
  const used = new Set();
  let after = null;

  for (const wanted of wantedLines) {
    const matches = candidates
      .filter((el) => {
        if (used.has(el)) return false;
        const text = (el.textContent || "").replace(/\r\n?/g, "\n").trim();
        return text === wanted || text.includes(wanted) || wanted.includes(text);
      })
      .filter((el) => {
        if (!after) return true;
        const relation = after.compareDocumentPosition(el);
        return Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING);
      })
      .sort((a, b) => {
        const aLen = (a.textContent || "").trim().length;
        const bLen = (b.textContent || "").trim().length;
        if (aLen !== bLen) return aLen - bLen;
        const pos = a.compareDocumentPosition(b);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });

    const best = matches[0];
    if (best) {
      chosen.push(best);
      used.add(best);
      after = best;
    }
  }

  return chosen;
}

function selectionFragmentAgnostic() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);

  // Selection.toString() is the authoritative text representation. Keep it
  // separately; do not assume cloneContents().textContent has identical
  // newline semantics.
  const rawText = String(sel).replace(/\r\n?/g, "\n");
  if (!rawText.trim()) return null;

  const wantedLines = rawText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const container = findBestCodeContainer(
    range.commonAncestorContainer || sel.anchorNode,
    wantedLines
  );

  const lineEls = getLineElementsAgnostic(container, range, wantedLines);
  const wrapper = document.createElement("div");

  if (lineEls.length > 0) {
    for (const srcLine of lineEls) {
      const cloned = srcLine.cloneNode(true);
      inlineComputedStylesDeep(srcLine, cloned);

      const lineWrapper = document.createElement("div");
      lineWrapper.style.whiteSpace = "pre";
      lineWrapper.appendChild(cloned);
      wrapper.appendChild(lineWrapper);
    }

    const reconstructedText = wrapper.textContent || "";
    console.debug("[agnostic2] selection reconstruction", {
      selectedLength: rawText.length,
      reconstructedLength: reconstructedText.length,
      selectedLines: wantedLines.length,
      reconstructedLineNodes: lineEls.length,
      exactTextMatch: normalizeSelectionText(reconstructedText) ===
        normalizeSelectionText(rawText)
    });

    // Keep the rich DOM when it covers the selected content. If line matching
    // appears incomplete, use the native Range clone instead of silently
    // exporting a knowingly shorter reconstruction.
    const normalizedSelected = normalizeSelectionText(rawText);
    const normalizedRebuilt = normalizeSelectionText(reconstructedText);
    if (normalizedRebuilt.includes(normalizedSelected)) {
      return wrapper;
    }
  }

  // Fallback: clone the actual selected range and inline computed styles.
  // This retains nested syntax spans and MathJax markup where Range cloning
  // represents them correctly.
  const rangeWrapper = document.createElement("div");
  const rangeClone = range.cloneContents();
  rangeWrapper.appendChild(rangeClone);

  // A clone can have the right characters but lose stylesheet-dependent colors.
  // Inline styles on the cloned subtree by matching its child-node structure
  // against the corresponding source subtree when possible.
  const common = range.commonAncestorContainer;
  const commonElement =
    common.nodeType === Node.ELEMENT_NODE ? common : common.parentElement;

  if (commonElement && rangeWrapper.firstChild) {
    // Apply inherited computed text styling from the selection's common
    // ancestor. Descendant-specific syntax colors are retained by cloned
    // inline styles; GitHub line reconstruction above handles class-based
    // syntax colors when it can identify the line nodes.
    const cs = getComputedStyle(commonElement);
    for (const prop of ["color", "background-color", "font-family", "font-size",
      "font-weight", "font-style", "line-height", "white-space"]) {
      const value = cs.getPropertyValue(prop);
      if (value) rangeWrapper.style.setProperty(prop, value);
    }
  }

  const rangeText = normalizeSelectionText(rangeWrapper.textContent || "");
  const selectedText = normalizeSelectionText(rawText);

  console.debug("[agnostic2] range fallback", {
    selectedLength: rawText.length,
    rangeCloneTextLength: (rangeWrapper.textContent || "").length,
    exactTextMatch: rangeText === selectedText
  });

  // If clone text differs only because block/BR boundaries are represented
  // differently, preserve the rich clone. Never replace it with a plain-text
  // node here because that would destroy syntax coloring.
  return rangeWrapper;
}

function normalizeSelectionText(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}


function exportSelectedPart(filename = "selected-part.html", fallbackToAll = false) {
  const logPrefix = "[agnostic2 export]";
  try {
    const sel = window.getSelection();
    const selectedText = String(sel || "");
    const isGitHub =
      location.hostname === "github.com" ||
      location.hostname.endsWith(".github.com");

    console.info(logPrefix, "started", {
      filename,
      host: location.hostname,
      selectionRangeCount: sel?.rangeCount || 0,
      selectionLength: selectedText.length
    });

    let selectionWrapper = null;

    // Large GitHub selections must bypass the expensive line-discovery pass.
    // It repeatedly scans candidate text against selected lines and can become
    // quadratic on large code selections. Native Range cloning is synchronous
    // and avoids that scan entirely.
    const LARGE_GITHUB_SELECTION_CHARS = 4000;
    const LARGE_GITHUB_SELECTION_LINES = 80;
    const selectedLineCount = selectedText.split(/\r\n?|\n/).length;
    const useNativeRangeFastPath =
      isGitHub &&
      (selectedText.length >= LARGE_GITHUB_SELECTION_CHARS ||
       selectedLineCount >= LARGE_GITHUB_SELECTION_LINES);

    if (isGitHub && !useNativeRangeFastPath) {
      try {
        console.info(logPrefix, "using GitHub line reconstruction", {
          selectedLength: selectedText.length,
          selectedLineCount
        });
        selectionWrapper = selectionFragmentAgnostic();
      } catch (selectionError) {
        console.error(logPrefix, "GitHub reconstruction failed; using native Range", selectionError);
      }
    } else if (useNativeRangeFastPath) {
      console.info(logPrefix, "large GitHub selection: bypassing line reconstruction", {
        selectedLength: selectedText.length,
        selectedLineCount
      });
    }

    if (!selectionWrapper) {
      console.info(logPrefix, "cloning native selection Range");
      selectionWrapper = getSelectionContainer();
    }

    if (!selectionWrapper) {
      if (!fallbackToAll) {
        console.warn(logPrefix, "No active text selection. No file generated.");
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

      console.info(logPrefix, "full-page HTML built", { htmlLength: fullHtml.length });
      return downloadAgnosticHtml(fullHtml, filename);
    }

    console.info(logPrefix, "selection wrapper built", {
      textLength: (selectionWrapper.textContent || "").length,
      childCount: selectionWrapper.childNodes.length,
      method: useNativeRangeFastPath ? "native-range-fast-path" :
        (isGitHub ? "github-reconstruction-or-range" : "native-range")
    });

    console.info(logPrefix, "building standalone HTML");
    const html = buildAgnosticDocument(
      selectionWrapper,
      document.title || "Selected Content",
      {
        keepStyles: true,
        preserveMathml: true,
        stripUiChrome: true
      }
    );

    if (typeof html !== "string" || html.length < 30) {
      throw new Error("HTML builder returned empty or invalid output.");
    }

    console.info(logPrefix, "HTML built; starting download", {
      htmlLength: html.length,
      filename
    });

    const result = downloadAgnosticHtml(html, filename);
    console.info(logPrefix, "download helper completed", result);
    return html;
  } catch (error) {
    console.error(logPrefix, "FAILED before download could complete", error);
    return null;
  }
}

function downloadAgnosticHtml(html, filename = "selected-part.html") {
  if (typeof html !== "string" || html.length === 0) {
    throw new Error("downloadAgnosticHtml received empty HTML.");
  }
  if (typeof Blob === "undefined" || !URL?.createObjectURL) {
    throw new Error("Blob download is unavailable in this execution context.");
  }

  const safeFilename = String(filename || "selected-part.html")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\.html?$/i, "") + ".html";

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = safeFilename;
  a.style.display = "none";
  document.body.appendChild(a);

  try {
    // Keep the anchor attached while clicking. Some Chromium contexts ignore
    // downloads from detached anchors.
    a.click();
  } finally {
    a.remove();
    // Do not revoke immediately: Chromium may not have consumed the Blob URL
    // at the instant the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return {
    ok: true,
    filename: safeFilename,
    bytes: blob.size,
    mimeType: blob.type
  };
}
