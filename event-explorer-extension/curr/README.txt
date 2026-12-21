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
  If the clicked element contains a thumbnail (img, video poster or CSS background image),
  its URL is saved as target.imageUrl and shown in the Image column of the Explorer.
  - `attr: auto` captures every discoverable image URL inside the matched logdiv, fetches
    the image bytes, stores them in the extension's IndexedDB image-assets database, and
    displays all successfully captured images together in that event's Image cell.
    This allows the captured images to remain viewable offline. Failed fetches are marked
    in the event metadata and are not included as offline images.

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

Image ZIP Export
----------------
The Explorer's Export Images button creates a timestamped ZIP using the currently visible
filtered event set (date range, source, and search filters). Successfully captured offline
images are placed in one folder per original URL. Folder names are URL-derived and mangled
for filesystem safety; manifest.json maps each folder and filename back to its original URL
and associated event IDs. The ZIP name uses the local PC timestamp:
EE_Images_YYYYMMDD_HHMMSS.zip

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

Thumbnail images (optional)
---------------------------
By default the largest <img>/<video poster> inside the clicked element is used (then any CSS
background-image). To choose the image yourself, add an image attribute:

logdiv: ytd-rich-item-renderer attr: image img#img

- Only the image URL is stored, not the pixels. Signed or expiring URLs may stop loading later.
- Hover a thumbnail to see it at natural size (shrunk only to fit the panel). Double-click opens it in a tab.
- The save button on a row downloads that image. Select rows (click, Shift+click, Ctrl+click) and press
  "Save images (N)" to write them all into one folder you pick once (falls back to normal downloads).
- Attributes are separated by ";", e.g. attr: id $account$target.imageUrl ; image img.thumb

Character ranges and Text column templates (optional)
-----------------------------------------------------
Any macro that resolves to text accepts a Python-style range: $target.text[0:20], [:20], [5:], [-10:].
The end is exclusive; characters are counted after whitespace is collapsed.

A logdiv rule can customise the Text column with a template:

logdiv: div.message attr: text $target.text[0:30]\n$target.className ; id $account$target.id

- \n (two characters) becomes a line break. Attributes are separated by ";".
- The template is applied when the Explorer draws the table, using the saved config, so editing the
  rule also changes rows that were logged earlier. Rows are matched to a rule by their selector;
  if two rules share a selector, the first one with a text template wins.
- Reload the pages you log from after changing the extension so the new content script loads.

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

Event Explorer multi-selection and deletion
-------------------------------------------
- Click an event row to select only that event.
- Ctrl+click (or Cmd+click) toggles an individual event in the selection.
- Shift+click selects the visible sorted range from the selection anchor.
- Ctrl+Shift+click adds that range to the existing selection.
- Delete selected (N) asks for confirmation, then removes only those event
  records from their existing daily storage buckets. Selection identity includes
  account and timestamp as well as event ID, so imported IDs reused by another
  account do not collide.
- Clear selection removes the current multi-selection without changing the
  event currently shown in the details pane.
- Changing search/source/date filters clears selection; sorting preserves it.
- The delete operation is serialized with incoming event captures to avoid a
  stale daily-bucket write overwriting a concurrent capture.


New in this merged build
------------------------

Advanced logdiv syntax:
  logdiv: autotest1 a[href] 200 urlfilter: google chatgpt grok attr: text $target.text

- autotest1 selects the largest ancestor container (walking upward from the matched
  element) whose normalized text is within the supplied character limit.
- urlfilter: accepts one or more whitespace-separated URL substrings. Matching is
  case-insensitive and uses OR logic against the current page URL.
- urlfliter: (the alternate spelling used in earlier configuration) is also accepted.
- * means all page URLs and overrides any other terms in that urlfilter list.
- attr: continues to introduce the existing semicolon-separated attribute options.

Explorer table columns:
- A URL column displays each event's pageUrl.
- Right-click a table header to show/hide columns using checkboxes.
- Drag a header's right edge to resize its column.
- Column visibility and widths are saved in chrome.storage.local.
- The row-local Edit / Save / Cancel editor from the row-local-editor baseline is
  retained; saving updates the edited row rather than rebuilding the table.

Left pane (0.3.0)
-----------------
The Event details view now lives in a tab ("Details") of a left pane. The second tab, "Search in",
has one checkbox per table column plus a few extra fields; a row matches when the query is found
in at least one ticked field. Timestamp and LocalTS are off by default so search behaves as before.
Drag the splitter to resize the pane (double-click to reset, or use the arrow keys when it has focus).

Row click (0.3.1)
-----------------
Clicking a row now only restyles the existing rows (syncSelectionUI) instead of rebuilding the whole
table, so open row editors, scroll position and the Go-time scroll are left alone.

Search options and hit navigation (0.3.2)
-----------------------------------------
Left pane, "Search" tab, Options group:
  - Also show non-hit items: non-matching rows stay in the list (dimmed); matching rows are marked.
  - Search in items that have image only: only rows that show a thumbnail are considered (works with an empty query too).
  - Highlight hits: matching text is marked pure green in the list and in the Details tab.
The top bar has previous/next hit buttons (also F3 / Shift+F3) with a "n/total" counter.


msg: patterns and messages from other extensions (0.3.3)
--------------------------------------------------------
  msg: vul:visit "two words" /regex-\d+/i +required !excluded

  plain      case-insensitive substring; a message is accepted if ANY plain pattern matches
  "a b"      quotes keep spaces inside one pattern
  /re/flags  regular expression (flags i m s u)
  +pattern   must ALSO match (all + patterns are required)
  !pattern   must NOT match
  * (or message)  accept everything (the old `msg: message`); add ! patterns to exclude
Several msg: lines are OR-ed. No msg: line = nothing is recorded.

The same lines filter two channels:
  - page window.postMessage events (matched against "<origin> <data preview>")
  - messages from OTHER extensions (chrome.runtime.sendMessage(<this extension's id>, ...)).
    These are matched against a short header: the message's type, its tag and the sender's
    extension id (or the whole text if the message is a plain string). They are stored as
    source EXT events; the full payload is in the details under external.payload.
    Example sender: chrome.runtime.sendMessage(EE_ID, { type: "VUL_SEND_ITEM", tag: "vul:visit", record: rec })
    with this config line:  msg: vul:visit
    Pin one sender: msg: vul:visit +<sender extension id>


autotest2: ancestor chain text (0.3.4)
--------------------------------------
  logdiv: autotest2 <selector> <maxChars> [urlfilter: ...] [attr: ...]

The recorded text is the clicked (matched) element's text first, then its parent's, then its
grandparent's and so on, joined with "--":   own text--parent text--grandparent text
- Each level is that element's whole text (so outer levels repeat the inner words).
- Levels whose text equals the previous level's text (plain wrapper divs) are skipped.
- Climbing stops before <body>, after 30 levels, or before the total would exceed <maxChars>;
  the first level is always kept (cut to <maxChars>).
- linkText and href are recorded as for autotest1. autotest1 is unchanged.

GoTime Prev/Next without a full render (0.3.5)
----------------------------------------------
GoTime, Prev and Next now move the yellow marker and the selection between two existing rows
(rowsByEventId lookup + syncSelectionUI) instead of rebuilding the whole table. render() is only
used as a fallback when the target event has no row in the current table.
