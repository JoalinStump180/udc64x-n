// ==UserScript==
// @name               AI Chat 全部对话导出 / grok fix  Export All Chats (Kimi, Gemini, Notebook, Grok, DeepSeek & ChatGPT)
// @name:zh-CN         AI Chat 全部对话导出（Kimi、Gemini、Notebook、Grok、DeepSeek & ChatGPT）
// @namespace          https://github.com/wanda1416/ai-chat-exporter
// @version            0.1.35-local
// @author             wanda1416
// @description        Export AI chats and images with cross-site DOM discovery, image-source attribution, Shadow DOM scanning and detailed diagnostics.
// @description:zh-CN  一键批量导出 Kimi / Gemini / NotebookLM / Grok / DeepSeek / ChatGPT 全部对话为 Markdown + JSON 并打包 zip。支持导出区间选择，纯本地运行，数据不离开浏览器。
// @license            MIT
// @homepageURL        https://github.com/wanda1416/ai-chat-exporter
// @supportURL         https://github.com/wanda1416/ai-chat-exporter/issues
// @match              https://www.kimi.com/*
// @match              https://www.kimi.ai/*
// @match              https://kimi.ai/*
// @match              https://gemini.google.com/*
// @match              https://notebook.google.com/*
// @match              https://notebooklm.google.com/*
// @match              https://grok.com/*
// @match              https://chat.deepseek.com/*
// @match              https://chatgpt.com/*
// @match              https://claude.ai/*
// @match              *://*/*
// @grant              GM_getValue
// @grant              GM_setValue
// @grant              GM_xmlhttpRequest
// @connect            *
// @grant              unsafeWindow
// @run-at             document-idle
// ==/UserScript==

/* eslint-disable */

(function () {
  'use strict';
  // Names live in Tampermonkey storage, shared by all sites. Each site's old
  // localStorage list is merged in once, so lines deleted later stay deleted.
  function loadNames(key) {
    let names = GM_getValue(key, "");
    const doneKey = `${key}:merged:${location.host}`;
    if (!GM_getValue(doneKey, false)) {
      let old = "";
      try { old = localStorage.getItem(key) || ""; } catch {}
      const lines = `${names}\n${old}`.split("\n").map((line) => line.trim()).filter(Boolean);
      names = [...new Set(lines)].join("\n");
      GM_setValue(key, names);
      GM_setValue(doneKey, true);
    }
    return names;
  }
  // With @grant the script is sandboxed, so page variables are read through unsafeWindow.
  const PAGE = typeof unsafeWindow !== "undefined" ? unsafeWindow : globalThis;

  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  
  
  
  
  // ---- Add near the other *Client classes ----
const BASE_URL_CLAUDE = "https://claude.ai";
const PLATFORM_CLAUDE = "claude";

class ClaudeClient {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.pageSize = options.pageSize ?? 50;
    this.orgId = options.orgId;
  }

  async get(path) {
    const response = await this.fetchImpl(`${BASE_URL_CLAUDE}${path}`, {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json" }
    });
    if (!response.ok) {
      throw new Error(`Claude GET ${path} failed: ${response.status} ${response.statusText}`);
    }
    return await response.json();
  }

  async resolveOrgId() {
    if (this.orgId) return this.orgId;
    const orgs = await this.get("/api/organizations");
    // pick the org that actually has chat capability
    const org = orgs.find(o => o.capabilities?.includes("chat")) ?? orgs[0];
    this.orgId = org.uuid;
    return this.orgId;
  }

  async listPage(offset) {
    const orgId = await this.resolveOrgId();
    const params = new URLSearchParams({
      limit: String(this.pageSize),
      offset: String(offset),
      consistency: "strong"
    });
    return this.get(`/api/organizations/${orgId}/chat_conversations_v2?${params}`);
  }

  async conversationDetail(id) {
    const orgId = await this.resolveOrgId();
    const params = new URLSearchParams({
      tree: "true",
      rendering_mode: "messages",
      render_all_tools: "true"
    });
    return this.get(`/api/organizations/${orgId}/chat_conversations/${encodeURIComponent(id)}?${params}`);
  }
}

// ---- Parsing helpers ----
function toRoleClaude(sender) {
  return sender === "assistant" ? "assistant" : "user";
}

function claudeToolResultText(block) {
  const items = Array.isArray(block.content) ? block.content : [block.content];
  return items.map((item) => {
    if (typeof item === "string") return item;
    if (!item) return "";
    if (item.title || item.url) return [item.title, item.url, item.text].filter(Boolean).join("\n");
    const text = item.text ?? JSON.stringify(item, null, 2);
    try {
      const run = JSON.parse(text);
      if (run && typeof run.stdout === "string") {
        return [`returncode: ${run.returncode}`, run.stdout, run.stderr && `stderr:\n${run.stderr}`].filter(Boolean).join("\n");
      }
    } catch {}
    return text;
  }).join("\n\n");
}

function parseMessageClaude(raw, attachments, options = {}) {
  const { thinking = true, response = true, commandLog = true } = options;
  const assistant = raw.sender === "assistant";
  const content = [];
  for (const block of raw.content ?? []) {
    if (block.type === "text" && block.text?.trim()) {
      if (response || !assistant) content.push({ type: "text", text: block.text });
    } else if (block.type === "thinking" && thinking) {
      // claude.ai may hide the full thinking and send only summaries.
      const text = block.thinking?.trim() || (block.summaries ?? []).map((s) => s.summary).filter(Boolean).join("\n\n");
      if (text) content.push({ type: "thinking", text });
    } else if (block.type === "tool_use" && commandLog) {
      const command = block.input?.command;
      content.push({
        type: "tool_use",
        name: block.name,
        title: block.input?.description ?? block.message ?? "",
        language: command ? "bash" : "json",
        text: command ?? JSON.stringify(block.input ?? {}, null, 2)
      });
    } else if (block.type === "tool_result" && commandLog) {
      content.push({ type: "tool_result", name: block.name, isError: Boolean(block.is_error), text: claudeToolResultText(block) });
    }
  }
  // Best effort: images the user uploaded to this message (files_v2 / files).
  const attachmentIds = [];
  for (const f of (raw.files_v2 ?? raw.files ?? [])) {
    try {
      const isImg = f.file_kind === "image" || /^image\//.test(f.mime_type ?? "") || f.preview_url || f.preview_asset?.url;
      if (!isImg) continue;
      const id = String(f.file_uuid ?? f.uuid ?? f.file_name ?? "");
      if (!id) continue;
      const rel = f.preview_asset?.url ?? f.preview_url ?? f.thumbnail_asset?.url ?? f.thumbnail_url;
      if (!rel) continue;
      if (!attachments.some((a) => a.id === id)) {
        const att = { id, name: f.file_name, mimeType: f.mime_type || "image/webp" };
        att.url = /^https?:/i.test(rel) ? rel : BASE_URL_CLAUDE + rel;
        if (!f.mime_type) delete att.mimeType;
        attachments.push(att);
      }
      attachmentIds.push(id);
    } catch {}
  }
  if (!content.length && (response || !assistant) && raw.text?.trim()) {
    content.push({ type: "text", text: raw.text });
  }
  if (!content.length && !attachmentIds.length) return null;

  const message = {
    id: String(raw.uuid ?? ""),
    role: toRoleClaude(raw.sender),
    content
  };
  if (attachmentIds.length) message.attachments = attachmentIds;
  if (raw.created_at) message.timestamp = new Date(raw.created_at).toISOString();
  return message;
}

function toConversationClaude(conversationId, detail, options) {
  const messages = [];
  const attachments = [];
  for (const raw of detail.chat_messages ?? []) {
    const message = parseMessageClaude(raw, attachments, options);
    if (message) messages.push(message);
  }
  messages.forEach((m, i) => { m.parentId = i === 0 ? null : messages[i - 1].id; });

  const conversation = {
    schemaVersion: "1",
    id: conversationId,
    platform: PLATFORM_CLAUDE,
    title: detail.name || "",
    messages
  };
  if (detail.model) conversation.model = detail.model;
  if (detail.created_at) conversation.createdAt = new Date(detail.created_at).toISOString();
  if (detail.updated_at) conversation.updatedAt = new Date(detail.updated_at).toISOString();
  if (attachments.length) conversation.attachments = attachments;
  conversation.sourceUrl = `https://claude.ai/chat/${conversationId}`;
  return conversation;
}


function extractArrayClaude(page) {
  if (Array.isArray(page)) return page;
  if (page && typeof page === "object") {
    for (const key of ["conversations", "data", "items", "chat_conversations", "results"]) {
      if (Array.isArray(page[key])) return page[key];
    }
    // Last resort: first array-valued property on the object
    const firstArray = Object.values(page).find((v) => Array.isArray(v));
    if (firstArray) return firstArray;
  }
  console.warn("[ai-chat-exporter][claude] unrecognized list shape, top-level keys:",
    page && typeof page === "object" ? Object.keys(page) : typeof page);
  return [];
}

function parseConversationListClaude(page) {
  const metas = [];
  for (const item of extractArrayClaude(page)) {
    if (!item.uuid) continue;
    const meta = { id: item.uuid, platform: PLATFORM_CLAUDE, title: item.name ?? "" };
    if (item.created_at) meta.createdAt = new Date(item.created_at).toISOString();
    if (item.updated_at) meta.updatedAt = new Date(item.updated_at).toISOString();
    metas.push(meta);
  }
  return metas;
}

const MAX_PAGES_CLAUDE = 1000;
class ClaudeAdapter {
  constructor(options = {}) {
    this.platform = PLATFORM_CLAUDE;
    this.metaCache = new Map();
    this.client = new ClaudeClient(options);
  }
  detect() {
    if (typeof location === "undefined") return false;
    return /(^|\.)claude\.ai$/.test(location.hostname);
  }
  async *listConversations() {
    let offset = 0;
    for (let page = 0; page < MAX_PAGES_CLAUDE; page++) {
      const data = await this.client.listPage(offset);
      const metas = parseConversationListClaude(data);
      if (!metas.length) break;
      for (const meta of metas) {
        this.metaCache.set(meta.id, meta);
        yield meta;
      }
      offset += metas.length;
    }
  }
  async fetchConversation(id) {
    const data = await this.client.conversationDetail(id);
    const conversation = toConversationClaude(id, data, this.claudeOptions);
    return debugConversation(this, id, conversation, data.chat_messages ?? [], data);
  }
  async fetchAttachment() {
    return null; // wire up a files endpoint later if you need attachment bytes
  }
}
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  const BASE_URL$3 = "https://chatgpt.com";
  const DEFAULT_PAGE_SIZE$3 = 28;
  class ChatGPTClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "pageSize");
      __publicField(this, "explicitToken");
      __publicField(this, "cachedToken");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE$3;
      this.explicitToken = options.token;
    }
    /** Resolves the Bearer token from the override or the session endpoint. */
    async token() {
      if (this.explicitToken) return this.explicitToken;
      if (this.cachedToken) return this.cachedToken;
      try {
        const response = await this.fetchImpl(`${BASE_URL$3}/api/auth/session`, {
          method: "GET",
          credentials: "include",
          headers: { accept: "application/json" }
        });
        if (!response.ok) return void 0;
        const session = await response.json();
        this.cachedToken = session.accessToken || void 0;
        return this.cachedToken;
      } catch {
        return void 0;
      }
    }
    async get(path) {
      const token = await this.token();
      const headers = { accept: "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;
      const response = await this.fetchImpl(`${BASE_URL$3}${path}`, {
        method: "GET",
        credentials: "include",
        headers
      });
      if (!response.ok) {
        throw new Error(`ChatGPT GET ${path} failed: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    }
    /** One page of the sidebar history, starting at `offset`. */
    listPage(offset) {
      const params = new URLSearchParams({
        offset: String(offset),
        limit: String(this.pageSize),
        order: "updated"
      });
      return this.get(`/backend-api/conversations?${params.toString()}`);
    }
    /** The full mapping tree for a conversation (all branches, one round-trip). */
    conversationDetail(id) {
      return this.get(`/backend-api/conversation/${encodeURIComponent(id)}`);
    }
    /**
     * Downloads one file (user upload `file-…` or generated image, whose
     * `sediment://file_…` pointer is stripped to the bare id) by resolving the
     * signed URL from the files download endpoint, then fetching it. Best
     * effort: returns null on any failure so a dead file never aborts a batch.
     */
    async downloadFile(fileId) {
      const clean = fileId.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
      try {
        const data = await this.get(
          `/backend-api/files/${encodeURIComponent(clean)}/download`
        );
        if (!data.download_url) return null;
        const response = await this.fetchImpl(data.download_url);
        if (!response.ok) return null;
        const file = { bytes: new Uint8Array(await response.arrayBuffer()) };
        const mime = response.headers.get("content-type");
        if (mime) file.mimeType = mime;
        if (data.file_name) file.name = data.file_name;
        file.sourceUrl = data.download_url;
        return file;
      } catch {
        return null;
      }
    }
  }
  const PLATFORM$4 = "chatgpt";
  const VISIBLE_CONTENT_TYPES = /* @__PURE__ */ new Set(["text", "multimodal_text"]);
  function toRole$3(role) {
    if (role === "assistant" || role === "tool") return "assistant";
    if (role === "system") return "system";
    return "user";
  }
  function toIso$1(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return new Date(Math.round(value * 1e3)).toISOString();
    }
    if (typeof value === "string" && value) {
      const ms = Date.parse(value);
      if (!Number.isNaN(ms)) return new Date(ms).toISOString();
    }
    return void 0;
  }
  function isVisible(raw) {
    var _a2, _b2, _c;
    const role = (_a2 = raw.author) == null ? void 0 : _a2.role;
    if (role !== "user" && role !== "assistant" && role !== "tool") return false;
    if (raw.recipient && raw.recipient !== "all") return false;
    if ((_b2 = raw.metadata) == null ? void 0 : _b2.is_visually_hidden_from_conversation) return false;
    const contentType = (_c = raw.content) == null ? void 0 : _c.content_type;
    return Boolean(contentType && VISIBLE_CONTENT_TYPES.has(contentType));
  }
  function imageAttachment(part) {
    const attachment = { id: part.asset_pointer };
    if (typeof part.size_bytes === "number" && Number.isFinite(part.size_bytes)) {
      attachment.sizeBytes = part.size_bytes;
    }
    return attachment;
  }
  function parseContent(content, attachments, seen) {
    const parts = [];
    for (const part of (content == null ? void 0 : content.parts) ?? []) {
      if (typeof part === "string") {
        if (part.trim()) parts.push({ type: "text", text: part });
        continue;
      }
      if ((part == null ? void 0 : part.content_type) === "image_asset_pointer" && part.asset_pointer) {
        const id = part.asset_pointer;
        if (!seen.has(id)) {
          seen.add(id);
          attachments.push(imageAttachment(part));
        }
        parts.push({ type: "image", attachmentId: id });
      }
    }
    return parts;
  }
  function parseCitations$2(refs) {
    const citations = [];
    const seen = /* @__PURE__ */ new Set();
    for (const ref of refs ?? []) {
      if (ref.type !== "grouped_webpages") continue;
      for (const item of ref.items ?? []) {
        const key = item.url ?? item.title ?? "";
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const citation = {};
        if (item.title) citation.title = item.title;
        if (item.url) citation.url = item.url;
        if (item.snippet) citation.snippet = item.snippet;
        citations.push(citation);
      }
    }
    return citations;
  }
  function parseAttachments$3(raw, attachments, seen) {
    const ids = [];
    for (const [index, file] of (raw ?? []).entries()) {
      const id = file.id || file.name || `attachment-${index}`;
      ids.push(id);
      if (seen.has(id)) continue;
      seen.add(id);
      const attachment = { id };
      if (file.name) attachment.name = file.name;
      if (typeof file.size === "number" && Number.isFinite(file.size)) {
        attachment.sizeBytes = file.size;
      }
      if (file.mime_type) attachment.mimeType = file.mime_type;
      attachments.push(attachment);
    }
    return ids;
  }
  // Images ChatGPT keeps only in message metadata (e.g. <AsyncImage> results).
  function parseMetadataImages(metadata) {
    const out = [], urls = new Set(), seen = new Set();
    const isHttp = (v) => typeof v === "string" && /^https?:\/\//i.test(v);
    const walk = (node, depth) => {
      if (!node || typeof node !== "object" || depth > 12 || seen.has(node)) return;
      seen.add(node);
      if (!Array.isArray(node) && (isHttp(node.content_url) || isHttp(node.thumbnail_url))) {
        for (const [variant, url] of [["full", node.content_url], ["thumbnail", node.thumbnail_url]]) {
          if (!isHttp(url) || urls.has(url)) continue;
          urls.add(url);
          out.push({
            url,
            alt: `${node.title || "image"} (${variant})`,
            sourceAttribution: isHttp(node.url) && node.url !== url ? { label: "Source", url: node.url, title: node.title || "", method: "message-metadata", confidence: "high" } : null
          });
        }
      }
      for (const child of Object.values(node)) walk(child, depth + 1);
    };
    walk(metadata, 0);
    return out;
  }
  function parseMessage$2(raw, attachments, seen) {
    var _a2;
    const content = parseContent(raw.content, attachments, seen);
    if (!content.length) return null;
    const message = {
      id: String(raw.id ?? ""),
      role: toRole$3((_a2 = raw.author) == null ? void 0 : _a2.role),
      content
    };
    const timestamp = toIso$1(raw.create_time);
    if (timestamp) message.timestamp = timestamp;
    const metadata = raw.metadata ?? {};
    if (metadata.model_slug && message.role === "assistant") {
      message.model = metadata.model_slug;
    }
    const citations = parseCitations$2(metadata.content_references);
    if (citations.length) message.citations = citations;
    const attachmentIds = parseAttachments$3(metadata.attachments, attachments, seen);
    if (attachmentIds.length) message.attachments = attachmentIds;
    const metadataImages = parseMetadataImages(metadata);
    if (metadataImages.length) message.metadataImages = metadataImages;
    return message;
  }
  function activePath$1(mapping, currentNode) {
    if (currentNode && mapping[currentNode]) {
      const chain = [];
      const guard = /* @__PURE__ */ new Set();
      let cursor = currentNode;
      while (typeof cursor === "string" && mapping[cursor] && !guard.has(cursor)) {
        guard.add(cursor);
        const node = mapping[cursor];
        if (node.message) chain.push(node.message);
        cursor = node.parent ?? null;
      }
      return chain.reverse();
    }
    return Object.values(mapping).map((node) => node.message).filter((message) => Boolean(message)).sort((a, b) => (a.create_time ?? 0) - (b.create_time ?? 0));
  }
  function linkChildren$3(messages) {
    const childrenOf = /* @__PURE__ */ new Map();
    for (const m of messages) {
      if (m.parentId) {
        const list = childrenOf.get(m.parentId) ?? [];
        list.push(m.id);
        childrenOf.set(m.parentId, list);
      }
    }
    for (const m of messages) {
      const children = childrenOf.get(m.id);
      if (children == null ? void 0 : children.length) m.childrenIds = children;
    }
  }
  function parseConversationList$3(page) {
    const metas = [];
    for (const item of page.items ?? []) {
      if (!item.id) continue;
      const meta = {
        id: item.id,
        platform: PLATFORM$4,
        title: item.title ?? ""
      };
      const createdAt = toIso$1(item.create_time);
      const updatedAt = toIso$1(item.update_time);
      if (createdAt) meta.createdAt = createdAt;
      if (updatedAt) meta.updatedAt = updatedAt;
      metas.push(meta);
    }
    return metas;
  }
  function nextOffset(page) {
    const items = page.items ?? [];
    if (!items.length) return void 0;
    const next = (page.offset ?? 0) + items.length;
    const total = page.total ?? 0;
    if (total && next >= total) return void 0;
    return next;
  }
  function toConversation$4(conversationId, detail, meta) {
    var _a2;
    const mapping = detail.mapping ?? {};
    const ordered = activePath$1(mapping, detail.current_node);
    const messages = [];
    const attachments = [];
    const seenAttachment = /* @__PURE__ */ new Set();
    for (const raw of ordered) {
      if (!isVisible(raw)) continue;
      const message = parseMessage$2(raw, attachments, seenAttachment);
      if (message) messages.push(message);
    }
    messages.forEach((message, index) => {
      message.parentId = index === 0 ? null : messages[index - 1].id;
    });
    linkChildren$3(messages);
    const firstUserPart = (_a2 = messages.find((m) => m.role === "user")) == null ? void 0 : _a2.content.find((c) => c.type === "text");
    const fallbackTitle = (firstUserPart == null ? void 0 : firstUserPart.type) === "text" ? firstUserPart.text : "";
    const conversation = {
      schemaVersion: "1",
      id: conversationId,
      platform: PLATFORM$4,
      title: detail.title || (meta == null ? void 0 : meta.title) || fallbackTitle,
      messages
    };
    if (detail.default_model_slug) conversation.model = detail.default_model_slug;
    const createdAt = (meta == null ? void 0 : meta.createdAt) ?? toIso$1(detail.create_time);
    const updatedAt = (meta == null ? void 0 : meta.updatedAt) ?? toIso$1(detail.update_time);
    if (createdAt) conversation.createdAt = createdAt;
    if (updatedAt) conversation.updatedAt = updatedAt;
    if (attachments.length) conversation.attachments = attachments;
    conversation.sourceUrl = `https://chatgpt.com/c/${conversationId}`;
    return conversation;
  }
  const MAX_PAGES$4 = 1e3;
  class ChatGPTAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM$4);
      __publicField(this, "client");
      __publicField(this, "metaCache", /* @__PURE__ */ new Map());
      this.client = new ChatGPTClient(options);
    }
    detect() {
      if (typeof location === "undefined") return false;
      return /(^|\.)chatgpt\.com$/.test(location.hostname);
    }
    async *listConversations() {
      let offset = 0;
      for (let page = 0; page < MAX_PAGES$4; page++) {
        const data = await this.client.listPage(offset);
        const metas = parseConversationList$3(data);
        for (const meta of metas) {
          this.metaCache.set(meta.id, meta);
          yield meta;
        }
        const next = nextOffset(data);
        if (next === void 0) break;
        offset = next;
      }
    }
    async fetchConversation(id) {
      const data = await this.client.conversationDetail(id);
      const meta = this.metaCache.get(id);
      const conversation = toConversation$4(id, data, {
        title: meta == null ? void 0 : meta.title,
        createdAt: meta == null ? void 0 : meta.createdAt,
        updatedAt: meta == null ? void 0 : meta.updatedAt
      });
      return debugConversation(this, id, conversation, data.mapping ?? {}, data);
    }
    /**
     * Resolves attachment bytes via the files download endpoint — covers user
     * uploads (`file-…`) and generated images (`sediment://file_…` pointers),
     * neither of which carries a direct URL in the conversation payload.
     */
    async fetchAttachment(attachment) {
      return this.client.downloadFile(attachment.id);
    }
  }
  const BASE_URL$2 = "https://chat.deepseek.com/api/v0/";
  const DEFAULT_PAGE_SIZE$2 = 100;
  class DeepSeekClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "pageSize");
      __publicField(this, "explicitToken");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE$2;
      this.explicitToken = options.token;
    }
    /** Resolves the Bearer token from the override or localStorage. */
    token() {
      var _a2;
      if (this.explicitToken) return this.explicitToken;
      try {
        const raw = (_a2 = globalThis.localStorage) == null ? void 0 : _a2.getItem("userToken");
        if (!raw) return void 0;
        const parsed = JSON.parse(raw);
        return (parsed == null ? void 0 : parsed.value) || void 0;
      } catch {
        return void 0;
      }
    }
    async get(path) {
      var _a2, _b2, _c;
      const token = this.token();
      const headers = { accept: "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;
      const response = await this.fetchImpl(`${BASE_URL$2}${path}`, {
        method: "GET",
        credentials: "include",
        headers
      });
      if (!response.ok) {
        throw new Error(`DeepSeek GET ${path} failed: ${response.status} ${response.statusText}`);
      }
      const envelope = await response.json();
      if (envelope.code !== 0 || ((_a2 = envelope.data) == null ? void 0 : _a2.biz_code) !== 0) {
        throw new Error(`DeepSeek GET ${path} error: ${envelope.msg || ((_b2 = envelope.data) == null ? void 0 : _b2.biz_msg) || "unknown"}`);
      }
      return ((_c = envelope.data) == null ? void 0 : _c.biz_data) ?? {};
    }
    /** One page of the sidebar history. `beforeSeqId` continues a previous page. */
    fetchPage(beforeSeqId) {
      const params = new URLSearchParams({ count: String(this.pageSize) });
      if (beforeSeqId !== void 0) params.set("before_seq_id", String(beforeSeqId));
      return this.get(`chat_session/fetch_page?${params.toString()}`);
    }
    /** The full message set for a conversation (all branches, one round-trip). */
    historyMessages(chatSessionId) {
      const params = new URLSearchParams({ chat_session_id: chatSessionId });
      return this.get(`chat/history_messages?${params.toString()}`);
    }
  }
  const PLATFORM$3 = "deepseek";
  function toRole$2(role) {
    const r = (role ?? "").toLowerCase();
    if (r === "assistant") return "assistant";
    if (r === "system") return "system";
    return "user";
  }
  function toIso(seconds) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) return void 0;
    return new Date(Math.round(seconds * 1e3)).toISOString();
  }
  function parseCitations$1(results) {
    const citations = [];
    const seen = /* @__PURE__ */ new Set();
    for (const result of results ?? []) {
      const key = result.url ?? result.title ?? "";
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const citation = {};
      if (result.title) citation.title = result.title;
      if (result.url) citation.url = result.url;
      if (result.snippet) citation.snippet = result.snippet;
      citations.push(citation);
    }
    return citations;
  }
  function parseAttachments$2(files) {
    const attachments = [];
    for (const [index, file] of (files ?? []).entries()) {
      const attachment = { id: file.id || file.file_name || `file-${index}` };
      if (file.file_name) attachment.name = file.file_name;
      if (typeof file.file_size === "number" && Number.isFinite(file.file_size)) {
        attachment.sizeBytes = file.file_size;
      }
      attachments.push(attachment);
    }
    return attachments;
  }
  function parseMessage$1(raw) {
    const id = String(raw.message_id ?? "");
    const message = {
      id,
      role: toRole$2(raw.role),
      content: raw.content ? [{ type: "text", text: raw.content }] : []
    };
    const timestamp = toIso(raw.inserted_at);
    if (timestamp) message.timestamp = timestamp;
    if (raw.model && message.role === "assistant") message.model = raw.model;
    if (raw.thinking_content) {
      const reasoning = { content: raw.thinking_content };
      if (typeof raw.thinking_elapsed_secs === "number" && raw.thinking_elapsed_secs > 0) {
        reasoning.summary = `Thought for ${Math.round(raw.thinking_elapsed_secs)}s`;
      }
      message.reasoning = reasoning;
    }
    const citations = parseCitations$1(raw.search_results);
    if (citations.length) message.citations = citations;
    const attachments = parseAttachments$2(raw.files);
    if (attachments.length) message.attachments = attachments.map((a) => a.id);
    if (raw.parent_id !== void 0) {
      message.parentId = raw.parent_id === null ? null : String(raw.parent_id);
    }
    return { message, attachments };
  }
  function activePath(messages, currentId) {
    const byId = /* @__PURE__ */ new Map();
    for (const m of messages) {
      if (typeof m.message_id === "number") byId.set(m.message_id, m);
    }
    if (currentId !== void 0 && byId.has(currentId)) {
      const chain = [];
      const guard = /* @__PURE__ */ new Set();
      let cursor = currentId;
      while (typeof cursor === "number" && byId.has(cursor) && !guard.has(cursor)) {
        guard.add(cursor);
        const node = byId.get(cursor);
        chain.push(node);
        cursor = node.parent_id ?? null;
      }
      return chain.reverse();
    }
    return [...messages].sort((a, b) => (a.message_id ?? 0) - (b.message_id ?? 0));
  }
  function linkChildren$2(messages) {
    const childrenOf = /* @__PURE__ */ new Map();
    for (const m of messages) {
      if (m.parentId) {
        const list = childrenOf.get(m.parentId) ?? [];
        list.push(m.id);
        childrenOf.set(m.parentId, list);
      }
    }
    for (const m of messages) {
      const children = childrenOf.get(m.id);
      if (children == null ? void 0 : children.length) m.childrenIds = children;
    }
  }
  function parseConversationList$2(data) {
    const metas = [];
    for (const session of data.chat_sessions ?? []) {
      if (!session.id) continue;
      const meta = {
        id: session.id,
        platform: PLATFORM$3,
        title: session.title ?? ""
      };
      const createdAt = toIso(session.inserted_at);
      const updatedAt = toIso(session.updated_at);
      if (createdAt) meta.createdAt = createdAt;
      if (updatedAt) meta.updatedAt = updatedAt;
      metas.push(meta);
    }
    return metas;
  }
  function hasMore(data) {
    return Boolean(data.has_more);
  }
  function lastSeqId(data) {
    var _a2;
    const sessions = data.chat_sessions;
    if (!(sessions == null ? void 0 : sessions.length)) return void 0;
    return (_a2 = sessions[sessions.length - 1]) == null ? void 0 : _a2.seq_id;
  }
  function toConversation$3(conversationId, data, meta) {
    var _a2;
    const session = data.chat_session ?? {};
    const ordered = activePath(data.chat_messages ?? [], session.current_message_id);
    const messages = [];
    const attachments = [];
    const seenAttachment = /* @__PURE__ */ new Set();
    for (const raw of ordered) {
      const parsed = parseMessage$1(raw);
      messages.push(parsed.message);
      for (const att of parsed.attachments) {
        if (seenAttachment.has(att.id)) continue;
        seenAttachment.add(att.id);
        attachments.push(att);
      }
    }
    linkChildren$2(messages);
    const firstUserPart = (_a2 = messages.find((m) => m.role === "user")) == null ? void 0 : _a2.content.find((c) => c.type === "text");
    const fallbackTitle = (firstUserPart == null ? void 0 : firstUserPart.type) === "text" ? firstUserPart.text : "";
    const conversation = {
      schemaVersion: "1",
      id: conversationId,
      platform: PLATFORM$3,
      title: session.title || (meta == null ? void 0 : meta.title) || fallbackTitle,
      messages
    };
    const createdAt = (meta == null ? void 0 : meta.createdAt) ?? toIso(session.inserted_at);
    const updatedAt = (meta == null ? void 0 : meta.updatedAt) ?? toIso(session.updated_at);
    if (createdAt) conversation.createdAt = createdAt;
    if (updatedAt) conversation.updatedAt = updatedAt;
    if (attachments.length) conversation.attachments = attachments;
    conversation.sourceUrl = `https://chat.deepseek.com/a/chat/s/${conversationId}`;
    return conversation;
  }
  const MAX_PAGES$3 = 1e3;
  class DeepSeekAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM$3);
      __publicField(this, "client");
      __publicField(this, "metaCache", /* @__PURE__ */ new Map());
      this.client = new DeepSeekClient(options);
    }
    detect() {
      if (typeof location === "undefined") return false;
      return /(^|\.)chat\.deepseek\.com$/.test(location.hostname);
    }
    async *listConversations() {
      let beforeSeqId;
      for (let page = 0; page < MAX_PAGES$3; page++) {
        const data = await this.client.fetchPage(beforeSeqId);
        const metas = parseConversationList$2(data);
        for (const meta of metas) {
          this.metaCache.set(meta.id, meta);
          yield meta;
        }
        if (!hasMore(data) || metas.length === 0) break;
        const next = lastSeqId(data);
        if (next === void 0) break;
        beforeSeqId = next;
      }
    }
    async fetchConversation(id) {
      const data = await this.client.historyMessages(id);
      const meta = this.metaCache.get(id);
      const conversation = toConversation$3(id, data, {
        title: meta == null ? void 0 : meta.title,
        createdAt: meta == null ? void 0 : meta.createdAt,
        updatedAt: meta == null ? void 0 : meta.updatedAt
      });
      return debugConversation(this, id, conversation, data.chat_messages ?? [], data);
    }
  }
  const PLATFORM$2 = "gemini";
  const asArray = (v) => Array.isArray(v) ? v : [];
  const asString = (v) => typeof v === "string" && v.length > 0 ? v : void 0;
  const at = (v, i) => Array.isArray(v) ? v[i] : void 0;
  function isoFromTuple(tuple) {
    const seconds = at(tuple, 0);
    if (typeof seconds !== "number") return void 0;
    return new Date(seconds * 1e3).toISOString();
  }
  function bareId(id) {
    return id.startsWith("c_") ? id.slice(2) : id;
  }
  function findModel(candidatesBlock) {
    const arr = asArray(candidatesBlock);
    for (let i = arr.length - 1; i >= 0; i--) {
      const s = asString(arr[i]);
      if (s && !/^(rc_|r_|c_|m_)/.test(s)) return s;
    }
    return void 0;
  }
  function extractRpcPayload(rawBody, rpcid) {
    const body = rawBody.replace(/^\)\]\}'\s*/, "");
    for (const line of body.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("[")) continue;
      let chunk;
      try {
        chunk = JSON.parse(trimmed);
      } catch {
        continue;
      }
      for (const entry of asArray(chunk)) {
        if (Array.isArray(entry) && entry[0] === "wrb.fr" && entry[1] === rpcid && typeof entry[2] === "string") {
          return JSON.parse(entry[2]);
        }
      }
    }
    throw new Error(`Gemini batchexecute response had no "${rpcid}" payload.`);
  }
  function parseConversationList$1(payload) {
    const items = asArray(at(payload, 2));
    const metas = [];
    for (const item of items) {
      const id = asString(at(item, 0));
      if (!id) continue;
      const meta = {
        id,
        platform: PLATFORM$2,
        title: asString(at(item, 1)) ?? ""
      };
      const createdAt = isoFromTuple(at(item, 5));
      if (createdAt) meta.createdAt = createdAt;
      metas.push(meta);
    }
    return metas;
  }
  function nextPageToken$1(payload) {
    return asString(at(payload, 1));
  }
  function detailTurns(payload) {
    return asArray(at(payload, 0));
  }
  function detailNextPageToken(payload) {
    return asString(at(payload, 1));
  }
  function turnResponseId(turn) {
    return asString(at(at(turn, 0), 1));
  }
  function turnTime(turn) {
    const seconds = at(at(turn, 4), 0);
    if (typeof seconds !== "number") return void 0;
    const nanos = at(at(turn, 4), 1);
    return seconds + (typeof nanos === "number" ? nanos / 1e9 : 0);
  }
  function selectedMarkdown(candidatesBlock) {
    const candidates = asArray(at(candidatesBlock, 0));
    const selectedId = asString(at(candidatesBlock, 3));
    const chosen = candidates.find((c) => asString(at(c, 0)) === selectedId) ?? candidates[0];
    return asString(at(at(chosen, 1), 0)) ?? "";
  }
  function parseTurn(turn) {
    const messages = [];
    const userText = asString(at(at(at(turn, 2), 0), 0));
    const userId = asString(at(at(turn, 2), 4));
    if (userText) {
      const content = [{ type: "text", text: userText }];
      messages.push({ id: userId ?? `${asString(at(at(turn, 0), 1)) ?? "turn"}-user`, role: "user", content });
    }
    const candidatesBlock = at(turn, 3);
    const markdown = selectedMarkdown(candidatesBlock);
    const assistantId = asString(at(candidatesBlock, 3));
    if (markdown || assistantId) {
      const content = markdown ? [{ type: "text", text: markdown }] : [];
      const message = {
        id: assistantId ?? `${asString(at(at(turn, 0), 1)) ?? "turn"}-assistant`,
        role: "assistant",
        content
      };
      const timestamp = isoFromTuple(at(turn, 4));
      if (timestamp) message.timestamp = timestamp;
      const model = findModel(candidatesBlock);
      if (model) message.model = model;
      messages.push(message);
    }
    return messages;
  }
  function toConversation$2(conversationId, payload, title) {
    var _a2, _b2, _c;
    const turns = [...detailTurns(payload)].sort((a, b) => {
      const ta = turnTime(a);
      const tb = turnTime(b);
      return ta !== void 0 && tb !== void 0 ? ta - tb : 0;
    });
    const messages = turns.flatMap(parseTurn);
    const firstUserText = (_b2 = (_a2 = messages.find((m) => m.role === "user")) == null ? void 0 : _a2.content.find(
      (part) => part.type === "text"
    )) == null ? void 0 : _b2.text;
    const derivedTitle = firstUserText ? firstUserText.slice(0, 40) + (firstUserText.length > 40 ? "…" : "") : "Gemini conversation";
    const conversation = {
      schemaVersion: "1",
      id: conversationId,
      platform: PLATFORM$2,
      title: title ?? derivedTitle,
      messages
    };
    const model = (_c = messages.find((m) => m.model)) == null ? void 0 : _c.model;
    if (model) conversation.model = model;
    const timestamps = messages.map((m) => m.timestamp).filter((t) => Boolean(t));
    if (timestamps.length) {
      conversation.createdAt = timestamps[0];
      conversation.updatedAt = timestamps[timestamps.length - 1];
    }
    conversation.sourceUrl = `https://gemini.google.com/app/${bareId(conversationId)}`;
    return conversation;
  }
  const RPC_LIST = "MaZiqc";
  const RPC_DETAIL = "hNvQHb";
  const BATCHEXECUTE_URL = "https://gemini.google.com/_/BardChatUi/data/batchexecute";
  const LIST_PAGE_SIZE = 20;
  const DETAIL_PAGE_SIZE = 100;
  class GeminiClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "language");
      __publicField(this, "explicitAt");
      __publicField(this, "explicitBl");
      __publicField(this, "explicitSid");
      __publicField(this, "reqId");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.language = options.language ?? "en";
      this.explicitAt = options.atToken;
      this.explicitBl = options.blVersion;
      this.explicitSid = options.fSid;
      this.reqId = Math.floor(Math.random() * 9e4) + 1e4;
    }
    get wiz() {
      return PAGE.WIZ_global_data ?? {};
    }
    resolveAt() {
      const at2 = this.explicitAt ?? this.wiz.SNlM0e;
      if (!at2) {
        throw new Error(
          "Gemini `at` token not found. Provide `atToken` or run where window.WIZ_global_data is set."
        );
      }
      return at2;
    }
    async call(rpcid, innerPayload) {
      const url = new URL(BATCHEXECUTE_URL);
      url.searchParams.set("rpcids", rpcid);
      url.searchParams.set("source-path", "/app");
      const bl = this.explicitBl ?? this.wiz.cfb2h;
      const sid = this.explicitSid ?? this.wiz.FdrFJe;
      if (bl) url.searchParams.set("bl", bl);
      if (sid) url.searchParams.set("f.sid", sid);
      url.searchParams.set("hl", this.language);
      url.searchParams.set("_reqid", String(this.reqId += 1e5));
      url.searchParams.set("rt", "c");
      const envelope = [[[rpcid, JSON.stringify(innerPayload), null, "generic"]]];
      const body = `f.req=${encodeURIComponent(JSON.stringify(envelope))}&at=${encodeURIComponent(this.resolveAt())}&`;
      const response = await this.fetchImpl(url.toString(), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body
      });
      if (!response.ok) {
        throw new Error(`Gemini ${rpcid} failed: ${response.status} ${response.statusText}`);
      }
      return extractRpcPayload(await response.text(), rpcid);
    }
    /** One page of the sidebar history. `pageToken` continues a previous page. */
    listConversations(pageToken) {
      return this.call(RPC_LIST, [LIST_PAGE_SIZE, pageToken ?? null, [0, null, 1]]);
    }
    /**
     * One page of a conversation's turns, newest-first. Accepts ids with or
     * without `c_`. `pageToken` continues into older turns (same continuation
     * mechanism as the list RPC; token surfaces at payload[1]).
     */
    getConversation(conversationId, pageToken) {
      const cid = conversationId.startsWith("c_") ? conversationId : `c_${conversationId}`;
      return this.call(RPC_DETAIL, [cid, DETAIL_PAGE_SIZE, pageToken ?? null, 1, [0], [4], null, 1]);
    }
  }
  const MAX_PAGES$2 = 1e3;
  class GeminiAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM$2);
      __publicField(this, "client");
      __publicField(this, "titles", /* @__PURE__ */ new Map());
      this.client = new GeminiClient(options);
    }
    detect() {
      if (typeof location === "undefined") return false;
      return /(^|\.)gemini\.google\.com$/.test(location.hostname);
    }
    async *listConversations() {
      let pageToken;
      for (let page = 0; page < MAX_PAGES$2; page++) {
        const payload = await this.client.listConversations(pageToken);
        const metas = parseConversationList$1(payload);
        for (const meta of metas) {
          this.titles.set(meta.id, meta.title);
          yield meta;
        }
        pageToken = nextPageToken$1(payload);
        if (!pageToken || metas.length === 0) break;
      }
    }
    async fetchConversation(id) {
      const allTurns = [];
      const rawPages = [];
      const seen = /* @__PURE__ */ new Set();
      let pageToken;
      for (let page = 0; page < MAX_PAGES$2; page++) {
        const payload = await this.client.getConversation(id, pageToken);
        rawPages.push(payload);
        const turns = detailTurns(payload);
        for (const turn of turns) {
          const key = turnResponseId(turn);
          if (key && seen.has(key)) continue;
          if (key) seen.add(key);
          allTurns.push(turn);
        }
        pageToken = detailNextPageToken(payload);
        if (!pageToken || turns.length === 0) break;
      }
      const combined = [allTurns, null, null, []];
      const conversation = toConversation$2(id, combined, this.titles.get(id));
      return debugConversation(this, id, conversation, allTurns, rawPages);
    }
  }
  const BASE_URL$1 = "https://grok.com/rest/";
  const DEFAULT_PAGE_SIZE$1 = 30;
  class GrokClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "pageSize");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE$1;
    }
    async get(path) {
      const response = await this.fetchImpl(`${BASE_URL$1}${path}`, {
        method: "GET",
        credentials: "include",
        headers: { accept: "application/json" }
      });
      if (!response.ok) {
        throw new Error(`Grok GET ${path} failed: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    }
    async post(path, body) {
      const response = await this.fetchImpl(`${BASE_URL$1}${path}`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body ?? {})
      });
      if (!response.ok) {
        throw new Error(`Grok POST ${path} failed: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    }
    /** One page of the sidebar history. `pageToken` continues a previous page. */
    listConversations(pageToken) {
      const params = new URLSearchParams({ pageSize: String(this.pageSize) });
      if (pageToken) params.set("pageToken", pageToken);
      return this.get(`app-chat/conversations?${params.toString()}`);
    }
    /** The ordered message-tree skeleton (ids + sender + parent, no content). */
    responseNodes(conversationId) {
      return this.get(
        `app-chat/conversations/${conversationId}/response-node`
      );
    }
    /** The full content for the given response ids (order is NOT preserved). */
    loadResponses(conversationId, responseIds) {
      return this.post(
        `app-chat/conversations/${conversationId}/load-responses`,
        { responseIds }
      );
    }
  }
  const PLATFORM$1 = "grok";
  function toRole$1(sender) {
    return (sender ?? "").toLowerCase() === "assistant" ? "assistant" : "user";
  }
  function parseCitations(results) {
    const citations = [];
    const seen = /* @__PURE__ */ new Set();
    for (const result of results ?? []) {
      const key = result.url ?? result.title ?? "";
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const citation = {};
      if (result.title) citation.title = result.title;
      if (result.url) citation.url = result.url;
      if (result.preview) citation.snippet = result.preview;
      citations.push(citation);
    }
    return citations;
  }
  function parseAttachments$1(assets) {
    const attachments = [];
    for (const [index, asset] of (assets ?? []).entries()) {
      const size = typeof asset.sizeBytes === "string" ? Number(asset.sizeBytes) : asset.sizeBytes;
      const attachment = { id: asset.assetId || asset.name || `file-${index}` };
      if (asset.name) attachment.name = asset.name;
      if (asset.mimeType) attachment.mimeType = asset.mimeType;
      if (typeof size === "number" && Number.isFinite(size)) attachment.sizeBytes = size;
      attachments.push(attachment);
    }
    return attachments;
  }
  function parseResponse(raw) {
    var _a2;
    const id = raw.responseId ?? "";
    const message = {
      id,
      role: toRole$1(raw.sender),
      content: raw.message ? [{ type: "text", text: raw.message }] : []
    };
    if (raw.createTime) message.timestamp = raw.createTime;
    if (raw.model && message.role === "assistant") message.model = raw.model;
    const citations = parseCitations(((_a2 = raw.citedWebSearchResults) == null ? void 0 : _a2.length) ? raw.citedWebSearchResults : raw.webSearchResults);
    if (citations.length) message.citations = citations;
    const attachments = parseAttachments$1(raw.fileAttachmentAssetMetadata);
    if (attachments.length) message.attachments = attachments.map((a) => a.id);
    if (raw.parentResponseId !== void 0) message.parentId = raw.parentResponseId || null;
    return { message, attachments };
  }
  function sortChronologically$1(messages) {
    const originalIndex = /* @__PURE__ */ new Map();
    messages.forEach((m, i) => originalIndex.set(m, i));
    messages.sort((a, b) => {
      const ta = a.timestamp ?? "";
      const tb = b.timestamp ?? "";
      if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
      return (originalIndex.get(a) ?? 0) - (originalIndex.get(b) ?? 0);
    });
  }
  function linkChildren$1(messages) {
    const childrenOf = /* @__PURE__ */ new Map();
    for (const m of messages) {
      if (m.parentId) {
        const list = childrenOf.get(m.parentId) ?? [];
        list.push(m.id);
        childrenOf.set(m.parentId, list);
      }
    }
    for (const m of messages) {
      const children = childrenOf.get(m.id);
      if (children == null ? void 0 : children.length) m.childrenIds = children;
    }
  }
  function parseConversationList(response) {
    const metas = [];
    for (const conv of response.conversations ?? []) {
      if (!conv.conversationId) continue;
      const meta = {
        id: conv.conversationId,
        platform: PLATFORM$1,
        title: conv.title ?? ""
      };
      if (conv.createTime) meta.createdAt = conv.createTime;
      if (conv.modifyTime) meta.updatedAt = conv.modifyTime;
      metas.push(meta);
    }
    return metas;
  }
  function nextPageToken(response) {
    return response.nextPageToken || void 0;
  }
  function toConversation$1(conversationId, nodes, loaded, meta) {
    var _a2, _b2;
    const byId = /* @__PURE__ */ new Map();
    for (const r of loaded.responses ?? []) {
      if (r.responseId) byId.set(r.responseId, r);
    }
    const ordered = [];
    const seen = /* @__PURE__ */ new Set();
    for (const node of nodes.responseNodes ?? []) {
      const id = node.responseId;
      if (!id || seen.has(id)) continue;
      const raw = byId.get(id) ?? { responseId: id, sender: node.sender, parentResponseId: node.parentResponseId };
      seen.add(id);
      ordered.push(raw);
    }
    for (const r of loaded.responses ?? []) {
      if (r.responseId && !seen.has(r.responseId)) {
        seen.add(r.responseId);
        ordered.push(r);
      }
    }
    const messages = [];
    const attachments = [];
    const seenAttachment = /* @__PURE__ */ new Set();
    for (const raw of ordered) {
      const parsed = parseResponse(raw);
      messages.push(parsed.message);
      for (const att of parsed.attachments) {
        if (seenAttachment.has(att.id)) continue;
        seenAttachment.add(att.id);
        attachments.push(att);
      }
    }
    sortChronologically$1(messages);
    linkChildren$1(messages);
    const model = (_a2 = [...messages].reverse().find((m) => m.model)) == null ? void 0 : _a2.model;
    const firstUserPart = (_b2 = messages.find((m) => m.role === "user")) == null ? void 0 : _b2.content.find((c) => c.type === "text");
    const fallbackTitle = (firstUserPart == null ? void 0 : firstUserPart.type) === "text" ? firstUserPart.text : "";
    const conversation = {
      schemaVersion: "1",
      id: conversationId,
      platform: PLATFORM$1,
      title: (meta == null ? void 0 : meta.title) || fallbackTitle,
      messages
    };
    if (meta == null ? void 0 : meta.createdAt) conversation.createdAt = meta.createdAt;
    if (meta == null ? void 0 : meta.updatedAt) conversation.updatedAt = meta.updatedAt;
    if (model) conversation.model = model;
    if (attachments.length) conversation.attachments = attachments;
    conversation.sourceUrl = `https://grok.com/c/${conversationId}`;
    return conversation;
  }
  const MAX_PAGES$1 = 1e3;
  class GrokAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM$1);
      __publicField(this, "client");
      __publicField(this, "metaCache", /* @__PURE__ */ new Map());
      this.client = new GrokClient(options);
    }
    detect() {
      if (typeof location === "undefined") return false;
      return /(^|\.)grok\.com$/.test(location.hostname);
    }
    async *listConversations() {
      let pageToken;
      for (let page = 0; page < MAX_PAGES$1; page++) {
        const response = await this.client.listConversations(pageToken);
        const metas = parseConversationList(response);
        for (const meta of metas) {
          this.metaCache.set(meta.id, meta);
          yield meta;
        }
        pageToken = nextPageToken(response);
        if (!pageToken || metas.length === 0) break;
      }
    }
    async fetchConversation(id) {
      const nodes = await this.client.responseNodes(id);
      const responseIds = (nodes.responseNodes ?? []).map((n) => n.responseId).filter((rid) => Boolean(rid));
      const loaded = responseIds.length ? await this.client.loadResponses(id, responseIds) : { responses: [] };
      const meta = this.metaCache.get(id);
      const conversation = toConversation$1(id, nodes, loaded, {
        title: meta == null ? void 0 : meta.title,
        createdAt: meta == null ? void 0 : meta.createdAt,
        updatedAt: meta == null ? void 0 : meta.updatedAt
      });
      return debugConversation(this, id, conversation, loaded.responses ?? [], {
        responseNodes: nodes,
        loadResponses: loaded
      });
    }
  }
  // Experimental: on kimi.ai use that site's own origin (token + cookies are per-origin).
  const KIMI_ON_AI = typeof location !== "undefined" && /(^|\.)kimi\.ai$/.test(location.hostname);
  const KIMI_ORIGIN = KIMI_ON_AI ? location.origin : "https://www.kimi.com";
  const BASE_URL = `${KIMI_ORIGIN}/apiv2/`;
  const FEED_SERVICE = "kimi.gateway.feed.v1.FeedService";
  const CHAT_SERVICE = "kimi.gateway.chat.v1.ChatService";
  class KimiClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "language");
      __publicField(this, "explicitToken");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.language = options.language ?? "zh-CN";
      this.explicitToken = options.token;
    }
    resolveToken() {
      var _a2;
      const token = this.explicitToken ?? ((_a2 = globalThis.localStorage) == null ? void 0 : _a2.getItem("access_token")) ?? void 0;
      if (!token) {
        throw new Error(
          "Kimi access token not found. Provide `token` or run where localStorage.access_token is set."
        );
      }
      return token;
    }
    async call(service, method, body) {
      const response = await this.fetchImpl(`${BASE_URL}${service}/${method}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.resolveToken()}`,
          "x-msh-platform": "web",
          "x-language": this.language
        },
        body: JSON.stringify(body ?? {})
      });
      if (!response.ok) {
        throw new Error(`Kimi ${service}/${method} failed: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    }
    listFeeds(request) {
      return this.call(FEED_SERVICE, "ListFeeds", request);
    }
    getChat(chatId) {
      return this.call(CHAT_SERVICE, "GetChat", { chat_id: chatId });
    }
    listMessages(chatId) {
      return this.call(CHAT_SERVICE, "ListMessages", { chat_id: chatId });
    }
  }
  const PLATFORM = "kimi";
  function toRole(raw) {
    const v = (raw ?? "").toLowerCase();
    if (v.includes("assistant")) return "assistant";
    if (v.includes("system")) return "system";
    return "user";
  }
  function parseBlocks(blocks) {
    var _a2;
    const content = [];
    const thoughts = [];
    const summaries = [];
    for (const block of blocks ?? []) {
      if ((_a2 = block.text) == null ? void 0 : _a2.content) {
        content.push({ type: "text", text: block.text.content });
      } else if (block.think) {
        if (block.think.content) thoughts.push(block.think.content);
        if (block.think.summary) summaries.push(block.think.summary);
      }
    }
    const reasoning = thoughts.length ? {
      content: thoughts.join("\n\n"),
      ...summaries.length ? { summary: summaries.join("\n\n") } : {}
    } : void 0;
    return { content, reasoning };
  }
  function parseReferences(references) {
    var _a2;
    const citations = [];
    const seen = /* @__PURE__ */ new Set();
    for (const ref of references ?? []) {
      for (const item of ref.items ?? []) {
        const base = (_a2 = item.search) == null ? void 0 : _a2.base;
        if (!base) continue;
        const key = base.url ?? base.title ?? "";
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const citation = {};
        if (base.title) citation.title = base.title;
        if (base.url) citation.url = base.url;
        if (base.snippet) citation.snippet = base.snippet;
        citations.push(citation);
      }
    }
    return citations;
  }
  function parseMessage(raw) {
    const { content, reasoning } = parseBlocks(raw.blocks);
    const citations = parseReferences(raw.references);
    const message = {
      id: raw.id ?? "",
      role: toRole(raw.role),
      content
    };
    if (raw.createTime) message.timestamp = raw.createTime;
    if (reasoning) message.reasoning = reasoning;
    if (citations.length) message.citations = citations;
    if (raw.parentId !== void 0) message.parentId = raw.parentId || null;
    return message;
  }
  function sortChronologically(messages) {
    const originalIndex = /* @__PURE__ */ new Map();
    messages.forEach((m, i) => originalIndex.set(m, i));
    messages.sort((a, b) => {
      const ta = a.timestamp ?? "";
      const tb = b.timestamp ?? "";
      if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
      return (originalIndex.get(a) ?? 0) - (originalIndex.get(b) ?? 0);
    });
  }
  function linkChildren(messages) {
    const childrenOf = /* @__PURE__ */ new Map();
    for (const m of messages) {
      if (m.parentId) {
        const list = childrenOf.get(m.parentId) ?? [];
        list.push(m.id);
        childrenOf.set(m.parentId, list);
      }
    }
    for (const m of messages) {
      const children = childrenOf.get(m.id);
      if (children == null ? void 0 : children.length) m.childrenIds = children;
    }
  }
  function parseAttachments(chat) {
    return (chat.files ?? []).map((file, index) => {
      var _a2;
      const meta = file.meta ?? {};
      const size = typeof meta.sizeBytes === "string" ? Number(meta.sizeBytes) : meta.sizeBytes;
      const attachment = { id: meta.checksum || meta.name || `file-${index}` };
      if (meta.name) attachment.name = meta.name;
      if (meta.contentType) attachment.mimeType = meta.contentType;
      if (typeof size === "number" && Number.isFinite(size)) attachment.sizeBytes = size;
      if ((_a2 = file.blob) == null ? void 0 : _a2.signUrl) attachment.url = file.blob.signUrl;
      if (meta.checksum) attachment.checksum = meta.checksum;
      return attachment;
    });
  }
  function parseFeeds(response) {
    const metas = [];
    for (const item of response.items ?? []) {
      const chat = item.chat;
      if (!(chat == null ? void 0 : chat.id)) continue;
      const meta = { id: chat.id, platform: PLATFORM, title: chat.name ?? "" };
      if (chat.createTime) meta.createdAt = chat.createTime;
      if (chat.updateTime) meta.updatedAt = chat.updateTime;
      metas.push(meta);
    }
    return metas;
  }
  function toConversation(chatId, chat, messages) {
    const summary = chat.chat ?? {};
    const attachments = parseAttachments(chat);
    const parsedMessages = (messages.messages ?? []).map(parseMessage);
    sortChronologically(parsedMessages);
    linkChildren(parsedMessages);
    const conversation = {
      schemaVersion: "1",
      id: summary.id ?? chatId,
      platform: PLATFORM,
      title: summary.name ?? "",
      messages: parsedMessages
    };
    if (summary.createTime) conversation.createdAt = summary.createTime;
    if (summary.updateTime) conversation.updatedAt = summary.updateTime;
    if (attachments.length) conversation.attachments = attachments;
    conversation.sourceUrl = `${KIMI_ORIGIN}/chat/${conversation.id}`;
    return conversation;
  }
  const DEFAULT_PAGE_SIZE = 30;
  const MAX_PAGES = 1e3;
  class KimiAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM);
      __publicField(this, "client");
      this.client = new KimiClient(options);
    }
    detect() {
      if (typeof location === "undefined") return false;
      return /(^|\.)kimi\.(?:com|ai)$/.test(location.hostname);
    }
    async *listConversations() {
      let pageToken;
      for (let page = 0; page < MAX_PAGES; page++) {
        const response = await this.client.listFeeds({
          page_size: DEFAULT_PAGE_SIZE,
          filter_types: ["FEED_TYPE_CHAT", "FEED_TYPE_TASK"],
          include_pinned: true,
          ...pageToken ? { page_token: pageToken } : {}
        });
        const metas = parseFeeds(response);
        for (const meta of metas) yield meta;
        pageToken = response.nextPageToken;
        if (!pageToken || metas.length === 0) break;
      }
    }
    async fetchConversation(id) {
      const [chat, messages] = await Promise.all([
        this.client.getChat(id),
        this.client.listMessages(id)
      ]);
      const conversation = toConversation(id, chat, messages);
      return debugConversation(this, id, conversation, messages.messages ?? [], {
        getChat: chat,
        listMessages: messages
      });
    }
  }
  function slugify(input, fallback = "untitled") {
    const slug = input.normalize("NFKC").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
    return slug || fallback;
  }
  let filenameAccountPrefix = "";
  function slugifyAccount(raw) {
    const slug = String(raw || "").trim().toLowerCase().replace(/@/g, "-at-").replace(/[\\/:*?"<>|]+/g, " ").replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return slug;
  }
  function conversationBaseName(conversation) {
    const date = (conversation.createdAt ?? conversation.updatedAt ?? "").slice(0, 10);
    const title = slugify(conversation.title, conversation.id);
    const prefix = filenameAccountPrefix ? `${filenameAccountPrefix}-` : "";
    const platform = conversation.platform ? `${conversation.platform}-` : "";
    return date ? `${prefix}${platform}${date}-${title}` : `${prefix}${platform}${title}`;
  }
  function proposedFileName(meta) {
    return `${conversationBaseName({
      id: meta.id,
      platform: meta.platform,
      title: meta.title || "",
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt
    })}.md`;
  }
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  function findEmail(value, depth = 0) {
    if (depth > 5 || value == null) return "";
    if (typeof value === "string") {
      const match = value.match(EMAIL_RE);
      return match ? match[0] : "";
    }
    if (typeof value !== "object") return "";
    const keys = Object.keys(value);
    const preferred = keys.filter((key) => /email|mail/i.test(key) && !/token|secret|password/i.test(key));
    for (const key of preferred) {
      const hit = findEmail(value[key], depth + 1);
      if (hit) return hit;
    }
    for (const key of keys) {
      if (preferred.includes(key) || /token|secret|password|authorization/i.test(key)) continue;
      const hit = findEmail(value[key], depth + 1);
      if (hit) return hit;
    }
    return "";
  }
  function findDisplayName(value, depth = 0) {
    if (depth > 4 || value == null || typeof value !== "object") return "";
    for (const key of ["name", "displayName", "username", "userName", "handle", "screenName"]) {
      const v = value[key];
      if (typeof v === "string" && v.trim() && !EMAIL_RE.test(v) && v.length < 80) return v.trim();
    }
    for (const key of Object.keys(value)) {
      if (/token|secret|password/i.test(key)) continue;
      const hit = findDisplayName(value[key], depth + 1);
      if (hit) return hit;
    }
    return "";
  }
  async function probeChatGPTSession() {
    const response = await fetch("https://chatgpt.com/api/auth/session", {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json" }
    });
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status}` };
    const session = await response.json();
    const user = session && session.user || {};
    const email = user.email || findEmail(session);
    const name = user.name || user.displayName || findDisplayName(user);
    const keys = session && typeof session === "object" ? Object.keys(session).join(", ") : "";
    const userKeys = user && typeof user === "object" ? Object.keys(user).join(", ") : "";
    return {
      ok: Boolean(email || name),
      label: email || name || "",
      detail: `session keys: ${keys || "(none)"}; user keys: ${userKeys || "(none)"}`
    };
  }
  function visibleCheckbox(checked) {
    const box = document.createElement("input");
    box.type = "checkbox";
    if (checked) box.checked = true;
    const important = {
      appearance: "auto",
      "-webkit-appearance": "auto",
      width: "16px",
      height: "16px",
      margin: "2px 0 0",
      opacity: "1",
      visibility: "visible",
      position: "static",
      "accent-color": "#111",
      flex: "0 0 16px",
      display: "inline-block",
      "pointer-events": "auto"
    };
    for (const [key, value] of Object.entries(important)) box.style.setProperty(key, value, "important");
    return box;
  }
  function textOf(node) {
    if (!node) return "";
    return (
      node.getAttribute?.("aria-label") ||
      node.getAttribute?.("title") ||
      node.getAttribute?.("alt") ||
      node.getAttribute?.("data-email") ||
      node.innerText ||
      ""
    ).trim().replace(/\s+/g, " ").slice(0, 140);
  }
  function nearbyNames(node) {
    const found = [];
    const push = (raw, where) => {
      const text = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 140);
      if (text.length < 2 || found.some((item) => item.text === text)) return;
      found.push({ text, where });
    };
    push(textOf(node), "on control");
    const parent = node.parentElement;
    if (parent) {
      push(textOf(parent), "parent");
      for (const sib of parent.children) {
        if (sib === node) continue;
        push(textOf(sib), "beside button");
      }
    }
    const next = node.nextElementSibling;
    push(textOf(next), "next to button");
    return found;
  }
  function probeCornerAccount() {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const nodes = document.querySelectorAll("button, a, [role='button'], img, [aria-label]");
    const hits = [];
    const seen = new Set();
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12 || rect.width > 360 || rect.height > 160) continue;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (cx > vw * 0.42) continue;
      const bottomLeft = cy > vh * 0.5;
      const topLeft = cy < vh * 0.28;
      if (!bottomLeft && !topLeft) continue;
      const corner = bottomLeft ? "bottom-left" : "top-left";
      const dist = bottomLeft ? cx + (vh - cy) : cx + cy;
      const names = nearbyNames(node);
      if (!names.length) continue;
      for (const item of names) {
        const email = (item.text.match(EMAIL_RE) || [])[0] || "";
        const label = email || item.text;
        const key = `${label}@${item.where}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          label,
          detail: `${item.where}, ${corner} x=${Math.round(rect.left)} y=${Math.round(rect.top)}`,
          dist,
          bottomLeft,
          beside: item.where === "beside button" || item.where === "next to button"
        });
      }
    }
    hits.sort((a, b) => Number(b.beside) - Number(a.beside) || Number(b.bottomLeft) - Number(a.bottomLeft) || a.dist - b.dist);
    const best = hits[0];
    return {
      ok: Boolean(best),
      label: best ? best.label : "",
      detail: best ? best.detail : "no name beside a left-corner control",
      candidates: hits.slice(0, 10).map((hit) => ({ label: hit.label, detail: hit.detail }))
    };
  }
  function probeGeminiAccount() {
    const wiz = PAGE.WIZ_global_data || {};
    const email = findEmail(wiz);
    const name = findDisplayName(wiz);
    const chip = document.querySelector("[data-email], [aria-label*='@'], [data-og-email]");
    const chipText = chip ? (chip.getAttribute("data-email") || chip.getAttribute("aria-label") || chip.textContent || "") : "";
    const chipEmail = (chipText.match(EMAIL_RE) || [])[0] || "";
    const label = email || chipEmail || name || chipText.trim().slice(0, 80);
    const wizKeys = Object.keys(wiz).slice(0, 12).join(", ");
    return {
      ok: Boolean(label),
      label,
      detail: `WIZ keys: ${wizKeys || "(none)"}; chip: ${chipText ? "found" : "not found"}`
    };
  }
  async function probeGrokUser() {
    const paths = ["auth/user", "user", "app-chat/user", "app-chat/me", "me", "users/me", "app-chat/settings"];
    const notes = [];
    for (const path of paths) {
      try {
        const response = await fetch(`https://grok.com/rest/${path}`, {
          method: "GET",
          credentials: "include",
          headers: { accept: "application/json" }
        });
        if (!response.ok) {
          notes.push(`${path} ${response.status}`);
          continue;
        }
        const data = await response.json();
        const email = findEmail(data);
        const name = findDisplayName(data);
        const keys = data && typeof data === "object" ? Object.keys(data).slice(0, 8).join(", ") : typeof data;
        if (email || name) {
          return { ok: true, label: email || name, detail: `${path} keys: ${keys}; also tried: ${notes.join("; ") || "none"}` };
        }
        notes.push(`${path} 200 but no email/name (keys: ${keys})`);
      } catch (error) {
        notes.push(`${path} error`);
      }
    }
    return { ok: false, label: "", detail: notes.join("; ") || "no path tried" };
  }
  function probeLocalStorage() {
    const storage = globalThis.localStorage;
    if (!storage) return { ok: false, detail: "localStorage unavailable" };
    const notes = [];
    let label = "";
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || /token|secret|password|authorization/i.test(key)) {
        notes.push(`${key}: skipped (token-like key)`);
        continue;
      }
      let raw = "";
      try { raw = storage.getItem(key) || ""; } catch { continue; }
      if (raw.length > 20000) {
        notes.push(`${key}: skipped (too long)`);
        continue;
      }
      const direct = (raw.match(EMAIL_RE) || [])[0] || "";
      if (direct) {
        label = label || direct;
        notes.push(`${key}: email-shaped string`);
        continue;
      }
      try {
        const parsed = JSON.parse(raw);
        const email = findEmail(parsed);
        const name = findDisplayName(parsed);
        if (email || name) {
          label = label || email || name;
          notes.push(`${key}: ${email ? "email" : "name"} field`);
        } else {
          notes.push(`${key}: no email/name`);
        }
      } catch {
        notes.push(`${key}: not json`);
      }
    }
    return { ok: Boolean(label), label, detail: notes.slice(0, 12).join("; ") || "empty storage" };
  }
  const ACCOUNT_PROBES = [
    { id: "chatgpt-session", label: "ChatGPT session email (/api/auth/session)", run: probeChatGPTSession },
    { id: "gemini-chip", label: "Gemini WIZ / account chip", run: probeGeminiAccount },
    { id: "grok-user", label: "Grok /rest user guesses", run: probeGrokUser },
    { id: "local-storage", label: "localStorage email/name scan (skips token keys)", run: probeLocalStorage },
    { id: "corner-account", label: "Corner account button (bottom-left, then top-left)", run: probeCornerAccount }
  ];
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  function throttled(fn, minMs) {
    let last = 0;
    return async (...args) => {
      const wait = last + minMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      return fn(...args);
    };
  }
  const DEFAULT_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
  const EXTENSION_BY_MIME = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/bmp": "bmp",
    "image/avif": "avif",
    "image/heic": "heic",
    "application/pdf": "pdf",
    "application/zip": "zip",
    "text/plain": "txt",
    "text/markdown": "md",
    "text/csv": "csv"
  };
  async function readCapped(response, maxBytes) {
    var _a2, _b2;
    const declared = Number(response.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > maxBytes) return null;
    const reader = (_b2 = (_a2 = response.body) == null ? void 0 : _a2.getReader) == null ? void 0 : _b2.call(_a2);
    if (!reader) {
      const bytes2 = new Uint8Array(await response.arrayBuffer());
      return bytes2.byteLength > maxBytes ? null : bytes2;
    }
    const chunks = [];
    let total = 0;
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }
  function attachmentFileName(attachment, mimeType, index, used) {
    const raw = (attachment.name || attachment.id || `attachment-${index}`).replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^.*[\\/]/, "");
    const dot = raw.lastIndexOf(".");
    const base = slugify(dot > 0 ? raw.slice(0, dot) : raw, `attachment-${index}`);
    const namedExt = dot > 0 ? raw.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
    const mime = (mimeType ?? attachment.mimeType ?? "").split(";")[0].trim();
    const ext = namedExt || EXTENSION_BY_MIME[mime] || "bin";
    let name = `${base}.${ext}`;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}.${ext}`;
    used.add(name);
    return name;
  }
  const IMAGE_EXT_RE = /^(?:png|jpe?g|gif|webp|svg|bmp|avif|heic)$/i;
  function isImageAttachment(attachment) {
    if (!attachment) return false;
    if (/^image\//i.test(String(attachment.mimeType ?? ""))) return true;
    const probe = String(attachment.localPath ?? attachment.name ?? "").split(/[?#]/)[0];
    const m = probe.match(/\.([a-z0-9]+)$/i);
    return Boolean(m && IMAGE_EXT_RE.test(m[1]));
  }
  function createImageStore() {
    return { byHash: /* @__PURE__ */ new Map(), byUrl: /* @__PURE__ */ new Map() };
  }
  async function hashImageBytes(bytes) {
    try {
      if (globalThis.crypto && globalThis.crypto.subtle) {
        const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch {}
    let h1 = 2166136261, h2 = 2246822519;
    for (const b of bytes) {
      h1 = Math.imul(h1 ^ b, 16777619);
      h2 = Math.imul(h2 ^ b, 3266489917);
    }
    return `fnv1a-${bytes.byteLength}-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
  }
  function imageExtension(mimeType, sourceUrl) {
    const mime = String(mimeType ?? "").split(";")[0].trim().toLowerCase();
    if (EXTENSION_BY_MIME[mime]) return EXTENSION_BY_MIME[mime];
    let path = String(sourceUrl ?? "");
    try { path = new URL(path).pathname; } catch {}
    const ext = (path.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || "";
    return IMAGE_EXT_RE.test(ext) ? ext.toLowerCase().replace("jpeg", "jpg") : "png";
  }
  function applyImageRecord(attachment, record) {
    attachment.localName = record.name;
    attachment.localPath = record.path;
    attachment.contentHash = record.hash;
    if (record.mimeType) attachment.mimeType = record.mimeType;
    attachment.sizeBytes = record.sizeBytes;
  }
  async function storeImage(imageStore, conversation, attachment, payload) {
    const hash = await hashImageBytes(payload.bytes);
    let record = imageStore.byHash.get(hash);
    let file = null;
    if (!record) {
      const mimeType = String(payload.mimeType ?? attachment.mimeType ?? "").split(";")[0].trim();
      const name = `${hash}.${imageExtension(mimeType, attachment.sourceUrl ?? attachment.url)}`;
      record = {
        hash,
        name,
        path: `${conversation.platform}/markdown/_images/${name}`,
        mimeType,
        sizeBytes: payload.bytes.byteLength
      };
      imageStore.byHash.set(hash, record);
      file = { path: record.path, content: payload.bytes, mimeType: mimeType || "application/octet-stream" };
    }
    for (const url of new Set([attachment.url, attachment.sourceUrl, payload.url, payload.sourceUrl].filter(Boolean))) {
      imageStore.byUrl.set(url, record);
    }
    applyImageRecord(attachment, record);
    return { record, file };
  }
  function normalizeExternalImageUrl(raw, requireExtension = false) {
    try {
      const url = new URL(String(raw ?? "").replace(/&amp;/gi, "&"));
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      if (requireExtension) {
        const ext = (url.pathname.match(/\.([a-z0-9]+)$/i) || [])[1] || "";
        if (!IMAGE_EXT_RE.test(ext)) return "";
      }
      return url.href;
    } catch {
      return "";
    }
  }
  function externalUrlAlt(url) {
    try {
      const name = new URL(url).pathname.split("/").pop() || "external image";
      return decodeURIComponent(name);
    } catch {
      return "external image";
    }
  }
  function findExternalImageRefs(segment) {
    const refs = [];
    const add = (start, end, rawUrl, alt, raw, requireExtension = false) => {
      const url = normalizeExternalImageUrl(rawUrl, requireExtension);
      if (!url || refs.some((r) => start < r.end && end > r.start)) return;
      refs.push({ start, end, url, alt: alt || externalUrlAlt(url), raw });
    };
    const mdRe = /(!?)\[([^\]]*)\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+[^)]*)?\)/g;
    for (const match of segment.matchAll(mdRe)) {
      const isImage = match[1] === "!";
      add(match.index, match.index + match[0].length, match[3] ?? match[4], match[2], match[0], !isImage);
    }
    const htmlRe = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi;
    for (const match of segment.matchAll(htmlRe)) {
      const altMatch = match[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const alt = altMatch ? altMatch[1] ?? altMatch[2] ?? altMatch[3] : "";
      add(match.index, match.index + match[0].length, match[1] ?? match[2] ?? match[3], alt, match[0]);
    }
    const autoRe = /<(https?:\/\/[^>\s]+)>/gi;
    for (const match of segment.matchAll(autoRe)) {
      add(match.index, match.index + match[0].length, match[1], "", match[0], true);
    }
    const bareRe = /https?:\/\/[^\s<>"'`]+/gi;
    for (const match of segment.matchAll(bareRe)) {
      let raw = match[0];
      raw = raw.replace(/[.,;:!?)\]}]+$/g, "");
      if (!raw) continue;
      add(match.index, match.index + raw.length, raw, "", raw, true);
    }
    return refs.sort((a, b) => a.start - b.start);
  }
  function transformTextOutsideCode(text, transform) {
    let fence = "";
    return String(text ?? "").split("\n").map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (fence) {
        if (marker && marker[1][0] === fence) fence = "";
        return line;
      }
      if (marker) {
        fence = marker[1][0];
        return line;
      }
      return line.split(/(`+[^`]*`+)/g).map((part, index) => index % 2 ? part : transform(part)).join("");
    }).join("\n");
  }
  function currentPageMatchesConversation(conversation) {
    const id = String(conversation?.id ?? "").trim();
    if (!id || typeof location === "undefined") return false;
    const href = String(location.href ?? "");
    if (href.includes(encodeURIComponent(id)) || href.includes(id)) return true;
    try {
      const source = conversation.sourceUrl ? new URL(conversation.sourceUrl, location.href) : null;
      if (source && source.host === location.host && source.pathname === location.pathname) return true;
    } catch {}
    return false;
  }
  function parseSrcsetCandidates(value) {
    // Do not split blindly on commas: data: URLs may themselves contain commas.
    const input = String(value ?? "").trim();
    if (!input) return [];
    const out = [];
    let i = 0;
    while (i < input.length) {
      while (i < input.length && /[\s,]/.test(input[i])) i++;
      if (i >= input.length) break;
      const start = i;
      const isData = input.slice(i, i + 5).toLowerCase() === "data:";
      while (i < input.length && !/\s/.test(input[i]) && (isData || input[i] !== ",")) i++;
      const url = input.slice(start, i).replace(/,+$/, "");
      while (i < input.length && /\s/.test(input[i])) i++;
      const descStart = i;
      while (i < input.length && input[i] !== ",") i++;
      const descriptor = input.slice(descStart, i).trim();
      if (i < input.length && input[i] === ",") i++;
      const match = descriptor.match(/^(\d+(?:\.\d+)?)(w|x)$/i);
      if (url) out.push({ url, score: match ? Number(match[1]) * (match[2].toLowerCase() === "w" ? 1 : 1000) : 1 });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  function summarizeDomNode(node) {
    if (!node || node.nodeType !== 1) return null;
    const tag = node.tagName?.toLowerCase() || "element";
    const id = node.id ? `#${node.id}` : "";
    const cls = typeof node.className === "string" ? `.${node.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".")}` : "";
    return `${tag}${id}${cls}`.slice(0, 180);
  }
  function nearbyImageSource(node) {
    if (!node || node.nodeType !== 1) return null;
    const candidates = new Map();
    const addLinks = (root, depth, relation) => {
      if (!root?.querySelectorAll) return;
      for (const a of root.querySelectorAll("a[href]")) {
        const href = normalizeExternalImageUrl(a.href);
        if (!href || href.startsWith("data:") || href.startsWith("blob:")) continue;
        const text = String(a.innerText || a.textContent || a.getAttribute("aria-label") || a.title || "").replace(/\s+/g, " ").trim().slice(0, 240);
        const parentText = String(a.parentElement?.innerText || a.parentElement?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 500);
        const labelContext = `${text} ${parentText}`;
        const labelMatch = /\b(source|source:|image source|photo credit|image credit|credit|via|original)\b/i.test(labelContext);
        // Do not associate arbitrary navigation links with an image. A nearby
        // source/credit label is required for a confident attribution candidate.
        if (!labelMatch) continue;
        const rect = a.getBoundingClientRect?.();
        const imageRect = node.getBoundingClientRect?.();
        const distance = rect && imageRect ? Math.hypot((rect.left + rect.width/2) - (imageRect.left + imageRect.width/2), (rect.top + rect.height/2) - (imageRect.top + imageRect.height/2)) : 99999;
        const score = 1000 + (relation === "same-figure" ? 300 : 0) + (relation === "same-card" ? 150 : 0) + Math.max(0, 100 - depth * 15) - Math.min(distance / 20, 100);
        const previous = candidates.get(href);
        if (!previous || score > previous.score) candidates.set(href, { url: href, label: (labelContext.match(/\b(source|photo credit|image credit|credit|via|original)\b\s*:?/i)?.[0] || "Source").replace(/\s+/g, " ").trim(), title: text || href, score, relation });
      }
    };
    let current = node;
    for (let depth = 0; current && depth < 5; depth++, current = current.parentElement) {
      const tag = current.tagName?.toLowerCase();
      const cls = String(current.className || "");
      const testid = current.getAttribute?.("data-testid") || "";
      const relation = tag === "figure" || tag === "picture" ? "same-figure" : /image|media|result|card|artifact/i.test(`${cls} ${testid}`) ? "same-card" : "ancestor";
      addLinks(current, depth, relation);
      // Check nearby siblings for a source line rendered directly after the image.
      if (depth < 2 && current.parentElement) {
        for (const sibling of [...current.parentElement.children].slice(0, 30)) {
          if (sibling === current || sibling.contains?.(node)) continue;
          addLinks(sibling, depth + 1, "nearby-sibling");
        }
      }
      if (tag === "article" || tag === "main" || tag === "body") break;
    }
    const best = [...candidates.values()].sort((a,b) => b.score-a.score)[0];
    if (!best || best.score < 40) return null;
    return { label: best.label || "Source", url: best.url, title: best.title || "", extraction: "rendered_dom", confidence: best.score >= 500 ? "high" : best.score >= 150 ? "medium" : "low", relation: best.relation };
  }
  function imageMessageIndex(node, conversation) {
    const selectors = [
      '[data-message-id]', '[data-testid*="conversation-turn"]',
      '[data-testid*="message"]', '[data-message-author-role]',
      '[data-testid*="chat-message"]', 'article'
    ];
    let container = null;
    for (const selector of selectors) {
      try { container = node.closest(selector); } catch {}
      if (container && container !== document.body && container !== document.documentElement) break;
      container = null;
    }
    if (!container) return -1;
    const domId = container.getAttribute("data-message-id") || container.getAttribute("data-id");
    if (domId) {
      const exact = (conversation.messages ?? []).findIndex((m) => String(m.id ?? "") === domId);
      if (exact >= 0) return exact;
    }
    const domText = String(container.innerText ?? container.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    if (domText.length < 12 || domText.length > 20000) return -1;
    const words = new Set(domText.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3).slice(0, 500));
    let bestIndex = -1, bestScore = 0;
    for (let i = 0; i < (conversation.messages ?? []).length; i++) {
      const messageText = (conversation.messages[i].content ?? []).filter((p) => p.type === "text").map((p) => p.text).join(" ").replace(/\s+/g, " ").trim().toLowerCase();
      if (messageText.length < 12) continue;
      const tokens = messageText.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
      if (!tokens.length) continue;
      let hits = 0;
      for (const token of tokens.slice(0, 500)) if (words.has(token)) hits++;
      const score = hits / Math.min(tokens.length, 500);
      if (score > bestScore) { bestScore = score; bestIndex = i; }
    }
    return bestScore >= 0.18 ? bestIndex : -1;
  }
  function discoverImagesFromDOM(conversation, root = document) {
    if (!currentPageMatchesConversation(conversation) || !root?.querySelectorAll) return [];
    const found = new Map();
    const add = (raw, node, sourceType, alt = "") => {
      const rawText = String(raw ?? "").trim().replace(/&amp;/gi, "&");
      let url = "";
      if (/^data:image\//i.test(rawText)) {
        url = rawText;
      } else {
        try {
          const parsed = new URL(rawText, document.baseURI || location.href);
          if (["http:", "https:", "blob:"].includes(parsed.protocol)) url = parsed.href;
        } catch {}
      }
      if (!url || /^javascript:/i.test(url) || (/^data:/i.test(url) && !/^data:image\//i.test(url))) return;
      if (url.startsWith("data:image/") || url.startsWith("blob:") || url.startsWith("http:") || url.startsWith("https:")) {
        const key = url;
        const sourceAttribution = node ? nearbyImageSource(node) : null;
        const rect = node?.getBoundingClientRect?.();
        const item = {
          url, alt: alt || externalUrlAlt(url), raw: url, sourceType,
          messageIndex: node ? imageMessageIndex(node, conversation) : -1,
          sourceAttribution,
          domNode: summarizeDomNode(node),
          dimensions: rect ? { width: Math.round(rect.width), height: Math.round(rect.height) } : null
        };
        const previous = found.get(key);
        if (!previous || (item.sourceAttribution && !previous.sourceAttribution) || (item.messageIndex >= 0 && previous.messageIndex < 0)) found.set(key, item);
      }
    };
    const lazyAttrs = ["data-src", "data-original", "data-lazy-src", "data-url", "data-image", "data-fallback-src", "data-actualsrc", "data-hi-res-src", "data-zoom-image", "data-full", "data-full-src", "data-original-src", "data-img"];
    for (const img of root.querySelectorAll("img")) {
      if (img.closest("[data-ai-chat-exporter-ui]") || img.closest("button[aria-label*='avatar' i]")) continue;
      const rect = img.getBoundingClientRect?.();
      const width = Math.max(img.naturalWidth || 0, rect?.width || 0);
      const height = Math.max(img.naturalHeight || 0, rect?.height || 0);
      if (width && height && (width < 24 || height < 24)) continue;
      const alt = img.getAttribute("alt") || "";
      add(img.currentSrc, img, "dom-img", alt);
      add(img.getAttribute("src"), img, "dom-img", alt);
      for (const attr of lazyAttrs) add(img.getAttribute(attr), img, `dom-${attr}`, alt);
      for (const candidate of parseSrcsetCandidates(img.getAttribute("srcset"))) add(candidate.url, img, "dom-srcset", alt);
    }
    for (const canvas of root.querySelectorAll("canvas")) {
      if ((canvas.width || 0) < 24 || (canvas.height || 0) < 24) continue;
      try { add(canvas.toDataURL("image/png"), canvas, "dom-canvas"); } catch {}
    }
    for (const video of root.querySelectorAll("video[poster]")) add(video.getAttribute("poster"), video, "dom-video-poster");
    for (const input of root.querySelectorAll('input[type="image"][src]')) add(input.getAttribute("src"), input, "dom-image-input", input.getAttribute("alt") || "");
    for (const source of root.querySelectorAll("picture source, source[src], source[srcset]")) {
      add(source.getAttribute("src"), source, "dom-picture-source");
      for (const candidate of parseSrcsetCandidates(source.getAttribute("srcset"))) add(candidate.url, source, "dom-picture-srcset");
    }
    for (const anchor of root.querySelectorAll("a[href]")) {
      if (anchor.querySelector("img") || /\.(?:png|jpe?g|gif|webp|svg|bmp|avif|heic)(?:[?#]|$)/i.test(anchor.href)) {
        add(anchor.href, anchor, "dom-image-link", anchor.innerText || "");
      }
    }
    for (const node of root.querySelectorAll("[style*='background'], [style*='url(']")) {
      const styleText = node.getAttribute("style") || "";
      for (const match of styleText.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(match[1], node, "dom-background");
    }
    let styledCount = 0;
    for (const node of root.querySelectorAll("div, section, article, figure, span, header, main")) {
      if (++styledCount > 2500) break;
      try {
        const background = getComputedStyle(node).backgroundImage;
        if (background && background !== "none") {
          for (const match of background.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(match[1], node, "dom-computed-background");
        }
      } catch {}
    }
    // CSS pseudo-elements often hold generated thumbnails that have no <img> node.
    let pseudoCount = 0;
    for (const node of root.querySelectorAll("div, section, article, figure, span, a, picture")) {
      if (++pseudoCount > 1800) break;
      for (const pseudo of ["::before", "::after"]) {
        try {
          const content = getComputedStyle(node, pseudo).content;
          const background = getComputedStyle(node, pseudo).backgroundImage;
          if (background && background !== "none") {
            for (const match of background.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(match[1], node, `dom-pseudo-${pseudo.slice(2)}-background`);
          }
          if (content && /^url\(/i.test(content)) {
            const match = content.match(/^url\(["']?([^"')]+)["']?\)/i);
            if (match) add(match[1], node, `dom-pseudo-${pseudo.slice(2)}-content`);
          }
        } catch {}
      }
    }
    for (const node of root.querySelectorAll("[data-srcset], [data-lazy-srcset]")) {
      for (const attr of ["data-srcset", "data-lazy-srcset"]) {
        for (const candidate of parseSrcsetCandidates(node.getAttribute(attr))) add(candidate.url, node, "dom-lazy-srcset");
      }
    }
    for (const meta of root.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], meta[property="twitter:image"]')) {
      add(meta.content, null, "dom-metadata");
    }
    for (const svgImage of root.querySelectorAll("svg image[href], svg image[xlink\\:href]")) {
      add(svgImage.getAttribute("href") || svgImage.getAttribute("xlink:href"), svgImage, "dom-svg-image");
    }
    return [...found.values()];
  }
  function collectExternalImageRefs(conversation) {
    const byUrl = /* @__PURE__ */ new Map();
    for (const message of conversation.messages ?? []) {
      for (const part of message.content ?? []) {
        if (part.type !== "text") continue;
        transformTextOutsideCode(part.text, (segment) => {
          for (const ref of findExternalImageRefs(segment)) {
            if (!byUrl.has(ref.url)) byUrl.set(ref.url, { ...ref, sourceType: "message-text", messageIndex: -1 });
          }
          return segment;
        });
      }
    }
    for (const [messageIndex, message] of (conversation.messages ?? []).entries()) {
      for (const image of message.metadataImages ?? []) {
        byUrl.set(image.url, { ...image, sourceType: "message-metadata", messageIndex });
      }
    }
    const roots = [{ root: document, kind: "document" }];
    const seenRoots = new Set([document]);
    for (let i = 0; i < roots.length && i < 80; i++) {
      const { root, kind } = roots[i];
      for (const ref of discoverImagesFromDOM(conversation, root)) {
        ref.rootType = kind;
        const previous = byUrl.get(ref.url);
        if (previous?.sourceType === "message-metadata") continue;
        if (!previous || (ref.sourceAttribution && !previous.sourceAttribution)) byUrl.set(ref.url, { ...previous, ...ref });
      }
      try {
        for (const node of root.querySelectorAll("*")) {
          if (node.shadowRoot && !seenRoots.has(node.shadowRoot)) {
            seenRoots.add(node.shadowRoot);
            roots.push({ root: node.shadowRoot, kind: "open-shadow-root" });
          }
          if (node.tagName === "IFRAME") {
            try {
              const frameDoc = node.contentDocument;
              if (frameDoc && !seenRoots.has(frameDoc)) {
                seenRoots.add(frameDoc);
                roots.push({ root: frameDoc, kind: "same-origin-iframe" });
              }
            } catch {}
          }
        }
      } catch {}
    }
    if (conversation.aggressiveImages) {
      let added = 0;
      for (const candidate of conversation._imageCandidates ?? []) {
        if (added >= 300) break;
        let url = candidate.url;
        if (!/^https?:/i.test(url)) {
          if (!url.startsWith("/")) continue;
          url = new URL(url, location.origin).href;
        }
        if (byUrl.has(url)) continue;
        byUrl.set(url, { url, sourceType: "raw-scan", messageIndex: -1 });
        added++;
      }
    }
    return [...byUrl.values()];
  }
  function addExternalImagePart(conversation, ref, attachment) {
    if (ref.sourceType === "message-text") return;
    let message = Number.isInteger(ref.messageIndex) && ref.messageIndex >= 0 ? conversation.messages?.[ref.messageIndex] : null;
    if (!message) {
      message = conversation.messages?.find((m) => m.id === "__external_dom_images__");
      if (!message) {
        message = { id: "__external_dom_images__", role: "assistant", content: [], source: "current-page-dom" };
        conversation.messages ??= [];
        conversation.messages.push(message);
      }
    }
    message.content ??= [];
    if (!message.content.some((part) => part.type === "image" && part.attachmentId === attachment.id)) {
      message.content.push({ type: "image", attachmentId: attachment.id, alt: ref.alt, sourceUrl: ref.url, sourceAttribution: ref.sourceAttribution || null });
    }
  }
  function sniffImageMime(bytes) {
    if (!bytes || bytes.length < 4) return "";
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (String.fromCharCode(...bytes.slice(0, 3)) === "GIF") return "image/gif";
    if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
    if (String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") return "image/avif";
    return "";
  }
  function gmRequestImage(url, maxBytes) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== "function") return reject(new Error("GM_xmlhttpRequest unavailable"));
      GM_xmlhttpRequest({
        method: "GET", url, responseType: "arraybuffer", timeout: 30000, anonymous: true,
        onload: (response) => {
          try {
            if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`);
            const bytes = new Uint8Array(response.response);
            if (!bytes.length || bytes.byteLength > maxBytes) throw new Error("empty or oversized image");
            const header = String(response.responseHeaders ?? "").match(/^content-type:\s*([^\r\n]+)/im);
            const headerMime = String(header?.[1] ?? "").split(";")[0].trim().toLowerCase();
            const mimeType = /^image\//.test(headerMime) ? headerMime : sniffImageMime(bytes);
            if (!mimeType) throw new Error("response is not a recognized image");
            resolve({ bytes, mimeType, url });
          } catch (error) { reject(error); }
        },
        onerror: () => reject(new Error("image request failed")),
        ontimeout: () => reject(new Error("image request timed out"))
      });
    });
  }
  async function fetchExternalImage(url, maxBytes, fetchImpl) {
    try {
      if (/^data:image\//i.test(url)) {
        const match = url.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/i);
        if (!match) throw new Error("invalid image data URL");
        const mimeType = (match[1] || "image/png").toLowerCase();
        if (match[2]) {
          const binary = atob(match[3]);
          if (binary.length > maxBytes) throw new Error("image data URL exceeds size limit");
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          return { bytes, mimeType, url };
        }
        const bytes = new TextEncoder().encode(decodeURIComponent(match[3]));
        if (bytes.byteLength > maxBytes) throw new Error("image data URL exceeds size limit");
        return { bytes, mimeType, url };
      }
      if (!fetchImpl) throw new Error("fetch unavailable");
      const response = await fetchImpl(url, { credentials: "omit" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await readCapped(response, maxBytes);
      if (!bytes) throw new Error("empty or oversized image");
      const headerMime = String(response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const mimeType = /^image\//.test(headerMime) ? headerMime : sniffImageMime(bytes);
      if (!mimeType) throw new Error("not an image response");
      return { bytes, mimeType, url };
    } catch (error) {
      if (/^(?:data|blob):/i.test(url)) throw error;
      return gmRequestImage(url, maxBytes);
    }
  }
  async function downloadExternalImages(conversation, options = {}) {
    const refs = collectExternalImageRefs(conversation);
    const files = [];
    let skipped = 0;
    if (!refs.length) {
      const diagnostics = { discovered: 0, saved: 0, skipped: 0, sourceAttributed: 0, bySourceType: {} };
      conversation.imageDiscovery = diagnostics;
      options.onDiagnostics?.(diagnostics);
      return { files, saved: 0, skipped, diagnostics };
    }
    const maxBytes = options.maxBytes ?? DEFAULT_ATTACHMENT_MAX_BYTES;
    const throttleMs = options.throttleMs ?? 500;
    const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    const imageStore = options.imageStore ?? createImageStore();
    conversation.attachments ??= [];
    let first = true;
    const diagnostics = { discovered: refs.length, saved: 0, skipped: 0, sourceAttributed: refs.filter((r) => r.sourceAttribution?.url).length, bySourceType: {}, items: refs.map((r) => ({ url: r.url, alt: r.alt, sourceType: r.sourceType, rootType: r.rootType || "document", messageIndex: r.messageIndex, sourceAttribution: r.sourceAttribution || null, domNode: r.domNode || null, dimensions: r.dimensions || null })) };
    for (const ref of refs) diagnostics.bySourceType[ref.sourceType || "unknown"] = (diagnostics.bySourceType[ref.sourceType || "unknown"] || 0) + 1;
    for (const ref of refs) {
      const attachment = {
        id: `external-image-${conversation.attachments.filter((a) => a.externalImage).length + 1}`,
        name: ref.alt || externalUrlAlt(ref.url),
        url: ref.url,
        sourceUrl: ref.url,
        sourceType: ref.sourceType || "message-text",
        sourceAttribution: ref.sourceAttribution || null,
        discovery: { rootType: ref.rootType || "document", domNode: ref.domNode || null, dimensions: ref.dimensions || null },
        externalImage: true
      };
      conversation.attachments.push(attachment);
      const cached = imageStore.byUrl.get(ref.url);
      if (cached) {
        applyImageRecord(attachment, cached);
        addExternalImagePart(conversation, ref, attachment);
        diagnostics.saved++;
        continue;
      }
      if (!first) await sleep(throttleMs);
      first = false;
      try {
        const payload = await fetchExternalImage(ref.url, maxBytes, fetchImpl);
        const stored = await storeImage(imageStore, conversation, attachment, { ...payload, sourceUrl: ref.url });
        if (stored.file) files.push(stored.file);
        addExternalImagePart(conversation, ref, attachment);
        diagnostics.saved++;
      } catch (error) {
        skipped++;
        diagnostics.items.find((item) => item.url === ref.url).error = String(error?.message || error);
      }
    }
    diagnostics.skipped = skipped;
    conversation.imageDiscovery = diagnostics;
    options.onDiagnostics?.(diagnostics);
    return { files, saved: diagnostics.saved, skipped, diagnostics };
  }
  function renderExternalImagesInText(text, context) {
    return transformTextOutsideCode(text, (segment) => {
      const refs = findExternalImageRefs(segment);
      if (!refs.length) return segment;
      let out = "", cursor = 0;
      for (const ref of refs) {
        out += segment.slice(cursor, ref.start);
        const attachment = context.externalImages.get(ref.url);
        out += attachment ? `\n\n${renderImageBlock(attachment, { url: ref.url, alt: ref.alt }, context)}\n\n` : ref.raw;
        cursor = ref.end;
      }
      return out + segment.slice(cursor);
    });
  }
  async function downloadAttachments(conversation, adapter, options = {}) {
    var _a2;
    const maxBytes = options.maxBytes ?? DEFAULT_ATTACHMENT_MAX_BYTES;
    const throttleMs = options.throttleMs ?? 500;
    const fetchImpl = options.fetchImpl ?? ((_a2 = globalThis.fetch) == null ? void 0 : _a2.bind(globalThis));
    const imageStore = options.imageStore ?? createImageStore();
    const files = [];
    const used = /* @__PURE__ */ new Set();
    const baseDir = `${conversation.platform}/attachments/${conversationBaseName(conversation)}`;
    let saved = 0;
    let skipped = 0;
    let first = true;
    const wantImages = options.includeImages ?? true;
    const wantFiles = options.includeFiles ?? true;
    // Ids that a message shows as a picture (some have no mime type or name).
    const imageIds = new Set((conversation.messages ?? []).flatMap((m) => m.content ?? []).filter((p) => p.type === "image").map((p) => p.attachmentId));
    for (const [index, attachment] of (conversation.attachments ?? []).entries()) {
      const knownImage = imageIds.has(attachment.id) || isImageAttachment(attachment);
      const knownFile = !knownImage && Boolean(attachment.mimeType || /\.[a-z0-9]{1,8}$/i.test(attachment.name ?? ""));
      if (knownImage && !wantImages || knownFile && !wantFiles) continue;
      if (typeof attachment.sizeBytes === "number" && attachment.sizeBytes > maxBytes) {
        skipped++;
        continue;
      }
      const sourceKey = attachment.sourceUrl ?? attachment.url;
      const cached = knownImage && sourceKey ? imageStore.byUrl.get(sourceKey) : null;
      if (cached) {
        applyImageRecord(attachment, cached);
        continue;
      }
      if (!first) await sleep(throttleMs);
      first = false;
      let payload = null;
      try {
        if (adapter.fetchAttachment) {
          payload = await adapter.fetchAttachment(attachment, conversation);
        }
        if (!payload && attachment.url && fetchImpl) {
          const response = await fetchImpl(attachment.url);
          if (response.ok) {
            const bytes = await readCapped(response, maxBytes);
            if (bytes) {
              payload = { bytes };
              const mime = response.headers.get("content-type");
              if (mime) payload.mimeType = mime;
            }
          }
        }
      } catch {
        payload = null;
      }
      if (!payload || payload.bytes.byteLength > maxBytes) {
        skipped++;
        continue;
      }
      const mimeType = payload.mimeType ?? attachment.mimeType;
      if (payload.sourceUrl && !attachment.sourceUrl) attachment.sourceUrl = payload.sourceUrl;
      if (!attachment.sourceUrl && attachment.url) attachment.sourceUrl = attachment.url;
      const bareMime = String(mimeType ?? "").split(";")[0].trim();
      const asImage = /^image\//i.test(bareMime) || (!bareMime || bareMime === "application/octet-stream") && knownImage;
      if (asImage ? !wantImages : !wantFiles) continue;
      if (asImage) {
        const stored = await storeImage(imageStore, conversation, attachment, { ...payload, mimeType });
        if (stored.file) {
          files.push(stored.file);
          saved++;
        }
        continue;
      }
      const name = attachmentFileName(
        payload.name ? { ...attachment, name: payload.name } : attachment,
        mimeType,
        index,
        used
      );
      attachment.localName = name;
      attachment.localPath = `${baseDir}/${name}`;
      if (!attachment.mimeType && mimeType) attachment.mimeType = mimeType.split(";")[0].trim();
      if (attachment.sizeBytes === void 0) attachment.sizeBytes = payload.bytes.byteLength;
      files.push({ path: attachment.localPath, content: payload.bytes, mimeType: mimeType ?? "application/octet-stream" });
      saved++;
    }
    return { files, saved, skipped };
  }
  async function exportConversations(options) {
    var _a2;
    const {
      adapter,
      exporters,
      ids,
      range,
      throttleMs = 500,
      includeAttachments = false,
      includeImages = false,
      includeExternalImages = false,
      attachmentMaxBytes,
      onFile,
      onProgress,
      onError
    } = options;
    const metas = [];
    const wanted = ids ? new Set(ids) : null;
    const from = Math.max(1, Math.floor((range == null ? void 0 : range.from) ?? 1));
    const to = Math.floor((range == null ? void 0 : range.to) ?? Infinity);
    let position = 0;
    onProgress == null ? void 0 : onProgress({ phase: "list", completed: 0, total: 0 });
    for await (const meta of adapter.listConversations()) {
      if (wanted && !wanted.has(meta.id)) continue;
      position += 1;
      if (position < from) continue;
      metas.push(meta);
      onProgress == null ? void 0 : onProgress({ phase: "list", completed: 0, total: metas.length });
      if (position >= to) break;
      if (wanted && metas.length >= wanted.size) break;
    }
    const fetchOne = throttled((id) => adapter.fetchConversation(id), throttleMs);
    const files = [];
    const conversations = [];
    const failed = [];
    let attachmentsSaved = 0;
    let attachmentsSkipped = 0;
    const emit = onFile ?? ((file) => files.push(file));
    // One store per batch: identical image bytes share a file across chats.
    const imageStore = createImageStore();
    for (const meta of metas) {
      onProgress == null ? void 0 : onProgress({ phase: "fetch", meta, completed: conversations.length, total: metas.length });
      try {
        const conversation = await fetchOne(meta.id);
        if ((includeImages || includeAttachments) && ((_a2 = conversation.attachments) == null ? void 0 : _a2.length)) {
          onProgress == null ? void 0 : onProgress({ phase: "attachments", meta, completed: conversations.length, total: metas.length });
          const downloaded = await downloadAttachments(conversation, adapter, {
            maxBytes: attachmentMaxBytes,
            includeImages,
            includeFiles: includeAttachments,
            throttleMs,
            imageStore
          });
          for (const file of downloaded.files) emit(file);
          attachmentsSaved += downloaded.saved;
          attachmentsSkipped += downloaded.skipped;
        }
        if (includeExternalImages) {
          onProgress == null ? void 0 : onProgress({ phase: "attachments", meta, completed: conversations.length, total: metas.length });
          const downloaded = await downloadExternalImages(conversation, {
            maxBytes: attachmentMaxBytes,
            throttleMs,
            imageStore,
            onDiagnostics: (diagnostics) => {
              if (adapter.debugOptions?.imageDiscovery) console.debug(`[ai-chat-exporter][image-discovery][${conversation.platform}] ${conversation.id}`, diagnostics);
            }
          });
          if (!options.imageDiscoveryDebug) delete conversation.imageDiscovery;
          for (const file of downloaded.files) emit(file);
          attachmentsSaved += downloaded.saved;
          attachmentsSkipped += downloaded.skipped;
        }
        conversations.push(conversation);
        onProgress == null ? void 0 : onProgress({ phase: "export", meta, completed: conversations.length, total: metas.length });
        for (const exporter of exporters) {
          emit(exporter.export(conversation));
        }
      } catch (error) {
        failed.push(meta.id);
        onError == null ? void 0 : onError(meta.id, error);
      }
    }
    onProgress == null ? void 0 : onProgress({ phase: "done", completed: conversations.length, total: metas.length });
    return { files, conversations, failed, attachmentsSaved, attachmentsSkipped };
  }
  function jsonExporter() {
    return {
      id: "json",
      extension: "json",
      export(conversation) {
        return {
          path: `${conversation.platform}/json/${conversationBaseName(conversation)}.json`,
          content: JSON.stringify(conversation, null, 2) + "\n",
          mimeType: "application/json"
        };
      }
    };
  }
  const ROLE_HEADING = {
    user: "?? User",
    assistant: "?? Assistant",
    system: "?? System"
  };
  function encodePathForMd(p) {
    return p.split("/").map((seg) => encodeURIComponent(seg).replace(/\(/g, "%28").replace(/\)/g, "%29")).join("/");
  }
  function localHref(attachment, platform) {
    const localPath = attachment == null ? void 0 : attachment.localPath;
    if (!localPath) return void 0;
    const mdPrefix = `${platform}/markdown/`;
    if (localPath.startsWith(mdPrefix)) return encodePathForMd(localPath.slice(mdPrefix.length));
    const prefix = `${platform}/`;
    return localPath.startsWith(prefix) ? `../${encodePathForMd(localPath.slice(prefix.length))}` : localPath;
  }
  function mdCodeText(value) {
    return String(value ?? "").replace(/`/g, "%60");
  }
  function mdLinkLabel(value) {
    return String(value ?? "").replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
  }
  function mdDestination(value) {
    return `<${String(value ?? "").replace(/>/g, "%3E")}>`;
  }
  // Local image when available, plus the source URL as both text and a link.
  let writeDataImageText = false;
  function renderImageBlock(attachment, part, context) {
    const localHrefValue = localHref(attachment, context.platform);
    const remote = (part && part.url) || (attachment && (attachment.sourceUrl || attachment.url)) || "";
    const href = localHrefValue ?? remote ?? (part && part.attachmentId) ?? "";
    const alt = mdLinkLabel((part && part.alt) || (attachment && (attachment.localName || attachment.name)) || "image");
    const lines = [`![${alt}](${mdDestination(href)})`];
    const slash = attachment && attachment.localPath ? attachment.localPath.lastIndexOf("/") : -1;
    if (attachment && attachment.localPath) {
      const folder = attachment.localPath.slice(0, slash).split("/").pop();
      lines.push(`> Image file: \`${mdCodeText(attachment.localName)}\` — shared folder \`${folder}/\`.  `);
    } else {
      lines.push("> Image not saved locally (image export off, or the download failed/blocked).  ");
    }
    if (remote && !writeDataImageText && /^data:/i.test(remote)) {
      // Embedded image data is left out; real web addresses are always listed.
    } else if (remote) {
      lines.push(`> Original URL: \`${mdCodeText(remote)}\`  `);
      lines.push(`> Original link: [${mdLinkLabel(remote)}](${mdDestination(remote)})`);
    } else {
      const id = (attachment && attachment.id) || (part && part.attachmentId) || "";
      lines.push(`> Original source: not available${id ? `; id: \`${mdCodeText(id)}\`` : ""}`);
    }
    const attribution = part?.sourceAttribution || attachment?.sourceAttribution;
    if (attribution?.url) {
      const sourceLabel = mdLinkLabel(attribution.label || "Source");
      lines.push(`> ${sourceLabel}: [${mdLinkLabel(attribution.title || attribution.url)}](${mdDestination(attribution.url)})`);
    }
    return lines.join("\n");
  }
  function fenced(text, language) {
    const ticks = (String(text).match(/`{3,}/g) ?? []).reduce((max, run) => Math.max(max, run.length + 1), 3);
    const fence = "`".repeat(ticks);
    return `${fence}${language}\n${text}\n${fence}`;
  }
  const LOG_LIMIT = 4000;
  function foldBlock(summary, body) {
    const safe = String(summary).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\s+/g, " ");
    return `<details><summary>${safe}</summary>\n\n${body}\n\n</details>`;
  }
  function renderPart(part, context) {
    switch (part.type) {
      case "thinking":
        return foldBlock("\u{1F4AD} Thinking", part.text);
      case "tool_use":
        return foldBlock(`\u{1F527} ${part.name}${part.title ? " - " + part.title : ""}`, fenced(part.text, part.language));
      case "tool_result": {
        const cut = part.text.length - LOG_LIMIT;
        const text = cut > 0 ? `${part.text.slice(0, LOG_LIMIT)}\n... [${cut} more characters in the .json]` : part.text;
        return foldBlock(`${part.isError ? "\u274C Error" : "\u{1F4E4} Result"}: ${part.name}`, fenced(text, "text"));
      }
      case "text":
        return context.externalImages.size ? renderExternalImagesInText(part.text, context) : part.text;
      case "code":
        return "```" + (part.language ?? "") + "\n" + part.code + "\n```";
      case "table": {
        const header = `| ${part.headers.join(" | ")} |`;
        const divider = `| ${part.headers.map(() => "---").join(" | ")} |`;
        const rows = part.rows.map((row) => `| ${row.join(" | ")} |`);
        return [header, divider, ...rows].join("\n");
      }
      case "image": {
        const attachment = part.attachmentId ? context.attachments.get(part.attachmentId) : void 0;
        if (part.attachmentId && context.rendered) context.rendered.add(part.attachmentId);
        return renderImageBlock(attachment, part, context);
      }
      case "file": {
        const attachment = context.attachments.get(part.attachmentId);
        const href = localHref(attachment, context.platform) ?? (attachment == null ? void 0 : attachment.url) ?? part.attachmentId;
        return `?? [${part.name ?? (attachment == null ? void 0 : attachment.name) ?? part.attachmentId}](${href})`;
      }
    }
  }
  function formatAt(iso, gtzHours) {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return null;
    const d = new Date(ms + gtzHours * 3600000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
  function atLine(message, gtzHours) {
    if (!message.timestamp) return null;
    const stamp = formatAt(message.timestamp, gtzHours);
    if (!stamp) return null;
    const label = message.role === "user" ? "User" : message.role === "assistant" ? "Assistant" : "System";
    return `${label} A.T.: ${stamp}`;
  }
  // Adds *[line/total]* every 20 source lines; waits until a code block or table ends.
  function addLineMarks(body, every = 20) {
    const lines = body.split("\n"), total = lines.length, out = [];
    let fence = null, since = 0;
    lines.forEach((line, i) => {
      out.push(line);
      const m = line.match(/^[\s>]*(`{3,}|~{3,})(.*)$/);
      if (m) {
        if (!fence) fence = m[1];
        else if (m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
      }
      const n = i + 1;
      since++;
      const nextIsTable = /^\s*\|/.test(lines[i + 1] || "");
      if (since >= every && !fence && !nextIsTable && n < total) {
        out.push("", `*CURRTOTALLINE-IN-THIS-BLOCK [${n}/${total}]*`, "");
        since = 0;
      }
    });
    return out.join("\n");
  }
  function renderMessage(message, context, ask) {
    var _a2;
    const blocks = [];
    if (message.reasoning) {
      blocks.push(
        "<details><summary>?? Reasoning</summary>\n\n" + message.reasoning.content + "\n\n</details>"
      );
    }
    const body = message.content.map((part) => renderPart(part, context)).join("\n\n");
    if (body) blocks.push(body);
    for (const id of message.attachments ?? []) {
      const key = typeof id === "string" ? id : id && id.id;
      const att = context.attachments.get(key);
      if (!att || context.rendered.has(key) || !isImageAttachment(att)) continue;
      context.rendered.add(key);
      blocks.push(renderImageBlock(att, null, context));
    }
    if ((_a2 = message.citations) == null ? void 0 : _a2.length) {
      const items = message.citations.map((c, i) => {
        const label = c.title ?? c.url ?? `Source ${i + 1}`;
        return c.url ? `${i + 1}. [${label}](${c.url})` : `${i + 1}. ${label}`;
      });
      blocks.push("**Sources**\n\n" + items.join("\n"));
    }
    if (!blocks.length) return null;
    const heading = ask ? `## ${ask.title}\n\n[[#TOC|jump to toc]]` : `## ${ROLE_HEADING[message.role]}`;
    const atStamp = atLine(message, Number.isFinite(context.gtzHours) ? context.gtzHours : 8);
    const marked = blocks.map((block) => addLineMarks(block));
    return atStamp ? [heading, atStamp, ...marked].join("\n\n") : [heading, ...marked].join("\n\n");
  }
  // "Q3 \u00b7 20261225-14:03:22" : used as the heading and as the jump target.
  function askPrefix(message, count, gtzHours) {
    const stamp = message.timestamp ? formatAt(message.timestamp, gtzHours) : null;
    return stamp ? `Q${count} \u00b7 ${stamp}` : `Q${count}`;
  }
  // Short one-line preview of the ask; drops characters that would break a [[link]].
  let tocHead = 150, tocTail = 150;
  function tocLength(value) {
    const n = Math.floor(Number(value));
    return String(value).trim() !== "" && Number.isFinite(n) && n >= 0 ? n : 150;
  }
  function askPreview(message) {
    const text = message.content.filter((p) => p.type === "text").map((p) => p.text).join(" ");
    const chars = Array.from(text.replace(/[\[\]|]/g, " ").replace(/\s+/g, " ").trim());
    if (chars.length <= tocHead + tocTail) return chars.join("");
    if (!tocHead && !tocTail) return "";
    return chars.slice(0, tocHead).join("") + " ... " + chars.slice(chars.length - tocTail).join("");
  }
  function renderMarkdown(conversation, gtzHours) {
    var _a2;
    const metaBits = [
      `Platform: ${conversation.platform}`,
      conversation.model ? `Model: ${conversation.model}` : null,
      conversation.updatedAt ? `Updated: ${conversation.updatedAt}` : null
    ].filter(Boolean);
    const parts = [`# ${conversation.title || conversation.id}`];
    if (metaBits.length) parts.push(`> ${metaBits.join(" · ")}`);
    const context = {
      platform: conversation.platform,
      attachments: new Map((conversation.attachments ?? []).map((a) => [a.id, a])),
      externalImages: new Map((conversation.attachments ?? []).filter((a) => a.externalImage).map((a) => [a.sourceUrl ?? a.url, a])),
      rendered: /* @__PURE__ */ new Set(),
      gtzHours: Number.isFinite(gtzHours) ? gtzHours : 8
    };
    const tocAt = parts.length;
    const toc = [];
    for (const message of conversation.messages) {
      let ask = null;
      if (message.role === "user") {
        const prefix = askPrefix(message, toc.length + 1, context.gtzHours);
        ask = { prefix, title: `${prefix} \u00b7 User` };
      }
      const rendered = renderMessage(message, context, ask);
      if (!rendered) continue;
      parts.push(rendered);
      if (ask) {
        const preview = askPreview(message);
        toc.push(`- [[#${ask.title}|${ask.prefix}${preview ? " - " + preview : ""}]]`);
      }
    }
    if (toc.length) parts.splice(tocAt, 0, "## TOC\n\n" + toc.join("\n"));
    if ((_a2 = conversation.attachments) == null ? void 0 : _a2.length) {
      const items = conversation.attachments.map((a) => {
        const label = a.name ?? a.id;
        const href = localHref(a, conversation.platform) ?? a.url;
        const item = href ? `- [${label}](${href})` : `- ${label}`;
        return a.sourceAttribution?.url ? `${item} — ${mdLinkLabel(a.sourceAttribution.label || "Source")}: [${mdLinkLabel(a.sourceAttribution.title || a.sourceAttribution.url)}](${mdDestination(a.sourceAttribution.url)})` : item;
      });
      parts.push("## Attachments\n\n" + items.join("\n"));
    }
    return parts.join("\n\n") + "\n";
  }
  function markdownExporter(gtzHours) {
    const offset = Number.isFinite(gtzHours) ? gtzHours : 8;
    return {
      id: "markdown",
      extension: "md",
      export(conversation) {
        return {
          path: `${conversation.platform}/markdown/${conversationBaseName(conversation)}.md`,
          content: renderMarkdown(conversation, offset),
          mimeType: "text/markdown"
        };
      }
    };
  }
  var u8 = Uint8Array, u16 = Uint16Array, i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start) {
    var b = new u16(31);
    for (var i = 0; i < 31; ++i) {
      b[i] = start += 1 << eb[i - 1];
    }
    var r = new i32(b[30]);
    for (var i = 1; i < 30; ++i) {
      for (var j = b[i]; j < b[i + 1]; ++j) {
        r[j] = j - b[i] << 5 | i;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2), fl = _a.b, revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0), revfd = _b.r;
  var rev = new u16(32768);
  for (var i = 0; i < 32768; ++i) {
    var x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var hMap = function(cd, mb, r) {
    var s = cd.length;
    var i = 0;
    var l = new u16(mb);
    for (; i < s; ++i) {
      if (cd[i])
        ++l[cd[i] - 1];
    }
    var le = new u16(mb);
    for (i = 1; i < mb; ++i) {
      le[i] = le[i - 1] + l[i - 1] << 1;
    }
    var co;
    {
      co = new u16(s);
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
        }
      }
    }
    return co;
  };
  var flt = new u8(288);
  for (var i = 0; i < 144; ++i)
    flt[i] = 8;
  for (var i = 144; i < 256; ++i)
    flt[i] = 9;
  for (var i = 256; i < 280; ++i)
    flt[i] = 7;
  for (var i = 280; i < 288; ++i)
    flt[i] = 8;
  var fdt = new u8(32);
  for (var i = 0; i < 32; ++i)
    fdt[i] = 5;
  var flm = /* @__PURE__ */ hMap(flt, 9);
  var fdm = /* @__PURE__ */ hMap(fdt, 5);
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var ec = [
    "unexpected EOF",
    "invalid block type",
    "invalid length/literal",
    "invalid distance",
    "stream finished",
    "no stream handler",
    ,
    // determined by compression function
    "no callback",
    "invalid UTF-8 data",
    "extra field too long",
    "date not in range 1980-2099",
    "filename too long",
    "stream finishing",
    "invalid zip data"
    // determined by unknown compression method
  ];
  var err = function(ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
      Error.captureStackTrace(e, err);
    if (!nt)
      throw e;
    return e;
  };
  var wbits = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
  };
  var wbits16 = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
  };
  var hTree = function(d, mb) {
    var t = [];
    for (var i = 0; i < d.length; ++i) {
      if (d[i])
        t.push({ s: i, f: d[i] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (!s)
      return { t: et, l: 0 };
    if (s == 1) {
      var v = new u8(t[0].s + 1);
      v[t[0].s] = 1;
      return { t: v, l: 1 };
    }
    t.sort(function(a, b) {
      return a.f - b.f;
    });
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
    t[0] = { s: -1, f: l.f + r.f, l, r };
    while (i1 != s - 1) {
      l = t[t[i0].f < t[i2].f ? i0++ : i2++];
      r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
      t[i1++] = { s: -1, f: l.f + r.f, l, r };
    }
    var maxSym = t2[0].s;
    for (var i = 1; i < s; ++i) {
      if (t2[i].s > maxSym)
        maxSym = t2[i].s;
    }
    var tr = new u16(maxSym + 1);
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
      var i = 0, dt = 0;
      var lft = mbt - mb, cst = 1 << lft;
      t2.sort(function(a, b) {
        return tr[b.s] - tr[a.s] || a.f - b.f;
      });
      for (; i < s; ++i) {
        var i2_1 = t2[i].s;
        if (tr[i2_1] > mb) {
          dt += cst - (1 << mbt - tr[i2_1]);
          tr[i2_1] = mb;
        } else
          break;
      }
      dt >>= lft;
      while (dt > 0) {
        var i2_2 = t2[i].s;
        if (tr[i2_2] < mb)
          dt -= 1 << mb - tr[i2_2]++ - 1;
        else
          ++i;
      }
      for (; i >= 0 && dt; --i) {
        var i2_3 = t2[i].s;
        if (tr[i2_3] == mb) {
          --tr[i2_3];
          ++dt;
        }
      }
      mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
  };
  var ln = function(n, l, d) {
    return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
  };
  var lc = function(c) {
    var s = c.length;
    while (s && !c[--s])
      ;
    var cl = new u16(++s);
    var cli = 0, cln = c[0], cls = 1;
    var w = function(v) {
      cl[cli++] = v;
    };
    for (var i = 1; i <= s; ++i) {
      if (c[i] == cln && i != s)
        ++cls;
      else {
        if (!cln && cls > 2) {
          for (; cls > 138; cls -= 138)
            w(32754);
          if (cls > 2) {
            w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
            cls = 0;
          }
        } else if (cls > 3) {
          w(cln), --cls;
          for (; cls > 6; cls -= 6)
            w(8304);
          if (cls > 2)
            w(cls - 3 << 5 | 8208), cls = 0;
        }
        while (cls--)
          w(cln);
        cls = 1;
        cln = c[i];
      }
    }
    return { c: cl.subarray(0, cli), n: s };
  };
  var clen = function(cf, cl) {
    var l = 0;
    for (var i = 0; i < cl.length; ++i)
      l += cf[i] * cl[i];
    return l;
  };
  var wfblk = function(out, pos, dat) {
    var s = dat.length;
    var o = shft(pos + 2);
    out[o] = s & 255;
    out[o + 1] = s >> 8;
    out[o + 2] = out[o] ^ 255;
    out[o + 3] = out[o + 1] ^ 255;
    for (var i = 0; i < s; ++i)
      out[o + i + 4] = dat[i];
    return (o + 4 + s) * 8;
  };
  var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out, p++, final);
    ++lf[256];
    var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
    var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i = 0; i < lclt.length; ++i)
      ++lcfreq[lclt[i] & 31];
    for (var i = 0; i < lcdt.length; ++i)
      ++lcfreq[lcdt[i] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
      ;
    var flen = bl + 5 << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
      return wfblk(out, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
      lm = hMap(dlt, mlb), ll = dlt, dm = hMap(ddt, mdb), dl = ddt;
      var llm = hMap(lct, mlcb);
      wbits(out, p, nlc - 257);
      wbits(out, p + 5, ndc - 1);
      wbits(out, p + 10, nlcc - 4);
      p += 14;
      for (var i = 0; i < nlcc; ++i)
        wbits(out, p + 3 * i, lct[clim[i]]);
      p += 3 * nlcc;
      var lcts = [lclt, lcdt];
      for (var it = 0; it < 2; ++it) {
        var clct = lcts[it];
        for (var i = 0; i < clct.length; ++i) {
          var len = clct[i] & 31;
          wbits(out, p, llm[len]), p += lct[len];
          if (len > 15)
            wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
        }
      }
    } else {
      lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i = 0; i < li; ++i) {
      var sym = syms[i];
      if (sym > 255) {
        var len = sym >> 18 & 31;
        wbits16(out, p, lm[len + 257]), p += ll[len + 257];
        if (len > 7)
          wbits(out, p, sym >> 23 & 31), p += fleb[len];
        var dst = sym & 31;
        wbits16(out, p, dm[dst]), p += dl[dst];
        if (dst > 3)
          wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
      } else {
        wbits16(out, p, lm[sym]), p += ll[sym];
      }
    }
    wbits16(out, p, lm[256]);
    return p + ll[256];
  };
  var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
  var et = /* @__PURE__ */ new u8(0);
  var dflt = function(dat, lvl, plvl, pre, post, st) {
    var s = st.z || dat.length;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7;
    if (lvl) {
      if (pos)
        w[0] = st.r >> 3;
      var opt = deo[lvl - 1];
      var n = opt >> 13, c = opt & 8191;
      var msk_1 = (1 << plvl) - 1;
      var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
      var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
      var hsh = function(i2) {
        return (dat[i2] ^ dat[i2 + 1] << bs1_1 ^ dat[i2 + 2] << bs2_1) & msk_1;
      };
      var syms = new i32(25e3);
      var lf = new u16(288), df = new u16(32);
      var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
      for (; i + 2 < s; ++i) {
        var hv = hsh(i);
        var imod = i & 32767, pimod = head[hv];
        prev[imod] = pimod;
        head[hv] = imod;
        if (wi <= i) {
          var rem = s - i;
          if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
            pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
            li = lc_1 = eb = 0, bs = i;
            for (var j = 0; j < 286; ++j)
              lf[j] = 0;
            for (var j = 0; j < 30; ++j)
              df[j] = 0;
          }
          var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
          if (rem > 2 && hv == hsh(i - dif)) {
            var maxn = Math.min(n, rem) - 1;
            var maxd = Math.min(32767, i);
            var ml = Math.min(258, rem);
            while (dif <= maxd && --ch_1 && imod != pimod) {
              if (dat[i + l] == dat[i + l - dif]) {
                var nl = 0;
                for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                  ;
                if (nl > l) {
                  l = nl, d = dif;
                  if (nl > maxn)
                    break;
                  var mmd = Math.min(dif, nl - 2);
                  var md = 0;
                  for (var j = 0; j < mmd; ++j) {
                    var ti = i - dif + j & 32767;
                    var pti = prev[ti];
                    var cd = ti - pti & 32767;
                    if (cd > md)
                      md = cd, pimod = ti;
                  }
                }
              }
              imod = pimod, pimod = prev[imod];
              dif += imod - pimod & 32767;
            }
          }
          if (d) {
            syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
            var lin = revfl[l] & 31, din = revfd[d] & 31;
            eb += fleb[lin] + fdeb[din];
            ++lf[257 + lin];
            ++df[din];
            wi = i + l;
            ++lc_1;
          } else {
            syms[li++] = dat[i];
            ++lf[dat[i]];
          }
        }
      }
      for (i = Math.max(i, wi); i < s; ++i) {
        syms[li++] = dat[i];
        ++lf[dat[i]];
      }
      pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
      if (!lst) {
        st.r = pos & 7 | w[pos / 8 | 0] << 3;
        pos -= 7;
        st.h = head, st.p = prev, st.i = i, st.w = wi;
      }
    } else {
      for (var i = st.w || 0; i < s + lst; i += 65535) {
        var e = i + 65535;
        if (e >= s) {
          w[pos / 8 | 0] = lst;
          e = s;
        }
        pos = wfblk(w, pos + 1, dat.subarray(i, e));
      }
      st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
  };
  var crct = /* @__PURE__ */ function() {
    var t = new Int32Array(256);
    for (var i = 0; i < 256; ++i) {
      var c = i, k = 9;
      while (--k)
        c = (c & 1 && -306674912) ^ c >>> 1;
      t[i] = c;
    }
    return t;
  }();
  var crc = function() {
    var c = -1;
    return {
      p: function(d) {
        var cr = c;
        for (var i = 0; i < d.length; ++i)
          cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
        c = cr;
      },
      d: function() {
        return ~c;
      }
    };
  };
  var dopt = function(dat, opt, pre, post, st) {
    if (!st) {
      st = { l: 1 };
      if (opt.dictionary) {
        var dict = opt.dictionary.subarray(-32768);
        var newDat = new u8(dict.length + dat.length);
        newDat.set(dict);
        newDat.set(dat, dict.length);
        dat = newDat;
        st.w = dict.length;
      }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
  };
  var mrg = function(a, b) {
    var o = {};
    for (var k in a)
      o[k] = a[k];
    for (var k in b)
      o[k] = b[k];
    return o;
  };
  var wbytes = function(d, b, v) {
    for (; v; ++b)
      d[b] = v, v >>>= 8;
  };
  var Deflate = /* @__PURE__ */ function() {
    function Deflate2(opts, cb) {
      if (typeof opts == "function")
        cb = opts, opts = {};
      this.ondata = cb;
      this.o = opts || {};
      this.s = { l: 0, i: 32768, w: 32768, z: 32768 };
      this.b = new u8(98304);
      if (this.o.dictionary) {
        var dict = this.o.dictionary.subarray(-32768);
        this.b.set(dict, 32768 - dict.length);
        this.s.i = 32768 - dict.length;
      }
    }
    Deflate2.prototype.p = function(c, f) {
      this.ondata(dopt(c, this.o, 0, 0, this.s), f);
    };
    Deflate2.prototype.push = function(chunk, final) {
      if (!this.ondata)
        err(5);
      if (this.s.l)
        err(4);
      var endLen = chunk.length + this.s.z;
      if (endLen > this.b.length) {
        if (endLen > 2 * this.b.length - 32768) {
          var newBuf = new u8(endLen & -32768);
          newBuf.set(this.b.subarray(0, this.s.z));
          this.b = newBuf;
        }
        var split = this.b.length - this.s.z;
        this.b.set(chunk.subarray(0, split), this.s.z);
        this.s.z = this.b.length;
        this.p(this.b, false);
        this.b.set(this.b.subarray(-32768));
        this.b.set(chunk.subarray(split), 32768);
        this.s.z = chunk.length - split + 32768;
        this.s.i = 32766, this.s.w = 32768;
      } else {
        this.b.set(chunk, this.s.z);
        this.s.z += chunk.length;
      }
      this.s.l = final & 1;
      if (this.s.z > this.s.w + 8191 || final) {
        this.p(this.b, final || false);
        this.s.w = this.s.i, this.s.i -= 2;
      }
      if (final) {
        this.s = this.o = {};
        this.b = et;
      }
    };
    Deflate2.prototype.flush = function(sync) {
      if (!this.ondata)
        err(5);
      if (this.s.l)
        err(4);
      this.p(this.b, false);
      this.s.w = this.s.i, this.s.i -= 2;
      if (sync) {
        var c = new u8(6);
        c[0] = this.s.r >> 3;
        var ep = wfblk(c, this.s.r, et);
        this.s.r = 0;
        this.ondata(c.subarray(0, ep >> 3), false);
      }
    };
    return Deflate2;
  }();
  var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }
  function strToU8(str, latin1) {
    var i;
    if (te)
      return te.encode(str);
    var l = str.length;
    var ar = new u8(str.length + (str.length >> 1));
    var ai = 0;
    var w = function(v) {
      ar[ai++] = v;
    };
    for (var i = 0; i < l; ++i) {
      if (ai + 5 > ar.length) {
        var n = new u8(ai + 8 + (l - i << 1));
        n.set(ar);
        ar = n;
      }
      var c = str.charCodeAt(i);
      if (c < 128 || latin1)
        w(c);
      else if (c < 2048)
        w(192 | c >> 6), w(128 | c & 63);
      else if (c > 55295 && c < 57344)
        c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
      else
        w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
    }
    return slc(ar, 0, ai);
  }
  var dbf = function(l) {
    return l == 1 ? 3 : l < 6 ? 2 : l == 9 ? 1 : 0;
  };
  var exfl = function(ex) {
    var le = 0;
    if (ex) {
      for (var k in ex) {
        var l = ex[k].length;
        if (l > 65535)
          err(9);
        le += l + 4;
      }
    }
    return le;
  };
  var wzh = function(d, b, f, fn, u, c, ce, co) {
    var fl2 = fn.length, ex = f.extra, col = co && co.length;
    var exl = exfl(ex);
    wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
    if (ce != null)
      d[b++] = 20, d[b++] = f.os;
    d[b] = 20, b += 2;
    d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
    d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
    var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
    if (y < 0 || y > 119)
      err(10);
    wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
    if (c != -1) {
      wbytes(d, b, f.crc);
      wbytes(d, b + 4, c < 0 ? -c - 2 : c);
      wbytes(d, b + 8, f.size);
    }
    wbytes(d, b + 12, fl2);
    wbytes(d, b + 14, exl), b += 16;
    if (ce != null) {
      wbytes(d, b, col);
      wbytes(d, b + 6, f.attrs);
      wbytes(d, b + 10, ce), b += 14;
    }
    d.set(fn, b);
    b += fl2;
    if (exl) {
      for (var k in ex) {
        var exf = ex[k], l = exf.length;
        wbytes(d, b, +k);
        wbytes(d, b + 2, l);
        d.set(exf, b + 4), b += 4 + l;
      }
    }
    if (col)
      d.set(co, b), b += col;
    return b;
  };
  var wzf = function(o, b, c, d, e) {
    wbytes(o, b, 101010256);
    wbytes(o, b + 8, c);
    wbytes(o, b + 10, c);
    wbytes(o, b + 12, d);
    wbytes(o, b + 16, e);
  };
  var ZipPassThrough = /* @__PURE__ */ function() {
    function ZipPassThrough2(filename) {
      this.filename = filename;
      this.c = crc();
      this.size = 0;
      this.compression = 0;
    }
    ZipPassThrough2.prototype.process = function(chunk, final) {
      this.ondata(null, chunk, final);
    };
    ZipPassThrough2.prototype.push = function(chunk, final) {
      if (!this.ondata)
        err(5);
      this.c.p(chunk);
      this.size += chunk.length;
      if (final)
        this.crc = this.c.d();
      this.process(chunk, final || false);
    };
    return ZipPassThrough2;
  }();
  var ZipDeflate = /* @__PURE__ */ function() {
    function ZipDeflate2(filename, opts) {
      var _this = this;
      if (!opts)
        opts = {};
      ZipPassThrough.call(this, filename);
      this.d = new Deflate(opts, function(dat, final) {
        _this.ondata(null, dat, final);
      });
      this.compression = 8;
      this.flag = dbf(opts.level);
    }
    ZipDeflate2.prototype.process = function(chunk, final) {
      try {
        this.d.push(chunk, final);
      } catch (e) {
        this.ondata(e, null, final);
      }
    };
    ZipDeflate2.prototype.push = function(chunk, final) {
      ZipPassThrough.prototype.push.call(this, chunk, final);
    };
    return ZipDeflate2;
  }();
  var Zip = /* @__PURE__ */ function() {
    function Zip2(cb) {
      this.ondata = cb;
      this.u = [];
      this.d = 1;
    }
    Zip2.prototype.add = function(file) {
      var _this = this;
      if (!this.ondata)
        err(5);
      if (this.d & 2)
        this.ondata(err(4 + (this.d & 1) * 8, 0, 1), null, false);
      else {
        var f = strToU8(file.filename), fl_1 = f.length;
        var com = file.comment, o = com && strToU8(com);
        var u = fl_1 != file.filename.length || o && com.length != o.length;
        var hl_1 = fl_1 + exfl(file.extra) + 30;
        if (fl_1 > 65535)
          this.ondata(err(11, 0, 1), null, false);
        var header = new u8(hl_1);
        wzh(header, 0, file, f, u, -1);
        var chks_1 = [header];
        var pAll_1 = function() {
          for (var _i = 0, chks_2 = chks_1; _i < chks_2.length; _i++) {
            var chk = chks_2[_i];
            _this.ondata(null, chk, false);
          }
          chks_1 = [];
        };
        var tr_1 = this.d;
        this.d = 0;
        var ind_1 = this.u.length;
        var uf_1 = mrg(file, {
          f,
          u,
          o,
          t: function() {
            if (file.terminate)
              file.terminate();
          },
          r: function() {
            pAll_1();
            if (tr_1) {
              var nxt = _this.u[ind_1 + 1];
              if (nxt)
                nxt.r();
              else
                _this.d = 1;
            }
            tr_1 = 1;
          }
        });
        var cl_1 = 0;
        file.ondata = function(err2, dat, final) {
          if (err2) {
            _this.ondata(err2, dat, final);
            _this.terminate();
          } else {
            cl_1 += dat.length;
            chks_1.push(dat);
            if (final) {
              var dd = new u8(16);
              wbytes(dd, 0, 134695760);
              wbytes(dd, 4, file.crc);
              wbytes(dd, 8, cl_1);
              wbytes(dd, 12, file.size);
              chks_1.push(dd);
              uf_1.c = cl_1, uf_1.b = hl_1 + cl_1 + 16, uf_1.crc = file.crc, uf_1.size = file.size;
              if (tr_1)
                uf_1.r();
              tr_1 = 1;
            } else if (tr_1)
              pAll_1();
          }
        };
        this.u.push(uf_1);
      }
    };
    Zip2.prototype.end = function() {
      var _this = this;
      if (this.d & 2) {
        this.ondata(err(4 + (this.d & 1) * 8, 0, 1), null, true);
        return;
      }
      if (this.d)
        this.e();
      else
        this.u.push({
          r: function() {
            if (!(_this.d & 1))
              return;
            _this.u.splice(-1, 1);
            _this.e();
          },
          t: function() {
          }
        });
      this.d = 3;
    };
    Zip2.prototype.e = function() {
      var bt = 0, l = 0, tl = 0;
      for (var _i = 0, _a2 = this.u; _i < _a2.length; _i++) {
        var f = _a2[_i];
        tl += 46 + f.f.length + exfl(f.extra) + (f.o ? f.o.length : 0);
      }
      var out = new u8(tl + 22);
      for (var _b2 = 0, _c = this.u; _b2 < _c.length; _b2++) {
        var f = _c[_b2];
        wzh(out, bt, f, f.f, f.u, -f.c - 2, l, f.o);
        bt += 46 + f.f.length + exfl(f.extra) + (f.o ? f.o.length : 0), l += f.b;
      }
      wzf(out, bt, this.u.length, tl, l);
      this.ondata(null, out, true);
      this.d = 2;
    };
    Zip2.prototype.terminate = function() {
      for (var _i = 0, _a2 = this.u; _i < _a2.length; _i++) {
        var f = _a2[_i];
        f.t();
      }
      this.d = 2;
    };
    return Zip2;
  }();
  const STORED_MIME = /^(?:image|video|audio)\/|\/(?:zip|gzip|x-7z-compressed)$/;
  const DEFAULT_SPILL_BYTES = 32 * 1024 * 1024;
  class ZipSink {
    constructor(options = {}) {
      __publicField(this, "zip");
      __publicField(this, "spillBytes");
      __publicField(this, "parts", []);
      __publicField(this, "chunks", []);
      __publicField(this, "chunkBytes", 0);
      __publicField(this, "error", null);
      __publicField(this, "finished");
      __publicField(this, "resolveFinished");
      this.spillBytes = options.spillBytes ?? DEFAULT_SPILL_BYTES;
      this.finished = new Promise((resolve) => {
        this.resolveFinished = resolve;
      });
      this.zip = new Zip((err2, data, final) => {
        if (err2) {
          this.error = err2;
          this.resolveFinished();
          return;
        }
        if (data.length) {
          this.chunks.push(data);
          this.chunkBytes += data.length;
          if (this.chunkBytes >= this.spillBytes) this.spill();
        }
        if (final) this.resolveFinished();
      });
    }
    spill() {
      if (!this.chunkBytes) return;
      this.parts.push(new Blob(this.chunks));
      this.chunks = [];
      this.chunkBytes = 0;
    }
    /** Adds one file; its bytes are compressed (or stored) immediately. */
    add(file) {
      if (this.error) throw this.error;
      const bytes = typeof file.content === "string" ? strToU8(file.content) : file.content;
      const entry = STORED_MIME.test(file.mimeType) ? new ZipPassThrough(file.path) : new ZipDeflate(file.path, { level: 6 });
      this.zip.add(entry);
      entry.push(bytes, true);
    }
    /** Finalizes the archive and returns it as a single Blob. */
    async finish() {
      this.zip.end();
      await this.finished;
      if (this.error) throw this.error;
      this.spill();
      return new Blob(this.parts, { type: "application/zip" });
    }
  }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  function describeProgress(p) {
    var _a2;
    switch (p.phase) {
      case "list":
        return `Listing conversations… (${p.total})`;
      case "fetch":
        return `Fetching ${p.completed + 1}/${p.total}: ${((_a2 = p.meta) == null ? void 0 : _a2.title) ?? ""}`;
      case "attachments":
        return `Downloading files ${p.completed + 1}/${p.total}…`;
      case "export":
        return `Exporting ${p.completed}/${p.total}…`;
      case "done":
        return `Done — ${p.completed} conversations.`;
    }
  }

  const PLATFORM_NB = "notebook";
  const NOTEBOOK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RPC_NB_LIST = "wXbhsf";
  const RPC_NB_GET = "rLM1Ne";
  const RPC_NB_LAST = "hPTbtc";
  const RPC_NB_TURNS = "khqZz";
  const NB_TURN_LIMIT = 200;
  function notebookHost() {
    if (typeof location === "undefined") return "";
    return /(^|\.)notebook\.google\.com$/.test(location.hostname) || /(^|\.)notebooklm\.google\.com$/.test(location.hostname);
  }
  function pageNotebookId() {
    if (typeof location === "undefined") return "";
    const match = location.pathname.match(/\/notebook\/([0-9a-f-]{36})/i);
    return match ? match[1] : "";
  }
  function collectNotebookRows(payload) {
    const rows = [];
    const seen = new Set();
    const visit = (node, depth) => {
      if (!Array.isArray(node) || depth > 5) return;
      const id = asString(at(node, 2));
      const title = asString(at(node, 0));
      if (id && NOTEBOOK_ID_RE.test(id) && title && !NOTEBOOK_ID_RE.test(title)) {
        if (!seen.has(id)) {
          seen.add(id);
          rows.push({ id, title: title.replace(/^thought\n/, "").trim() });
        }
        return;
      }
      for (const child of node) visit(child, depth + 1);
    };
    visit(payload, 0);
    return rows;
  }
  function firstUuid(payload, skip) {
    let found = "";
    const visit = (node, depth) => {
      if (found || depth > 6) return;
      if (typeof node === "string" && NOTEBOOK_ID_RE.test(node) && node !== skip) {
        found = node;
        return;
      }
      if (!Array.isArray(node)) return;
      for (const child of node) visit(child, depth + 1);
    };
    visit(payload, 0);
    return found;
  }
  function collectTurns(payload) {
    const turns = [];
    const visit = (node, depth) => {
      if (!Array.isArray(node) || depth > 6) return;
      const role = at(node, 2);
      const question = at(node, 3);
      const answer = at(node, 4);
      if ((role === 1 && typeof question === "string") || (role === 2 && Array.isArray(answer))) {
        turns.push(node);
        return;
      }
      for (const child of node) if (Array.isArray(child)) visit(child, depth + 1);
    };
    visit(payload, 0);
    return turns;
  }
  function answerText(block) {
    const direct = asString(at(at(block, 0), 0));
    if (direct) return direct;
    let found = "";
    const visit = (node, depth) => {
      if (found || depth > 5) return;
      if (typeof node === "string" && node.trim().length > 1 && !NOTEBOOK_ID_RE.test(node)) {
        found = node;
        return;
      }
      if (!Array.isArray(node)) return;
      for (const child of node) visit(child, depth + 1);
    };
    visit(block, 0);
    return found;
  }
  class NotebookClient {
    constructor(options = {}) {
      __publicField(this, "fetchImpl");
      __publicField(this, "explicitAt");
      __publicField(this, "explicitBl");
      __publicField(this, "explicitSid");
      __publicField(this, "reqId");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
      this.explicitAt = options.atToken;
      this.explicitBl = options.blVersion;
      this.explicitSid = options.fSid;
      this.reqId = Math.floor(Math.random() * 9e4) + 1e4;
    }
    get wiz() {
      return PAGE.WIZ_global_data ?? {};
    }
    resolveAt() {
      const token = this.explicitAt ?? this.wiz.SNlM0e;
      if (!token) {
        throw new Error("Notebook `at` token not found. Open a logged-in notebook.google.com page.");
      }
      return token;
    }
    async call(rpcid, innerPayload, sourcePath) {
      const origin = typeof location !== "undefined" ? location.origin : "https://notebook.google.com";
      const url = new URL(`${origin}/_/LabsTailwindUi/data/batchexecute`);
      url.searchParams.set("rpcids", rpcid);
      url.searchParams.set("source-path", sourcePath || "/");
      const bl = this.explicitBl ?? this.wiz.cfb2h;
      const sid = this.explicitSid ?? this.wiz.FdrFJe;
      if (bl) url.searchParams.set("bl", bl);
      if (sid) url.searchParams.set("f.sid", sid);
      url.searchParams.set("hl", "en");
      url.searchParams.set("_reqid", String(this.reqId += 1e5));
      url.searchParams.set("rt", "c");
      if (typeof location !== "undefined") {
        const authuser = new URLSearchParams(location.search).get("authuser");
        if (authuser) url.searchParams.set("authuser", authuser);
      }
      const envelope = [[[rpcid, JSON.stringify(innerPayload), null, "generic"]]];
      const body = `f.req=${encodeURIComponent(JSON.stringify(envelope))}&at=${encodeURIComponent(this.resolveAt())}&`;
      const response = await this.fetchImpl(url.toString(), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body
      });
      if (!response.ok) {
        throw new Error(`Notebook ${rpcid} failed: ${response.status} ${response.statusText}`);
      }
      return extractRpcPayload(await response.text(), rpcid);
    }
    listNotebooks() {
      return this.call(RPC_NB_LIST, [null, 1, null, [2]], "/");
    }
    getNotebook(id) {
      return this.call(RPC_NB_GET, [id, null, [2], null, 0], `/notebook/${id}`);
    }
    lastConversation(id) {
      return this.call(RPC_NB_LAST, [[], null, id, 1], `/notebook/${id}`);
    }
    conversationTurns(notebookId, conversationId) {
      return this.call(RPC_NB_TURNS, [[], null, null, conversationId, NB_TURN_LIMIT], `/notebook/${notebookId}`);
    }
  }
  class NotebookAdapter {
    constructor(options = {}) {
      __publicField(this, "platform", PLATFORM_NB);
      __publicField(this, "client");
      __publicField(this, "titles", new Map());
      this.client = new NotebookClient(options);
    }
    detect() {
      return notebookHost();
    }
    async *listConversations() {
      const seen = new Set();
      const current = pageNotebookId();
      if (current) {
        let title = current;
        try {
          const detail = await this.client.getNotebook(current);
          const row = collectNotebookRows(detail)[0];
          if (row && row.title) title = row.title;
        } catch (error) {
          console.warn("[ai-chat-exporter] notebook title lookup failed", error);
        }
        this.titles.set(current, title);
        seen.add(current);
        yield { id: current, platform: PLATFORM_NB, title };
      }
      try {
        const payload = await this.client.listNotebooks();
        for (const row of collectNotebookRows(payload)) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          this.titles.set(row.id, row.title);
          yield { id: row.id, platform: PLATFORM_NB, title: row.title };
        }
      } catch (error) {
        if (!seen.size) throw error;
        console.warn("[ai-chat-exporter] notebook list failed; exporting the open notebook only", error);
      }
    }
    async fetchConversation(id) {
      const title = this.titles.get(id) || id;
      let conversationId = "";
      let lastConversationPayload = null;
      let turnsPayload = null;
      try {
        lastConversationPayload = await this.client.lastConversation(id);
        conversationId = firstUuid(lastConversationPayload, id);
      } catch (error) {
        console.warn("[ai-chat-exporter] notebook conversation id failed", error);
      }
      const messages = [];
      if (conversationId) {
        turnsPayload = await this.client.conversationTurns(id, conversationId);
        const turns = collectTurns(turnsPayload).reverse();
        let n = 0;
        for (const turn of turns) {
          const role = at(turn, 2);
          const text = role === 1 ? asString(at(turn, 3)) || "" : answerText(at(turn, 4));
          if (!text) continue;
          n += 1;
          messages.push({
            id: `${conversationId}-${n}`,
            role: role === 1 ? "user" : "assistant",
            content: [{ type: "text", text }]
          });
        }
      }
      if (!messages.length) {
        messages.push({
          id: `${id}-empty`,
          role: "system",
          content: [{ type: "text", text: "No notebook chat turns were returned. Sources and Studio artifacts are not included in this export." }]
        });
      }
      const conversation = {
        schemaVersion: "1",
        id,
        platform: PLATFORM_NB,
        title,
        messages,
        sourceUrl: `https://notebook.google.com/notebook/${id}`
      };
      return debugConversation(this, id, conversation, turnsPayload ? collectTurns(turnsPayload) : [], {
        lastConversation: lastConversationPayload,
        conversationTurns: turnsPayload
      });
    }
  }

  // Report only: image-like links anywhere in a site's raw data, with their paths.
  function findImageCandidates(root) {
    const found = new Map(), seen = new Set();
    const imageKey = /image|img|thumb|photo|picture/i;
    const imageExt = /\.(png|jpe?g|gif|webp|avif|svg|bmp)([?#]|$)/i;
    const imageHost = /^https?:\/\/(images?|img)[0-9-]*\.|^https?:\/\/[^/]*googleusercontent\.com\//i;
    const add = (url, path) => {
      if (!found.has(url)) {
        if (found.size >= 2000) return;
        found.set(url, { url, paths: [] });
      }
      const paths = found.get(url).paths;
      if (paths.length < 5 && !paths.includes(path)) paths.push(path);
    };
    const walk = (node, path, key, depth) => {
      if (typeof node === "string") {
        const keyed = imageKey.test(key);
        for (const match of node.match(/https?:\/\/[^\s"'<>\\)\]]+/g) ?? []) {
          if (keyed || imageExt.test(match) || imageHost.test(match)) add(match, path);
        }
        if (!/^https?:/i.test(node) && !/\s/.test(node) && node.includes("/") && imageExt.test(node)) add(node, path);
        return;
      }
      if (!node || typeof node !== "object" || depth > 40 || seen.has(node)) return;
      seen.add(node);
      for (const [childKey, child] of Object.entries(node)) {
        walk(child, Array.isArray(node) ? `${path}[${childKey}]` : `${path}.${childKey}`, Array.isArray(node) ? key : childKey, depth + 1);
      }
    };
    walk(root, "$", "", 0);
    return [...found.values()];
  }
  function debugConversation(adapter, id, conversation, rawMessages, rawConversation) {
    const options = adapter.debugOptions ?? {};
    if (options.imageDiscovery || options.aggressiveImages) conversation._imageCandidates = findImageCandidates({ conversation: rawConversation, messages: rawMessages });
    if (options.aggressiveImages) conversation.aggressiveImages = true;
    if (options.rawMessages) conversation._rawMessages = rawMessages;
    if (options.rawConversation) conversation._rawConversation = rawConversation;
    if (options.console) {
      console.debug(`[ai-chat-exporter][debug][${adapter.platform}] ${id}`, {
        rawMessages,
        rawConversation,
        exportedConversation: conversation,
        imageDiscovery: conversation.imageDiscovery || null
      });
    }
    return conversation;
  }

  class WebPageAdapter {
    constructor() {
      this.isGeneric = true;
      this.platform = `web-${String(location.hostname || "page").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "page"}`;
    }
    async *listConversations() {
      yield { id: location.href, title: document.title || location.hostname, updatedAt: new Date().toISOString() };
    }
    async fetchConversation(id) {
      if (id !== location.href) throw new Error("The page changed during image export. Please reopen the exporter.");
      return {
        schemaVersion: "1",
        id,
        platform: this.platform,
        title: document.title || location.hostname || "Web page",
        messages: [],
        sourceUrl: location.href,
        updatedAt: new Date().toISOString()
      };
    }
  }
  function resolveAdapter() {
    const adapters = [
    new ClaudeAdapter(),
      new NotebookAdapter(),
      new KimiAdapter(),
      new GeminiAdapter(),
      new GrokAdapter(),
      new DeepSeekAdapter(),
      new ChatGPTAdapter()
    ];
    return adapters.find((adapter) => adapter.detect()) ?? new WebPageAdapter();
  }
  async function runExport(adapter, setStatus, choices, hooks) {
    filenameAccountPrefix = slugifyAccount(choices.accountLabel || "");
    writeDataImageText = Boolean(choices.dataImageText);
    tocHead = tocLength(choices.tocHead);
    tocTail = tocLength(choices.tocTail);
    adapter.claudeOptions = {
      thinking: choices.claudeThinking !== false,
      response: choices.claudeResponse !== false,
      commandLog: choices.claudeCommandLog !== false
    };
    adapter.debugOptions = {
      rawMessages: Boolean(choices.debugRawMessages),
      rawConversation: Boolean(choices.debugRawConversation),
      console: Boolean(choices.debugConsole),
      imageDiscovery: Boolean(choices.debugImageDiscovery),
      aggressiveImages: Boolean(choices.aggressiveImages)
    };
    const sink = new ZipSink();
    const { conversations, failed, attachmentsSaved, attachmentsSkipped } = await exportConversations({
      adapter,
      exporters: [markdownExporter(Number(choices.gtz)), jsonExporter()],
      range: choices.range,
      ids: choices.ids,
      includeAttachments: choices.includeAttachments,
      includeImages: choices.includeImages,
      includeExternalImages: choices.includeExternalImages,
      imageDiscoveryDebug: Boolean(choices.debugImageDiscovery),
      throttleMs: 500,
      onFile: (file) => sink.add(file),
      onProgress: (p) => {
        var _a2;
        setStatus(describeProgress(p));
        (_a2 = hooks == null ? void 0 : hooks.onProgress) == null ? void 0 : _a2.call(hooks, p);
      },
      onError: (id, error) => {
        var _a2;
        console.error("[ai-chat-exporter] failed", id, error);
        (_a2 = hooks == null ? void 0 : hooks.onError) == null ? void 0 : _a2.call(hooks, id, error);
      }
    });
    if (!conversations.length) {
      setStatus("No conversations exported.");
      return;
    }
    const zip = await sink.finish();
    const who = filenameAccountPrefix ? `${filenameAccountPrefix}-` : "";
      //const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");  --- this is the UTC time
const firstTitle = slugify(
  (conversations[0] && conversations[0].title) || conversations[0].id || "untitled",
  "untitled"
).slice(0, 90);

const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
download(
  zip,
  `${who}${adapter.platform}-export-${stamp}-${firstTitle}--etc.zip`
);
    //download(zip, `${who}${adapter.platform}-export-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.zip`);
    const bits = [`Saved ${conversations.length} conversations`];
    if (attachmentsSaved) bits.push(`+${attachmentsSaved} files`);
    if (attachmentsSkipped) bits.push(`${attachmentsSkipped} files skipped`);
    if (failed.length) bits.push(`${failed.length} failed`);
    setStatus(`${bits[0]}${bits.length > 1 ? ` (${bits.slice(1).join(", ")})` : ""}.`);
  }
  const countCache = /* @__PURE__ */ new Map();
  async function countConversations(adapter, onTick) {
    const cached = countCache.get(adapter.platform);
    if (cached !== void 0) {
      onTick(cached);
      return cached;
    }
    let n = 0;
    for await (const _meta of adapter.listConversations()) {
      n += 1;
      onTick(n);
    }
    countCache.set(adapter.platform, n);
    return n;
  }
  async function listRange(adapter, range, onTick) {
    const from = Math.max(1, Math.floor(range.from ?? 1));
    const to = Math.floor(range.to ?? Infinity);
    const metas = [];
    let position = 0;
    for await (const meta of adapter.listConversations()) {
      position += 1;
      if (position < from) continue;
      metas.push(meta);
      onTick == null ? void 0 : onTick(metas.length);
      if (position >= to) break;
    }
    return metas;
  }
  const dialogPanelStyle = {
    background: "#fff",
    color: "#111",
    // Host pages (e.g. Gemini dark mode) set `color-scheme: dark`, which
    // flips UA defaults for form controls — buttons/inputs without explicit
    // colors would render white-on-white. Pin the dialog to light.
    colorScheme: "light",
    borderRadius: "12px",
    padding: "20px",
    fontSize: "13px",
    fontFamily: "system-ui, sans-serif",
    boxShadow: "0 8px 30px rgba(0,0,0,.35)"
  };
  function styleOverlay(overlay) {
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483646",
      background: "rgba(0,0,0,.4)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center"
    });
  }
  function el(tag, styles, attrs) {
    const node = document.createElement(tag);
    if (styles) Object.assign(node.style, styles);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "text") node.textContent = value;
        else node.setAttribute(key, value);
      }
    }
    return node;
  }
  function ghostBtn(label) {
    const b = el("button", {
      padding: "7px 14px",
      borderRadius: "8px",
      border: "1px solid #ccc",
      background: "#fff",
      color: "#111",
      cursor: "pointer"
    });
    b.type = "button";
    b.textContent = label;
    return b;
  }
  function primaryBtn(label) {
    const b = el("button", {
      padding: "7px 14px",
      borderRadius: "8px",
      border: "none",
      background: "#111",
      color: "#fff",
      cursor: "pointer"
    });
    b.type = "button";
    b.textContent = label;
    return b;
  }
  function fieldInput(role, extra = {}) {
    const input = el("input", {
      width: "0",
      flex: "1",
      padding: "6px 8px",
      border: "1px solid #ccc",
      borderRadius: "6px",
      background: "#fff",
      color: "#111"
    }, { "data-role": role, ...extra });
    return input;
  }
  function openAccountFinder() {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      styleOverlay(overlay);
      const panel = document.createElement("div");
      Object.assign(panel.style, { ...dialogPanelStyle, width: "min(920px, calc(100vw - 24px))", maxHeight: "min(88vh, 820px)", overflow: "auto" });
      panel.append(el("div", { fontSize: "15px", fontWeight: "600", marginBottom: "4px" }, { text: "Find account" }));
      panel.append(el("div", { color: "#666", marginBottom: "10px" }, { text: "Test only. A click copies that label back to the export prefix. It does not export." }));
      const split = el("div", { display: "flex", gap: "12px", alignItems: "stretch" });
      const left = el("div", { flex: "1", minWidth: "240px" });
      const right = el("div", { flex: "1.2", minWidth: "280px", background: "#f6f6f6", borderRadius: "8px", padding: "8px", maxHeight: "320px", overflow: "auto" });
      right.append(el("div", { color: "#666", fontSize: "12px" }, { text: "Results show here." }));
      const checks = new Map();
      for (const probe of ACCOUNT_PROBES) {
        const label = el("label", { display: "flex", gap: "8px", alignItems: "flex-start", marginBottom: "6px", cursor: "pointer", color: "#111" });
        const box = visibleCheckbox(probe.id === "corner-account");
        label.append(box, el("span", void 0, { text: probe.label }));
        left.append(label);
        checks.set(probe.id, box);
      }
      const tryBtn = ghostBtn("Try checked");
      tryBtn.style.padding = "4px 10px";
      tryBtn.style.fontSize = "12px";
      left.append(tryBtn);
      split.append(left, right);
      panel.append(split);
      const picked = el("div", { marginTop: "10px", color: "#111" }, { text: "Picked: (none)" });
      panel.append(picked);
      const actions = el("div", { display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "12px" });
      const closeBtn = ghostBtn("Close");
      const useBtn = primaryBtn("Use picked");
      useBtn.disabled = true;
      actions.append(closeBtn, useBtn);
      panel.append(actions);
      overlay.appendChild(panel);
      document.body.appendChild(overlay);
      let chosen = "";
      const close = (value) => {
        overlay.remove();
        resolve(value);
      };
      closeBtn.addEventListener("click", () => close(null));
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) close(null);
      });
      useBtn.addEventListener("click", () => close(chosen));
      const resultBoxes = [];
      const fillFrom = (raw, sourceBox) => {
        chosen = raw || "";
        picked.textContent = chosen ? `Picked: ${chosen}` : "Picked: (none)";
        useBtn.disabled = !chosen;
        for (const box of resultBoxes) box.checked = box === sourceBox;
      };
      tryBtn.addEventListener("click", async () => {
        const selected = ACCOUNT_PROBES.filter((probe) => checks.get(probe.id).checked);
        right.replaceChildren();
        resultBoxes.length = 0;
        if (!selected.length) {
          right.append(el("div", { color: "#c00", fontSize: "12px" }, { text: "Check at least one method." }));
          return;
        }
        tryBtn.disabled = true;
        for (const probe of selected) {
          right.append(el("div", { fontSize: "12px", fontWeight: "600", margin: "6px 0 4px" }, { text: probe.label }));
          try {
            const result = await probe.run();
            const candidates = (result.candidates && result.candidates.length) ? result.candidates : (result.label ? [{ label: result.label, detail: result.detail || "" }] : []);
            if (!candidates.length) {
              right.append(el("div", { color: "#888", fontSize: "12px", marginBottom: "6px" }, { text: result.detail || "no label" }));
              continue;
            }
            for (const candidate of candidates) {
              const row = el("label", { display: "flex", gap: "8px", alignItems: "flex-start", padding: "4px", borderRadius: "6px", cursor: "pointer", background: "#fff", marginBottom: "4px" });
              const box = visibleCheckbox(false);
              resultBoxes.push(box);
              const text = el("span", { fontSize: "12px", wordBreak: "break-word" });
              text.append(document.createTextNode(candidate.label));
              if (candidate.detail) text.append(el("div", { color: "#777" }, { text: candidate.detail }));
              row.append(box, text);
              const choose = () => fillFrom(candidate.label, box);
              box.addEventListener("change", choose);
              row.addEventListener("click", (event) => {
                if (event.target === box) return;
                box.checked = true;
                choose();
              });
              right.append(row);
            }
          } catch (error) {
            right.append(el("div", { color: "#c00", fontSize: "12px" }, { text: error && error.message ? error.message : String(error) }));
          }
        }
        tryBtn.disabled = false;
      });
    });
  }
  function askChoices(adapter) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      styleOverlay(overlay);
      const panel = document.createElement("div");
      Object.assign(panel.style, { ...dialogPanelStyle, width: "min(920px, calc(100vw - 24px))", maxHeight: "min(88vh, 820px)", overflow: "auto" });
      const title = el("div", { fontSize: "15px", fontWeight: "600", marginBottom: "8px" }, { text: adapter.isGeneric ? "Export images from this page" : "Export conversations" });
      const hint = el("div", { color: "#666", marginBottom: "12px" }, {
        text: adapter.isGeneric ? "Scans image elements, lazy sources, links, CSS backgrounds and image metadata on the current page." : "Range is 1-based and inclusive. Leave “to” empty to export to the end."
      });
      const rangeRow = el("div", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "16px" });
      const fromInput = fieldInput("from", { type: "number", min: "1", step: "1", value: "1" });
      const toInput = fieldInput("to", { type: "number", min: "1", step: "1", placeholder: "end" });
      rangeRow.append(fromInput, el("span", void 0, { text: "–" }), toInput);
      const errorBox = el("div", { color: "#c00", marginBottom: "8px", display: "none" });
      const imageLabel = el("label", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px", cursor: "pointer" });
      const imagesInput = visibleCheckbox(true);
      imagesInput.style.setProperty("margin", "0", "important");
      imageLabel.append(imagesInput, el("span", void 0, { text: "Include images" }));
      const externalImagesLabel = el("label", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px", cursor: "pointer" });
      const externalImagesInput = visibleCheckbox(true);
      externalImagesInput.style.setProperty("margin", "0", "important");
      externalImagesLabel.append(externalImagesInput, el("span", void 0, { text: "Download external images (message links + current page images)" }));
      const attachLabel = el("label", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "12px", cursor: "pointer" });
      const attachmentsInput = visibleCheckbox(false);
      attachmentsInput.style.setProperty("margin", "0", "important");
      attachLabel.append(attachmentsInput, el("span", void 0, { text: "Include attachments (other files)" }));
      const debugBox = el("div", { border: "1px solid #ddd", borderRadius: "8px", padding: "8px 10px", marginBottom: "12px", background: "#fafafa" });
      debugBox.append(el("div", { fontWeight: "600", marginBottom: "6px" }, { text: `Debug — ${adapter.platform} (choose any)` }));
      const debugRawMessagesInput = visibleCheckbox(false);
      const debugRawConversationInput = visibleCheckbox(false);
      const debugConsoleInput = visibleCheckbox(false);
      const debugImageDiscoveryInput = visibleCheckbox(true);
      const aggressiveImagesInput = visibleCheckbox(false);
      const dataImageTextInput = visibleCheckbox(false);
      const tocRow = el("div", { display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" });
      const [tocHeadInput, tocTailInput] = [["tocHead", "TOC head chars"], ["tocTail", "TOC tail chars"]].map(([key, text]) => {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.value = String(tocLength(GM_getValue(`number:${key}`, 150)));
        Object.assign(input.style, { width: "80px", padding: "3px 6px", border: "1px solid #ccc", borderRadius: "6px", background: "#fff", color: "#111" });
        input.addEventListener("input", () => GM_setValue(`number:${key}`, tocLength(input.value)));
        const label = el("label", { display: "flex", gap: "6px", alignItems: "center" });
        label.append(el("span", void 0, { text }), input);
        tocRow.append(label);
        return input;
      });
      const claudeThinkingInput = visibleCheckbox(true);
      const claudeResponseInput = visibleCheckbox(true);
      const claudeCommandLogInput = visibleCheckbox(true);
      // Remember the option checkboxes between runs.
      for (const [name, box] of Object.entries({ images: imagesInput, externalImages: externalImagesInput, attachments: attachmentsInput, debugRawMessages: debugRawMessagesInput, debugRawConversation: debugRawConversationInput, debugConsole: debugConsoleInput, debugImageDiscovery: debugImageDiscoveryInput, aggressiveImages: aggressiveImagesInput, dataImageText: dataImageTextInput, claudeThinking: claudeThinkingInput, claudeResponse: claudeResponseInput, claudeCommandLog: claudeCommandLogInput })) {
        const key = `checkbox:${name}`;
        box.checked = Boolean(GM_getValue(key, box.checked));
        box.addEventListener("change", () => GM_setValue(key, box.checked));
      }
      const debugRows = [
        [dataImageTextInput, "Write embedded image data as text (data: URLs in Original URL / Original link)"],
        [aggressiveImagesInput, "Aggressive image fetch: download every image link in raw data (needs Download external images)"],
        [debugRawMessagesInput, "Raw message / tool history in JSON (_rawMessages)"],
        [debugRawConversationInput, "Full raw conversation response in JSON (_rawConversation; larger)"],
        [debugConsoleInput, "Log raw responses to the browser console"],
        [debugImageDiscoveryInput, "Image discovery diagnostics (source links, DOM location, errors)"]
      ];
      for (const [input, text] of debugRows) {
        input.style.setProperty("margin", "0", "important");
        const label = el("label", { display: "flex", gap: "8px", alignItems: "flex-start", marginBottom: "5px", cursor: "pointer" });
        label.append(input, el("span", void 0, { text }));
        debugBox.append(label);
      }
      debugBox.append(el("div", { color: "#666", fontSize: "12px" }, {
        text: "Raw API dumps are optional. Image diagnostics record discovered image URLs, nearby source links, DOM locations and download errors; review signed URLs and page content before sharing."
      }));
      const countRow = el("div", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "16px" });
      const totalLabel = el("span", { color: "#666" }, { text: "Total: unknown" });
      const countButton = el("button", {
        padding: "3px 10px",
        borderRadius: "6px",
        border: "1px solid #ccc",
        background: "#fff",
        color: "#333",
        cursor: "pointer",
        fontSize: "12px"
      });
      countButton.type = "button";
      countButton.textContent = "Load count";
      countRow.append(totalLabel, countButton);
      const NAMES_KEY = "ai-chat-exporter-known-names";
      const namesBox = el("div", { marginBottom: "10px" });
      namesBox.append(el("div", { fontWeight: "600", marginBottom: "4px" }, { text: "Known names" }));
      namesBox.append(el("div", { color: "#666", marginBottom: "6px" }, { text: "One rule per line, saved in Tampermonkey and shared across sites. Use name 1, name2 : prefix. If the page contains any of the names, the prefix is copied below. With no colon, the first name is the prefix." }));
      const namesInput = document.createElement("textarea");
      Object.assign(namesInput.style, {
        width: "100%",
        minHeight: "88px",
        boxSizing: "border-box",
        padding: "6px 8px",
        border: "1px solid #ccc",
        borderRadius: "6px",
        background: "#fff",
        color: "#111",
        font: "13px system-ui, sans-serif",
        resize: "vertical"
      });
      namesInput.value = loadNames(NAMES_KEY);
      namesBox.append(namesInput);
      const detectLabel = el("div", { color: "#666", marginTop: "4px" }, { text: "Page match: not checked" });
      namesBox.append(detectLabel);
      const prefixRow = el("div", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" });
      const prefixInput = fieldInput("account", { type: "text", placeholder: "gmail or account name" });
      const findBtn = ghostBtn("Find account");
      findBtn.style.padding = "4px 10px";
      prefixRow.append(prefixInput, findBtn);
      const prefixLabel = el("div", { color: "#111", marginBottom: "12px" }, { text: "Filename prefix: (none)" });
      const gtzRow = el("div", { display: "flex", gap: "8px", alignItems: "center", marginBottom: "12px" });
      const gtzInput = fieldInput("gtz", { type: "text", value: "+8", placeholder: "+8" });
      gtzInput.style.width = "88px";
      gtzInput.style.flex = "0 0 88px";
      gtzRow.append(el("span", { minWidth: "36px", fontWeight: "600" }, { text: "GTZ" }), gtzInput);
      let accountLabel = "";
      const applyLabel = (raw) => {
        accountLabel = slugifyAccount(raw);
        prefixLabel.textContent = accountLabel ? `Filename prefix: ${accountLabel}-` : "Filename prefix: (none)";
      };
      const pageHaystack = () => {
        const parts = [];
        const walk = (node) => {
          if (!node || node === overlay || overlay.contains(node)) return;
          if (node.nodeType === 3) {
            parts.push(node.nodeValue || "");
            return;
          }
          if (node.nodeType !== 1) return;
          const tag = node.tagName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
          if (node.shadowRoot) walk(node.shadowRoot);
          for (const child of node.childNodes) walk(child);
        };
        walk(document.body);
        return parts.join(" ").toLowerCase();
      };
      const parseNameRule = (line) => {
        const splitAt = line.indexOf(":");
        const left = splitAt < 0 ? line : line.slice(0, splitAt);
        // Names are separated by commas; spaces inside a name are kept.
        const needles = left.split(",")
          .map((s) => s.trim().replace(/^"(.*)"$/, "$1").trim())
          .filter((s) => s.length >= 2);
        if (!needles.length) return null;
        const prefix = splitAt < 0 ? "" : line.slice(splitAt + 1).trim();
        return { needles, prefix: prefix || needles[0] };
      };
      const detectKnownName = () => {
        GM_setValue(NAMES_KEY, namesInput.value);
        const rules = namesInput.value.split(/\n/).map((line) => line.trim()).filter(Boolean).map(parseNameRule).filter(Boolean);
        const hay = pageHaystack();
        let found;
        for (const rule of rules) {
          const needle = rule.needles.find((n) => hay.includes(n.toLowerCase()));
          if (needle) { found = { needle, prefix: rule.prefix }; break; }
        }
        if (found) {
          prefixInput.value = found.prefix;
          applyLabel(found.prefix);
          detectLabel.textContent = `Page match: ${found.needle} -> ${found.prefix}`;
          detectLabel.style.color = "#0a7";
        } else {
          detectLabel.textContent = rules.length ? "Page match: none of these names are on the page" : "Page match: add Name : prefix";
          detectLabel.style.color = "#666";
        }
      };
      namesInput.addEventListener("input", detectKnownName);
      prefixInput.addEventListener("input", () => applyLabel(prefixInput.value));
      findBtn.addEventListener("click", async () => {
        const found = await openAccountFinder();
        if (!found) return;
        prefixInput.value = found;
        applyLabel(found);
      });
      const actions = el("div", { display: "flex", gap: "8px", justifyContent: "flex-end" });
      const cancelBtn = ghostBtn("Cancel");
      const okBtn = primaryBtn("Next");
      actions.append(cancelBtn, okBtn);
      const claudeBox = el("div", { display: adapter.platform === PLATFORM_CLAUDE ? "flex" : "none", gap: "16px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" });
      claudeBox.append(el("span", { fontWeight: "600" }, { text: "Claude content" }));
      for (const [input, text] of [[claudeThinkingInput, "Thinking"], [claudeResponseInput, "Response"], [claudeCommandLogInput, "Command log"]]) {
        input.style.setProperty("margin", "0", "important");
        const label = el("label", { display: "flex", gap: "6px", alignItems: "center", cursor: "pointer" });
        label.append(input, el("span", void 0, { text }));
        claudeBox.append(label);
      }
      panel.append(title, hint, rangeRow, errorBox, imageLabel, externalImagesLabel, attachLabel, claudeBox, tocRow, debugBox, countRow, namesBox, prefixRow, prefixLabel, gtzRow, actions);
      overlay.appendChild(panel);
      countButton.addEventListener("click", async () => {
        countButton.disabled = true;
        countButton.textContent = "Counting…";
        try {
          const total = await countConversations(adapter, (n) => {
            totalLabel.textContent = `Total: ${n}…`;
          });
          totalLabel.textContent = `Total: ${total}`;
          toInput.placeholder = String(total);
          countButton.remove();
        } catch (error) {
          console.error("[ai-chat-exporter] count failed", error);
          totalLabel.textContent = "Total: failed — see console";
          countButton.disabled = false;
          countButton.textContent = "Retry";
        }
      });
      const close = (result) => {
        overlay.remove();
        resolve(result);
      };
      const submit = () => {
        const from = Number.parseInt(fromInput.value, 10);
        const to = toInput.value.trim() === "" ? void 0 : Number.parseInt(toInput.value, 10);
        if (!Number.isInteger(from) || from < 1 || to !== void 0 && (!Number.isInteger(to) || to < from)) {
          errorBox.textContent = "Invalid range: “from” must be ≥ 1 and “to” must be ≥ “from”.";
          errorBox.style.display = "block";
          return;
        }
        const gtz = Number.parseFloat(String(gtzInput.value).trim());
        close({
          range: { from, to },
          includeImages: imagesInput.checked,
          includeExternalImages: externalImagesInput.checked,
          includeAttachments: attachmentsInput.checked,
          claudeThinking: claudeThinkingInput.checked,
          claudeResponse: claudeResponseInput.checked,
          claudeCommandLog: claudeCommandLogInput.checked,
          debugRawMessages: debugRawMessagesInput.checked,
          debugRawConversation: debugRawConversationInput.checked,
          debugConsole: debugConsoleInput.checked,
          debugImageDiscovery: debugImageDiscoveryInput.checked,
          aggressiveImages: aggressiveImagesInput.checked,
          dataImageText: dataImageTextInput.checked,
          tocHead: tocHeadInput.value,
          tocTail: tocTailInput.value,
          accountLabel: slugifyAccount(prefixInput.value),
          gtz: Number.isFinite(gtz) ? gtz : 8
        });
      };
      okBtn.addEventListener("click", submit);
      cancelBtn.addEventListener("click", () => close(null));
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) close(null);
      });
      panel.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          const tag = event.target && event.target.tagName;
          if (tag === "TEXTAREA" || tag === "INPUT") return;
          submit();
        }
        if (event.key === "Escape") close(null);
      });
      document.body.appendChild(overlay);
      detectKnownName();
      fromInput.focus();
    });
  }
  function statusLabel(status) {
    switch (status) {
      case "pending":
        return "";
      case "fetching":
        return "fetching";
      case "attachments":
        return "files";
      case "exporting":
        return "exporting";
      case "done":
        return "done";
      case "failed":
        return "failed";
      case "skipped":
        return "skipped";
    }
  }
  function openSessionPicker(adapter, choices, setButtonStatus) {
    const overlay = document.createElement("div");
    styleOverlay(overlay);
    const panel = document.createElement("div");
    Object.assign(panel.style, {
      ...dialogPanelStyle,
      width: "min(520px, calc(100vw - 32px))",
      maxHeight: "min(80vh, 640px)",
      display: "flex",
      flexDirection: "column",
      gap: "10px"
    });
    const header = el("div", { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px" });
    const headerText = el("div");
    const title = el("div", { fontSize: "15px", fontWeight: "600" }, { text: adapter.isGeneric ? "Current page image export" : "Select sessions to export" });
    const subtitle = el("div", { color: "#666", marginTop: "4px" }, { text: adapter.isGeneric ? "Preparing current page…" : "Loading titles for range…" });
    headerText.append(title, subtitle);
    const closeBtn = ghostBtn("Close");
    closeBtn.style.padding = "4px 10px";
    header.append(headerText, closeBtn);
    const tools = el("div", { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" });
    const masterLabel = el("label", { display: "flex", gap: "6px", alignItems: "center", cursor: "pointer", fontSize: "12px" });
    const masterBox = visibleCheckbox(true);
    masterBox.style.setProperty("margin", "0", "important");
    masterLabel.append(masterBox, el("span", void 0, { text: "Select all" }));
    const allBtn = ghostBtn("Select all");
    const noneBtn = ghostBtn("Select none");
    allBtn.style.padding = noneBtn.style.padding = "4px 10px";
    allBtn.style.fontSize = noneBtn.style.fontSize = "12px";
    tools.append(masterLabel, allBtn, noneBtn);
    filenameAccountPrefix = slugifyAccount(choices.accountLabel || "");
    writeDataImageText = Boolean(choices.dataImageText);
    tocHead = tocLength(choices.tocHead);
    tocTail = tocLength(choices.tocTail);
    const prefixRow = el("div", { display: "flex", gap: "8px", alignItems: "center" });
    const prefixInput = fieldInput("prefix", { type: "text", placeholder: "account prefix (optional)" });
    prefixInput.value = filenameAccountPrefix;
    const applyPrefixBtn = ghostBtn("Apply prefix");
    applyPrefixBtn.style.padding = "4px 10px";
    applyPrefixBtn.style.fontSize = "12px";
    prefixRow.append(prefixInput, applyPrefixBtn);
    const listEl = el("div", {
      overflow: "auto",
      border: "1px solid #e5e5e5",
      borderRadius: "8px",
      padding: "6px",
      minHeight: "120px",
      maxHeight: "360px",
      background: "#fafafa"
    });
    const summary = el("div", { color: "#666", minHeight: "16px" });
    const footer = el("div", { display: "flex", gap: "8px", justifyContent: "flex-end" });
    const exportBtn = primaryBtn("Export selected");
    footer.append(exportBtn);
    panel.append(header, tools, prefixRow, listEl, summary, footer);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    const rows = /* @__PURE__ */ new Map();
    let metas = [];
    let exporting = false;
    const close = () => overlay.remove();
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay && !exporting) close();
    });
    const setRowStatus = (id, status) => {
      const row = rows.get(id);
      if (!row) return;
      row.statusEl.textContent = statusLabel(status);
      row.statusEl.style.color = status === "failed" ? "#c00" : status === "done" ? "#0a7" : "#666";
    };
    const selectedIds = () => [...rows.entries()].filter(([, r]) => r.checkbox.checked).map(([id]) => id);
    const syncMaster = () => {
      const boxes = [...rows.values()].map((row) => row.checkbox).filter((box) => !box.disabled);
      const checked = boxes.filter((box) => box.checked).length;
      masterBox.checked = boxes.length > 0 && checked === boxes.length;
      masterBox.indeterminate = checked > 0 && checked < boxes.length;
    };
    const setChecks = (value) => {
      for (const { checkbox } of rows.values()) {
        if (!checkbox.disabled) checkbox.checked = value;
      }
      syncMaster();
    };
    allBtn.addEventListener("click", () => setChecks(true));
    noneBtn.addEventListener("click", () => setChecks(false));
    masterBox.addEventListener("change", () => setChecks(masterBox.checked));
    const renderRows = (items) => {
      listEl.replaceChildren();
      rows.clear();
      items.forEach((meta, index) => {
        const row = document.createElement("label");
        Object.assign(row.style, {
          display: "flex",
          alignItems: "flex-start",
          gap: "8px",
          padding: "6px 8px",
          borderRadius: "6px",
          cursor: "pointer"
        });
        const checkbox = visibleCheckbox(true);
        const title2 = document.createElement("span");
        title2.style.flex = "1";
        title2.style.wordBreak = "break-word";
        const textWrap = document.createElement("span");
        textWrap.style.flex = "1";
        textWrap.style.wordBreak = "break-word";
        title2.textContent = `${index + 1}. ${meta.title || meta.id}`;
        const fileEl = document.createElement("div");
        fileEl.style.fontSize = "11px";
        fileEl.style.color = "#888";
        fileEl.style.marginTop = "2px";
        fileEl.textContent = proposedFileName(meta);
        textWrap.append(title2, fileEl);
        const statusEl = document.createElement("span");
        statusEl.style.fontSize = "11px";
        statusEl.style.color = "#666";
        statusEl.style.whiteSpace = "nowrap";
        checkbox.addEventListener("change", syncMaster);
        row.append(checkbox, textWrap, statusEl);
        listEl.appendChild(row);
        rows.set(meta.id, { checkbox, statusEl, fileEl });
      });
      syncMaster();
    };
    applyPrefixBtn.addEventListener("click", () => {
      filenameAccountPrefix = slugifyAccount(prefixInput.value);
      prefixInput.value = filenameAccountPrefix;
      choices.accountLabel = filenameAccountPrefix;
      for (const [id, row] of rows) {
        const meta = metas.find((item) => item.id === id);
        if (meta && row.fileEl) row.fileEl.textContent = proposedFileName(meta);
      }
    });
    exportBtn.addEventListener("click", async () => {
      const ids = selectedIds();
      if (!ids.length) {
        summary.textContent = "Select at least one session.";
        return;
      }
      exporting = true;
      exportBtn.disabled = true;
      allBtn.disabled = true;
      noneBtn.disabled = true;
      for (const [id, row] of rows) {
        row.checkbox.disabled = true;
        if (!row.checkbox.checked) setRowStatus(id, "skipped");
        else setRowStatus(id, "pending");
      }
      const selected = new Set(ids);
      try {
        await runExport(
          adapter,
          (text) => {
            setButtonStatus(text);
            summary.textContent = text;
          },
          { ...choices, ids, accountLabel: filenameAccountPrefix },
          {
            onProgress: (p) => {
              if (p.meta && selected.has(p.meta.id)) {
                if (p.phase === "fetch") setRowStatus(p.meta.id, "fetching");
                else if (p.phase === "attachments") setRowStatus(p.meta.id, "attachments");
                else if (p.phase === "export") setRowStatus(p.meta.id, "done");
              }
              if (p.phase === "done") {
                for (const id of selected) {
                  const row = rows.get(id);
                  if (row && row.statusEl.textContent !== "failed") setRowStatus(id, "done");
                }
              }
            },
            onError: (id) => setRowStatus(id, "failed")
          }
        );
      } catch (error) {
        console.error("[ai-chat-exporter]", error);
        summary.textContent = "Export failed — see console.";
      } finally {
        exporting = false;
        exportBtn.disabled = false;
      }
    });
    void (async () => {
      try {
        const from = choices.range.from ?? 1;
        const to = choices.range.to;
        subtitle.textContent = `Listing newest sessions ${from}${to ? `–${to}` : "+"}…`;
        metas = await listRange(adapter, choices.range, (n) => {
          subtitle.textContent = `Found ${n} session${n === 1 ? "" : "s"}…`;
        });
        if (!metas.length) {
          subtitle.textContent = "No sessions found in that range.";
          exportBtn.disabled = true;
          return;
        }
        subtitle.textContent = `${metas.length} session${metas.length === 1 ? "" : "s"} in range ${from}${to ? `–${to}` : "+"} (newest first). Uncheck any you do not want in the zip.`;
        renderRows(metas);
      } catch (error) {
        console.error("[ai-chat-exporter] list failed", error);
        subtitle.textContent = "Failed to list sessions — see console.";
        exportBtn.disabled = true;
      }
    })();
  }
  function mountButton() {
    const button = document.createElement("button");
    const initialAdapter = resolveAdapter();
    button.textContent = initialAdapter.isGeneric ? "Export page images" : "Export all chats";
    button.setAttribute("data-ai-chat-exporter-ui", "1");
    Object.assign(button.style, {
      position: "fixed",
      right: "20px",
      bottom: "20px",
      zIndex: "2147483645",
      padding: "10px 16px",
      borderRadius: "10px",
      border: "none",
      background: "#111",
      color: "#fff",
      fontSize: "13px",
      cursor: "pointer",
      boxShadow: "0 2px 10px rgba(0,0,0,.25)"
    });
    const setStatus = (text) => {
      button.textContent = text;
    };
    button.addEventListener("click", async () => {
      if (moved) {
        moved = false;
        return;
      }
      try {
        const adapter = resolveAdapter();
        if (!adapter) {
          setStatus("Unsupported page.");
          return;
        }
        button.textContent = adapter.isGeneric ? "Export page images" : "Export all chats";
        const choices = await askChoices(adapter);
        if (!choices) return;
        openSessionPicker(adapter, choices, setStatus);
      } catch (error) {
        console.error("[ai-chat-exporter] wizard failed", error);
        setStatus("Wizard failed — see console.");
      }
    });
    button.style.touchAction = "none";
    button.style.userSelect = "none";
    const place = ({ x, y }) => {
      Object.assign(button.style, {
        left: `${Math.max(0, Math.min(x, document.documentElement.clientWidth - button.offsetWidth))}px`,
        top: `${Math.max(0, Math.min(y, window.innerHeight - button.offsetHeight))}px`,
        right: "auto",
        bottom: "auto"
      });
    };
    let start = null, moved = false;
    button.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = button.getBoundingClientRect();
      start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top };
      moved = false;
      button.setPointerCapture(e.pointerId);
    });
    button.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dx = e.clientX - start.px, dy = e.clientY - start.py;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      place({ x: start.x + dx, y: start.y + dy });
    });
    button.addEventListener("pointerup", () => {
      if (start && moved) {
        const r = button.getBoundingClientRect();
        GM_setValue("buttonPos", { x: r.left, y: r.top });
      }
      start = null;
    });
    button.addEventListener("pointercancel", () => { start = null; });
    const restore = () => {
      const saved = GM_getValue("buttonPos", null);
      if (saved) place(saved);
    };
    window.addEventListener("resize", restore);
    document.body.appendChild(button);
    restore();
  }
  function bootstrap() {
    mountButton();
  }
  bootstrap();

})();