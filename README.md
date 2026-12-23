# Pornigo — integrated catalogue build

Pornigo is an adult-only video discovery frontend. Video files remain on their original providers; Pornigo stores provider metadata and permanent provider player references. It does not download, copy, or re-host videos.

## What is included

- Video discovery interface, search, curated categories, tags, performers, studios, related videos, and store directory.
- Route-race handling: each route owns an AbortController and stale responses cannot render into a different page.
- Performer profile rendering for documented fields when the provider supplies them.
- Content-report email links with a server-configured support address.
- Server-rendered video metadata and a safe JSON bootstrap object.
- Cloudflare D1 schema, catalogue synchronizer, incremental updates and removed-video reconciliation.
- Scheduled catalogue synchronization every three hours, plus protected manual Sync Now / Continue actions.
- Responsive administration dashboard at `/admin`.
- HMAC-signed, HTTP-only, Secure, SameSite=Strict admin session cookies.

## Public catalogue scope

When D1 is configured, **all public video listings** — homepage trending, popular, recent and random sections, search, categories, tags, performers, studios and related videos — come from the local safety-filtered D1 catalogue. Public pages do not fall back to the provider's raw, unreviewed video-search feed.

The initial import is capped to the 10 newest pages by default (up to 1,000 records), then scheduled incremental synchronization adds changed/new records. This is intentionally not a full import of the provider's 300,000+ historical archive. The visible catalogue count is the number of records currently stored locally and passing Pornigo's metadata quarantine, not the total number of videos in AdultEmbed.

The metadata quarantine excludes records with leak-related terms in titles, descriptions, tags or category metadata. This is a conservative metadata filter, not human content moderation or a legal verification of consent, age or ownership. Records may still be inaccurate or unsuitable; review and takedown processes remain necessary.

## Player behavior and browser navigation

A video page displays its metadata and a Play button without loading a third-party player. After the visitor presses Play, the Worker requests a short-lived, domain-bound player URL from AdultEmbed's documented `POST /api/videos/{id}/get-embed/` endpoint. Signed URLs are not stored in D1; they are requested on demand.

The player is third-party content and can display AdultEmbed's own advertisements. Pornigo does not cover or remove advertisements displayed inside the player. The iframe is sandboxed and does not grant top-level navigation or popup permissions. The video page also provides a persistent **Back to Home** control that returns to the homepage with one tap.

A browser's Back/Forward history can include navigations inside an iframe as well as the top-level page. Therefore an external player that performs its own challenge or interstitial navigations may still consume browser Back steps. This is controlled by the third-party player and browser session-history behavior, not by Pornigo's SPA router. The explicit Back to Home control is the reliable one-tap exit from any player state.

## Provider API

- API documentation: https://adultembed.com/api/docs/
- API landing page: https://adultembed.com/api/
- Terms: https://adultembed.com/terms/

The API adapter validates provider responses and only accepts HTTPS media references from the configured AdultEmbed host. The site requests signed player URLs on demand; the provider documents a limit of 60 signed-embed requests per minute per IP. Other API endpoints are subject to the provider's published terms and limits. Do not bypass provider access controls or required advertising.

## Required Cloudflare setup

### 1. D1 database

Create the database if needed:

```bash
npx wrangler d1 create pornigo-db
```

Set the resulting database ID in `wrangler.jsonc`, then apply migrations:

```bash
npx wrangler d1 migrations apply pornigo-db --remote
```

### 2. Runtime secrets

Set `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` (at least 32 characters), and `CONTACT_EMAIL` as Cloudflare Worker **Runtime** secrets/variables. Never put passwords or session secrets in `wrangler.jsonc`, frontend JavaScript or GitHub source code.

### 3. Local tests and deployment

```bash
npm install
npm test
npx wrangler deploy
```

Cloudflare Cron Triggers are configured as `0 */3 * * *` (every three hours). The automated GitHub Actions workflow runs the test suite and the Cloudflare deployment pipeline.

## Admin dashboard

Open `/admin` and sign in with `ADMIN_PASSWORD`. The dashboard includes total/active/removed counts, latest sync status, error information and recent run logs.

- **Sync Now** starts a manual synchronization batch.
- **Retry / Continue** resumes from the persisted page cursor.
- The dashboard polls status and run history while open.

The login endpoint applies a D1-backed rate limit. A Cloudflare rate-limiting rule is also recommended.

## Content, privacy and legal notes

The current age confirmation is a click-through gate, **not strong age verification** and may not meet legal requirements in every jurisdiction. Terms, privacy, age assurance, content provenance, consent/age compliance, reporting and takedown procedures require legal review before public launch. Display only lawful, consensual adult content. Thumbnails and players are third-party resources and may receive visitor network information.

## Tests and verification boundaries

Run:

```bash
npm test
```

The automated suite uses mocked provider and D1 fixtures. It covers API validation, signed player-link handling, D1-only public listing routes, report configuration, admin authentication, sync cursor behavior, duplicate upsert behavior and removed records. It does **not** substitute for checking the production D1 database, real AdultEmbed playback on supported browsers, legal compliance or production performance.

## Not implemented

- Full historical import of the entire AdultEmbed archive; initial import is limited to the newest 1,000 records by default.
- Human review of every catalogue entry or an automated legal consent verification system.
- Strong age verification.
- Owned video upload/storage (intentionally excluded).
- Affiliate network integrations or a finished store/product catalogue; current store data remains in `public/catalog.json`.
- A backend report-submission queue; reporting uses a configured `mailto:` link.
