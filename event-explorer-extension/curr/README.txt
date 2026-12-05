Event Explorer — Chrome Extension (Manifest V3)
================================================

Install
------
1. Extract this ZIP to a folder.
2. Open chrome://extensions (or edge://extensions).
3. Enable Developer mode.
4. Choose "Load unpacked".
5. Select the extracted event-explorer-extension folder.
6. Open a normal webpage and click the extension toolbar icon to open its Side Panel.

Configuration
-------------
Use one directive per line:

thisaccount: msedge-123
logdiv: ytd-account-item-renderer
logdiv: #comment-container
logdiv: .message-container[data-kind="user"]

Supported directives:
- thisaccount: labels events captured by this browser/profile. One directive maximum.
- logdiv: CSS selector; clicks on the matching element or its descendants are logged.

Blank lines and lines beginning with # are ignored.


Address-bar keyword prompts
---------------------------
The extension registers the Chrome omnibox keyword: ee

Type one of these in the browser address bar and press Enter:
- ee mytest
- ee backup
- ee danger

The extension opens its own small popup window with the corresponding prompt.
The prompt dictionary is hardcoded near the top of background.js in KEYWORD_PROMPTS.
Matching is case-insensitive and uses the first word after "ee". Any remaining
text is shown as additional text. Unknown keywords show a default message.

To add or change a keyword, edit KEYWORD_PROMPTS in background.js, then reload
the extension from chrome://extensions (or edge://extensions).

Import / Export
---------------
Export JSON creates an Event Explorer JSON package containing:
- format and version
- export timestamp
- the current configuration (including thisaccount)
- all exported event records (each event retains its account field)

Import accepts either:
- an Event Explorer export package (recommended), or
- a legacy JSON array of event records.

Import is incremental: existing events are not replaced. Incoming records are appended only if not already present. Duplicate detection uses account + event ID; records without IDs use a fallback fingerprint. For legacy records without an account value, the current thisaccount setting is applied as a fallback. Imported event account labels are otherwise preserved.

The import does NOT overwrite the current configuration. This avoids accidentally changing the receiving browser's thisaccount label.

What is logged
--------------
- Timestamp
- Account label
- Source and event type
- Matching selector
- Element tag, id, class
- Text content (limited to 2,000 characters)
- Outer HTML (limited to 4,000 characters)
- Page URL and title
- Tab ID

Notes / limitations
-------------------
- This version logs click events only.
- It does not detect account changes by itself; it records clicks on elements matched by your rules.
- It does not capture postMessage, BroadcastChannel, network requests, DOM mutations, or events inside shadow DOM.
- Chrome internal pages and some restricted pages cannot be monitored.
- The latest 1,500 events are retained in chrome.storage.local.
- Existing tabs may need a reload after installing the extension.
- CSS selectors are evaluated in the page's document.


URL keyword prompts (v0.2.2)
----------------------------
Edit background.js:

const URL_KEYWORD_SETTINGS = {
  enabled: true,
  showPrompt: true,
  blockNavigation: false
};

- enabled: master switch for URL keyword prompts.
- showPrompt: show a popup when a matching http(s) navigation starts.
- blockNavigation: when true, matching main-frame requests are blocked until
  the prompt's Continue button is clicked. Cancel goes back to the previous
  page, or closes the tab if it has no previous history entry. Blocking uses
  declarativeNetRequest; Continue adds a temporary
  exact-URL allow rule, then removes it after navigation commits or errors.
- When blockNavigation is true, the prompt is shown even if showPrompt is false.

Edit KEYWORD_PROMPTS in background.js to add/remove URL substrings and messages.
Matching is case-insensitive and checks the full URL (including path and query).

After editing extension source files, open chrome://extensions or
edge://extensions and click Reload. A browser restart is not required.

The existing omnibox shortcut "ee <keyword>" remains available separately.
