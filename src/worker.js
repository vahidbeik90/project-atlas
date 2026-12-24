import { catalogueStats, recentSyncRuns } from "./catalogue.js";
import { AD_PLACEMENTS, listPublicAds, listAdminAds, saveAdCreative, recordAdEvent } from "./ads.js";
import { listScenes as listPerverzijaScenes, listTaxonomy as listPerverzijaTaxonomy, getPerformer as getPerverzijaPerformer, getScene as getPerverzijaScene, listTagScenes as listPerverzijaTagScenes } from "./perverzija.js";

const CSP = `default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; frame-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
const PAGE = /^\/(?:$|(?:search|new|categories|tags|performers|studios|stores|terms|privacy|removal|advertise|impressum)$|(?:category|tag|performer|studio)\/[a-z0-9-]+|video\/\d{1,12}-[a-z0-9-]+)$/;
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
  const noIndex = status !== 200 || ["search", "removal", "privacy", "terms", "impressum"].includes(kind);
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
async function publicApi(request, env, url) {
  const path = url.pathname.slice(4);
  if (path === "/feedback" && request.method === "POST") return submitListingFeedback(request, env, url);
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
  if (sceneMatch) return proxyResponse(await getPerverzijaScene(sceneMatch[1]));
  const categoryScenesMatch = path.match(/^\/catalogue\/categories\/([a-z0-9-]{1,100})\/videos$/i);
  if (categoryScenesMatch) return proxyResponse(await listPerverzijaTagScenes(categoryScenesMatch[1], new URLSearchParams(url.searchParams), { category: true }));
  const tagScenesMatch = path.match(/^\/catalogue\/tags\/([a-z0-9-]{1,100})\/videos$/i);
  if (tagScenesMatch) return proxyResponse(await listPerverzijaTagScenes(tagScenesMatch[1], new URLSearchParams(url.searchParams)));
  if (path === "/catalogue/videos" || path === "/search" || path === "/videos/trending" || path === "/videos/random") {
    const params = new URLSearchParams(url.searchParams);
    if (path === "/videos/trending") { params.delete("period"); params.set("sort", "-added"); }
    if (path === "/videos/random") { params.delete("count"); params.set("sort", "-duration"); }
    if (!params.has("per_page")) params.set("per_page", "24");
    return proxyResponse(await listPerverzijaScenes(params));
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
    const params = new URLSearchParams({ q, per_page: "6" });
    const [performers, tags] = await Promise.all([
      listPerverzijaTaxonomy("performers", params),
      listPerverzijaTaxonomy("tags", params)
    ]);
    return jsonResponse({
      performers: performers.status === 200 ? performers.body.results : [],
      categories: tags.status === 200 ? tags.body.results : [],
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
      env.DB.prepare("DELETE FROM admin_login_attempts WHERE window_started_at < ?").bind(loginHashesCutoff).run()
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
