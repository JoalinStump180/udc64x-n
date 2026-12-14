function $(id) { return document.getElementById(id); }

function countLeaves(n) {
  if (!n) return 0;
  if (!n.kids || !n.kids.length) return n.text ? 1 : 0;
  return n.kids.reduce((a, k) => a + countLeaves(k), 0) + (n.text ? 1 : 0);
}

function addPick(node) {
  const box = $("picks");
  if (!box || !node) return;
  box.querySelectorAll(".ptt-pick").forEach((r) => r.classList.remove("on"));
  const row = document.createElement("div");
  row.className = "ptt-pick on";
  const num = document.createElement("span");
  num.className = "ptt-n";
  const inp = document.createElement("input");
  inp.type = "text";
  inp.value = node.path || node.tag || "";
  inp.spellcheck = false;
  row.appendChild(num);
  row.appendChild(inp);
  box.appendChild(row);
  [...box.querySelectorAll(".ptt-pick")].forEach((r, i) => {
    const n = r.querySelector(".ptt-n");
    if (n) n.textContent = String(i + 1).padStart(4, "0");
  });
  inp.addEventListener("focus", () => {
    box.querySelectorAll(".ptt-pick").forEach((r) => r.classList.remove("on"));
    row.classList.add("on");
  });
  inp.focus();
  inp.select();
  box.scrollTop = box.scrollHeight;
}

function propSearchText(node) {
  return (node.props || []).map(([name, value]) => String(name) + "=" + String(value)).join("\n");
}

function renderNode(node) {
  const wrap = document.createElement("div");
  wrap.className = "ptt-node";
  const row = document.createElement("div");
  row.className = "ptt-row";
  const tog = document.createElement("button");
  tog.type = "button";
  tog.className = "ptt-tog";
  const hasKids = node.kids && node.kids.length;
  tog.textContent = hasKids ? "+" : "·";
  tog.disabled = !hasKids;
  const tag = document.createElement("span");
  tag.className = "ptt-tag";
  tag.textContent = node.tag;
  tag.title = node.path || node.tag || "";
  const txt = document.createElement("span");
  txt.className = "ptt-txt";
  txt.textContent = node.text ? "  " + node.text : "";
  tag.addEventListener("click", (e) => { e.stopPropagation(); addPick(node); });
  txt.addEventListener("click", (e) => { e.stopPropagation(); addPick(node); });
  row.appendChild(tog);
  row.appendChild(tag);
  row.appendChild(txt);
  wrap.appendChild(row);

  let propsBox = null;
  if (node.props && node.props.length) {
    propsBox = document.createElement("div");
    propsBox.className = "ptt-props";
    for (const [name, value] of node.props) {
      const line = document.createElement("div");
      line.className = "ptt-prop";
      const propName = document.createElement("span");
      propName.className = "ptt-prop-name";
      propName.textContent = name;
      const eq = document.createElement("span");
      eq.className = "ptt-prop-eq";
      eq.textContent = " = ";
      const propValue = document.createElement("span");
      propValue.className = "ptt-prop-value";
      propValue.textContent = String(value);
      line.append(propName, eq, propValue);
      propsBox.appendChild(line);
    }
    wrap.appendChild(propsBox);
  }

  let kidsBox = null;
  if (hasKids) {
    kidsBox = document.createElement("div");
    kidsBox.className = "ptt-kids";
    kidsBox.hidden = true;
    node.kids.forEach((k) => kidsBox.appendChild(renderNode(k)));
    wrap.appendChild(kidsBox);
    tog.addEventListener("click", (e) => {
      e.stopPropagation();
      kidsBox.hidden = !kidsBox.hidden;
      tog.textContent = kidsBox.hidden ? "+" : "−";
    });
  }
  wrap._ptt = { node, row, tog, kidsBox, propsBox, txt };

  row.addEventListener("click", (e) => {
    if (handleNodeModifier(e, wrap)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, true);
  row.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenu(e.clientX, e.clientY, wrap);
  });
  return wrap;
}

function allSubtreeNodes(root) {
  const out = [];
  function visit(el) {
    if (!el || !el._ptt) return;
    out.push(el);
    if (el._ptt.kidsBox) Array.from(el._ptt.kidsBox.children).forEach(visit);
  }
  visit(root);
  return out;
}

function snapshotSubtree(root) {
  return allSubtreeNodes(root).map((el) => ({
    el,
    hidden: el._ptt.kidsBox ? el._ptt.kidsBox.hidden : null
  }));
}

function setSubtreeExpanded(root, expanded) {
  for (const el of allSubtreeNodes(root)) {
    const info = el._ptt;
    if (!info.kidsBox) continue;
    info.kidsBox.hidden = !expanded;
    info.tog.textContent = expanded ? "−" : "+";
  }
}

const savedSubtreeStates = new WeakMap();
const keysDown = new Set();
function isTypingTarget(target) {
  return !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ""));
}
window.addEventListener("keydown", (e) => {
  if (isTypingTarget(e.target)) return;
  if (e.key === "8" || e.key === "9") keysDown.add(e.key);
});
window.addEventListener("keyup", (e) => keysDown.delete(e.key));
window.addEventListener("blur", () => keysDown.clear());

function handleNodeModifier(_event, root) {
  if (keysDown.has("8")) {
    if (!savedSubtreeStates.has(root)) savedSubtreeStates.set(root, snapshotSubtree(root));
    const nodes = allSubtreeNodes(root).filter((el) => el._ptt.kidsBox);
    const allExpanded = nodes.length > 0 && nodes.every((el) => !el._ptt.kidsBox.hidden);
    setSubtreeExpanded(root, !allExpanded);
    $("status").textContent = allExpanded ? "Subtree folded; press 9+click on the same node to restore" : "Subtree expanded; press 8+click again to fold";
    return true;
  }
  if (keysDown.has("9")) {
    const snapshot = savedSubtreeStates.get(root);
    if (snapshot) {
      snapshot.forEach(({ el, hidden }) => {
        if (!el.isConnected || !el._ptt.kidsBox || hidden == null) return;
        el._ptt.kidsBox.hidden = hidden;
        el._ptt.tog.textContent = hidden ? "+" : "−";
      });
      savedSubtreeStates.delete(root);
      $("status").textContent = "Subtree fold/unfold state restored";
    } else {
      $("status").textContent = "No saved state for this node; use 8+click first";
    }
    return true;
  }
  return false;
}

function matchesSearch(node, patterns) {
  const propHay = propSearchText(node).toLowerCase();
  const textHay = String(node.text || "").toLowerCase();
  const tagHay = String(node.tag || "").toLowerCase();
  const general = String(patterns.general || "").trim().toLowerCase();
  const prop = String(patterns.prop || "").trim().toLowerCase();
  const text = String(patterns.text || "").trim().toLowerCase();
  const generalHit = !general || propHay.includes(general) || textHay.includes(general) || tagHay.includes(general);
  const categoryHits = (!prop && !text) || (prop && propHay.includes(prop)) || (text && textHay.includes(text));
  return generalHit && categoryHits && (!!general || !!prop || !!text);
}

function applySearch(rootEl, queryOrPatterns) {
  const patterns = typeof queryOrPatterns === "string"
    ? { general: queryOrPatterns, prop: "", text: "" }
    : { general: "", prop: queryOrPatterns.prop || "", text: queryOrPatterns.text || "" };
  let hits = 0;
  function rec(el) {
    const info = el._ptt;
    if (!info) return false;
    const selfHit = matchesSearch(info.node, patterns);
    let childHit = false;
    if (info.kidsBox) {
      for (const c of info.kidsBox.children) if (rec(c)) childHit = true;
    }
    const hit = selfHit || childHit;
    el.classList.toggle("ptt-hit", !!selfHit);
    el.classList.toggle("ptt-openpath", !!hit);
    if (selfHit) hits++;
    // Search is reveal-only: it may expand a path but never folds anything.
    if (hit && info.kidsBox) {
      info.kidsBox.hidden = false;
      info.tog.textContent = "−";
    }
    return hit;
  }
  if (rootEl.firstChild) rec(rootEl.firstChild);
  return hits;
}

let contextNode = null;
function openContextMenu(x, y, nodeEl) {
  contextNode = nodeEl;
  const menu = $("nodeMenu");
  menu.hidden = false;
  menu.style.left = Math.min(x, window.innerWidth - menu.offsetWidth - 8) + "px";
  menu.style.top = Math.min(y, window.innerHeight - menu.offsetHeight - 8) + "px";
}
function closeContextMenu() { $("nodeMenu").hidden = true; }
function openSearchDialog() {
  closeContextMenu();
  const dialog = $("searchDialog");
  const node = contextNode && contextNode._ptt ? contextNode._ptt.node : null;
  $("searchTarget").textContent = node ? (node.path || node.tag) : "Entire tree";
  $("propPattern").value = $("propPattern").value || "";
  $("textPattern").value = $("textPattern").value || "";
  dialog.hidden = false;
  $("propPattern").focus();
}

document.addEventListener("click", (e) => {
  if (!e.target.closest("#nodeMenu")) closeContextMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeContextMenu(); $("searchDialog").hidden = true; }
});
$("nodeSearchAction").addEventListener("click", openSearchDialog);
$("searchCancel").addEventListener("click", () => { $("searchDialog").hidden = true; });
$("searchRun").addEventListener("click", () => {
  const prop = $("propPattern").value;
  const text = $("textPattern").value;
  if (!prop.trim() && !text.trim()) {
    $("status").textContent = "Enter a property pattern, a text pattern, or both";
    return;
  }
  const hits = applySearch($("tree"), { prop, text });
  $("searchDialog").hidden = true;
  const first = $("tree").querySelector(".ptt-hit");
  if (first) first.scrollIntoView({ block: "center" });
  $("seek").textContent = hits + " hits";
  $("status").textContent = hits + " matching nodes (property/text search; existing fold states preserved)";
});
$("foldAllBtn").addEventListener("click", () => {
  const root = $("tree");
  root.querySelectorAll(".ptt-node").forEach((el) => {
    if (!el._ptt || !el._ptt.kidsBox) return;
    el._ptt.kidsBox.hidden = true;
    el._ptt.tog.textContent = "+";
  });
  root.querySelectorAll(".ptt-hit, .ptt-openpath").forEach((el) => el.classList.remove("ptt-hit", "ptt-openpath"));
  $("status").textContent = "All tree nodes folded";
});

const DEFAULT_SCOPE = "ytd-comment-thread-renderer";

async function loadLogs() {
  const box = $("logs");
  if (!box) return;
  const res = await chrome.runtime.sendMessage({ type: "get-units" });
  const rows = ((res && res.rows) || []).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  box.textContent = "";
  rows.slice(0, 200).forEach((r) => {
    const div = document.createElement("div");
    div.style.margin = "6px 0";
    div.style.borderBottom = "1px solid #eee";
    const meta = document.createElement("div");
    meta.style.color = "#666";
    meta.textContent = new Date(r.ts || 0).toISOString() + "  " + (r.host || "") + "  " + (r.url || "");
    const pre = document.createElement("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.style.margin = "2px 0 8px";
    pre.textContent = (r.text || "").slice(0, 4000);
    div.appendChild(meta);
    div.appendChild(pre);
    box.appendChild(div);
  });
}

let heatmapMode = false;
let heatmapTree = null;

function setHeatmapMode(enabled) {
  heatmapMode = enabled;
  $("tree").style.display = enabled ? "none" : "block";
  $("logs").style.display = enabled ? "none" : "block";
  $("heatmapView").style.display = enabled ? "block" : "none";
  $("heatmapControls").style.display = enabled ? "inline-flex" : "none";
  $("heatmapBtn").style.display = enabled ? "none" : "inline-block";
  $("foldAllBtn").style.display = enabled ? "none" : "inline-block";
  if (enabled && heatmapTree) drawHeatmap();
}

function flattenElements(root, maxDepth) {
  const points = [];
  let y = 0;
  function visit(node, depth) {
    if (!node || depth > maxDepth) return;
    // The captured tree also contains #text entries; the bitmap represents elements only.
    if (node.tag && !node.tag.startsWith("#")) {
      const ownCount = String(node.text || "").length;
      points.push({ depth, y: y++, count: ownCount, tag: node.tag, path: node.path || node.tag, text: String(node.text || "") });
    }
    for (const child of node.kids || []) visit(child, depth + 1);
  }
  visit(root, 0);
  return points;
}

function drawHeatmap() {
  if (!heatmapTree) return;
  const parsed = Number.parseInt($("maxDepth").value, 10);
  const maxDepth = Number.isFinite(parsed) ? Math.max(0, Math.min(40, parsed)) : 7;
  $("maxDepth").value = String(maxDepth);
  const points = flattenElements(heatmapTree, maxDepth);
  const canvas = $("heatmapCanvas");
  const ctx = canvas.getContext("2d");
  const left = 38, top = 12, bottom = 28, colW = 34, rowH = 3;
  const plotW = Math.max(160, (maxDepth + 1) * colW);
  const plotH = Math.max(220, points.length * rowH);
  const cssW = left + plotW + 16;
  const cssH = top + plotH + bottom;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle depth guides and labels.
  ctx.font = "10px Consolas, monospace";
  ctx.textAlign = "center";
  for (let d = 0; d <= maxDepth; d++) {
    const x = left + d * colW + colW / 2;
    ctx.strokeStyle = "#29313b";
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + plotH); ctx.stroke();
    ctx.fillStyle = "#9aa6b2";
    ctx.fillText(String(d), x, top + plotH + 15);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#9aa6b2";
  ctx.fillText("depth", left - 8, top + plotH + 15);

  const maxLog = Math.log1p(Math.max(1, ...points.map(p => p.count)));
  for (const p of points) {
    const x = left + p.depth * colW + colW / 2;
    const y = top + p.y * rowH + 1;
    p.canvasX = x; p.canvasY = y;
    const t = Math.log1p(p.count) / maxLog;
    // Dark blue -> cyan -> yellow, with zero-length nodes kept dim.
    const hue = 245 - 190 * t;
    const light = p.count === 0 ? 24 : 35 + 28 * t;
    ctx.fillStyle = `hsl(${hue} 88% ${light}%)`;
    ctx.fillRect(Math.round(x - 2), Math.round(y - 1), 4, 2);
  }
  $("heatmapMeta").textContent = `${points.length.toLocaleString()} elements · depth 0–${maxDepth} · color = log(1 + direct text characters) · each row follows depth-first DOM order`;
  canvas.title = "Hover a mark to inspect its DOM path, direct text length and direct text.";
  canvas._heatmapPoints = points;
  $("status").textContent = `Bitmap: ${points.length.toLocaleString()} elements · max depth ${maxDepth}`;
}

function renderHeatmapTooltip(point, clientX, clientY) {
  const tip = $("heatmapTooltip");
  if (!point) { tip.style.display = "none"; return; }
  const template = $("hoverTemplate").value;
  const values = {
    "$dompath": point.path || point.tag || "",
    "$textsize": String(point.count),
    "$nodetext": point.text || ""
  };
  // Replace all occurrences; values are inserted as plain text, never HTML.
  let output = template;
  for (const [token, value] of Object.entries(values)) output = output.split(token).join(value);
  tip.textContent = output;
  tip.style.backgroundColor = $("tooltipBg").value || "#172033";
  tip.style.display = "block";
  const pad = 14;
  const maxX = window.innerWidth - tip.offsetWidth - 8;
  const maxY = window.innerHeight - tip.offsetHeight - 8;
  tip.style.left = Math.max(4, Math.min(clientX + pad, maxX)) + "px";
  tip.style.top = Math.max(4, Math.min(clientY + pad, maxY)) + "px";
}

function bindHeatmapHover() {
  const canvas = $("heatmapCanvas");
  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (parseFloat(canvas.style.width) || rect.width);
    const scaleY = canvas.height / (parseFloat(canvas.style.height) || rect.height);
    const x = (event.clientX - rect.left) * (parseFloat(canvas.style.width) / rect.width);
    const y = (event.clientY - rect.top) * (parseFloat(canvas.style.height) / rect.height);
    const pts = canvas._heatmapPoints || [];
    // Search nearby rows only; the plotted marks are narrow and vertically ordered.
    let best = null, bestDist = Infinity;
    for (const p of pts) {
      const dx = Math.abs(p.canvasX - x), dy = Math.abs(p.canvasY - y);
      if (dx <= 5 && dy <= 4) {
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { best = p; bestDist = dist; }
      }
    }
    renderHeatmapTooltip(best, event.clientX, event.clientY);
  });
  canvas.addEventListener("pointerleave", () => renderHeatmapTooltip(null));
  $("tooltipBg").addEventListener("input", () => {
    const tip = $("heatmapTooltip");
    if (tip.style.display !== "none") tip.style.backgroundColor = $("tooltipBg").value;
  });
}

async function refreshHeatmap() {
  const box = $("tree");
  $("status").textContent = "Capturing complete page DOM for bitmap…";
  const res = await chrome.runtime.sendMessage({ type: "walk-active", scope: "*" });
  if (!res || res.error) {
    $("status").textContent = "Heatmap capture failed: " + ((res && res.error) || "unknown");
    return;
  }
  heatmapTree = res.tree || null;
  setHeatmapMode(true);
  drawHeatmap();
}

async function refresh() {
  const scope = ($("scope").value || "").trim() || DEFAULT_SCOPE;
  $("scope").value = scope;
  chrome.storage.local.set({ lastScope: scope });
  $("status").textContent = "Walking active tab…";
  const res = await chrome.runtime.sendMessage({ type: "walk-active", scope });
  const box = $("tree");
  box.textContent = "";
  if (!res || res.error) {
    box.textContent = "Walk failed: " + ((res && res.error) || "unknown") +
      ". Open YouTube (or any https page) in another tab, then Refresh here. Explorer itself cannot be walked.";
    $("status").textContent = "error";
    await loadLogs();
    return;
  }
  const tree = res.tree || { tag: "html", text: "", kids: [], path: "html" };
  box.appendChild(renderNode(tree));
  const n = countLeaves(tree);
  $("status").textContent = (res.host || "") + " · " + n + " text pieces · folded";
  $("seek").textContent = n + " nodes";
  const hits = applySearch(box, $("q").value);
  if ($("q").value.trim()) $("status").textContent += " · " + hits + " hits";
  await loadLogs();
}

$("reloadBtn").onclick = () => heatmapMode ? refreshHeatmap() : refresh();
$("heatmapBtn").addEventListener("click", refreshHeatmap);
bindHeatmapHover();
$("drawHeatmapBtn").addEventListener("click", drawHeatmap);
$("maxDepth").addEventListener("keydown", (e) => { if (e.key === "Enter") drawHeatmap(); });
$("treeViewBtn").addEventListener("click", () => setHeatmapMode(false));
let t = 0;
$("q").addEventListener("input", () => {
  clearTimeout(t);
  t = setTimeout(() => {
    const box = $("tree");
    const query = $("q").value;
    const hits = applySearch(box, query);
    const first = box.querySelector(".ptt-hit");
    if (query.trim() && first) first.scrollIntoView({ block: "center" });
    $("seek").textContent = hits + " hits";
    if (query.trim()) $("status").textContent = hits + " hits · search expands paths without folding nodes";
    else $("status").textContent = "Search cleared; current fold states preserved";
  }, 80);
});
let st = 0;
$("scope").addEventListener("input", () => {
  clearTimeout(st);
  st = setTimeout(refresh, 400);
});

chrome.storage.local.get({ lastScope: DEFAULT_SCOPE }, (bag) => {
  $("scope").value = bag.lastScope || DEFAULT_SCOPE;
  refresh();
});
