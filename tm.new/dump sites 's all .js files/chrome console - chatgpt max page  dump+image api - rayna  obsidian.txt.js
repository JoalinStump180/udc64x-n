
(async () => {
  const timestamp = new Date().toISOString();
  const safe = (fn, fallback = null) => {
    try { return fn(); } catch (e) {
      return { error: String(e) };
    }
  };

  const elements = [];
  const shadowRoots = [];
  const frames = [];
  const images = [];
  const links = [];
  const sourceCandidates = [];
  const canvases = [];
  const videos = [];

  function inspectRoot(root, path = "document") {
    if (!root || !root.querySelectorAll) return;

    const all = [...root.querySelectorAll("*")];

    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      const tag = el.tagName?.toLowerCase();
      const selector = `${path} > ${tag}[${i}]`;

      elements.push({
        path: selector,
        tag,
        id: el.id || null,
        class: typeof el.className === "string"
          ? el.className : null,
        attributes: safe(() =>
          Object.fromEntries([...el.attributes].map(a =>
            [a.name, a.value]
          ))
        ),
        text: safe(() =>
          (el.innerText || el.textContent || "").slice(0, 3000)
        ),
        html: safe(() => el.outerHTML?.slice(0, 12000)),
        rect: safe(() => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x, y: r.y,
            width: r.width, height: r.height
          };
        }),
        style: safe(() => {
          const s = getComputedStyle(el);
          return {
            display: s.display,
            visibility: s.visibility,
            backgroundImage: s.backgroundImage,
            content: s.content
          };
        })
      });

      if (tag === "img") {
        images.push({
          path: selector,
          src: el.getAttribute("src"),
          currentSrc: el.currentSrc,
          srcset: el.getAttribute("srcset"),
          alt: el.alt,
          title: el.title,
          loading: el.loading,
          complete: el.complete,
          naturalWidth: el.naturalWidth,
          naturalHeight: el.naturalHeight,
          html: el.outerHTML
        });
      }

      if (tag === "a") {
        links.push({
          path: selector,
          href: el.href,
          text: (el.innerText || "").trim(),
          html: el.outerHTML
        });
      }

      if (tag === "canvas") {
        canvases.push({
          path: selector,
          width: el.width,
          height: el.height,
          dataURL: safe(() => el.toDataURL())
        });
      }

      if (tag === "video") {
        videos.push({
          path: selector,
          src: el.src,
          poster: el.poster,
          currentSrc: el.currentSrc
        });
      }

      const text = (el.innerText || "").trim();

      if (/source\s*:/i.test(text) ||
          /zoom\.nl|straatfotografie/i.test(text)) {
        sourceCandidates.push({
          path: selector,
          tag,
          text: text.slice(0, 5000),
          html: el.outerHTML?.slice(0, 20000)
        });
      }

      // Inspect accessible open Shadow DOM.
      if (el.shadowRoot) {
        shadowRoots.push({
          host: selector,
          html: safe(() => el.shadowRoot.innerHTML)
        });
        inspectRoot(el.shadowRoot, selector + " >>> shadow");
      }

      // Inspect same-origin iframe documents.
      if (tag === "iframe") {
        frames.push({
          path: selector,
          src: el.src,
          html: safe(() => el.contentDocument?.documentElement?.outerHTML)
        });
        safe(() => {
          if (el.contentDocument)
            inspectRoot(el.contentDocument, selector + " >>> iframe");
        });
      }
    }
  }

  inspectRoot(document);

  const dump = {
    dumpVersion: 1,
    capturedAt: timestamp,
    page: {
      url: location.href,
      title: document.title,
      referrer: document.referrer,
      html: document.documentElement.outerHTML
    },
    visibleText: document.body?.innerText || "",
    images,
    links,
    sourceCandidates,
    canvases,
    videos,
    elements,
    shadowRoots,
    frames,
    performanceResources: safe(() =>
      performance.getEntriesByType("resource").map(r => ({
        name: r.name,
        type: r.initiatorType,
        duration: r.duration,
        size: r.transferSize
      }))
    )
  };

  const json = JSON.stringify(dump, null, 2);
  const blob = new Blob([json], {
    type: "application/json"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `chatgpt_page_max_dump_${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 60000);

  console.log("Page dump completed:", {
    bytes: blob.size,
    images: images.length,
    links: links.length,
    sourceCandidates: sourceCandidates.length,
    elements: elements.length,
    resources: dump.performanceResources?.length
  });
})();
