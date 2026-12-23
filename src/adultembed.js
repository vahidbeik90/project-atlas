// AdultEmbed provider adapter. Keep API, thumbnail and player host validation separate.
export const DEFAULT_API_BASE = "https://adultembed.com/api/v1";
export const API_HOSTS = new Set(["adultembed.com"]);
export const MEDIA_HOSTS = new Set(["adultembed.com", "pornalizer.app"]);
export const PLAYER_HOSTS = new Set(["adultembed.com"]);
export const HOSTS = [...MEDIA_HOSTS];

export function safeProviderUrl(value, allowedHosts = MEDIA_HOSTS) {
  if (typeof value !== "string" || !value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && allowedHosts.has(u.hostname.toLowerCase()) && !u.username && !u.password && !u.port ? u.href : null;
  } catch {
    return null;
  }
}

const named = value => Array.isArray(value)
  ? value.filter(x => x && typeof x.name === "string" && typeof x.slug === "string")
      .map(x => ({ name: x.name.slice(0, 180), slug: x.slug.slice(0, 120) }))
  : [];
const textArray = value => Array.isArray(value)
  ? value.filter(x => typeof x === "string").map(x => x.slice(0, 120)).slice(0, 100)
  : [];
const slugify = value => String(value || "").toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);

export const video = raw => {
  const v = raw && typeof raw === "object" ? raw : {};
  const id = Number(v.id);
  const studio = named(v.studio ? [v.studio] : [])[0] || null;
  const tags = textArray(v.tags);
  return {
    provider: "adultembed",
    id: Number.isSafeInteger(id) && id > 0 ? id : null,
    title: typeof v.title === "string" && v.title.trim() ? v.title.trim().slice(0, 500) : "Untitled",
    description: typeof v.description === "string" ? v.description.slice(0, 2000) : "",
    thumbnail: safeProviderUrl(v.thumbnail),
    poster: safeProviderUrl(v.poster),
    preview_url: safeProviderUrl(v.preview_url || v.preview || v.preview_video || v.preview_mp4),
    duration: typeof v.duration === "string" ? v.duration.slice(0, 30) : "",
    duration_seconds: Number.isFinite(Number(v.duration_seconds)) ? Number(v.duration_seconds) : null,
    published_at: typeof v.published_at === "string" ? v.published_at : null,
    last_updated: typeof v.last_updated === "string" ? v.last_updated : null,
    content_type: typeof v.content_type === "string" ? v.content_type : null,
    orientation: typeof v.orientation === "string" ? v.orientation : null,
    resolution: typeof v.resolution === "string" ? v.resolution : null,
    tags,
    tag_slugs: tags.map(slugify),
    categories: named(v.categories),
    performers: named(v.performers),
    studio,
    views: Number.isFinite(Number(v.stats?.views)) ? Number(v.stats.views) : null,
    player_url: Number.isSafeInteger(id) && id > 0 ? `https://adultembed.com/player/embed/${id}/` : null
  };
};

const int = (min, max) => value => /^\d{1,7}$/.test(value) && Number(value) >= min && Number(value) <= max;
const oneOf = (...values) => value => values.includes(value);
const textParam = max => value => value.length <= max;
const slugs = value => /^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(value) && value.length <= 500;
const date = value => !Number.isNaN(Date.parse(value)) && value.length <= 40;
const filters = {
  query: textParam(100), orientation: oneOf("all", "straight", "gay", "trans", "bi"),
  content_type: oneOf("scene", "amateur"), tags: slugs, categories: slugs,
  performers: slugs, studios: slugs, min_duration: int(0, 36000), max_duration: int(1, 36000),
  updated_since: date, published_since: date, quality: oneOf("complete", "all")
};
const paging = (max, maxPages = 1000000) => ({ page: int(1, maxPages), per_page: int(1, max) });
const listParams = { query: textParam(100), sort: oneOf("popular", "name", "newest"), ...paging(500) };
const routes = [
  [/^\/search$/, { ...filters, ...paging(100), sort: oneOf("newest", "oldest", "popular", "longest", "shortest", "updated") }, 90],
  [/^\/videos\/trending$/, { ...filters, ...paging(100, 50), period: oneOf("day", "week", "month") }, 90],
  [/^\/videos\/random$/, { ...filters, count: int(1, 10) }, 0],
  [/^\/videos\/removed$/, { since: date, ...paging(1000) }, 60],
  [/^\/videos$/, { ids: value => /^\d+(,\d+){0,99}$/.test(value) }, 120],
  [/^\/videos\/\d{1,12}$/, {}, 120],
  [/^\/videos\/\d{1,12}\/related$/, { limit: int(1, 50) }, 90],
  [/^\/videos\/\d{1,12}\/status$/, {}, 45],
  [/^\/suggest$/, { q: value => value.length >= 2 && value.length <= 60, limit: int(1, 20) }, 60],
  [/^\/(categories|tags|performers|studios)$/, listParams, 900],
  [/^\/(categories|performers)\/[a-z0-9-]{1,100}$/, {}, 900]
];

const fail = (status, error, retry) => ({ status, ttl: 0, retry, body: { error } });

export function getApiBase(env = {}) {
  const raw = env.ADULT_EMBED_API_BASE_URL || DEFAULT_API_BASE;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !API_HOSTS.has(u.hostname.toLowerCase()) || u.username || u.password || u.port) return DEFAULT_API_BASE;
    return u.href.replace(/\/+$/, "");
  } catch {
    return DEFAULT_API_BASE;
  }
}

export async function adultembed(path, search, origin, env = {}) {
  const route = routes.find(item => item[0].test(path));
  if (!route) return fail(404, "Not found");
  const [, allowed, ttl] = route;
  const url = new URL(getApiBase(env) + path);
  for (const [key, value] of search) {
    if (!Object.hasOwn(allowed, key) || !allowed[key](value)) return fail(400, "Invalid request");
    url.searchParams.set(key, value);
  }

  try {
    const response = await fetch(url, {
      headers: { "X-Site-URL": origin || "https://pornigo.example" },
      signal: AbortSignal.timeout(10000),
      cf: { cacheTtlByStatus: { "200-299": ttl } }
    });
    if (response.status === 404) return fail(404, "Not available");
    if (response.status === 400) return fail(400, "Invalid request");
    if (response.status === 429) return fail(429, "Too many requests", response.headers.get("retry-after") || "60");
    if (!response.ok) return fail(502, "Provider error");
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) return fail(502, "Invalid provider response");

    if (/^\/videos\/\d+$/.test(path)) {
      const normalized = video(data);
      if (!normalized.id) return fail(502, "Invalid video response");
      return { status: 200, ttl, body: normalized };
    }
    if (/^\/(search|videos|videos\/trending|videos\/random|videos\/\d+\/related)$/.test(path)) {
      if (!Array.isArray(data.results)) return fail(502, "Invalid provider response");
      return { status: 200, ttl, body: { ...data, results: data.results.map(video).filter(v => v.id) } };
    }
    if (/^\/performers\//.test(path)) {
      const profile = { ...data };
      if (profile.image) profile.image = safeProviderUrl(profile.image);
      if (profile.photo) profile.photo = safeProviderUrl(profile.photo);
      return { status: 200, ttl, body: profile };
    }
    return { status: 200, ttl, body: data };
  } catch {
    return fail(502, "Provider unreachable");
  }
}


/**
 * Request a short-lived player URL bound to this site.
 * The provider documents this POST endpoint for official embeds.
 */
export async function signedPlayerEmbed(id, origin) {
  const videoId = String(id);
  if (!/^\d{1,12}$/.test(videoId)) return fail(400, "Invalid video ID");
  try {
    const response = await fetch(`https://adultembed.com/api/videos/${videoId}/get-embed/`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "X-Site-URL": origin || "https://pornigo.example"
      },
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 404) return fail(404, "This video is no longer available.");
    if (response.status === 429) return fail(429, "The player service is busy. Please retry shortly.", response.headers.get("retry-after") || "60");
    if (!response.ok) return fail(502, "The official player link could not be prepared.");
    const data = await response.json();
    const allowed = safeProviderUrl(data?.player_url, PLAYER_HOSTS);
    if (!allowed) return fail(502, "The provider returned an invalid player link.");
    const player = new URL(allowed);
    if (player.pathname !== `/player/embed/${videoId}/`) return fail(502, "The provider returned a player link for a different video.");
    return { status: 200, ttl: 0, body: { player_url: player.href } };
  } catch {
    return fail(502, "The official player could not be reached. Please retry.");
  }
}
