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
  const frag = document.createDocumentFragment();

  if (lineEls.length > 0) {
    for (const srcLine of lineEls) {
      const cloned = srcLine.cloneNode(true);
      inlineComputedStylesDeep(srcLine, cloned);
      const wrap = document.createElement("div");
      wrap.appendChild(cloned);
      frag.appendChild(wrap);
    }
    return frag;
  }

  // Last-resort fallback if no DOM line nodes matched
  for (const line of rawText.split("\n")) {
    const div = document.createElement("div");
    div.textContent = line.length ? line : "\u00A0";
    frag.appendChild(div);
  }
  return frag;
}





function fragmentToHtmlString(frag) {
    const holder = document.createElement("div");
    holder.appendChild(frag.cloneNode(true));

    return [
      "<!doctype html>",
      "<html>",
      "<head>",
      '<meta charset="utf-8">',
      "<title>GitHub Selection Export</title>",
      "<style>",
      "body { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.45; padding: 16px; background: #ffffff; color: #1f2328; }",
      ".exported-code > div { white-space: pre; }",
      "</style>",
      "</head>",
      "<body>",
      `<div class="exported-code">${holder.innerHTML}</div>`,
      "</body>",
      "</html>",
    ].join("\n");
  }

  function dumpSelectionFragmentToDisk(
    filename = "github-selection.html",
    getFragment = selectionFragmentAgnostic
  ) {
    const frag = typeof getFragment === "function" ? getFragment() : getFragment;
    if (!frag) return false;

    const html = fragmentToHtmlString(frag);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".html") ? filename : `${filename}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }