(() => {
  if (window.__eventExplorerInstalled) return;
  window.__eventExplorerInstalled = true;

  let rules = [];
  const MAX_TEXT = 2000;
  const MAX_HTML = 4000;

  function parseConfig(source) {
    const parsed = [];
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#")) return;

      const match = line.match(/^([a-z][a-z0-9_-]*)\s*:\s*(.+)$/i);
      if (!match) {
        errors.push({ line: index + 1, message: "Expected directive: name: selector" });
        return;
      }

      const directive = match[1].toLowerCase();
      const selector = match[2].trim();

      if (directive !== "logdiv") {
        errors.push({ line: index + 1, message: `Unknown directive "${directive}"` });
        return;
      }

      try {
        document.querySelector(selector); // Syntax validation only.
        parsed.push({ directive, selector, line: index + 1 });
      } catch (error) {
        errors.push({ line: index + 1, message: `Invalid CSS selector: ${error.message}` });
      }
    });

    return { rules: parsed, errors };
  }

  function applyConfig(source) {
    const result = parseConfig(source);
    rules = result.rules;
  }

  function describeElement(element, selector) {
    const text = (element.innerText || element.textContent || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);

    return {
      selector,
      tag: element.tagName || "",
      id: element.id || "",
      className: typeof element.className === "string" ? element.className : "",
      text,
      outerHTML: (element.outerHTML || "").slice(0, MAX_HTML)
    };
  }

  document.addEventListener("click", event => {
    if (!rules.length) return;

    let target = event.target;
    if (target && target.nodeType !== Node.ELEMENT_NODE) {
      target = target.parentElement;
    }
    if (!(target instanceof Element)) return;

    for (const rule of rules) {
      let matched = null;
      try {
        matched = target.closest(rule.selector);
      } catch (_) {
        continue;
      }
      if (!matched) continue;

      const details = describeElement(matched, rule.selector);
      chrome.runtime.sendMessage({
        type: "EVENT_EXPLORER_ADD_EVENT",
        event: {
          source: "DOM",
          type: "click",
          directive: rule.directive,
          selector: rule.selector,
          target: details,
          pageUrl: location.href,
          pageTitle: document.title
        }
      }).catch(() => {});
    }
  }, true);

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "EVENT_EXPLORER_CONFIG_UPDATE") {
      applyConfig(message.config);
    }
  });

  chrome.storage.local.get("eventExplorer.config").then(data => {
    applyConfig(data["eventExplorer.config"] || "");
  }).catch(() => {});
})();