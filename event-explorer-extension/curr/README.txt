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
