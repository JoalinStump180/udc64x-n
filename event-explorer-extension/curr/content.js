(() => {
  if (window.__eventExplorerInstalled) return;
  window.__eventExplorerInstalled = true;

  let rules = [];
  let account = "";
  let messageFilters = [];   // parsed `msg:` lines; empty = page message logging is off
  let urlSettings = { enabled: true, showPrompt: true, blockNavigation: false, inPageSelectionEnabled: true };
  let keywordPrompts = {};
  const URL_SETTINGS_KEY = "eventExplorer.urlSettings";
  const KEYWORD_PROMPTS_KEY = "eventExplorer.keywordPrompts";
  const MAX_TEXT = 2000;
  const MAX_HTML = 4000;
  const MAX_DATA_URL = 2000; // inline data: images larger than this are not logged


  // Ctrl+9 ancestor picker. Text budget is cumulative across the complete list.
  const ANCESTOR_TEXT_BUDGET = 2000;
  let lastPointer = { x: 0, y: 0, seen: false };
  let ancestorPickerHost = null;
  let ancestorPickerShadow = null;
  let ancestorPickerRows = [];

  document.addEventListener("pointermove", event => {
    lastPointer = { x: event.clientX, y: event.clientY, seen: true };
  }, true);

  function normalizeAncestorText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function buildElementSelector(element) {
    if (!(element instanceof Element)) return "";
    const parts = [];
    let node = element;
    while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 8) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += `#${CSS.escape(node.id)}`;
        parts.unshift(part);
        break;
      }
      const classes = typeof node.className === "string"
        ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 3)
        : [];
      if (classes.length) part += classes.map(name => `.${CSS.escape(name)}`).join("");
      const parent = node.parentElement;
      if (parent) {
        const sameTag = [...parent.children].filter(child => child.tagName === node.tagName);
        if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      const candidate = parts.join(" > ");
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch (_) {}
      node = parent;
    }
    return parts.join(" > ");
  }

  function collectAncestorRows(startElement) {
    const rows = [];
    let total = 0;
    let node = startElement instanceof Element ? startElement : null;
    let depth = 0;
    const groupId = (globalThis.crypto?.randomUUID?.() || `dom-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    while (node && node !== document.documentElement && node !== document.body) {
      const text = normalizeAncestorText(node.innerText || node.textContent || "");
      // Exclude the next ancestor entirely if it would exceed the shared budget.
      if (total + text.length > ANCESTOR_TEXT_BUDGET) break;
      rows.push({
        depth,
        groupId,
        selector: buildElementSelector(node),
        relativeSelector: depth === 0 ? ":scope" : "",
        tagName: node.tagName.toLowerCase(),
        idAttribute: node.id || "",
        className: typeof node.className === "string" ? node.className : "",
        text
      });
      total += text.length;
      depth++;
      node = node.parentElement;
    }
    return { rows, total };
  }

  function closeAncestorPicker() {
    if (ancestorPickerHost) ancestorPickerHost.remove();
    ancestorPickerHost = null;
    ancestorPickerShadow = null;
    ancestorPickerRows = [];
  }

  function openAncestorPicker() {
    if (!lastPointer.seen) return;
    const target = document.elementFromPoint(lastPointer.x, lastPointer.y);
    if (!(target instanceof Element)) return;
    const result = collectAncestorRows(target);
    if (!result.rows.length) return;
    closeAncestorPicker();
    ancestorPickerRows = result.rows;

    ancestorPickerHost = document.createElement("div");
    ancestorPickerHost.id = "event-explorer-ancestor-picker-host";
    ancestorPickerHost.style.cssText = "all:initial;position:fixed;z-index:2147483647;inset:0;pointer-events:none;";
    ancestorPickerShadow = ancestorPickerHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      *{box-sizing:border-box} .panel{pointer-events:auto;position:fixed;right:18px;top:18px;width:min(520px,calc(100vw - 36px));max-height:min(78vh,720px);display:flex;flex-direction:column;background:#fff;color:#202124;border:1px solid #bbb;border-radius:10px;box-shadow:0 8px 32px #0005;font:13px/1.4 Arial,sans-serif;overflow:hidden}
      .head,.foot{padding:10px 12px;background:#f6f7f8;display:flex;align-items:center;gap:8px}.head{justify-content:space-between;border-bottom:1px solid #ddd}.foot{border-top:1px solid #ddd;justify-content:space-between}.title{font-weight:700;font-size:14px}.meta{color:#666;font-size:11px}.list{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:7px}.item{border:1px solid #ddd;border-radius:7px;padding:8px}.line{display:flex;align-items:center;gap:8px}.line input{margin:0}.tag{font-weight:700;overflow-wrap:anywhere}.depth{color:#777;font-size:11px}.preview{margin:6px 0 0 24px;color:#444;white-space:pre-wrap;overflow-wrap:anywhere;max-height:54px;overflow:auto}.btn{border:1px solid #bbb;border-radius:6px;background:#fff;padding:6px 10px;cursor:pointer;color:#222}.primary{background:#1769d2;color:#fff;border-color:#1769d2}.btn:disabled{opacity:.45;cursor:default}.close{font-size:18px;line-height:1;padding:2px 8px}.status{font-size:11px;color:#555;min-height:15px}
    `;
    const panel = document.createElement("section");
    panel.className = "panel";
    panel.innerHTML = `
      <div class="head"><div><div class="title">DOM ancestor picker</div><div class="meta">Ctrl+9 · cumulative text budget: ${ANCESTOR_TEXT_BUDGET.toLocaleString()} characters · ${result.total} used</div></div><button class="btn close" data-action="close" title="Close">×</button></div>
      <div class="list" id="ancestorList"></div>
      <div class="foot"><div><div class="meta" id="selectionCount">0 selected</div><div class="status" id="saveStatus" role="status"></div></div><div><button class="btn" data-action="clear">Clear</button> <button class="btn primary" data-action="save" disabled>Add selected to IndexedDB</button></div></div>`;
    ancestorPickerShadow.append(style, panel);
    const list = panel.querySelector("#ancestorList");
    result.rows.forEach((row, index) => {
      const item = document.createElement("div");
      item.className = "item";
      const line = document.createElement("label");
      line.className = "line";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.index = String(index);
      const name = document.createElement("span");
      name.className = "tag";
      name.textContent = `${index + 1}. <${row.tagName}>${row.idAttribute ? "#" + row.idAttribute : ""}${row.className ? "." + row.className.trim().split(/\s+/).join(".") : ""}`;
      const depth = document.createElement("span");
      depth.className = "depth";
      depth.textContent = index === 0 ? "current element" : `${row.depth} parent level(s)`;
      line.append(checkbox, name, depth);
      const preview = document.createElement("div");
      preview.className = "preview";
      preview.textContent = row.text || "(empty text)";
      item.append(line, preview);
      list.append(item);
    });

    const updateSelection = () => {
      const selected = panel.querySelectorAll('input[type="checkbox"]:checked').length;
      panel.querySelector("#selectionCount").textContent = `${selected} selected`;
      panel.querySelector('[data-action="save"]').disabled = selected === 0;
    };
    list.addEventListener("change", updateSelection);
    panel.addEventListener("click", async event => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "close") { closeAncestorPicker(); return; }
      if (action === "clear") {
        panel.querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = false; });
        updateSelection();
        return;
      }
      if (action === "save") {
        const indexes = [...panel.querySelectorAll('input[type="checkbox"]:checked')].map(input => Number(input.dataset.index));
        const records = indexes.map(index => ({ ...ancestorPickerRows[index], pageUrl: location.href, pageTitle: document.title }));
        button.disabled = true;
        panel.querySelector("#saveStatus").textContent = "Saving…";
        try {
          const response = await chrome.runtime.sendMessage({ type: "EVENT_EXPLORER_INDEX_ANCESTORS", records });
          if (!response?.ok) throw new Error(response?.error || "IndexedDB save failed.");
          panel.querySelector("#saveStatus").textContent = `Saved ${response.added} record(s) to IndexedDB.`;
          panel.querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = false; });
          updateSelection();
        } catch (error) {
          panel.querySelector("#saveStatus").textContent = `Save failed: ${error.message}`;
          button.disabled = false;
        }
      }
    });
    document.documentElement.append(ancestorPickerHost);
  }

  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey && event.code === "Digit9")) return;
    const active = document.activeElement;
    if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
    event.preventDefault();
    event.stopPropagation();
    openAncestorPicker();
  }, true);

  function parseConfig(source) {
    const parsed = [];
    let configuredAccount = "";
    const configuredMessageFilters = [];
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
        // msg: patt1 "two words" /re/i +required !excluded   (see msgpatterns.js); `msg: message` or `msg: *` = everything
        const { filter, errors: patternErrors } = EEMsgPatterns.parseValue(value);
        patternErrors.forEach(message => errors.push({ line: index + 1, message }));
        if (filter.all || filter.any.length || filter.must.length) {
          configuredMessageFilters.push(filter);
        } else if (!patternErrors.length) {
          errors.push({ line: index + 1, message: "msg: needs at least one pattern (use * to accept everything)" });
        }
        return;
      }

      if (directive !== "logdiv") {
        errors.push({ line: index + 1, message: `Unknown directive "${directive}"` });
        return;
      }

      // Grammar: logdiv: [autotest1|autotest2] <selector> [maxText] [urlfilter: terms...] [attr: ...]
      // urlfliter is accepted as a backwards-compatible spelling of urlfilter.
      const attrMatch = value.match(/\s+attr\s*:\s*/i);
      const beforeAttr = (attrMatch ? value.slice(0, attrMatch.index) : value).trim();
      const urlMatch = beforeAttr.match(/\s+urlf(?:ilter|liter)\s*:\s*(.*)$/i);
      const selectorSpec = (urlMatch ? beforeAttr.slice(0, urlMatch.index) : beforeAttr).trim();
      const urlTerms = urlMatch ? urlMatch[1].trim().split(/\s+/).filter(Boolean) : [];
      const urlFilterAll = urlTerms.includes("*");
      const urlFilters = urlFilterAll ? [] : urlTerms.map(term => term.toLowerCase());
      let selector = selectorSpec;
      let nearestMax = 0;
      let chainText = false;   // autotest2: text = clicked element + its ancestors, joined with "--"
      const autoMatch = selectorSpec.match(/^autotest([12])\s+(.+?)\s+(\d+)$/i);
      if (autoMatch) {
        chainText = autoMatch[1] === "2";
        selector = autoMatch[2].trim();
        nearestMax = Number(autoMatch[3]);
      }
      const rule = {
        directive,
        selector,
        nearestMax,
        chainText,
        urlFilters,
        urlFilterAll,
        line: index + 1,
        idMacroPaths: [],
        lastingTimeoutMs: 0,
        imageSelector: "",
        logImage: false,
        autoImages: false,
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

          if (/^auto$/i.test(part)) {
            rule.autoImages = true;
            rule.logImage = true;
            continue;
          }

        if (/^log_image$/i.test(part)) {
          rule.logImage = true;
          continue;
        }


        if (0) {
        const logImageMatch = part.match(/^log_image(?:\s*:\s*|\s+(.+))?$/i);
        if (logImageMatch) {
          rule.logImage = true;
          const optionalSelector = (logImageMatch[1] || "").trim();
          if (optionalSelector) {
            try {
              document.querySelector(optionalSelector);
            } catch (error) {
              errors.push({ line: index + 1, message: `Invalid log_image selector: ${error.message}` });
              return;
            }
            rule.imageSelector = optionalSelector;
          }
          continue;
        }
        }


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
      messageFilters: configuredMessageFilters,
      errors
    };
  }

  function applyConfig(source) {
    const result = parseConfig(source);
    rules = result.rules;
    account = result.account;
    messageFilters = result.messageFilters;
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

  // Collect every discoverable image URL within a matched logdiv. This deliberately
  // records URL candidates (including lazy-load attributes); the extension worker
  // fetches and persists the actual bytes for offline use.
  function collectAllImageUrls(root) {
    const urls = new Set();
    const nodes = [root, ...Array.from(root.querySelectorAll("*"))];
    for (const el of nodes) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) continue;
      const url = el instanceof HTMLImageElement ? imageUrlFromImg(el) : imageUrlFromElement(el);
      if (url) urls.add(url);
      // CSS permits multiple background layers, each with its own url(...).
      try {
        const bg = getComputedStyle(el).backgroundImage || "";
        const pattern = /url\((['"]?)(.*?)\1\)/g;
        let match;
        while ((match = pattern.exec(bg)) !== null) {
          const bgUrl = resolveImageUrl(match[2]);
          if (bgUrl) urls.add(bgUrl);
        }
      } catch (_) {}
    }
    return [...urls];
  }

  // autotest2: "<own text>--<parent text>--<grandparent text>--..." starting at the matched element.
  // Each level is the element's whole whitespace-collapsed innerText. Levels whose text equals the previous
  // level's text (wrapper divs) are skipped. Climbing stops before body, after CHAIN_MAX_DEPTH levels,
  // or before the total length would exceed `max` (the first level is always kept, trimmed to `max`).
  const CHAIN_DELIM = "--";
  const CHAIN_MAX_DEPTH = 30;
  function ancestorChainText(start, max) {
    const normalizedText = el => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const parts = [];
    let total = 0;
    let node = start;
    let depth = 0;
    while (node && node !== document.body && node !== document.documentElement && depth < CHAIN_MAX_DEPTH) {
      depth++;
      const text = normalizedText(node);
      if (text && text !== parts[parts.length - 1]) {
        if (!parts.length) {
          const first = text.slice(0, max);
          parts.push(first);
          total = first.length;
        } else {
          const added = CHAIN_DELIM.length + text.length;
          if (total + added > max) break;       // ancestors only get longer, so stop here
          parts.push(text);
          total += added;
        }
      }
      node = node.parentElement;
    }
    return parts.join(CHAIN_DELIM);
  }

  function nearestTextContainer(link, max) {
    const normalizedText = el => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    let best = link;
    let parent = link.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      if (normalizedText(parent).length > max) break;
      best = parent;
      parent = parent.parentElement;
    }
    return best;
  }

  function describeElement(element, selector, imageSelector) {
    const matchedRule = rules.find(r => r.selector === selector);
  const logImage = Boolean(matchedRule && matchedRule.logImage);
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
  if (logImage) {
    if (matchedRule.autoImages) {
      const imageUrls = collectAllImageUrls(element);
      if (imageUrls.length) {
        described.imageUrls = imageUrls;
        described.imageUrl = imageUrls[0];
      }
    } else {
      const imageUrl = findImageUrl(element, matchedRule.imageSelector);
      if (imageUrl) described.imageUrl = imageUrl;
    }
  }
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
      const currentUrl = location.href.toLowerCase();
      if (!rule.urlFilterAll && rule.urlFilters.length && !rule.urlFilters.some(term => currentUrl.includes(term))) continue;

      const container = rule.nearestMax && !rule.chainText ? nearestTextContainer(matched, rule.nearestMax) : matched;
      const details = describeElement(container, rule.selector, rule.imageSelector);
      if (rule.nearestMax) {
        if (rule.chainText) details.text = ancestorChainText(matched, rule.nearestMax);
        else if (details.text.length > rule.nearestMax) details.text = details.text.slice(0, rule.nearestMax);
        details.linkText = (matched.innerText || matched.textContent || "").replace(/\s+/g, " ").trim().slice(0, 500);
        details.href = matched.href || matched.getAttribute("href") || "";
      }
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

  // The listener is always installed, but only records events when a `msg:` line accepts the message
  // is present in the Event Explorer configuration.
  window.addEventListener("message", event => {
    if (!messageFilters.length) return;

    const safeData = describeMessageData(event.data);
    let dataPreview;
    try { dataPreview = JSON.stringify(safeData); }
    catch (_) { dataPreview = String(safeData); }
    if (!EEMsgPatterns.accepts(messageFilters, `${event.origin || ""} ${dataPreview}`)) return;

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