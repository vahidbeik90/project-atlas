const safePage = value => Math.max(1, Math.min(100000, Number.parseInt(value || "1", 10) || 1));
const safeLimit = value => Math.max(1, Math.min(50, Number.parseInt(value || "24", 10) || 24));
const split = value => String(value || "").split(",").map(x => x.trim()).filter(x => /^[a-z0-9-]{1,100}$/.test(x)).slice(0, 20);
const parse = value => { try { return JSON.parse(value || "null"); } catch { return null; } };

export async function getStoredVideo(db, id) {
  if (!db || !/^\d{1,12}$/.test(String(id))) return null;
  const row = await db.prepare("SELECT metadata_json, is_active FROM videos WHERE provider_id = ? LIMIT 1").bind(String(id)).first();
  if (!row) return null;
  if (!row.is_active) return { inactive: true };
  return parse(row.metadata_json);
}

export async function listStoredVideos(db, params = {}) {
  const page = safePage(params.get("page"));
  const perPage = safeLimit(params.get("per_page"));
  const where = ["is_active = 1"];
  const binds = [];
  const query = (params.get("query") || "").trim().slice(0, 100);
  if (query) { where.push("(LOWER(title) LIKE ? OR LOWER(description) LIKE ?)"); binds.push(`%${query.toLowerCase()}%`, `%${query.toLowerCase()}%`); }
  const orientation = params.get("orientation");
  if (orientation && orientation !== "all" && ["straight", "gay", "trans", "bi"].includes(orientation)) { where.push("orientation = ?"); binds.push(orientation); }
  const contentType = params.get("content_type");
  if (["scene", "amateur"].includes(contentType)) { where.push("content_type = ?"); binds.push(contentType); }
  const min = Number(params.get("min_duration"));
  if (Number.isFinite(min) && params.has("min_duration")) { where.push("duration_seconds >= ?"); binds.push(Math.max(0, Math.min(36000, min))); }
  const max = Number(params.get("max_duration"));
  if (Number.isFinite(max) && params.has("max_duration")) { where.push("duration_seconds <= ?"); binds.push(Math.max(1, Math.min(36000, max))); }

  const addJsonFilter = (jsonColumn, property, values) => {
    if (!values.length) return;
    const placeholders = values.map(() => "?").join(",");
    where.push(`EXISTS (SELECT 1 FROM json_each(v.${jsonColumn}) j WHERE json_extract(j.value, '$.${property}') IN (${placeholders}))`);
    binds.push(...values);
  };
  addJsonFilter("categories_json", "slug", split(params.get("categories")));
  addJsonFilter("performers_json", "slug", split(params.get("performers")));
  const studios = split(params.get("studios"));
  if (studios.length) { where.push(`json_extract(v.studio_json, '$.slug') IN (${studios.map(() => "?").join(",")})`); binds.push(...studios); }
  const tags = split(params.get("tags"));
  if (tags.length) { where.push(`EXISTS (SELECT 1 FROM json_each(v.tags_slugs_json) t WHERE t.value IN (${tags.map(() => "?").join(",")}))`); binds.push(...tags); }

  const sort = params.get("sort") || "newest";
  const orderBy = ({ newest: "COALESCE(published_at, first_seen_at) DESC, provider_id DESC", oldest: "COALESCE(published_at, first_seen_at) ASC, provider_id ASC", updated: "COALESCE(last_updated, first_seen_at) DESC", popular: "COALESCE(views, 0) DESC, COALESCE(published_at, first_seen_at) DESC", longest: "COALESCE(duration_seconds, 0) DESC", shortest: "COALESCE(duration_seconds, 0) ASC" })[sort] || "COALESCE(published_at, first_seen_at) DESC, provider_id DESC";
  const whereSql = where.join(" AND ");
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM videos v WHERE ${whereSql}`).bind(...binds).first();
  const rows = await db.prepare(`SELECT metadata_json FROM videos v WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .bind(...binds, perPage, (page - 1) * perPage).all();
  const total = Number(count?.total || 0);
  const pages = Math.ceil(total / perPage);
  return { page, per_page: perPage, total, pages, next_page: page < pages ? page + 1 : null, results: (rows?.results || []).map(x => parse(x.metadata_json)).filter(Boolean), source: "catalogue" };
}

export async function listStoredTaxonomy(db, type, params = new URLSearchParams()) {
  const page = safePage(params.get("page"));
  const perPage = Math.max(1, Math.min(100, Number.parseInt(params.get("per_page") || "100", 10) || 100));
  const query = (params.get("query") || "").trim().slice(0, 100).toLowerCase();
  let sql;
  if (type === "categories") sql = `SELECT json_extract(j.value,'$.slug') AS slug, json_extract(j.value,'$.name') AS name, COUNT(*) AS video_count FROM videos v, json_each(v.categories_json) j WHERE v.is_active=1 GROUP BY slug,name`;
  else if (type === "performers") sql = `SELECT json_extract(j.value,'$.slug') AS slug, json_extract(j.value,'$.name') AS name, COUNT(*) AS video_count FROM videos v, json_each(v.performers_json) j WHERE v.is_active=1 GROUP BY slug,name`;
  else if (type === "tags") sql = `SELECT s.value AS slug, n.value AS name, COUNT(*) AS video_count FROM videos v, json_each(v.tags_json) n JOIN json_each(v.tags_slugs_json) s ON n.key=s.key WHERE v.is_active=1 GROUP BY slug,name`;
  else if (type === "studios") sql = `SELECT json_extract(v.studio_json,'$.slug') AS slug, json_extract(v.studio_json,'$.name') AS name, COUNT(*) AS video_count FROM videos v WHERE v.is_active=1 AND v.studio_json IS NOT NULL GROUP BY slug,name`;
  else throw new Error("Unsupported taxonomy type");
  const rows = await db.prepare(`${sql} ORDER BY video_count DESC, name ASC`).all();
  let results = (rows?.results || []).filter(x => x.slug && x.name);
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
  const rows = await db.prepare("SELECT provider_id, slug FROM videos WHERE is_active=1 ORDER BY COALESCE(published_at, first_seen_at) DESC LIMIT ? OFFSET ?")
    .bind(Math.min(10000, Math.max(1, limit)), Math.max(0, offset)).all();
  return rows?.results || [];
}

export async function activeVideoCount(db) {
  const r = await db.prepare("SELECT COUNT(*) AS total FROM videos WHERE is_active=1").first();
  return Number(r?.total || 0);
}
