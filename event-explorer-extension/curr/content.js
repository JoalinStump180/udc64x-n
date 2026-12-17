(() => {
  if (window.__eventExplorerInstalled) return;
  window.__eventExplorerInstalled = true;

  let rules = [];
  let account = "";
  let messageMonitoringEnabled = false;
  let urlSettings = { enabled: true, showPrompt: true, blockNavigation: false, inPageSelectionEnabled: true };
  let keywordPrompts = {};
  const URL_SETTINGS_KEY = "eventExplorer.urlSettings";
  const KEYWORD_PROMPTS_KEY = "eventExplorer.keywordPrompts";
  const MAX_TEXT = 2000;
  const MAX_HTML = 4000;
  const MAX_DATA_URL = 2000; // inline data: images larger than this are not logged

  function parseConfig(source) {
    const parsed = [];
    let configuredAccount = "";
    let configuredMessageMonitoring = false;
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) return;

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

      if (directive === "msg") {
        if (value.toLowerCase() === "message") {
          configuredMessageMonitoring = true;
        } else {
          errors.push({ line: index + 1, message: 'Expected "msg: message"' });
        }
        return;
      }

      if (directive !== "logdiv") {
        errors.push({ line: index + 1, message: `Unknown directive "${directive}"` });
        return;
      }

      // Optional rule attributes begin at " attr:"; the preceding text remains CSS.
      const attrMatch = value.match(/\s+attr\s*:\s*/i);
      const selector = (attrMatch ? value.slice(0, attrMatch.index) : value).trim();
      const rule = {
        directive,
        selector,
        line: index + 1,
        idMacroPaths: [],
        lastingTimeoutMs: 0,
        imageSelector: "",
        textTemplate: ""
      };

      if (!selector) {
        errors.push({ line: index + 1, message: "logdiv requires a CSS selector" });
        return;
      }

      if (attrMatch) {
        const attrText = value.slice(attrMatch.index + attrMatch[0].length);
        for (const rawPart of attrText.split(";")) {
          const part = rawPart.trim();
          if (!part) continue;

          const idMatch = part.match(/^id\s+(.+)$/i);
          if (idMatch) {
            const macroPattern = /\$([A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*(?:\[-?\d*:-?\d*\])?)/g;
            let macroMatch;
            while ((macroMatch = macroPattern.exec(idMatch[1])) !== null) {
              rule.idMacroPaths.push(macroMatch[1]);
            }
            if (!rule.idMacroPaths.length) {
              errors.push({ line: index + 1, message: 'attr: id requires one or more macros, e.g. id $account$target.id' });
              return;
            }
            continue;
          }

          // text <template>: evaluated by the Explorer at display time (so edits also re-style old rows);
          // accepted here only so it is not reported as an unknown attribute.
          const textMatch = part.match(/^text\s+(.+)$/i);
          if (textMatch) {
            rule.textTemplate = textMatch[1].trim();
            continue;
          }

          const imageMatch = part.match(/^image(?:\s*:\s*|\s+)(.+)$/i);
          if (imageMatch) {
            const imageSelector = imageMatch[1].trim();
            try {
              document.querySelector(imageSelector);
            } catch (error) {
              errors.push({ line: index + 1, message: `Invalid image selector: ${error.message}` });
              return;
            }
            rule.imageSelector = imageSelector;
            continue;
          }

          const timeoutMatch = part.match(/^lasting_timeout\s*:\s*(\d+)$/i);
          if (timeoutMatch) {
            const timeout = Number(timeoutMatch[1]);
            if (!Number.isSafeInteger(timeout)) {
              errors.push({ line: index + 1, message: "lasting_timeout must be a non-negative integer in milliseconds" });
              return;
            }
            rule.lastingTimeoutMs = timeout;
            continue;
          }

          errors.push({ line: index + 1, message: `Unknown logdiv attribute: ${part}` });
          return;
        }
      }

      if (rule.lastingTimeoutMs > 0 && !rule.idMacroPaths.length) {
        errors.push({ line: index + 1, message: "lasting_timeout requires attr: id with at least one macro" });
        return;
      }

      try {
        document.querySelector(selector);
        parsed.push(rule);
      } catch (error) {
        errors.push({ line: index + 1, message: `Invalid CSS selector: ${error.message}` });
      }
    });

    return {
      rules: parsed,
      account: configuredAccount,
      messageMonitoringEnabled: configuredMessageMonitoring,
      errors
    };
  }

  function applyConfig(source) {
    const result = parseConfig(source);
    rules = result.rules;
    account = result.account;
    messageMonitoringEnabled = result.messageMonitoringEnabled;
  }

  function resolveImageUrl(raw) {
    const value = String(raw || "").trim();
    if (!value) return "";
    if (/^data:/i.test(value)) return value.length <= MAX_DATA_URL ? value : "";
    if (/^blob:/i.test(value)) return ""; // blob URLs die with the page
    try { return new URL(value, location.href).href; } catch (_) { return ""; }
  }

  function imageUrlFromImg(img) {
    const candidates = [
      img.currentSrc, img.getAttribute("src"),
      img.getAttribute("data-src"), img.getAttribute("data-lazy-src"), img.getAttribute("data-original")
    ];
    const srcset = img.getAttribute("srcset") || img.getAttribute("data-srcset");
    if (srcset) candidates.push(srcset.split(",")[0].trim().split(/\s+/)[0]);
    const urls = candidates.map(resolveImageUrl).filter(Boolean);
    // Lazy-load placeholders are often tiny data: images; prefer a real URL.
    return urls.find(url => !/^data:/i.test(url)) || urls[0] || "";
  }

  function imageUrlFromElement(el) {
    if (el instanceof HTMLImageElement) return imageUrlFromImg(el);
    if (el instanceof HTMLVideoElement) return resolveImageUrl(el.getAttribute("poster"));
    if (typeof SVGImageElement !== "undefined" && el instanceof SVGImageElement) {
      return resolveImageUrl(el.getAttribute("href") || el.getAttribute("xlink:href"));
    }
    try {
      const bg = getComputedStyle(el).backgroundImage || "";
      const match = bg.match(/url\((['"]?)(.*?)\1\)/);
      return match ? resolveImageUrl(match[2]) : "";
    } catch (_) {
      return "";
    }
  }

  // Finds a thumbnail inside the clicked element. With an explicit selector the
  // first match wins; otherwise the largest rendered <img>/<video poster> wins,
  // then any CSS background-image.
  function findImageUrl(root, imageSelector) {
    try {
      if (imageSelector) {
        const list = [];
        if (root.matches(imageSelector)) list.push(root);
        list.push(...root.querySelectorAll(imageSelector));
        for (const el of list) {
          const url = imageUrlFromElement(el);
          if (url) return url;
        }
        return "";
      }

      const media = [];
      if (root instanceof HTMLImageElement || root instanceof HTMLVideoElement) media.push(root);
      media.push(...Array.from(root.querySelectorAll("img, video[poster]")).slice(0, 40));
      let best = "";
      let bestArea = -1;
      for (const el of media) {
        const url = imageUrlFromElement(el);
        if (!url) continue;
        const rect = el.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > bestArea) { best = url; bestArea = area; }
      }
      if (best) return best;

      const nodes = [root, ...Array.from(root.querySelectorAll("*")).slice(0, 80)];
      for (const el of nodes) {
        const url = imageUrlFromElement(el);
        if (url) return url;
      }
    } catch (_) {}
    return "";
  }

  function describeElement(element, selector, imageSelector) {
    const text = (element.innerText || element.textContent || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);

    const described = {
      selector,
      tag: element.tagName || "",
      id: element.id || "",
      className: typeof element.className === "string" ? element.className : "",
      text,
      outerHTML: (element.outerHTML || "").slice(0, MAX_HTML)
    };
    const imageUrl = findImageUrl(element, imageSelector);
    if (imageUrl) described.imageUrl = imageUrl;
    return described;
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

      const details = describeElement(matched, rule.selector, rule.imageSelector);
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
        },
        dedup: {
          ruleKey: `${rule.selector}|${rule.idMacroPaths.join("|")}`,
          macroPaths: rule.idMacroPaths,
          lastingTimeoutMs: rule.lastingTimeoutMs
        }
      }).catch(() => {});
    }
  }, true);


  // Keep message-event logging useful while avoiding storage of obvious credentials.
  function sanitizeMessageValue(value, depth = 0) {
    if (depth > 4) return "[depth-limit]";
    if (value === null || typeof value === "boolean" || typeof value === "number") return value;
    if (typeof value === "string") {
      return value
        .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
        .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[JWT REDACTED]")
        .replace(/([?&](?:access_token|id_token|token|auth|code)=)[^&#\s]+/gi, "$1[REDACTED]")
        .slice(0, 1000);
    }
    if (Array.isArray(value)) {
      return value.slice(0, 20).map(item => sanitizeMessageValue(item, depth + 1));
    }
    if (typeof value === "object") {
      const output = {};
      for (const [key, item] of Object.entries(value).slice(0, 40)) {
        if (/(?:token|authorization|cookie|password|secret|credential)/i.test(key)) {
          output[key] = "[REDACTED]";
        } else {
          output[key] = sanitizeMessageValue(item, depth + 1);
        }
      }
      return output;
    }
    return String(value).slice(0, 300);
  }

  function describeMessageData(data) {
    if (typeof data === "string") {
      const trimmed = data.trim();
      if ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
          (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
        try { return sanitizeMessageValue(JSON.parse(trimmed)); } catch (_) {}
      }
      return sanitizeMessageValue(data);
    }
    try {
      return sanitizeMessageValue(data);
    } catch (_) {
      return "[unavailable message data]";
    }
  }

  // The listener is always installed, but only records events when `msg: message`
  // is present in the Event Explorer configuration.
  window.addEventListener("message", event => {
    if (!messageMonitoringEnabled) return;

    const safeData = describeMessageData(event.data);
    let dataPreview;
    try { dataPreview = JSON.stringify(safeData); }
    catch (_) { dataPreview = String(safeData); }

    chrome.runtime.sendMessage({
      type: "EVENT_EXPLORER_ADD_EVENT",
      event: {
        account,
        source: "MSG",
        type: "message",
        selector: "",
        pageUrl: location.href,
        pageTitle: document.title,
        message: {
          origin: String(event.origin || ""),
          data: safeData
        },
        target: {
          tag: "MESSAGE",
          id: "",
          className: "",
          text: `origin=${String(event.origin || "")}; data=${String(dataPreview).slice(0, 2000)}`
        }
      }
    }).catch(() => {});
  }, false);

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