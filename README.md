# Pornigo — integrated catalogue build

Pornigo is an adult-only video discovery frontend. Video files remain on their original providers; Pornigo stores provider metadata and the provider's permitted embed URL. It does not download, copy, or re-host videos.

## What is included

- Existing video discovery interface, search, categories, tags, performers, studios, related videos, and store directory.
- Fixed route-race handling: each route owns an AbortController and stale responses cannot render into a different page.
- Performer profile rendering for documented fields when the provider supplies them. Unknown fields are not guessed.
- Content-report email links generated from the server-configured `CONTACT_EMAIL`; there is no misleading fake submission backend.
- Server-rendered video metadata and a safe JSON bootstrap object, so the browser does not immediately request the same video details again.
- Cloudflare D1 schema and migrations for a persistent video catalogue.
- Scheduled catalogue synchronization every three hours, plus a protected manual Sync Now / Continue action.
- Incremental updates through AdultEmbed's documented `updated_since` + `sort=updated` search parameters.
- Removed-video reconciliation through the provider's documented `/videos/removed` endpoint.
- Responsive administration dashboard at `/admin` with catalogue statistics and recent synchronization logs.
- HMAC-signed, HTTP-only, Secure, SameSite=Strict admin session cookies; password and session secret are server-side only.
- Sitemaps split into static and video sitemap files when D1 is configured.

## Important catalogue scope

The first bootstrap imports the **10 newest pages** by default (up to 1,000 videos at 100 per page). This is intentional: importing a 300,000+ item historical catalogue in one Worker execution would exceed practical execution limits. After the bootstrap sample, Pornigo switches to incremental updates and adds newly changed/published videos. The bootstrap limit can be adjusted with `SYNC_BOOTSTRAP_MAX_PAGES`, and the per-execution page budget with `SYNC_MAX_PAGES_PER_RUN`.

The local D1 catalogue powers the dedicated **New Videos** page and latest-video sections. General search, provider taxonomy, trending and related-video requests continue to use AdultEmbed directly so a partial local catalogue does not hide the rest of the provider's global catalogue.

Each scheduled run processes at most four search pages by default (up to 400 records). If more pages remain, its page cursor is saved and the next scheduled/manual run resumes safely. Incremental sync checkpoints are advanced only after the current query has been fully processed. A ten-minute overlap is used on the next incremental query to reduce the chance of missing records around the checkpoint boundary.

## Provider API

- API landing page: https://adultembed.com/api/v1/
- OpenAPI specification: https://adultembed.com/api/v1/openapi.json
- API docs: https://adultembed.com/api/docs/
- Terms: https://adultembed.com/terms/

The landing page specifies `https://adultembed.com/api/v1`, while the OpenAPI `servers` field currently specifies `https://pornalizer.app/api/v1`. The project defaults to the documented landing-page base URL and allows `ADULT_EMBED_API_BASE_URL` to be changed. API requests can use either provider hostname. Thumbnail and embed URLs are validated separately and currently allow only `adultembed.com` and `pornalizer.app` over HTTPS. The live API/player has not been tested end-to-end from this ZIP build; run the live checks below before public launch.

## Required Cloudflare setup

### 1. Create the D1 database

From the project directory, run:

```bash
npx wrangler d1 create pornigo-db
```

Cloudflare prints a real `database_id`. Open `wrangler.jsonc` and replace the placeholder value:

```json
"database_id": "00000000-0000-0000-0000-000000000000"
```

with the actual ID from your Cloudflare account. Do not leave the placeholder for deployment.

### 2. Apply the database migration

For local development:

```bash
npx wrangler d1 migrations apply pornigo-db --local
```

For the remote Cloudflare database:

```bash
npx wrangler d1 migrations apply pornigo-db --remote
```

### 3. Configure the admin secrets

Generate a long random session secret (at least 32 characters). Set both values using Wrangler secrets:

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put ADMIN_SESSION_SECRET
```

Set the report/removal contact email:

```bash
npx wrangler secret put CONTACT_EMAIL
```

Never put these values in `wrangler.jsonc`, frontend JavaScript, or GitHub source code. If using a local `.dev.vars` file, keep it out of Git and do not share it:

```dotenv
ADMIN_PASSWORD="choose-a-long-unique-password"
ADMIN_SESSION_SECRET="replace-with-at-least-32-random-characters"
CONTACT_EMAIL="your-report-address@example.com"
PUBLIC_SITE_URL="https://your-real-domain.example"
```

### 4. Local testing

Install the declared development dependency and prepare local D1:

```bash
npm install
npx wrangler d1 migrations apply pornigo-db --local
npm test
npx wrangler dev
```

Open the local `/` website, then `/admin`. Configure local secrets first. Log in and use Sync Now. Check the browser console, Worker terminal, thumbnails, and provider playback. The tests in this repository use mocks; they do not prove the live player works.

### 5. Deploy when ready

Only after replacing the D1 database ID, applying remote migrations, configuring secrets, running local tests and checking live API/player behavior:

```bash
npx wrangler d1 migrations apply pornigo-db --remote
npx wrangler deploy
```

Cloudflare Cron Triggers are configured in `wrangler.jsonc` as `0 */3 * * *` (every three hours). After deployment, verify the trigger is shown in the Worker settings and inspect Worker logs after its first run.

## Admin dashboard

Open `/admin`. Sign in with `ADMIN_PASSWORD`. The dashboard includes total/active/removed counts, latest sync status, error information, and recent run logs.

- **Sync Now** starts a manual batch.
- **Retry / Continue** starts the next batch from the persisted page cursor. It is also how a partial bootstrap or incremental run resumes before the next Cron execution.
- The dashboard polls status and run history while open.

If `ADMIN_PASSWORD` or `ADMIN_SESSION_SECRET` is not configured, login is intentionally disabled. The session secret must be at least 32 characters. The login endpoint applies a D1-backed rate limit of eight attempts per IP hash per 15-minute window. A Cloudflare rate-limiting rule is still recommended as an additional edge control.

## Content, privacy and legal notes

The age confirmation in the current frontend is a click-through gate, **not strong age verification** and may not meet the legal requirements in every jurisdiction. Terms, privacy, age assurance, content provenance, consent/age compliance, reporting and takedown procedures require legal review before public launch. Display only lawful, consensual adult content. Do not bypass provider access controls or remove required provider advertising. Third-party providers receive visitor network information when their thumbnails or players load.

## Tests and verification boundaries

Run:

```bash
npm test
```

The automated suite uses mocked provider and D1 fixtures. It covers parameter allowlists, URL validation, route metadata, report configuration injection, admin authentication, sync cursor behavior, duplicate upsert behavior and removed records. It does **not** substitute for checking an actual Cloudflare D1 database, actual Cron execution, real AdultEmbed responses, browser playback, legal compliance, or production performance.

## Not implemented in this build

- Full historical import of the entire AdultEmbed archive; initial import is capped to the newest 1,000 records by default.
- An owned video upload/storage pipeline (intentionally excluded; videos are not re-hosted).
- Affiliate network integrations or a finished store/product catalogue; current store data remains in `public/catalog.json`.
- A backend email/report submission queue; reporting uses a server-configured `mailto:` link.
- Strong age verification. The existing click-through gate is not sufficient as a legal age-assurance system.
- Verified live playback and live Cloudflare deployment; neither is claimed as tested in this deliverable.


## Temporary public safety quarantine

The current public frontend is intentionally in fail-closed quarantine mode. Video result lists are hidden and direct video pages do not load provider players, thumbnails, or third-party video URLs. This is a temporary measure because the current live catalogue/player behavior has not been verified. It does not delete or modify any D1 records and does not stop the admin dashboard or synchronization jobs. Do not re-enable public video rendering until representative API records and player behavior have been independently checked, and any provider-required advertising remains intact.
