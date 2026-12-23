(() => {
  const root = document.getElementById("app");
  const config = window.__PORNIGO_CONFIG__ || {};
  let routeVersion = 0;
  let routeController = null;
  let suggestionTimer = null;
  let suggestionController = null;

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "className") el.className = value;
      else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
      else el.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of kids.flat(Infinity)) {
      if (child == null || child === false) continue;
      el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
  }
  const slug = value => String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const safeMedia = value => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && ["adultembed.com"].includes(u.hostname) && !u.username && !u.password && !u.port ? u.href : null;
    } catch { return null; }
  };
  const safePlayerUrl = (value, id) => {
    const safe = safeMedia(value);
    if (!safe) return null;
    const u = new URL(safe);
    return u.pathname === `/player/embed/${id}/` ? u.href : null;
  };
  const homeButton = () => h("button", {
    type: "button", class: "secondary",
    onClick: () => location.replace("/")
  }, "Back to Home");
  const current = ctx => ctx.version === routeVersion && !ctx.signal.aborted && ctx.view.isConnected;

  async function api(path, query = {}, signal) {
    const url = new URL(`/api${path}`, location.origin);
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
    const response = await fetch(url, { signal, headers: { accept: "application/json" } });
    if (!response.ok) {
      let message = response.status === 404 ? "This item is no longer available." : response.status === 429 ? "Too many requests. Wait a minute and retry." : "The request could not be completed. Try again shortly.";
      try { const error = await response.json(); if (typeof error.error === "string" && error.error) message = error.error; } catch {}
      throw new Error(message);
    }
    return response.json();
  }

  const card = item => h("a", { class: "card", href: `/video/${item.id}-${slug(item.title)}` },
    h("div", { class: "th" }, safeMedia(item.thumbnail) && h("img", { src: safeMedia(item.thumbnail), alt: item.title || "Video thumbnail", loading: "lazy", decoding: "async" }), h("span", {}, item.duration || "")),
    h("b", {}, item.title || "Untitled"),
    h("small", { class: "mu" }, [item.studio?.name, item.views ? `${Number(item.views).toLocaleString()} views` : ""].filter(Boolean).join(" · ")));

  // Cards use only the official AdultEmbed thumbnail host. Playback is loaded on demand.
  function renderVideoResults(box, data) {
    const items = Array.isArray(data?.results) ? data.results : [];
    if (!items.length) {
      box.replaceChildren(h("p", { class: "mu" },
        "No videos currently pass the source-link and content-quality checks. The catalogue will appear here as records are approved."));
      return;
    }
    const cards = items.map(item => {
      const link = card(item);
      const details = [
        item.orientation || "",
        item.content_type || "",
        item.performers?.slice?.(0, 3).map(person => person?.name).filter(Boolean).join(", ") || ""
      ].filter(Boolean);
      if (details.length) link.append(h("small", { class: "mu" }, details.join(" · ")));
      return link;
    });
    box.replaceChildren(
      h("p", { class: "mu" }, `${Number(data.total || items.length).toLocaleString()} catalogue records`),
      ...cards
    );
  }

  function section(ctx, title, path, query = {}, onLoaded = null) {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const el = h("section", {}, h("h2", {}, title), box);
    const load = async () => {
      box.replaceChildren(h("p", { class: "mu" }, "Loading…"));
      try {
        const data = await api(path, query, ctx.signal);
        if (!current(ctx)) return;
        renderVideoResults(box, data);
        onLoaded?.(data);
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, "Retry");
        retry.onclick = load;
        box.replaceChildren(h("p", { class: "mu" }, error.message), retry);
      }
    };
    load();
    return el;
  }

  const taxonomyLinks = (kind, items = []) => {
    const page = { categories: "category", performers: "performer", studios: "studio", tags: "tag" }[kind];
    return h("div", { class: "chips" }, items.map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name}${item.video_count ? ` (${item.video_count})` : ""}`)));
  };

  function pager(query, more, path = location.pathname) {
    const page = Math.max(1, Number(query.page || 1));
    const make = (n, label) => {
      const values = { ...query, page: n };
      const url = `${path}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value !== "" && value != null))}`;
      return h("a", { href: url }, label);
    };
    return h("nav", { class: "pager" }, page > 1 ? make(page - 1, "Previous") : null, more ? make(page + 1, "Next") : null);
  }

  function searchPage(ctx, query, fixed = {}, title = null, endpoint = "/search") {
    const filterForm = h("form", { class: "filters" });
    const select = (name, label, options) => {
      const control = h("select", { name, "aria-label": label }, options.map(([value, text]) => h("option", { value }, text)));
      control.value = query[name] || options[0][0];
      return control;
    };
    filterForm.append(
      select("sort", "Sort", [["newest", "Newest"], ["popular", "Most popular"], ["longest", "Longest"], ["shortest", "Shortest"]]),
      select("orientation", "Orientation", [["all", "All orientations"], ["straight", "Straight"], ["gay", "Gay"], ["trans", "Trans"], ["bi", "Bi"]]),
      select("content_type", "Type", [["", "All types"], ["scene", "Studio"], ["amateur", "Amateur"]]),
      select("min_duration", "Length", [["", "Any length"], ["600", "10+ minutes"], ["1800", "30+ minutes"]]),
      h("button", { type: "submit" }, "Apply")
    );
    filterForm.onsubmit = event => {
      event.preventDefault();
      const values = { ...query, ...Object.fromEntries(new FormData(filterForm)), ...fixed };
      delete values.page;
      go(`${location.pathname}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value))}`);
    };
    const params = { ...query, ...fixed, per_page: 24 };
    const nav = h("div");
    const list = section(ctx, title || (query.query ? `Results for “${query.query}”` : "Videos"), endpoint, params, data => nav.replaceChildren(pager({ ...query, ...fixed }, Boolean(data.next_page), location.pathname)));
    ctx.view.append(filterForm, list, nav);
  }

  function reportLink(id, title) {
    id = id || "";
    title = title || "Unknown video";
    const pageUrl = location.href;
    const contactEmail = config.contactEmail || "support.pornigo@gmail.com";
    const subject = `Pornigo content report - video ${id}`;
    const body = `Please review this video.\n\nVideo ID: ${id}\nTitle: ${title}\nPage: ${pageUrl}\n\nReason for report:\n`;
    return h("a", { href: `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` }, "Report this video");
  }

  async function watch(ctx, id) {
    if (!current(ctx)) return;
    const record = window.__PORNIGO_BOOTSTRAP__?.video || {};
    const title = record.title || "Video";
    document.title = `${title} | Pornigo`;
    ctx.view.append(homeButton(), h("h1", {}, title), h("p", { class: "mu" }, "Checking whether this video is still available…"));
    try {
      const status = await api(`/videos/${id}/status`, {}, ctx.signal);
      if (!current(ctx)) return;
      if (status?.active !== true) throw new Error("This video is currently unavailable at its source.");

      const play = h("button", { type: "button", class: "primary" }, "Play video");
      const playerHint = h("p", { class: "mu", "aria-live": "polite" }, "The official player will open here after you press Play.");
      const playerBox = h("div", {
        class: "player-frame",
        style: "width:100%;aspect-ratio:16/9;background:#000;overflow:hidden"
      });
      const loadPlayer = async () => {
        if (!current(ctx) || play.disabled || playerBox.childElementCount) return;
        play.disabled = true;
        play.textContent = "Preparing player…";
        playerHint.textContent = "Requesting a secure player link…";
        try {
          const embed = await api(`/videos/${id}/embed`, {}, ctx.signal);
          if (!current(ctx)) return;
          const playerUrl = safePlayerUrl(embed?.player_url, id);
          if (!playerUrl) throw new Error("The provider did not return a valid player link.");
          const frame = h("iframe", {
            src: playerUrl,
            title,
            loading: "eager",
            allow: "autoplay; fullscreen; encrypted-media; picture-in-picture",
            allowfullscreen: true,
            referrerpolicy: "strict-origin-when-cross-origin",
            sandbox: "allow-scripts allow-same-origin allow-forms allow-presentation",
            style: "display:block;width:100%;height:100%;min-height:180px;border:0;background:#000"
          });
          playerBox.replaceChildren(frame);
          play.remove();
          playerHint.textContent = "The source player may show its own advertisements. Pop-up windows and top-level navigation are restricted.";
        } catch (error) {
          if (!current(ctx) || error.name === "AbortError") return;
          playerHint.textContent = error.message || "The official player could not be loaded.";
          play.disabled = false;
          play.textContent = "Try again";
        }
      };
      play.addEventListener("click", loadPlayer);
      ctx.view.replaceChildren(
        homeButton(),
        h("h1", {}, title),
        h("p", { class: "mu" }, [record.duration || "", record.studio?.name || ""].filter(Boolean).join(" · ")),
        play,
        playerHint,
        playerBox,
        reportLink(id, title)
      );
    } catch (error) {
      if (!current(ctx) || error.name === "AbortError") return;
      ctx.view.replaceChildren(
        homeButton(),
        h("h1", {}, title),
        h("p", { class: "mu" }, error.message || "This video could not be verified and will not be played."),
        reportLink(id, title)
      );
    }
  }

  const profileFields = [
    ["aliases", "Aliases"], ["age", "Age"], ["birthplace", "Birthplace"], ["ethnicity", "Ethnicity"],
    ["hair", "Hair"], ["eyes", "Eyes"], ["height", "Height"], ["weight", "Weight"],
    ["measurements", "Measurements"], ["natural", "Natural"], ["enhanced", "Enhanced"],
    ["tattoos", "Tattoos"], ["piercings", "Piercings"], ["career_years", "Career"],
    ["career_start", "Career started"], ["career_end", "Career ended"]
  ];
  function displayValue(value) {
    if (Array.isArray(value)) return value.filter(x => ["string", "number"].includes(typeof x)).join(", ");
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "string" || typeof value === "number") return String(value);
    return "";
  }
  async function performerProfile(ctx, slugValue) {
    try {
      const profile = await api(`/performers/${slugValue}`, {}, ctx.signal);
      if (!current(ctx)) return;
      const name = profile.name || slugValue.replace(/-/g, " ");
      const photo = safeMedia(profile.image || profile.photo);
      const details = profileFields.map(([key, label]) => {
        const value = displayValue(profile[key]);
        return value ? h("p", {}, h("b", {}, `${label}: `), value) : null;
      }).filter(Boolean);
      const links = [];
      if (profile.links && typeof profile.links === "object" && !Array.isArray(profile.links)) {
        for (const [label, raw] of Object.entries(profile.links)) {
          const candidate = typeof raw === "string" ? raw : raw?.url;
          try {
            const u = new URL(candidate);
            if (u.protocol === "https:") links.push(h("a", { href: u.href, target: "_blank", rel: "noopener noreferrer nofollow" }, label));
          } catch {}
        }
      }
      const head = h("section", { class: "performer-profile" },
        photo ? h("img", { class: "profile", src: photo, alt: name, loading: "lazy" }) : null,
        h("h1", {}, name), typeof profile.bio === "string" ? h("p", {}, profile.bio) : null,
        details.length ? h("div", { class: "profile-details" }, details) : null,
        links.length ? h("div", { class: "chips" }, links) : null
      );
      if (current(ctx)) ctx.view.prepend(head);
    } catch (error) {
      if (current(ctx) && error.name !== "AbortError") ctx.view.prepend(h("p", { class: "mu" }, "Performer details are temporarily unavailable."));
    }
  }

  async function taxonomyPage(ctx, type, query) {
    const data = await api("/catalogue/taxonomy", { type, page: query.page || 1, per_page: 100, query: query.query }, ctx.signal);
    if (!current(ctx)) return;
    ctx.view.append(h("h1", {}, type[0].toUpperCase() + type.slice(1)), data.results?.length ? taxonomyLinks(type, data.results) : h("p", { class: "mu" }, "Nothing found."), pager(query, Boolean(data.next_page)));
  }

  async function storesPage(ctx) {
    const response = await fetch("/catalog.json", { signal: ctx.signal });
    if (!response.ok) throw new Error("Store catalogue could not be loaded.");
    const data = await response.json();
    if (!current(ctx)) return;
    const link = (url, label) => {
      try { const u = new URL(url); return u.protocol === "https:" ? h("a", { href: u.href, target: "_blank", rel: "sponsored nofollow noopener" }, label) : null; }
      catch { return null; }
    };
    ctx.view.append(h("h1", {}, "Stores and products"), h("p", { class: "mu" }, "Pornigo may earn a commission on purchases made through affiliate links."),
      data.stores?.length ? h("div", { class: "grid" }, data.stores.map(store => h("div", {}, h("b", {}, store.name), h("p", {}, store.region || ""), store.affiliate ? link(store.url, "Visit store") : null))) : h("p", {}, "No partner stores are listed yet."),
      h("div", { class: "grid" }, (data.products || []).map(product => h("div", { class: "card" }, h("b", {}, product.name), h("p", {}, `${product.price || ""} ${product.currency || ""}, ${product.merchant || ""}, checked ${product.updated || ""}`), link(product.url, "View at store")))));
  }

  const pages = {
    terms: ["Terms of use", "Draft, needs legal review. This site is intended for adults aged 18 or older. Content involving minors or non-consensual material is prohibited."],
    privacy: ["Privacy", "Draft, needs legal review. Your age confirmation is saved in this browser. Thumbnails, players and fonts load from third parties, which may receive your IP address or set cookies."],
    removal: ["Content removal", "To report a video or request removal, include its page address and explain the reason."]
  };

  async function route() {
    if (routeController) routeController.abort();
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    routeController = new AbortController();
    const ctx = { version: ++routeVersion, signal: routeController.signal, view: h("div") };
    root.replaceChildren(ctx.view);
    document.getElementById("sug").replaceChildren();
    document.title = "Pornigo";
    window.scrollTo(0, 0);
    const [, page, arg] = location.pathname.split("/");
    const query = Object.fromEntries(new URLSearchParams(location.search));
    const fail = error => { if (current(ctx) && error.name !== "AbortError") ctx.view.append(h("p", { class: "mu" }, error.message)); };

    try {
      if (!page) {
        ctx.view.append(h("h1", {}, "Discover more. Explore freely."),
          section(ctx, "Trending this week", "/videos/trending", { per_page: 8 }),
          section(ctx, "Most popular", "/search", { sort: "popular", per_page: 8 }),
          section(ctx, "Recently added", "/catalogue/videos", { sort: "newest", per_page: 8 }),
          section(ctx, "Something new", "/videos/random", { count: 8 }));
      } else if (page === "new") {
        searchPage(ctx, { sort: "newest", ...query }, {}, "New Videos", "/catalogue/videos");
      } else if (page === "search") searchPage(ctx, query, {}, null, "/search");
      else if (page === "video") {
        const id = (arg || "").match(/^\d{1,12}/)?.[0];
        if (!id) throw new Error("Invalid video address.");
        await watch(ctx, id);
      } else if (["category", "tag", "studio", "performer"].includes(page) && arg) {
        const key = { category: "categories", tag: "tags", studio: "studios", performer: "performers" }[page];
        searchPage(ctx, query, { [key]: arg }, arg.replace(/-/g, " "), "/search");
        if (page === "performer") performerProfile(ctx, arg);
      } else if (["categories", "tags", "performers", "studios"].includes(page)) {
        await taxonomyPage(ctx, page, query);
      } else if (page === "stores") await storesPage(ctx);
      else if (pages[page]) {
        ctx.view.append(h("h1", {}, pages[page][0]), h("p", {}, pages[page][1]));
        if (page === "removal") {
          if (config.contactEmail) {
            const videoId = query.video || "";
            const body = `Please review this content.\n\nVideo ID: ${videoId}\nPage: ${location.origin}/video/${videoId}\n\nReason for request:\n`;
            ctx.view.append(h("p", {}, h("a", { href: `mailto:${config.contactEmail}?subject=${encodeURIComponent(`Pornigo removal request ${videoId}`)}&body=${encodeURIComponent(body)}` }, `Contact ${config.contactEmail}`)));
          } else ctx.view.append(h("p", { class: "mu" }, "Contact email is not configured yet."));
        }
      } else ctx.view.append(h("h1", {}, "Page not found"));
      if (current(ctx) && page !== "video") {
        const heading = ctx.view.querySelector("h1,h2");
        if (heading) document.title = `${heading.textContent} | Pornigo`;
      }
    } catch (error) { fail(error); }
  }

  function go(url) {
    const target = new URL(url, location.href);
    if (target.origin === location.origin && target.pathname.startsWith("/video/")) {
      history.pushState({ pornigoHomeReturn: true }, "", "/");
      history.pushState({ pornigoVideoRoute: true }, "", target.pathname + target.search + target.hash);
    } else {
      history.pushState({ pornigoRoute: true }, "", target.pathname + target.search + target.hash);
    }
    route();
  }
  function ensureHomeReturnForDirectVideo() {
    if (location.pathname.startsWith("/video/") && !history.state?.pornigoVideoRoute) {
      const videoUrl = location.pathname + location.search + location.hash;
      history.replaceState({ pornigoHomeReturn: true }, "", "/");
      history.pushState({ pornigoVideoRoute: true }, "", videoUrl);
    }
  }
  addEventListener("popstate", event => {
    // If a player child-frame traversal reaches the top document, skip the
    // remaining player history and return to the site's home page.
    if (location.pathname.startsWith("/video/") && event.state?.pornigoVideoRoute) {
      location.replace("/");
      return;
    }
    route();
  });
  addEventListener("click", event => {
    const link = event.target.closest("a");
    if (link && !link.target && link.origin === location.origin && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault(); go(link.href);
    }
  });
  document.getElementById("sf").onsubmit = event => {
    event.preventDefault();
    const query = document.querySelector("#sf input").value.trim();
    go(query ? `/search?${new URLSearchParams({ query })}` : "/search");
  };

  const gate = document.getElementById("gate");
  const start = () => { gate.hidden = true; ensureHomeReturnForDirectVideo(); route(); };
  let ageConfirmed = false;
  try { ageConfirmed = localStorage.getItem("pornigo-age") === "1"; } catch {}
  if (ageConfirmed) start(); else gate.hidden = false;
  document.getElementById("enter").onclick = () => { try { localStorage.setItem("pornigo-age", "1"); } catch {} start(); };

  document.querySelector("#sf input").oninput = event => {
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    const value = event.target.value.trim();
    const box = document.getElementById("sug");
    if (value.length < 2) { box.replaceChildren(); return; }
    suggestionTimer = setTimeout(async () => {
      const controller = new AbortController();
      suggestionController = controller;
      try {
        const data = await api("/suggest", { q: value }, controller.signal);
        if (controller.signal.aborted || event.target.value.trim() !== value) return;
        const kinds = { performers: "performer", categories: "category", tags: "tag" };
        const items = Object.entries(kinds).flatMap(([key, page]) => (data[key] || data.results?.[key] || []).map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name} (${page})`)));
        box.replaceChildren(...items);
      } catch (error) {
        if (error.name !== "AbortError") box.replaceChildren();
      }
    }, 250);
  };
})();
