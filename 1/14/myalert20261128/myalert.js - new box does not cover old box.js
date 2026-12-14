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



const MAX_BOXES = 15; // max boxes on a single page at once

function myalert(seconds, ...args) {
  globalThis.__myalertCount = (globalThis.__myalertCount || 0) + 1;
  const count = globalThis.__myalertCount;
  const ts = formatTs();

  const text = args.map(item => {
    if (typeof item === "object" && item !== null) {
      try {
        return JSON.stringify(item);
      } catch (e) {
        return String(item);
      }
    }
    return String(item);
  }).join(" ");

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