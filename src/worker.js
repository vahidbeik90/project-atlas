import { adultembed, HOSTS, signedPlayerEmbed } from "./adultembed.js";
import { getStoredVideo, listStoredVideos, listStoredTaxonomy, catalogueStats, recentSyncRuns, activeVideoCount, sitemapVideoUrls } from "./catalogue.js";
import { runCatalogueSync } from "./sync.js";
import { listScenes as listPerverzijaScenes, listTaxonomy as listPerverzijaTaxonomy, getPerformer as getPerverzijaPerformer } from "./perverzija.js";

const MEDIA_ORIGINS = HOSTS.map(host => `https://${host}`).join(" ");
const CSP = `default-src 'self'; img-src 'self' data: ${MEDIA_ORIGINS} https://*.perverzija.com; frame-src https://adultembed.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
const PAGE = /^\/(?:$|(?:search|new|categories|tags|performers|studios|stores|terms|privacy|removal)$|(?:video|category|tag|performer|studio)\/[a-z0-9-]+)$/;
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
async function hashIp(value) {
  return base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value || "unknown")));
}
async function checkLoginRateLimit(db, ip) {
  if (!db) return true;
  const now = new Date().toISOString();
  const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const key = await hashIp(ip);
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
  if (!await checkLoginRateLimit(env.DB, ip)) return jsonResponse({ error: "Too many login attempts. Try again later." }, 429);
  if (!constantTimeEqual(body.password, env.ADMIN_PASSWORD)) return jsonResponse({ error: "Incorrect password" }, 401);
  if (env.DB) await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(await hashIp(ip)).run();
  const token = await createSession(env.ADMIN_SESSION_SECRET);
  return jsonResponse({ authenticated: true }, 200, { "set-cookie": `${ADMIN_COOKIE}=${token}; Path=/; Max-Age=${ADMIN_TTL_SECONDS}; Secure; HttpOnly; SameSite=Strict` });
}
async function logout(request, url) {
  if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
  return jsonResponse({ authenticated: false }, 200, { "set-cookie": `${ADMIN_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict` });
}

async function adminApi(request, env, url, ctx) {
  const path = url.pathname;
  if (path === "/api/admin/login" && request.method === "POST") return login(request, env, url);
  if (path === "/api/admin/logout" && request.method === "POST") return logout(request, url);
  if (!await verifySession(request, env)) return jsonResponse({ error: "Authentication required" }, 401);
  if (!env.DB) return jsonResponse({ error: "D1 database binding DB is not configured" }, 503);
  if (request.method === "GET" && path === "/api/admin/status") return jsonResponse(await catalogueStats(env.DB));
  if (request.method === "GET" && path === "/api/admin/logs") {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20)));
    return jsonResponse({ runs: await recentSyncRuns(env.DB, limit) });
  }
  if (request.method === "POST" && (path === "/api/admin/sync" || path === "/api/admin/retry")) {
    if (!sameOrigin(request, url)) return jsonResponse({ error: "Invalid origin" }, 403);
    const job = runCatalogueSync(env, "manual").catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
    return jsonResponse({ accepted: true, message: "A synchronization batch has been started. Refresh status to see its result." }, 202);
  }
  return jsonResponse({ error: "Not found" }, 404);
}

function videoSlug(value) {
  return String(value || "video").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "video";
}
async function getVideoForPage(env, id, origin) {
  if (env.DB) {
    const stored = await getStoredVideo(env.DB, id);
    if (!stored || stored.inactive) return { status: 404, video: null };
    return { status: 200, video: stored };
  }
  const result = await adultembed(`/videos/${id}`, new URLSearchParams(), origin, env);
  return { status: result.status, video: result.status === 200 ? result.body : null };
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
  if (kind === "video") {
    const id = (arg || "").match(/^\d{1,12}/)?.[0];
    if (!id) status = 404;
    else {
      const result = await getVideoForPage(env, id, origin);
      if (result.status === 200 && result.video) {
        bootstrap = { id: Number(id), video: result.video };
        title = `${result.video.title} | Pornigo`;
        description = (result.video.description || description).slice(0, 160);
        image = result.video.thumbnail;
        canonicalPath = `/video/${id}-${videoSlug(result.video.title)}`;
      } else status = result.status === 404 ? 404 : 503;
    }
  }
  const pageNumber = Number(url.searchParams.get("page"));
  if (Number.isSafeInteger(pageNumber) && pageNumber > 1) canonicalPath += `?page=${pageNumber}`;
  const noIndex = status !== 200 || ["search", "removal", "privacy", "terms"].includes(kind);
  const head = `<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(origin + canonicalPath)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(origin + canonicalPath)}">${image ? `<meta property="og:image" content="${esc(image)}">` : ""}${noIndex ? '<meta name="robots" content="noindex,nofollow">' : ""}`;
  const htmlResponse = await asset(env, origin, "/");
  const html = await htmlResponse.text();
  const configuredEmail = typeof env.CONTACT_EMAIL === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.CONTACT_EMAIL) ? env.CONTACT_EMAIL : "";
  const bootScript = `<script>window.__PORNIGO_BOOTSTRAP__=${safeJson(bootstrap)};window.__PORNIGO_CONFIG__=${safeJson({ contactEmail: configuredEmail })};</script>`;
  const output = html.replace("<!--head-->", head).replace("<!--boot-->", bootScript);
  return new Response(output, { status, headers: htmlHeaders() });
}

function xmlResponse(xml) {
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=900", "x-content-type-options": "nosniff" } });
}
async function sitemap(url, env) {
  const origin = url.origin;
  if (env.DB) {
    const total = await activeVideoCount(env.DB);
    const segmentSize = 10000;
    const segments = Math.max(1, Math.ceil(total / segmentSize));
    const childMaps = Array.from({ length: segments }, (_, i) => `<sitemap><loc>${esc(`${origin}/sitemap-videos-${i + 1}.xml`)}</loc></sitemap>`).join("");
    return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${esc(origin + "/sitemap-static.xml")}</loc></sitemap>${childMaps}</sitemapindex>`);
  }
  const paths = ["/", "/new", "/categories", "/tags", "/performers", "/studios"];
  const recent = await adultembed("/search", new URLSearchParams({ per_page: "100", sort: "newest" }), origin, env);
  for (const v of recent.body.results || []) paths.push(`/video/${v.id}-${videoSlug(v.title)}`);
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path => `<url><loc>${esc(origin + path)}</loc></url>`).join("")}</urlset>`);
}
async function sitemapSegment(url, env) {
  if (!env.DB) return xmlResponse("<?xml version=\"1.0\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"></urlset>");
  const number = Number(url.pathname.match(/^\/sitemap-videos-(\d+)\.xml$/)?.[1] || 0);
  if (!Number.isSafeInteger(number) || number < 1) return new Response("Not found", { status: 404 });
  const rows = await sitemapVideoUrls(env.DB, (number - 1) * 10000, 10000);
  const body = rows.map(row => `<url><loc>${esc(`${url.origin}/video/${row.provider_id}-${row.slug}`)}</loc></url>`).join("");
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
}
async function staticSitemap(url) {
  const paths = ["/", "/new", "/categories", "/tags", "/performers", "/studios"];
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path => `<url><loc>${esc(url.origin + path)}</loc></url>`).join("")}</urlset>`);
}

async function publicApi(request, env, url) {
  const path = url.pathname.slice(4);
  if (request.method !== "GET" && request.method !== "HEAD") return jsonResponse({ error: "Method not allowed" }, 405, { allow: "GET, HEAD" });
  // Public discovery now reads from the global Perverzija DB scene index.
  // Records carry their own watch URL; playback stays on that source instead of
  // embedding an unverified third-party player.
  if (path === "/catalogue/videos" || path === "/search" || path === "/videos/trending" || path === "/videos/random") {
    const params = new URLSearchParams(url.searchParams);
    if (path === "/videos/trending") { params.delete("period"); params.set("sort", "added"); }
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
  const playerMatch = path.match(/^\/videos\/(\d{1,12})\/embed$/);
  if (playerMatch) {
    if (env.DB) {
      const stored = await getStoredVideo(env.DB, playerMatch[1]);
      if (!stored || stored.inactive) return jsonResponse({ error: "Not available" }, 404);
    }
    return proxyResponse(await signedPlayerEmbed(playerMatch[1], url.origin));
  }

  if (env.DB && ["/search", "/videos/trending", "/videos/random"].includes(path)) {
    const params = new URLSearchParams(url.searchParams);
    if (path === "/videos/trending") {
      params.delete("period");
      params.set("sort", "popular");
    } else if (path === "/videos/random") {
      const count = Math.max(1, Math.min(10, Number.parseInt(params.get("count") || "8", 10) || 8));
      params.delete("count");
      params.set("per_page", String(count));
      params.set("sort", "random");
      params.set("page", "1");
    }
    return jsonResponse(await listStoredVideos(env.DB, params));
  }

  const relatedMatch = path.match(/^\/videos\/(\d{1,12})\/related$/);
  if (relatedMatch && env.DB) {
    const currentVideo = await getStoredVideo(env.DB, relatedMatch[1]);
    if (!currentVideo || currentVideo.inactive) return jsonResponse({ error: "Not available" }, 404);
    const params = new URLSearchParams(url.searchParams);
    const limit = Math.max(1, Math.min(50, Number.parseInt(params.get("limit") || "12", 10) || 12));
    params.delete("limit");
    params.set("per_page", String(limit));
    params.set("sort", "popular");
    params.set("exclude_id", relatedMatch[1]);
    const performers = (currentVideo.performers || []).map(x => x?.slug).filter(x => /^[a-z0-9-]{1,100}$/.test(x || "")).slice(0, 5);
    const tags = (currentVideo.tag_slugs || []).filter(x => /^[a-z0-9-]{1,100}$/.test(x || "")).slice(0, 5);
    if (performers.length) params.set("performers", performers.join(","));
    else if (tags.length) params.set("tags", tags.join(","));
    return jsonResponse(await listStoredVideos(env.DB, params));
  }

  const videoMatch = path.match(/^\/videos\/(\d{1,12})$/);
  if (videoMatch && env.DB) {
    const stored = await getStoredVideo(env.DB, videoMatch[1]);
    if (!stored || stored.inactive) return jsonResponse({ error: "Not available" }, 404);
    return jsonResponse(stored);
  }
  return proxyResponse(await adultembed(path, url.searchParams, url.origin, env));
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
    if (path === "/sitemap.xml") return sitemap(url, env);
    if (path === "/sitemap-static.xml") return staticSitemap(url);
    if (/^\/sitemap-videos-\d+\.xml$/.test(path)) return sitemapSegment(url, env);
    if (path === "/robots.txt") return new Response(`User-agent: *\nDisallow: /api/\nDisallow: /admin\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
    const assetRequest = /\.[a-z0-9]+$/i.test(path);
    const response = assetRequest ? await env.ASSETS.fetch(request) : await page(url, env, url.origin);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(htmlHeaders())) if (!headers.has(key)) headers.set(key, value);
    headers.set("content-security-policy", CSP);
    return new Response(response.body, { status: response.status, headers });
  },
  async scheduled(_event, env, ctx) {
    const job = runCatalogueSync(env, "cron").catch(error => console.error("Pornigo catalogue sync failed", error?.message || error));
    ctx.waitUntil(job);
  }
};
