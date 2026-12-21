// Shared string-pattern matcher for the `msg:` config directive.
// Loaded by content.js (page postMessage events, via the manifest) and by background.js
// (messages from other extensions, via importScripts).
//
//   msg: vul:visit "two words" /regex-\d+/i +required !excluded
//
//   plain        case-insensitive substring; the message is accepted if ANY plain pattern matches
//   "a b"        quotes keep spaces inside one pattern
//   /re/flags    regular expression (flags i m s u)
//   +pattern     must ALSO match (every +pattern is required)
//   !pattern     must NOT match (rejects the message)
//   * or message accept everything (the old `msg: message` meaning); combine with ! to exclude
//
// Several msg: lines are OR-ed: a message is accepted if any line accepts it.
(function (root) {
  "use strict";

  const TOKEN_RE = /([!+]?)(?:"([^"]*)"|(\S+))/g;

  function compileToken(body) {
    const slash = /^\/(.+)\/([a-z]*)$/i.exec(body);
    if (slash) return { regex: new RegExp(slash[1], slash[2].replace(/[^imsu]/gi, "")) };
    return { text: body.toLowerCase() };
  }

  function parseValue(value) {
    const filter = { all: false, any: [], must: [], not: [] };
    const errors = [];
    const re = new RegExp(TOKEN_RE.source, "g");
    let match;
    while ((match = re.exec(String(value || "")))) {
      const prefix = match[1];
      const body = match[2] !== undefined ? match[2] : match[3];
      if (!body) continue;
      if (!prefix && (body === "*" || body.toLowerCase() === "message")) { filter.all = true; continue; }
      try {
        const matcher = compileToken(body);
        (prefix === "!" ? filter.not : prefix === "+" ? filter.must : filter.any).push(matcher);
      } catch (error) {
        errors.push(`Invalid pattern "${body}": ${error.message}`);
      }
    }
    return { filter, errors };
  }

  function parseConfig(source) {
    const filters = [];
    const errors = [];
    String(source || "").split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) return;
      const match = line.match(/^msg\s*:\s*(.+)$/i);
      if (!match) return;
      const { filter, errors: lineErrors } = parseValue(match[1]);
      lineErrors.forEach(message => errors.push({ line: index + 1, message }));
      if (filter.all || filter.any.length || filter.must.length) filters.push(filter);
    });
    return { filters, errors };
  }

  function test(matcher, text, lower) {
    return matcher.regex ? matcher.regex.test(text) : lower.includes(matcher.text);
  }

  function acceptsOne(filter, text, lower) {
    if (filter.not.some(m => test(m, text, lower))) return false;
    if (!filter.must.every(m => test(m, text, lower))) return false;
    if (filter.all) return true;
    if (filter.any.length) return filter.any.some(m => test(m, text, lower));
    return filter.must.length > 0;
  }

  function accepts(filters, text) {
    const value = String(text == null ? "" : text);
    const lower = value.toLowerCase();
    return Array.isArray(filters) && filters.some(filter => acceptsOne(filter, value, lower));
  }

  root.EEMsgPatterns = { parseValue, parseConfig, accepts };
})(typeof globalThis !== "undefined" ? globalThis : self);
