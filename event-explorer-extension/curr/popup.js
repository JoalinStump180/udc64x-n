const SETTINGS_KEY = "eventExplorer.urlSettings";
const DICTIONARY_KEY = "eventExplorer.keywordPrompts";
const DEFAULT_SETTINGS = { enabled: true, showPrompt: true, blockNavigation: false };
const $ = id => document.getElementById(id);
let dictionary = {};

function toEditorText(value) {
  return Object.entries(value || {}).map(([keyword, prompt]) => `${keyword}: ${prompt ?? ""}`).join("\n");
}

function parseDictionary(source) {
  const dictionary = {};
  const errors = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const colon = line.indexOf(":");
    if (colon === -1) { errors.push(`Line ${index + 1}: missing colon.`); return; }
    const keyword = line.slice(0, colon).trim();
    const prompt = line.slice(colon + 1).trim();
    if (!keyword) { errors.push(`Line ${index + 1}: keyword cannot be empty.`); return; }
    const normalized = keyword.toLowerCase();
    if (Object.keys(dictionary).some(existing => existing.toLowerCase() === normalized)) {
      errors.push(`Line ${index + 1}: duplicate keyword "${keyword}" (matching is case-insensitive).`); return;
    }
    dictionary[keyword] = prompt;
  });
  return { dictionary, errors };
}

function updateCount() {
  const count = Object.keys(dictionary).length;
  $("keyword-count").textContent = `${count} keyword${count === 1 ? "" : "s"} configured`;
}

async function load() {
  const data = await chrome.storage.local.get([SETTINGS_KEY, DICTIONARY_KEY]);
  const settings = { ...DEFAULT_SETTINGS, ...(data[SETTINGS_KEY] || {}) };
  $("enabled").checked = !!settings.enabled;
  $("showPrompt").checked = !!settings.showPrompt;
  $("blockNavigation").checked = !!settings.blockNavigation;
  dictionary = data[DICTIONARY_KEY] && typeof data[DICTIONARY_KEY] === "object" ? data[DICTIONARY_KEY] : {
    eporner: "This is a test prompt.",
    backup: "Are you sure you want to perform a backup?",
    danger: "Warning! You entered a restricted keyword."
  };
  updateCount();
}

$("save").addEventListener("click", async () => {
  const settings = {
    enabled: $("enabled").checked,
    showPrompt: $("showPrompt").checked,
    blockNavigation: $("blockNavigation").checked
  };
  try {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings, [DICTIONARY_KEY]: dictionary });
    $("status").textContent = "Settings saved. Changes take effect immediately.";
  } catch (error) {
    $("status").textContent = `Save failed: ${error.message}`;
  }
});

$("edit-keywords").addEventListener("click", () => {
  $("keyword-text").value = toEditorText(dictionary);
  $("keyword-error").textContent = "";
  $("keyword-dialog").showModal();
});
$("cancel-keywords").addEventListener("click", () => $("keyword-dialog").close());
$("save-keywords").addEventListener("click", async () => {
  const parsed = parseDictionary($("keyword-text").value);
  if (parsed.errors.length) {
    $("keyword-error").textContent = parsed.errors.join(" ");
    return;
  }
  dictionary = parsed.dictionary;
  updateCount();
  try {
    await chrome.storage.local.set({ [DICTIONARY_KEY]: dictionary });
    $("status").textContent = "Keyword dictionary saved and applied immediately.";
    $("keyword-dialog").close();
  } catch (error) {
    $("keyword-error").textContent = `Save failed: ${error.message}`;
  }
});
$("open-explorer").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.windowId != null) await chrome.sidePanel.open({ windowId: tab.windowId });
  window.close();
});

load().catch(error => { $("status").textContent = `Could not load settings: ${error.message}`; });
