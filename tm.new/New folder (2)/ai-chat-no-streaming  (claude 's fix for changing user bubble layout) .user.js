// ==UserScript==
// @name         AI chats: no streaming + lighter long chats
// @match        https://chatgpt.com/*
// @match        https://claude.ai/*
// @match        https://gemini.google.com/*
// @match        https://grok.com/*
// @match        https://chat.deepseek.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  // One entry per site:
  //   reply:  CSS selector for a whole turn or a reply
  //   stream: regex for the pathname of the request that returns the reply
  const SITES = {
    'chatgpt.com': {
      reply: '[data-testid^="conversation-turn-"]',
      stream: /^\/backend-api\/(f\/)?conversation$/,
    },
    'claude.ai': {
      reply: '[data-test-render-count]',
      stream: /\/chat_conversations\/[^/]+\/(retry_)?completion$/,
    },
    'gemini.google.com': {
      reply: 'model-response',
      stream: /\/StreamGenerate$/,
    },
    'grok.com': {
      reply: '[id^="response-"]',
      stream: /^\/rest\/app-chat\/conversations\/(new|[^/]+\/responses)$/,
    },
    'chat.deepseek.com': {
      reply: '.ds-message',
      stream: /^\/api\/v0\/chat\/(completion|regenerate|continue|edit_message)$/,
    },
  };

  const site = SITES[location.hostname];
  if (!site) return;

  const isReply = (method, url) =>
    String(method).toUpperCase() === 'POST' &&
    site.stream.test(new URL(url, location.href).pathname) &&
    // 2 or fewer turns on the page = first question of a chat, so leave it alone
    document.querySelectorAll(site.reply).length > 2;

  // 1. Skip rendering work for off-screen messages
  const style = document.createElement('style');
  // Only whole turns / replies. Styling the bubbles themselves changes their layout.
  style.textContent = `${site.reply} {
    content-visibility: auto;
    contain-intrinsic-block-size: auto 600px;
  }`;
  document.documentElement.appendChild(style);

  // 2a. Hold back replies read through fetch
  const realFetch = window.fetch;
  window.fetch = async function (input, init) {
    const res = await realFetch.apply(this, arguments);
    const method = init?.method ?? input?.method ?? 'GET';
    if (!res.ok || !res.body || !isReply(method, input?.url ?? input)) return res;

    const chunks = [];
    const holdBack = new TransformStream({
      transform(chunk) { chunks.push(chunk); },
      flush(controller) { chunks.forEach(c => controller.enqueue(c)); }
    });
    return new Response(res.body.pipeThrough(holdBack), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers
    });
  };

  // 2b. Hold back replies read through XMLHttpRequest
  const proto = XMLHttpRequest.prototype;
  const realOpen = proto.open;
  proto.open = function (method, url) {
    delete this.responseText;   // reset if the object is reused
    delete this.response;
    if (isReply(method, url)) {
      for (const prop of ['responseText', 'response']) {
        const real = Object.getOwnPropertyDescriptor(proto, prop).get;
        Object.defineProperty(this, prop, {
          configurable: true,
          get() { return this.readyState === 4 ? real.call(this) : ''; }
        });
      }
    }
    return realOpen.apply(this, arguments);
  };
})();
