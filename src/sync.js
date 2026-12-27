import { getApiBase, video as normalizeVideo } from "./adultembed.js";

const isoNow = () => new Date().toISOString();
const slugify = value => String(value || "video").toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "video";
const json = value => JSON.stringify(value ?? null);
const maxPages = env => Math.max(1, Math.min(20, Number.parseInt(env.SYNC_MAX_PAGES_PER_RUN || "4", 10) || 4));
const bootstrapPageLimit = env => Math.max(1, Math.min(1000, Number.parseInt(env.SYNC_BOOTSTRAP_MAX_PAGES || "10", 10) || 10));
const syncRequestLimit = env => {
  const fallback = Math.min(12, maxPages(env) + 2);
  const configured = Number.parseInt(env.SYNC_MAX_REQUESTS_PER_RUN || String(fallback), 10);
  return Number.isFinite(configured) ? Math.min(12, Math.max(1, configured)) : fallback;
};

async function providerJson(env, path, params, requestBudget = null) {
  if (requestBudget) {
    if (requestBudget.used >= requestBudget.max) throw new Error("The crawler request budget for this run has been reached.");
    requestBudget.used++;
  }
  const base = getApiBase(env);
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  const response = await fetch(url, {
    headers: { "X-Site-URL": env.PUBLIC_SITE_URL || "https://pornigo.example" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(`AdultEmbed returned HTTP ${response.status} for ${path}`);
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(`AdultEmbed returned an invalid response for ${path}`);
  return data;
}

async function saveVideoPage(db, rawVideos) {
  const normalizedById = new Map();
  for (const raw of rawVideos) {
    const item = normalizeVideo(raw);
    if (item.id && item.player_url) normalizedById.set(String(item.id), item);
  }
  const normalized = [...normalizedById.values()];
  if (!normalized.length) return { added: 0, updated: 0 };
  const ids = normalized.map(v => String(v.id));
  const existing = await db.prepare(`SELECT provider_id FROM videos WHERE provider_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
  const old = new Set((existing?.results || []).map(x => String(x.provider_id)));
  const now = isoNow();
  const statement = db.prepare(`
    INSERT INTO videos (
      provider_id, slug, title, description, thumbnail_url, embed_url, duration, duration_seconds,
      published_at, last_updated, orientation, content_type, resolution, tags_json, tags_slugs_json,
      categories_json, performers_json, studio_json, views, metadata_json, is_active,
      first_seen_at, last_checked_at, removed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)
    ON CONFLICT(provider_id) DO UPDATE SET
      slug=excluded.slug, title=excluded.title, description=excluded.description,
      thumbnail_url=excluded.thumbnail_url, embed_url=excluded.embed_url, duration=excluded.duration,
      duration_seconds=excluded.duration_seconds, published_at=excluded.published_at,
      last_updated=excluded.last_updated, orientation=excluded.orientation, content_type=excluded.content_type,
      resolution=excluded.resolution, tags_json=excluded.tags_json, tags_slugs_json=excluded.tags_slugs_json,
      categories_json=excluded.categories_json, performers_json=excluded.performers_json,
      studio_json=excluded.studio_json, views=excluded.views, metadata_json=excluded.metadata_json,
      last_checked_at=excluded.last_checked_at
  `);
  const batch = normalized.map(v => statement.bind(
    String(v.id), slugify(v.title), v.title, v.description, v.thumbnail, v.player_url,
    v.duration, v.duration_seconds, v.published_at, v.last_updated, v.orientation,
    v.content_type, v.resolution, json(v.tags), json(v.tag_slugs), json(v.categories),
    json(v.performers), json(v.studio), v.views, json(v), now, now
  ));
  await db.batch(batch);
  return { added: ids.filter(id => !old.has(id)).length, updated: ids.filter(id => old.has(id)).length };
}

async function markRemoved(db, ids, removedAt) {
  const clean = [...new Set((ids || []).map(String).filter(id => /^\d{1,12}$/.test(id)))];
  let changed = 0;
  for (let i = 0; i < clean.length; i += 100) {
    const chunk = clean.slice(i, i + 100);
    if (!chunk.length) continue;
    const result = await db.prepare(`UPDATE videos SET is_active=0, removed_at=COALESCE(removed_at, ?), last_checked_at=? WHERE provider_id IN (${chunk.map(() => "?").join(",")}) AND is_active=1`)
      .bind(removedAt, removedAt, ...chunk).run();
    changed += Number(result?.meta?.changes || 0);
  }
  return changed;
}

async function acquireLock(db, token) {
  const now = isoNow();
  const expires = new Date(Date.now() + 180000).toISOString();
  const result = await db.prepare(`INSERT INTO sync_locks (name, token, expires_at) VALUES ('catalogue', ?, ?)
    ON CONFLICT(name) DO UPDATE SET token=excluded.token, expires_at=excluded.expires_at
    WHERE sync_locks.expires_at <= ?`).bind(token, expires, now).run();
  return Number(result?.meta?.changes || 0) > 0;
}

async function readState(db) {
  await db.prepare(`INSERT OR IGNORE INTO catalogue_sync_state (id, mode, next_page, bootstrap_started_at, updated_at)
    VALUES (1, 'bootstrap', 1, ?, ?)`).bind(isoNow(), isoNow()).run();
  return db.prepare("SELECT * FROM catalogue_sync_state WHERE id=1").first();
}

async function updateState(db, values) {
  const keys = Object.keys(values);
  if (!keys.length) return;
  const assignments = keys.map(k => `${k}=?`).join(", ");
  await db.prepare(`UPDATE catalogue_sync_state SET ${assignments}, updated_at=? WHERE id=1`)
    .bind(...keys.map(k => values[k]), isoNow()).run();
}

async function syncRemoved(db, state, env, requestBudget = null) {
  const now = isoNow();
  const isDue = !state.last_removed_check_at || Date.parse(state.last_removed_check_at) < Date.now() - 24 * 60 * 60 * 1000;
  if (!state.removed_since && !isDue) return { removed: 0, partial: false };
  let since = state.removed_since;
  let page = Number(state.removed_next_page || 1);
  if (!since) {
    since = state.last_removed_check_at || new Date(Date.now() - 7 * 86400000).toISOString();
    page = 1;
    await updateState(db, { removed_since: since, removed_next_page: 1 });
  }
  let removed = 0;
  let pages = 0;
  while (pages < 2 && (!requestBudget || requestBudget.used < requestBudget.max)) {
    const data = await providerJson(env, "/videos/removed", { since, page, per_page: 1000 }, requestBudget);
    if (!Array.isArray(data.results)) throw new Error("AdultEmbed removed-video response is missing results[]");
    const ids = data.results.map(item => item?.id).filter(x => /^\d{1,12}$/.test(String(x)));
    removed += await markRemoved(db, ids, now);
    pages++;
    const next = Number(data.next_page || 0);
    if (next > 0) {
      page = next;
      await updateState(db, { removed_since: since, removed_next_page: page });
    } else {
      await updateState(db, { removed_since: null, removed_next_page: 1, last_removed_check_at: now });
      return { removed, partial: false };
    }
  }
  return { removed, partial: true, error: requestBudget && requestBudget.used >= requestBudget.max ? "The crawler request budget was reached; the removal check will continue on the next run." : null };
}

export async function runCatalogueSync(env, triggeredBy = "cron") {
  const db = env.DB;
  if (!db) throw new Error("D1 binding DB is not configured");
  const token = crypto.randomUUID();
  const locked = await acquireLock(db, token);
  if (!locked) return { status: "already_running" };

  let runId = null;
  let pageProcessed = 0;
  let added = 0;
  let updated = 0;
  let removed = 0;
  let mode = "bootstrap";
  const startedAt = isoNow();
  const requestBudget = { max: syncRequestLimit(env), used: 0 };
  try {
    let state = await readState(db);
    mode = state.mode;
    const created = await db.prepare("INSERT INTO sync_runs (started_at, status, mode, triggered_by) VALUES (?, 'running', ?, ?)")
      .bind(startedAt, mode, triggeredBy).run();
    runId = created?.meta?.last_row_id ?? null;

    if (mode === "incremental" && !state.window_started_at) {
      const windowStartedAt = isoNow();
      const prior = state.last_success_at ? Date.parse(state.last_success_at) : Date.now() - 7 * 86400000;
      const querySince = new Date(Math.max(0, prior - 10 * 60000)).toISOString();
      await updateState(db, { window_started_at: windowStartedAt, query_since: querySince, next_page: 1, last_error: null });
      state = await readState(db);
    }

    const pageBudget = Math.min(maxPages(env), requestBudget.max);
    let completed = false;
    while (pageProcessed < pageBudget && requestBudget.used < requestBudget.max) {
      const params = mode === "bootstrap"
        ? { sort: "newest", page: state.next_page, per_page: 100, quality: "complete" }
        : { sort: "updated", updated_since: state.query_since, page: state.next_page, per_page: 100, quality: "complete" };
      const data = await providerJson(env, "/search", params, requestBudget);
      if (!Array.isArray(data.results)) throw new Error("AdultEmbed search response is missing results[]");
      const counts = await saveVideoPage(db, data.results);
      added += counts.added;
      updated += counts.updated;
      pageProcessed++;

      const currentPage = Number(data.page || state.next_page);
      const totalPages = Number(data.pages || 0);
      let nextPage = Number(data.next_page || 0);
      if (!nextPage && data.results.length >= 100 && (!totalPages || currentPage < totalPages)) nextPage = currentPage + 1;
      if (nextPage > 0) {
        if (mode === "bootstrap" && nextPage > bootstrapPageLimit(env)) {
          completed = true;
          const cursor = state.bootstrap_started_at || startedAt;
          await updateState(db, { mode: "incremental", next_page: 1, last_success_at: cursor, query_since: null, window_started_at: null, last_error: null });
          break;
        }
        await updateState(db, { next_page: nextPage, last_error: null });
        state = await readState(db);
      } else {
        completed = true;
        if (mode === "bootstrap") {
          const cursor = state.bootstrap_started_at || startedAt;
          await updateState(db, { mode: "incremental", next_page: 1, last_success_at: cursor, query_since: null, window_started_at: null, last_error: null });
        } else {
          await updateState(db, { next_page: 1, last_success_at: state.window_started_at || startedAt, query_since: null, window_started_at: null, last_error: null });
        }
        break;
      }
    }

    const freshState = await readState(db);
    let removalInfo = { removed: 0, partial: false };
    try {
      removalInfo = await syncRemoved(db, freshState, env, requestBudget);
      removed = removalInfo.removed;
    } catch (error) {
      // Do not advance the removal checkpoint; it will be retried on the next run.
      removalInfo = { removed: 0, partial: true, error: error.message };
    }

    const status = completed && !removalInfo.partial ? "success" : "partial";
    const messages = [];
    if (!completed) messages.push(`Catalogue sync paused safely after ${pageProcessed} page(s); next page is ${freshState.next_page}.`);
    if (requestBudget.used >= requestBudget.max) messages.push(`Crawler request budget reached (${requestBudget.used}/${requestBudget.max}); remaining work will continue on the next run.`);
    if (removalInfo.partial) messages.push(removalInfo.error || "Removed-video check will continue on the next run.");
    await db.prepare(`UPDATE sync_runs SET finished_at=?, status=?, pages_processed=?, videos_added=?, videos_updated=?, videos_removed=?, message=? WHERE id=?`)
      .bind(isoNow(), status, pageProcessed, added, updated, removed, messages.join(" ") || null, runId).run();
    return { status, mode, pages_processed: pageProcessed, requests_used: requestBudget.used, requests_budget: requestBudget.max, added, updated, removed, next_page: completed ? 1 : freshState.next_page, message: messages.join(" ") || null };
  } catch (error) {
    const message = String(error?.message || "Synchronization failed").slice(0, 500);
    await updateState(db, { last_error: message }).catch(() => {});
    if (runId !== null) {
      await db.prepare(`UPDATE sync_runs SET finished_at=?, status='failed', pages_processed=?, videos_added=?, videos_updated=?, videos_removed=?, error=? WHERE id=?`)
        .bind(isoNow(), pageProcessed, added, updated, removed, message, runId).run().catch(() => {});
    }
    throw error;
  } finally {
    await db.prepare("DELETE FROM sync_locks WHERE name='catalogue' AND token=?").bind(token).run().catch(() => {});
  }
}
