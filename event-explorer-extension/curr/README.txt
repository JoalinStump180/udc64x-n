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


URL keyword prompts and link confirmation (v0.2.4)
---------------------------------------------------
Configure the three URL behavior flags and keyword dictionary from the
extension toolbar popup. Settings are stored in chrome.storage.local and apply
without reloading the extension.

Keyword editor syntax:
- One entry per line.
- The first literal space separates the keyword from its prompt.
- If there is no space, the keyword has an empty prompt.
- Blank lines are ignored; duplicate keywords are rejected case-insensitively.
- Matching is case-insensitive and checks the full URL (including path/query).

When Block Navigation is enabled:
- Entering or navigating directly to a matching URL uses the existing
  Continue / Cancel prompt flow.
- Clicking an in-page link whose destination matches a keyword is intercepted
  before navigation and opens the same Continue / Cancel prompt.
- Continue opens the link destination. Cancel leaves the current page alone.
- Ctrl-click, middle-click, and links with a non-_self target are handled as
  new-tab requests; Continue opens the destination in that new tab, while
  Cancel closes the temporary blank tab.
- A link whose destination does not match a keyword navigates normally,
  regardless of whether the current page URL contains a keyword.

When Block Navigation is enabled, a matching URL prompt is shown even if
Show Prompt is disabled. The existing omnibox shortcut "ee <keyword>" remains
available separately.

After installing or updating the extension, open chrome://extensions or
edge://extensions and click Reload. Existing tabs may need to be refreshed once
so the updated content script is loaded.

ID macro duplicate suppression (optional)
-----------------------------------------
A logdiv rule may define an identity from fields on the captured event object:

logdiv: div.message attr: id $account$target.id$target.text ; lasting_timeout:86400000

- `id` is a concatenation of one or more `$property.path` macros. Nested object
  properties and numeric array indexes are supported (for example,
  `$message.data.items.0.name`).
- Macro paths are case-sensitive and use the exact event property spelling.
  Missing properties resolve to an empty string.
- `lasting_timeout` is an integer number of milliseconds (ms). For example,
  `86400000` means 24 hours. `0` disables time-based duplicate suppression.
- The timeout is measured from the last event that was actually recorded;
  suppressed repeats do not extend the timeout.
- Macro resolution runs in the background against the completed event object,
  after background-generated fields such as `id`, `timestamp`, `localTimestamp`,
  and `tabId` have been added. It does not parse the Explorer's displayed JSON.
- `$id` is the generated event ID, not the HTML element ID. Use `$target.id`
  for the DOM element's `id`. Avoid `$id`, `$timestamp`, and `$localTimestamp`
  in duplicate identities because they change on every capture.
- The `ID Macro Help` button in the Config dialogue lists common fields and
  provides a copyable reference. Fields vary by event type (DOM vs MSG).
