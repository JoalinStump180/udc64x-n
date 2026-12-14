


function formatTs(date = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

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

  const box = document.createElement("div");

  const counterEl = document.createElement("span");
  counterEl.textContent = `#${count} `;
  counterEl.style.color = "#facc15"; // yellow

  const tsEl = document.createElement("span");
  tsEl.textContent = `[${ts}] `;
  tsEl.style.color = "#4ade80"; // green

  const msgEl = document.createElement("span");
  msgEl.textContent = text;

  box.append(counterEl, tsEl, msgEl);
const MAX_LINES = 10;
const lines = String(text).split(/\r?\n/);
const keptText = lines.length > MAX_LINES
  ? lines.slice(-MAX_LINES).join("\n")
  : lines.join("\n");
  const margin = 12;
  const slotH = 40;
  const colW = 280;
  const gap = 8;

  const open = document.querySelectorAll(".myalert").length;
  const availH = Math.max(slotH, (window.innerHeight || 800) - margin * 2);
  const perCol = Math.max(1, Math.floor((availH + gap) / slotH));
  const col = Math.floor(open / perCol);
  const row = open % perCol;

  const leftPx = margin + col * (colW + gap);
  const bottomPx = margin + row * slotH;

  box.className = "myalert";
  Object.assign(box.style, {
    position: "fixed",
    left: `${leftPx}px`,
    bottom: `${bottomPx}px`,
    width: `${colW}px`,
    //maxWidth: `calc(100vw - ${leftPx + margin}px)`,
    maxWidth: "min(600px, calc(100vw - 24px))", // or "calc(100vw - 24px)" for full screen width
overflowWrap: "anywhere", // prevents long URLs or unbroken JSON strings from overflowing

    maxHeight: `${slotH - 4}px`,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "pre-line",
    zIndex: "2147483647",
    background: "#111",
    color: "#fff",
    padding: "6px 10px",
    borderRadius: "6px",
    boxSizing: "border-box"
  });

  (document.body || document.documentElement).appendChild(box);

  if (seconds === -1) {
    const ok = document.createElement("button");
    ok.textContent = "OK";
    ok.style.marginLeft = "8px";
    ok.onclick = () => box.remove();
    box.appendChild(ok);
  } else {
    setTimeout(() => box.remove(), seconds * 1000);
  }
}