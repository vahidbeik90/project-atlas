import { catalogueStats, recentSyncRuns } from "./catalogue.js";
import { AD_PLACEMENTS, listPublicAds, attachAdEventTokens, listAdminAds, saveAdCreative, recordAdEvent } from "./ads.js";
import { listScenes as listPerverzijaScenes, listTaxonomy as listPerverzijaTaxonomy, getPerformer as getPerverzijaPerformer, getScene as getPerverzijaScene, listTagScenes as listPerverzijaTagScenes, sceneIsBlocked } from "./perverzija.js";

const CSP = `default-src 'self'; script-src 'self'; img-src 'self' data: https:; media-src 'self' https:; frame-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
const PAGE = /^\/(?:$|(?:search|new|trending|most-clicked|saved|categories|tags|performers|studios|stores|terms|privacy|removal|advertise|impressum)$|(?:category|tag|performer|studio)\/[a-z0-9-]+|video\/\d{1,12}-[a-z0-9-]+)$/;
const ADMIN_COOKIE = "__Host-pornigo-admin";
const ADMIN_TTL_SECONDS = 8 * 60 * 60;
const esc = value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const safeJson = value => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

function jsonResponse(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", ...extra
  }});
}
function proxyResponse(result) {
  return jsonResponse(result.body, result.status, result.retry ? { "retry-after": result.retry } : {});
}
function emptyContentBlocklist(installed = false) {
  return { videos: new Set(), performers: new Set(), studios: new Set(), installed };
}

async function loadContentBlocklist(db) {
  if (!db) return emptyContentBlocklist(false);
  try {
    const result = await db.prepare('SELECT entity_type,entity_id FROM content_blocklist').all();
    const blocked = emptyContentBlocklist(true);
    for (const row of result.results || []) {
      const id = String(row.entity_id || '').toLowerCase();
      if (!id) continue;
      if (row.entity_type === 'video') blocked.videos.add(id);
      else if (row.entity_type === 'performer') blocked.performers.add(id);
      else if (row.entity_type === 'studio') blocked.studios.add(id);
    }
    return blocked;
  } catch (error) {
    if (/no such table/i.test(error?.message || '')) return emptyContentBlocklist(false);
    throw error;
  }
}

function filterBlockedSceneResult(result, blocked) {
  if (!result || result.status !== 200 || !result.body) return result;
  const body = result.body;
  if (Array.isArray(body.results)) {
    const results = body.results.filter(item => !sceneIsBlocked(item, blocked));
    const removed = body.results.length - results.length;
    return { ...result, body: { ...body, results, total: Math.max(0, Number(body.total ?? results.length) - removed) } };
  }
  if (body.id && sceneIsBlocked(body, blocked)) return { status: 404, body: { error: 'Video is unavailable.' } };
  return result;
}
function htmlHeaders(nonce = "") {
  const policy = nonce ? CSP.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`) : CSP;
  return { "content-type": "text/html; charset=utf-8", "content-security-policy": policy,
    "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()" };
}
async function asset(env, origin, path = "/") {
  return env.ASSETS.fetch(new Request(origin + path));
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}
function constantTimeEqual(a, b) {
  const x = String(a || ""), y = String(b || "");
  let diff = x.length ^ y.length;
  const size = Math.max(x.length, y.length);
  for (let i = 0; i < size; i++) diff |= (x.charCodeAt(i % (x.length || 1)) || 0) ^ (y.charCodeAt(i % (y.length || 1)) || 0);
  return diff === 0;
}
function cookieValue(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.split(";").map(v => v.trim()).find(v => v.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : "";
}
async function createSession(secret) {
  const expires = Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS;
  const nonceBytes = crypto.getRandomValues(new Uint8Array(24));
  const payload = `${expires}.${base64Url(nonceBytes)}`;
  return `${payload}.${base64Url(await hmac(secret, payload))}`;
}
async function verifySession(request, env) {
  if (!env.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET.length < 32) return false;
  const token = cookieValue(request, ADMIN_COOKIE);
  const [exp, nonce, signature, extra] = token.split(".");
  if (!exp || !nonce || !signature || extra || !/^\d+$/.test(exp) || Number(exp) < Math.floor(Date.now() / 1000)) return false;
  try {
    const expected = base64Url(await hmac(env.ADMIN_SESSION_SECRET, `${exp}.${nonce}`));
    return constantTimeEqual(expected, signature);
  } catch { return false; }
}
function sameOrigin(request, url) {
  return request.headers.get("origin") === url.origin;
}
async function requestJson(request, maxBytes = 2048) {
  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().includes("application/json")) throw new Error("Expected application/json");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new Error("Request is too large");
  return JSON.parse(text || "{}");
}
async function hashIp(value, secret) {
  return base64Url(await hmac(secret, value || "unknown"));
}

const PUBLIC_API_WINDOW_MS = 60 * 1000;
const PUBLIC_API_FALLBACK_LIMITS = new Map();
const publicApiLimit = env => {
  const value = Number.parseInt(String(env.PUBLIC_API_RATE_LIMIT_PER_MINUTE || "240"), 10);
  return Number.isFinite(value) ? Math.min(1000, Math.max(1, value)) : 240;
};

async function checkPublicApiRateLimit(request, env) {
  const nowMs = Date.now();
  const windowStartedAt = Math.floor(nowMs / PUBLIC_API_WINDOW_MS) * PUBLIC_API_WINDOW_MS;
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const secret = env.FEEDBACK_RATE_SECRET || env.ADMIN_SESSION_SECRET;
  const persistentKey = secret && secret.length >= 32 ? await hashIp("public-api:" + ip, secret) : null;

  if (env.DB && persistentKey) {
    try {
      await env.DB.prepare(`INSERT INTO public_api_rate_limits (ip_hash,requests,window_started_at)
        VALUES (?,1,?)
        ON CONFLICT(ip_hash) DO UPDATE SET
          requests=CASE WHEN public_api_rate_limits.window_started_at<>excluded.window_started_at THEN 1 ELSE public_api_rate_limits.requests+1 END,
          window_started_at=excluded.window_started_at`).bind(persistentKey, windowStartedAt).run();
      const row = await env.DB.prepare("SELECT requests FROM public_api_rate_limits WHERE ip_hash=?").bind(persistentKey).first();
      return { allowed: Number(row?.requests || 0) <= publicApiLimit(env), retry: 60, persistent: true };
    } catch (error) {
      if (!/no such table/i.test(error?.message || "")) return { allowed: false, unavailable: true };
      // Keep public routes usable until migration 0008 is installed.
    }
  }

  const key = persistentKey || ip;
  const previous = PUBLIC_API_FALLBACK_LIMITS.get(key);
  const count = previous?.windowStartedAt === windowStartedAt ? previous.count + 1 : 1;
  PUBLIC_API_FALLBACK_LIMITS.set(key, { windowStartedAt, count });
  if (PUBLIC_API_FALLBACK_LIMITS.size > 10000) {
    for (const [storedKey, stored] of PUBLIC_API_FALLBACK_LIMITS) {
      if (nowMs - stored.windowStartedAt >= PUBLIC_API_WINDOW_MS) PUBLIC_API_FALLBACK_LIMITS.delete(storedKey);
    }
  }
  return { allowed: count <= publicApiLimit(env), retry: 60, persistent: false };
}

const perverzijaRequestOptions = env => ({
  db: env.DB,
  maxRequestsPerMinute: env.PERVERZIJA_MAX_REQUESTS_PER_MINUTE,
  maxRequestsPerHour: env.PERVERZIJA_MAX_REQUESTS_PER_HOUR
});

const OUTBOUND_CLICK_WINDOW_MS = 15 * 60 * 1000;
const OUTBOUND_CLICK_MAX_PER_WINDOW = 30;
const outboundClickFallbackLimits = new Map();

async function checkOutboundClickRateLimit(request, env) {
  const secret = env.FEEDBACK_RATE_SECRET || env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) return { allowed: false, configured: false };
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const key = await hashIp('outbound-click:' + ip, secret);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const windowStart = new Date(nowMs - OUTBOUND_CLICK_WINDOW_MS).toISOString();
  if (env.DB) {
    try {
      const retentionCutoff = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
      await env.DB.prepare('DELETE FROM outbound_click_rate_limits WHERE window_started_at < ?').bind(retentionCutoff).run();
      await env.DB.prepare(`INSERT INTO outbound_click_rate_limits (ip_hash, clicks, window_started_at) VALUES (?,1,?)
        ON CONFLICT(ip_hash) DO UPDATE SET
          clicks=CASE WHEN outbound_click_rate_limits.window_started_at < ? THEN 1 ELSE outbound_click_rate_limits.clicks+1 END,
          window_started_at=CASE WHEN outbound_click_rate_limits.window_started_at < ? THEN excluded.window_started_at ELSE outbound_click_rate_limits.window_started_at END`)
        .bind(key, now, windowStart, windowStart).run();
      const row = await env.DB.prepare('SELECT clicks FROM outbound_click_rate_limits WHERE ip_hash=?').bind(key).first();
      return { allowed: Number(row?.clicks || 0) <= OUTBOUND_CLICK_MAX_PER_WINDOW, persistent: true, configured: true };
    } catch (error) {
      if (!/no such table/i.test(error?.message || '')) throw error;
      // Use a bounded isolate-local fallback until migration 0006 is installed.
    }
  }
  let bucket = outboundClickFallbackLimits.get(key);
  if (!bucket || nowMs - bucket.startedAt >= OUTBOUND_CLICK_WINDOW_MS) {
    bucket = { startedAt: nowMs, count: 0 };
    outboundClickFallbackLimits.set(key, bucket);
  }
  if (bucket.count >= OUTBOUND_CLICK_MAX_PER_WINDOW) return { allowed: false, persistent: false, configured: true };
  bucket.count++;
  if (outboundClickFallbackLimits.size > 5000) {
    for (const [storedKey, stored] of outboundClickFallbackLimits) {
      if (nowMs - stored.startedAt >= OUTBOUND_CLICK_WINDOW_MS) outboundClickFallbackLimits.delete(storedKey);
    }
  }
  return { allowed: true, persistent: false, configured: true };
}
async function checkLoginRateLimit(db, ip, secret) {
  if (!db) return true;
  const now = new Date().toISOString();
  const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const retentionCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await db.prepare("DELETE FROM admin_login_attempts WHERE window_started_at < ?").bind(retentionCutoff).run();
  const key = await hashIp(ip, secret);
  await db.prepare(`INSERT INTO admin_login_attempts (ip_hash, attempts, window_started_at) VALUES (?,1,?)
    ON CONFLICT(ip_hash) DO UPDATE SET
      attempts=CASE WHEN admin_login_attempts.window_started_at < ? THEN 1 ELSE admin_login_attempts.attempts+1 END,
      window_started_at=CASE WHEN admin_login_attempts.window_started_at < ? THEN excluded.window_started_at ELSE admin_login_attempts.window_started_at END`)
    .bind(key, now, windowStart, windowStart).run();
  const row = await db.prepare("SELECT attempts FROM admin_login_attempts WHERE ip_hash=?").bind(key).first();
  return Number(row?.attempts || 0) <= 8;
}
async function login(request, env, url) {
  if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET.length < 32) {
    return jsonResponse({ error: "Admin credentials are not configured. Set ADMIN_PASSWORD and an ADMIN_SESSION_SECRET of at least 32 characters." }, 503);
  }
  let body;
  try { body = await requestJson(request); } catch { return jsonResponse({ error: "Invalid request" }, 400); }
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  if (!await checkLoginRateLimit(env.DB, ip, env.ADMIN_SESSION_SECRET)) return jsonResponse({ error: "Too many login attempts. Try again later." }, 429);
  if (!constantTimeEqual(body.password, env.ADMIN_PASSWORD)) return jsonResponse({ error: "Incorrect password" }, 401);
  if (env.DB) await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(await hashIp(ip, env.ADMIN_SESSION_SECRET)).run();
  const token = await createSession(env.ADMIN_SESSION_SECRET);
  return jsonResponse({ authenticated: true }, 200, { "set-cookie": `${ADMIN_COOKIE}=${token}; Path=/; Max-Age=${ADMIN_TTL_SECONDS}; Secure; HttpOnly; SameSite=Strict` });
}
async function logout(request, url) {
  if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
  return jsonResponse({ authenticated: false }, 200, { "set-cookie": `${ADMIN_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict` });
}

const FEEDBACK_VOTE_VALUES = ["accurate", "inaccurate"];
const FEEDBACK_CORRECTION_REASONS = ["wrong_title", "wrong_cover", "wrong_performer", "wrong_category", "broken_source", "duplicate", "other"];
const FEEDBACK_SAFETY_REASONS = ["illegal_content", "underage", "nonconsensual", "exploitation", "copyright", "privacy", "wrong_source", "other"];
const FEEDBACK_STATUSES = ["new", "reviewing", "resolved", "rejected"];
const cleanText = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";

async function submitListingFeedback(request, env, url) {
  if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
  if (!env.DB) return jsonResponse({ error: "Feedback storage is not configured." }, 503);
  const rateSecret = env.FEEDBACK_RATE_SECRET || env.ADMIN_SESSION_SECRET;
  if (!rateSecret || rateSecret.length < 32) return jsonResponse({ error: "Feedback protection is not configured. Set FEEDBACK_RATE_SECRET to a random secret of at least 32 characters." }, 503);
  let body;
  try { body = await requestJson(request, 4096); }
  catch { return jsonResponse({ error: "Invalid feedback request. Check the form and try again." }, 400); }

  const feedbackType = String(body.feedback_type || "");
  if (!["vote", "correction", "safety", "privacy", "advertiser"].includes(feedbackType)) return jsonResponse({ error: "Choose a valid feedback type." }, 400);
  const videoId = cleanText(body.video_id, 12);
  if (videoId && !/^\d{1,12}$/.test(videoId)) return jsonResponse({ error: "Invalid video identifier." }, 400);
  const listingUrl = cleanText(body.listing_url, 2048);
  const sourceUrl = cleanText(body.source_url, 2048);
  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) throw new Error();
    } catch { return jsonResponse({ error: "The original source URL must be a valid HTTPS address." }, 400); }
  }
  if (listingUrl) {
    try {
      const parsed = new URL(listingUrl, url.origin);
      if (parsed.origin !== url.origin || !/^\/video\/\d{1,12}(?:-[a-z0-9-]+)?\/?$/i.test(parsed.pathname)) throw new Error();
    } catch { return jsonResponse({ error: "Enter the exact Pornigo video page URL." }, 400); }
  }

  let vote = null, reason = null, details = "", reporterName = "", reporterEmail = "";
  if (feedbackType === "vote") {
    vote = String(body.vote || "");
    if (!FEEDBACK_VOTE_VALUES.includes(vote)) return jsonResponse({ error: "Choose whether this listing is accurate." }, 400);
    if (!videoId) return jsonResponse({ error: "A video identifier is required for this feedback." }, 400);
  } else if (feedbackType === "correction") {
    vote = "inaccurate";
    reason = String(body.reason || "");
    if (!FEEDBACK_CORRECTION_REASONS.includes(reason)) return jsonResponse({ error: "Choose what needs correcting." }, 400);
    if (!videoId) return jsonResponse({ error: "A video identifier is required for this correction." }, 400);
    details = cleanText(body.details, 500);
    if (reason === "other" && details.length < 8) return jsonResponse({ error: "Please add a short explanation for this correction." }, 400);
  } else if (feedbackType === "safety") {
    reason = String(body.reason || "");
    if (!FEEDBACK_SAFETY_REASONS.includes(reason)) return jsonResponse({ error: "Choose a report category." }, 400);
    if (!listingUrl) return jsonResponse({ error: "Provide the exact Pornigo video page URL being reported." }, 400);
    details = cleanText(body.details, 1000);
    if (details.length < 20) return jsonResponse({ error: "Please explain the report in at least 20 characters." }, 400);
    reporterName = cleanText(body.reporter_name, 100);
    reporterEmail = cleanText(body.reporter_email, 254).toLowerCase();
    if (reason !== "underage") {
      if (!reporterName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
        return jsonResponse({ error: "Please provide your name and a valid email address so the report can be assessed." }, 400);
      }
    } else if (reporterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      return jsonResponse({ error: "Enter a valid email address or leave it blank for this safety report." }, 400);
    }
    if (body.good_faith !== true) return jsonResponse({ error: "Please confirm the good-faith statement before submitting." }, 400);
  } else if (feedbackType === "privacy") {
    reason = String(body.reason || "");
    if (!["access","rectification","erasure","restriction","portability","objection","other"].includes(reason)) return jsonResponse({ error: "Choose a privacy request type." }, 400);
    details = cleanText(body.details, 1000);
    reporterName = cleanText(body.reporter_name, 100);
    reporterEmail = cleanText(body.reporter_email, 254).toLowerCase();
    if (details.length < 20 || !reporterName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      return jsonResponse({ error: "Provide your name, a valid contact email and a short explanation of your privacy request." }, 400);
    }
  } else if (feedbackType === "advertiser") {
    reason = "campaign_enquiry";
    details = cleanText(body.details, 1500);
    reporterName = cleanText(body.reporter_name, 100);
    reporterEmail = cleanText(body.reporter_email, 254).toLowerCase();
    if (details.length < 20 || !reporterName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      return jsonResponse({ error: "Provide your contact name, a valid business email and campaign details." }, 400);
    }
  }

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await hashIp(`feedback:${feedbackType}:${ip}`, rateSecret);
  const now = new Date().toISOString();
  const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  try {
    await env.DB.prepare("DELETE FROM feedback_rate_limits WHERE window_started_at < ?").bind(windowStart).run();
    await env.DB.prepare(`INSERT INTO feedback_rate_limits (ip_hash, submissions, window_started_at) VALUES (?,1,?)
      ON CONFLICT(ip_hash) DO UPDATE SET
        submissions=CASE WHEN feedback_rate_limits.window_started_at < ? THEN 1 ELSE feedback_rate_limits.submissions+1 END,
        window_started_at=CASE WHEN feedback_rate_limits.window_started_at < ? THEN excluded.window_started_at ELSE feedback_rate_limits.window_started_at END`)
      .bind(ipHash, now, windowStart, windowStart).run();
    const limitRow = await env.DB.prepare("SELECT submissions FROM feedback_rate_limits WHERE ip_hash=?").bind(ipHash).first();
    if (Number(limitRow?.submissions || 0) > 8) return jsonResponse({ error: "You have reached the daily feedback limit. Please try again tomorrow." }, 429);
    const id = crypto.randomUUID();
    const rawCountry = request.cf?.country || request.headers.get("cf-ipcountry") || "XX";
    const country = /^[A-Z]{2}$/.test(String(rawCountry).toUpperCase()) ? String(rawCountry).toUpperCase() : "XX";
    await env.DB.prepare(`INSERT INTO listing_feedback
      (id,video_id,listing_url,source_url,feedback_type,vote,reason,details,reporter_name,reporter_email,country_code,status,admin_note,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,'new','',?,?)`)
      .bind(id, videoId || null, listingUrl, sourceUrl, feedbackType, vote, reason, details, reporterName, reporterEmail, country, now, now).run();
    return jsonResponse({ submitted: true, reference: id }, 201);
  } catch (error) {
    return jsonResponse({ error: error.message || "Feedback could not be saved. Please try again." }, 503);
  }
}

async function adminApi(request, env, url, ctx) {
  const path = url.pathname;
  if (path === "/api/admin/login" && request.method === "POST") return login(request, env, url);
  if (path === "/api/admin/logout" && request.method === "POST") return logout(request, url);
  if (!await verifySession(request, env)) return jsonResponse({ error: "Authentication required" }, 401);
  if (!env.DB) return jsonResponse({ error: "D1 database binding DB is not configured" }, 503);
  if (request.method === "GET" && path === "/api/admin/ads") {
    try { return jsonResponse(await listAdminAds(env.DB)); }
    catch { return jsonResponse({ error: "Advertising tables are not installed yet. Apply migration 0002_ads.sql to this D1 database." }, 503); }
  }
  if (request.method === "POST" && path === "/api/admin/ads") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 8192); }
    catch { return jsonResponse({ error: "Invalid advertising campaign request" }, 400); }
    try { return jsonResponse({ saved: await saveAdCreative(env.DB, body) }); }
    catch (error) { return jsonResponse({ error: error.message || "Campaign could not be saved." }, 400); }
  }

  if (request.method === "GET" && path === "/api/admin/content-blocklist") {
    try {
      const result = await env.DB.prepare("SELECT entity_type,entity_id,reason,source_feedback_id,created_at FROM content_blocklist ORDER BY created_at DESC LIMIT 500").all();
      return jsonResponse({ entries: result.results || [] });
    } catch { return jsonResponse({ error: "Content blocklist is not installed yet. Apply migration 0007_content_blocklist.sql to this D1 database." }, 503); }
  }
  if (request.method === "POST" && path === "/api/admin/content-blocklist/block") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 2048); }
    catch { return jsonResponse({ error: "Invalid block request." }, 400); }
    const entityType = String(body.entity_type || "");
    const rawId = String(body.entity_id || body.video_id || "").trim().toLowerCase();
    const entityId = entityType === "video" ? sceneNumericId(rawId) : /^[a-z0-9-]{1,100}$/.test(rawId) ? rawId : null;
    if (!["video","performer","studio"].includes(entityType) || !entityId) return jsonResponse({ error: "Choose a valid video, performer or studio identifier." }, 400);
    const feedbackId = cleanText(body.feedback_id, 64);
    let reason = cleanText(body.reason, 500);
    if (feedbackId) {
      try {
        const report = await env.DB.prepare("SELECT id,video_id,feedback_type,reason FROM listing_feedback WHERE id=? LIMIT 1").bind(feedbackId).first();
        if (!report || report.feedback_type !== "safety" || entityType !== "video" || String(report.video_id || "") !== entityId) {
          return jsonResponse({ error: "A video can only be blocked from its matching safety report." }, 403);
        }
        reason = "Safety report: " + String(report.reason || reason || "review required");
      } catch { return jsonResponse({ error: "The linked safety report could not be verified." }, 503); }
    }
    const now = new Date().toISOString();
    try {
      await env.DB.prepare("INSERT INTO content_blocklist (entity_type,entity_id,reason,source_feedback_id,created_at) VALUES (?,?,?,?,?) ON CONFLICT(entity_type,entity_id) DO UPDATE SET reason=excluded.reason,source_feedback_id=excluded.source_feedback_id,created_at=excluded.created_at")
        .bind(entityType,entityId,reason,feedbackId || null,now).run();
      return jsonResponse({ blocked: true, entity_type: entityType, entity_id: entityId });
    } catch { return jsonResponse({ error: "Content blocklist is not installed yet. Apply migration 0007_content_blocklist.sql to this D1 database." }, 503); }
  }
  if (request.method === "POST" && path === "/api/admin/content-blocklist/unblock") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 1024); }
    catch { return jsonResponse({ error: "Invalid unblock request." }, 400); }
    const entityType = String(body.entity_type || "");
    const rawId = String(body.entity_id || "").trim().toLowerCase();
    const entityId = entityType === "video" ? sceneNumericId(rawId) : /^[a-z0-9-]{1,100}$/.test(rawId) ? rawId : null;
    if (!["video","performer","studio"].includes(entityType) || !entityId) return jsonResponse({ error: "Choose a valid blocklist entry." }, 400);
    try {
      await env.DB.prepare("DELETE FROM content_blocklist WHERE entity_type=? AND entity_id=?").bind(entityType,entityId).run();
      return jsonResponse({ unblocked: true, entity_type: entityType, entity_id: entityId });
    } catch { return jsonResponse({ error: "Content blocklist is not installed yet. Apply migration 0007_content_blocklist.sql to this D1 database." }, 503); }
  }
  if (request.method === "GET" && path === "/api/admin/feedback") {
    const status = url.searchParams.get("status") || "all";
    const type = url.searchParams.get("type") || "all";
    if (status !== "all" && !FEEDBACK_STATUSES.includes(status)) return jsonResponse({ error: "Invalid feedback status" }, 400);
    if (!["all","safety","vote","correction","privacy","advertiser"].includes(type)) return jsonResponse({ error: "Invalid feedback type" }, 400);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    const page = Math.min(10000, Math.max(1, Number(url.searchParams.get("page") || 1)));
    const conditions = [], values = [];
    if (status !== "all") { conditions.push("status=?"); values.push(status); }
    if (type !== "all") { conditions.push("feedback_type=?"); values.push(type); }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    try {
      const result = await env.DB.prepare("SELECT * FROM listing_feedback" + where + " ORDER BY CASE WHEN feedback_type='safety' THEN 0 ELSE 1 END, created_at DESC, id DESC LIMIT ? OFFSET ?")
        .bind(...values, limit, (page - 1) * limit).all();
      const totalRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM listing_feedback" + where).bind(...values).first();
      const countRows = await env.DB.prepare("SELECT status,COUNT(*) AS total FROM listing_feedback GROUP BY status").all();
      const counts = Object.fromEntries((countRows.results || []).map(row => [row.status, Number(row.total || 0)]));
      const total = Number(totalRow?.total || 0);
      return jsonResponse({ feedback: result.results || [], counts, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } });
    } catch { return jsonResponse({ error: "Feedback tables are not installed yet. Apply migration 0003_feedback.sql to this D1 database." }, 503); }
  }
  if (request.method === "POST" && path === "/api/admin/feedback/update") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 4096); }
    catch { return jsonResponse({ error: "Invalid feedback update." }, 400); }
    const id = cleanText(body.id, 64);
    const status = String(body.status || "");
    const adminNote = cleanText(body.admin_note, 1000);
    if (!id || !FEEDBACK_STATUSES.includes(status)) return jsonResponse({ error: "Choose a valid report and status." }, 400);
    try {
      const result = await env.DB.prepare("UPDATE listing_feedback SET status=?, admin_note=?, updated_at=? WHERE id=?")
        .bind(status, adminNote, new Date().toISOString(), id).run();
      if (!Number(result.meta?.changes || 0)) return jsonResponse({ error: "Feedback record not found." }, 404);
      return jsonResponse({ updated: true });
    } catch { return jsonResponse({ error: "Feedback could not be updated." }, 503); }
  }
  if (request.method === "GET" && path === "/api/admin/video-analytics") {
    try {
      const days = url.searchParams.get("days") || "30";
      return jsonResponse(await videoOutboundAnalytics(env.DB, days));
    } catch {
      return jsonResponse({ error: "Outbound click tables are not installed yet. Apply migration 0004_outbound_clicks.sql to this D1 database." }, 503);
    }
  }
  if (request.method === "GET" && path === "/api/admin/status") return jsonResponse(await catalogueStats(env.DB));
  if (request.method === "GET" && path === "/api/admin/logs") {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20)));
    return jsonResponse({ runs: await recentSyncRuns(env.DB, limit) });
  }
  if (request.method === "POST" && (path === "/api/admin/sync" || path === "/api/admin/retry")) {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    return jsonResponse({ error: "Legacy single-provider synchronization is disabled. Public discovery now reads from the global source adapter." }, 410);
  }
  return jsonResponse({ error: "Not found" }, 404);
}

async function page(url, env, origin) {
  const [, kind, arg] = url.pathname.split("/");
  let status = PAGE.test(url.pathname) ? 200 : 404;
  let title = "Pornigo";
  let description = "Pornigo is an adults-only video discovery site.";
  let image = null;
  let canonicalPath = url.pathname;
  let bootstrap = null;
  if (arg) title = `${arg.replace(/-/g, " ")} | Pornigo`;
  else if (kind) title = `${kind[0].toUpperCase() + kind.slice(1)} | Pornigo`;
  if (kind === "new") title = "New Videos | Pornigo";
  if (kind === "trending") title = "Trending Videos | Pornigo";
  if (kind === "most-clicked") title = "Most Clicked Videos | Pornigo";
  if (kind === "saved") title = "Saved Videos | Pornigo";

  const pageNumber = Number(url.searchParams.get("page"));
  if (Number.isSafeInteger(pageNumber) && pageNumber > 1) canonicalPath += `?page=${pageNumber}`;
  const pageMeta = {
    terms: ["Terms of Use | Pornigo", "Terms for the Pornigo adults-only discovery catalogue."],
    privacy: ["Privacy | Pornigo", "Pre-launch information about privacy and data handling on Pornigo."],
    removal: ["Content Removal | Pornigo", "How to report a Pornigo listing for review or removal."],
    advertise: ["Advertise with Pornigo", "Advertising placements, creative formats and campaign enquiries for Pornigo."],
    impressum: ["Impressum | Pornigo", "Provider identification and legal contact information for Pornigo."]
  };
  if (pageMeta[kind]) { title = pageMeta[kind][0]; description = pageMeta[kind][1]; }
  const noIndex = status !== 200 || ["search", "saved", "removal", "privacy", "terms", "impressum"].includes(kind);
  const head = `<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(origin + canonicalPath)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(origin + canonicalPath)}">${image ? `<meta property="og:image" content="${esc(image)}">` : ""}`;
  const htmlResponse = await asset(env, origin, "/");
  const html = await htmlResponse.text();
  const publicEmail = value => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? value.trim() : "";
  const configuredEmail = publicEmail(env.CONTACT_EMAIL);
  const publicText = value => typeof value === "string" ? value.trim().replace(/[\r\n\t]/g, " ").slice(0, 300) : "";
  const contactConfig = {
    contactEmail: configuredEmail,
    privacyEmail: publicEmail(env.PRIVACY_EMAIL) || configuredEmail,
    removalEmail: publicEmail(env.REMOVAL_EMAIL) || configuredEmail,
    advertiseEmail: publicEmail(env.ADVERTISE_EMAIL) || configuredEmail,
    operatorName: publicText(env.LEGAL_OPERATOR_NAME),
    operatorAddress: publicText(env.LEGAL_OPERATOR_ADDRESS),
    operatorEmail: publicEmail(env.LEGAL_CONTACT_EMAIL) || configuredEmail,
    operatorPhone: publicText(env.LEGAL_OPERATOR_PHONE)
  };
  const nonce = base64Url(crypto.getRandomValues(new Uint8Array(16)));
  const bootScript = `<script nonce="${nonce}">window.__PORNIGO_BOOTSTRAP__=${safeJson(bootstrap)};window.__PORNIGO_CONFIG__=${safeJson(contactConfig)};</script>`;
  const robotsMeta = noIndex ? '<meta name="robots" content="noindex,nofollow">' : '<meta name="robots" content="index,follow">';
  const output = html.replace('<meta name="robots" content="index,follow">', robotsMeta)
    .replace("<!--head-->", head).replace("<!--boot-->", bootScript);
  return new Response(output, { status, headers: htmlHeaders(nonce) });
}

function xmlResponse(xml) {
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=900", "x-content-type-options": "nosniff" } });
}
async function sitemap(url) {
  const paths = ["/", "/new", "/search", "/categories", "/tags", "/performers", "/studios", "/advertise", "/impressum"];
  const body = paths.map(path => `<url><loc>${esc(url.origin + path)}</loc></url>`).join("");
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
}

function cleanOutboundText(value, maxLength = 500) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";
}
function safeOutboundSource(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase();
    const allowed = host === "tube.perverzija.com" || host.endsWith(".perverzija.com")
      || host === "faphouse.com" || host.endsWith(".faphouse.com");
    return url.protocol === "https:" && allowed && !url.username && !url.password && !url.port
      ? { url: url.href, host } : null;
  } catch { return null; }
}
function safeOutboundThumbnail(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase();
    const allowed = host === "perverzija.com" || host.endsWith(".perverzija.com")
      || host === "kickass.com" || host.endsWith(".kickass.com");
    return url.protocol === "https:" && allowed && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}
function cleanSourceViews(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 && number <= 1000000000000 ? number : null;
}
function sceneNumericId(value) {
  const id = String(value || "").replace(/^pvdb-/, "");
  return /^\d{1,12}$/.test(id) ? id : null;
}
function outboundSceneMetadata(scene) {
  const videoId = sceneNumericId(scene?.external_id || scene?.id);
  const source = safeOutboundSource(scene?.source_url);
  const thumbnail = safeOutboundThumbnail(scene?.thumbnail);
  if (!videoId || !source || !thumbnail) return null;
  return {
    videoId,
    title: cleanOutboundText(scene.title, 500),
    thumbnail,
    duration: cleanOutboundText(scene.duration, 20),
    sourceSite: cleanOutboundText(scene.source_site, 100),
    source,
    sourceViews: cleanSourceViews(scene.views)
  };
}

async function resolveCanonicalOutboundVideo(value, options = {}) {
  const id = sceneNumericId(value);
  if (!id) return null;
  const response = await getPerverzijaScene(id, options);
  if (response.status !== 200 || !response.body) return null;
  const metadata = outboundSceneMetadata(response.body);
  if (!metadata || metadata.videoId !== id) return null;
  const sourceViews = metadata.sourceViews;
  return { ...response.body, source_views: sourceViews, views: sourceViews, views_estimated: false, source_link_type: 'watch' };
}

async function resolveCanonicalOutboundVideos(ids, concurrency = 4, options = {}) {
  const results = [];
  for (let index = 0; index < ids.length; index += concurrency) {
    const batch = await Promise.all(ids.slice(index, index + concurrency).map(id => resolveCanonicalOutboundVideo(id, options)));
    results.push(...batch.filter(Boolean));
  }
  return results;
}

async function recordOutboundClick(db, scene, countryCode = 'XX') {
  if (!db) throw new Error('D1 database binding DB is not configured');
  const metadata = outboundSceneMetadata(scene);
  if (!metadata) throw new Error('The source video could not be verified.');
  const { videoId, title, thumbnail, duration, sourceSite, source, sourceViews } = metadata;
  const country = /^[A-Z]{2}$/.test(String(countryCode || '').toUpperCase())
    ? String(countryCode).toUpperCase() : 'XX';
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO video_outbound_stats
      (video_id,title,thumbnail_url,duration,source_site,source_host,source_views,clicks_total,created_at,updated_at,last_clicked_at)
      VALUES (?,?,?,?,?,?,?,1,?,?,?)
      ON CONFLICT(video_id) DO UPDATE SET
        title=excluded.title, thumbnail_url=excluded.thumbnail_url, duration=excluded.duration,
        source_site=excluded.source_site, source_host=excluded.source_host, source_views=excluded.source_views,
        clicks_total=video_outbound_stats.clicks_total+1, updated_at=excluded.updated_at,last_clicked_at=excluded.last_clicked_at`)
      .bind(videoId,title,thumbnail,duration,sourceSite,source.host,sourceViews,now,now,now),
    db.prepare(`INSERT INTO video_outbound_click_events (video_id,source_host,country_code,created_at)
      VALUES (?,?,?,?)`).bind(videoId,source.host,country,now)
  ]);
  return { recorded: true };
}

async function keepSourceMetadataOnly(result) {
  // Public view counts come only from the source record. Unknown counts stay hidden;
  // referral clicks are analytics and never become provider view counts.
  if (!result || result.status !== 200 || !result.body) return result;
  const body = result.body;
  const merge = item => {
    const sourceViews = cleanSourceViews(item?.views);
    return { ...item, source_views: sourceViews, views: sourceViews, views_estimated: false };
  };
  return { ...result, body: Array.isArray(body.results) ? { ...body, results: body.results.map(merge) } : merge(body) };
}

async function getMostClickedVideos(db, limit = 24, options = {}) {
  const size = Math.min(100, Math.max(1, Number(limit) || 24));
  const result = await db.prepare(`SELECT video_id,clicks_total
    FROM video_outbound_stats WHERE clicks_total>0
    ORDER BY clicks_total DESC,last_clicked_at DESC LIMIT ?`).bind(size).all();
  return resolveCanonicalOutboundVideos((result.results || []).map(item => item.video_id), 4, { ...options, db });
}
async function getTrendingVideos(db, limit = 24, options = {}) {
  const size = Math.min(100, Math.max(1, Number(limit) || 24));
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  let popular = [];
  if (db) {
    const rows = await db.prepare(`SELECT s.video_id,COUNT(e.id) AS clicks_period,MAX(e.created_at) AS last_clicked_at
      FROM video_outbound_click_events e JOIN video_outbound_stats s ON s.video_id=e.video_id
      WHERE e.created_at>=? GROUP BY s.video_id
      ORDER BY COUNT(e.id) DESC,MAX(e.created_at) DESC LIMIT ?`).bind(cutoff,size).all();
    popular = await resolveCanonicalOutboundVideos((rows.results || []).map(item => item.video_id), 4, { ...options, db });
  }
  if (popular.length >= size) return { status: 200, body: { page: 1, per_page: size, total: popular.length, pages: 1, next_page: null, results: popular, ranking_basis: "Pornigo referrals in the last 7 days" } };
  const freshResponse = await listPerverzijaScenes(new URLSearchParams({ sort: "newest", per_page: String(Math.min(100, size * 3)) }), { ...options, db });
  if (freshResponse.status !== 200) return freshResponse;
  const seen = new Set(popular.map(item => sceneNumericId(item.id)));
  for (const item of freshResponse.body.results || []) {
    const id = sceneNumericId(item.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    popular.push({ ...item, outbound_clicks: Number(item.outbound_clicks || 0), ranking_basis: "recently indexed" });
    if (popular.length >= size) break;
  }
  return { status: 200, body: { ...freshResponse.body, per_page: size, results: popular, ranking_basis: "7-day Pornigo referrals with recent additions filling remaining slots" } };
}
async function videoOutboundAnalytics(db, days = 30) {
  const periodDays = Math.min(365, Math.max(1, Number(days) || 30));
  const cutoff = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
  const [period, allTime, daily, top] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS clicks,COUNT(DISTINCT video_id) AS videos
      FROM video_outbound_click_events WHERE created_at>=?`).bind(cutoff).first(),
    db.prepare(`SELECT COALESCE(SUM(clicks_total),0) AS clicks,COUNT(*) AS videos
      FROM video_outbound_stats WHERE clicks_total>0`).first(),
    db.prepare(`SELECT substr(created_at,1,10) AS day,COUNT(*) AS clicks
      FROM video_outbound_click_events WHERE created_at>=?
      GROUP BY substr(created_at,1,10) ORDER BY day ASC`).bind(cutoff).all(),
    db.prepare(`SELECT s.video_id,s.title,s.source_site,s.clicks_total,COUNT(e.id) AS clicks_period
      FROM video_outbound_stats s LEFT JOIN video_outbound_click_events e
      ON e.video_id=s.video_id AND e.created_at>=?
      GROUP BY s.video_id ORDER BY clicks_period DESC,s.clicks_total DESC LIMIT 20`).bind(cutoff).all()
  ]);
  return {
    days: periodDays,
    summary: {
      clicks_period: Number(period?.clicks || 0),
      videos_period: Number(period?.videos || 0),
      clicks_all_time: Number(allTime?.clicks || 0),
      videos_all_time: Number(allTime?.videos || 0)
    },
    daily: daily.results || [],
    top: top.results || []
  };
}


async function publicApi(request, env, url) {
  // Campaign tags and click identifiers are metadata, not catalogue filters.
  // Strip them before any strict public API query validation or upstream call.
  const trackingParameter = /^(?:utm_[a-z0-9_]+|fbclid|gclid|dclid|gclsrc|gbraid|wbraid|msclkid|ttclid|twclid|yclid|igshid|mc_cid|mc_eid|vero_id|_ga|_gl)$/i;
  for (const key of [...url.searchParams.keys()]) {
    if (trackingParameter.test(key)) url.searchParams.delete(key);
  }
  const path = url.pathname.slice(4);
  const apiRate = await checkPublicApiRateLimit(request, env);
  if (!apiRate.allowed) {
    return apiRate.unavailable
      ? jsonResponse({ error: "Public API protection is temporarily unavailable." }, 503)
      : jsonResponse({ error: "Too many requests. Please retry in a minute." }, 429, { "retry-after": String(apiRate.retry || 60) });
  }
  if (path === "/feedback" && request.method === "POST") return submitListingFeedback(request, env, url);
  if (path === "/outbound-click" && request.method === "POST") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    if (!env.DB) return jsonResponse({ error: "Outbound click tracking is not configured." }, 503);
    let body;
    try { body = await requestJson(request, 1024); }
    catch { return jsonResponse({ error: "Invalid outbound click request" }, 400); }
    const videoId = sceneNumericId(body?.video_id);
    if (!videoId) return jsonResponse({ error: "Invalid video identifier." }, 400);
    let rate;
    try { rate = await checkOutboundClickRateLimit(request, env); }
    catch { return jsonResponse({ error: "Outbound click tracking is temporarily unavailable." }, 503); }
    if (!rate.configured) return jsonResponse({ error: "Outbound click protection is not configured." }, 503);
    if (!rate.allowed) return jsonResponse({ error: "Too many outbound clicks. Please try again later." }, 429);
    const sourceRecord = await getPerverzijaScene(videoId, perverzijaRequestOptions(env));
    if (sourceRecord.status !== 200 || !sourceRecord.body || sceneNumericId(sourceRecord.body.id) !== videoId) {
      const status = sourceRecord.status === 404 ? 404 : sourceRecord.status === 429 ? 429 : 503;
      return jsonResponse({ error: "The source video could not be verified." }, status,
        status === 429 ? { "retry-after": String(sourceRecord.retry || 60) } : {});
    }
    try {
      await recordOutboundClick(env.DB, sourceRecord.body, request.cf?.country || request.headers.get("cf-ipcountry") || "XX");
      return jsonResponse({ recorded: true }, 202);
    } catch {
      return jsonResponse({ error: "Outbound click tracking is temporarily unavailable." }, 503);
    }
  }
  if (path === "/ad-events" && request.method === "POST") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 1024); }
    catch { return jsonResponse({ error: "Invalid event request" }, 400); }
    try {
      const result = await recordAdEvent(env.DB, body, request.cf?.country || request.headers.get("cf-ipcountry") || "XX", env.AD_EVENT_SECRET);
      return result.duplicate
        ? jsonResponse({ error: "This advertising event was already recorded." }, 409)
        : jsonResponse({ recorded: true }, 202);
    } catch (error) { return jsonResponse({ error: error.message || "Event could not be recorded." }, 400); }
  }
  if (request.method === "GET" && path === "/ads") {
    const placement = url.searchParams.get("placement") || "";
    if (!AD_PLACEMENTS.includes(placement)) return jsonResponse({ error: "Invalid ad placement" }, 400);
    if (!env.AD_EVENT_SECRET || env.AD_EVENT_SECRET.length < 32) return jsonResponse({ error: "Advertising event verification is not configured." }, 503);
    const ads = await listPublicAds(env.DB, placement, request.cf?.country || request.headers.get("cf-ipcountry") || "XX");
    return jsonResponse({ ads: await attachAdEventTokens(ads, env.AD_EVENT_SECRET) });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return jsonResponse({ error: "Method not allowed" }, 405, { allow: "GET, HEAD" });
  let blocked;
  try { blocked = await loadContentBlocklist(env.DB); }
  catch { return jsonResponse({ error: "Content moderation is temporarily unavailable." }, 503); }
  // Public discovery now reads from the global Perverzija DB scene index.
  // Records carry their own watch URL; playback stays on that source instead of
  // embedding an unverified third-party player.
  const sceneMatch = path.match(/^\/scene\/(\d{1,12})$/);
  if (sceneMatch) {
    const result = await getPerverzijaScene(sceneMatch[1], perverzijaRequestOptions(env));
    if (result.status === 200 && sceneIsBlocked(result.body, blocked)) return jsonResponse({ error: "Video is unavailable." }, 404);
    return proxyResponse(await keepSourceMetadataOnly(result, env.DB));
  }
  const categoryScenesMatch = path.match(/^\/catalogue\/categories\/([a-z0-9-]{1,100})\/videos$/i);
  if (categoryScenesMatch) return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaTagScenes(categoryScenesMatch[1], new URLSearchParams(url.searchParams), { ...perverzijaRequestOptions(env), category: true, blocked }), env.DB));
  const tagScenesMatch = path.match(/^\/catalogue\/tags\/([a-z0-9-]{1,100})\/videos$/i);
  if (tagScenesMatch) return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaTagScenes(tagScenesMatch[1], new URLSearchParams(url.searchParams), { ...perverzijaRequestOptions(env), blocked }), env.DB));
  if (path === "/videos/most-clicked") {
    try {
      const results = (await getMostClickedVideos(env.DB, url.searchParams.get("per_page") || 24, perverzijaRequestOptions(env))).filter(item => !sceneIsBlocked(item, blocked));
      return jsonResponse({ results, total: results.length, source: "Pornigo outbound referrals" });
    } catch {
      // Do not expose database setup details to visitors; the admin migration checklist handles setup.
      return jsonResponse({ results: [], total: 0, pages: 0, source: "Pornigo outbound referrals" });
    }
  }
  if (path === "/videos/trending") {
    try {
      const result = await getTrendingVideos(env.DB, url.searchParams.get("per_page") || 24, perverzijaRequestOptions(env));
      return proxyResponse(await keepSourceMetadataOnly(filterBlockedSceneResult(result, blocked), env.DB));
    } catch {
      // Graceful fallback while the referral tables are not installed or temporarily unavailable.
      return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaScenes(new URLSearchParams({ sort: "newest", per_page: url.searchParams.get("per_page") || "24" }), { ...perverzijaRequestOptions(env), blocked }), env.DB));
    }
  }
  if (path === "/catalogue/videos" || path === "/search") {
    const params = new URLSearchParams(url.searchParams);
    if (!params.has("per_page")) params.set("per_page", "24");
    return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaScenes(params, { ...perverzijaRequestOptions(env), blocked }), env.DB));
  }
  if (path === "/catalogue/taxonomy") {
    const type = url.searchParams.get("type");
    if (!["categories", "tags", "performers", "studios", "platforms"].includes(type)) return jsonResponse({ error: "Invalid taxonomy type" }, 400);
    const params = new URLSearchParams(url.searchParams);
    params.delete("type");
    const result = await listPerverzijaTaxonomy(type, params, perverzijaRequestOptions(env));
    if (result.status === 200 && Array.isArray(result.body?.results)) {
      const entitySet = type === "performers" ? blocked.performers : type === "studios" ? blocked.studios : null;
      if (entitySet) {
        const results = result.body.results.filter(item => !entitySet.has(String(item.slug || "").toLowerCase()));
        const removed = result.body.results.length - results.length;
        return proxyResponse({ ...result, body: { ...result.body, results, total: Math.max(0, Number(result.body.total ?? results.length) - removed) } });
      }
    }
    return proxyResponse(result);
  }
  if (path === "/suggest") {
    const q = url.searchParams.get("q") || "";
    if (q.length < 2 || q.length > 60) return jsonResponse({ error: "Invalid query" }, 400);
    const params = new URLSearchParams({ q, per_page: "100" });
    const [performers, tags] = await Promise.all([
      listPerverzijaTaxonomy("performers", params, perverzijaRequestOptions(env)),
      listPerverzijaTaxonomy("tags", params, perverzijaRequestOptions(env))
    ]);
    const needle = q.toLocaleLowerCase().trim();
    const matches = values => (Array.isArray(values) ? values : []).filter(item => {
      const name = String(item?.name || "").toLocaleLowerCase();
      const slug = String(item?.slug || "").toLocaleLowerCase().replace(/-/g, " ");
      const tokens = (name + " " + slug).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      return name.startsWith(needle) || slug.startsWith(needle) || name.includes(" " + needle)
        || tokens.some(token => token.startsWith(needle));
    }).slice(0, 6);
    return jsonResponse({
      performers: performers.status === 200 ? matches((performers.body.results || []).filter(item => !blocked.performers.has(String(item.slug || "").toLowerCase()))) : [],
      categories: tags.status === 200 ? matches(tags.body.results) : [],
      source: "perverzija"
    });
  }
  const performerMatch = path.match(/^\/performers\/([a-z0-9-]{1,100})$/i);
  if (performerMatch) {
    if (blocked.performers.has(performerMatch[1].toLowerCase())) return jsonResponse({ error: "Performer is unavailable." }, 404);
    return proxyResponse(await getPerverzijaPerformer(performerMatch[1], perverzijaRequestOptions(env)));
  }
  return jsonResponse({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/admin" || path === "/admin/") {
      const response = await asset(env, url.origin, "/admin.html");
      return new Response(response.body, { status: response.status, headers: htmlHeaders() });
    }
    if (path.startsWith("/api/admin/")) return adminApi(request, env, url, ctx);
    if (path.startsWith("/api/")) return publicApi(request, env, url);
    if (request.method !== "GET" && request.method !== "HEAD") return jsonResponse({ error: "Method not allowed" }, 405, { allow: "GET, HEAD" });
    if (path === "/sitemap.xml") return sitemap(url);
    if (path === "/sitemap-static.xml") return staticSitemap(url);
    if (path === "/robots.txt") return new Response(`User-agent: *\nDisallow: /api/\nDisallow: /admin\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
    const assetRequest = /\.[a-z0-9]+$/i.test(path);
    const response = assetRequest ? await env.ASSETS.fetch(request) : await page(url, env, url.origin);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(htmlHeaders())) if (!headers.has(key)) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  },
  async scheduled(_controller, env) {
    if (!env.DB) return;
    const now = Date.now();
    const adEventsCutoff = new Date(now - 365 * 24 * 60 * 60 * 1000).toISOString();
    const loginHashesCutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    await Promise.all([
      env.DB.prepare("DELETE FROM ad_events WHERE created_at < ?").bind(adEventsCutoff).run(),
      env.DB.prepare("DELETE FROM admin_login_attempts WHERE window_started_at < ?").bind(loginHashesCutoff).run(),
      env.DB.prepare("DELETE FROM video_outbound_click_events WHERE created_at < ?").bind(adEventsCutoff).run()
    ]);
    // Feedback tables are introduced by migration 0003. Keep the existing
    // worker cron safe while a database environment is awaiting that migration.
    try {
      await Promise.all([
        env.DB.prepare("DELETE FROM feedback_rate_limits WHERE window_started_at < ?").bind(loginHashesCutoff).run(),
        env.DB.prepare("DELETE FROM listing_feedback WHERE status IN ('resolved','rejected') AND updated_at < ?").bind(adEventsCutoff).run()
      ]);
    } catch (error) {
      console.error("Feedback retention cleanup is waiting for migration 0003:", error);
    }
    try {
      const rateLimitCutoff = now - 24 * 60 * 60 * 1000;
      await Promise.all([
        env.DB.prepare("DELETE FROM public_api_rate_limits WHERE window_started_at < ?").bind(rateLimitCutoff).run(),
        env.DB.prepare("DELETE FROM source_api_budget WHERE window_started_at < ?").bind(rateLimitCutoff).run()
      ]);
    } catch (error) {
      console.error("Public/source API budget cleanup is waiting for migration 0008:", error);
    }
  }
};
