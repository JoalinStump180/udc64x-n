recommend control text bar 's content;

logdiv: ytd-account-item-renderer
thisaccount:msedge
msg:message

----------------------------
hi ,when to manually in code, to control the active/deactive of the in-page selection   ?
You can control this manually in content.js, inside the in-page link interception mechanism.

I recommend adding a dedicated switch so you can activate/deactivate Part 2 without affecting Part 1 (URL-bar blocking).

1. Add a manual switch near the top of content.js
Find:

let urlSettings = { enabled: true, showPrompt: true, blockNavigation: false };

Add immediately below:

// Manually enable/disable in-page link interception
const ENABLE_IN_PAGE_SELECTION = true;

2. Modify interceptLinkNavigation()
Find:

function interceptLinkNavigation(event) {

Change it to:

function interceptLinkNavigation(event) {
  if (!ENABLE_IN_PAGE_SELECTION) return;

Keep the rest of the function unchanged.

3. How to control it
Setting

In-page link selection

true

Active

false

Inactive

For example:

const ENABLE_IN_PAGE_SELECTION = false;

4. Important distinction
This switch controls only Part 2.

Mechanism

Controlled by

Part 1: URL-bar blocking

background.js / blockNavigation

Part 2: In-page link selection

content.js / ENABLE_IN_PAGE_SELECTION

Therefore, you can have:

URL-bar blocking ON, in-page selection OFF.

URL-bar blocking ON, in-page selection ON.

Both OFF.

One final detail: After changing this constant, reload the extension and refresh the existing website tabs so the updated content script is loaded.

