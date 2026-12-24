(() => {
  const loginPanel = document.getElementById("login-panel");
  const dashboard = document.getElementById("dashboard");
  const loginMessage = document.getElementById("login-message");
  const message = document.getElementById("dashboard-message");
  const logoutButton = document.getElementById("logout");
  let pollTimer = null;
  let adCampaigns = [];
  let adStats = [];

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
  document.getElementById("ad-placement").addEventListener("change", updateAdFields);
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
