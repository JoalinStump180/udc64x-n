# AI Chat Ask Logger — Supabase edition (0.4.1)

## Architecture

This package implements the split discussed in the Gemini session:

1. `content.js` captures and sends each event individually to the extension service worker (`background.js`). It does **not** make a Supabase HTTP request for every DOM event.
2. `background.js` normalizes each event using your existing record/key rules, writes it to IndexedDB, and queues the affected entity row for Supabase. The queue retries once per minute.
3. `explorer2.js` asks the background worker for conversations, asks, answers, and recycle items. The worker downloads Supabase data in pages of 1,000 rows and hydrates IndexedDB. Explorer then runs its existing JS search/filter/sort/tree/navigation/rendering against local data.
4. IndexedDB remains a local cache and offline fallback; Supabase is the cross-device persistent store.

The remote table is a single table, `public.ai_chat_items`, with one JSONB payload per logical entity. `item_key` is stable and unique per owner, so upserts are idempotent. Conversation, ask, answer, and recycle objects retain their existing field shapes.

## Files

- `content.js` — original capture script; event messages remain one-at-a-time.
- `background.js` — local normalization, Supabase Auth, queued upserts/deletes, batch fetch, and IndexedDB hydration.
- `explorer2.js` — original Explorer with remote batch-load integration; UI filtering/rendering remains local.
- `explorer2.html` / `explorer.html` — Explorer page (the alias exists because the popup originally expected `explorer.html`).
- `db.js` — original IndexedDB schema and key helpers.
- `popup.html` / `popup.js` — original options plus Supabase connection, migration, queue retry, and logout controls.
- `supabase_schema.sql` — SQL to create the table, indexes, grants, and RLS policy.
- `sync.html` / `sync.js` — `sync.js` is an explanatory stub because the uploaded source set did not contain the original manual-import implementation. Manual site-history import is not functional in this package.

The original manifest referenced `page-hook.js`, but that file was not in the uploaded source set. The uploaded `content.js` has its page-message listener disabled (`if (0)`), so the missing MAIN-world script reference was removed to avoid a missing-script load error. If your own project has a needed `page-hook.js` or working `sync.js`, merge those original files back before replacing your existing extension.

## Setup

### 1. Create the Supabase project and Auth user

1. Create a Supabase project.
2. In **Authentication -> Users**, create an email/password user for yourself (or enable sign-up and create one).
3. In **Project Settings -> API Keys**, copy the Project URL and the **publishable** key. A legacy `anon` key is also accepted.

Do not use a `secret` or `service_role` key in the extension. Those keys bypass RLS and must never be embedded in browser code.

### 2. Create the database table

Open **SQL Editor**, paste `supabase_schema.sql`, and run it.

The table uses RLS. Only an authenticated user can read or modify rows, and the policy limits access to rows whose `owner_id` equals that user's `auth.uid()`.

### 3. Load the extension

1. Extract this ZIP to a permanent folder.
2. Open `edge://extensions` (or `chrome://extensions`).
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the extracted folder.
5. Open the extension popup and enter:
   - Project URL
   - Publishable / anon key
   - Supabase Auth email
   - Supabase Auth password
6. Click **Save / sign in**.

The password is sent to Supabase Auth for login and is not saved by this extension. The access and refresh tokens are stored in `chrome.storage.local`.

### 4. Upload existing local data once

If you already have records in this browser's IndexedDB, click **Upload local archive**. This uploads the current local conversations, asks, answers, and recycle items in batches. Do this on each browser profile that contains local-only data.

New captured events are queued one at a time. If the browser is offline or Supabase is temporarily unavailable, queued operations remain in `chrome.storage.local`; the retry button or one-minute alarm can flush them later.

### 5. Open Explorer

Click **Open explorer**. Explorer requests remote data in 1,000-row pages. Filtering, text search, sorting, time windows, tree construction, sliders, and DOM rendering remain local in `explorer2.js`.

## Important behavior / limitations

- IndexedDB is retained as a local cache. This package does not remove or replace your IndexedDB schema.
- The first migration is explicit: click **Upload local archive** before expecting older local-only records to appear in the cloud.
- Supabase reads are cached in the service worker for up to 15 seconds. Reopen/reload Explorer to refresh after another device has made changes.
- This is batch loading, not a Supabase Realtime subscription. Changes made on another device appear on a later batch refresh.
- The service worker queues captured writes. The content script does not wait for a remote round-trip, so Supabase latency should not stall the chat page.
- The table stores full text in JSONB. Your Supabase account/project is responsible for retention, backup, and access security.
- An Auth user is required because the table policy is scoped by `auth.uid()`. The publishable key alone cannot read the table.
- Manual import from the current AI site's chat-history listing is not included because the uploaded files did not contain the original `sync.js`.

## Validation performed

- JavaScript syntax checked for `background.js`, `content.js`, `explorer2.js`, `popup.js`, and the included `sync.js` stub.
- No live Supabase connection test was possible because no project URL, publishable key, or Auth account was supplied.


### 0.4.1 reliability change

For each `log-ask`, the background worker now waits until the conversation and ask upsert operation has been persisted to `chrome.storage.local` before replying to the content script. The actual Supabase HTTP request remains asynchronous. The `log-ask` response includes `remoteQueued` and `remoteConfigured`; these indicate durable local queueing/configuration, not that the remote server has already acknowledged the write. Failed uploads remain queued for retry.
