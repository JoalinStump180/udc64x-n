
const KW_STYLE_PROPS = [
    "color",
    "background-color",
    "font-weight",
    "font-style",
    "text-decoration"
  ];

  function copyHighlightStyles(sourceEl, targetEl) {
    if (!sourceEl || !targetEl || sourceEl.nodeType !== 1 || targetEl.nodeType !== 1) return;

    const cs = window.getComputedStyle(sourceEl);
    const parts = [];
    for (const prop of KW_STYLE_PROPS) {
      const val = cs.getPropertyValue(prop);
      if (!val) continue;
      if (prop === "background-color" && (val === "rgba(0, 0, 0, 0)" || val === "transparent")) {
        continue;
      }
      parts.push(`${prop}:${val}`);
    }

    if (parts.length) {
      const existing = targetEl.getAttribute("style") || "";
      targetEl.setAttribute("style", existing ? `${parts.join(";")};${existing}` : parts.join(";"));
    }

    const srcChildren = sourceEl.children;
    const tgtChildren = targetEl.children;
    const len = Math.min(srcChildren.length, tgtChildren.length);
    for (let i = 0; i < len; i++) {
      copyHighlightStyles(srcChildren[i], tgtChildren[i]);
    }
  }


function selectionFragmentFromLiveSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    const frag = document.createDocumentFragment();
    let hasContent = false;
    const seen = new Set();

function appendWrappedDiv(node) {
      if (!node || seen.has(node)) return;
      seen.add(node);

      const clonedNode = node.nodeType === Node.ELEMENT_NODE ? node.cloneNode(true) : null;
      if (clonedNode && node.nodeType === Node.ELEMENT_NODE) {
        copyHighlightStyles(node, clonedNode);
      }

      if (clonedNode && clonedNode.tagName === "DIV") {
        frag.appendChild(clonedNode);
        hasContent = true;
        return;
      }

      const wrapper = document.createElement("div");
      wrapper.appendChild(clonedNode || node.cloneNode(true));
      frag.appendChild(wrapper);
      hasContent = true;
    }

    for (let i = 0; i < sel.rangeCount; i++) {
      const range = sel.getRangeAt(i);
      if (range.collapsed) continue;

      const container = findGithubCodePane(range.commonAncestorContainer);
      const contentsEl = container?.querySelector(".react-code-file-contents");

      if (contentsEl) {
        const lineDivs = Array.from(contentsEl.querySelectorAll("div")).filter((div) => {
          const cls = typeof div.className === "string" ? div.className : "";
          if (
            cls.includes("react-line-numbers") ||
            cls.includes("react-line-number") ||
            cls.includes("TextArea-module")
          ) {
            return false;
          }
          try {
            return range.intersectsNode(div);
          } catch {
            return false;
          }
        });

        if (lineDivs.length > 0) {
          for (const div of lineDivs) {
            appendWrappedDiv(div);
          }
          continue;
        }

        appendWrappedDiv(contentsEl);
        continue;
      }

      const cloned = range.cloneContents();
      if (cloned && (cloned.textContent || "").trim().length > 0) {
        appendWrappedDiv(cloned);
      }
    }

    if (hasContent) return frag;

    const text = String(sel);
    if (text && text.trim()) {
      const div = document.createElement("div");
      div.textContent = text;
      frag.appendChild(div);
      return frag;
    }

    return null;
  }
  
  
  
  
  (() => {
  const contents = document.querySelector(".react-code-file-contents");
  if (!contents) return console.log("No .react-code-file-contents");

  const tokens = Array.from(contents.querySelectorAll("*"))
    .filter((el) => {
      if (el.closest('[class*="line-number"], [class*="LineNumber"], button, svg')) return false;
      const cs = getComputedStyle(el);
      const hasBg = cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
      const hasCustomColor = cs.color && cs.color !== "rgb(31, 35, 40)" && cs.color !== "rgb(89, 99, 110)";
      return hasCustomColor || hasBg;
    })
    .slice(0, 20);

  console.log(
    tokens.map((el) => ({
      tag: el.tagName,
      cls: el.className,
      text: el.textContent?.slice(0, 30),
      color: getComputedStyle(el).color,
      bg: getComputedStyle(el).backgroundColor,
    }))
  );
})();