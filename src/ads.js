export const AD_PLACEMENTS = Object.freeze(["home_top", "feed_inline", "detail_sidebar", "detail_related", "preroll"]);
export const AD_EVENTS = Object.freeze(["impression", "click", "skip", "complete", "continue"]);

function safeHttpsUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}

function countriesFrom(value) {
  const input = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  if (input.length > 30) throw new Error("Choose no more than 30 country codes.");
  const countries = [...new Set(input.map(item => String(item).trim().toUpperCase()).filter(Boolean))];
  if (countries.some(code => !/^[A-Z]{2}$/.test(code))) throw new Error("Country targeting must use two-letter country codes, separated by commas.");
  return countries;
}

export function validateCreative(input = {}) {
  const placement = String(input.placement || "");
  if (!AD_PLACEMENTS.includes(placement)) throw new Error("Choose a valid advertising placement.");
  const id = String(input.id || crypto.randomUUID().replace(/-/g, "").slice(0, 20)).toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) throw new Error("Invalid campaign ID.");
  const name = String(input.name || "").trim();
  if (!name || name.length > 100) throw new Error("Campaign name is required and must be 100 characters or fewer.");
  const targetUrl = safeHttpsUrl(input.target_url);
  if (!targetUrl) throw new Error("Advertiser destination must be a valid HTTPS URL.");
  const countries = countriesFrom(input.countries);
  const enabled = input.enabled === true || input.enabled === 1 || input.enabled === "1";
  if (placement === "preroll") {
    const mediaUrl = safeHttpsUrl(input.media_url);
    if (!mediaUrl) throw new Error("Pre-roll campaigns require a valid HTTPS video file URL.");
    const skipAfter = Math.max(5, Math.min(30, Math.round(Number(input.skip_after_seconds) || 5)));
    return { id, name, placement, format: "video", image_url: null, target_url: targetUrl,
      media_url: mediaUrl, skip_after_seconds: skipAfter, enabled: enabled ? 1 : 0, countries_json: JSON.stringify(countries) };
  }
  const imageUrl = safeHttpsUrl(input.image_url);
  if (!imageUrl) throw new Error("Banner campaigns require a valid HTTPS image URL.");
  return { id, name, placement, format: "banner", image_url: imageUrl, target_url: targetUrl,
    media_url: null, skip_after_seconds: 5, enabled: enabled ? 1 : 0, countries_json: JSON.stringify(countries) };
}


function b64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}
export async function attachAdEventTokens(ads, secret, now = Date.now()) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("AD_EVENT_SECRET must contain at least 32 characters.");
  return Promise.all(ads.map(async ad => {
    const claims = { id: ad.id, placement: ad.placement, issued_at: now, token_id: b64url(crypto.getRandomValues(new Uint8Array(18))) };
    const payload = b64url(new TextEncoder().encode(JSON.stringify(claims)));
    return { ...ad, event_token: payload + "." + b64url(await hmac(secret, payload)) };
  }));
}
\nexport async function listPublicAds(db, placement, countryCode = "XX") {
  if (!db || !AD_PLACEMENTS.includes(placement)) return [];
  let rows;
  try {
    rows = await db.prepare("SELECT * FROM ad_creatives WHERE placement=? AND enabled=1 ORDER BY updated_at DESC LIMIT 20").bind(placement).all();
  } catch { return []; }
  const country = /^[A-Z]{2}$/.test(String(countryCode || "").toUpperCase()) ? String(countryCode).toUpperCase() : "XX";
  return (rows.results || []).filter(row => {
    let countries = [];
    try { countries = JSON.parse(row.countries_json || "[]"); } catch {}
    return !countries.length || countries.includes(country);
  }).map(row => ({
    id: row.id, name: row.name, placement: row.placement, format: row.format,
    image_url: safeHttpsUrl(row.image_url), target_url: safeHttpsUrl(row.target_url),
    media_url: safeHttpsUrl(row.media_url), skip_after_seconds: Math.max(5, Math.min(30, Number(row.skip_after_seconds) || 5))
  })).filter(row => row.target_url && (row.format === "video" ? row.media_url : row.image_url));
}

export async function listAdminAds(db) {
  const [creativeRows, eventRows] = await Promise.all([
    db.prepare("SELECT * FROM ad_creatives ORDER BY updated_at DESC").all(),
    db.prepare("SELECT creative_id,placement,event_type,COUNT(*) AS total FROM ad_events WHERE created_at >= ? GROUP BY creative_id,placement,event_type")
      .bind(new Date(Date.now() - 30 * 86400000).toISOString()).all()
  ]);
  return { creatives: creativeRows.results || [], stats: eventRows.results || [], stats_period_days: 30 };
}

export async function saveAdCreative(db, input) {
  const creative = validateCreative(input);
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO ad_creatives
    (id,name,placement,format,image_url,target_url,media_url,skip_after_seconds,enabled,countries_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name,placement=excluded.placement,format=excluded.format,image_url=excluded.image_url,
      target_url=excluded.target_url,media_url=excluded.media_url,skip_after_seconds=excluded.skip_after_seconds,
      enabled=excluded.enabled,countries_json=excluded.countries_json,updated_at=excluded.updated_at`)
    .bind(creative.id, creative.name, creative.placement, creative.format, creative.image_url, creative.target_url,
      creative.media_url, creative.skip_after_seconds, creative.enabled, creative.countries_json, now, now).run();
  return { id: creative.id, enabled: Boolean(creative.enabled) };
}

export async function recordAdEvent(db, input, countryCode = "XX", secret, now = Date.now()) {
  if (!db) throw new Error("Advertising event storage is unavailable.");
  if (typeof secret !== "string" || secret.length < 32) throw new Error("Advertising event verification is not configured.");
  const eventType = String(input.event_type || "");
  if (!AD_EVENTS.includes(eventType)) throw new Error("Invalid advertising event.");
  const parts = String(input.event_token || "").split(".");
  if (parts.length !== 2 || parts.some(part => !part || part.length > 2048)) throw new Error("A valid server-issued advertising event token is required.");
  let claims;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, fromB64url(parts[1]), new TextEncoder().encode(parts[0]))) throw new Error("Invalid signature.");
    claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
  } catch { throw new Error("Invalid advertising event token."); }
  if (!claims || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(String(claims.id || "")) ||
      !AD_PLACEMENTS.includes(claims.placement) || !/^[A-Za-z0-9_-]{20,40}$/.test(String(claims.token_id || "")) ||
      !Number.isFinite(claims.issued_at) || now < claims.issued_at - 30000 || now - claims.issued_at > 15 * 60 * 1000) {
    throw new Error("Advertising event token has expired or is invalid.");
  }
  const creative = await db.prepare("SELECT id,placement,enabled FROM ad_creatives WHERE id=? LIMIT 1").bind(claims.id).first();
  if (!creative || Number(creative.enabled) !== 1 || creative.placement !== claims.placement) {
    throw new Error("The advertising campaign is no longer active for this placement.");
  }
  const country = /^[A-Z]{2}$/.test(String(countryCode || "").toUpperCase()) ? String(countryCode).toUpperCase() : "XX";
  const result = await db.prepare("INSERT OR IGNORE INTO ad_events (creative_id,placement,event_type,country_code,created_at,token_id) VALUES (?,?,?,?,?,?)")
    .bind(claims.id, claims.placement, eventType, country, new Date(now).toISOString(), claims.token_id).run();
  if (Number(result?.meta?.changes || 0) !== 1) return { recorded: false, duplicate: true };
  return { recorded: true, duplicate: false };
}
