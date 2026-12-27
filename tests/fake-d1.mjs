export class FakeD1 {
  constructor() {
    this.state = null;
    this.videos = new Map();
    this.runs = [];
    this.locks = new Map();
    this.adCreatives = new Map();
    this.adEvents = [];
    this.feedback = [];
    this.feedbackRateLimits = new Map();
    this.contentBlocklist = new Map();
    this.outboundClickRateLimits = new Map();
    this.publicApiRateLimits = new Map();
    this.sourceApiBudget = new Map();
    this.videoOutboundStats = new Map();
    this.videoOutboundClickEvents = [];
  }
  prepare(sql) { return new FakeStatement(this, sql); }
  async batch(statements) {
    const out = [];
    for (const statement of statements) out.push(await statement.run());
    return out;
  }
  async execute(sql, values, mode) {
    const q = sql.replace(/\s+/g, " ").trim();
    if (/DELETE FROM video_outbound_click_events/i.test(q)) {
      let changes = 0;
      for (let i=this.videoOutboundClickEvents.length-1;i>=0;i--) {
        if (this.videoOutboundClickEvents[i].created_at < values[0]) { this.videoOutboundClickEvents.splice(i,1); changes++; }
      }
      return { meta: { changes } };
    }
    if (/INSERT INTO video_outbound_stats/i.test(q)) {
      const [video_id,title,thumbnail_url,duration,source_site,source_host,source_views,created_at,updated_at,last_clicked_at] = values;
      const previous = this.videoOutboundStats.get(String(video_id));
      this.videoOutboundStats.set(String(video_id), {
        video_id: String(video_id),
        title: title || previous?.title || "",
        thumbnail_url: thumbnail_url || previous?.thumbnail_url || null,
        duration: duration || previous?.duration || "",
        source_site: source_site || previous?.source_site || "",
        source_host,
        source_views: source_views ?? previous?.source_views ?? null,
        clicks_total: Number(previous?.clicks_total || 0) + 1,
        created_at: previous?.created_at || created_at,
        updated_at,
        last_clicked_at
      });
      return { meta: { changes: 1 } };
    }
    if (/INSERT INTO video_outbound_click_events/i.test(q)) {
      const [video_id,source_host,country_code,created_at] = values;
      this.videoOutboundClickEvents.push({ video_id,source_host,country_code,created_at,id:this.videoOutboundClickEvents.length+1 });
      return { meta: { changes: 1 } };
    }
    if (/SELECT video_id,clicks_total,source_views FROM video_outbound_stats WHERE video_id IN/i.test(q)) {
      return { results: values.map(id=>this.videoOutboundStats.get(String(id))).filter(Boolean).map(row=>({video_id:row.video_id,clicks_total:row.clicks_total,source_views:row.source_views})) };
    }
    if (/SELECT video_id,clicks_total FROM video_outbound_stats WHERE clicks_total>0/i.test(q)) {
      return { results: [...this.videoOutboundStats.values()].filter(row=>row.clicks_total>0)
        .sort((a,b)=>b.clicks_total-a.clicks_total || b.last_clicked_at.localeCompare(a.last_clicked_at))
        .slice(0,Number(values[0]||24)).map(row=>({video_id:row.video_id,clicks_total:row.clicks_total})) };
    }
    if (/SELECT s.video_id,COUNT\(e.id\) AS clicks_period,MAX\(e.created_at\) AS last_clicked_at/i.test(q) && /FROM video_outbound_click_events e JOIN video_outbound_stats/i.test(q)) {
      const cutoff=values[0], limit=Number(values[1]||24), counts=new Map();
      for(const event of this.videoOutboundClickEvents) if(event.created_at>=cutoff) counts.set(event.video_id,(counts.get(event.video_id)||0)+1);
      return { results:[...counts].map(([video_id,clicks_period])=>({video_id,clicks_period,last_clicked_at:this.videoOutboundClickEvents.filter(event=>event.video_id===video_id).at(-1)?.created_at||""}))
        .sort((a,b)=>b.clicks_period-a.clicks_period || b.last_clicked_at.localeCompare(a.last_clicked_at)).slice(0,limit) };
    }
    if (/SELECT video_id,title,thumbnail_url AS thumbnail,duration,source_site/i.test(q) && /FROM video_outbound_stats WHERE clicks_total>0/i.test(q)) {
      return { results: [...this.videoOutboundStats.values()].filter(row=>row.clicks_total>0)
        .sort((a,b)=>b.clicks_total-a.clicks_total || b.last_clicked_at.localeCompare(a.last_clicked_at))
        .slice(0,Number(values[0]||24)).map(row=>({
          video_id:row.video_id,title:row.title,thumbnail:row.thumbnail_url,duration:row.duration,source_site:row.source_site
        })) };
    }
    if (/SELECT s.video_id,s.title,s.thumbnail_url AS thumbnail,s.duration,s.source_site/i.test(q) && /FROM video_outbound_click_events e JOIN video_outbound_stats/i.test(q)) {
      const cutoff=values[0], limit=Number(values[1]||24), counts=new Map();
      for(const event of this.videoOutboundClickEvents) if(event.created_at>=cutoff) counts.set(event.video_id,(counts.get(event.video_id)||0)+1);
      return { results:[...counts].map(([video_id,outbound_clicks])=>({
        row:this.videoOutboundStats.get(video_id),outbound_clicks
      })).sort((a,b)=>b.outbound_clicks-a.outbound_clicks).slice(0,limit).map(({row})=>({
        video_id:row.video_id,title:row.title,thumbnail:row.thumbnail_url,duration:row.duration,source_site:row.source_site
      })) };
    }
    if (/SELECT COUNT\(\*\) AS clicks,COUNT\(DISTINCT video_id\) AS videos/i.test(q)) {
      const rows=this.videoOutboundClickEvents.filter(row=>row.created_at>=values[0]);
      return { clicks:rows.length,videos:new Set(rows.map(row=>row.video_id)).size };
    }
    if (/SELECT COALESCE\(SUM\(clicks_total\),0\) AS clicks,COUNT\(\*\) AS videos/i.test(q)) {
      const rows=[...this.videoOutboundStats.values()].filter(row=>row.clicks_total>0);
      return { clicks:rows.reduce((sum,row)=>sum+row.clicks_total,0),videos:rows.length };
    }
    if (/SELECT substr\(created_at,1,10\) AS day,COUNT\(\*\) AS clicks/i.test(q)) {
      const counts=new Map();
      for(const event of this.videoOutboundClickEvents) if(event.created_at>=values[0]) {
        const day=event.created_at.slice(0,10); counts.set(day,(counts.get(day)||0)+1);
      }
      return { results:[...counts].sort(([a],[b])=>a.localeCompare(b)).map(([day,clicks])=>({day,clicks})) };
    }
    if (/SELECT s.video_id,s.title,s.source_site,s.clicks_total,COUNT\(e.id\) AS clicks_period/i.test(q)) {
      const cutoff=values[0];
      return { results:[...this.videoOutboundStats.values()].map(row=>({...row,clicks_period:this.videoOutboundClickEvents.filter(event=>event.video_id===row.video_id && event.created_at>=cutoff).length}))
        .sort((a,b)=>b.clicks_period-a.clicks_period || b.clicks_total-a.clicks_total).slice(0,20) };
    }
    if (/DELETE FROM feedback_rate_limits/i.test(q)) {
      let changes = 0;
      for (const [key, row] of this.feedbackRateLimits) {
        if (row.window_started_at < values[0]) { this.feedbackRateLimits.delete(key); changes++; }
      }
      return { meta: { changes } };
    }
    if (/INSERT INTO feedback_rate_limits/i.test(q)) {
      const [ip_hash, now, windowStart, windowStart2] = values;
      const previous = this.feedbackRateLimits.get(ip_hash);
      const reset = previous && previous.window_started_at >= windowStart;
      this.feedbackRateLimits.set(ip_hash, {
        ip_hash,
        submissions: reset ? previous.submissions + 1 : 1,
        window_started_at: reset ? previous.window_started_at : now
      });
      return { meta: { changes: 1 } };
    }
    if (/SELECT submissions FROM feedback_rate_limits/i.test(q)) {
      const row = this.feedbackRateLimits.get(values[0]);
      return row ? { submissions: row.submissions } : null;
    }
    if (/DELETE FROM public_api_rate_limits/i.test(q)) {
      let changes = 0;
      for (const [key, row] of this.publicApiRateLimits) {
        if (row.window_started_at < values[0]) { this.publicApiRateLimits.delete(key); changes++; }
      }
      return { meta: { changes } };
    }
    if (/INSERT INTO public_api_rate_limits/i.test(q)) {
      const [ip_hash, window_started_at] = values;
      const previous = this.publicApiRateLimits.get(ip_hash);
      const reset = !previous || previous.window_started_at !== window_started_at;
      this.publicApiRateLimits.set(ip_hash, {
        ip_hash, requests: reset ? 1 : previous.requests + 1, window_started_at
      });
      return { meta: { changes: 1 } };
    }
    if (/SELECT requests FROM public_api_rate_limits/i.test(q)) {
      const row = this.publicApiRateLimits.get(values[0]);
      return row ? { requests: row.requests } : null;
    }
    if (/DELETE FROM source_api_budget/i.test(q)) {
      let changes = 0;
      for (const [key, row] of this.sourceApiBudget) {
        if (row.window_started_at < values[0]) { this.sourceApiBudget.delete(key); changes++; }
      }
      return { meta: { changes } };
    }
    if (/INSERT INTO source_api_budget/i.test(q)) {
      const [bucket_key, window_started_at] = values;
      const previous = this.sourceApiBudget.get(bucket_key);
      const reset = !previous || previous.window_started_at !== window_started_at;
      this.sourceApiBudget.set(bucket_key, {
        bucket_key, requests: reset ? 1 : previous.requests + 1, window_started_at
      });
      return { meta: { changes: 1 } };
    }
    if (/SELECT bucket_key,requests FROM source_api_budget/i.test(q)) {
      return { results: values.map(key => this.sourceApiBudget.get(key)).filter(Boolean)
        .map(row => ({ bucket_key: row.bucket_key, requests: row.requests })) };
    }
    if (/DELETE FROM outbound_click_rate_limits/i.test(q)) {
      let changes = 0;
      for (const [key, row] of this.outboundClickRateLimits) {
        if (row.window_started_at < values[0]) { this.outboundClickRateLimits.delete(key); changes++; }
      }
      return { meta: { changes } };
    }
    if (/INSERT INTO outbound_click_rate_limits/i.test(q)) {
      const [ip_hash, now, windowStart, windowStart2] = values;
      const previous = this.outboundClickRateLimits.get(ip_hash);
      const reset = previous && previous.window_started_at >= windowStart;
      this.outboundClickRateLimits.set(ip_hash, {
        ip_hash, clicks: reset ? previous.clicks + 1 : 1,
        window_started_at: reset ? previous.window_started_at : now
      });
      return { meta: { changes: 1 } };
    }
    if (/SELECT clicks FROM outbound_click_rate_limits/i.test(q)) {
      const row = this.outboundClickRateLimits.get(values[0]);
      return row ? { clicks: row.clicks } : null;
    }
    if (/SELECT entity_type,entity_id,reason,source_feedback_id,created_at FROM content_blocklist/i.test(q)) {
      return { results: [...this.contentBlocklist.values()].sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0,500) };
    }
    if (/SELECT entity_type,entity_id FROM content_blocklist/i.test(q)) {
      return { results: [...this.contentBlocklist.values()].map(row => ({ entity_type:row.entity_type, entity_id:row.entity_id })) };
    }
    if (/SELECT id,video_id,feedback_type,reason FROM listing_feedback WHERE id=\?/i.test(q)) {
      return this.feedback.find(row => row.id === values[0]) || null;
    }
    if (/INSERT INTO content_blocklist/i.test(q)) {
      const [entity_type,entity_id,reason,source_feedback_id,created_at] = values;
      this.contentBlocklist.set(entity_type + "|" + entity_id, { entity_type,entity_id,reason,source_feedback_id,created_at });
      return { meta: { changes:1 } };
    }
    if (/DELETE FROM content_blocklist WHERE entity_type=\? AND entity_id=\?/i.test(q)) {
      const key = values[0] + "|" + values[1], existed = this.contentBlocklist.delete(key);
      return { meta: { changes: existed ? 1 : 0 } };
    }
    if (/INSERT INTO listing_feedback/i.test(q)) {
      const [id,video_id,listing_url,source_url,feedback_type,vote,reason,details,reporter_name,reporter_email,country_code,created_at,updated_at] = values;
      this.feedback.push({ id,video_id,listing_url,source_url,feedback_type,vote,reason,details,reporter_name,reporter_email,country_code,status:"new",admin_note:"",created_at,updated_at });
      return { meta: { changes: 1 } };
    }
    if (/SELECT \* FROM listing_feedback.*LIMIT \? OFFSET \?/i.test(q)) {
      let rows = [...this.feedback];
      let index = 0;
      if (/WHERE .*status=\?/i.test(q)) { rows = rows.filter(row => row.status === values[index]); index++; }
      if (/WHERE .*feedback_type=\?/i.test(q)) { rows = rows.filter(row => row.feedback_type === values[index]); index++; }
      rows.sort((a,b) => (a.feedback_type === "safety" ? 0 : 1) - (b.feedback_type === "safety" ? 0 : 1) || b.created_at.localeCompare(a.created_at) || String(b.id).localeCompare(String(a.id)));
      const limit = Number(values[index] || 50), offset = Number(values[index+1] || 0);
      return { results: rows.slice(offset, offset + limit) };
    }
    if (/SELECT COUNT\(\*\) AS total FROM listing_feedback/i.test(q)) {
      let rows = [...this.feedback]; let index = 0;
      if (/WHERE .*status=\?/i.test(q)) { rows = rows.filter(row => row.status === values[index]); index++; }
      if (/WHERE .*feedback_type=\?/i.test(q)) rows = rows.filter(row => row.feedback_type === values[index]);
      return { total: rows.length };
    }
    if (/SELECT status,COUNT\(\*\) AS total FROM listing_feedback GROUP BY status/i.test(q)) {
      const counts = new Map();
      for (const row of this.feedback) counts.set(row.status, (counts.get(row.status) || 0) + 1);
      return { results: [...counts].map(([status,total]) => ({status,total})) };
    }
    if (/SELECT \* FROM listing_feedback WHERE status=/i.test(q)) {
      return { results: this.feedback.filter(row => row.status === values[0]).sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0, Number(values[1] || 50)) };
    }
    if (/SELECT \* FROM listing_feedback ORDER BY created_at DESC LIMIT/i.test(q)) {
      return { results: [...this.feedback].sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0, Number(values[0] || 50)) };
    }
    if (/UPDATE listing_feedback SET status=/i.test(q)) {
      const [status,admin_note,updated_at,id] = values;
      const row = this.feedback.find(item => item.id === id);
      if (row) { row.status = status; row.admin_note = admin_note; row.updated_at = updated_at; }
      return { meta: { changes: row ? 1 : 0 } };
    }
    if (/DELETE FROM listing_feedback WHERE status IN/i.test(q)) {
      let changes = 0;
      for (let i=this.feedback.length-1;i>=0;i--) {
        const row = this.feedback[i];
        if (["resolved","rejected"].includes(row.status) && row.updated_at < values[0]) { this.feedback.splice(i,1); changes++; }
      }
      return { meta: { changes } };
    }
    if (q.includes("SELECT * FROM ad_creatives WHERE placement=? AND enabled=1")) {
      const results = [...this.adCreatives.values()].filter(row => row.placement === values[0] && row.enabled === 1)
        .sort((a,b) => b.updated_at.localeCompare(a.updated_at)).slice(0,20);
      return { results };
    }
    if (q.includes("SELECT id,placement,enabled FROM ad_creatives WHERE id=?")) {
      const row = this.adCreatives.get(values[0]);
      return row ? { ...row } : null;
    }
    if (q.includes("SELECT * FROM ad_creatives ORDER BY updated_at DESC")) {
      return { results: [...this.adCreatives.values()].sort((a,b) => b.updated_at.localeCompare(a.updated_at)) };
    }
    if (q.includes("SELECT creative_id,placement,event_type,COUNT(*) AS total FROM ad_events")) {
      const counts = new Map();
      for (const event of this.adEvents) {
        if (event.created_at < values[0]) continue;
        const key = event.creative_id + "|" + event.placement + "|" + event.event_type;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return { results: [...counts].map(([key,total]) => {
        const [creative_id,placement,event_type] = key.split("|");
        return { creative_id,placement,event_type,total };
      }) };
    }
    if (/INSERT INTO ad_creatives/i.test(q)) {
      const [id,name,placement,format,image_url,target_url,media_url,skip_after_seconds,enabled,countries_json,created_at,updated_at] = values;
      const previous = this.adCreatives.get(id);
      this.adCreatives.set(id, { id,name,placement,format,image_url,target_url,media_url,skip_after_seconds,enabled,countries_json,
        created_at: previous?.created_at || created_at, updated_at });
      return { meta: { changes: 1 } };
    }
    if (/INSERT OR IGNORE INTO ad_events/i.test(q)) {
      const [creative_id,placement,event_type,country_code,created_at,token_id] = values;
      if (this.adEvents.some(event => event.token_id === token_id && event.event_type === event_type)) return { meta: { changes: 0 } };
      this.adEvents.push({ creative_id,placement,event_type,country_code,created_at,token_id });
      return { meta: { changes: 1 } };
    }
    if (/INSERT INTO sync_locks/i.test(q)) {
      const token = values[0], expiresAt = values[1], now = values[2];
      const existing = this.locks.get("catalogue");
      if (!existing || existing.expires_at <= now) {
        this.locks.set("catalogue", { token, expires_at: expiresAt });
        return { meta: { changes: 1 } };
      }
      return { meta: { changes: 0 } };
    }
    if (/DELETE FROM sync_locks/i.test(q)) {
      const existing = this.locks.get("catalogue");
      if (existing?.token === values[0]) { this.locks.delete("catalogue"); return { meta: { changes: 1 } }; }
      return { meta: { changes: 0 } };
    }
    if (/INSERT OR IGNORE INTO catalogue_sync_state/i.test(q)) {
      if (!this.state) this.state = { id: 1, mode: "bootstrap", next_page: 1, query_since: null, window_started_at: null, bootstrap_started_at: values[0], last_success_at: null, removed_since: null, removed_next_page: 1, last_removed_check_at: null, last_error: null, updated_at: values[1] };
      return { meta: { changes: 1 } };
    }
    if (/SELECT \* FROM catalogue_sync_state/i.test(q)) return this.state ? { ...this.state } : null;
    if (/UPDATE catalogue_sync_state SET/i.test(q)) {
      const match = q.match(/SET (.+) WHERE id=1/i);
      if (!this.state || !match) return { meta: { changes: 0 } };
      const keys = match[1].split(",").map(item => item.trim().split("=")[0]);
      keys.forEach((key, index) => { this.state[key] = values[index]; });
      this.state.updated_at = values[keys.length];
      return { meta: { changes: 1 } };
    }
    if (/INSERT INTO sync_runs/i.test(q)) {
      const id = this.runs.length + 1;
      this.runs.push({ id, started_at: values[0], status: "running", mode: values[1], triggered_by: values[2], pages_processed: 0, videos_added: 0, videos_updated: 0, videos_removed: 0 });
      return { meta: { changes: 1, last_row_id: id } };
    }
    if (/UPDATE sync_runs SET/i.test(q)) {
      const match = q.match(/SET (.+) WHERE id=\?/i);
      if (match) {
        const keys = match[1].split(",").map(item => item.trim().split("=")[0]);
        const id = Number(values[values.length - 1]);
        const run = this.runs.find(x => x.id === id);
        if (run) keys.forEach((key, index) => { run[key] = values[index]; });
      }
      return { meta: { changes: 1 } };
    }
    if (/SELECT provider_id FROM videos WHERE provider_id IN/i.test(q)) {
      const results = values.filter(id => this.videos.has(String(id))).map(id => ({ provider_id: String(id) }));
      return { results };
    }
    if (/INSERT INTO videos \(/i.test(q)) {
      const id = String(values[0]);
      const existing = this.videos.get(id);
      const row = {
        provider_id: id, slug: values[1], title: values[2], description: values[3], thumbnail_url: values[4], embed_url: values[5],
        duration: values[6], duration_seconds: values[7], published_at: values[8], last_updated: values[9], orientation: values[10],
        content_type: values[11], resolution: values[12], tags_json: values[13], tags_slugs_json: values[14], categories_json: values[15],
        performers_json: values[16], studio_json: values[17], views: values[18], metadata_json: values[19], is_active: existing?.is_active ?? 1,
        first_seen_at: existing?.first_seen_at || values[20], last_checked_at: values[21], removed_at: existing?.removed_at ?? null
      };
      this.videos.set(id, row);
      return { meta: { changes: existing ? 1 : 1 } };
    }
    if (/UPDATE videos SET is_active=0/i.test(q)) {
      let changes = 0;
      for (const id of values.slice(2)) {
        const row = this.videos.get(String(id));
        if (row?.is_active) { row.is_active = 0; row.removed_at ||= values[0]; row.last_checked_at = values[1]; changes++; }
      }
      return { meta: { changes } };
    }
    if (/SELECT COUNT\(\*\) AS total FROM videos WHERE is_active=1/i.test(q)) return { total: [...this.videos.values()].filter(x => x.is_active).length };
    if (/SELECT COUNT\(\*\) AS total FROM videos/i.test(q)) return { total: this.videos.size, active: [...this.videos.values()].filter(x => x.is_active).length, removed: [...this.videos.values()].filter(x => !x.is_active).length, last_24h: 0 };
    if (/SELECT \* FROM sync_runs ORDER BY id DESC LIMIT/i.test(q)) {
      const limit = Number(values[0] || 20);
      return { results: [...this.runs].reverse().slice(0, limit) };
    }
    if (/SELECT \* FROM sync_runs ORDER BY id DESC LIMIT 1/i.test(q)) return this.runs.at(-1) || null;
    if (/SELECT metadata_json, is_active FROM videos WHERE provider_id/i.test(q)) {
      const row = this.videos.get(String(values[0]));
      return row ? { metadata_json: row.metadata_json, is_active: row.is_active } : null;
    }
    return mode === "all" ? { results: [] } : mode === "first" ? null : { meta: { changes: 0 } };
  }
}

class FakeStatement {
  constructor(db, sql, values = []) { this.db = db; this.sql = sql; this.values = values; }
  bind(...values) { return new FakeStatement(this.db, this.sql, values); }
  run() { return this.db.execute(this.sql, this.values, "run"); }
  first() { return this.db.execute(this.sql, this.values, "first"); }
  all() { return this.db.execute(this.sql, this.values, "all"); }
}
