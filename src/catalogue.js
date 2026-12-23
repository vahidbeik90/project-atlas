const safePage = value => Math.max(1, Math.min(100000, Number.parseInt(value || "1", 10) || 1));
const safeLimit = value => Math.max(1, Math.min(50, Number.parseInt(value || "24", 10) || 24));
const split = value => String(value || "").split(",").map(x => x.trim()).filter(x => /^[a-z0-9-]{1,100}$/.test(x)).slice(0, 20);
const parse = value => { try { return JSON.parse(value || "null"); } catch { return null; } };
const CURATED_CATEGORIES = {
  solo: ["solo"], oral: ["oral", "blowjob"], anal: ["anal"], lesbian: ["lesbian"],
  interracial: ["interracial"], cosplay: ["cosplay"], outdoor: ["outdoor", "public"],
  fetish: ["fetish"], toys: ["toys", "toys-play"]
};
const PLATFORM_TAGS = { onlyfans: ["onlyfans"], fansly: ["fansly"], manyvids: ["manyvids"], patreon: ["patreon"], clips4sale: ["clips4sale"] };
const QUARANTINE_RE = /(?:^|[^a-z0-9])(?:leak|leaks|leaked|leaking)(?:$|[^a-z0-9])/i;
const QUARANTINE_SLUGS = new Set(["leak", "leaks", "leaked", "onlyfans-leaked", "onlyfans-leaks"]);
function isQuarantined(video) {
  const values = [video?.title, video?.description];
  for (const key of ["tags", "categories"]) for (const item of Array.isArray(video?.[key]) ? video[key] : []) {
    if (typeof item === "string") values.push(item);
    else if (item && typeof item === "object") values.push(item.name, item.slug);
  }
  return values.filter(Boolean).some(value => QUARANTINE_RE.test(String(value)) || QUARANTINE_SLUGS.has(String(value).toLowerCase().trim()));
}
const publicSafetySql = `LOWER(v.title) NOT LIKE '%leak%' AND LOWER(v.description) NOT LIKE '%leak%'
 AND NOT EXISTS (SELECT 1 FROM json_each(v.categories_json) q WHERE LOWER(COALESCE(json_extract(q.value,'$.slug'),'')) LIKE '%leak%' OR LOWER(COALESCE(json_extract(q.value,'$.name'),'')) LIKE '%leak%')
 AND NOT EXISTS (SELECT 1 FROM json_each(v.tags_slugs_json) q WHERE LOWER(q.value) LIKE '%leak%')
 AND NOT EXISTS (SELECT 1 FROM json_each(v.tags_json) q WHERE LOWER(CAST(q.value AS TEXT)) LIKE '%leak%')`;


export async function getStoredVideo(db, id) {
  if (!db || !/^\d{1,12}$/.test(String(id))) return null;
  const row = await db.prepare("SELECT metadata_json, is_active FROM videos WHERE provider_id = ? LIMIT 1").bind(String(id)).first();
  if (!row) return null;
  if (!row.is_active) return { inactive: true };
  const video = parse(row.metadata_json);
  return video && !isQuarantined(video) ? video : { inactive: true };
}

export async function listStoredVideos(db, params = {}) {
  const page = safePage(params.get("page"));
  const perPage = safeLimit(params.get("per_page"));
  const where = ["v.is_active = 1", publicSafetySql];
  const binds = [];
  const query = (params.get("query") || "").trim().slice(0, 100);
  if (query) { where.push("(LOWER(v.title) LIKE ? OR LOWER(v.description) LIKE ?)"); binds.push(`%${query.toLowerCase()}%`, `%${query.toLowerCase()}%`); }
  const orientation = params.get("orientation");
  if (orientation && orientation !== "all" && ["straight", "gay", "trans", "bi"].includes(orientation)) { where.push("v.orientation = ?"); binds.push(orientation); }
  const contentType = params.get("content_type");
  if (["scene", "amateur"].includes(contentType)) { where.push("v.content_type = ?"); binds.push(contentType); }
  const min = Number(params.get("min_duration"));
  if (Number.isFinite(min) && params.has("min_duration")) { where.push("v.duration_seconds >= ?"); binds.push(Math.max(0, Math.min(36000, min))); }
  const max = Number(params.get("max_duration"));
  if (Number.isFinite(max) && params.has("max_duration")) { where.push("v.duration_seconds <= ?"); binds.push(Math.max(1, Math.min(36000, max))); }

  const addJsonFilter = (jsonColumn, property, values) => {
    if (!values.length) return;
    const placeholders = values.map(() => "?").join(",");
    where.push(`EXISTS (SELECT 1 FROM json_each(v.${jsonColumn}) j WHERE json_extract(j.value, '$.${property}') IN (${placeholders}))`);
    binds.push(...values);
  };
  const requestedCategories = split(params.get("categories"));
  if (requestedCategories.length) {
    if (requestedCategories.some(slug => !CURATED_CATEGORIES[slug])) where.push("1 = 0");
    else {
      const slugs = [...new Set(requestedCategories.flatMap(slug => CURATED_CATEGORIES[slug]))];
      where.push(`EXISTS (SELECT 1 FROM json_each(v.categories_json) j WHERE LOWER(json_extract(j.value, '$.slug')) IN (${slugs.map(() => "?").join(",")}))`);
      binds.push(...slugs);
    }
  }
  addJsonFilter("performers_json", "slug", split(params.get("performers")));
  const studios = split(params.get("studios"));
  if (studios.length) { where.push(`json_extract(v.studio_json, '$.slug') IN (${studios.map(() => "?").join(",")})`); binds.push(...studios); }
  const tags = split(params.get("tags"));
  if (tags.length) { where.push(`EXISTS (SELECT 1 FROM json_each(v.tags_slugs_json) t WHERE t.value IN (${tags.map(() => "?").join(",")}))`); binds.push(...tags); }
  const excludeId = params.get("exclude_id");
  if (excludeId && /^\\d{1,12}$/.test(excludeId)) { where.push("v.provider_id <> ?"); binds.push(excludeId); }

  const sort = params.get("sort") || "newest";
  const orderBy = ({ newest: "COALESCE(v.published_at, v.first_seen_at) DESC, provider_id DESC", oldest: "COALESCE(v.published_at, v.first_seen_at) ASC, provider_id ASC", updated: "COALESCE(v.last_updated, v.first_seen_at) DESC", popular: "COALESCE(v.views, 0) DESC, COALESCE(v.published_at, v.first_seen_at) DESC", longest: "COALESCE(v.duration_seconds, 0) DESC", shortest: "COALESCE(v.duration_seconds, 0) ASC", random: "RANDOM()" })[sort] || "COALESCE(v.published_at, v.first_seen_at) DESC, provider_id DESC";
  const whereSql = where.join(" AND ");
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM videos v WHERE ${whereSql}`).bind(...binds).first();
  const rows = await db.prepare(`SELECT v.metadata_json FROM videos v WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .bind(...binds, perPage, (page - 1) * perPage).all();
  const total = Number(count?.total || 0);
  const pages = Math.ceil(total / perPage);
  return { page, per_page: perPage, total, pages, next_page: page < pages ? page + 1 : null, results: (rows?.results || []).map(x => parse(x.metadata_json)).filter(video => video && !isQuarantined(video)), source: "catalogue" };
}

export async function listStoredTaxonomy(db, type, params = new URLSearchParams()) {
  const page = safePage(params.get("page"));
  const perPage = Math.max(1, Math.min(100, Number.parseInt(params.get("per_page") || "100", 10) || 100));
  const query = (params.get("query") || "").trim().slice(0, 100).toLowerCase();
  let results = [];
  if (type === "categories" || type === "platforms") {
    const source = type === "categories" ? CURATED_CATEGORIES : PLATFORM_TAGS;
    for (const [slug, sourceSlugs] of Object.entries(source)) {
      const placeholders = sourceSlugs.map(() => "?").join(",");
      const condition = type === "categories"
        ? `EXISTS (SELECT 1 FROM json_each(v.categories_json) j WHERE LOWER(json_extract(j.value,'$.slug')) IN (${placeholders}))`
        : `EXISTS (SELECT 1 FROM json_each(v.tags_slugs_json) j WHERE LOWER(j.value) IN (${placeholders}))`;
      const row = await db.prepare(`SELECT COUNT(*) AS video_count FROM videos v WHERE v.is_active=1 AND ${publicSafetySql} AND ${condition}`).bind(...sourceSlugs).first();
      results.push({ slug, name: slug === "clips4sale" ? "Clips4Sale" : slug[0].toUpperCase() + slug.slice(1), video_count: Number(row?.video_count || 0) });
    }
  } else {
    let sql;
    if (type === "performers") sql = `SELECT json_extract(j.value,'$.slug') AS slug, json_extract(j.value,'$.name') AS name, COUNT(*) AS video_count FROM videos v, json_each(v.performers_json) j WHERE v.is_active=1 AND ${publicSafetySql} GROUP BY slug,name`;
    else if (type === "tags") sql = `SELECT s.value AS slug, n.value AS name, COUNT(*) AS video_count FROM videos v, json_each(v.tags_json) n JOIN json_each(v.tags_slugs_json) s ON n.key=s.key WHERE v.is_active=1 AND ${publicSafetySql} GROUP BY slug,name`;
    else if (type === "studios") sql = `SELECT json_extract(v.studio_json,'$.slug') AS slug, json_extract(v.studio_json,'$.name') AS name, COUNT(*) AS video_count FROM videos v WHERE v.is_active=1 AND v.studio_json IS NOT NULL AND ${publicSafetySql} GROUP BY slug,name`;
    else throw new Error("Unsupported taxonomy type");
    const rows = await db.prepare(`${sql} ORDER BY video_count DESC, name ASC`).all();
    results = (rows?.results || []).filter(x => x.slug && x.name);
  }
  if (query) results = results.filter(x => String(x.name).toLowerCase().includes(query));
  const total = results.length;
  const start = (page - 1) * perPage;
  results = results.slice(start, start + perPage);
  return { page, per_page: perPage, total, pages: Math.ceil(total / perPage), next_page: page * perPage < total ? page + 1 : null, results, source: "catalogue" };
}

export async function catalogueStats(db) {
  const counts = await db.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN is_active=0 THEN 1 ELSE 0 END) AS removed, SUM(CASE WHEN first_seen_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') THEN 1 ELSE 0 END) AS last_24h FROM videos`).first();
  const state = await db.prepare("SELECT * FROM catalogue_sync_state WHERE id=1").first();
  const latest = await db.prepare("SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1").first();
  return { counts: { total: Number(counts?.total || 0), active: Number(counts?.active || 0), removed: Number(counts?.removed || 0), last_24h: Number(counts?.last_24h || 0) }, state: state || null, latest_run: latest || null };
}

export async function recentSyncRuns(db, limit = 20) {
  const n = Math.max(1, Math.min(50, Number(limit) || 20));
  const result = await db.prepare("SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?").bind(n).all();
  return result?.results || [];
}

export async function sitemapVideoUrls(db, offset = 0, limit = 10000) {
  const rows = await db.prepare(`SELECT v.provider_id, v.slug FROM videos v WHERE v.is_active=1 AND ${publicSafetySql} ORDER BY COALESCE(v.published_at, v.first_seen_at) DESC LIMIT ? OFFSET ?`)
    .bind(Math.min(10000, Math.max(1, limit)), Math.max(0, offset)).all();
  return rows?.results || [];
}

export async function activeVideoCount(db) {
  const r = await db.prepare(`SELECT COUNT(*) AS total FROM videos v WHERE v.is_active=1 AND ${publicSafetySql}`).first();
  return Number(r?.total || 0);
}
