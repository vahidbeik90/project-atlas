import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { adultembed, video, getApiBase } from "../src/adultembed.js";
import { runCatalogueSync } from "../src/sync.js";
import { normalizeScene, listScenes as listPerverzijaScenes, listTaxonomy as listPerverzijaTaxonomy, getPerformer as getPerverzijaPerformer, getScene as getPerverzijaScene, listTagScenes as listPerverzijaTagScenes } from "../src/perverzija.js";
import { FakeD1 } from "./fake-d1.mjs";
import { env as assetEnv, raw, calls } from "./serve.mjs";

// Adapter validation and URL allowlists.
const normalized = video(raw);
assert.equal(normalized.thumbnail, null);
assert.equal(video({ id: 3, thumbnail: "https://pornalizer.app/media/thumbnails/webp/test.webp" }).thumbnail,
  "https://pornalizer.app/media/thumbnails/webp/test.webp", "the official alternate thumbnail host must remain usable");
assert.equal(video({ id: 3, thumbnail: "https://pornalizer.app.evil.test/thumb.webp" }).thumbnail, null,
  "thumbnail host matching must use exact hostnames");
assert.ok(normalized.player_url);
assert.equal(video({ id: 4, preview_url: "https://adultembed.com/previews/4.mp4" }).preview_url, "https://adultembed.com/previews/4.mp4");
assert.equal(video({ id: 4, preview_url: "https://evil.example/preview.mp4" }).preview_url, null, "preview URLs must use the same strict provider allowlist");
assert.equal(video({ id: 2, embed: { url: "javascript:alert(1)" } }).player_url, "https://adultembed.com/player/embed/2/");
assert.equal(video({ id: 2, embed: { url: "https://pornalizer.app:8443/player/2" } }).player_url, "https://adultembed.com/player/embed/2/");
assert.equal(video({ id: "bad", embed: { url: "https://pornalizer.app/player/1" } }).id, null);
assert.equal(getApiBase({ ADULT_EMBED_API_BASE_URL: "https://evil.example/api/v1" }), "https://adultembed.com/api/v1");
assert.equal(getApiBase({ ADULT_EMBED_API_BASE_URL: "https://adultembed.com:8443/api/v1" }), "https://adultembed.com/api/v1");
assert.equal(getApiBase({ ADULT_EMBED_API_BASE_URL: "https://pornalizer.app/api/v1" }), "https://adultembed.com/api/v1");


// Multi-source metadata adapter: Perverzija DB records must resolve to a safe source URL.
const sourceScene = {
  id: 1611928, title: "Studio - Performer - Scene", scene_title: "Scene",
  kind: "scene", description: "A source-provided scene synopsis.", release_date: "2026-10-26", added_date: "2026-10-27",
  duration: 1849, studio: { slug: "sample-studio", name: "Sample Studio" },
  performers: [{ slug: "sample-performer", name: "Sample Performer" }],
  tags: [{ slug: "romance", name: "Romance" }],
  cover: "https://cdn.perverzija.com/covers/scene.webp",
  urls: { watch: "https://tube.perverzija.com/watch/1611928", page: "https://db.perverzija.com/scene/1611928" }
};
const sourceNormalized = normalizeScene(sourceScene);
assert.equal(sourceNormalized.id, "pvdb-1611928");
assert.equal(sourceNormalized.provider, "perverzija");
assert.equal(sourceNormalized.source_url, sourceScene.urls.watch);
assert.equal(sourceNormalized.thumbnail, sourceScene.cover);
assert.equal(normalizeScene({ ...sourceScene, cover: "https://delivery.kickass.com/covers/scene.jpg" }).thumbnail, "https://delivery.kickass.com/covers/scene.jpg", "documented studio CDN cover images must remain visible");
assert.equal(sourceNormalized.duration, "30:49");
assert.equal(sourceNormalized.tag_slugs[0], "romance");
assert.equal(sourceNormalized.description, "A source-provided scene synopsis.", "source scene descriptions should be kept for display");
assert.equal(sourceNormalized.views, null, "unknown source views must remain unreported");
assert.equal(normalizeScene({ ...sourceScene, views: 24500 }).views, 24500, "a source-reported view count should be preserved when explicitly supplied");
assert.equal(normalizeScene({ ...sourceScene, views: "not-a-number" }).views, null, "invalid source view values must be ignored");
assert.equal(normalizeScene({ ...sourceScene, duration: null }).duration_seconds, null, "null durations must remain unknown instead of becoming 0:00");
assert.equal(normalizeScene({ ...sourceScene, duration: null }).duration, "", "unknown durations must not render as 0:00");
assert.equal(normalizeScene({ ...sourceScene, urls: { watch: null, official: null, page: "https://db.perverzija.com/scene/1611928" } }), null,
  "database-only records must not appear as playable videos");
assert.equal(normalizeScene({ ...sourceScene, urls: { watch: null, official: "https://adulttime.com/videos/example" } }), null,
  "official-only destinations are excluded so paid studio pages are never used as playback fallbacks");
assert.equal(normalizeScene({ ...sourceScene, urls: { watch: null, official: "https://faphouse.com/videos/example" } }).source_url,
  "https://faphouse.com/videos/example", "covered public FapHouse video pages should remain discoverable when the API has no watch URL");
assert.equal(normalizeScene({ ...sourceScene, cover: null }), null,
  "scenes without a real source cover must be excluded instead of showing a fake poster");
assert.equal(normalizeScene({ ...sourceScene, cover: "https://cdn.perverzija.com/covers/scene.webp", urls: { watch: null, official: null } }), null,
  "scenes without a public watch URL must be excluded");
assert.equal(normalizeScene({ ...sourceScene, urls: { watch: "javascript:alert(1)" } }), null,
  "unsafe watch URLs must be excluded");
assert.equal(normalizeScene({ ...sourceScene, cover: "https://cdn.perverzija.com.evil.test/cover.jpg" }), null,
  "scenes with an untrusted cover host must be excluded");

const analSceneOne = { ...sourceScene, id: 1611930, scene_title: "Anal Punishment", tags: [{ slug: "anal", name: "Anal" }, { slug: "anal-sex", name: "Anal Sex" }], performers: [{ slug: "female-one", name: "Female One", gender: "female" }, { slug: "male-one", name: "Male One", gender: "male" }] };
const analSceneTwo = { ...sourceScene, id: 1611931, scene_title: "A Good Old Fashioned Orgy", tags: [{ slug: "anal", name: "Anal" }, { slug: "anal-masturbation", name: "Anal Masturbation" }, { slug: "orgy", name: "Orgy" }], performers: [{ slug: "female-two", name: "Female Two", gender: "female" }, { slug: "male-two", name: "Male Two", gender: "male" }, { slug: "male-extra", name: "Male Extra", gender: "male" }, { slug: "female-extra", name: "Female Extra", gender: "female" }] };
const lesbianMixedScene = { ...sourceScene, id: 1611932, scene_title: "Girl on Girl", tags: [{ slug: "lesbian", name: "Lesbian" }, { slug: "girl-girl", name: "Girl Girl" }], performers: [{ slug: "female-three", name: "Female Three", gender: "female" }, { slug: "male-three", name: "Male Three", gender: "male" }] };
const lesbianScene = { ...sourceScene, id: 1611933, scene_title: "Girl on Girl", tags: [{ slug: "lesbian", name: "Lesbian" }, { slug: "girl-girl", name: "Girl Girl" }], performers: [{ slug: "female-four", name: "Female Four", gender: "female" }, { slug: "female-five", name: "Female Five", gender: "female" }] };

const categoryFilterCases = [
  ["solo", "solo", "Solo Session", "solo-play", 1],
  ["oral", "oral", "Oral Scene", "cunnilingus", 2],
  ["blowjob", "blowjob", "Deepthroat Scene", "deepthroat", 2],
  ["anal", "anal", "Anal Punishment", "anal-sex", 2],
  ["lesbian", "lesbian", "Girl on Girl", "girl-girl", 2, "female"],
  ["bdsm", "bdsm", "Bondage Session", "bondage", 2],
  ["masturbation", "masturbation", "Masturbation", "self-pleasure", 1],
  ["rough-sex", "rough-sex", "Rough Sex", "rough-sex-scene", 2],
  ["handjob", "handjob", "Handjob Scene", "hand-job", 2],
  ["footjob", "footjob", "Footjob Scene", "feet-job", 2],
  ["threesome", "threesome", "Threesome Scene", "threeway", 3],
  ["group-sex", "group-sex", "Group Sex Orgy", "orgy", 4],
  ["interracial", "interracial", "Interracial Scene", "interracial", 2],
  ["cosplay", "cosplay", "Cosplay Scene", "cosplay", 2],
  ["outdoor", "outdoor", "Outdoor Scene", "public-sex", 2],
  ["fetish", "fetish", "Fetish Scene", "latex-fetish", 2],
  ["toys", "toys-play", "Sex Toys Scene", "vibrator", 2]
];
const categoryApiFixtures = Object.fromEntries(categoryFilterCases.map(([slug, tagSlug, title, evidenceTag, count, gender]) => {
  const people = Array.from({ length: count }, (_, index) => ({
    slug: `category-${slug}-${index}`, name: `Category ${slug} ${index}`,
    gender: gender || (index % 2 ? "male" : "female")
  }));
  const baseId = slug === "anal" ? 1611930 : slug === "lesbian" ? 1611933 : 1612000 + categoryFilterCases.findIndex(item => item[0] === slug) * 2;
  const good = { ...sourceScene, id: baseId, scene_title: title, tags: [{ slug: tagSlug, name: tagSlug }, { slug: evidenceTag, name: evidenceTag }], performers: people };
  const bad = { ...sourceScene, id: baseId + 1, scene_title: "A Generic Scene", tags: [{ slug: tagSlug, name: tagSlug }], performers: people };
  return [tagSlug, [good, bad]];
}));
assert.ok(normalizeScene(categoryApiFixtures.solo[0]), "solo fixture should normalize into a displayable scene");

const originalFetchForSource = globalThis.fetch;
let perverzijaRequest = "";
globalThis.fetch = async (url, options) => {
  perverzijaRequest = String(url);
  assert.match(options.headers["user-agent"], /Pornigo/);
  const parsed = new URL(url);
  const sourcePath = parsed.pathname.replace("/v1", "");
  const categoryPath = sourcePath.match(/^\/tags\/([^/]+)\/scenes$/);
  if (categoryPath && categoryApiFixtures[categoryPath[1]]) {
    const page = Number(parsed.searchParams.get("page") || 1);
    const data = categoryPath[1] === "anal"
      ? [analSceneOne, analSceneTwo]
      : categoryPath[1] === "lesbian"
        ? [lesbianMixedScene, lesbianScene]
        : categoryApiFixtures[categoryPath[1]];
    return Response.json({ data, meta: { total: data.length, page, per_page: 100, pages: 1 }, links: { next: null } });
  }
  if (sourcePath.startsWith("/tags/")) { const slug = sourcePath.split("/")[2]; const valid = ["solo","oral","blowjob","anal","lesbian","bdsm","masturbation","rough-sex","handjob","footjob","threesome","group-sex","interracial","cosplay","outdoor","fetish","toys-play"]; return valid.includes(slug) ? Response.json({ data: { slug, name: slug, scene_count: 10 } }) : new Response("not found", { status: 404 }); }
  if (parsed.pathname.endsWith("/scenes/1611928")) return Response.json({ data: sourceScene });
  if (parsed.pathname.endsWith("/performers/sample-performer")) {
    return Response.json({ data: {
      name: "Sample Performer", gender: "female", aliases: ["Sample Alias"], scene_count: 7,
      first_scene: "2020-01-01", last_scene: "2026-10-27",
      studios: [{ name: "Sample Studio", slug: "sample-studio", scenes: 3 }],
      costars: [{ name: "Other Performer", slug: "other-performer", scenes: 2 }],
      top_tags: [{ name: "Romance", slug: "romance", scenes: 4 }],
      urls: { watch: "https://tube.perverzija.com/stars/sample-performer/", page: "https://db.perverzija.com/performer/sample-performer" }
    } });
  }
  return Response.json({
    data: [sourceScene],
    meta: { total: 1, page: 1, per_page: 24, pages: 1 },
    links: { next: null }
  });
};
const sourceDetail = await getPerverzijaScene("1611928");
assert.equal(sourceDetail.body.id, "pvdb-1611928");
assert.equal(sourceDetail.body.source_url, sourceScene.urls.watch);
const sourceListing = await listPerverzijaScenes(new URLSearchParams("query=sample&sort=newest&per_page=24"));
assert.equal(sourceListing.status, 200);
assert.equal(sourceListing.body.results[0].id, "pvdb-1611928");
assert.equal(sourceListing.body.source, "perverzija");
const rejectedDeepPage = await listPerverzijaScenes(new URLSearchParams("page=51"));
assert.equal(rejectedDeepPage.status, 400, "catalogue API requests beyond page 50 must be rejected before contacting the source");
assert.ok(perverzijaRequest.startsWith("https://api.perverzija.com/v1/scenes?"));
assert.equal(new URL(perverzijaRequest).searchParams.get("q"), "sample");
await listPerverzijaScenes(new URLSearchParams("categories=toys"));
assert.equal(new URL(perverzijaRequest).pathname, "/v1/tags/toys-play/scenes", "global category filters must use the exact source tag endpoint");
const strictAnalSearch = await listPerverzijaScenes(new URLSearchParams("categories=anal"));
assert.deepEqual(strictAnalSearch.body.results.map(item => item.external_id), ["1611930"], "global search category filters must reject misclassified scenes too");
assert.equal(new URL(perverzijaRequest).pathname, "/v1/tags/anal/scenes");
const exactAnal = await listPerverzijaTagScenes("anal", new URLSearchParams("page=1&per_page=36"));
assert.equal(exactAnal.status, 200);
assert.deepEqual(exactAnal.body.results.map(item => item.external_id), ["1611930", "1611931"]);
assert.equal(new URL(perverzijaRequest).pathname, "/v1/tags/anal/scenes", "tag pages must use the dedicated exact-tag endpoint");
assert.equal(new URL(perverzijaRequest).searchParams.get("per_page"), "100", "two source pages are combined into each Pornigo page");
const exactLesbian = await listPerverzijaTagScenes("lesbian", new URLSearchParams("page=1&per_page=36"), { category: true });
assert.deepEqual(exactLesbian.body.results.map(item => item.external_id), ["1611933"], "lesbian category must exclude scenes with male performers");
assert.equal(exactLesbian.body.results.some(item => item.external_id === "1611932"), false, "lesbian category must exclude mixed-gender cast");
for (const [slug, tagSlug] of categoryFilterCases) {
  const filtered = await listPerverzijaTagScenes(slug, new URLSearchParams("page=1&per_page=36"), { category: true });
  assert.equal(filtered.status, 200, `${slug} category request should succeed`);
  assert.equal(filtered.body.results.length, 1, `${slug} must reject primary-tag-only false positives; url=${perverzijaRequest}; body=${JSON.stringify(filtered.body)}`);
  assert.equal(filtered.body.results[0].tag_slugs.includes(tagSlug), true, `${slug} result must retain its exact source category tag`);
}

// Filtered catalogue pages are filled from subsequent provider pages instead
// of returning inconsistent 9/14-item pages after invalid records are removed.
const categoryMockFetch = globalThis.fetch;
const pagedScene = (id, duration = 2700) => ({
  ...sourceScene, id, duration, scene_title: `Paged scene ${id}`, title: `Paged scene ${id}`
});
globalThis.fetch = async url => {
  perverzijaRequest = String(url);
  const parsed = new URL(url);
  if (parsed.pathname === "/v1/scenes" && parsed.searchParams.has("min_duration")) {
    const page = Number(parsed.searchParams.get("page") || 1);
    return Response.json({
      data: [300, 600, 1800, 2700].map((duration, index) => pagedScene(1810000 + index, duration)),
      meta: { total: 4, page, per_page: 100, pages: 1 },
      links: { next: null }
    });
  }
  if (parsed.pathname === "/v1/scenes") {
    const page = Number(parsed.searchParams.get("page") || 1);
    const data = Array.from({ length: 40 }, (_, index) => pagedScene(1800000 + (page - 1) * 40 + index));
    return Response.json({
      data,
      meta: { total: 120, page, per_page: 100, pages: 3 },
      links: { next: page < 3 ? `https://api.perverzija.com/v1/scenes?page=${page + 1}` : null }
    });
  }
  return categoryMockFetch(url);
};
const filledPageOne = await listPerverzijaScenes(new URLSearchParams("page=1&per_page=36"));
const filledPageTwo = await listPerverzijaScenes(new URLSearchParams("page=2&per_page=36"));
assert.equal(filledPageOne.body.results.length, 36, "first catalogue page must be filled to 36 valid scenes");
assert.equal(filledPageTwo.body.results.length, 36, "second catalogue page must be filled to 36 valid scenes");
assert.equal(filledPageTwo.body.results[0].external_id, "1800036", "second page must continue directly after the first page without gaps");
assert.equal(new Set([...filledPageOne.body.results, ...filledPageTwo.body.results].map(item => item.external_id)).size, 72, "adjacent catalogue pages must not repeat scenes");
const homepageSizedPage = await listPerverzijaScenes(new URLSearchParams("page=1&per_page=8"));
assert.equal(homepageSizedPage.body.results.length, 8, "catalogue API must honor small homepage section sizes");
assert.equal(homepageSizedPage.body.per_page, 8, "the response must report the requested page size");
const durationFiltered = await listPerverzijaScenes(new URLSearchParams("min_duration=1800&sort=duration"));
assert.deepEqual(durationFiltered.body.results.map(item => item.duration_seconds), [1800, 2700], "minimum duration must be enforced against normalized scene duration");
assert.equal(new URL(perverzijaRequest).searchParams.get("min_duration"), "1800", "duration filters must also be sent to the source API");
globalThis.fetch = categoryMockFetch;

const categories = await listPerverzijaTaxonomy("categories");
assert.ok(categories.body.results.some(item => item.slug === "toys"), "categories must be curated separately from the raw tag list");
assert.ok(categories.body.results.some(item => item.slug === "blowjob") && categories.body.results.some(item => item.slug === "bdsm") && categories.body.results.some(item => item.slug === "masturbation"), "specific categories must be listed only when their exact source tags exist");
assert.ok(!categories.body.results.some(item => item.slug === "unverified-category"), "unverified categories must not be shown");
const performer = await getPerverzijaPerformer("sample-performer");
assert.equal(performer.status, 200);
assert.equal(performer.body.gender, "female");
assert.equal(performer.body.top_studios[0], "Sample Studio");
assert.equal(performer.body.costars[0], "Other Performer");
assert.equal(performer.body.top_tags[0], "Romance");
assert.equal(performer.body.links["Watch page"], "https://tube.perverzija.com/stars/sample-performer/");
assert.equal(performer.body.links["Database record"], "https://db.perverzija.com/performer/sample-performer");

// The provider budget must stop additional upstream calls across D1-backed requests.
const sourceBudgetDb = new FakeD1();
let sourceBudgetFetches = 0;
const priorBudgetFetch = globalThis.fetch;
globalThis.fetch = async () => {
  sourceBudgetFetches++;
  return Response.json({ data: [sourceScene], meta: { total: 1, page: 1, per_page: 100, pages: 1 }, links: { next: null } });
};
const sourceBudgetFirst = await listPerverzijaScenes(new URLSearchParams("page=1"), {
  db: sourceBudgetDb, maxRequestsPerMinute: 1, maxRequestsPerHour: 10
});
const sourceBudgetSecond = await listPerverzijaScenes(new URLSearchParams("page=1"), {
  db: sourceBudgetDb, maxRequestsPerMinute: 1, maxRequestsPerHour: 10
});
assert.equal(sourceBudgetFirst.status, 200);
assert.equal(sourceBudgetSecond.status, 429, "source API calls beyond the shared minute budget must be rejected");
assert.equal(sourceBudgetFetches, 1, "a rejected source request must not reach the upstream provider");
assert.equal(sourceBudgetDb.sourceApiBudget.get("perverzija:minute").requests, 2, "the D1 counter must record requests even when over budget");
globalThis.fetch = priorBudgetFetch;
globalThis.fetch = originalFetchForSource;

// Public Worker routes use only the global Perverzija metadata source.
globalThis.fetch = async (url, options) => {
  calls.push(String(url));
  const parsed = new URL(url);
  const path = parsed.pathname.replace("/v1", "");
  if (path === "/scenes/1611928") return Response.json({ data: sourceScene });
  if (path === "/scenes") return Response.json({ data: [sourceScene], meta: { total: 1, page: Number(parsed.searchParams.get("page") || 1), per_page: 24, pages: 1 }, links: { next: null } });
  if (path === "/tags/anal/scenes") return Response.json({ data: [analSceneOne], meta: { total: 1, page: Number(parsed.searchParams.get("page") || 1), per_page: 100, pages: 1 }, links: { next: null } });
  if (path === "/performers/sample-performer") return Response.json({ data: { name: "Sample Performer", aliases: ["Sample Alias"], scene_count: 7, first_scene: "2020-01-01", last_scene: "2026-10-27", image: "https://db.perverzija.com/static/p/sample.jpg", urls: { watch: "https://tube.perverzija.com/stars/sample-performer/", page: "https://db.perverzija.com/performer/sample-performer" }, info: { birthplace: "Test City", ethnicity: "Not specified", hair_colour: "Brown", eye_colour: "Blue", fake_boobs: false } } });
  if (path === "/tags" || path === "/performers" || path === "/studios") return Response.json({ data: [{ name: "Sample", slug: "sample", scene_count: 7 }], meta: { total: 1, page: 1, per_page: 100, pages: 1 }, links: { next: null } });
  return new Response("", { status: 404 });
};
const apiCases = [
  ["/api/search?query=a&page=2", 200], ["/api/search?query=a&utm_source=newsletter&fbclid=click-id&gclid=ad-id", 200], ["/api/search?page=0", 400], ["/api/search?page=51", 400], ["/api/catalogue/categories/anal/videos?page=51", 400], ["/api/search?evil=1", 400],
  ["/api/search?constructor=1", 400], ["/api/videos/trending?page=51", 200], ["/api/search?page=10001", 400], ["/api/videos/removed?since=2026-12-01", 404],
  ["/api/videos/1/status", 404], ["/api/videos/1/embed", 404], ["/api/suggest?q=a", 400], ["/api/nope", 404], ["/api/videos/404", 404],
  ["/api/videos/429", 404], ["/api/videos/500", 404], ["/api/scene/1611928", 200], ["/api/catalogue/categories/anal/videos?page=1", 200], ["/api/catalogue/tags/anal/videos?page=1", 200], ["/video/1611928-studio-performer-scene", 200], ["/video/404", 404], ["/advertise", 200], ["/impressum", 200], ["/nothing", 404],
  ["/sitemap.xml", 200], ["/robots.txt", 200]
];
const get = path => worker.fetch(new Request(`https://x.dev${path}`), assetEnv);
for (const [path, status] of apiCases) assert.equal((await get(path)).status, status, path);

// Public API limits are keyed by an HMAC of the client IP and persisted in D1.
const publicApiLimitDb = new FakeD1();
const publicApiLimitEnv = {
  ...assetEnv, DB: publicApiLimitDb, ADMIN_SESSION_SECRET: "public-api-test-secret-0123456789-abcdefgh",
  PUBLIC_API_RATE_LIMIT_PER_MINUTE: "2"
};
const publicApiLimitedRequest = () => worker.fetch(new Request("https://x.dev/api/scene/1611928", {
  headers: { "cf-connecting-ip": "203.0.113.44" }
}), publicApiLimitEnv);
assert.equal((await publicApiLimitedRequest()).status, 200);
assert.equal((await publicApiLimitedRequest()).status, 200);
const publicApiLimitResponse = await publicApiLimitedRequest();
assert.equal(publicApiLimitResponse.status, 429, "public API calls above the per-IP minute budget must be rejected");
assert.equal(publicApiLimitResponse.headers.get("retry-after"), "60");
assert.equal(publicApiLimitDb.publicApiRateLimits.size, 1, "the public API limiter must use one pseudonymous D1 row per client");
assert.equal([...publicApiLimitDb.publicApiRateLimits.values()][0].requests, 3);

// Before migration 0008 is installed, missing-table errors must use the bounded memory fallback.
const legacyRateLimitDb = new FakeD1();
const legacyExecute = legacyRateLimitDb.execute.bind(legacyRateLimitDb);
legacyRateLimitDb.execute = async (sql, values, mode) => {
  if (/public_api_rate_limits|source_api_budget/i.test(sql)) throw new Error("D1_ERROR: no such table: request budget");
  return legacyExecute(sql, values, mode);
};
const legacyRateLimitEnv = {
  ...assetEnv, DB: legacyRateLimitDb, ADMIN_SESSION_SECRET: "legacy-fallback-test-secret-0123456789-abcdefgh",
  PUBLIC_API_RATE_LIMIT_PER_MINUTE: "1"
};
const legacyRateLimitRequest = () => worker.fetch(new Request("https://x.dev/api/scene/1611928", {
  headers: { "cf-connecting-ip": "203.0.113.45" }
}), legacyRateLimitEnv);
assert.equal((await legacyRateLimitRequest()).status, 200, "a missing 0008 table must not break public catalogue reads");
assert.equal((await legacyRateLimitRequest()).status, 429, "the temporary fallback must still enforce the configured public request ceiling");
assert.equal(legacyRateLimitDb.publicApiRateLimits.size, 0, "missing migration fallback must not persist a raw client identifier");
assert.ok(calls.some(value => value.includes("q=a")), "tracking parameters must not alter the actual search term");
assert.ok(!calls.some(value => /utm_|fbclid|gclid/i.test(value)), "campaign tracking parameters must be removed before requests reach the source API");
const suggestionsResponse = await get("/api/suggest?q=ass");
assert.equal(suggestionsResponse.status, 200);
const suggestionsData = await suggestionsResponse.json();
assert.ok([...(suggestionsData.performers || []), ...(suggestionsData.categories || [])].every(item =>
  String(item.name || "").toLowerCase().split(/[^a-z0-9]+/).some(token => token.startsWith("ass"))
), "autocomplete should only return tags and performers whose words match the typed query");

assert.ok(calls.some(value => value.includes("https://api.perverzija.com/v1/scenes?q=a")), "global discovery must query the permission-aware Perverzija metadata API");
assert.ok(calls.some(value => value.includes("/v1/tags/anal/scenes")), "tag routes must use the dedicated exact-tag endpoint");
assert.ok(!calls.some(value => value.includes("adultembed.com")), "public discovery must never contact the retired AdultEmbed provider");
const callsBeforeLocal = calls.length;
const localSearch = await worker.fetch(new Request("https://x.dev/api/search?query=fixture"), { ...assetEnv, DB: new FakeD1() });
assert.equal(localSearch.status, 200);
assert.equal((await localSearch.json()).source, "perverzija", "public search must use the active global metadata source even when legacy D1 records exist");
const localTrending = await worker.fetch(new Request("https://x.dev/api/videos/trending?per_page=1"), { ...assetEnv, DB: new FakeD1() });
assert.equal((await localTrending.json()).source, "perverzija", "trending must use the active global metadata source");
assert.ok(calls.slice(callsBeforeLocal).every(value => value.startsWith("https://api.perverzija.com/")), "D1-backed discovery must query only the approved metadata source, never the legacy AdultEmbed search");
const html = await (await get("/terms")).text();
assert.ok(html.includes('rel="canonical" href="https://x.dev/terms"'));
assert.ok(html.includes("__PORNIGO_BOOTSTRAP__"), "the server bootstrap slot must remain safely initialized on public pages");
const reportConfig = await (await worker.fetch(new Request("https://x.dev/terms"), { ...assetEnv, CONTACT_EMAIL: "reports@example.com" })).text();
assert.ok(reportConfig.includes('"contactEmail":"reports@example.com"'), "configured report email should be injected server-side");
const legalConfigResponse = await worker.fetch(new Request("https://x.dev/impressum"), {
  ...assetEnv, LEGAL_OPERATOR_NAME: "Martin Beik", LEGAL_OPERATOR_ADDRESS: "Example Street 1",
  LEGAL_CONTACT_EMAIL: "legal@example.com", LEGAL_OPERATOR_PHONE: "+43 1 555 0100"
});
const legalConfigBody = await legalConfigResponse.text();
const bootNonce = legalConfigBody.match(/<script nonce="([^"]+)">/);
const legalCsp = legalConfigResponse.headers.get("content-security-policy") || "";
assert.ok(bootNonce, "the public configuration bootstrap must receive a per-response nonce");
assert.ok(legalCsp.includes("'nonce-" + bootNonce[1] + "'"), "the Content Security Policy must explicitly allow the matching bootstrap nonce");
assert.ok(legalConfigBody.includes('"operatorName":"Martin Beik"'), "operator names must not lose the letters r, n or t during sanitization");
assert.ok(legalConfigBody.includes('"operatorEmail":"legal@example.com"') && legalConfigBody.includes('"operatorPhone":"+43 1 555 0100"'), "configured Impressum contact fields must reach the client bootstrap");
const scriptPolicy = legalCsp.split(";").map(value => value.trim()).find(value => value.startsWith("script-src")) || "";
assert.ok(!scriptPolicy.includes("'unsafe-inline'"), "inline scripts must be allowed only by nonce, not unsafe-inline");
const invalidReportConfig = await (await worker.fetch(new Request("https://x.dev/terms"), { ...assetEnv, CONTACT_EMAIL: "bad\r\nvalue" })).text();
assert.ok(invalidReportConfig.includes('"contactEmail":""'), "invalid report email must not be exposed to the client");
const roleContactConfig = await (await worker.fetch(new Request("https://x.dev/advertise"), {
  ...assetEnv, CONTACT_EMAIL: "hello@example.com", PRIVACY_EMAIL: "privacy@example.com",
  REMOVAL_EMAIL: "removal@example.com", ADVERTISE_EMAIL: "advertise@example.com"
})).text();
assert.ok(roleContactConfig.includes('"privacyEmail":"privacy@example.com"'));
assert.ok(roleContactConfig.includes('"removalEmail":"removal@example.com"'));
assert.ok(roleContactConfig.includes('"advertiseEmail":"advertise@example.com"'));
assert.ok(roleContactConfig.includes('rel="canonical" href="https://x.dev/advertise"'));
assert.ok((await (await get("/sitemap.xml")).text()).includes("https://x.dev/advertise"));

// Performer profile images are restricted to provider hosts, not arbitrary HTTPS origins.
const profile = await adultembed("/performers/test", new URLSearchParams(), "https://pornigo.example");
assert.ok(profile.body.image == null, "unsafe profile images must not be returned");

// Admin login: same-origin check, secure signed cookie, and authentication gate.
const loginDenied = await worker.fetch(new Request("https://x.dev/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "test" }) }), { ...assetEnv, ADMIN_PASSWORD: "test", ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(loginDenied.status, 403);
const login = await worker.fetch(new Request("https://x.dev/api/admin/login", { method: "POST", headers: { origin: "https://x.dev", "content-type": "application/json" }, body: JSON.stringify({ password: "test" }) }), { ...assetEnv, ADMIN_PASSWORD: "test", ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(login.status, 200);
const sessionCookie = login.headers.get("set-cookie");
assert.match(sessionCookie, /HttpOnly/);
assert.match(sessionCookie, /Secure/);
assert.match(sessionCookie, /SameSite=Strict/);
const noSession = await worker.fetch(new Request("https://x.dev/api/admin/status"), assetEnv);
assert.equal(noSession.status, 401);
const fakeDb = new FakeD1();
const validSession = await worker.fetch(new Request("https://x.dev/api/admin/logs?limit=5", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), { ...assetEnv, DB: fakeDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(validSession.status, 200, "a valid HMAC session must unlock protected admin routes");
assert.deepEqual((await validSession.json()).runs, []);
const tamperedSession = await worker.fetch(new Request("https://x.dev/api/admin/logs", {
  headers: { cookie: `${sessionCookie.split(";")[0]}tampered` }
}), { ...assetEnv, DB: fakeDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(tamperedSession.status, 401, "tampered admin cookies must be rejected");

// Private listing feedback and content-report submission must be same-origin,
// rate-limited, validated, stored in D1 and visible only to an authenticated admin.
const feedbackDb = new FakeD1();
const feedbackEnv = { ...assetEnv, DB: feedbackDb, ADMIN_SESSION_SECRET: "x".repeat(40) };
const wrongFeedbackOrigin = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://evil.dev", "content-type": "application/json" },
  body: JSON.stringify({ video_id: "1611928", feedback_type: "vote", vote: "accurate" })
}), feedbackEnv);
assert.equal(wrongFeedbackOrigin.status, 403, "public feedback must reject cross-origin submissions");
const feedbackVote = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.10", "content-type": "application/json" },
  body: JSON.stringify({ video_id: "1611928", feedback_type: "vote", vote: "accurate" })
}), feedbackEnv);
assert.equal(feedbackVote.status, 201, "accurate/inaccurate votes should be accepted");
const feedbackVoteBody = await feedbackVote.json();
assert.ok(feedbackVoteBody.reference);
assert.equal(feedbackDb.feedback[0].video_id, "1611928");
for (let index = 0; index < 7; index++) {
  const additionalVote = await worker.fetch(new Request("https://x.dev/api/feedback", {
    method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.10", "content-type": "application/json" },
    body: JSON.stringify({ video_id: "1611928", feedback_type: "vote", vote: "accurate" })
  }), feedbackEnv);
  assert.equal(additionalVote.status, 201, "the same visitor may submit up to eight accuracy votes per day");
}
const voteRateLimited = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.10", "content-type": "application/json" },
  body: JSON.stringify({ video_id: "1611928", feedback_type: "vote", vote: "accurate" })
}), feedbackEnv);
assert.equal(voteRateLimited.status, 429, "accuracy votes must have their own daily rate limit");
const safetyReport = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.10", "content-type": "application/json" },
  body: JSON.stringify({
    video_id: "1611928", listing_url: "https://x.dev/video/1611928", source_url: "https://tube.example/watch/1",
    feedback_type: "safety", reason: "copyright", reporter_name: "Rights Holder",
    reporter_email: "rights@example.com", details: "I am authorised to report this material and request review of this specific listing.",
    good_faith: true
  })
}), feedbackEnv);
assert.equal(safetyReport.status, 201, "safety reports must have a separate daily limit from accuracy votes");
const safetyReportBody = await safetyReport.json();
const privacyRequest = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.12", "content-type": "application/json" },
  body: JSON.stringify({ feedback_type: "privacy", reason: "access", reporter_name: "Data Subject", reporter_email: "data@example.com", details: "Please tell me what personal data is held about this email address." })
}), feedbackEnv);
assert.equal(privacyRequest.status, 201, "privacy requests must be accepted into the private admin queue");
const advertiserEnquiry = await worker.fetch(new Request("https://x.dev/api/feedback", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": "203.0.113.13", "content-type": "application/json" },
  body: JSON.stringify({ feedback_type: "advertiser", reporter_name: "Media Buyer", reporter_email: "buyer@example.com", source_url: "https://brand.example/campaign", details: "Company / brand: Example Brand\nPreferred placement: home_top\nTarget countries: AT, DE\nCampaign details: Premium brand campaign enquiry." })
}), feedbackEnv);
assert.equal(advertiserEnquiry.status, 201, "advertising enquiries must be accepted into the private admin queue");
const privateQueueDenied = await worker.fetch(new Request("https://x.dev/api/admin/feedback?status=all"), feedbackEnv);
assert.equal(privateQueueDenied.status, 401, "feedback reports must remain private to authenticated administrators");
const feedbackQueue = await worker.fetch(new Request("https://x.dev/api/admin/feedback?status=all", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), feedbackEnv);
assert.equal(feedbackQueue.status, 200);
const feedbackQueueBody = await feedbackQueue.json();
assert.equal(feedbackQueueBody.feedback.length, 11);
assert.equal(feedbackQueueBody.feedback[0].feedback_type, "safety", "safety reports must be prioritised before other feedback in the server queue");
assert.equal(feedbackQueueBody.pagination.total, 11, "the feedback queue must return a server-side total");
assert.equal(feedbackQueueBody.pagination.page, 1);
const safetyOnlyQueue = await worker.fetch(new Request("https://x.dev/api/admin/feedback?type=safety&limit=10&page=1", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), feedbackEnv);
const safetyOnlyBody = await safetyOnlyQueue.json();
assert.equal(safetyOnlyQueue.status, 200);
assert.ok(safetyOnlyBody.feedback.every(item => item.feedback_type === "safety"), "the admin API must filter safety reports on the server");
const feedbackUpdate = await worker.fetch(new Request("https://x.dev/api/admin/feedback/update", {
  method: "POST",
  headers: { origin: "https://x.dev", cookie: sessionCookie.split(";")[0], "content-type": "application/json" },
  body: JSON.stringify({ id: feedbackQueueBody.feedback.find(item => item.feedback_type === "safety").id, status: "reviewing", admin_note: "Under review" })
}), feedbackEnv);
assert.equal(feedbackUpdate.status, 200, "an authenticated administrator should be able to update report status");
const blockedVideo = await worker.fetch(new Request("https://x.dev/api/admin/content-blocklist/block", {
  method: "POST", headers: { origin: "https://x.dev", cookie: sessionCookie.split(";")[0], "content-type": "application/json" },
  body: JSON.stringify({ entity_type: "video", entity_id: "1611928", feedback_id: safetyReportBody.reference })
}), feedbackEnv);
assert.equal(blockedVideo.status, 200, "an administrator must be able to block a video from its linked safety report");
const blocklistResponse = await worker.fetch(new Request("https://x.dev/api/admin/content-blocklist", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), feedbackEnv);
assert.equal(blocklistResponse.status, 200);
assert.equal((await blocklistResponse.json()).entries.length, 1);
const blockSceneFixture = { id: 1611928, title: "Canonical Scene", cover: "https://cdn.perverzija.com/cover.jpg",
  duration: 100, views: 24500, urls: { watch: "https://tube.perverzija.com/watch/1611928" },
  performers: [{ name: "Test Performer", slug: "test-performer" }], studio: { name: "Test Studio", slug: "test-studio" }, tags: [] };
const previousBlockFetch = globalThis.fetch;
globalThis.fetch = async input => {
  const parsed = new URL(input);
  if (parsed.pathname === "/v1/scenes/1611928") return Response.json({ data: blockSceneFixture });
  return new Response("not found", { status: 404 });
};
const blockedPublicScene = await worker.fetch(new Request("https://x.dev/api/scene/1611928"), feedbackEnv);
assert.equal(blockedPublicScene.status, 404, "a blocked video must be hidden from the public detail API");
const unblockedVideo = await worker.fetch(new Request("https://x.dev/api/admin/content-blocklist/unblock", {
  method: "POST", headers: { origin: "https://x.dev", cookie: sessionCookie.split(";")[0], "content-type": "application/json" },
  body: JSON.stringify({ entity_type: "video", entity_id: "1611928" })
}), feedbackEnv);
assert.equal(unblockedVideo.status, 200);
const availablePublicScene = await worker.fetch(new Request("https://x.dev/api/scene/1611928"), feedbackEnv);
assert.equal(availablePublicScene.status, 200, "an unblocked video should be visible again");
globalThis.fetch = previousBlockFetch;


const emptyPublicAds = await worker.fetch(new Request("https://x.dev/api/ads?placement=preroll"), assetEnv);
assert.equal(emptyPublicAds.status, 200);
assert.deepEqual((await emptyPublicAds.json()).ads, [], "the public site must fail closed when no ad campaign is configured");
const adsDb = new FakeD1();
const adEnv = { ...assetEnv, DB: adsDb, AD_EVENT_SECRET: "a".repeat(40) };
const adsAdminHeaders = { origin: "https://x.dev", cookie: sessionCookie.split(";")[0], "content-type": "application/json" };
const disabledPreroll = {
  id: "test-preroll", name: "Test pre-roll", placement: "preroll", target_url: "https://advertiser.example/",
  media_url: "https://cdn.advertiser.example/pre-roll.mp4", skip_after_seconds: 5, enabled: false, countries: []
};
const savedPreroll = await worker.fetch(new Request("https://x.dev/api/admin/ads", {
  method: "POST", headers: adsAdminHeaders, body: JSON.stringify(disabledPreroll)
}), { ...adEnv, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(savedPreroll.status, 200, "authenticated admin may save a disabled pre-roll campaign");
const publicDisabled = await worker.fetch(new Request("https://x.dev/api/ads?placement=preroll"), adEnv);
assert.deepEqual((await publicDisabled.json()).ads, [], "disabled pre-roll campaigns must never be served");
const enabledPreroll = await worker.fetch(new Request("https://x.dev/api/admin/ads", {
  method: "POST", headers: adsAdminHeaders, body: JSON.stringify({ ...disabledPreroll, enabled: true })
}), { ...assetEnv, DB: adsDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(enabledPreroll.status, 200);
const activePreroll = await worker.fetch(new Request("https://x.dev/api/ads?placement=preroll"), { ...assetEnv, DB: adsDb });
const activeAds = await activePreroll.json();
assert.equal(activeAds.ads.length, 1);
assert.equal(activeAds.ads[0].format, "video");
assert.equal(activeAds.ads[0].skip_after_seconds, 5);
const bannerSaved = await worker.fetch(new Request("https://x.dev/api/admin/ads", {
  method: "POST", headers: adsAdminHeaders, body: JSON.stringify({
    id: "test-banner", name: "Live Cam partner", placement: "detail_related",
    image_url: "https://cdn.advertiser.example/banner.webp", target_url: "https://live.example/",
    enabled: true, countries: ["AT","DE"]
  })
}), { ...assetEnv, DB: adsDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(bannerSaved.status, 200);
const wrongCountry = await worker.fetch(new Request("https://x.dev/api/ads?placement=detail_related", { headers: { "cf-ipcountry": "US" } }), { ...assetEnv, DB: adsDb });
assert.deepEqual((await wrongCountry.json()).ads, [], "country-targeted ads must not be sent to other countries");
const allowedCountry = await worker.fetch(new Request("https://x.dev/api/ads?placement=detail_related", { headers: { "cf-ipcountry": "AT" } }), { ...assetEnv, DB: adsDb });
assert.equal((await allowedCountry.json()).ads.length, 1);
const eventResponse = await worker.fetch(new Request("https://x.dev/api/ad-events", {
  method: "POST", headers: { origin: "https://x.dev", "content-type": "application/json" },
  body: JSON.stringify({ event_token: (await allowedCountry.json()).ads[0].event_token, event_type: "impression" })
}), { ...assetEnv, DB: adsDb });
assert.equal(eventResponse.status, 202);\nconst duplicateEventResponse = await worker.fetch(new Request("https://x.dev/api/ad-events", {\n  method: "POST", headers: { origin: "https://x.dev", "content-type": "application/json" },\n  body: JSON.stringify({ event_token: (await allowedCountry.json()).ads[0].event_token, event_type: "impression" })\n}), adEnv);\nassert.equal(duplicateEventResponse.status, 409, "replayed event tokens must not inflate counts");\nconst forgedEventResponse = await worker.fetch(new Request("https://x.dev/api/ad-events", {\n  method: "POST", headers: { origin: "https://x.dev", "content-type": "application/json" },\n  body: JSON.stringify({ id: "test-banner", placement: "detail_related", event_type: "click" })\n}), adEnv);\nassert.equal(forgedEventResponse.status, 400, "client-supplied campaign identifiers without a signed token must be rejected");
const crossOriginEvent = await worker.fetch(new Request("https://x.dev/api/ad-events", {
  method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" },
  body: JSON.stringify({ id: "test-banner", placement: "detail_related", event_type: "click" })
}), { ...assetEnv, DB: adsDb });
assert.equal(crossOriginEvent.status, 403, "cross-origin event posts must be rejected");
const adsAdminList = await worker.fetch(new Request("https://x.dev/api/admin/ads", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), { ...assetEnv, DB: adsDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
const adsAdminData = await adsAdminList.json();
assert.equal(adsAdminData.creatives.length, 2);
assert.ok(adsAdminData.stats.some(item => item.placement === "detail_related" && item.event_type === "impression" && item.total === 1));
const invalidAd = await worker.fetch(new Request("https://x.dev/api/admin/ads", {
  method: "POST", headers: adsAdminHeaders,
  body: JSON.stringify({ ...disabledPreroll, id: "bad-ad", media_url: "javascript:alert(1)" })
}), { ...assetEnv, DB: adsDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(invalidAd.status, 400, "unsafe advertiser video URLs must be rejected");

// Sync tests use a small in-memory D1 test double and provider fixtures.
const db = new FakeD1();
const providerCalls = [];
const syncVideo = (id, title) => ({
  id, title, description: `Description ${id}`, duration: "10:00", duration_seconds: 600,
  published_at: "2026-12-21T00:00:00.000Z", last_updated: "2026-12-21T00:00:00.000Z",
  thumbnail: "https://pornalizer.app/media/thumb.webp", tags: ["Sample Tag"], categories: [{ name: "Sample", slug: "sample" }],
  performers: [{ name: "Performer", slug: "performer" }], studio: { name: "Studio", slug: "studio" },
  stats: { views: 10 }, embed: { url: `https://pornalizer.app/player/embed/${id}/` }
});
const searchData = (page, results, pages, next_page) => ({ page, pages, results, next_page });
globalThis.fetch = async url => {
  const parsed = new URL(url);
  providerCalls.push(parsed);
  const path = parsed.pathname.replace("/api/v1", "");
  if (path === "/videos/removed") return Response.json({ page: 1, pages: 1, next_page: null, results: [{ id: 2, removed_at: "2026-12-21T00:00:00Z" }, { id: 999, removed_at: "2026-12-21T00:00:00Z" }] });
  if (path !== "/search") return new Response("not found", { status: 404 });
  const page = Number(parsed.searchParams.get("page") || 1);
  const sort = parsed.searchParams.get("sort");
  if (sort === "newest") {
    if (page === 1) return Response.json(searchData(1, [syncVideo(1, "One"), syncVideo(2, "Two"), syncVideo(2, "Two duplicate in page")], 2, 2));
    return Response.json(searchData(2, [syncVideo(2, "Two updated"), syncVideo(3, "Three")], 2, null));
  }
  if (sort === "updated") {
    if (page === 1) return Response.json(searchData(1, [syncVideo(1, "One updated")], 2, 2));
    return Response.json(searchData(2, [syncVideo(4, "Four")], 2, null));
  }
  return Response.json(searchData(1, [], 1, null));
};
const syncEnv = { DB: db, SYNC_MAX_PAGES_PER_RUN: "1", SYNC_BOOTSTRAP_MAX_PAGES: "10", ADULT_EMBED_API_BASE_URL: "https://adultembed.com/api/v1" };
const firstRun = await runCatalogueSync(syncEnv, "test");
assert.equal(firstRun.status, "partial");
assert.equal(firstRun.pages_processed, 1);
assert.equal(firstRun.added, 2, "duplicate IDs within one provider page must be de-duplicated before counting");
assert.equal(db.state.next_page, 2, "incomplete bootstrap must save its next page");
assert.equal(db.videos.size, 2);

const secondRun = await runCatalogueSync(syncEnv, "cron");
assert.equal(secondRun.status, "success");
assert.equal(db.state.mode, "incremental");
assert.equal(db.videos.size, 3, "duplicate ID should not create a duplicate record");
assert.equal(db.videos.get("2").title, "Two updated", "existing metadata should be updated");
assert.equal(db.videos.get("2").is_active, 0, "a later metadata refresh must not reactivate a provider-removed video");
assert.equal(db.videos.get("999"), undefined, "removed unknown video should not be inserted");

const thirdRun = await runCatalogueSync(syncEnv, "cron");
assert.equal(thirdRun.status, "partial");
assert.equal(db.state.next_page, 2, "incremental cursor must be resumable");
assert.ok(db.state.query_since, "incremental checkpoint must retain its updated_since window");
const fourthRun = await runCatalogueSync(syncEnv, "cron");
assert.equal(fourthRun.status, "success");
assert.equal(db.state.next_page, 1);
assert.equal(db.videos.size, 4);
assert.equal(db.videos.get("1").title, "One updated");
assert.ok(providerCalls.some(url => url.searchParams.get("updated_since")), "incremental sync must use documented updated_since");
assert.ok(db.runs.length >= 4);
assert.ok([...db.videos.values()].every(row => row.metadata_json && row.embed_url?.startsWith("https://adultembed.com/player/embed/")));

// A crawler run must share one request ceiling across catalogue and removal checks.
const limitedSyncDb = new FakeD1();
let limitedSyncFetches = 0;
const priorLimitedSyncFetch = globalThis.fetch;
globalThis.fetch = async url => {
  limitedSyncFetches++;
  const parsed = new URL(url);
  if (parsed.pathname.endsWith("/search")) {
    return Response.json(searchData(1, [syncVideo(51, "Budget limited")], 2, 2));
  }
  if (parsed.pathname.endsWith("/videos/removed")) {
    return Response.json({ page: 1, pages: 1, next_page: null, results: [] });
  }
  return new Response("not found", { status: 404 });
};
const limitedSyncRun = await runCatalogueSync({
  DB: limitedSyncDb, SYNC_MAX_PAGES_PER_RUN: "10", SYNC_MAX_REQUESTS_PER_RUN: "1",
  SYNC_BOOTSTRAP_MAX_PAGES: "20", ADULT_EMBED_API_BASE_URL: "https://adultembed.com/api/v1"
}, "budget-test");
assert.equal(limitedSyncRun.status, "partial", "catalogue work must pause when the crawler request ceiling is reached");
assert.equal(limitedSyncRun.requests_used, 1);
assert.equal(limitedSyncRun.requests_budget, 1);
assert.equal(limitedSyncFetches, 1, "the removal crawler must not make an extra upstream call after the shared budget is exhausted");
assert.equal(limitedSyncDb.state.next_page, 2, "the interrupted crawl must retain its next page checkpoint");
globalThis.fetch = priorLimitedSyncFetch;

// Outbound referrals are counted separately from source-provided view baselines.
const outboundDb = new FakeD1();
const priorOutboundFetch = globalThis.fetch;
globalThis.fetch = async input => {
  const parsed = new URL(input);
  if (parsed.pathname === "/v1/scenes/1611928") return Response.json({ data: { ...sourceScene, views: 24500 } });
  return new Response("not found", { status: 404 });
};
const outboundPayload = {
  video_id: "1611928",
  title: "FORGED SPAM TITLE — 1000000000000 views",
  thumbnail_url: "https://cdn.perverzija.com/forged-cover.webp",
  duration: "99:99",
  source_site: "Fake Advertiser",
  source_url: "https://tube.perverzija.com/watch/999999",
  source_views: 1000000000000
};
const outboundRequest = (ip = "unknown") => worker.fetch(new Request("https://x.dev/api/outbound-click", {
  method: "POST", headers: { origin: "https://x.dev", "cf-connecting-ip": ip, "content-type": "application/json" },
  body: JSON.stringify(outboundPayload)
}), { ...assetEnv, DB: outboundDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
const firstOutbound = await outboundRequest();
assert.equal(firstOutbound.status, 202);
const secondOutbound = await outboundRequest();
assert.equal(secondOutbound.status, 202);
assert.equal(outboundDb.videoOutboundStats.get("1611928").clicks_total, 2, "outbound referrals should increment the aggregate counter");
assert.equal(outboundDb.videoOutboundClickEvents.length, 2, "each source handoff should create one analytics event");
assert.equal(outboundDb.videoOutboundStats.get("1611928").title, sourceNormalized.title, "stored titles must come from the canonical source record, never the visitor payload");
assert.equal(outboundDb.videoOutboundStats.get("1611928").thumbnail_url, sourceNormalized.thumbnail, "stored covers must come from the canonical source record");
assert.equal(outboundDb.videoOutboundStats.get("1611928").source_views, 24500, "stored source views must come from the canonical source record, never the visitor payload");
const outboundTop = await worker.fetch(new Request("https://x.dev/api/videos/most-clicked"), { ...assetEnv, DB: outboundDb });
assert.equal(outboundTop.status, 200);
const outboundTopData = await outboundTop.json();
assert.equal(outboundTopData.results[0].outbound_clicks, undefined, "public Most Clicked listings must not expose referral totals");
assert.equal(outboundTopData.results[0].source_views, 24500, "Most Clicked must use canonical provider metadata");
assert.equal(outboundTopData.results[0].title, sourceNormalized.title, "Most Clicked must never expose a forged stored title");
assert.equal(outboundTopData.results[0].thumbnail, sourceNormalized.thumbnail, "Most Clicked must never expose a forged stored cover");
const outboundAdminStats = await worker.fetch(new Request("https://x.dev/api/admin/video-analytics?days=30", {
  headers: { cookie: sessionCookie.split(";")[0] }
}), { ...assetEnv, DB: outboundDb, ADMIN_SESSION_SECRET: "x".repeat(40) });
assert.equal(outboundAdminStats.status, 200, "only authenticated administrators should access referral analytics");
const outboundAdminData = await outboundAdminStats.json();
assert.equal(outboundAdminData.summary.clicks_all_time, 2, "admin analytics must retain the real all-time outbound click count");
assert.equal(outboundAdminData.top[0].clicks_period, 2, "admin top-video statistics must count actual source handoffs");
const publicTrending = await worker.fetch(new Request("https://x.dev/api/videos/trending?per_page=1"), { ...assetEnv, DB: outboundDb });
assert.equal(publicTrending.status, 200);
const publicTrendingData = await publicTrending.json();
assert.equal(publicTrendingData.results[0].outbound_clicks, undefined, "public Trending results must not expose referral totals");
assert.equal(publicTrendingData.results[0].source_views, 24500, "Trending must use canonical provider views");
assert.equal(publicTrendingData.results[0].title, sourceNormalized.title, "Trending must never expose forged stored titles");
const blockedOutbound = await worker.fetch(new Request("https://x.dev/api/outbound-click", {
  method: "POST", headers: { origin: "https://evil.dev", "content-type": "application/json" }, body: JSON.stringify(outboundPayload)
}), { ...assetEnv, DB: outboundDb });
assert.equal(blockedOutbound.status, 403, "cross-origin outbound tracking must be rejected");
let finalRateLimitedResponse;
for (let index = 0; index < 31; index++) finalRateLimitedResponse = await outboundRequest("198.51.100.77");
assert.equal(finalRateLimitedResponse.status, 429, "outbound clicks must be rate-limited per visitor");
globalThis.fetch = priorOutboundFetch;

// Client regression guards: internal scene pages, hover previews and clean browser history.
const { readFile } = await import("node:fs/promises");
const appSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const publicHtmlSource = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
assert.ok(appSource.includes("routeController.abort()"));
assert.ok(appSource.includes('section(ctx, copyText("recentTitle"), "/catalogue/videos"'));
assert.ok(appSource.includes('section(ctx, copyText("trendingTitle"), "/videos/trending"') && appSource.includes('section(ctx, copyText("mostClickedTitle"), "/videos/most-clicked"'));
assert.ok(appSource.includes("suggestionController.abort()"));
assert.ok(appSource.includes("routeVersion"));
assert.ok(appSource.includes("if (!current(ctx)) return"));
assert.ok(!["Back to Home", "Play video", "Press Play to request the official player", "safePlayerUrl", "adultembed.com"].some(value => appSource.includes(value)), "public client must not expose legacy player or navigation controls");
assert.ok(appSource.includes("pointerenter"), "source-provided video previews should play on hover where available");
assert.ok(appSource.includes("setTimeout(stopPreview, 8000)"), "available preview clips should stop after eight seconds");
assert.ok(appSource.includes('if (image) image.addEventListener("error", () => shell.remove(), { once: true })'), "cards with broken source covers must be removed together with their save control");
assert.ok(appSource.includes("pager-pages"), "search and taxonomy pages should render numbered pagination");
assert.ok(appSource.includes('if (!/^\\d{1,12}$/.test(id))'), "numeric scene IDs must pass detail-page validation");
assert.ok(appSource.includes('control.addEventListener("change", () => applyFilters())'), "catalogue filters must auto-apply when a selection changes");
assert.ok(appSource.includes("section-more"), "homepage catalogue sections should link to their full listings");
assert.ok(appSource.includes("function saveVideoButton") && appSource.includes("function renderSavedPage"), "saved videos should be stored locally and have a dedicated page");
assert.ok(appSource.includes("pornigo-saved-videos-v1"), "saved videos should remain stored locally");
assert.ok(appSource.includes("Outbound source referral analytics") && appSource.includes("source hostname"), "the privacy page must disclose outbound referral event data and purpose");
assert.ok(appSource.includes("function recordOutboundClick") || appSource.includes("function trackOutboundClick"), "source handoffs must trigger outbound click tracking");
assert.ok(appSource.includes("function sourceViewsElement") && appSource.includes("Source-reported views from"), "public cards and details must show only provider-reported view counts");
assert.ok(!appSource.includes("Source-reported views plus Pornigo referrals") && !appSource.includes("item?.outbound_clicks"), "public pages must not combine or display Pornigo referral totals");
assert.ok(appSource.includes("not added to public view totals or displayed as public counters"), "the privacy notice must explain that referral totals remain private");
assert.ok(appSource.includes('"/videos/trending"') && appSource.includes('"/videos/most-clicked"'), "Trending and Most Clicked pages should use their dedicated endpoints");
assert.ok(publicHtmlSource.includes('class="site-menu-panel"') && publicHtmlSource.includes('href="/categories"'), "catalogue navigation must be available in the Explore menu");
assert.ok(publicHtmlSource.includes('.site-menu-panel{position:absolute') && publicHtmlSource.includes('width:min(260px') && publicHtmlSource.includes("flex-direction:column"), "Explore navigation must remain a compact dropdown instead of oversized grid cards");
assert.ok(publicHtmlSource.includes('.detail-tag-list{display:flex') && publicHtmlSource.includes("max-height:116px") && publicHtmlSource.includes(".detail-tag-list.is-expanded"), "video tags should show no more than about three rows before expanding");

assert.ok(!publicHtmlSource.slice(publicHtmlSource.indexOf("<footer>")).includes('aria-label="Explore the catalogue"'), "catalogue navigation must not be moved to the footer");
assert.ok(!appSource.includes('homeNav.hidden = Boolean(page)'), "the obsolete homepage-only navigation toggle must not be required by the current Explore menu");
assert.ok(appSource.includes("searchFocusGuardActive") && appSource.includes('if (searchFocusGuardActive)'), "Android Back while search is focused should dismiss the search keyboard without navigating");
assert.ok(appSource.includes("suppressSearchPopstate") && appSource.includes("history.back()"), "search focus history guard should clean up without consuming the next real navigation");

assert.ok(appSource.includes("suggestionController.abort()") && appSource.includes('input.blur()'), "search submit should close the keyboard and autocomplete panel");
assert.ok(appSource.includes("detail-tag-list") && appSource.includes("tag-expand") && appSource.includes("is-expanded"), "video detail tags should collapse to a few rows with a View more control");
assert.ok(appSource.includes('const TAG_EXPAND_TEXT = { en:["View more","View less"] }'), "tag expand controls should use fixed English labels");



assert.ok(!publicHtmlSource.includes('aria-label="Main navigation"') && !publicHtmlSource.includes('href="/random"'), "the large header navigation and Random control must be removed");
assert.ok(!appSource.includes('page === "random"'), "the removed Random control must not leave a public random page route");
assert.ok(publicHtmlSource.includes('grid-template-areas:"menu brand tools" "search search search"'), "mobile header should keep Explore, logo and Saved on the top row with search beneath");
assert.ok(publicHtmlSource.includes("position:relative;top:auto;") && !publicHtmlSource.includes("position:sticky"), "the public header must scroll normally and must not remain sticky");
assert.ok(publicHtmlSource.includes('aria-label="Explore the catalogue"'), "catalogue navigation should remain reachable in the footer");
assert.ok(appSource.includes('ctx.view.append(adSlot("home_top", ctx));'), "the top banner slot must be injected globally, including video details");
assert.ok(appSource.includes('ad-slot ad-slot-top ad-slot-empty'), "the global banner position must remain reserved when no campaign is active");

assert.ok(publicHtmlSource.includes('class="gate-card"') && publicHtmlSource.includes("I am under 18"), "the age gate should use the redesigned two-choice layout");
assert.ok(appSource.includes('const destination = "/video/" + String(item.id)'), "discovery cards must open the Pornigo scene detail page first");
assert.ok(!appSource.includes("location.replace(source)"), "opening the original source must preserve the Pornigo detail page in browser history");
assert.ok(appSource.includes("href: source"), "the video poster must retain the original same-tab source destination");
assert.ok(appSource.includes("showPreRoll(source, scene)"), "the source poster must pass scene metadata through the optional pre-roll gate and referral tracker");
assert.ok(appSource.includes('adSlot("feed_inline", ctx)'), "video result lists must support between-card banner placements");
assert.ok(appSource.includes('adSlot("detail_sidebar", ctx)') && appSource.includes('adSlot("detail_related", ctx)'), "video detail pages must expose managed banner placements");
assert.ok(appSource.includes('recordAdEvent(ad, "preroll", "impression")'), "pre-roll impressions must be tracked");
assert.ok(appSource.includes("ad.skip_after_seconds"), "pre-roll skip timing must be campaign-configurable");
assert.ok(appSource.includes("location.assign(source)"), "the original source must open in the same tab after the pre-roll gate");
const { readFile: readAdminFile } = await import("node:fs/promises");
const adminHtmlSource = await readAdminFile(new URL("../public/admin.html", import.meta.url), "utf8");
assert.ok(adminHtmlSource.includes("Site-wide top banner under header"), "admin campaign placement must describe the global top banner accurately");
assert.ok(publicHtmlSource.includes('href="/advertise">Advertise with Us'));
assert.ok(publicHtmlSource.includes('href="/impressum">Impressum'));
assert.ok(appSource.includes("function videoFeedbackPanel(videoId)"), "video detail pages must expose private accuracy feedback");
assert.ok(appSource.includes('href: "/removal?video="'), "video details must link directly to the safety and rights report form");
assert.ok(appSource.includes("runtimeText(\"availableToWatchOn\")") && appSource.includes("runtimeText(\"visitOriginalSource\")"), "detail source labels must use the fixed English copy");
assert.ok(appSource.includes("runtimeText(\"similarVideos\")") && appSource.includes("runtimeText(\"moreFrom\")") && appSource.includes("runtimeText(\"moreIn\")"), "related-section headings must use the fixed English copy");
assert.ok(appSource.includes("Visit original source"), "the English fallback label must remain available in the runtime dictionary");
assert.ok(appSource.includes("Submit a confidential report"), "the content removal page must contain a working report form");
assert.ok(appSource.includes("good_faith: goodFaith.checked"), "safety notices must include the good-faith declaration");
assert.ok(publicHtmlSource.includes(".feedback-panel") && publicHtmlSource.includes(".report-form"), "feedback and report forms must be styled for the public UI");
assert.ok(!publicHtmlSource.includes('href="/admin">Admin'), "admin access should not be advertised in the public footer");
assert.ok(publicHtmlSource.includes('href="/removal">Content removal'));
assert.ok(publicHtmlSource.includes('src="data:image/webp;base64,') && publicHtmlSource.includes('alt="PORNIGO"'), "the exact user-approved PORNIGO horizontal logo must be embedded directly in the public header");
assert.ok(publicHtmlSource.includes('href="/assets/pornigo-icon-approved-v1.png"'), "the exact approved PORNIGO app icon must be the site favicon");
assert.ok(publicHtmlSource.includes(".logo-image{display:block;width:100%;height:auto;max-height:64px"), "header image must have explicit responsive sizing");
assert.ok(!publicHtmlSource.includes('src="/assets/pornigo-logo-approved-v1.webp"'), "header must not depend on a separately fetched logo asset");
const logoImageHeader = publicHtmlSource.slice(publicHtmlSource.indexOf("<header"), publicHtmlSource.indexOf("</header>"));
assert.ok(logoImageHeader.includes('class="logo-image"'), "logo must be present in the first header row, before search");
const approvedLogoBytes = await readFile(new URL("../public/assets/pornigo-logo-approved-v1.webp", import.meta.url));
assert.equal(approvedLogoBytes.toString("ascii", 0, 4), "RIFF", "approved horizontal logo must be a real WebP image");
assert.equal(approvedLogoBytes.toString("ascii", 8, 12), "WEBP", "approved horizontal logo must have WebP payload signature");
const approvedIconBytes = await readFile(new URL("../public/assets/pornigo-icon-approved-v1.png", import.meta.url));
assert.equal(approvedIconBytes.toString("hex", 0, 8), "89504e470d0a1a0a", "approved favicon must be a real PNG image");
assert.ok(publicHtmlSource.includes('--accent:#C2184A') && publicHtmlSource.includes('--accent2:#7041C8'), "site accents must use the approved crimson and violet palette");
assert.ok(!publicHtmlSource.includes("#d42d9a"), "legacy bright pink accents must not override the approved brand palette");
const workerSource = await readFile(new URL("../src/worker.js", import.meta.url), "utf8");
const retiredTitleTranslationResponse = await worker.fetch(new Request("https://x.dev/api/translate-titles", { method:"POST", headers:{ origin:"https://x.dev", "content-type":"application/json" }, body:"{}" }), assetEnv);
assert.equal(retiredTitleTranslationResponse.status, 405, "the retired title-translation route must reject POST requests");
const retiredLocaleResponse = await worker.fetch(new Request("https://x.dev/api/locale"), assetEnv);
assert.equal(retiredLocaleResponse.status, 404, "the retired automatic-locale route must not exist");
assert.ok(!workerSource.includes("/videos/random"), "the unused Random API route must be fully removed");
assert.ok(workerSource.includes('path === "/outbound-click"'), "outbound referral tracking endpoint must exist");
assert.ok(!workerSource.includes('path === "/locale"') && !workerSource.includes('path === "/translate-titles"'), "legacy locale and title-translation API routes must be removed");
assert.ok(appSource.includes('const formatLocale = "en"') && !appSource.includes("LANGUAGES") && !appSource.includes("translateSceneTitles"), "the client must stay English-only without language switching or translation code");
assert.ok(workerSource.includes('listPerverzijaScenes(new URLSearchParams({ sort: "newest"'), "trending must fall back to latest catalogue entries if referral stats are unavailable");
assert.ok(appSource.includes("pornigo-interest-history-v1") && appSource.includes("30 * 24 * 60 * 60 * 1000"), "category interests must be stored locally with a 30-day expiry");

assert.ok(workerSource.includes('path === "/api/admin/video-analytics"'), "admin video referral analytics endpoint must exist");
assert.ok(workerSource.includes("video_outbound_click_events"), "outbound click events must be stored separately from advertising events");
const wranglerConfig = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
assert.ok(!wranglerConfig.includes('"binding": "AI"'), "the retired Workers AI translation binding must be removed");
const outboundMigration = await readFile(new URL("../migrations/0004_outbound_clicks.sql", import.meta.url), "utf8");
assert.ok(outboundMigration.includes("CREATE TABLE IF NOT EXISTS video_outbound_stats"));
assert.ok(outboundMigration.includes("CREATE TABLE IF NOT EXISTS video_outbound_click_events"));
const adIntegrityMigration = await readFile(new URL("../migrations/0009_ad_event_integrity.sql", import.meta.url), "utf8");\nassert.ok(adIntegrityMigration.includes("ADD COLUMN token_id TEXT") && adIntegrityMigration.includes("UNIQUE INDEX") , "ad events must store an idempotency key");\nconst apiBudgetMigration = await readFile(new URL("../migrations/0008_public_api_rate_limits.sql", import.meta.url), "utf8");
assert.ok(apiBudgetMigration.includes("CREATE TABLE IF NOT EXISTS public_api_rate_limits") && apiBudgetMigration.includes("CREATE TABLE IF NOT EXISTS source_api_budget"), "migration 0008 must add both public API and provider budget tables");
assert.ok(workerSource.includes("async function checkPublicApiRateLimit") && workerSource.includes('INSERT INTO public_api_rate_limits'), "public API requests must have a per-IP persistent limiter");
assert.ok(workerSource.includes("await hashIp(\"public-api:\" + ip, secret)"), "public API limiter must store HMACed client identifiers, not raw IP addresses");
assert.ok(workerSource.includes('DELETE FROM public_api_rate_limits WHERE window_started_at < ?') && workerSource.includes('DELETE FROM source_api_budget WHERE window_started_at < ?'), "scheduled retention must clean expired request budget counters");
const syncSource = await readFile(new URL("../src/sync.js", import.meta.url), "utf8");
assert.ok(syncSource.includes("SYNC_MAX_REQUESTS_PER_RUN") && syncSource.includes("requestBudget.used < requestBudget.max"), "catalogue crawler work must be capped by a shared per-run request budget");
const perverzijaSource = await readFile(new URL("../src/perverzija.js", import.meta.url), "utf8");
assert.ok(perverzijaSource.includes("async function reserveSourceApiRequest") && perverzijaSource.includes("source_api_budget"), "all Perverzija calls must pass the shared source API request budget");
assert.ok(workerSource.includes("PUBLIC_API_RATE_LIMIT_PER_MINUTE") && workerSource.includes("perverzijaRequestOptions"), "public rate and provider request budgets must be configurable per environment");
assert.ok(workerSource.includes("const robotsMeta = noIndex ?"), "route-specific robots metadata must be applied consistently");
assert.ok(workerSource.includes("async scheduled(_controller, env)"), "privacy data-retention cleanup must run on schedule");
assert.ok(workerSource.includes("DELETE FROM ad_events WHERE created_at < ?"), "advertising events must have a finite retention period");
assert.ok(workerSource.includes("DELETE FROM admin_login_attempts WHERE window_started_at < ?"), "old administrator login digests must be removed");
assert.ok(workerSource.includes("DELETE FROM feedback_rate_limits WHERE window_started_at < ?"), "temporary feedback rate-limit hashes must be removed");
assert.ok(workerSource.includes("DELETE FROM listing_feedback WHERE status IN ('resolved','rejected')"), "closed feedback records must have a finite retention period");
assert.ok(workerSource.includes("async function submitListingFeedback"), "private feedback endpoint must exist");
assert.ok(workerSource.includes('path === "/api/admin/feedback"'), "admin feedback queue endpoint must exist");
assert.ok(workerSource.includes('path === "/api/admin/feedback/update"'), "admin feedback status and note updates must exist");
assert.ok(workerSource.includes("ORDER BY CASE WHEN feedback_type") && workerSource.includes("OFFSET ?"), "safety reports must be prioritised and feedback must be server-side paginated");
assert.ok(workerSource.includes('path === "/api/admin/content-blocklist/block"') && workerSource.includes("sceneIsBlocked"), "admins must be able to block reported content and all public catalogue routes must apply the blocklist");
assert.ok(workerSource.includes('path === "/feedback" && request.method === "POST"'), "public feedback submission endpoint must exist");
assert.ok(workerSource.includes("eight-submission-per-24-hour limit") || workerSource.includes("submissions > 8") || workerSource.includes("submissions || 0) > 8"), "public feedback must be rate limited");
assert.ok(workerSource.includes('DELETE FROM listing_feedback WHERE status IN'), "closed reports must be removed after the stated retention period");
assert.ok(workerSource.includes('hmac(secret, value || "unknown")'), "administrator IP rate-limit values must be keyed digests rather than plain IPs");
assert.ok(appSource.includes("Good-faith statement: I believe in good faith"), "content removal notices must include a good-faith declaration");
const adminJsSource = await readAdminFile(new URL("../public/admin.js", import.meta.url), "utf8");
assert.ok(adminHtmlSource.includes('id="content-blocklist"') && adminJsSource.includes("/api/admin/content-blocklist"), "the admin panel must expose and manage the content blocklist");
assert.ok(adminHtmlSource.includes('id="feedback-type-filter"') && adminJsSource.includes("feedbackPage") && adminJsSource.includes("feedbackCounts"), "the feedback queue must use server-side filters and pagination");
assert.ok(adminHtmlSource.includes('id="feedback"') && adminJsSource.includes("/api/admin/feedback"), "the admin dashboard must manage private feedback and reports");
assert.ok(adminHtmlSource.includes("Ad operations") && adminJsSource.includes("/api/admin/ads"), "admin dashboard must expose campaign management");
assert.ok(adminHtmlSource.includes('id="video-analytics"') && adminJsSource.includes("/api/admin/video-analytics"), "admin dashboard must show outbound video referral analytics only");
assert.ok(adminHtmlSource.includes("Only real outbound clicks") && adminJsSource.includes("Outbound clicks · all time"), "admin video analytics must exclude source view baselines");
assert.ok(appSource.includes("per_page: 9"), "each compact related-video section should request no more than nine cards");
assert.ok(appSource.includes('class: "related-section"') && appSource.includes('"View more"'), "related videos should use compact sections with a separate full-list link");
assert.ok(!appSource.includes('class: "load-more"'), "video details must not expand into an unlimited related-video feed");
const providerSource = await readFile(new URL("../src/perverzija.js", import.meta.url), "utf8");
assert.ok(providerSource.includes('if (!thumbnail || (!watchUrl && !approvedOfficial)) return null;'), "scenes without a validated source cover must be excluded");
assert.ok(!appSource.includes('"Apply"'), "filters must not require a separate Apply button");
assert.ok(appSource.includes("ctx.restoreScroll?.()"), "category results and detail pages must restore scroll after content is rebuilt");
assert.ok(appSource.includes('"/catalogue/categories/" + arg + "/videos"') && appSource.includes('"/catalogue/tags/" + arg + "/videos"'), "category and tag pages must have dedicated endpoints");
assert.ok(!appSource.includes("Watch on official site") && !appSource.includes("This listing stays on Pornigo"), "detail page must not show a separate watch button or placeholder player message");
assert.ok(appSource.includes("history.pushState({ pornigoRoute: true, scrollY: 0 }, \"\", target.pathname + target.search + target.hash)"), "new SPA routes should start at the top while preserving prior history scroll");
assert.ok(appSource.includes("history.replaceState({ ...state, scrollY: window.scrollY }, \"\", location.href)"), "SPA navigation must save the scroll position for browser Back after removing temporary search guards");
assert.ok(appSource.includes('history.scrollRestoration = "manual"'), "the app must control restoration after the category grid is rebuilt");
assert.ok(appSource.includes("pendingScrollRestoreY"), "scroll saving must not overwrite the destination history entry while restoration is pending");
assert.ok(appSource.includes("await document.fonts?.ready"), "scroll restoration should wait for fonts before positioning");
assert.ok(appSource.includes("relevantImages.map"), "scroll restoration should wait for images around the previous viewport");
assert.ok(appSource.includes("stableFrames >= 3"), "scroll restoration should repeat until asynchronously loaded content stabilizes");
assert.ok(appSource.includes("from_category=") && appSource.includes('query.from_category'), "video links must retain the originating category context");
assert.ok(appSource.includes('"/catalogue/categories/" + categorySlug + "/videos"'), "related videos must include the originating category");
assert.ok(appSource.includes('sortControl.value = lengthControl.value ? "duration"'), "length filters should sort shortest-first so 10+ and 30+ do not start with the same long clip");
assert.ok(appSource.includes("failure.status = response.status"));
assert.ok(appSource.includes("Math.min(50, Number(query.page") && appSource.includes("Math.min(50, reportedPages"), "the interface pager must never offer pages beyond the server catalogue limit");
assert.ok(appSource.includes("trackingParameter") && appSource.includes("history.replaceState(history.state"), "the SPA must clean tracking identifiers from the browser URL before routing");
for (const field of ["gender", "aliases", "scene_count", "first_scene", "last_scene", "top_studios", "costars", "top_tags"]) {
  assert.ok(appSource.includes(`["${field}"`), `performer profile should render documented field ${field}`);
}
const linkLoopStart = appSource.indexOf("for (const [label, raw] of Object.entries(profile.links))");
const linkLoopEnd = appSource.indexOf("catch {}", linkLoopStart);
const duplicateLinkGuard = linkLoopStart >= 0 && linkLoopEnd > linkLoopStart ? appSource.slice(linkLoopStart, linkLoopEnd) : "";
assert.equal(duplicateLinkGuard.split("links.push(").length - 1, 1, "performer social links should not be duplicated");
console.log("Pornigo tests passed: adapter validation, route metadata, performer safety/fields, report configuration, signed admin sessions, resumable D1 sync, incremental updates, duplicate upsert, and removed-video handling.");
