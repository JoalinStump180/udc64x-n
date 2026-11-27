function findGithubCodePane(startNode) {
    let el = startNode && startNode.nodeType === 1 ? startNode : startNode?.parentElement;
    while (el && el !== document.documentElement) {
      const cls = typeof el.className === "string" ? el.className : "";
      if (
        cls.includes("CodeBlob-module") ||
        cls.includes("codeBlobInner") ||
        cls.includes("react-blob-print") ||
        el.matches?.('[data-testid="code-view"], [class*="react-code-lines"], .blob-wrapper, table.js-file-line-container')
      ) {
        return el;
      }
      el = el.parentElement;
    }
    return document.querySelector('[class*="codeBlobInner"], [class*="CodeBlob-module"], [data-testid="code-view"]');
  }

  function getSelectedLineDivs(range) {
    const container = findGithubCodePane(range.commonAncestorContainer);
    if (!container) return [];

    // Collect direct or nested line containers inside the blob inner wrapper
    const allDivs = Array.from(container.querySelectorAll("div"));
    const lineDivs = allDivs.filter((div) => {
      const cls = typeof div.className === "string" ? div.className : "";
      const tid = div.getAttribute("data-testid") || "";
      return (
        tid.includes("line") ||
        cls.toLowerCase().includes("line") ||
        cls.includes("blob-code") ||
        div.hasAttribute("data-line-number")
      );
    });

    const candidates = lineDivs.length > 0 ? lineDivs : Array.from(container.children);

    if (!range.collapsed) {
      const hit = candidates.filter((el) => {
        try {
          return range.intersectsNode(el);
        } catch {
          return false;
        }
      });
      if (hit.length > 0) return hit;
    }

    // Fallback when selection is in cursor textarea or collapsed: match selected text lines
    const selText = (range.toString() || getLiveSelectionText() || lastSelectionText || "").trim();
    if (!selText) return [];
    const wanted = selText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!wanted.length) return [];

    return candidates.filter((el) => {
      const t = (el.textContent || "").trim();
      return t && wanted.some((w) => t.includes(w) || w.includes(t));
    });
  }

const KW_STYLE_PROPS = [
    "color",
    "background-color",
    "font-weight",
    "font-style",
    "text-decoration",
  ];

  function isCodeGutterOrInput(el) {
    if (!el || el.nodeType !== 1) return false;
    return Boolean(
      el.matches?.(
        'textarea, button, [role="button"], svg, path, .react-line-numbers, .react-line-number, [class*="line-number"], [class*="LineNumber"]'
      )
    );
  }

  function applyComputedStylesDeep(srcNode, tgtNode) {
    if (!srcNode || !tgtNode) return;
    if (isCodeGutterOrInput(srcNode)) {
      tgtNode.remove?.();
      return;
    }

    if (srcNode.nodeType === Node.ELEMENT_NODE && tgtNode.nodeType === Node.ELEMENT_NODE) {
      const cs = window.getComputedStyle(srcNode);
      const rules = [];
      for (const prop of KW_STYLE_PROPS) {
        const val = cs.getPropertyValue(prop);
        if (!val) continue;
        if (prop === "background-color" && (val === "rgba(0, 0, 0, 0)" || val === "transparent")) {
          continue;
        }
        rules.push(`${prop}:${val}`);
      }
      if (rules.length) {
        tgtNode.setAttribute("style", rules.join(";"));
      }
    }

    const sChildren = Array.from(srcNode.children || []);
    const tChildren = Array.from(tgtNode.children || []);
    const len = Math.min(sChildren.length, tChildren.length);
    for (let i = 0; i < len; i++) {
      applyComputedStylesDeep(sChildren[i], tChildren[i]);
    }
  }

  function selectionFragmentFromLiveSelection() {
    const sel = window.getSelection();
    const selText = (sel && sel.rangeCount ? sel.getRangeAt(0).toString() : "") || String(sel || "") || getLiveSelectionText() || "";
    const cleanText = selText.replace(/\r\n?/g, "\n");
    if (!cleanText.trim()) return null;

    const frag = document.createDocumentFragment();
    const seen = new Set();

    const contentsEl =
      document.querySelector(".react-code-file-contents") ||
      findGithubCodePane(sel?.anchorNode)?.querySelector(".react-code-file-contents");

    if (contentsEl) {
      const allRows = Array.from(
        contentsEl.querySelectorAll(".react-code-text.react-code-line-contents")
      ).filter((r) => !isCodeGutterOrInput(r));

      const wantedLines = cleanText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      let matchedRows = [];
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (!range.collapsed) {
          matchedRows = allRows.filter((row) => {
            try {
              return range.intersectsNode(row);
            } catch {
              return false;
            }
          });
        }
      }

      if (matchedRows.length === 0 && wantedLines.length > 0) {
        matchedRows = allRows.filter((row) => {
          const rt = (row.textContent || "").trim();
          return rt && wantedLines.some((w) => rt.includes(w) || w.includes(rt));
        });
      }

      for (const row of matchedRows) {
        if (seen.has(row)) continue;
        seen.add(row);
        const cloned = row.cloneNode(true);
        applyComputedStylesDeep(row, cloned);
        const div = document.createElement("div");
        div.appendChild(cloned);
        frag.appendChild(div);
      }

      if (frag.childNodes.length > 0) return frag;
    }

    for (const line of cleanText.split("\n")) {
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
  
  
  
  function dumpSelectionFragmentToDisk(filename = "github-selection.html") {
    const frag = selectionFragmentFromLiveSelection();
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
  
  
   
   
   
   function makeExportFilename() {
    const cleanPath = location.pathname
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_") || "github-code";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return `${cleanPath}-${stamp}.html`;
  }

  // Example call inside your action handler:
  // dumpSelectionFragmentToDisk(makeExportFilename());