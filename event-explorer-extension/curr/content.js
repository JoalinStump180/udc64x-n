(() => {
  if (window.__eventExplorerInstalled) return;
  window.__eventExplorerInstalled = true;

  let rules = [];
  let account = "";
  let urlSettings = { enabled: true, showPrompt: true, blockNavigation: false, inPageSelectionEnabled: true };
  let keywordPrompts = {};
  const URL_SETTINGS_KEY = "eventExplorer.urlSettings";
  const KEYWORD_PROMPTS_KEY = "eventExplorer.keywordPrompts";
  const MAX_TEXT = 2000;
  const MAX_HTML = 4000;

  function parseConfig(source) {
    const parsed = [];
    let configuredAccount = "";
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#")) return;

      const match = line.match(/^([a-z][a-z0-9_-]*)\s*:\s*(.+)$/i);
      if (!match) {
        errors.push({ line: index + 1, message: "Expected directive: name: value" });
        return;
      }

      const directive = match[1].toLowerCase();
      const value = match[2].trim();

      if (directive === "thisaccount") {
        if (configuredAccount) {
          errors.push({ line: index + 1, message: "Only one thisaccount directive is allowed" });
        } else {
          configuredAccount = value;
        }
        return;
      }

      if (directive !== "logdiv") {
        errors.push({ line: index + 1, message: `Unknown directive "${directive}"` });
        return;
      }

      try {
        document.querySelector(value);
        parsed.push({ directive, selector: value, line: index + 1 });
      } catch (error) {
        errors.push({ line: index + 1, message: `Invalid CSS selector: ${error.message}` });
      }
    });

    return { rules: parsed, account: configuredAccount, errors };
  }

  function applyConfig(source) {
    const result = parseConfig(source);
    rules = result.rules;
    account = result.account;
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

  function findMatchingKeyword(url) {
  //findMatchingKeyword
    //if (!urlSettings.enabled || !urlSettings.blockNavigation|| !urlSettings.inPageSelectionEnabled || typeof url !== "string") return null;
 
    if (!urlSettings.enabled || (!urlSettings.blockNavigation&& !urlSettings.inPageSelectionEnabled) || typeof url !== "string") return null;
    const lowerUrl = url.toLowerCase();
    for (const [keyword, prompt] of Object.entries(keywordPrompts)) {
      if (keyword && lowerUrl.includes(keyword.toLowerCase())) return { keyword, prompt: String(prompt ?? "") };
    }
    return null;
  }

  function interceptLinkNavigation(event) {
    if (!urlSettings.inPageSelectionEnabled) return;
    
    console.log('[ee] content.js: interceptLinkNavigation() is called');
    if (event.defaultPrevented || (event.type === "click" && event.button !== 0) ||
        (event.type === "auxclick" && event.button !== 1)) return;

    let target = event.target;
    if (target && target.nodeType !== Node.ELEMENT_NODE) target = target.parentElement;
    if (!(target instanceof Element)) return;

    const link = target.closest("a[href], area[href]");
    if (!link || link.hasAttribute("download")) return;

    let destination;
    try { destination = new URL(link.href, location.href); } catch (_) { return; }
    if (destination.protocol !== "http:" && destination.protocol !== "https:") return;

    const match = findMatchingKeyword(destination.href);
    if (!match) console.log ('[ee] content.js: interceptLinkNavigation() findMatchingKeyword ret false');
    if (!match) return;

    // Stop the browser's default navigation synchronously, before asking the service worker.
    //if (urlSettings.blockNavigation) event.preventDefault();
    
    
    //this is the dirty logic that i wanted. 
    if (urlSettings.showPrompt) event.preventDefault();
    
    //this may control if : in a blocked site ,
    //event.stopImmediatePropagation();

    const opensNewTab = event.type === "auxclick" || event.button === 1 ||
      event.ctrlKey || event.metaKey || event.shiftKey ||
      (link.target && link.target.toLowerCase() !== "_self");

    chrome.runtime.sendMessage({
      type: "EVENT_EXPLORER_BLOCKED_LINK",
      url: destination.href,
      keyword: match.keyword,
      prompt: match.prompt,
      openInNewTab: !!opensNewTab
    }).catch(error => console.warn("Event Explorer: could not open link confirmation:", error));
  }

  // Capture ordinary clicks, keyboard-activated clicks, and middle-clicks.
  document.addEventListener("click", interceptLinkNavigation, true);
  document.addEventListener("auxclick", interceptLinkNavigation, true);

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
          account,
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

  chrome.storage.local.get([
    "eventExplorer.config", URL_SETTINGS_KEY, KEYWORD_PROMPTS_KEY
  ]).then(data => {
    applyConfig(data["eventExplorer.config"] || "");
    urlSettings = { ...urlSettings, ...(data[URL_SETTINGS_KEY] || {}) };
    if (data[KEYWORD_PROMPTS_KEY] && typeof data[KEYWORD_PROMPTS_KEY] === "object" && !Array.isArray(data[KEYWORD_PROMPTS_KEY])) {
      keywordPrompts = data[KEYWORD_PROMPTS_KEY];
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[URL_SETTINGS_KEY]) {
      urlSettings = { ...urlSettings, ...(changes[URL_SETTINGS_KEY].newValue || {}) };
    }
    if (changes[KEYWORD_PROMPTS_KEY]) {
      const next = changes[KEYWORD_PROMPTS_KEY].newValue;
      keywordPrompts = next && typeof next === "object" && !Array.isArray(next) ? next : {};
    }
  });
})();