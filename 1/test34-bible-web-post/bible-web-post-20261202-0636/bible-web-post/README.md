# bible-web-post

Backend + storage adapter that replaces localStorage with PostgreSQL.

## Files
- `schema.sql` – tables for users and user_notes
- `main.py` – FastAPI app (register, login, notes CRUD)
- `requirements.txt`
- `storage-adapter.js` – frontend drop-in that talks to the API

## Setup
1. Create the database and user (see earlier steps).
2. Apply the schema:
   ```
   psql -U bibleuser -d bibleweb -f schema.sql
   ```
3. Edit `main.py` and set the real DB password and a strong SECRET_KEY.
4. Install & run:
   ```
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
5. Include both scripts in the frontend (adapter after likes-patched.js):
   ```html
   <script src="likes-patched.js"></script>
   <script src="storage-adapter.js"></script>
   ```
6. After a successful `bibleLogin(...)`, call `biblePullFromServer()` to load the user’s notes into localStorage.
   Subsequent saves automatically push to the server (and keep the local copy).

## Endpoints
- POST /register          {username, password}
- POST /token             form: username, password  → JWT
- GET  /me                (Bearer token)
- GET  /api/notes         (Bearer token)
- POST /api/notes         (Bearer token) body = NoteIn
- DELETE /api/notes/{book}/{chapter}/{verse}
