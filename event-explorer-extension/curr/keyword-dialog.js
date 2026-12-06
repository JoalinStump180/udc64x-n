const params = new URLSearchParams(location.search);
const keyword = params.get("keyword") || "";
const prompt = params.get("prompt") || "";
const extra = params.get("extra") || "";
const originalUrl = params.get("url") || "";
const tabId = Number(params.get("tabId"));
const blocked = params.get("blocked") === "1";
const linkPrompt = params.get("link") === "1";
const newTab = params.get("newTab") === "1";

document.getElementById("title").textContent = `Keyword: ${keyword}`;
document.getElementById("prompt").textContent = prompt;
if (extra) {
  const extraNode = document.getElementById("extra");
  extraNode.textContent = `Additional text: ${extra}`;
  extraNode.hidden = false;
}
const note = document.getElementById("mode-note");
const okButton = document.getElementById("ok");
if (blocked) {
  note.textContent = "Navigation is paused. Choose Continue to open the original URL, or Cancel to leave this tab unchanged.";
  okButton.textContent = "Continue";
} else if (originalUrl) {
  note.textContent = "The matching website is loading normally. This prompt does not pause navigation.";
  okButton.textContent = "OK";
} else {
  note.hidden = true;
}
document.getElementById("cancel").addEventListener("click", async () => {
  if (!blocked) { window.close(); return; }
  try {
    const response = await chrome.runtime.sendMessage({
      type: "EVENT_EXPLORER_KEYWORD_CANCEL",
      tabId,
      link: linkPrompt,
      newTab
    });
    if (!response?.ok) throw new Error(response?.error || "Could not cancel navigation.");
    window.close();
  } catch (error) {
    note.textContent = `Could not cancel: ${error.message}`;
  }
});
okButton.addEventListener("click", async () => {
  if (!blocked) { window.close(); return; }
  okButton.disabled = true;
  okButton.textContent = "Opening…";
  try {
    const response = await chrome.runtime.sendMessage({ type: "EVENT_EXPLORER_KEYWORD_CONTINUE", tabId, url: originalUrl });
    if (!response?.ok) throw new Error(response?.error || "Could not continue navigation.");
    window.close();
  } catch (error) {
    note.textContent = `Could not continue: ${error.message}`;
    okButton.disabled = false;
    okButton.textContent = "Retry";
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") window.close();
  if (event.key === "Enter" && !blocked) window.close();
});
