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

function exportSelectedPart(filename = "selected-part.html", fallbackToAll = false) {
  const selectionWrapper = getSelectionContainer();

  if (!selectionWrapper) {
    if (!fallbackToAll) {
      console.warn("No text or elements selected on the page.");
      return null;
    }
    const fullTarget =
      document.querySelector("main") ||
      document.querySelector("article") ||
      document.body;
    return buildAgnosticDocument(fullTarget, document.title || "Exported Page");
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

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);

  return html;
}


