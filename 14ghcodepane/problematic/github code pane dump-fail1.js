

function getSelectedLineDivs(range) {
    const lineSelector = '[data-testid="code-line"], [class*="react-code-line"], [class*="blob-code"]';
    const root =
      range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    if (!root) return [];

    const container =
      root.closest('[data-testid="code-view"], [class*="react-code-lines"], .react-blob-print') ||
      root;

    const candidates = Array.from(container.querySelectorAll(lineSelector));
    if (!candidates.length) return [];

    return candidates.filter((el) => {
      try {
        return range.intersectsNode(el);
      } catch {
        return false;
      }
    });
  }

  function selectionFragmentFromLiveSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    const frag = document.createDocumentFragment();
    let hasContent = false;
    const seenDivs = new Set();

    for (let i = 0; i < sel.rangeCount; i++) {
      const range = sel.getRangeAt(i);
      if (range.collapsed) continue;

      const lineDivs = getSelectedLineDivs(range);
      if (lineDivs.length > 0) {
        for (const div of lineDivs) {
          if (!seenDivs.has(div)) {
            seenDivs.add(div);
            frag.appendChild(div.cloneNode(true));
            hasContent = true;
          }
        }
      } else {
        frag.appendChild(range.cloneContents());
        hasContent = true;
      }
    }

    if (hasContent) return frag;

    const text = String(sel);
    if (text) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    return null;
  }













a hint is :the github code view is called read-only-cursor-text-area.TextAread-module_jn40_w_reactBlocTextarea.react-blob-print...
why it is hard to fetch 

the selectionFragmentFromLiveSelection cannot fetch the <div> structure from it , the result is like plain text , why  ?