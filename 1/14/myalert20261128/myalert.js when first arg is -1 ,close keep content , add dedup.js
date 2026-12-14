function formatTs(date = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}


function getMyAlertHost() {
  let host = document.getElementById("myalert-host");
  if (host && host.isConnected) return host;

  host = document.createElement("div");
  host.id = "myalert-host";
  Object.assign(host.style, {
    position: "fixed",
    left: "12px",
    bottom: "12px",
    height: "calc(100vh - 24px)",
    display: "flex",
    flexDirection: "column-reverse",
    flexWrap: "wrap",
    alignContent: "flex-start",
    gap: "8px",
    zIndex: "2147483647",
    pointerEvents: "none" // clicks pass through empty gaps to the page
  });
  (document.body || document.documentElement).appendChild(host);
  return host;
}


function formatArgsText(args) {
  return args.map(item => {
    if (typeof item === "object" && item !== null) {
      try {
        return JSON.stringify(item);
      } catch (e) {
        return String(item);
      }
    }
    return String(item);
  }).join(" ");
}

function makeDraggable(win, handle) {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  handle.style.cursor = "move";
  handle.style.userSelect = "none";

  handle.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    dragging = true;
    const rect = win.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    startX = e.clientX;
    startY = e.clientY;
    e.preventDefault();
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const nextLeft = Math.max(0, Math.min(window.innerWidth - 60, origLeft + (e.clientX - startX)));
    const nextTop = Math.max(0, Math.min(window.innerHeight - 32, origTop + (e.clientY - startY)));
    win.style.left = `${nextLeft}px`;
    win.style.top = `${nextTop}px`;
  });

  window.addEventListener("mouseup", () => {
    dragging = false;
  });
}
function getOrCreateConsoleBox() {
  let win = document.getElementById("myalert-console");
if (win && win.isConnected) {
    win.style.display = "flex";
    const logArea = win.querySelector(".myalert-console-log");
    if (logArea) logArea.scrollTop = logArea.scrollHeight;
    return win;
  }

  win = document.createElement("div");
  win.id = "myalert-console";
  win.className = "myalert-console";
  win._lines = []; // stores { row, text, dupCount, dupBadge }
  win._maxLines = 1000;

  Object.assign(win.style, {
    position: "fixed",
    left: "12px",
    top: "30vh",
    width: "calc(50vw - 16px)",
    height: "30vh",
    minWidth: "240px",
    minHeight: "120px",
    maxWidth: "calc(100vw - 12px)",
    maxHeight: "calc(100vh - 12px)",
    resize: "both",
    overflow: "hidden",
    zIndex: "2147483647",
    background: "#111",
    color: "#fff",
    border: "1px solid #444",
    borderRadius: "6px",
    boxShadow: "0 8px 24px rgba(0,0,0,.5)",
    display: "flex",
    flexDirection: "column",
    font: "12px/1.4 Consolas, monospace",
    boxSizing: "border-box"
  });

  const bar = document.createElement("div");
  Object.assign(bar.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 8px",
    background: "#222",
    borderBottom: "1px solid #333",
    flex: "0 0 auto"
  });

  const title = document.createElement("span");
  title.textContent = "console";
  title.style.color = "#aaa";

  const btns = document.createElement("div");
  btns.style.display = "flex";
  btns.style.gap = "6px";

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.textContent = "clear";
  clearBtn.style.cursor = "pointer";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "бл";
  closeBtn.style.cursor = "pointer";

  const logArea = document.createElement("div");
  logArea.className = "myalert-console-log";
  Object.assign(logArea.style, {
    flex: "1 1 auto",
    padding: "6px 8px",
    overflowY: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere"
  });

  clearBtn.onclick = () => {
    win._lines = [];
    logArea.replaceChildren();
  };
 closeBtn.onclick = () => {
    win.style.display = "none";
  };

  btns.append(clearBtn, closeBtn);
  bar.append(title, btns);
  win.append(bar, logArea);
  makeDraggable(win, bar);

  (document.body || document.documentElement).appendChild(win);
  return win;
}

function setDupBadge(entry) {
  if (!entry.dupBadge) {
    const badge = document.createElement("span");
    badge.className = "myalert-dup-count";
    Object.assign(badge.style, {
      display: "inline-block",
      marginRight: "6px",
      padding: "0 5px",
      borderRadius: "999px",
      background: "#374151",
      color: "#f3f4f6",
      fontSize: "11px",
      lineHeight: "1.3"
    });
    entry.dupBadge = badge;
    entry.row.prepend(badge);
  }
  entry.dupBadge.textContent = `б┴${entry.dupCount}`;
}

function appendConsoleEntry(win, count, ts, rawText) {
  const logArea = win.querySelector(".myalert-console-log");
  if (!logArea) return;

  const normalizedText = String(rawText);
  const lastEntry = win._lines[win._lines.length - 1];

  if (lastEntry && lastEntry.text === normalizedText) {
    lastEntry.dupCount += 1;
    setDupBadge(lastEntry);

    const tsEl = lastEntry.row.querySelector(".myalert-console-ts");
    if (tsEl) tsEl.textContent = `[${ts}] `;

    logArea.scrollTop = logArea.scrollHeight;
    return;
  }

  const incomingLines = normalizedText.split(/\r?\n/);
  const rowsCreated = [];

  incomingLines.forEach((lineText, idx) => {
    const row = document.createElement("div");
    row.className = "myalert-console-line";

    if (idx === 0) {
      const counterEl = document.createElement("span");
      counterEl.textContent = `#${count} `;
      counterEl.style.color = "#facc15";

      const tsEl = document.createElement("span");
      tsEl.className = "myalert-console-ts";
      tsEl.textContent = `[${ts}] `;
      tsEl.style.color = "#4ade80";

      row.append(counterEl, tsEl);
    }

    const msgEl = document.createElement("span");
    msgEl.textContent = lineText;
    row.append(msgEl);

    logArea.appendChild(row);
    rowsCreated.push(row);
  });

  win._lines.push({
    row: rowsCreated[0],
    extraRows: rowsCreated.slice(1),
    text: normalizedText,
    dupCount: 1,
    dupBadge: null
  });

  while (win._lines.length > win._maxLines) {
    const oldest = win._lines.shift();
    oldest?.row?.remove();
    oldest?.extraRows?.forEach(r => r.remove());
  }

  logArea.scrollTop = logArea.scrollHeight;
}





const MAX_BOXES = 15; // max boxes on a single page at once

function myalert(seconds, ...args) {


globalThis.__myalertCount = (globalThis.__myalertCount || 0) + 1;
  const count = globalThis.__myalertCount;
  const ts = formatTs();
  const text = formatArgsText(args);

  if (seconds === -1) {
    const win = getOrCreateConsoleBox();
    appendConsoleEntry(win, count, ts, text);
    return;
  }


 

  const MAX_LINES = 10;
  const lines = String(text).split(/\r?\n/);
  const keptText = lines.length > MAX_LINES
    ? lines.slice(-MAX_LINES).join("\n")
    : lines.join("\n");

  const box = document.createElement("div");
  box.className = "myalert";

  const counterEl = document.createElement("span");
  counterEl.textContent = `#${count} `;
  counterEl.style.color = "#facc15"; // yellow

  const tsEl = document.createElement("span");
  tsEl.textContent = `[${ts}] `;
  tsEl.style.color = "#4ade80"; // green

  const msgEl = document.createElement("span");
  msgEl.textContent = keptText;

  box.append(counterEl, tsEl, msgEl);

  Object.assign(box.style, {
    width: "280px",
    maxWidth: "min(600px, calc(100vw - 24px))",
    overflowWrap: "anywhere",
    whiteSpace: "pre-line",
    background: "#111",
    color: "#fff",
    padding: "6px 10px",
    borderRadius: "6px",
    boxSizing: "border-box",
    pointerEvents: "auto"
  });

  const host = getMyAlertHost();

  // Evict oldest boxes so total count stays within MAX_BOXES
  const existing = host.querySelectorAll(".myalert");
  const overflow = existing.length - MAX_BOXES + 1;
  for (let i = 0; i < overflow; i++) {
    const oldest = existing[i];
    if (oldest && oldest._timerId) clearTimeout(oldest._timerId);
    oldest?.remove();
  }

  host.appendChild(box);

  if (seconds === -1) {
    const ok = document.createElement("button");
    ok.textContent = "OK";
    ok.style.marginLeft = "8px";
    ok.onclick = () => box.remove();
    box.appendChild(ok);
  } else {
    box._timerId = setTimeout(() => box.remove(), seconds * 1000);
  }
}