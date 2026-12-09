# Church Directory App

A full-stack church directory admin tool: manage families and individuals, upload family/individual photos, import legacy directory data from PDF exports, and control access with per-tool permissions.

## Stack

- **Frontend:** React + Vite (`frontend/`)
- **Backend:** Node.js + Express (`backend/`)
- **Database:** MongoDB (via Mongoose)

## Branding

`frontend/public/favicon.svg` is a static generic placeholder (a cross) used until an admin sets a real one. Once signed in as an admin, the **Settings** page lets you drag and drop your organization's logo - it's stored in MongoDB, and a 50x50 favicon is auto-generated from it (scaled to fit without stretching) and used as the browser tab icon everywhere, including the sign-in page. No file changes needed for this; it's fully dynamic.

## Getting started

### 1. Backend

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` (not committed) and fill in real values:

```
PORT=5000
MONGO_URI=mongodb://<user>:<password>@<host>:27017?retryWrites=true&w=majority
JWT_SECRET=<a long random string>

# Google Workspace SMTP relay (SMTP AUTH + TLS) - see backend/.env.example for details
SMTP_HOST=smtp-relay.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<smtp-relay-username>
SMTP_PASS=<smtp-relay-password>
EMAIL_FROM="Church Directory <noreply@example.com>"

BACKEND_PUBLIC_URL=http://localhost:5000
FRONTEND_PUBLIC_URL=http://localhost:5173
```

The first admin account (the in-app "create user" flow needs an admin to already exist) is bootstrapped automatically on startup if `ADMIN_USERNAME`/`ADMIN_PASSWORD` are set in `.env` (idempotent - it only creates the account if that username doesn't exist yet, so it's safe to leave set). Without those vars, create it manually instead:

```bash
node scripts/createUser.js <username> <password> admin
```

Start the backend:

```bash
npm run dev
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server proxies `/api` to `http://localhost:5000`.

## Production deployment (Docker)

Three containers, built from `docker-compose.yml` at the repo root:

- `churchdirectory-frontend` - nginx serving the built React app, proxying `/api/*` internally to the backend so the browser only ever talks to one origin
- `churchdirectory-backend` - the Express API
- `churchdirectory-db` - official `mongo` image, with a named volume (`churchdirectory-db-data`) so data survives container restarts/recreation

```bash
cp .env.example .env    # fill in real values - see comments in the file
docker compose up -d --build
```

The app is then served on `http://<host>:${HTTP_PORT:-80}`.

If `ADMIN_USERNAME`/`ADMIN_PASSWORD` are set in `.env`, the first admin account is created automatically on startup (see comments in `.env.example`). Otherwise, bootstrap it manually:

```bash
docker compose exec churchdirectory-backend node scripts/createUser.js <username> <password> admin
```

Notes:
- `backend/.env` (local dev) and the root `.env` (Docker Compose) are separate files with an overlapping but not identical set of variables - see the comments in `.env.example` for what's different (notably `MONGO_ROOT_USERNAME`/`MONGO_ROOT_PASSWORD` for bootstrapping the db container, and `COOKIE_SECURE` for HTTP-only deployments without TLS yet).
- Auth cookies default to `Secure` (HTTPS-only) in production. If you don't have TLS in front of this yet, set `COOKIE_SECURE=false` in `.env` or login will silently never persist a session in the browser.
- To share one sign-in across subdomains (e.g. `members.` and `directory.`), set `COOKIE_DOMAIN` to the parent domain (e.g. `.example.org`). Unset, the cookie only works on the exact hostname used.
- The backend and db containers aren't published to the host by default (only reachable from the frontend container over the internal `churchdirectory-net` network) - only the frontend's port is exposed.

### Behind a reverse proxy (e.g. Nginx Proxy Manager)

`churchdirectory-frontend` joins a second, external Docker network (`npm-network` by default, set via `NPM_NETWORK_NAME` in `.env`) so a reverse proxy handling TLS can reach it directly by container name instead of going back out through the host's published port.

1. Make sure that network already exists - it's whatever Docker network your reverse proxy's own stack uses (`docker network ls` to check, or look at its compose file). Set `NPM_NETWORK_NAME` in `.env` to match.
2. In the proxy (e.g. NPM's UI), add a proxy host pointing at `churchdirectory-frontend` on port `80`, with SSL/Let's Encrypt handled there.
3. Leave `COOKIE_SECURE=true` - the browser's connection to the proxy is real HTTPS even though the proxy talks to this app over plain HTTP internally, and that's what the cookie's `Secure` flag actually depends on.
4. Set `BACKEND_PUBLIC_URL` and `FRONTEND_PUBLIC_URL` to the real public HTTPS domain configured in the proxy (both the same - see the "Public URLs" note above).
5. The `HTTP_PORT` host publish in `docker-compose.yml` can be left in place (harmless fallback for direct access) or removed if you want the app reachable only through the proxy.

## Layout: core + modules

The app is one backend and one frontend that host several church tools ("modules"). Shared pieces live in `core/`; each tool lives in `modules/<name>/` and is listed in `modules/index.js`:

- `backend/core/` - sign-in, users, site settings, mail, photo storage. `backend/modules/<name>/index.js` is the module's manifest: it mounts the module's API routes and runs any startup work.
- `frontend/src/core/` - login, the shared header/nav layout, the landing page, and the Users/Settings/Account pages. `frontend/src/modules/<name>/index.jsx` is the module's manifest: name and landing-page tile, its nav tabs, routes, and any Settings page sections.

URLs:

- `/` - list of the tools the user can use. A user with only one tool goes straight to it instead (and gets no home button), whatever hostname is used.
- `/directory/...` - Directory (families, dates, map, PDF import). The old top-level paths (`/families/:id`, `/dates`, `/map`, `/import`) redirect there.
- `/users`, `/settings`, `/account` - shared across tools.
- `/wall?key=...` - the wall display (unchanged).
- API paths are unchanged (`/api/families`, `/api/map`, `/api/wall`, `/api/settings/maps`, ...).

## Songs module

The song library: each song has its PowerPoint slides (shown in the browser as pictures), an optional full score (PDF), lyrics, authors, copyright, CCLI number, key, first note and keywords. Permissions: **Songs: Slides builder** (browse, view, download), **Song leader** (also verify fields; edit lyrics, key, first note, keywords; report problems), **Song admin** (also add/delete songs, replace files, edit everything).

- **Verification:** imported fields (title, song number, authors, copyright, lyrics, key, first note, CCLI) show amber until a song leader or admin clicks "Looks right" or edits them; each records who and when. The song list can filter to "Needs verification".
- **Song lists:** leaders build a list for a date and service (free-text name, default "Sunday AM"): songs and service items (Greeting, Prayer, ... - managed by song admins under **Setup**), each with an optional note, in drag/arrow order. **Publish** freezes the list and emails the slides builders (anyone with Songs: Slides builder); editing a published list doesn't change what's published until **Publish changes**, whose email lists what changed. Slides builders see published lists only. Leaders delete their own drafts; only song admins delete published lists (statistics come from published lists).
- **Test-site email:** the test stack sets `EMAIL_TEST_MODE=true`, so list emails go only to whoever published (marked [TEST]) - its users are a copy of the real ones.
- **Converter:** the `churchdirectory-converter` container (LibreOffice + Tesseract, `converter/`) renders slides to JPEGs and OCRs them, since the lyrics on the slides are pictures. It sits on an internal-only network with no internet access or credentials. Song files are stored on the `churchdirectory-songs` volume.
- **Adding songs:** song admins use **Add Song** (upload `.ppt`/`.pptx`, plus an optional full score). The title comes from the file name; tick "in our song book" to take the song number from the slides.
- **Bulk import** from the church's song folders (`Songs on PowerPoint` + `Sheet Music`), mounted read-only:

  ```bash
  docker compose run --rm --no-deps -v /path/to/songs:/import:ro churchdirectory-backend \
    node modules/songs/scripts/importSongs.js /import --sample 10     # pilot: 10 songs across the folders
  #   --pick "title|other"  specific files   --limit N   --concurrency N   --force (re-import)
  ```

  **Public domain:** the CCLI number field can say "Public domain". `node modules/songs/scripts/suggestPublicDomain.js [--apply]` suggests it for book/traditional songs with no copyright notice on the slides (Taylor Publications prints one for every song still in copyright) or only pre-1931 notice years, using writers' life dates from the slides or Wikidata (lookups cached; throttled to one a second). Each suggestion stays unverified, with a "Strong: ..." or "Check: ..." note saying why.

  Songs go into three collections: Songs of Faith & Praise, Traditional and Contemporary ("Other Contemporary Hymns" are filed as Contemporary). Only songs from the Songs of Faith & Praise folder get a song number (checked against `SFP index.xls`); numbers on other slides are ignored. Arrangements from publishers other than Taylor Publications are marked in the title, e.g. "Oceans (Acappella)". Already-imported files are skipped, so it can be re-run. A report is saved under `import-reports/` on the songs volume.

## Backups

`scripts/backup.sh` (or `scripts/backup.sh --test` for the test stack) saves the database, the family photos and the song files into a dated snapshot under `~/churchtools-backups/<prod|test>/` (change with `BACKUP_DIR`). Files unchanged since the previous snapshot are hard links, so every snapshot is a complete copy but only what changed takes new space. The newest 14 are kept (`KEEP=n` to change). A run takes under a minute.

Restoring:

- **Database:** copy the snapshot's `database/` folder into the backend container and run the restore script, e.g. `docker cp ~/churchtools-backups/prod/<snapshot>/database churchdirectory-backend:/app/restore` then `docker exec -it churchdirectory-backend node scripts/restoreDatabase.js /app/restore`.
- **Photos / song files:** copy a snapshot folder back into its volume, e.g. `docker run --rm -v churchdirectory-songs:/data -v ~/churchtools-backups/prod/<snapshot>/songs:/src:ro churchtools-backup rsync -a --delete /src/ /data/` (likewise `photos` -> `churchdirectory-photos`).

## Features

- Family/individual CRUD with dynamic spouse/child entries
- Drag-and-drop photo upload for families and individuals, stored directly in MongoDB as binary data (served via `/api/families/:id/photo` and `/api/families/:id/individuals/:index/photo`) so all family data lives in one place
- Search families by last name
- Import families from a legacy directory PDF export, including best-effort photo extraction, with a per-family review step before anything is saved
- Username/password login with per-tool permissions, ticked per user on the Users page (click a user):
  - **Global admin** - everything in every tool, plus Users and Settings
  - **Directory: View** - search and view families, Dates, Map (given to newly approved registrations)
  - **Directory: Admin** - also add/edit/delete/import families, review flagged families, see birth and anniversary years
  
  Permissions are read from the database on every request, so changes apply immediately. Each module declares its own permissions in its backend manifest (`backend/modules/<name>/index.js`). On first start after upgrading from the old admin/user roles, accounts are converted automatically (admin -> Global admin, user -> Directory: View). Everyone can change their own password.
- Self-service account registration: a visitor requests an account with their email/first/last name, confirms their email via a link, then waits for a global admin to approve or deny the request from the Users page. Approval emails a "Set Password" link; denial emails a notice to contact the Church Office.

## Notes

- `.env` files are intentionally not committed; copy `backend/.env.example` and fill in real values. It's the reference template for anyone setting up a new environment.
- `backend/scripts/migratePhotosToBlob.js` was a one-time migration from an earlier filesystem-based photo storage design; kept for reference.
- Registration/approval emails require a working SMTP config (see `backend/.env.example`). If sending fails, the affected request is left in its prior state (not silently marked verified/approved/denied) so it can be retried once email is working.

## License

Copyright (c) 2026, Centerville Church of Christ. Released under the [BSD 3-Clause License](LICENSE).
