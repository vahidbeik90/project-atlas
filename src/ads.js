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

export async function listPublicAds(db, placement, countryCode = "XX") {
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

export async function recordAdEvent(db, input, countryCode = "XX") {
  if (!db) return false;
  const id = String(input.id || "");
  const placement = String(input.placement || "");
  const eventType = String(input.event_type || "");
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || !AD_PLACEMENTS.includes(placement) || !AD_EVENTS.includes(eventType)) {
    throw new Error("Invalid advertising event.");
  }
  const country = /^[A-Z]{2}$/.test(String(countryCode || "").toUpperCase()) ? String(countryCode).toUpperCase() : "XX";
  await db.prepare("INSERT INTO ad_events (creative_id,placement,event_type,country_code,created_at) VALUES (?,?,?,?,?)")
    .bind(id, placement, eventType, country, new Date().toISOString()).run();
  return true;
}
