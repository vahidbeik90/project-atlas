// Perverzija DB is a metadata catalogue with watch links back to the source.
// We display its records with attribution and send playback to the supplied watch URL;
// we do not scrape the linked sites, extract streams, or frame pages without permission.
const BASE = "https://api.perverzija.com/v1";
const ATTRIBUTION_URL = "https://db.perverzija.com";
const SOURCE_LABEL = "Perverzija DB";

const safeHttps = (value, { image = false } = {}) => {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (image && !(url.hostname === "perverzija.com" || url.hostname.endsWith(".perverzija.com") || url.hostname === "kickass.com" || url.hostname.endsWith(".kickass.com"))) return null;
    return url.href;
  } catch {
    return null;
  }
};
const cleanText = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

const ref = value => value && typeof value === "object" ? {
  name: cleanText(value.name, 180),
  slug: cleanText(value.slug, 120)
} : null;
const refs = value => Array.isArray(value) ? value.map(ref).filter(x => x && x.name && x.slug) : [];
const slugList = value => Array.isArray(value) ? value.map(x => cleanText(x?.slug, 120)).filter(x => /^[a-z0-9-]+$/.test(x)) : [];
const durationLabel = seconds => {
  if (seconds == null || seconds === "") return "";
  const n = Number(seconds);
  if (!Number.isSafeInteger(n) || n < 0) return "";
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}` : `${m}:${String(s).padStart(2,"0")}`;
};

const KNOWN_SOURCE_LABELS = {
  "tube.perverzija.com": "Perverzija",
  "faphouse.com": "FapHouse",
  "onlyfans.com": "OnlyFans",
  "fansly.com": "Fansly",
  "instagram.com": "Instagram",
  "x.com": "X",
  "twitter.com": "X",
  "pornhub.com": "Pornhub",
  "xvideos.com": "XVideos",
  "eporner.com": "EPorner",
  "01tube.com": "01Tube"
};
function sourceSiteLabel(value, type) {
  if (type === "database") return "Perverzija DB";
  if (type === "watch") return "Perverzija";
  try {
    let host = new URL(value).hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    if (KNOWN_SOURCE_LABELS[host]) return KNOWN_SOURCE_LABELS[host];
    const parts = host.split(".");
    if (parts.length > 2 && (parts[0].startsWith("site-") || parts[0] === "tube" || parts[0] === "cdn")) parts.shift();
    const domain = parts.slice(-2).join(".");
    const brand = domain.split(".")[0] || host;
    return brand.split(/[-_]/).map(word => word ? word[0].toUpperCase() + word.slice(1) : "").join(" ");
  } catch {
    return "Original source";
  }
}

export function normalizeScene(raw) {
  if (!raw || typeof raw !== "object" || !Number.isSafeInteger(Number(raw.id)) || Number(raw.id) <= 0) return null;
  const urls = raw.urls && typeof raw.urls === "object" ? raw.urls : {};
  const watchUrl = safeHttps(urls.watch);
  if (watchUrl && new URL(watchUrl).hostname !== "tube.perverzija.com") return null;
  const officialUrl = safeHttps(urls.official);
  const officialHost = officialUrl ? new URL(officialUrl).hostname : "";
  // The source API frequently leaves urls.watch empty and supplies a public
  // FapHouse video URL instead. Accept that known video-page host, but never
  // fall back to arbitrary studio/official URLs that may be subscription pages.
  const approvedOfficial = officialHost === "faphouse.com" || officialHost.endsWith(".faphouse.com")
    ? officialUrl : null;
  const thumbnail = safeHttps(raw.cover, { image: true });
  if (!thumbnail || (!watchUrl && !approvedOfficial)) return null;
  const sourceUrl = watchUrl || approvedOfficial;
  const tags = refs(raw.tags);
  const performers = refs(raw.performers);
  const studio = ref(raw.studio);
  const network = ref(raw.network);
  const durationSeconds = raw.duration != null && Number.isSafeInteger(Number(raw.duration)) && Number(raw.duration) >= 0 ? Number(raw.duration) : null;
  return {
    id: `pvdb-${Number(raw.id)}`,
    provider: "perverzija",
    provider_label: SOURCE_LABEL,
    external_id: String(Number(raw.id)),
    title: cleanText(raw.title || raw.scene_title, 500) || "Untitled scene",
    description: cleanText(raw.description || raw.description_text || raw.synopsis, 1200),
    thumbnail,
    duration: durationLabel(durationSeconds),
    duration_seconds: durationSeconds,
    published_at: cleanText(raw.release_date, 40) || null,
    last_updated: cleanText(raw.added_date, 40) || null,
    orientation: null,
    content_type: cleanText(raw.kind, 30) || null,
    resolution: null,
    tags: tags.map(x => x.name),
    tag_slugs: slugList(raw.tags),
    categories: tags,
    performers,
    studio,
    network,
    views: raw.views !== null && raw.views !== undefined && raw.views !== ""
      && Number.isSafeInteger(Number(raw.views)) && Number(raw.views) >= 0 && Number(raw.views) <= 1000000000000
      ? Number(raw.views) : null,
    source_url: sourceUrl,
    source_link_type: watchUrl ? "watch" : "official",
    source_site: sourceSiteLabel(sourceUrl, watchUrl ? "watch" : "official"),
    source_page_url: safeHttps(urls.page),
    official_url: approvedOfficial,
    attribution_url: ATTRIBUTION_URL
  };
}

export function sceneIsBlocked(scene, blocklist) {
  if (!scene || !blocklist) return false;
  const id = String(scene.external_id || scene.id || "").replace(/^pvdb-/, "");
  if (id && blocklist.videos?.has(id)) return true;
  if (Array.isArray(scene.performers) && scene.performers.some(person => blocklist.performers?.has(String(person?.slug || "").toLowerCase()))) return true;
  if (scene.studio?.slug && blocklist.studios?.has(String(scene.studio.slug).toLowerCase())) return true;
  return false;
}

const MAX_CATALOGUE_PAGE = 50;
const MAX_CATALOGUE_PAGE_SIZE = 36;
const allowed = new Set([
  "q", "page", "per_page", "sort", "kind", "studio", "network", "performer", "tag",
  "released_after", "released_before", "added_after", "added_before", "min_duration",
  "max_duration", "ids"
]);
const CATEGORY_TAGS = Object.freeze({
  solo: "solo",
  oral: "oral",
  blowjob: "blowjob",
  anal: "anal",
  lesbian: "lesbian",
  bdsm: "bdsm",
  masturbation: "masturbation",
  "rough-sex": "rough-sex",
  handjob: "handjob",
  footjob: "footjob",
  threesome: "threesome",
  "group-sex": "group-sex",
  interracial: "interracial",
  cosplay: "cosplay",
  outdoor: "outdoor",
  fetish: "fetish",
  toys: "toys-play"
});
const CURATED_CATEGORIES = Object.freeze([
  { slug: "solo", name: "Solo" },
  { slug: "oral", name: "Oral" },
  { slug: "blowjob", name: "Blowjob" },
  { slug: "anal", name: "Anal" },
  { slug: "lesbian", name: "Lesbian" },
  { slug: "bdsm", name: "BDSM" },
  { slug: "masturbation", name: "Masturbation" },
  { slug: "rough-sex", name: "Rough Sex" },
  { slug: "handjob", name: "Handjob" },
  { slug: "footjob", name: "Footjob" },
  { slug: "threesome", name: "Threesome" },
  { slug: "group-sex", name: "Group Sex" },
  { slug: "interracial", name: "Interracial" },
  { slug: "cosplay", name: "Cosplay" },
  { slug: "outdoor", name: "Outdoor" },
  { slug: "fetish", name: "Fetish" },
  { slug: "toys", name: "Toys & accessories" }
]);
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
function validateQuery(input) {
  const aliases = new Set(["query", "categories", "tags", "performers", "studios", "content_type", "min_duration_seconds", "max_duration_seconds", "orientation", "period", "exclude_id", "count"]);
  for (const [key, value] of input) {
    if (!allowed.has(key) && !aliases.has(key)) return "Unsupported query parameter.";
    if (key === "page" && (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > MAX_CATALOGUE_PAGE)) return "Page limit reached. Browse within the first 50 catalogue pages.";
    if (key === "per_page" && (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > 100)) return "Invalid page size.";
  }
  return null;
}
function mapQuery(params, { forList = false } = {}) {
  const out = new URLSearchParams();
  for (const [key, raw] of params) {
    if (raw == null || raw === "") continue;
    let target = key;
    let value = String(raw);
    if (key === "query") target = "q";
    else if (key === "categories") {
      target = "tag";
      value = CATEGORY_TAGS[value] || "";
      if (!value) continue;
    } else if (key === "tags") target = "tag";
    else if (key === "performers") target = "performer";
    else if (key === "studios") target = "studio";
    else if (key === "content_type") target = "kind";
    else if (key === "min_duration_seconds") target = "min_duration";
    else if (key === "max_duration_seconds") target = "max_duration";
    else if (key === "orientation" || key === "period" || key === "exclude_id") continue;
    if (!allowed.has(target)) continue;
    if (target === "page" && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > MAX_CATALOGUE_PAGE)) continue;
    if (target === "per_page" && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 100)) value = "24";
    if (target === "kind" && !["scene", "movie", "vr"].includes(value)) continue;
    if (["released_after", "released_before", "added_after", "added_before"].includes(target) && !validDate(value)) continue;
    if (["studio", "network", "performer", "tag"].includes(target) && !/^[a-z0-9-]+(?:,[a-z0-9-]+)*$/i.test(value)) continue;
    if (target === "min_duration" || target === "max_duration") {
      if (!/^\d{1,6}$/.test(value) || Number(value) > 86400) continue;
    }
    if (target === "q" && value.length > 100) value = value.slice(0, 100);
    if (target === "ids" && !/^\d+(,\d+){0,99}$/.test(value)) continue;
    if (target === "sort") {
      const sortMap = { newest: "-added", popular: "-added", longest: "-duration", shortest: "duration" };
      value = sortMap[value] || value;
      if (!["added", "-added", "release_date", "-release_date", "duration", "-duration", "relevance", "title"].includes(value)) continue;
    }
    out.set(target, value);
  }
  if (!out.has("page")) out.set("page", "1");
  if (!out.has("per_page")) out.set("per_page", forList ? "100" : "24");
  return out;
}

const sourceBudgetFallback = new Map();
const sourceBudgetBound = (value, fallback, maximum) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(1, parsed)) : fallback;
};

async function reserveSourceApiRequest(db, options = {}) {
  const minuteLimit = sourceBudgetBound(options.maxRequestsPerMinute, 240, 5000);
  const hourLimit = sourceBudgetBound(options.maxRequestsPerHour, 6000, 100000);
  const now = Date.now();
  const minuteStart = Math.floor(now / 60000) * 60000;
  const hourStart = Math.floor(now / 3600000) * 3600000;
  const buckets = [
    { key: "perverzija:minute", start: minuteStart, limit: minuteLimit, retry: 60 },
    { key: "perverzija:hour", start: hourStart, limit: hourLimit, retry: 3600 }
  ];

  if (db) {
    try {
      await db.batch(buckets.map(bucket => db.prepare(`INSERT INTO source_api_budget (bucket_key,requests,window_started_at)
        VALUES (?,1,?)
        ON CONFLICT(bucket_key) DO UPDATE SET
          requests=CASE WHEN source_api_budget.window_started_at<>excluded.window_started_at THEN 1 ELSE source_api_budget.requests+1 END,
          window_started_at=excluded.window_started_at`).bind(bucket.key, bucket.start)));
      const result = await db.prepare("SELECT bucket_key,requests FROM source_api_budget WHERE bucket_key IN (?,?)")
        .bind(buckets[0].key, buckets[1].key).all();
      const counts = new Map((result.results || []).map(row => [row.bucket_key, Number(row.requests || 0)]));
      const exceeded = buckets.find(bucket => (counts.get(bucket.key) || 0) > bucket.limit);
      return exceeded ? { allowed: false, retry: exceeded.retry } : { allowed: true };
    } catch (error) {
      if (!/no such table/i.test(error?.message || "")) return { allowed: false, unavailable: true };
      // Until migration 0008 is installed, use a bounded per-isolate fallback.
    }
  }

  for (const bucket of buckets) {
    const previous = sourceBudgetFallback.get(bucket.key);
    const count = previous?.start === bucket.start ? previous.count + 1 : 1;
    sourceBudgetFallback.set(bucket.key, { start: bucket.start, count });
    if (count > bucket.limit) return { allowed: false, retry: bucket.retry };
  }
  if (sourceBudgetFallback.size > 100) {
    for (const [key, value] of sourceBudgetFallback) {
      const bucket = buckets.find(item => item.key === key);
      if (!bucket || value.start !== bucket.start) sourceBudgetFallback.delete(key);
    }
  }
  return { allowed: true };
}

async function request(path, params = new URLSearchParams(), options = {}) {
  const budget = await reserveSourceApiRequest(options.db, options);
  if (!budget.allowed) {
    return budget.unavailable
      ? { status: 503, body: { error: "The catalogue source budget is temporarily unavailable." } }
      : { status: 429, retry: budget.retry, body: { error: "The catalogue source request budget has been reached. Please retry later." } };
  }
  const url = new URL(BASE + path);
  for (const [key, value] of params) url.searchParams.set(key, value);
  try {
    const response = await fetch(url, {
      headers: {
        accept: "application/json",
        "user-agent": "Pornigo/1.0 (+https://pornigo-site.workers.dev; support.pornigo@gmail.com)"
      },
      signal: AbortSignal.timeout(12000),
      cf: { cacheTtl: 1800, cacheEverything: true }
    });
    if (response.status === 404) return { status: 404, body: { error: "Source record not found." } };
    if (response.status === 429) return { status: 429, body: { error: "The catalogue source rate limit was reached. Please retry later." } };
    if (!response.ok) return { status: 502, body: { error: "The catalogue source is temporarily unavailable." } };
    const data = await response.json();
    if (!data || typeof data !== "object") return { status: 502, body: { error: "The catalogue source returned an invalid response." } };
    return { status: 200, data };
  } catch {
    return { status: 502, body: { error: "The catalogue source could not be reached." } };
  }
}

// A canonical source tag is necessary but not sufficient: the source API can
// attach a broad/wrong tag to a scene. Require a second, independent signal
// from the actual scene title or another, more specific tag.
const CATEGORY_EVIDENCE = Object.freeze({
  solo: {
    title: ["solo", "solo sex", "solo play", "solo session"],
    tags: ["solo play", "solo female", "solo male", "solo masturbation"]
  },
  oral: {
    title: ["oral", "oral sex", "blowjob", "blow job", "deepthroat", "deep throat", "fellatio", "cunnilingus", "rimming"],
    tags: ["blowjob", "blow job", "deepthroat", "deep throat", "fellatio", "cunnilingus", "rimming", "sixty nine"]
  },
  blowjob: {
    title: ["blowjob", "blow job", "bj", "deepthroat", "deep throat", "fellatio", "cock sucking", "sucking cock"],
    tags: ["blow job", "bj", "deepthroat", "deep throat", "fellatio", "cock sucking", "sucking cock"]
  },
  anal: {
    title: ["anal sex", "anal scene", "anal punishment", "anal training", "anal penetration", "anal fucking", "anal fuck", "ass fucking", "assfucking", "butt fucking", "buttfuck", "pegging", "anal creampie", "anal pov"],
    tags: ["anal sex", "anal penetration", "anal fucking", "anal fuck", "ass fucking", "assfucking", "butt fucking", "buttfuck", "pegging", "anal creampie", "anal pov", "anal plug", "anal beads"]
  },
  lesbian: {
    title: ["lesbian", "girl on girl", "girls on girls", "female female", "women with women", "f f", "girl girl", "girlgirl", "female couple", "women together"],
    tags: ["girl on girl", "girls on girls", "female female", "women with women", "f f", "girl girl", "lesbian sex", "female couple", "women together"]
  },
  bdsm: {
    title: ["bdsm", "bondage", "sadism", "masochism", "domination", "submission", "spanking", "whipping", "femdom", "maledom"],
    tags: ["bondage", "sadism", "masochism", "domination", "submission", "spanking", "whipping", "restraints", "femdom", "maledom"]
  },
  masturbation: {
    title: ["masturbation", "masturbating", "masturbate", "self pleasure", "self stimulation", "self pleasuring", "playing with herself", "touching herself", "pleasuring herself", "fingering herself", "jerking off", "solo masturbation", "strokes herself", "stroking himself", "rubbing herself", "uses a vibrator alone"],
    tags: ["masturbating", "masturbate", "self pleasure", "self stimulation", "self pleasuring", "solo masturbation", "female masturbation", "male masturbation", "mutual masturbation", "playing with herself", "touching herself", "fingering herself", "jerking off", "solo", "solo play", "solo session", "solo female", "solo male", "female solo", "male solo"]
  },
  "rough-sex": {
    title: ["rough sex", "hard sex", "aggressive sex", "rough fucking"],
    tags: ["rough sex", "rough play", "hard sex", "aggressive sex", "pounding", "rough fucking"]
  },
  handjob: {
    title: ["handjob", "hand job", "hand stimulation", "manual stimulation"],
    tags: ["hand job", "hand stimulation", "manual stimulation", "jerking off", "wanking"]
  },
  footjob: {
    title: ["footjob", "foot job", "feet job"],
    tags: ["foot job", "feet job"]
  },
  threesome: {
    title: ["threesome", "threeway", "three way", "3some", "mmf", "mfm", "ffm", "fmf"],
    tags: ["threeway", "three way", "3some", "mmf", "mfm", "ffm", "fmf"]
  },
  "group-sex": {
    title: ["group sex", "orgy", "gangbang", "gang bang", "bukkake", "multiple partners"],
    tags: ["group sex", "orgy", "gangbang", "gang bang", "bukkake", "multiple partners"]
  },
  interracial: {
    title: ["interracial", "inter racial", "mixed race", "black and white", "ebony"],
    tags: ["inter racial", "mixed race", "black and white", "ebony", "white man black woman", "black man white woman", "wmbw", "bwwm", "bbwm", "wbbw"]
  },
  cosplay: {
    title: ["cosplay", "costume play", "dressed as"],
    tags: ["costume play", "cosplay roleplay"]
  },
  outdoor: {
    title: ["outdoor", "outdoors", "public sex", "outside sex", "beach sex", "car sex", "poolside sex"],
    tags: ["outdoors", "public sex", "outside sex", "beach sex", "car sex", "poolside sex"]
  },
  fetish: {
    title: ["fetish", "fetish play", "foot fetish", "foot worship", "feet worship", "latex", "latex play", "leather fetish", "shoe fetish", "stocking fetish", "nylon fetish", "tickling fetish", "uniform fetish", "pantyhose", "glove fetish", "worshipping feet", "rubber fetish", "boot worship", "high heel fetish", "balloon fetish", "armpit fetish", "giantess fetish"],
    tags: ["fetish play", "foot fetish", "foot worship", "feet worship", "latex fetish", "latex play", "latex", "leather fetish", "leather", "rubber fetish", "rubber", "shoe fetish", "shoe worship", "boot worship", "stocking fetish", "stockings", "nylon fetish", "nylons", "tickling fetish", "tickling", "uniform fetish", "pantyhose", "glove fetish", "gloves", "worshipping feet", "high heels", "balloon fetish", "armpit fetish", "giantess fetish"]
  },
  toys: {
    title: ["sex toys", "sex toy", "toy play", "vibrator", "dildo", "strap on", "butt plug", "anal toy", "fuck machine"],
    tags: ["sex toys", "sex toy", "toy play", "toy use", "vibrator", "dildo", "strap on", "butt plug", "anal toy", "fuck machine"]
  }
});
const normalizeCategoryText = value => String(value || "").toLowerCase()
  .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
function hasCategoryTerm(values, terms) {
  const haystack = values.map(normalizeCategoryText).filter(Boolean);
  return terms.some(term => {
    const needle = normalizeCategoryText(term);
    return needle && haystack.some(value => ` ${value} `.includes(` ${needle} `));
  });
}
function matchesCategory(raw, categorySlug) {
  const evidence = CATEGORY_EVIDENCE[categorySlug];
  if (!evidence) return false;

  // A source category tag is necessary but cannot validate itself. Require
  // another signal from the scene's own title or a more specific secondary tag.
  const canonicalTag = CATEGORY_TAGS[categorySlug] || categorySlug;
  const independentTags = (Array.isArray(raw?.tags) ? raw.tags : [])
    .filter(tag => tag?.slug !== canonicalTag && tag?.slug !== categorySlug)
    .flatMap(tag => [tag?.slug, tag?.name])
    .filter(Boolean);
  const sceneTitle = raw?.scene_title || raw?.title || "";
  const titleEvidence = hasCategoryTerm([sceneTitle], evidence.title);
  const tagEvidence = hasCategoryTerm(independentTags, evidence.tags);
  const cast = Array.isArray(raw?.performers) ? raw.performers : [];
  const supportedSoloMasturbation = categorySlug === "masturbation"
    && cast.length === 1
    && hasCategoryTerm(independentTags, ["solo", "solo play", "solo session", "solo female", "solo male", "female solo", "male solo"]);
  if (!titleEvidence && !tagEvidence && !supportedSoloMasturbation) return false;

  if (categorySlug === "solo" && cast.length !== 1) return false;
  if (categorySlug === "lesbian") {
    const female = new Set(["female", "f", "woman", "women", "girl"]);
    if (cast.length < 2 || !cast.every(person => female.has(String(person?.gender || "").toLowerCase().trim()))) return false;
  }
  if (categorySlug === "threesome" && cast.length !== 3) return false;
  if (categorySlug === "group-sex" && cast.length < 4) return false;
  return true;
}

async function listSceneBatch(path, input = new URLSearchParams(), { tagSlug = null, categorySlug = null, blocked = null, db = null, maxRequestsPerMinute, maxRequestsPerHour } = {}) {
  const invalid = validateQuery(input);
  if (invalid) return { status: 400, body: { error: invalid } };

  const page = Number(input.get("page") || 1);
  const requestedPageSize = Number(input.get("per_page") || 36);
  const pageSize = Math.min(MAX_CATALOGUE_PAGE_SIZE, Math.max(1, requestedPageSize));
  const startIndex = (page - 1) * pageSize;
  const endIndex = page * pageSize;
  const minDuration = Number(input.get("min_duration_seconds") || input.get("min_duration") || 0);
  const maxDuration = Number(input.get("max_duration_seconds") || input.get("max_duration") || 0);

  // The provider page count is based on raw records. Scan forward until we
  // have enough displayable, correctly classified scenes for the requested
  // Pornigo page; otherwise categories with many rejected records appear as
  // irregular 9/14/20-item pages.
  const params = mapQuery(input);
  params.set("per_page", "100");
  const rawScenes = [];
  const seen = new Set();
  let sourceMeta = { total: 0, pages: 0 };
  let pagesFetched = 0;
  let rawScannedCount = 0;
  let sourceHasMore = false;
  const scanLimit = Math.min(50, Math.max(30, page * 24));

  for (let sourcePage = 1; sourcePage <= scanLimit; sourcePage++) {
    const pageParams = new URLSearchParams(params);
    pageParams.set("page", String(sourcePage));
    const result = await request(path, pageParams, { db, maxRequestsPerMinute, maxRequestsPerHour });
    if (result.status !== 200) {
      if (pagesFetched === 0) return result;
      break;
    }

    const items = Array.isArray(result.data.data) ? result.data.data : [];
    const meta = result.data.meta || {};
    if (pagesFetched === 0) {
      sourceMeta = {
        total: Number(meta.total || 0),
        pages: Number(meta.pages || 0)
      };
    }
    pagesFetched++;
    rawScannedCount += items.length;

    for (const raw of items) {
      if (tagSlug && !(Array.isArray(raw?.tags) && raw.tags.some(tag => String(tag?.slug || "").toLowerCase() === tagSlug.toLowerCase()))) continue;
      if (categorySlug && !matchesCategory(raw, categorySlug)) continue;

      const scene = normalizeScene(raw);
      if (!scene || sceneIsBlocked(scene, blocked)) continue;
      const seconds = scene.duration_seconds;
      if (minDuration && (seconds == null || seconds < minDuration)) continue;
      if (maxDuration && (seconds == null || seconds > maxDuration)) continue;

      const id = String(scene.external_id || scene.id || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      rawScenes.push(scene);
    }

    const hasSourceNext = Boolean(result.data.links?.next)
      && (!sourceMeta.pages || sourcePage < sourceMeta.pages);
    sourceHasMore = hasSourceNext;
    // One look-ahead scene is enough to know the next Pornigo page exists.
    if (rawScenes.length > endIndex) break;
    if (!hasSourceNext) break;
  }

  // Enforce duration ordering locally as a safeguard if the provider ignores
  // its sort parameter. The source request still carries the same sort value.
  const requestedSort = input.get("sort");
  if (requestedSort === "duration") rawScenes.sort((a, b) => (a.duration_seconds ?? Number.MAX_SAFE_INTEGER) - (b.duration_seconds ?? Number.MAX_SAFE_INTEGER));
  else if (requestedSort === "-duration") rawScenes.sort((a, b) => (b.duration_seconds ?? -1) - (a.duration_seconds ?? -1));

  const hasMore = rawScenes.length > endIndex || sourceHasMore;
  const estimatedValidTotal = rawScannedCount && sourceMeta.total
    ? Math.max(rawScenes.length, Math.ceil(sourceMeta.total * rawScenes.length / rawScannedCount))
    : rawScenes.length + (sourceHasMore ? pageSize : 0);
  const estimatedPages = Math.max(page, Math.ceil(estimatedValidTotal / pageSize));
  const pages = hasMore ? Math.max(page + 1, estimatedPages) : page;

  return {
    status: 200,
    body: {
      page,
      per_page: pageSize,
      total: estimatedValidTotal,
      pages,
      next_page: hasMore ? page + 1 : null,
      results: rawScenes.slice(startIndex, endIndex),
      source: "perverzija",
      source_label: SOURCE_LABEL,
      attribution_url: ATTRIBUTION_URL
    }
  };
}


export async function listScenes(input = new URLSearchParams(), options = {}) {
  const { blocked = null } = options;
  const categorySlug = cleanText(input.get("categories"), 100).toLowerCase();
  if (categorySlug) {
    const tagSlug = CATEGORY_TAGS[categorySlug];
    if (!tagSlug) return { status: 400, body: { error: "Invalid category filter." } };
    const params = new URLSearchParams(input);
    params.delete("categories");
    return listSceneBatch(`/tags/${tagSlug}/scenes`, params, { ...options, tagSlug, categorySlug, blocked });
  }
  return listSceneBatch("/scenes", input, options);
}

export async function listTagScenes(slug, input = new URLSearchParams(), options = {}) {
  const { category = false, blocked = null } = options;
  if (!/^[a-z0-9-]{1,100}$/i.test(String(slug))) {
    return { status: 400, body: { error: "Invalid tag." } };
  }
  const tagSlug = category ? (CATEGORY_TAGS[String(slug).toLowerCase()] || String(slug).toLowerCase()) : String(slug).toLowerCase();
  if (!/^[a-z0-9-]{1,100}$/.test(tagSlug)) {
    return { status: 400, body: { error: "Invalid tag." } };
  }
  return listSceneBatch(`/tags/${tagSlug}/scenes`, input, {
    ...options,
    tagSlug,
    categorySlug: category ? String(slug).toLowerCase() : null,
    blocked
  });
}

export async function getScene(id, options = {}) {
  const match = String(id).match(/^(?:pvdb-)?(\d{1,12})$/);
  if (!match) return { status: 400, body: { error: "Invalid scene ID." } };
  const result = await request(`/scenes/${match[1]}`, new URLSearchParams(), options);
  if (result.status !== 200) return result;
  const scene = normalizeScene(result.data.data);
  return scene ? { status: 200, body: scene } : { status: 404, body: { error: "Scene is not available for linking." } };
}

export async function listTaxonomy(type, input = new URLSearchParams(), options = {}) {
  const invalid = validateQuery(input);
  if (invalid) return { status: 400, body: { error: invalid } };
  if (type === "categories") {
    const query = cleanText(input.get("query"), 100).toLowerCase();
    // Only publish categories whose exact source tag exists. Never show a
    // decorative category that silently falls back to the general catalogue.
    const checked = await Promise.all(CURATED_CATEGORIES.map(async item => {
      if (query && !item.name.toLowerCase().includes(query)) return null;
      const tag = await request(`/tags/${CATEGORY_TAGS[item.slug]}`, new URLSearchParams(), options);
      if (tag.status !== 200) return null;
      const raw = tag.data?.data || tag.data;
      if (!raw || raw.slug !== CATEGORY_TAGS[item.slug]) return null;
      return { ...item, video_count: Number(raw.scene_count || 0) };
    }));
    const results = checked.filter(Boolean);
    return {
      status: 200,
      body: {
        page: 1, per_page: results.length, total: results.length, pages: 1,
        next_page: null, results, source: "perverzija", attribution_url: ATTRIBUTION_URL
      }
    };
  }
  const path = ({ tags: "tags", performers: "performers", studios: "studios", platforms: "studios" })[type];
  if (!path) return { status: 400, body: { error: "Invalid taxonomy type." } };
  const params = mapQuery(input, { forList: true });
  const result = await request(`/${path}`, params, options);
  if (result.status !== 200) return result;
  const values = Array.isArray(result.data.data) ? result.data.data : [];
  const results = values.map(item => ({
    name: cleanText(item.name, 180),
    slug: cleanText(item.slug, 120),
    video_count: Number(item.scene_count || item.video_count || 0)
  })).filter(item => item.name && /^[a-z0-9-]+$/i.test(item.slug));
  const meta = result.data.meta || {};
  const page = Number(meta.page || params.get("page") || 1);
  return {
    status: 200,
    body: {
      page,
      per_page: Number(meta.per_page || params.get("per_page") || 100),
      total: Number(meta.total || results.length),
      pages: Number(meta.pages || 0),
      next_page: result.data.links?.next ? page + 1 : null,
      results,
      source: "perverzija",
      attribution_url: ATTRIBUTION_URL
    }
  };
}

export async function getPerformer(slug, options = {}) {
  if (!/^[a-z0-9-]{1,100}$/i.test(String(slug))) return { status: 400, body: { error: "Invalid performer." } };
  const result = await request(`/performers/${slug}`, new URLSearchParams(), options);
  if (result.status !== 200) return result;
  const item = result.data.data || {};
  const names = values => Array.isArray(values)
    ? values.map(value => cleanText(value?.name, 180)).filter(Boolean).slice(0, 15)
    : [];
  const watchUrl = safeHttps(item.urls?.watch);
  const pageUrl = safeHttps(item.urls?.page);
  return {
    status: 200,
    body: {
      name: cleanText(item.name, 180),
      gender: cleanText(item.gender, 30),
      aliases: Array.isArray(item.aliases) ? item.aliases.filter(x => typeof x === "string").map(x => cleanText(x, 100)).filter(Boolean).slice(0, 30) : [],
      scene_count: Number.isSafeInteger(Number(item.scene_count)) ? Number(item.scene_count) : 0,
      first_scene: cleanText(item.first_scene, 40),
      last_scene: cleanText(item.last_scene, 40),
      top_studios: names(item.studios),
      costars: names(item.costars),
      top_tags: names(item.top_tags),
      image: safeHttps(item.image, { image: true }),
      links: {
        "Watch page": watchUrl && new URL(watchUrl).hostname === "tube.perverzija.com" ? watchUrl : null,
        "Database record": pageUrl && new URL(pageUrl).hostname === "db.perverzija.com" ? pageUrl : ATTRIBUTION_URL
      },
      attribution_url: ATTRIBUTION_URL
    }
  };
}
