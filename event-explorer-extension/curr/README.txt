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
Click Config and enter one rule per line:

logdiv: ytd-account-item-renderer
logdiv: #comment-container
logdiv: .message-container[data-kind="user"]

Rules currently support only "logdiv:".
The value after the colon is a CSS selector accepted by querySelector/querySelectorAll.
A click on the matching element or any descendant is logged.

Blank lines and lines beginning with # are ignored.

What is logged
--------------
- Timestamp
- Source and event type
- Matching selector
- Element tag, id, class
- Text content (limited to 2,000 characters)
- Outer HTML (limited to 4,000 characters)
- Page URL and title
- Tab ID

Notes / limitations
-------------------
- This first version logs click events only.
- It does not detect account changes by itself; it records clicks on elements matched by your rules.
- It does not capture messages, network requests, mutations, or events inside shadow DOM.
- Chrome internal pages and some restricted pages cannot be monitored.
- The latest 1,500 events are retained in chrome.storage.local.
- Existing tabs may need a reload after installing the extension.
- CSS selectors are evaluated in the page's document. Invalid selectors are rejected when applying the configuration.
- The extension requests access to all websites so it can monitor pages where you choose to use it. You can narrow host permissions in manifest.json if desired.
