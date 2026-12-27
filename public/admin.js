(() => {
  const loginPanel = document.getElementById("login-panel");
  const dashboard = document.getElementById("dashboard");
  const loginMessage = document.getElementById("login-message");
  const message = document.getElementById("dashboard-message");
  const logoutButton = document.getElementById("logout");
  let pollTimer = null;
  let adCampaigns = [];
  let adStats = [];
  let feedbackItems = [];
  let feedbackCounts = {};
  let feedbackPage = 1;
  let feedbackPages = 1;
  let blocklistEntries = [];
  let videoAnalytics = null;

  const node = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  async function request(path, options = {}) {
    const response = await fetch(path, { credentials: "same-origin", ...options, headers: { accept: "application/json", ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  function showLogin() {
    dashboard.hidden = true;
    loginPanel.hidden = false;
    logoutButton.hidden = true;
    if (pollTimer) clearInterval(pollTimer);
  }
  function showDashboard() {
    loginPanel.hidden = true;
    dashboard.hidden = false;
    logoutButton.hidden = false;
  }
  function stat(label, value) {
    const box = node("div", undefined, "stat");
    box.append(node("strong", Number(value || 0).toLocaleString()), node("span", label));
    return box;
  }
  function renderState(state, latest) {
    const dl = document.getElementById("state");
    dl.replaceChildren();
    const pairs = [["Sync mode", state?.mode || "Not initialized"], ["Next page", state?.next_page || "—"], ["Last successful sync", state?.last_success_at || "Never"], ["Last removed check", state?.last_removed_check_at || "Never"], ["Latest run", latest?.status || "No runs yet"], ["Last error", state?.last_error || latest?.error || "None"]];
    for (const [label, value] of pairs) dl.append(node("dt", label), node("dd", String(value)));
  }
  function renderLogs(runs) {
    const body = document.getElementById("logs");
    body.replaceChildren();
    for (const run of runs || []) {
      const tr = node("tr");
      for (const value of [run.started_at, run.status, run.triggered_by, run.pages_processed, run.videos_added, run.videos_updated, run.videos_removed, run.error || run.message || "—"]) tr.append(node("td", String(value ?? "—")));
      body.append(tr);
    }
    if (!body.children.length) { const tr = node("tr"); const cell = node("td", "No synchronization history yet."); cell.colSpan = 8; tr.append(cell); body.append(tr); }
  }
  async function refresh() {
    const [status, logs] = await Promise.all([request("/api/admin/status"), request("/api/admin/logs?limit=20")]);
    document.getElementById("stats").replaceChildren(
      stat("All stored videos", status.counts.total), stat("Active videos", status.counts.active),
      stat("Removed / unavailable", status.counts.removed), stat("Added in last 24 hours", status.counts.last_24h)
    );
    renderState(status.state, status.latest_run);
    renderLogs(logs.runs);
    await refreshAds().catch(error => { document.getElementById("ad-message").textContent = error.message; });
    await refreshFeedback().catch(error => { document.getElementById("feedback-empty").hidden = false; document.getElementById("feedback-empty").textContent = error.message; });
    await refreshBlocklist().catch(error => { const empty = document.getElementById("content-blocklist-empty"); empty.hidden = false; empty.textContent = error.message; });
    await refreshVideoAnalytics().catch(error => {
      const empty = document.getElementById("video-analytics-top-empty");
      if (empty) { empty.hidden = false; empty.textContent = error.message; }
    });
  }
  function eventTotal(creativeId, eventType) {
    return adStats.filter(item => item.creative_id === creativeId && item.event_type === eventType).reduce((sum, item) => sum + Number(item.total || 0), 0);
  }
  function totalEvents(eventType) {
    return adStats.filter(item => item.event_type === eventType).reduce((sum, item) => sum + Number(item.total || 0), 0);
  }
  function parseCountries(value) {
    try { return JSON.parse(value || "[]"); } catch { return []; }
  }
  function renderAds() {
    const body = document.getElementById("ad-campaigns");
    body.replaceChildren();
    for (const campaign of adCampaigns) {
      const tr = node("tr");
      const values = [campaign.name, campaign.placement, campaign.format, campaign.enabled ? "Enabled" : "Disabled", eventTotal(campaign.id, "impression"), eventTotal(campaign.id, "click")];
      values.forEach((value, index) => {
        const cell = node("td", String(value));
        if (index === 3) cell.className = campaign.enabled ? "status-enabled" : "status-disabled";
        tr.append(cell);
      });
      const actions = node("td");
      const edit = node("button", "Edit", "campaign-action secondary");
      edit.type = "button";
      edit.onclick = () => fillAdForm(campaign);
      const toggle = node("button", campaign.enabled ? "Disable" : "Enable", "campaign-action");
      toggle.type = "button";
      toggle.onclick = () => saveCampaign({ ...campaign, enabled: !campaign.enabled, countries: parseCountries(campaign.countries_json) });
      actions.append(edit, toggle);
      tr.append(actions);
      body.append(tr);
    }
    if (!body.children.length) { const tr = node("tr"); const cell = node("td", "No advertising campaigns yet. Create your first campaign below."); cell.colSpan = 7; tr.append(cell); body.append(tr); }
    const stats = document.getElementById("ad-stats");
    stats.replaceChildren(stat("30-day impressions", totalEvents("impression")), stat("30-day ad clicks", totalEvents("click")), stat("30-day skipped pre-rolls", totalEvents("skip")), stat("30-day completed pre-rolls", totalEvents("complete")));
    document.getElementById("performance-stats").replaceChildren(stat("Impressions", totalEvents("impression")), stat("Clicks", totalEvents("click")), stat("Pre-roll skips", totalEvents("skip")), stat("Pre-roll completions", totalEvents("complete")));
  }
  async function refreshAds() {
    const data = await request("/api/admin/ads");
    adCampaigns = data.creatives || [];
    adStats = data.stats || [];
    renderAds();
  }
  async function refreshVideoAnalytics() {
    const days = document.getElementById("video-analytics-days")?.value || "30";
    const data = await request("/api/admin/video-analytics?days=" + encodeURIComponent(days));
    videoAnalytics = data;
    const summary = data.summary || {};
    document.getElementById("video-analytics-stats").replaceChildren(
      stat("Outbound clicks · " + days + " days", summary.clicks_period),
      stat("Videos referred · " + days + " days", summary.videos_period),
      stat("Outbound clicks · all time", summary.clicks_all_time),
      stat("Videos referred · all time", summary.videos_all_time)
    );
    const topBody = document.getElementById("video-analytics-top");
    const topEmpty = document.getElementById("video-analytics-top-empty");
    topBody.replaceChildren();
    const topRows = Array.isArray(data.top) ? data.top : [];
    topEmpty.hidden = topRows.length > 0;
    for (const item of topRows) {
      const row = node("tr");
      row.append(
        node("td", item.title || ("Video #" + item.video_id)),
        node("td", item.source_site || item.source_host || "Original source"),
        node("td", Number(item.clicks_period || 0).toLocaleString()),
        node("td", Number(item.clicks_total || 0).toLocaleString())
      );
      topBody.append(row);
    }
    const dailyBody = document.getElementById("video-analytics-daily");
    const dailyEmpty = document.getElementById("video-analytics-daily-empty");
    dailyBody.replaceChildren();
    const dailyRows = Array.isArray(data.daily) ? data.daily : [];
    dailyEmpty.hidden = dailyRows.length > 0;
    for (const item of dailyRows) {
      const row = node("tr");
      row.append(node("td", item.day || "—"), node("td", Number(item.clicks || 0).toLocaleString()));
      dailyBody.append(row);
    }
  }
  const feedbackReasonLabels = {
    wrong_title: "Incorrect title", wrong_cover: "Incorrect cover", wrong_performer: "Incorrect performer",
    wrong_category: "Incorrect category / tags", broken_source: "Broken source link", duplicate: "Duplicate listing",
    illegal_content: "Suspected illegal content", underage: "Suspected underage content",
    nonconsensual: "Non-consensual content", exploitation: "Coercion / trafficking / exploitation",
    copyright: "Copyright / IP rights", privacy: "Privacy / personal data", wrong_source: "Wrong / misleading source", other: "Other",
    access: "Privacy data access", rectification: "Privacy data correction", erasure: "Privacy erasure", restriction: "Privacy restriction",
    portability: "Privacy portability", objection: "Privacy objection", campaign_enquiry: "Advertising enquiry"
  };
  function renderFeedback() {
    const body = document.getElementById("feedback-items");
    const empty = document.getElementById("feedback-empty");
    const visible = feedbackItems;
    body.replaceChildren();
    empty.hidden = visible.length > 0;
    for (const item of visible) {
      const row = node("tr");
      row.append(node("td", item.created_at || "—"));
      const typeCell = node("td");
      typeCell.append(node("strong", item.feedback_type === "vote" ? "Accuracy vote" : item.feedback_type === "correction" ? "Correction" : item.feedback_type === "safety" ? "Safety / rights" : item.feedback_type === "privacy" ? "Privacy request" : "Advertising enquiry"));
      if (item.vote) typeCell.append(node("small", item.vote === "accurate" ? "Marked accurate" : "Marked inaccurate"));
      if (item.reason) typeCell.append(node("small", feedbackReasonLabels[item.reason] || item.reason));
      row.append(typeCell);
      const videoCell = node("td");
      if (item.video_id) {
        const link = node("a", "Video #" + item.video_id, "feedback-video-link");
        link.href = "/video/" + encodeURIComponent(item.video_id);
        link.target = "_blank";
        link.rel = "noopener";
        videoCell.append(link);
      }
      if (item.listing_url) videoCell.append(node("small", item.listing_url));
      if (item.source_url) videoCell.append(node("small", "Source: " + item.source_url));
      if (!videoCell.childNodes.length) videoCell.textContent = "—";
      row.append(videoCell);
      row.append(node("td", item.details || "—", "feedback-details-cell"));
      const reporter = node("td");
      if (item.reporter_name) reporter.append(node("span", item.reporter_name));
      if (item.reporter_email) reporter.append(node("small", item.reporter_email));
      if (item.country_code) reporter.append(node("small", "Country: " + item.country_code));
      if (!reporter.childNodes.length) reporter.textContent = "Anonymous / not supplied";
      row.append(reporter);

      const workflowCell = node("td");
      const status = document.createElement("select");
      status.className = "feedback-status-select";
      for (const value of ["new", "reviewing", "resolved", "rejected"]) {
        const option = node("option", value[0].toUpperCase() + value.slice(1));
        option.value = value;
        status.append(option);
      }
      status.value = item.status || "new";
      const note = document.createElement("textarea");
      note.className = "feedback-admin-note";
      note.rows = 2;
      note.maxLength = 1000;
      note.placeholder = "Private internal note";
      note.value = item.admin_note || "";
      workflowCell.append(status, note);
      row.append(workflowCell);

      const actionCell = node("td");
      const save = node("button", "Save", "campaign-action");
      save.type = "button";
      save.onclick = async () => {
        save.disabled = true;
        save.textContent = "Saving…";
        try {
          await request("/api/admin/feedback/update", {
            method: "POST",
            body: JSON.stringify({ id: item.id, status: status.value, admin_note: note.value })
          });
          item.status = status.value;
          item.admin_note = note.value;
          await refreshFeedback(feedbackPage, true);
        } catch (error) {
          save.disabled = false;
          save.textContent = "Retry";
          document.getElementById("dashboard-message").textContent = error.message;
        }
      };
      actionCell.append(save);

      if (item.feedback_type === "safety" && item.video_id) {
        const blocked = blocklistEntries.some(entry => entry.entity_type === "video" && String(entry.entity_id) === String(item.video_id));
        const block = node("button", blocked ? "Blocked" : "Block video", "campaign-action");
        block.type = "button";
        block.disabled = blocked;
        block.title = blocked ? "This video is already blocked" : "Remove this video from public catalogue routes";
        block.onclick = async () => {
          block.disabled = true;
          block.textContent = "Blocking…";
          try {
            await request("/api/admin/content-blocklist/block", {
              method: "POST",
              body: JSON.stringify({ entity_type: "video", entity_id: String(item.video_id), feedback_id: item.id })
            });
            await refreshBlocklist();
            renderFeedback();
            document.getElementById("dashboard-message").textContent = "Video blocked on public catalogue routes.";
          } catch (error) {
            block.disabled = false;
            block.textContent = "Retry";
            document.getElementById("dashboard-message").textContent = error.message;
          }
        };
        actionCell.append(block);
      }
      row.append(actionCell);
      body.append(row);
    }
    const stats = document.getElementById("feedback-stats");
    stats.replaceChildren(
      stat("New", feedbackCounts.new || 0),
      stat("Reviewing", feedbackCounts.reviewing || 0),
      stat("Resolved", feedbackCounts.resolved || 0),
      stat("Rejected", feedbackCounts.rejected || 0)
    );
    document.getElementById("feedback-page-label").textContent = "Page " + feedbackPage + " of " + feedbackPages;
    document.getElementById("feedback-prev").disabled = feedbackPage <= 1;
    document.getElementById("feedback-next").disabled = feedbackPage >= feedbackPages;
  }
  async function refreshFeedback(page = feedbackPage, force = false) {
    // Do not destroy unsaved status/note edits while the administrator is typing.
    if (!force && document.activeElement?.closest("#feedback-items")) return;
    feedbackPage = Math.max(1, Number(page) || 1);
    const type = document.getElementById("feedback-type-filter").value;
    const status = document.getElementById("feedback-status-filter").value;
    const params = new URLSearchParams({ type, status, limit: "50", page: String(feedbackPage) });
    const data = await request("/api/admin/feedback?" + params.toString());
    feedbackItems = data.feedback || [];
    feedbackCounts = data.counts || {};
    feedbackPage = Number(data.pagination?.page || feedbackPage);
    feedbackPages = Number(data.pagination?.pages || 1);
    renderFeedback();
  }
  function renderBlocklist() {
    const body = document.getElementById("content-blocklist-items");
    const empty = document.getElementById("content-blocklist-empty");
    body.replaceChildren();
    empty.hidden = blocklistEntries.length > 0;
    for (const entry of blocklistEntries) {
      const row = node("tr");
      row.append(node("td", entry.entity_type === "video" ? "Video" : entry.entity_type === "performer" ? "Performer" : "Studio"));
      row.append(node("td", String(entry.entity_id || "—")));
      row.append(node("td", entry.reason || "—"));
      row.append(node("td", entry.created_at || "—"));
      const action = node("td");
      const unblock = node("button", "Unblock", "campaign-action");
      unblock.type = "button";
      unblock.onclick = async () => {
        unblock.disabled = true;
        unblock.textContent = "Removing…";
        try {
          await request("/api/admin/content-blocklist/unblock", {
            method: "POST",
            body: JSON.stringify({ entity_type: entry.entity_type, entity_id: entry.entity_id })
          });
          await refreshBlocklist();
          renderFeedback();
          document.getElementById("dashboard-message").textContent = "Blocklist entry removed.";
        } catch (error) {
          unblock.disabled = false;
          unblock.textContent = "Retry";
          document.getElementById("dashboard-message").textContent = error.message;
        }
      };
      action.append(unblock);
      row.append(action);
      body.append(row);
    }
  }
  async function refreshBlocklist() {
    const data = await request("/api/admin/content-blocklist");
    blocklistEntries = data.entries || [];
    renderBlocklist();
  }
  function fillAdForm(campaign) {
    document.getElementById("ad-id").value = campaign.id;
    document.getElementById("ad-name").value = campaign.name || "";
    document.getElementById("ad-placement").value = campaign.placement;
    document.getElementById("ad-image").value = campaign.image_url || "";
    document.getElementById("ad-target").value = campaign.target_url || "";
    document.getElementById("ad-media").value = campaign.media_url || "";
    document.getElementById("ad-skip").value = campaign.skip_after_seconds || 5;
    document.getElementById("ad-countries").value = parseCountries(campaign.countries_json).join(",");
    document.getElementById("ad-enabled").checked = Boolean(campaign.enabled);
    updateAdFields();
    document.getElementById("ad-form-heading").textContent = "Edit campaign";
    document.getElementById("ad-message").textContent = "";
    document.getElementById("ad-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function updateAdFields() {
    const video = document.getElementById("ad-placement").value === "preroll";
    document.getElementById("ad-banner-fields").hidden = video;
    document.getElementById("ad-video-fields").hidden = !video;
    document.getElementById("ad-image").required = !video;
    document.getElementById("ad-media").required = video;
  }
  async function saveCampaign(payload) {
    const status = document.getElementById("ad-message");
    status.textContent = "Saving campaign…";
    try {
      await request("/api/admin/ads", { method: "POST", body: JSON.stringify(payload) });
      status.textContent = "Campaign saved.";
      await refreshAds();
      if (payload.resetAfterSave) resetAdForm();
    } catch (error) { status.textContent = error.message; }
  }
  function resetAdForm() {
    document.getElementById("ad-form").reset();
    document.getElementById("ad-id").value = "";
    document.getElementById("ad-skip").value = 5;
    document.getElementById("ad-form-heading").textContent = "Create campaign";
    updateAdFields();
  }
  async function initialize() {
    try {
      await refresh();
      showDashboard();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => refresh().catch(error => { message.textContent = error.message; }), 10000);
    } catch (error) {
      showLogin();
      loginMessage.textContent = error.message;
    }
  }
  document.getElementById("login-form").onsubmit = async event => {
    event.preventDefault();
    const password = document.getElementById("password").value;
    loginMessage.textContent = "Signing in…";
    try {
      await request("/api/admin/login", { method: "POST", body: JSON.stringify({ password }) });
      document.getElementById("password").value = "";
      loginMessage.textContent = "";
      await initialize();
    } catch (error) { loginMessage.textContent = error.message; }
  };
  document.getElementById("refresh").onclick = () => refresh().catch(error => { message.textContent = error.message; });
  document.getElementById("refresh-ads").onclick = () => refreshAds().catch(error => { document.getElementById("ad-message").textContent = error.message; });
  document.getElementById("refresh-video-analytics").onclick = () => refreshVideoAnalytics().catch(error => { document.getElementById("video-analytics-top-empty").hidden = false; document.getElementById("video-analytics-top-empty").textContent = error.message; });
  document.getElementById("video-analytics-days").addEventListener("change", () => refreshVideoAnalytics().catch(error => { document.getElementById("video-analytics-top-empty").hidden = false; document.getElementById("video-analytics-top-empty").textContent = error.message; }));
  document.getElementById("ad-placement").addEventListener("change", updateAdFields);
  document.getElementById("feedback-status-filter").addEventListener("change", () => refreshFeedback(1).catch(error => { document.getElementById("feedback-empty").hidden = false; document.getElementById("feedback-empty").textContent = error.message; }));
  document.getElementById("feedback-type-filter").addEventListener("change", () => refreshFeedback(1).catch(error => { document.getElementById("feedback-empty").hidden = false; document.getElementById("feedback-empty").textContent = error.message; }));
  document.getElementById("refresh-feedback").onclick = () => refreshFeedback(feedbackPage).catch(error => { document.getElementById("feedback-empty").hidden = false; document.getElementById("feedback-empty").textContent = error.message; });
  document.getElementById("feedback-prev").onclick = () => refreshFeedback(Math.max(1, feedbackPage - 1)).catch(error => { document.getElementById("feedback-empty").textContent = error.message; });
  document.getElementById("feedback-next").onclick = () => refreshFeedback(Math.min(feedbackPages, feedbackPage + 1)).catch(error => { document.getElementById("feedback-empty").textContent = error.message; });
  document.getElementById("refresh-blocklist").onclick = () => refreshBlocklist().catch(error => { const empty = document.getElementById("content-blocklist-empty"); empty.hidden = false; empty.textContent = error.message; });
  document.getElementById("ad-reset").onclick = resetAdForm;
  document.getElementById("ad-form").onsubmit = event => {
    event.preventDefault();
    saveCampaign({
      id: document.getElementById("ad-id").value || undefined,
      name: document.getElementById("ad-name").value,
      placement: document.getElementById("ad-placement").value,
      image_url: document.getElementById("ad-image").value,
      target_url: document.getElementById("ad-target").value,
      media_url: document.getElementById("ad-media").value,
      skip_after_seconds: Number(document.getElementById("ad-skip").value || 5),
      countries: document.getElementById("ad-countries").value,
      enabled: document.getElementById("ad-enabled").checked,
      resetAfterSave: true
    });
  };
  document.querySelectorAll(".admin-nav a").forEach(link => link.addEventListener("click", () => {
    document.querySelectorAll(".admin-nav a").forEach(item => item.classList.toggle("active", item === link));
  }));
  updateAdFields();
  logoutButton.onclick = async () => {
    try { await request("/api/admin/logout", { method: "POST", body: "{}" }); } catch {}
    showLogin();
  };
  initialize();
})();
