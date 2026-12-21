(() => {
  const loginPanel = document.getElementById("login-panel");
  const dashboard = document.getElementById("dashboard");
  const loginMessage = document.getElementById("login-message");
  const message = document.getElementById("dashboard-message");
  let pollTimer = null;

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
    if (pollTimer) clearInterval(pollTimer);
  }
  function showDashboard() { loginPanel.hidden = true; dashboard.hidden = false; }
  function stat(label, value) {
    const box = node("div", undefined, "stat");
    box.append(node("strong", Number(value || 0).toLocaleString()), node("span", label));
    return box;
  }
  function renderState(state, latest) {
    const dl = document.getElementById("state");
    dl.replaceChildren();
    const pairs = [
      ["Sync mode", state?.mode || "Not initialized"], ["Next page", state?.next_page || "—"],
      ["Last successful sync", state?.last_success_at || "Never"], ["Last removed check", state?.last_removed_check_at || "Never"],
      ["Latest run", latest?.status || "No runs yet"], ["Last error", state?.last_error || latest?.error || "None"]
    ];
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
    if (!body.children.length) { const tr = node("tr"); tr.append(node("td", "No synchronization history yet.")); body.append(tr); }
  }
  async function refresh() {
    const [status, logs] = await Promise.all([request("/api/admin/status"), request("/api/admin/logs?limit=20")]);
    document.getElementById("stats").replaceChildren(
      stat("All stored videos", status.counts.total), stat("Active videos", status.counts.active),
      stat("Removed / unavailable", status.counts.removed), stat("Added in last 24 hours", status.counts.last_24h)
    );
    renderState(status.state, status.latest_run);
    renderLogs(logs.runs);
  }
  async function initialize() {
    try {
      await refresh();
      showDashboard();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => refresh().catch(error => { message.textContent = error.message; }), 10000);
    } catch (error) {
      if (/Authentication required/i.test(error.message)) showLogin();
      else { showLogin(); loginMessage.textContent = error.message; }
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
  async function startSync(button) {
    button.disabled = true;
    message.textContent = "Starting a synchronization batch…";
    try {
      const result = await request("/api/admin/sync", { method: "POST", body: "{}" });
      message.textContent = result.message || "Synchronization started.";
      await refresh();
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  }
  document.getElementById("sync-now").onclick = event => startSync(event.currentTarget);
  document.getElementById("retry").onclick = event => startSync(event.currentTarget);
  document.getElementById("refresh").onclick = () => refresh().catch(error => { message.textContent = error.message; });
  document.getElementById("logout").onclick = async () => {
    try { await request("/api/admin/logout", { method: "POST", body: "{}" }); } catch {}
    showLogin();
  };
  initialize();
})();
