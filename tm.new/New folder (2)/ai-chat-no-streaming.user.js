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
  //   user:   CSS selector for your own messages (from AI Chat Timestamp v1.8.3)
  //   reply:  CSS selector for a whole turn or a reply
  //   stream: regex for the pathname of the request that returns the reply
  const SITES = {
    'chatgpt.com': {
      user: '[data-message-author-role="user"], .user-message-bubble-color, [data-user-message-bubble]',
      reply: '[data-testid^="conversation-turn-"]',
      stream: /^\/backend-api\/(f\/)?conversation$/,
    },
    'claude.ai': {
      user: '[data-testid="user-message"]',
      reply: '[data-test-render-count]',
      stream: /\/chat_conversations\/[^/]+\/(retry_)?completion$/,
    },
    'gemini.google.com': {
      user: 'user-query, .query-text, mat-card.from-user-message-card-content',
      reply: 'model-response',
      stream: /\/StreamGenerate$/,
    },
    'grok.com': {
      user: 'div[data-testid="user-prompt-bubble"], [data-testid="user-message"], [data-message-author-role="user"]',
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
    site.stream.test(new URL(url, location.href).pathname)  && document.querySelectorAll(site.reply).length > 2;

  // 1. Skip rendering work for off-screen messages
  const style = document.createElement('style');
  const skip = (selector, height) => selector ? `${selector} {
    content-visibility: auto;
    contain-intrinsic-size: auto ${height}px;
  }\n` : '';
  style.textContent = skip(site.user, 80) + skip(site.reply, 600);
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
