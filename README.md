# Pornigo — global discovery catalogue

Pornigo is an adults-only discovery frontend. It indexes scene metadata and opens the corresponding source watch page; it does not download, copy, or re-host video files.

## Current discovery source

The public catalogue is connected to the Perverzija DB API at https://api.perverzija.com/v1. Its published documentation currently describes a global catalogue of more than 424,000 scenes, with studio, performer, tag, duration, cover and source-watch metadata. The service refreshes its index approximately every three hours, allows keyless access up to 120 requests per minute, and permits commercial and non-commercial metadata display with visible attribution and a link back to its watch page or database.

- API docs: https://db.perverzija.com/api/docs
- Terms: https://db.perverzija.com/api/docs/terms
- Data model: https://db.perverzija.com/api/docs/objects

Pornigo requests scene pages through a server-side adapter, normalizes provider IDs into namespaced IDs, validates HTTPS links and source cover hosts, caches responses at the edge, and displays the required source attribution. Cards link directly to the returned watch page in the same tab, so the browser Back action returns to Pornigo. Pornigo does not iframe an unverified watch page or try to extract its media stream.

Coverage note: this is a large studio-scene index, not a claim that every user-uploaded clip on every adult tube site is represented. Each additional provider must have a documented API/feed or expressly permitted integration, and its own watch/preview behavior must be tested before it is enabled. ThePornDB also publishes an API, but it requires a Bearer token and its commercial metadata-display terms have not been confirmed for Pornigo, so it is not enabled. Each additional platform needs an explicit API/feed or embedding permission check before activation. Pornhub's bulk export could not be downloaded or verified in this environment. No scraping, access-control bypass, IP substitution, or re-hosting is used.

## Previews and playback

Cards show the source cover as the static preview. When a provider supplies a separate HTTPS preview clip on an approved host, the card can play it muted on hover or keyboard focus. The current Perverzija scene schema documents a cover image but does not document a separate preview-video field, so animated preview clips are not currently guaranteed. A video URL is never fabricated from a thumbnail.

Opening a card navigates directly to the original source watch page. There is no separate Pornigo Play video or Back to Home control. Since the visitor leaves Pornigo in the same tab, a normal browser Back action returns to the previous Pornigo page. Any navigation after that occurs on the source site itself and is outside Pornigo's control.

## Architecture

- src/perverzija.js: source adapter, URL validation, metadata normalization, query validation, pagination and attribution.
- src/worker.js: public discovery, taxonomy, autocomplete and performer API routes.
- public/app.js: search, cards, optional hover preview behavior and SPA navigation.
- public/index.html: responsive visual identity and site shell.
- Legacy AdultEmbed/D1 sync files remain in the repository for historical/admin migration context, but they are no longer the public discovery source and scheduled syncing is disabled.

## Local development and deployment

Requires Node.js 20 or newer.

```bash
npm install
npm test
npx wrangler deploy
```

D1 remains bound for the admin login rate limiter and historical records; it is not used as the current public video catalogue. Keep ADMIN_PASSWORD, ADMIN_SESSION_SECRET (at least 32 characters), and CONTACT_EMAIL in Cloudflare Worker runtime secrets/variables. Never commit secrets.

## Content, privacy and legal notes

The current age confirmation is a click-through gate, not strong age verification. Terms, privacy, age assurance, content provenance, consent/age compliance, reporting and takedown procedures require legal review before public launch. Display only lawful, consensual adult content. Source thumbnails and watch pages are third-party resources and may receive visitor network information. Respect provider terms and removal requests.

## Verification boundaries

Automated tests use mocked API responses and a fake D1 database. They verify adapter normalization, HTTPS validation, query validation, source attribution, route behavior and legacy admin/session behavior. They do not prove that the external source API or every watch page is always available, verify human consent/age, or replace live Android playback and legal testing.

