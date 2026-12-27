import { catalogueStats, recentSyncRuns } from "./catalogue.js";
import { AD_PLACEMENTS, listPublicAds, listAdminAds, saveAdCreative, recordAdEvent } from "./ads.js";
import { listScenes as listPerverzijaScenes, listTaxonomy as listPerverzijaTaxonomy, getPerformer as getPerverzijaPerformer, getScene as getPerverzijaScene, listTagScenes as listPerverzijaTagScenes } from "./perverzija.js";

const CSP = `default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; frame-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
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
function htmlHeaders() {
  return { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP,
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
  const ipHash = await hashIp(ip, rateSecret);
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
  if (request.method === "GET" && path === "/api/admin/feedback") {
    const status = url.searchParams.get("status") || "all";
    if (status !== "all" && !FEEDBACK_STATUSES.includes(status)) return jsonResponse({ error: "Invalid feedback status" }, 400);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    try {
      const result = status === "all"
        ? await env.DB.prepare("SELECT * FROM listing_feedback ORDER BY created_at DESC LIMIT ?").bind(limit).all()
        : await env.DB.prepare("SELECT * FROM listing_feedback WHERE status=? ORDER BY created_at DESC LIMIT ?").bind(status, limit).all();
      return jsonResponse({ feedback: result.results || [] });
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
  const publicText = value => typeof value === "string" ? value.trim().replace(/[\\r\\n\\t]/g, " ").slice(0, 300) : "";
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
  const bootScript = `<script>window.__PORNIGO_BOOTSTRAP__=${safeJson(bootstrap)};window.__PORNIGO_CONFIG__=${safeJson(contactConfig)};</script>`;
  const robotsMeta = noIndex ? '<meta name="robots" content="noindex,nofollow">' : '<meta name="robots" content="index,follow">';
  const output = html.replace('<meta name="robots" content="index,follow">', robotsMeta)
    .replace("<!--head-->", head).replace("<!--boot-->", bootScript);
  return new Response(output, { status, headers: htmlHeaders() });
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
function simulatedViews(item) {
  // Stable per-scene estimate: it does not change on refresh or by visitor.
  // When the source later supplies a real count, that value takes precedence.
  const key = String(item?.id || item?.title || "scene");
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const score = (hash >>> 0) / 4294967295;
  const dateValue = item?.release_date || item?.published_at || item?.added_date || item?.created_at;
  const timestamp = dateValue ? Date.parse(dateValue) : NaN;
  const ageDays = Number.isFinite(timestamp) ? Math.max(0, Math.min(3650, Math.floor((Date.now() - timestamp) / 86400000))) : 180;
  const base = 1200 + Math.pow(score, 2.2) * 450000;
  const dailyGrowth = 1 + score * 28;
  return Math.min(5000000, Math.round(base + ageDays * dailyGrowth));
}
async function recordOutboundClick(db, body, countryCode = "XX") {
  if (!db) throw new Error("D1 database binding DB is not configured");
  const videoId = sceneNumericId(body.video_id);
  const source = safeOutboundSource(body.source_url);
  if (!videoId || !source) throw new Error("Invalid video or source link.");
  const title = cleanOutboundText(body.title, 500);
  const thumbnail = safeOutboundThumbnail(body.thumbnail_url);
  const duration = cleanOutboundText(body.duration, 20);
  const sourceSite = cleanOutboundText(body.source_site, 100);
  const sourceViews = cleanSourceViews(body.source_views);
  const country = /^[A-Z]{2}$/.test(String(countryCode || "").toUpperCase())
    ? String(countryCode).toUpperCase() : "XX";
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO video_outbound_stats
      (video_id,title,thumbnail_url,duration,source_site,source_host,source_views,clicks_total,created_at,updated_at,last_clicked_at)
      VALUES (?,?,?,?,?,?,?,1,?,?,?)
      ON CONFLICT(video_id) DO UPDATE SET
        title=CASE WHEN excluded.title<>'' THEN excluded.title ELSE video_outbound_stats.title END,
        thumbnail_url=COALESCE(excluded.thumbnail_url,video_outbound_stats.thumbnail_url),
        duration=CASE WHEN excluded.duration<>'' THEN excluded.duration ELSE video_outbound_stats.duration END,
        source_site=CASE WHEN excluded.source_site<>'' THEN excluded.source_site ELSE video_outbound_stats.source_site END,
        source_host=excluded.source_host,
        source_views=COALESCE(excluded.source_views,video_outbound_stats.source_views),
        clicks_total=video_outbound_stats.clicks_total+1,
        updated_at=excluded.updated_at,last_clicked_at=excluded.last_clicked_at`)
      .bind(videoId,title,thumbnail,duration,sourceSite,source.host,sourceViews,now,now,now),
    db.prepare(`INSERT INTO video_outbound_click_events (video_id,source_host,country_code,created_at)
      VALUES (?,?,?,?)`).bind(videoId,source.host,country,now)
  ]);
  return { recorded: true };
}
async function keepSourceMetadataOnly(result, db) {
  // Perverzija does not publish provider view counts. Use a stable,
  // deterministic estimated baseline until a real source count is available.
  // Keep the estimate marked internally; real outbound clicks remain separate.
  if (!result || result.status !== 200 || !result.body) return result;
  const body = result.body;
  const items = Array.isArray(body.results) ? body.results : body.id ? [body] : [];
  if (!items.length) return result;
  const applyCounts = stats => {
    const merge = item => {
      const id = sceneNumericId(item?.id);
      const statsRow = id ? stats.get(id) : null;
      const realSourceViews = cleanSourceViews(item?.views) ?? cleanSourceViews(statsRow?.source_views);
      const estimate = realSourceViews === null ? simulatedViews(item) : realSourceViews;
      const clicks = Number(statsRow?.clicks_total || 0);
      return { ...item, source_views: realSourceViews, simulated_views: realSourceViews === null ? estimate : null,
        views_estimated: realSourceViews === null, views: estimate + clicks };
    };
    return { ...result, body: Array.isArray(body.results) ? { ...body, results: body.results.map(merge) } : merge(body) };
  };
  if (!db) return applyCounts(new Map());
  const ids = [...new Set(items.map(item => sceneNumericId(item?.id)).filter(Boolean))];
  if (!ids.length) return applyCounts(new Map());
  try {
    const placeholders = ids.map(() => "?").join(",");
    const rows = await db.prepare(`SELECT video_id,source_views,clicks_total FROM video_outbound_stats WHERE video_id IN (${placeholders})`).bind(...ids).all();
    return applyCounts(new Map((rows.results || []).map(row => [String(row.video_id), row])));
  } catch (error) {
    // Keep the catalogue usable and still show a numeric baseline if analytics is unavailable.
    if (!/no such table/i.test(error?.message || "")) console.warn("Could not combine public video views:", error);
    return applyCounts(new Map());
  }
}
async function getMostClickedVideos(db, limit = 24) {
  const size = Math.min(100, Math.max(1, Number(limit) || 24));
  const result = await db.prepare(`SELECT video_id,title,thumbnail_url AS thumbnail,duration,source_site,source_views,clicks_total
    FROM video_outbound_stats WHERE clicks_total>0
    ORDER BY clicks_total DESC,last_clicked_at DESC LIMIT ?`).bind(size).all();
  return (result.results || []).map(item => {
    const id = "pvdb-" + item.video_id;
    const realSourceViews = cleanSourceViews(item.source_views);
    const estimate = realSourceViews === null ? simulatedViews({ ...item, id }) : realSourceViews;
    return { ...item, id, source_views: realSourceViews, simulated_views: realSourceViews === null ? estimate : null,
      views_estimated: realSourceViews === null, views: estimate + Number(item.clicks_total || 0), source_link_type: "watch" };
  });
}
async function getTrendingVideos(db, limit = 24) {
  const size = Math.min(100, Math.max(1, Number(limit) || 24));
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  let popular = [];
  if (db) {
    const rows = await db.prepare(`SELECT s.video_id,s.title,s.thumbnail_url AS thumbnail,s.duration,s.source_site
      FROM video_outbound_click_events e JOIN video_outbound_stats s ON s.video_id=e.video_id
      WHERE e.created_at>=? GROUP BY s.video_id
      ORDER BY COUNT(e.id) DESC,MAX(e.created_at) DESC LIMIT ?`).bind(cutoff,size).all();
    popular = (rows.results || []).map(item => ({ ...item, id: "pvdb-" + item.video_id, source_link_type: "watch" }));
  }
  if (popular.length >= size) return { status: 200, body: { page: 1, per_page: size, total: popular.length, pages: 1, next_page: null, results: popular, ranking_basis: "Pornigo referrals in the last 7 days" } };
  const freshResponse = await listPerverzijaScenes(new URLSearchParams({ sort: "newest", per_page: String(Math.min(100, size * 3)) }));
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


const TITLE_TRANSLATION_LANGUAGES = new Set(["en","de","es","fr","pt","it","ru","nl","pl","tr","ja","zh","ar","hi","ko"]);
const TITLE_TRANSLATION_MODEL = "@cf/meta/m2m100-1.2b";
const TITLE_TRANSLATION_LANGUAGE_NAMES = {
  en:"English",de:"German",es:"Spanish",fr:"French",pt:"Portuguese",it:"Italian",
  ru:"Russian",nl:"Dutch",pl:"Polish",tr:"Turkish",ja:"Japanese",zh:"Chinese",
  ar:"Arabic",hi:"Hindi",ko:"Korean"
};
function translationFailure(code, diagnostic = "") {
  const error = new Error(code);
  error.code = code;
  error.diagnostic = String(diagnostic || "").replace(/[\\r\\n\\t]+/g, " ").slice(0, 240);
  return error;
}
async function hashTitle(text) {
  // Version the cache namespace so legacy rows that stored untranslated source
  // titles as successful translations are never returned as valid translations.
  const cacheInput = `pornigo-title-translation-v2\\0${TITLE_TRANSLATION_MODEL}\\0${text}`;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cacheInput)));
  return [...digest].map(byte => byte.toString(16).padStart(2,"0")).join("");
}
function detectTitleSourceLanguage(title, hint, targetLanguage) {
  const cleanHint = String(hint || "").toLowerCase().split("-")[0];
  const text = String(title || "");
  // Non-Latin scripts are strong evidence and take precedence over metadata hints.
  if (/[ぁ-ゟ゠-ヿ]/u.test(text)) return "ja";
  if (/[\u4e00-\u9fff]/u.test(text)) return "zh";
  if (/[\u0600-\u06ff]/u.test(text)) return "ar";
  if (/[\u0900-\u097f]/u.test(text)) return "hi";
  if (/[\uac00-\ud7af]/u.test(text)) return "ko";
  if (/[\u0400-\u04ff]/u.test(text)) return "ru";
  // For Latin-script titles, trust a supported source-language hint before
  // guessing from isolated words. Provider hints prevent names/adjectives such
  // as "petite" or "grande" in English titles from being mistaken for French.
  if (TITLE_TRANSLATION_LANGUAGES.has(cleanHint)) return cleanHint;
  const lower = " " + text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  const includesAny = words => words.some(word => lower.includes(word));
  if (/[ğışİı]/u.test(text) || includesAny([" ve "," için "," değil "," çok "])) return "tr";
  if (/[äöüß]/u.test(text) || includesAny([" der "," die "," das "," und "," mit "," für "," nicht "," ein "," eine "," ist "])) return "de";
  if (/[ãõ]/u.test(text) || includesAny([" não "," você "," muito "," dos "," das "," está "," noite "," mulher "," homem "])) return "pt";
  if (/[ñ¿¡]/u.test(text) || includesAny([" los "," las "," que "," para "," con "," del "," por "," está "," muy "," noche "," mujer "," chica "," hombre "])) return "es";
  if (/[àâçéèêëîïôùûüÿœ]/iu.test(text) || includesAny([" le "," les "," des "," une "," avec "," pour "," pas "," dans "," belle "," femme "," journée "," chez "])) return "fr";
  if (/[àèìòù]/iu.test(text) || includesAny([" il "," lo "," gli "," che "," per "," notte "," speciale "," della "," nel "," sono "," donna "," uomo "," ragazza "])) return "it";
  if (includesAny([" het "," een "," van "," voor "," met "," niet "," zijn "," mooie "])) return "nl";
  if (/[ąćęłńóśźż]/iu.test(text) || includesAny([" oraz "," jest "," nie "," dla "," się "," kobieta "," dziewczyna "])) return "pl";
  if (includesAny([" the "," and "," with "," for "," from "," about "," she "," he "," her "," his "," my "," your "," me "," is "," are "," was "," were "," in "," on "," to "," of "," a "," an "])) return "en";
  return "en";
}
function protectTitleNames(title, names) {
  let text = title;
  const protectedNames = [];
  const unique = [...new Set((Array.isArray(names) ? names : [])
    .map(value => cleanOutboundText(value, 120)).filter(value => value.length >= 2))]
    .sort((a,b) => b.length-a.length).slice(0,12);
  for (const name of unique) {
    const lowerName = name.toLocaleLowerCase();
    let lowerText = text.toLocaleLowerCase();
    let index = lowerText.indexOf(lowerName);
    if (index < 0) continue;
    const token = "ZXQPN" + protectedNames.length + "TOKEN";
    while (index >= 0) {
      text = text.slice(0,index) + token + text.slice(index + name.length);
      lowerText = text.toLocaleLowerCase();
      index = lowerText.indexOf(lowerName, index + token.length);
    }
    protectedNames.push({ token, name });
  }
  return { text, protectedNames };
}
function extractGeneratedText(result) {
  const content = result?.translated_text ?? result?.choices?.[0]?.message?.content
    ?? result?.response ?? result?.output_text ?? result?.translation ?? "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(part => typeof part === "string" ? part : part?.text || "").join("");
  return "";
}
async function translateOneSceneTitle(env, item, language) {
  const id = String(item.id || "").replace(/^pvdb-/, "");
  if (!/^\d{1,12}$/.test(id)) throw translationFailure("INVALID_SCENE_ID");
  const title = cleanOutboundText(item.title, 1200);
  if (!title) throw translationFailure("EMPTY_SOURCE_TEXT");
  const sourceLanguage = detectTitleSourceLanguage(title, item.source_language, language);
  if (sourceLanguage === language) return title;
  // Use the versioned cache namespace: legacy rows may contain untranslated source text.
  const sourceHash = await hashTitle(title);
  try {
    const cached = await env.DB?.prepare("SELECT translated_title FROM scene_title_translations WHERE scene_id=? AND language_code=? AND source_hash=?").bind(id,language,sourceHash).first();
    if (cached?.translated_title) return cached.translated_title;
  } catch {}
  if (!env.AI || typeof env.AI.run !== "function") throw translationFailure("AI_BINDING_MISSING");

  const protectedTitle = protectTitleNames(title, item.preserve);
  const comparable = value => cleanOutboundText(value, 1600)
    .normalize("NFKC").toLocaleLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
  let translated = "";
  let lastFailure = null;
  // Retry one model/format failure. Failed results are never written to D1.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let result;
      try {
        result = await env.AI.run(TITLE_TRANSLATION_MODEL, {
          text: protectedTitle.text,
          source_lang: sourceLanguage,
          target_lang: language
        });
      } catch (error) {
        throw translationFailure("AI_MODEL_ERROR", error?.message || error);
      }
      translated = cleanOutboundText(extractGeneratedText(result), 1600);
      if (!translated) throw translationFailure("AI_EMPTY_RESPONSE");
      for (const protectedName of protectedTitle.protectedNames) {
        const tokenPattern = new RegExp(protectedName.token, "i");
        if (!tokenPattern.test(translated)) throw translationFailure("AI_PROTECTED_NAME_MISSING");
        translated = translated.replace(tokenPattern, protectedName.name);
      }
      if (!translated || translated.length < 2 || /ZXQPN/i.test(translated)) {
        throw translationFailure("AI_INVALID_RESPONSE");
      }
      if (comparable(translated) === comparable(title)) {
        throw translationFailure("AI_UNTRANSLATED_RESPONSE");
      }
      lastFailure = null;
      break;
    } catch (error) {
      lastFailure = error?.code ? error : translationFailure("AI_MODEL_ERROR", error?.message || error);
      if (attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 120));
        continue;
      }
    }
  }
  if (lastFailure) {
    if (lastFailure.code === "AI_MODEL_ERROR") {
      console.error("Pornigo Workers AI M2M100 title translation failed after retry:", lastFailure.diagnostic || lastFailure.message);
    }
    throw lastFailure;
  }
  try {
    await env.DB?.prepare("INSERT OR REPLACE INTO scene_title_translations (scene_id,language_code,source_hash,translated_title,created_at) VALUES (?,?,?,?,?)").bind(id,language,sourceHash,translated,new Date().toISOString()).run();
  } catch {}
  return translated;
}

async function handleTitleTranslations(request, env, url) {
  if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin", code: "INVALID_ORIGIN" }, 403);
  let body;
  try { body = await requestJson(request, 65536); }
  catch { return jsonResponse({ error: "Invalid title translation request", code: "INVALID_REQUEST" }, 400); }
  const language = String(body?.language || "").toLowerCase();
  if (!TITLE_TRANSLATION_LANGUAGES.has(language)) return jsonResponse({ error: "Unsupported language", code: "UNSUPPORTED_LANGUAGE" }, 400);
  const items = Array.isArray(body?.items) ? body.items.slice(0,12) : [];
  const translations = {};
  const descriptions = {};
  const failedTitles = [];
  const failedDescriptions = [];
  const diagnostics = {
    stage: "worker",
    items_received: items.length,
    ai_binding_available: Boolean(env.AI && typeof env.AI.run === "function"),
    model: TITLE_TRANSLATION_MODEL,
    processed_titles: 0,
    already_target_language: 0,
    source_languages: {},
    translated_titles: 0,
    failed_titles: 0,
    invalid_items: 0
  };
  const TITLE_TRANSLATION_ITEM_CONCURRENCY = 4;
  for (let i=0;i<items.length;i+=TITLE_TRANSLATION_ITEM_CONCURRENCY) {
    const batch = items.slice(i,i+TITLE_TRANSLATION_ITEM_CONCURRENCY);
    // Four scenes can run at once (up to eight model calls when descriptions are included).
    // This removes the old one-scene-at-a-time wait without creating an unbounded AI fan-out.
    const results = await Promise.all(batch.map(async item => {
      const id = String(item?.id || "").replace(/^pvdb-/, "");
      if (!/^\d{1,12}$/.test(id)) { diagnostics.invalid_items += 1; return null; }
      diagnostics.processed_titles += 1;
      const detectedSourceLanguage = detectTitleSourceLanguage(cleanOutboundText(item.title, 1200), item.source_language, language);
      diagnostics.source_languages[detectedSourceLanguage] = (diagnostics.source_languages[detectedSourceLanguage] || 0) + 1;
      if (detectedSourceLanguage === language) diagnostics.already_target_language += 1;
      const preserve = Array.isArray(item.preserve) ? item.preserve : [];
      const [title, description] = await Promise.all([
        translateOneSceneTitle(env, { id, title: item.title, preserve, source_language: item.source_language }, language)
          .then(value => ({ value }), error => ({ error: error?.code || "AI_MODEL_ERROR", diagnostic: error?.diagnostic || "" })),
        item.description
          ? translateOneSceneTitle(env, { id, title: item.description, preserve, source_language: item.source_language }, language)
              .then(value => ({ value }), error => ({ error: error?.code || "AI_MODEL_ERROR" }))
          : Promise.resolve({ value: null })
      ]);
      return { id, title, description };
    }));
    for (const result of results) {
      if (!result) continue;
      if (result.title?.value) translations[result.id] = result.title.value;
      else failedTitles.push({ id: result.id, code: result.title?.error || "AI_MODEL_ERROR", diagnostic: result.title?.diagnostic || "" });
      if (result.description?.value) descriptions[result.id] = result.description.value;
      else if (result.description?.error) failedDescriptions.push({ id: result.id, code: result.description.error });
    }
  }
  diagnostics.translated_titles = Object.keys(translations).length;
  diagnostics.failed_titles = failedTitles.length;
  const responseBody = {
    language, translations, descriptions,
    failed_titles: failedTitles,
    failed_descriptions: failedDescriptions,
    model: TITLE_TRANSLATION_MODEL,
    diagnostics
  };
  console.info("[PORNIGO_TITLE_TRANSLATION]", {
    ...diagnostics, language, response_status: failedTitles.length === items.length && items.length ? 503 : 200
  });
  if (items.length && failedTitles.length === items.length && Object.keys(translations).length === 0) {
    return jsonResponse({
      ...responseBody,
      error: "The translation service could not translate these titles. Check the Workers AI binding and model availability.",
      code: failedTitles[0]?.code || "AI_MODEL_ERROR"
    }, 503);
  }
  return jsonResponse(responseBody);
}

async function publicApi(request, env, url) {
  const path = url.pathname.slice(4);
  if (path === "/translate-titles" && request.method === "POST") return handleTitleTranslations(request, env, url);
  if (path === "/locale" && request.method === "GET") {
    const country = String(request.cf?.country || request.headers.get("cf-ipcountry") || "XX").toUpperCase();
    const countryLanguage = {
      AT:"de",DE:"de",CH:"de",LI:"de",LU:"de",FR:"fr",BE:"fr",MC:"fr",ES:"es",MX:"es",AR:"es",CO:"es",
      PT:"pt",BR:"pt",IT:"it",RU:"ru",NL:"nl",PL:"pl",TR:"tr",JP:"ja",CN:"zh",TW:"zh",HK:"zh",
      KR:"ko",IN:"hi",SA:"ar",AE:"ar",EG:"ar",MA:"ar"
    };
    return jsonResponse({ country, language: countryLanguage[country] || "en" });
  }
  if (path === "/feedback" && request.method === "POST") return submitListingFeedback(request, env, url);
  if (path === "/outbound-click" && request.method === "POST") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 4096); }
    catch { return jsonResponse({ error: "Invalid outbound click request" }, 400); }
    try {
      await recordOutboundClick(env.DB, body, request.cf?.country || request.headers.get("cf-ipcountry") || "XX");
      return jsonResponse({ recorded: true }, 202);
    } catch (error) {
      const status = !env.DB ? 503 : /no such table/i.test(error.message || "") ? 503 : 400;
      return jsonResponse({ error: status === 503 ? "Outbound click tracking is not installed yet. Apply migration 0004_outbound_clicks.sql to this D1 database." : error.message }, status);
    }
  }
  if (path === "/ad-events" && request.method === "POST") {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    let body;
    try { body = await requestJson(request, 1024); }
    catch { return jsonResponse({ error: "Invalid event request" }, 400); }
    try {
      await recordAdEvent(env.DB, body, request.cf?.country || request.headers.get("cf-ipcountry") || "XX");
      return jsonResponse({ recorded: true }, 202);
    } catch (error) { return jsonResponse({ error: error.message || "Event could not be recorded." }, 400); }
  }
  if (request.method === "GET" && path === "/ads") {
    const placement = url.searchParams.get("placement") || "";
    if (!AD_PLACEMENTS.includes(placement)) return jsonResponse({ error: "Invalid ad placement" }, 400);
    const ads = await listPublicAds(env.DB, placement, request.cf?.country || request.headers.get("cf-ipcountry") || "XX");
    return jsonResponse({ ads });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return jsonResponse({ error: "Method not allowed" }, 405, { allow: "GET, HEAD" });
  // Public discovery now reads from the global Perverzija DB scene index.
  // Records carry their own watch URL; playback stays on that source instead of
  // embedding an unverified third-party player.
  const sceneMatch = path.match(/^\/scene\/(\d{1,12})$/);
  if (sceneMatch) return proxyResponse(await keepSourceMetadataOnly(await getPerverzijaScene(sceneMatch[1]), env.DB));
  const categoryScenesMatch = path.match(/^\/catalogue\/categories\/([a-z0-9-]{1,100})\/videos$/i);
  if (categoryScenesMatch) return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaTagScenes(categoryScenesMatch[1], new URLSearchParams(url.searchParams), { category: true }), env.DB));
  const tagScenesMatch = path.match(/^\/catalogue\/tags\/([a-z0-9-]{1,100})\/videos$/i);
  if (tagScenesMatch) return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaTagScenes(tagScenesMatch[1], new URLSearchParams(url.searchParams)), env.DB));
  if (path === "/videos/most-clicked") {
    try {
      const results = await getMostClickedVideos(env.DB, url.searchParams.get("per_page") || 24);
      return jsonResponse({ results, total: results.length, source: "Pornigo outbound referrals" });
    } catch {
      // Do not expose database setup details to visitors; the admin migration checklist handles setup.
      return jsonResponse({ results: [], total: 0, pages: 0, source: "Pornigo outbound referrals" });
    }
  }
  if (path === "/videos/trending") {
    try {
      const result = await getTrendingVideos(env.DB, url.searchParams.get("per_page") || 24);
      return proxyResponse(await keepSourceMetadataOnly(result, env.DB));
    } catch {
      // Graceful fallback while the referral tables are not installed or temporarily unavailable.
      return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaScenes(new URLSearchParams({ sort: "newest", per_page: url.searchParams.get("per_page") || "24" })), env.DB));
    }
  }
  if (path === "/catalogue/videos" || path === "/search") {
    const params = new URLSearchParams(url.searchParams);
    if (!params.has("per_page")) params.set("per_page", "24");
    return proxyResponse(await keepSourceMetadataOnly(await listPerverzijaScenes(params), env.DB));
  }
  if (path === "/catalogue/taxonomy") {
    const type = url.searchParams.get("type");
    if (!["categories", "tags", "performers", "studios", "platforms"].includes(type)) return jsonResponse({ error: "Invalid taxonomy type" }, 400);
    const params = new URLSearchParams(url.searchParams);
    params.delete("type");
    return proxyResponse(await listPerverzijaTaxonomy(type, params));
  }
  if (path === "/suggest") {
    const q = url.searchParams.get("q") || "";
    if (q.length < 2 || q.length > 60) return jsonResponse({ error: "Invalid query" }, 400);
    const params = new URLSearchParams({ q, per_page: "100" });
    const [performers, tags] = await Promise.all([
      listPerverzijaTaxonomy("performers", params),
      listPerverzijaTaxonomy("tags", params)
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
      performers: performers.status === 200 ? matches(performers.body.results) : [],
      categories: tags.status === 200 ? matches(tags.body.results) : [],
      source: "perverzija"
    });
  }
  const performerMatch = path.match(/^\/performers\/([a-z0-9-]{1,100})$/i);
  if (performerMatch) return proxyResponse(await getPerverzijaPerformer(performerMatch[1]));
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
    headers.set("content-security-policy", CSP);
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
  }
};
