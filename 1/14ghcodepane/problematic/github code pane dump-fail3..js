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
        const prev = tgtNode.getAttribute("style") || "";
        tgtNode.setAttribute("style", prev ? `${rules.join(";")};${prev}` : rules.join(";"));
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
    if (!sel || sel.rangeCount === 0) return null;

    const frag = document.createDocumentFragment();
    let hasContent = false;
    const seen = new Set();

    function appendWrappedDiv(srcNode, customClonedNode = null) {
      if (!srcNode || seen.has(srcNode)) return;
      seen.add(srcNode);

      const clonedNode = customClonedNode || (srcNode.nodeType === Node.ELEMENT_NODE ? srcNode.cloneNode(true) : null);
      if (clonedNode && srcNode.nodeType === Node.ELEMENT_NODE) {
        applyComputedStylesDeep(srcNode, clonedNode);
      }

      if (clonedNode && clonedNode.nodeType === Node.ELEMENT_NODE && clonedNode.tagName === "DIV") {
        frag.appendChild(clonedNode);
        hasContent = true;
        return;
      }

      const wrapper = document.createElement("div");
      wrapper.appendChild(clonedNode || srcNode.cloneNode(true));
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
          if (isCodeGutterOrInput(div)) return false;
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
        const wrapper = document.createElement("div");
        wrapper.appendChild(cloned);
        frag.appendChild(wrapper);
        hasContent = true;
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