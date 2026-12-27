(() => {
  // Remove common campaign/click identifiers before SPA routing so they never
  // leak into filters, pagination URLs, or persisted browser history.
  const trackingParameter = /^(?:utm_[a-z0-9_]+|fbclid|gclid|dclid|gclsrc|gbraid|wbraid|msclkid|ttclid|twclid|yclid|igshid|mc_cid|mc_eid|vero_id|_ga|_gl)$/i;
  const initialUrl = new URL(location.href);
  let removedTracking = false;
  for (const key of [...initialUrl.searchParams.keys()]) {
    if (trackingParameter.test(key)) {
      initialUrl.searchParams.delete(key);
      removedTracking = true;
    }
  }
  if (removedTracking) {
    history.replaceState(history.state, "", initialUrl.pathname + initialUrl.search + initialUrl.hash);
  }

  const root = document.getElementById("app");
  const config = window.__PORNIGO_CONFIG__ || {};
  let routeVersion = 0;
  let routeController = null;
  let suggestionTimer = null;
  let suggestionController = null;
  let pendingScrollRestoreY = null;
  let scrollSaveFrame = 0;
  let searchFocusGuardActive = false;
  let suppressSearchPopstate = false;
  let skipSearchGuardBlur = false;
  let searchViewportBaseline = null;
  let searchKeyboardWasOpen = false;
  try { history.scrollRestoration = "manual"; } catch {}
  addEventListener("scroll", () => {
    if (pendingScrollRestoreY != null || scrollSaveFrame) return;
    scrollSaveFrame = requestAnimationFrame(() => {
      scrollSaveFrame = 0;
      if (pendingScrollRestoreY != null) return;
      const state = history.state || {};
      if (state.pornigoRoute) history.replaceState({ ...state, scrollY: window.scrollY }, "", location.href);
    });
  }, { passive: true });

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
  const UI_COPY = {"en":{"gateEyebrow":"AGE-RESTRICTED CONTENT","gateTitle":"Are you 18 or older?","gateCopy":"This website contains age-restricted adult content. You must be at least 18 years old, or the age of majority where you live, and accessing this content must be legal in your location.","gateEnter":"I am 18 or older — Enter","gateExit":"I am under 18 — Exit","termsLink":"Terms","privacyLink":"Privacy","savedLink":"Saved","navVideos":"Videos","navNew":"New Videos","navTrending":"Trending","navMostClicked":"Most Clicked","navCategories":"Categories","navTags":"Tags","navPerformers":"Performers","navStudios":"Studios","navStores":"Stores","searchPlaceholder":"Search videos","searchButton":"Search","heroTitle":"Find scenes. Follow the source.","heroCopy":"Search releases, studios, performers and tags in one discovery space. Every watch link opens at its original source.","recentTitle":"Recently indexed","trendingTitle":"Trending this week","mostClickedTitle":"Most clicked from Pornigo","studioTitle":"Latest studio releases","moviesTitle":"Full-length movies","latest":"LATEST ADDITIONS","studios":"STUDIOS","performers":"PERFORMERS","savedTitle":"Saved videos","savedCopy":"Your saved videos are stored on this device. No account is needed.","noSaved":"You have not saved any videos yet.","browseVideos":"Browse videos","trendingCopy":"Ranked using Pornigo referrals from the last 7 days. Recent additions fill the list while activity builds.","mostClickedCopy":"Ranked by real clicks from Pornigo to original source pages.","noClicks":"This collection is growing. Explore the newest additions while more picks are gathered.","popularity":"Popularity"}};


  // Keep all public interface copy fixed to its English baseline.
  const formatLocale = "en";
  const copyText = key => UI_COPY[formatLocale]?.[key] || UI_COPY.en[key] || key;
  const EXTRA_UI_COPY = { en: { retry:"Retry", trendingFallback:"Trending is being prepared. Here are the latest additions instead.", interests:"Based on your interests" } };
  const extraCopy = key => EXTRA_UI_COPY[formatLocale]?.[key] || EXTRA_UI_COPY.en[key] || key;
  const TAG_EXPAND_TEXT = { en:["View more","View less"] };
  const RUNTIME_TEXT = Object.freeze({"en":{"matchingVideosLoaded":"{count} matching videos loaded","viewAll":"View all","availableToWatchOn":"Available to watch on:","visitOriginalSource":"Visit original source ↗","similarVideos":"Similar videos","moreFrom":"More from {name}","moreIn":"More in {name}","viewMore":"View more","studio":"Studio:","performers":"Performers","tags":"Tags","partnerStores":"Partner stores","metadataAttribution":"Metadata provided by Perverzija DB. The video is not hosted by Pornigo."}});
  const runtimeText = key => RUNTIME_TEXT[formatLocale]?.[key] || RUNTIME_TEXT.en[key] || key;
  const tagExpandText = expanded => (TAG_EXPAND_TEXT[formatLocale] || TAG_EXPAND_TEXT.en)[expanded ? 1 : 0];
  const SAVED_KEY = "pornigo-saved-videos-v1";
  function readSavedVideos() {
    try { const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(parsed) ? parsed.filter(item => item && /^\d{1,12}$/.test(String(item.id || "").replace(/^pvdb-/, ""))).slice(-300) : []; } catch { return []; }
  }
  function updateSavedCount() { const counter = document.getElementById("saved-count"); if (counter) counter.textContent = String(readSavedVideos().length); }
  function toggleSavedVideo(item) {
    const id = String(item?.id || "").replace(/^pvdb-/, ""); if (!/^\d{1,12}$/.test(id)) return false;
    const saved = readSavedVideos(); const existing = saved.findIndex(video => String(video.id).replace(/^pvdb-/, "") === id);
    if (existing >= 0) saved.splice(existing, 1); else saved.push({ id, title:String(item.title || "Untitled video").slice(0,500), description:String(item.description || "").slice(0,1200), thumbnail:item.thumbnail || null, duration:item.duration || "", duration_seconds:item.duration_seconds ?? null, source_site:item.source_site || "", views:Number.isSafeInteger(Number(item.views)) && item.views != null ? Number(item.views) : null, studio:item.studio || null, network:item.network || null, performers:Array.isArray(item.performers) ? item.performers : [], tags:Array.isArray(item.tags) ? item.tags : [], tag_slugs:Array.isArray(item.tag_slugs) ? item.tag_slugs : [], last_updated:item.last_updated || "", published_at:item.published_at || "" });
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(saved.slice(-300))); } catch {}
    updateSavedCount(); return true;
  }
  function saveVideoButton(item, className = "card-save") {
    const saved = readSavedVideos().some(video => String(video.id).replace(/^pvdb-/, "") === String(item.id || "").replace(/^pvdb-/, ""));
    const button = h("button", { type:"button", class:className, "aria-label":saved ? "Remove from saved videos" : "Save video", "aria-pressed":String(saved), title:saved ? "Remove from saved videos" : "Save video" }, saved ? "♥" : "♡");
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); if (!toggleSavedVideo(item)) return; const next = button.getAttribute("aria-pressed") !== "true"; button.setAttribute("aria-pressed", String(next)); button.setAttribute("aria-label", next ? "Remove from saved videos" : "Save video"); button.title = next ? "Remove from saved videos" : "Save video"; button.textContent = next ? "♥" : "♡"; });
    return button;
  }
  function compactCount(value) {
    const count = Number(value);
    if (!Number.isFinite(count) || count < 0) return "0";
    if (count < 1000) return Math.floor(count).toLocaleString();
    const unit = count >= 1000000 ? 1000000 : 1000;
    const suffix = unit === 1000000 ? "M" : "K";
    return (Math.round((count / unit) * 10) / 10).toFixed(1).replace(/\\.0$/, "") + suffix;
  }
  function sourceViewsElement(item, detail = false) {
    const rawViews = item?.views;
    if (rawViews === null || rawViews === undefined || rawViews === "") return null;
    const views = Number(rawViews);
    if (!Number.isSafeInteger(views) || views < 0) return null;
    const label = "Source-reported views from the original provider";
    return h("span", { class:detail ? "detail-popularity" : "card-popularity", title:`${label} (${views.toLocaleString()})`, "aria-label":`${views.toLocaleString()} source-reported views` }, h("span", { "aria-hidden":"true" }, "◉"), h("strong", {}, compactCount(views)), h("span", { class:"pop-label" }, "Views"));
  }
  function trackOutboundClick(scene) {
    const payload = JSON.stringify({ video_id:scene?.id });
    try { if (navigator.sendBeacon && navigator.sendBeacon("/api/outbound-click", new Blob([payload], { type:"application/json" }))) return; } catch {}
    fetch("/api/outbound-click", { method:"POST", credentials:"same-origin", keepalive:true, headers:{"content-type":"application/json"}, body:payload }).catch(() => {});
  }
  function renderSavedPage(ctx) {
    const saved = readSavedVideos(); ctx.view.append(h("h1", {}, copyText("savedTitle")), h("p", { class:"mu" }, copyText("savedCopy")));
    if (!saved.length) { ctx.view.append(h("div", { class:"saved-empty" }, copyText("noSaved"), " ", h("a", { href:"/search" }, copyText("browseVideos")))); return; }
    const grid = h("div", { class:"grid" });
    const normalized = saved.map(item => ({ ...item, id:"pvdb-" + String(item.id).replace(/^pvdb-/,"") }));
    grid.replaceChildren(...normalized.map(card));
    ctx.view.append(grid);

  }
  async function renderDiscoveryPage(ctx, title, endpoint, description, emptyMessage) {
    const query = endpoint === "/videos/trending" ? { period:"7d", per_page:36 } : { per_page:36 };
    const data = await api(endpoint, query, ctx.signal); if (!current(ctx)) return;
    ctx.view.append(h("h1", {}, title), h("p", { class:"mu" }, description));
    const items = Array.isArray(data.results) ? data.results : [];
    if (!items.length) ctx.view.append(h("div", { class:"saved-empty" }, emptyMessage)); else { const grid = h("div", { class:"grid" }); renderVideoResults(grid, { ...data, results:items }, ctx); ctx.view.append(grid); }
  }
  const slug = value => String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const safeMedia = value => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && (u.hostname === "perverzija.com" || u.hostname.endsWith(".perverzija.com") || u.hostname === "kickass.com" || u.hostname.endsWith(".kickass.com")) && !u.username && !u.password && !u.port ? u.href : null;
    } catch { return null; }
  };
  const safeSourceUrl = value => {
    try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && !u.port ? u.href : null; }
    catch { return null; }
  };
  const INTEREST_KEY = "pornigo-interest-history-v1";
  function readCategoryInterests() {
    try {
      const now = Date.now();
      const items = JSON.parse(localStorage.getItem(INTEREST_KEY) || "[]");
      return Array.isArray(items) ? items.filter(x => x && /^[a-z0-9-]{1,100}$/.test(x.slug) && Number(x.expires) > now).slice(0, 12) : [];
    } catch { return []; }
  }
  function rememberCategoryInterest(slugValue) {
    if (!slugValue || !/^[a-z0-9-]{1,100}$/.test(slugValue)) return;
    const items = readCategoryInterests().filter(x => x.slug !== slugValue);
    items.unshift({ slug: slugValue, expires: Date.now() + 30 * 24 * 60 * 60 * 1000 });
    try { localStorage.setItem(INTEREST_KEY, JSON.stringify(items.slice(0, 12))); } catch {}
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[href^="/video/"]');
    if (!link) return;
    const category = activeCategoryContext();
    if (category) rememberCategoryInterest(category);
  }, true);
  function personalizedCategorySection(ctx) {
    const interest = readCategoryInterests()[0];
    if (!interest) return null;
    return section(ctx, extraCopy("interests"),
      "/catalogue/categories/" + interest.slug + "/videos", { per_page: 8 }, null, "/category/" + interest.slug);
  }

  const activeCategoryContext = () => {
    const fromQuery = new URLSearchParams(location.search).get("from_category");
    const fromPath = location.pathname.match(/^\/category\/([a-z0-9-]{1,100})\/?$/i)?.[1];
    const value = fromQuery || fromPath;
    return value && /^[a-z0-9-]{1,100}$/i.test(value) ? value.toLowerCase() : null;
  };
  const current = ctx => ctx.version === routeVersion && !ctx.signal.aborted && ctx.view.isConnected;

  const adCache = new Map();
  async function getAds(placement) {
    if (!adCache.has(placement)) adCache.set(placement, api("/ads", { placement }).catch(() => ({ ads: [] })));
    return adCache.get(placement);
  }
  function recordAdEvent(ad, placement, eventType) {
    const body = JSON.stringify({ event_token: ad.event_token, event_type: eventType });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/ad-events", new Blob([body], { type: "application/json" }))) return;
    } catch {}
    fetch("/api/ad-events", { method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "content-type": "application/json" }, body }).catch(() => {});
  }
  function adSlot(placement, ctx) {
    const topBanner = placement === "home_top";
    const slot = h("div", {
      class: topBanner ? "ad-slot ad-slot-top ad-slot-empty" : "ad-slot",
      "aria-label": "Advertisement",
      "data-placement": placement
    });
    const keepTopSpace = () => {
      if (!topBanner) slot.remove();
      else { slot.replaceChildren(); slot.classList.add("ad-slot-empty"); }
    };
    getAds(placement).then(data => {
      if (!current(ctx) || !slot.isConnected) return;
      const ad = (data.ads || []).find(item => item.format === "banner" && item.image_url && item.target_url);
      if (!ad) { keepTopSpace(); return; }
      const image = h("img", { src: ad.image_url, alt: ad.name, loading: "lazy", decoding: "async" });
      const link = h("a", { class: "ad-banner", href: ad.target_url, target: "_blank",
        rel: "sponsored nofollow noopener", "aria-label": `Sponsored: ${ad.name}`,
        onClick: () => recordAdEvent(ad, placement, "click") },
        image, h("span", { class: "ad-banner-label" }, "Advertisement"));
      const impression = () => recordAdEvent(ad, placement, "impression");
      if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
          if (entries.some(entry => entry.isIntersecting)) { impression(); observer.disconnect(); }
        }, { threshold: 0.25 });
        observer.observe(slot);
      } else impression();
      image.addEventListener("error", keepTopSpace, { once: true });
      slot.classList.remove("ad-slot-empty");
      slot.replaceChildren(link);
    }).catch(keepTopSpace);
    return slot;
  }
  async function showPreRoll(source, scene = null) {
    let ad = null;
    try {
      const data = await getAds("preroll");
      ad = (data.ads || []).find(item => item.format === "video" && item.media_url && item.target_url);
    } catch {}
    if (!ad) { trackOutboundClick(scene); location.assign(source); return; }

    const overlay = h("div", { class: "preroll-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Advertisement before source video" });
    const close = h("button", { class: "preroll-close", type: "button" }, "Return to Pornigo");
    const video = h("video", { class: "preroll-video", src: ad.media_url, controls: true, playsinline: true, preload: "auto" });
    const countdown = h("p", { class: "preroll-countdown", role: "status" }, `You can skip this ad after ${ad.skip_after_seconds} seconds.`);
    const skip = h("button", { type: "button", disabled: true }, `Skip in ${ad.skip_after_seconds}s`);
    const continueButton = h("button", { type: "button", hidden: true }, "Continue to video");
    const sponsor = h("a", { href: ad.target_url, target: "_blank", rel: "sponsored nofollow noopener",
      onClick: () => recordAdEvent(ad, "preroll", "click") }, "Visit advertiser");
    let impressionRecorded = false;
    let finished = false;
    const revealContinue = eventType => {
      if (finished) return;
      finished = true;
      video.pause();
      skip.hidden = true;
      continueButton.hidden = false;
      countdown.textContent = eventType === "skip" ? "Advertisement skipped." :
        eventType === "error" ? "The advertisement could not be played." : "Advertisement completed.";
      if (eventType === "skip" || eventType === "complete") recordAdEvent(ad, "preroll", eventType);
    };
    video.muted = true;
    video.addEventListener("playing", () => {
      if (!impressionRecorded) { impressionRecorded = true; recordAdEvent(ad, "preroll", "impression"); }
    });
    video.addEventListener("timeupdate", () => {
      const remaining = Math.max(0, Math.ceil(ad.skip_after_seconds - video.currentTime));
      if (remaining > 0) skip.textContent = `Skip in ${remaining}s`;
      else {
        skip.disabled = false;
        skip.textContent = "Skip ad";
        countdown.textContent = "You can skip the advertisement now.";
      }
    });
    video.addEventListener("ended", () => revealContinue("complete"), { once: true });
    video.addEventListener("error", () => revealContinue("error"), { once: true });
    skip.addEventListener("click", () => {
      if (!skip.disabled && video.currentTime >= ad.skip_after_seconds) revealContinue("skip");
    });
    continueButton.addEventListener("click", () => {
      recordAdEvent(ad, "preroll", "continue");
      trackOutboundClick(scene);
      location.assign(source);
    });
    close.addEventListener("click", () => overlay.remove());
    overlay.append(h("div", { class: "preroll-panel" },
      h("div", { class: "preroll-heading" }, h("b", {}, "Sponsored video"), close),
      video, countdown, h("div", { class: "preroll-actions" }, skip, continueButton, sponsor),
      h("p", { class: "preroll-note" }, "The original video is hosted by the source site, not by Pornigo.")
    ));
    document.body.append(overlay);
    video.play().catch(() => { countdown.textContent = "Press play to view this advertisement."; });
  }

  async function api(path, query = {}, signal) {
    const url = new URL(`/api${path}`, location.origin);
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
    const response = await fetch(url, { signal, headers: { accept: "application/json" } });
    if (!response.ok) {
      let message = response.status === 404 ? "This item is no longer available." : response.status === 429 ? "Too many requests. Wait a minute and retry." : "The request could not be completed. Try again shortly.";
      try { const error = await response.json(); if (typeof error.error === "string" && error.error) message = error.error; } catch {}
      const failure = new Error(message);
      failure.status = response.status;
      throw failure;
    }
    return response.json();
  }

  function relativeDate(value) {
    if (!value) return "";
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
    const relative = new Intl.RelativeTimeFormat(formatLocale, { numeric: "auto" });
    if (days < 30) return relative.format(-days, "day");
    const months = Math.floor(days / 30);
    if (months < 12) return relative.format(-months, "month");
    const years = Math.floor(days / 365);
    return relative.format(-years, "year");
  }

  const card = item => {
    const preview = safeMedia(item.preview_url);
    const poster = safeMedia(item.thumbnail);
    const sourceType = item.source_link_type || "watch";
    const sourceName = item.source_site || (sourceType === "database" ? "Perverzija DB" : sourceType === "official" ? "Official site" : "Perverzija");
    const image = poster ? h("img", { src: poster, alt: item.title || "Original video cover", loading: "lazy", decoding: "async" }) : null;
    const media = h("div", { class: "th" }, image,
      preview ? h("video", { class: "card-preview", src: preview, muted: true, playsinline: true, preload: "metadata", loop: true }) : null,
      item.duration ? h("span", { class: "duration" }, item.duration) : null,
      h("span", { class: "preview-label" }, preview ? "PREVIEW" : "COVER"));
    const categoryContext = activeCategoryContext();
    const destination = "/video/" + String(item.id).replace(/^pvdb-/, "") + "-" + slug(item.title) + (categoryContext ? "?from_category=" + encodeURIComponent(categoryContext) : "");
    const link = h("a", { class: "card", href: destination, "aria-label": "Open Pornigo details: " + (item.title || "scene") },
      media, h("b", { class: "card-title" }, item.title || "Untitled"),
      item.description ? h("p", { class: "card-description" }, item.description) : null,
      h("div", { class: "card-meta" },
        h("span", { class: "card-source" }, item.source_site || sourceName),
        relativeDate(item.last_updated || item.published_at) ? h("time", { class: "card-date", datetime: item.last_updated || item.published_at }, relativeDate(item.last_updated || item.published_at)) : null),
      h("small", { class: "card-submeta" }, [item.studio?.name || item.network?.name || "", item.duration || ""].filter(Boolean).join(" · ")),
      sourceViewsElement(item));
    const shell = h("div", { class: "card-shell" }, link, saveVideoButton(item));
    if (image) image.addEventListener("error", () => shell.remove(), { once: true });
    if (preview) {
      const video = media.querySelector("video"); let previewTimer = null;
      const stopPreview = () => { clearTimeout(previewTimer); video.pause(); try { video.currentTime = 0; } catch {} };
      const startPreview = () => { clearTimeout(previewTimer); try { video.currentTime = 0; } catch {} video.play().catch(() => {}); previewTimer = setTimeout(stopPreview, 8000); };
      link.addEventListener("pointerenter", startPreview); link.addEventListener("pointerleave", stopPreview);
      link.addEventListener("focusin", startPreview); link.addEventListener("focusout", stopPreview);
    }
    return shell;
  };
  // Source previews are shown only when the provider supplies a validated preview URL.
  function renderVideoResults(box, data, ctx) {
    const items = Array.isArray(data?.results) ? data.results : [];
    if (!items.length) {
      box.replaceChildren(h("p", { class: "mu" },
        "No matching scenes were returned by the source. Try another search or filter."));
      return;
    }
    const cards = items.map(item => card(item));
    const content = [h("p", { class: "mu" }, runtimeText("matchingVideosLoaded").replace("{count}", new Intl.NumberFormat(formatLocale).format(items.length))), ...cards];
    if (items.length >= 8) content.splice(9, 0, adSlot("feed_inline", ctx));
    box.replaceChildren(...content);

  }

  function section(ctx, title, path, query = {}, onLoaded = null, viewAllHref = null) {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const el = h("section", {}, h("h2", {}, title), box);
    if (viewAllHref) el.append(h("a", { class: "section-more", href: viewAllHref }, runtimeText("viewAll")));
    const load = async () => {
      box.replaceChildren(h("p", { class: "mu" }, "Loading…"));
      try {
        const data = await api(path, query, ctx.signal);
        if (!current(ctx)) return;
        renderVideoResults(box, data, ctx);
        onLoaded?.(data, el);
        ctx.restoreScroll?.();
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, extraCopy("retry"));
        retry.onclick = load;
        box.replaceChildren(h("p", { class: "mu" }, path === "/videos/most-clicked" ? copyText("noClicks") : extraCopy("trendingFallback")), retry);
        ctx.restoreScroll?.();
      }
    };
    load();
    return el;
  }

  function relatedSection(ctx, title, query = {}, excludedId = null, sharedSeen = new Set(), viewAllHref = null, path = "/catalogue/videos") {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const more = viewAllHref ? h("a", { class: "related-more", href: viewAllHref, hidden: true }, runtimeText("viewMore")) : null;
    const el = h("section", { class: "related-section" }, h("h2", {}, title), box, more);
    let loading = false;
    const load = async () => {
      if (loading || !current(ctx)) return;
      loading = true;
      try {
        const data = await api(path, { ...query, page: 1, per_page: 9 }, ctx.signal);
        if (!current(ctx)) return;
        const results = Array.isArray(data.results) ? data.results : [];
        const fresh = results.filter(item => {
          const id = String(item.id || "");
          if (!id || id === String(excludedId || "") || sharedSeen.has(id)) return false;
          sharedSeen.add(id);
          return true;
        }).slice(0, 9);
        if (!fresh.length) { el.remove(); return; }
        box.replaceChildren(...fresh.map(card));

        if (more) more.hidden = !data.next_page;
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, "Retry");
        retry.addEventListener("click", load, { once: true });
        box.replaceChildren(h("p", { class: "mu" }, error.message), retry);
      } finally {
        loading = false;
      }
    };
    load();
    return el;
  }

  const taxonomyLinks = (kind, items = []) => {
    const page = { categories: "category", performers: "performer", studios: "studio", tags: "tag" }[kind];
    if (kind === "categories") {
      return h("div", { class: "category-grid" }, items.map((item, index) =>
        h("a", { class: `category-tile category-tone-${index % 6}`, href: `/${page}/${item.slug}` },
          h("span", { class: "category-index" }, String(index + 1).padStart(2, "0")),
          h("strong", {}, item.name),
          item.video_count ? h("small", {}, `${Number(item.video_count).toLocaleString()} scenes`) : h("small", {}, "Explore scenes")
        )
      ));
    }
    return h("div", { class: "chips" }, items.map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name}${item.video_count ? ` (${item.video_count})` : ""}`)));
  };

  function pager(query, pageInfo, path = location.pathname) {
    const page = Math.max(1, Math.min(50, Number(query.page || pageInfo?.page || 1)));
    const reportedPages = Number(pageInfo?.pages || 0);
    const pages = Math.max(page, Math.min(50, reportedPages || (pageInfo?.next_page ? page + 1 : page)));
    const hasNext = page < pages && (Boolean(pageInfo?.next_page) || page < reportedPages);
    if (page <= 1 && !hasNext) return null;
    const make = (n, label = String(n)) => {
      const values = { ...query, page: n };
      const url = `${path}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value !== "" && value != null))}`;
      return h("a", { href: url, ...(n === page ? { "aria-current": "page" } : {}) }, label);
    };
    const numberList = [...new Set([1, ...Array.from({ length: 5 }, (_, i) => page + i - 2).filter(n => n > 1 && n < pages), ...(pages > 1 ? [pages] : [])])].sort((a,b) => a-b);
    const numbers = h("div", { class: "pager-pages" });
    let previous = 0;
    for (const n of numberList) {
      if (previous && n - previous > 1) numbers.append(h("span", { class: "pager-ellipsis", "aria-hidden": "true" }, "…"));
      numbers.append(make(n));
      previous = n;
    }
    const nav = h("nav", { class: "pager", "aria-label": "Pagination" });
    if (page > 1) nav.append(make(page - 1, "Previous"));
    nav.append(numbers);
    if (hasNext) nav.append(make(page + 1, "Next"));
    return nav;
  }

  function searchPage(ctx, query, fixed = {}, title = null, endpoint = "/search") {
    const filterForm = h("form", { class: "filters" });
    const select = (name, label, options) => {
      const control = h("select", { name, "aria-label": label }, options.map(([value, text]) => h("option", { value }, text)));
      control.value = query[name] || options[0][0];
      return control;
    };
    filterForm.append(
      select("sort", "Sort", [["newest", "Recently added"], ["-release_date", "Latest release"], ["-duration", "Longest"], ["duration", "Shortest"]]),
      select("kind", "Type", [["", "All types"], ["scene", "Scenes"], ["movie", "Full movies"], ["vr", "VR"]]),
      select("min_duration", "Length", [["", "Any length"], ["600", "10+ minutes"], ["1800", "30+ minutes"]]),
      
    );
    const applyFilters = event => {
      event?.preventDefault();
      const values = { ...query, ...Object.fromEntries(new FormData(filterForm)), ...fixed };
      delete values.page;
      go(`${location.pathname}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value))}`);
    };
    filterForm.addEventListener("submit", applyFilters);
    // A selected length filter should show the shortest matching clips first.
    // That way 10+ and 30+ start at their respective duration thresholds.
    const lengthControl = filterForm.querySelector('select[name="min_duration"]');
    const sortControl = filterForm.querySelector('select[name="sort"]');
    lengthControl.addEventListener("change", () => {
      sortControl.value = lengthControl.value ? "duration" : (query.sort === "duration" ? "newest" : sortControl.value);
      applyFilters();
    });
    filterForm.querySelectorAll("select").forEach(control => {
      if (control.name !== "min_duration") control.addEventListener("change", () => applyFilters());
    });
    const params = { ...query, ...fixed, per_page: 36 };
    ctx.deferScrollRestore = true;
    const nav = h("div");
    const list = section(ctx, title || (query.query ? `Results for “${query.query}”` : "Videos"), endpoint, params, data => {
      const pageNav = pager({ ...query, ...fixed }, data, location.pathname);
      nav.replaceChildren();
      if (pageNav) nav.append(pageNav);
    });
    ctx.view.append(filterForm, list, nav);
  }

  const profileFields = [
    ["gender", "Gender"], ["aliases", "Also credited as"], ["scene_count", "Scenes indexed"],
    ["first_scene", "First indexed scene"], ["last_scene", "Latest indexed scene"],
    ["top_studios", "Top studios"], ["costars", "Frequent co-stars"], ["top_tags", "Top tags"]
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
    ctx.view.append(h("h1", {}, type[0].toUpperCase() + type.slice(1)), data.results?.length ? taxonomyLinks(type, data.results) : h("p", { class: "mu" }, "Nothing found."), pager(query, data));
  }


  async function sendListingFeedback(payload) {
    const response = await fetch("/api/feedback", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Your feedback could not be submitted.");
    return data;
  }

  function videoFeedbackPanel(videoId) {
    const panel = h("section", { class: "feedback-panel" },
      h("div", { class: "feedback-heading" },
        h("h2", {}, "Is this listing accurate?")
      )
    );
    const message = h("p", { class: "feedback-status", role: "status", "aria-live": "polite" });
    const actions = h("div", { class: "feedback-votes" });
    const accurate = h("button", { class: "feedback-vote", type: "button" }, "✓  Yes, accurate");
    const inaccurate = h("button", { class: "feedback-vote secondary", type: "button" }, "↗  Needs correction");
    const correctionForm = h("form", { class: "feedback-correction", hidden: true });
    const reason = h("select", { name: "reason", required: true },
      h("option", { value: "" }, "Choose what is incorrect"),
      h("option", { value: "wrong_title" }, "Incorrect title"),
      h("option", { value: "wrong_cover" }, "Incorrect or broken cover"),
      h("option", { value: "wrong_performer" }, "Incorrect performer"),
      h("option", { value: "wrong_category" }, "Incorrect category or tags"),
      h("option", { value: "broken_source" }, "Broken source link"),
      h("option", { value: "duplicate" }, "Duplicate listing"),
      h("option", { value: "other" }, "Something else")
    );
    const details = h("textarea", { name: "details", rows: "3", maxlength: "500", placeholder: "Optional details (up to 500 characters)" });
    const submit = h("button", { type: "submit" }, "Send correction");
    correctionForm.append(
      h("label", {}, "Correction", reason),
      h("label", {}, "Details (optional)", details),
      submit
    );
    const safety = h("a", { class: "feedback-safety-link", href: "/removal?video=" + encodeURIComponent(videoId) }, "Report safety or rights issue");
    async function send(payload, button) {
      button.disabled = true;
      accurate.disabled = true;
      inaccurate.disabled = true;
      message.textContent = "Sending securely…";
      try {
        await sendListingFeedback(payload);
        message.textContent = "Thank you. Your feedback has been sent privately for review.";
        correctionForm.hidden = true;
        safety.hidden = true;
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
        accurate.disabled = false;
        inaccurate.disabled = false;
      }
    }
    accurate.addEventListener("click", () => send({ video_id: videoId, feedback_type: "vote", vote: "accurate" }, accurate));
    inaccurate.addEventListener("click", () => {
      correctionForm.hidden = false;
      reason.focus();
      message.textContent = "Select what needs correcting.";
    });
    correctionForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!reason.value) { message.textContent = "Choose a correction category."; return; }
      send({ video_id: videoId, feedback_type: "correction", reason: reason.value, details: details.value }, submit);
    });
    actions.append(accurate, inaccurate);
    panel.append(actions, correctionForm, safety, message);
    return panel;
  }

  async function videoPage(ctx, rawId, query = {}) {
    const id = String(rawId || "").split("-")[0].replace(/^pvdb-/, "");
    if (!/^\d{1,12}$/.test(id)) throw new Error("Invalid video.");
    const scene = await api(`/scene/${id}`, {}, ctx.signal);
    if (!current(ctx)) return;
    const displayTitle = scene.title || "Untitled video";
    const poster = safeMedia(scene.thumbnail);
    const source = safeSourceUrl(scene.source_url);
    const sourceLabel = scene.source_site || "Original source";
    const posterContent = poster
      ? h("img", { class: "detail-poster", src: poster, alt: displayTitle || "Original video cover", loading: "eager" })
      : h("div", { class: "detail-poster detail-poster-empty" }, h("strong", {}, displayTitle || "Video"), h("span", {}, "Original cover unavailable"));
    const posterLink = source ? h("a", {
      class: "detail-poster-link",
      href: source,
      "aria-label": `Watch ${displayTitle || "video"} at ${sourceLabel}`
    }, posterContent, h("span", { class: "poster-play", "aria-hidden": "true" }, "▶")) : posterContent;
    if (source && posterLink instanceof HTMLElement) {
      posterLink.addEventListener("click", event => {
        if (event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { trackOutboundClick(scene); return; }
        event.preventDefault();
        showPreRoll(source, scene);
      });
      posterLink.addEventListener("auxclick", event => {
        if (event.button === 1) trackOutboundClick(scene);
      });
    }
    if (poster && posterLink instanceof HTMLElement) {
      posterContent.addEventListener("error", () => {
        posterLink.replaceChildren(h("div", { class: "detail-poster detail-poster-empty" }, "Original cover unavailable"));
      }, { once: true });
    }
    const player = h("section", { class: "detail-player" }, posterLink);
    const performers = Array.isArray(scene.performers) ? scene.performers : [];
    const tags = Array.isArray(scene.tags) ? scene.tags : [];
    const tagSlugs = Array.isArray(scene.tag_slugs) ? scene.tag_slugs : [];
    const tagLinks = tags.map((tag, i) => {
      const label = typeof tag === "string" ? tag : tag?.name;
      const tagSlug = typeof tag === "object" ? tag.slug : tagSlugs[i];
      return label && tagSlug ? h("a", { href: `/tag/${tagSlug}` }, label) : null;
    }).filter(Boolean);
    const performerLinks = performers.map(person => person?.name && person?.slug
      ? h("a", { href: `/performer/${person.slug}` }, person.name) : null).filter(Boolean);
    const studio = scene.studio?.name && scene.studio?.slug
      ? h("a", { href: `/studio/${scene.studio.slug}` }, scene.studio.name) : null;
    const detailTitleNode = h("h1", {}, displayTitle || "Untitled video");
    const detailDescriptionNode = scene.description
      ? h("p", { class: "detail-description" }, scene.description)
      : null;
    const detailInfo = h("section", { class: "detail-info" },
      detailTitleNode,
      detailDescriptionNode,
      saveVideoButton(scene, "detail-save"),
      sourceViewsElement(scene, true),
      h("div", { class: "detail-source" },
        h("span", {}, runtimeText("availableToWatchOn"), " ", sourceLabel, scene.published_at ? ` · ${scene.published_at}` : ""),
        source ? h("a", { class: "source-website-link", href: source, rel: "nofollow noopener", onClick: event => { event.preventDefault(); showPreRoll(source, scene); } }, runtimeText("visitOriginalSource")) : null
      ),
      adSlot("detail_sidebar", ctx),
      studio ? h("div", { class: "detail-block" }, h("b", {}, runtimeText("studio")), h("div", { class: "chips" }, studio)) : null,
      performerLinks.length ? h("div", { class: "detail-block" }, h("b", {}, runtimeText("performers")), h("div", { class: "chips" }, performerLinks)) : null,
      tagLinks.length ? (() => {
        const tagList = h("div", { class: "chips detail-tag-list" }, tagLinks);
        const expand = h("button", { type: "button", class: "tag-expand", hidden: true }, tagExpandText(false));
        expand.addEventListener("click", () => {
          const expanded = tagList.classList.toggle("is-expanded");
          expand.textContent = tagExpandText(expanded);
        });
        requestAnimationFrame(() => { expand.hidden = tagList.scrollHeight <= tagList.clientHeight + 2; });
        return h("div", { class: "detail-block" }, h("b", {}, runtimeText("tags")), tagList, expand);
      })() : null,
      h("p", { class: "detail-attribution" }, runtimeText("metadataAttribution"))
    );
    ctx.view.append(h("div", { class: "video-detail" }, player, detailInfo));
    ctx.view.append(videoFeedbackPanel(id));
    ctx.view.append(adSlot("detail_related", ctx));
    const relatedSeen = new Set([String(scene.id)]);
    if (performers[0]?.slug) {
      ctx.view.append(relatedSection(ctx, runtimeText("moreFrom").replace("{name}", performers[0].name), { performers: performers[0].slug }, scene.id, relatedSeen, "/performer/" + performers[0].slug));
    } else if (scene.studio?.slug) {
      ctx.view.append(relatedSection(ctx, runtimeText("moreFrom").replace("{name}", scene.studio.name), { studios: scene.studio.slug }, scene.id, relatedSeen, "/studio/" + scene.studio.slug));
    }
    const categorySlug = String(query.from_category || "");
    if (/^[a-z0-9-]{1,100}$/i.test(categorySlug)) {
      const categoryName = categorySlug.split("-").map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
      ctx.view.append(relatedSection(ctx, runtimeText("moreIn").replace("{name}", categoryName), {}, scene.id, relatedSeen, "/category/" + categorySlug, "/catalogue/categories/" + categorySlug + "/videos"));
    } else {
      const primaryTag = tagSlugs[0];
      if (primaryTag) ctx.view.append(relatedSection(ctx, runtimeText("similarVideos"), {}, scene.id, relatedSeen, "/tag/" + primaryTag, "/catalogue/tags/" + primaryTag + "/videos"));
    }
    ctx.restoreScroll?.();
    try {
      const response = await fetch("/catalog.json", { signal: ctx.signal });
      if (response.ok && current(ctx)) {
        const stores = await response.json();
        const eligible = (stores.stores || []).filter(store => store?.affiliate && store?.url);
        ctx.view.append(h("section", { class: "detail-stores" },
          h("h2", {}, runtimeText("partnerStores")),
          eligible.length ? h("div", { class: "store-grid" }, eligible.map(store => {
            const url = safeSourceUrl(store.url);
            return h("div", { class: "store-card" }, h("b", {}, store.name), h("p", {}, store.region || "Available regions"), url ? h("a", { href: url, target: "_blank", rel: "sponsored nofollow noopener" }, "Visit store") : null);
          })) : h("p", { class: "mu" }, "No verified partner stores are available for this visitor's region yet.")
        ));
      }
    } catch {}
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
    impressum: {
      title: "Impressum",
      kicker: "PROVIDER INFORMATION",
      intro: "Provider identification and legal contact information for Pornigo.",
      notice: "This page is not complete until the legal operator name, geographic address and a working direct contact channel have been configured and checked. Do not treat this placeholder as satisfying Austrian provider-identification duties.",
      contactKey: "operatorEmail",
      contactTitle: "Direct contact",
      contactLabel: "Email the service operator",
      sections: [
        ["Service description", ["Pornigo is an adults-only discovery catalogue that indexes third-party scene metadata and directs visitors to independent source websites. Pornigo does not host or stream the listed video files."]],
        ["Editorial and legal responsibility", ["The responsible provider and any additional person legally responsible for editorial content must be identified here after the operating structure has been confirmed. No person's name or address is guessed or inserted into this page."]],
        ["Commercial and dispute information", ["Applicable trade, company, VAT, professional or supervisory information, where required, must be added after the legal operator and its place of establishment have been verified."]]
      ]
    },
    terms: {
      title: "Terms of Use",
      kicker: "SERVICE RULES",
      intro: "Pornigo is an adults-only discovery catalogue. It organises scene metadata and directs visitors to independent third-party source websites; Pornigo does not upload, download, host or stream the listed video files.",
      notice: "This is a pre-launch draft, not the final contract. The operator legal identity and geographic address, working contact channels, applicable-law details and final legal review must be completed before commercial operation. The age screen is a self-declaration prompt, not robust age verification. Mandatory rights cannot be excluded.",
      contactKey: "contactEmail",
      contactTitle: "General enquiries",
      contactLabel: "Contact Pornigo",
      sections: [
        ["Age and lawful access", ["You may use Pornigo only if you are at least 18 years old (or older where the law requires) and accessing this type of material is lawful where you are. The age screen is a basic access prompt, not identity or age verification."]],
        ["What Pornigo provides", ["Pornigo indexes descriptive information such as titles, source names, categories, tags, performers and cover images where supplied by the source. Video files are not uploaded, stored or streamed by Pornigo. Watch destinations are controlled by independent third parties and may change or become unavailable."]],
        ["Prohibited material and conduct", ["Pornigo does not permit material involving minors, non-consensual sexual activity, coercion, trafficking, exploitation, or other unlawful content. Do not use the service to facilitate abuse, evade access controls, interfere with the site, or access it unlawfully. Report suspected violations through the Content Removal page."]],
        ["Third-party websites and source accuracy", ["When you follow a source or advertiser link, you leave Pornigo. The destination website is independently operated and applies its own terms, privacy practices, age controls and availability rules. Pornigo does not control the underlying video, the source website or its availability. Metadata, tags, dates, performer names and cover images are supplied by third parties and may be incomplete, outdated or incorrectly classified. A listing is not an endorsement."]],
        ["Rights and removal requests", ["Names, metadata, photographs and other materials may belong to their respective rights holders or source providers. If you believe a listing infringes your rights or should not appear, use the Content Removal page and provide the Pornigo listing URL, the original source URL and a clear explanation."]],
        ["Advertising and partner links", ["Paid advertising must be clearly identified. Some partner-store links may be affiliate links; where an affiliate relationship applies, it will be disclosed near the link. Advertisers and partner stores operate independently. Pornigo does not guarantee third-party products, services, prices, availability or claims."]],
        ["Visitor feedback and reports", ["Visitors can submit private accuracy votes, catalogue corrections and safety or rights notices. Submissions are not published as public comments. Do not include intimate images, copies of identity documents, another person's sensitive personal data, threats, harassment, illegal material or spam. No file uploads are accepted. Reports are reviewed by authorised Pornigo administrators and may result in correction, restriction or removal of a listing."]],
        ["Availability and responsibility", ["Catalogue data can be incomplete, inaccurate, delayed or removed by a source. Pornigo is provided on an as-available basis. To the extent permitted by applicable law, Pornigo does not guarantee uninterrupted access or the accuracy of third-party metadata. Mandatory statutory rights remain unaffected."]],
        ["Applicable law and disputes", ["The service operator's place of establishment, governing-law clause and any competent court or out-of-court dispute arrangements must be completed once the legal operator is confirmed. Nothing in these terms removes mandatory consumer or statutory rights that apply to a visitor."]],
        ["Updates", ["These terms may be revised as the service develops. The date shown above indicates the current pre-launch draft; material changes will be reflected on this page."]]
      ]
    },
    privacy: {
      title: "Privacy",
      kicker: "DATA AND PRIVACY",
      intro: "This page describes the data flows identifiable in the current Pornigo pre-launch application, including age preferences, device-local saved videos and category-interest history, catalogue requests, outbound source referrals, advertising measurements and administrator security controls.",
      notice: "This is not yet a complete Article 13 GDPR notice. Before commercial launch, Pornigo must publish the controller legal name and address, verified contact channel, purpose-by-purpose legal bases, processor and international-transfer details, and actual retention periods. Those facts are not guessed here.",
      contactKey: "privacyEmail",
      contactTitle: "Privacy enquiries",
      contactLabel: "Contact the privacy mailbox",
      sections: [
        ["No visitor accounts or public comments", ["The public site currently has no visitor account registration, profile system, public comment feed or visitor video-upload form. Pornigo's catalogue is populated from an external metadata source. The site does provide private accuracy votes, correction submissions and safety or rights reports."]],
        ["Feedback, privacy requests and advertising enquiries", ["When a visitor submits an accuracy vote or correction, Pornigo stores the video identifier, feedback category, vote or reason, optional details, country code and timestamps in its D1 database. Safety and rights notices may also include the exact Pornigo listing URL, original source URL, reporter name and email address. Privacy requests include the request type, explanation, name and reply email. Advertising enquiries include the business or brand, contact name and email, requested placement, target countries, proposed dates, website or creative URL and campaign details. These submissions are visible only to authorised administrators and are not displayed publicly. The system does not accept image or file attachments. A keyed HMAC digest of the connecting IP is used temporarily to enforce an eight-submission-per-24-hour limit; those rate-limit digests are removed after the 24-hour window. Resolved or rejected records are scheduled for deletion 365 days after their last update; new or under-review records remain until a decision is recorded."]],
        ["Age and saved-video preferences", ["When you confirm that you are an adult, the browser stores the self-declaration flag pornigo-age. Saved video identifiers and limited public catalogue metadata are stored locally under pornigo-saved-videos-v1 so the Saved page can work without a visitor account. The browser also stores up to 12 recently opened category interests under pornigo-interest-history-v1; each entry expires after 30 days and is used only to show local recommendations. These values remain on that device until cleared by the visitor or browser, or until a category-interest entry expires. They are not sent as a visitor profile to Pornigo’s API. The age flag is not an age-verification credential."]],
        ["Technical request information and security", ["Requests pass through Cloudflare hosting, Worker and delivery infrastructure. Cloudflare may process the visitor IP address, requested URL, timestamps, browser/device headers and security signals to deliver and protect the service; its own log availability and retention depend on the Cloudflare services and account configuration and must be verified. To protect public catalogue endpoints from abuse, Pornigo temporarily derives a keyed HMAC digest of the connecting IP and stores request counts for one-minute windows in D1; the raw IP is not stored in that rate-limit table, and expired counters are scheduled for deletion after 24 hours. The provider budget table contains aggregate source-request counts and time windows, not visitor identifiers. Search terms and catalogue filters are sent by the Worker to the Perverzija DB API to retrieve matching metadata. The public application does not currently have visitor accounts or a user profile database."]],
        ["Catalogue images and external services", ["Cover images are requested from source-provider image hosts. The site also requests its web font from Google Fonts. Those third-party services may receive network information, including your IP address, when your browser requests their resources. When you open an external source or advertiser link, that destination processes the visit under its own privacy notice."]],
        ["Outbound source referral analytics", ["When a visitor chooses to continue from a Pornigo video detail page to an original source website, Pornigo records one outbound referral event. The event record contains the catalogue video identifier, source hostname, country code supplied by Cloudflare and timestamp. It does not contain a visitor name, email address, account identifier or raw IP address in the application event table. The D1 event history is scheduled for deletion after 365 days; per-video cumulative referral counters are retained for administrator reporting and to rank the Most Clicked and Trending collections. Public video cards and detail pages show only source-reported view counts where the catalogue provider actually supplies them; Pornigo referrals are not added to public view totals or displayed as public counters. The administrator's Video referral analytics reports actual Pornigo outbound clicks only, not the source-reported baseline."]],
        ["Advertising measurements", ["When a campaign is enabled, Pornigo records banner impressions and clicks, and pre-roll impressions, skips, completions and continuation. The D1 event record contains a campaign identifier, placement, event type, country code and timestamp. The application event record does not contain a visitor name, email address or visitor-account ID. Country targeting uses the country code made available to the Worker by Cloudflare; it is not based on a visitor profile. A banner image or video creative may be fetched directly from an advertiser-controlled HTTPS host, which can receive the visitor IP address and normal browser request data."]],
        ["Browser storage and administrator access", ["The public age prompt stores the value pornigo-age in local storage until the visitor clears it; it is not a verified age credential and is not sent to the catalogue API. The password-protected administrator area sets the __Host-pornigo-admin cookie with Secure, HttpOnly and SameSite=Strict attributes for an eight-hour session. Failed administrator login rate limiting uses a keyed HMAC digest of the connecting IP in D1 rather than storing the raw IP in that table. Those temporary digests are removed after the 24-hour security window by login-time and scheduled cleanup."]],
        ["Retention and your rights", ["The local age flag remains until cleared in your browser. The administrator session expires after eight hours. D1 advertising-event records are scheduled for deletion after 365 days. Resolved or rejected feedback and report records are scheduled for deletion 365 days after their last update; new or under-review reports remain until a decision is recorded. Temporary rate-limit digests are removed after 24 hours. Cloudflare infrastructure-log retention is separate from Pornigo's D1 retention and depends on the Cloudflare services and account configuration; its exact period must be confirmed before launch. Depending on applicable law, you may have rights to information, access, rectification, erasure, restriction, portability and objection. You may also complain to the Austrian Data Protection Authority (Datenschutzbehörde) where it is competent. The controller and a working privacy contact must be published before these requests can be handled reliably."]],
        ["Recipients and external services", ["The current application uses Cloudflare for Worker hosting, delivery and the D1 database; Perverzija DB as its external catalogue metadata source; Google Fonts for the Archivo font; third-party hosts for cover images; and independent source websites and advertisers when a visitor follows or loads their links or creatives. These providers act under their own privacy information and may process data in different countries. Before launch, the controller must verify each provider role, contract, location and any required transfer safeguards."]],
        ["Legal bases and purposes", ["The service needs a documented legal basis for each purpose, including delivering requested pages and catalogue searches, maintaining security and preventing abuse, operating the administrator area, and measuring advertising events. Non-essential cookies, tracking or behavioural advertising must not be introduced without the required prior consent and controls. The exact legal-basis mapping and any legitimate-interest assessment must be completed by the controller before commercial launch."]],
        ["Children and age assurance", ["Pornigo is intended only for adults. The current age gate is a local self-declaration and does not verify a person's age. It must not be represented as proof of age or as sufficient age assurance where stronger measures are required."]]
      ]
    },
    removal: {
      title: "Content Removal",
      kicker: "REPORT A LISTING",
      intro: "Use this page to notify Pornigo about a specific listing that may be illegal, non-consensual, exploitative, privacy-invasive, infringing or materially inaccurate. Pornigo is a metadata discovery index and does not host the underlying video files.",
      notice: "Use the secure form below to identify the exact Pornigo page and explain the concern. Do not send, download or re-upload suspected illegal sexual imagery as evidence. A Pornigo review can remove our listing or outbound link, but cannot delete a file hosted by another website. The form accepts text only and has no file-upload field.",
      contactKey: "removalEmail",
      contactTitle: "Removal and safety reports",
      contactLabel: "Prepare a removal request",
      sections: [
        ["Report categories and details", ["Select the closest reason: suspected illegal content; content involving a minor; non-consensual intimate imagery or sexual exploitation; trafficking or coercion; copyright or other intellectual-property infringement; privacy or personal-data concern; incorrect title, cover, performer or category; broken or misleading source link; or another specific issue. Include the exact Pornigo listing URL, the original source URL, and a sufficiently detailed explanation. For a rights claim, identify the right and explain your authority to act."]],
        ["Privacy and supporting information", ["Send only information reasonably needed to identify and assess the listing. Do not attach intimate images, copies of identity documents or other highly sensitive material in an initial email. If additional proof is genuinely required, an appropriate method can be discussed separately."]],
        ["Good-faith notice and review", ["Provide your name or organisation and a contact email so the report can be assessed and a decision communicated. By sending a notice, you should be able to confirm that you genuinely believe the information and allegations are accurate and complete. Pornigo will assess specific reports diligently and without arbitrary treatment, may request clarification, and may restrict or remove a listing where justified. A notice does not guarantee a particular outcome. Applicable statutory deadlines and response requirements prevail over any general estimate on this page."]],
        ["Decision, correction and appeal", ["Where the law requires it, Pornigo will provide a reason for a decision to restrict or remove a listing and information about available review or redress options. If you believe a decision is mistaken, reply to the decision notice with the listing URL and a concise explanation."]],
        ["Original source website", ["Because playback and video files are provided by third parties, you must also contact the original source website if your request concerns the underlying file. Removing a Pornigo listing does not remove a copy hosted elsewhere."]],
        ["Urgent safety concerns", ["For an immediate threat or suspected criminal content, contact the appropriate law-enforcement authority or competent reporting service. Do not download, repost or circulate the material as evidence."]]
      ]
    },
    advertise: {
      title: "Advertise with Us",
      kicker: "PARTNER WITH PORNIGO",
      intro: "Advertise to an adults-only discovery audience through clearly labelled placements across Pornigo. Campaigns are reviewed and configured manually by the site operator; there is no self-service advertiser account or automated ad-network integration at this stage.",
      notice: "The advertising programme is in pre-launch preparation. An enquiry is not an approval or booking. No audience-size, impression, click, conversion or revenue guarantee is made. Campaigns will not serve until a creative is reviewed and explicitly enabled.",
      contactKey: "advertiseEmail",
      contactTitle: "Advertising enquiries",
      contactLabel: "Contact the advertising team",
      sections: [
        ["Available placements", ["Site-wide top banner under the header; an in-feed banner between video cards; a banner in the video-detail sidebar; a banner above related videos; and a short pre-roll video shown before a visitor continues to an external source. All paid placements are labelled as advertising."]],
        ["Creative formats", ["Banner campaigns use a direct HTTPS image URL and an advertiser destination URL. Pre-roll campaigns use a direct HTTPS video-file URL and a destination URL; the skip threshold is configurable within the supported range. Creatives and destination links must be lawful, secure and suitable for an adults-only service."]],
        ["Targeting and reporting", ["Campaigns can be configured for selected country codes. The administrator dashboard reports available event counts such as impressions, clicks, pre-roll skips and completions for the supported placements. Reporting is not a promise of unique reach or conversion."]],
        ["Current technical limits", ["The current campaign manager supports direct banner and direct video-file creatives. VAST tags, third-party ad-network scripts and automated programmatic buying are not connected. Campaigns require manual configuration and activation by the site operator."]],
        ["Advertiser standards and restricted categories", ["Pornigo may reject, pause or remove ads that are illegal, deceptive, malware-bearing, infringing, exploitative, non-consensual or otherwise unsuitable. Creatives and landing pages must be lawful in each targeted country, respect age restrictions, and not contain material involving minors, coercion or trafficking. Advertisers are responsible for creative rights, claims, products, licences, landing pages and legal compliance. Pornigo may request proof of identity, business status or rights before approval."]],
        ["Disclosure and measurement", ["Each paid placement is labelled as advertising. Campaign reporting currently counts supported events and does not identify unique people or guarantee independent audience verification. Country selection is based on the country code available to the Worker, not a verified residence. Advertisers must not treat a campaign report as proof of a user's identity, interests or purchasing intent."]],
        ["Pricing, billing and campaign approval", ["Pricing, campaign dates, invoicing, payment terms, cancellation and any make-good arrangements must be agreed in writing before a campaign is activated. An enquiry or delivery of creative files does not create a booking. Do not send payment-card details or identity documents in an initial enquiry."]],
        ["How to enquire", ["Please include your brand or business name, the product or service category, preferred placement, target countries, campaign dates and a link to the proposed creative or landing page. Do not send payment details in an initial enquiry."]]
      ]
    }
  };

  function renderInfoPage(ctx, key, query = {}) {
    const page = pages[key];
    const article = h("article", { class: "legal-page" },
      h("div", { class: "legal-hero" },
        h("p", { class: "legal-kicker" }, page.kicker),
        h("h1", {}, page.title),
        h("p", { class: "legal-intro" }, page.intro),
        h("p", { class: "legal-updated" }, "Pre-launch information · Last updated 24 December 2026")
      ),
      h("aside", { class: "legal-note", role: "note" },
        h("strong", {}, "Important"),
        h("p", {}, page.notice)
      )
    );
    for (const [heading, paragraphs] of page.sections) {
      article.append(h("section", { class: "legal-section" },
        h("h2", {}, heading),
        ...paragraphs.map(paragraph => h("p", {}, paragraph))
      ));
    }
    if (key === "impressum") {
      const details = h("section", { class: "legal-contact impressum-details" },
        h("h2", {}, "Service provider"),
        h("dl", { class: "impressum-list" },
          h("dt", {}, "Legal name / company"),
          h("dd", {}, config.operatorName || "Not configured"),
          h("dt", {}, "Geographic business address"),
          h("dd", {}, config.operatorAddress || "Not configured"),
          h("dt", {}, "Email"),
          h("dd", {}, config.operatorEmail || "Not configured"),
          h("dt", {}, "Telephone (where provided)"),
          h("dd", {}, config.operatorPhone || "Not configured")
        )
      );
      article.append(details);
    }
    const email = config[page.contactKey] || "";
    const contactBody = key === "removal"
      ? "Reporter name or organisation: [name]\nContact email: [email]\nExact Pornigo listing URL: " + (query.video && /^[0-9]{1,12}$/.test(String(query.video)) ? location.origin + "/video/" + query.video : "[paste the exact Pornigo listing URL]") + "\nOriginal source URL: [paste the original source URL]\nReport category: [choose the closest category]\nDetailed reason: [explain why the listing is unlawful or inaccurate]\nGood-faith statement: I believe in good faith that the information and allegations in this notice are accurate and complete.\n"
      : key === "advertise"
        ? "Brand or business: [name]\nProduct or service category: [category]\nPreferred placement: [placement]\nTarget countries: [countries]\nCampaign dates: [dates]\nCreative or landing-page URL: [URL]\n"
        : "Please describe your enquiry.\n";
    const subject = key === "removal" ? "Pornigo content removal request"
      : key === "advertise" ? "Pornigo advertising enquiry"
        : key === "privacy" ? "Pornigo privacy enquiry" : "Pornigo enquiry";
    if (key === "removal") {
      const reportSection = h("section", { class: "legal-contact report-contact" }, h("h2", {}, "Submit a confidential report"));
      const form = h("form", { class: "report-form" });
      const videoId = query.video && /^[0-9]{1,12}$/.test(String(query.video)) ? String(query.video) : "";
      const listingUrl = h("input", { name: "listing_url", type: "url", required: true, maxlength: "2048",
        value: videoId ? location.origin + "/video/" + videoId : "", placeholder: "https://your-pornigo-domain/video/123" });
      const sourceUrl = h("input", { name: "source_url", type: "url", maxlength: "2048", placeholder: "https://original-source.example/video/..." });
      const reason = h("select", { name: "reason", required: true },
        h("option", { value: "" }, "Choose a report reason"),
        h("option", { value: "illegal_content" }, "Suspected illegal content"),
        h("option", { value: "underage" }, "Suspected content involving a minor"),
        h("option", { value: "nonconsensual" }, "Non-consensual intimate imagery or activity"),
        h("option", { value: "exploitation" }, "Coercion, trafficking or exploitation"),
        h("option", { value: "copyright" }, "Copyright or other intellectual-property rights"),
        h("option", { value: "privacy" }, "Privacy or personal-data concern"),
        h("option", { value: "wrong_source" }, "Wrong, misleading or broken source link"),
        h("option", { value: "other" }, "Other concern")
      );
      const reporterName = h("input", { name: "reporter_name", type: "text", maxlength: "100", placeholder: "Your name or organisation" });
      const reporterEmail = h("input", { name: "reporter_email", type: "email", maxlength: "254", placeholder: "you@example.com" });
      const details = h("textarea", { name: "details", rows: "5", maxlength: "1000", required: true, placeholder: "Explain the concern and identify the specific material (20–1,000 characters)." });
      const goodFaith = h("input", { name: "good_faith", type: "checkbox", required: true });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      const contactRule = h("p", { class: "report-help" }, "For most notices, provide your name and contact email so we can assess the notice and communicate a decision. For reports concerning suspected child sexual abuse or exploitation, contact details may be omitted. Do not upload or email illegal imagery.");
      const updateContactRequirements = () => {
        const childReport = reason.value === "underage";
        reporterName.required = !childReport;
        reporterEmail.required = !childReport;
        contactRule.textContent = childReport
          ? "For this serious safety category, you may leave your name and email blank. Do not download, attach or forward suspected illegal imagery."
          : "For most notices, provide your name and contact email so we can assess the notice and communicate a decision. Do not upload or email illegal imagery.";
      };
      reason.addEventListener("change", updateContactRequirements);
      form.append(
        h("label", {}, "Exact Pornigo video page URL *", listingUrl),
        h("label", {}, "Original source URL (optional)", sourceUrl),
        h("label", {}, "Report category *", reason),
        h("div", { class: "report-two-col" },
          h("label", {}, "Name or organisation", reporterName),
          h("label", {}, "Contact email", reporterEmail)
        ),
        h("label", {}, "Details *", details),
        contactRule,
        h("label", { class: "report-good-faith" }, goodFaith, " I believe in good faith that the information and allegations in this notice are accurate and complete."),
        h("p", { class: "report-help" }, "This report is sent privately to authorised Pornigo administrators. It is not published as a comment. No files or images can be attached."),
        h("button", { type: "submit" }, "Submit report"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!reporterName.checkValidity() || !reporterEmail.checkValidity()) { reporterName.reportValidity(); reporterEmail.reportValidity(); return; }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        try {
          await sendListingFeedback({
            feedback_type: "safety",
            video_id: videoId,
            listing_url: listingUrl.value,
            source_url: sourceUrl.value,
            reason: reason.value,
            reporter_name: reporterName.value,
            reporter_email: reporterEmail.value,
            details: details.value,
            good_faith: goodFaith.checked
          });
          form.reset();
          if (videoId) listingUrl.value = location.origin + "/video/" + videoId;
          updateContactRequirements();
          status.textContent = "Your report has been received privately. Thank you.";
        } catch (error) {
          status.textContent = error.message;
        } finally { submit.disabled = false; }
      });
      reportSection.append(form);
      if (email) reportSection.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(reportSection);
    } else if (key === "privacy") {
      const section = h("section", { class: "legal-contact request-contact" }, h("h2", {}, "Submit a privacy request"));
      const form = h("form", { class: "report-form" });
      const name = h("input", { name: "reporter_name", type: "text", maxlength: "100", required: true, placeholder: "Your name" });
      const address = h("input", { name: "reporter_email", type: "email", maxlength: "254", required: true, placeholder: "you@example.com" });
      const type = h("select", { name: "reason", required: true },
        h("option", { value: "" }, "Choose a request type"),
        h("option", { value: "access" }, "Access my personal data"),
        h("option", { value: "rectification" }, "Correct inaccurate data"),
        h("option", { value: "erasure" }, "Request erasure"),
        h("option", { value: "restriction" }, "Restrict processing"),
        h("option", { value: "portability" }, "Data portability"),
        h("option", { value: "objection" }, "Object to processing"),
        h("option", { value: "other" }, "Other privacy question")
      );
      const details = h("textarea", { name: "details", rows: "4", maxlength: "1000", required: true, placeholder: "Explain your request (20–1,000 characters)." });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      form.append(
        h("label", {}, "Name *", name),
        h("label", {}, "Reply email *", address),
        h("label", {}, "Request type *", type),
        h("label", {}, "Details *", details),
        h("p", { class: "report-help" }, "Please provide only information needed to identify and assess your request. Do not include passwords, identity-document numbers, health details or intimate material. We may contact you separately if proportionate identity verification is legally necessary."),
        h("button", { type: "submit" }, "Submit privacy request"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        try {
          await sendListingFeedback({ feedback_type: "privacy", reason: type.value, reporter_name: name.value, reporter_email: address.value, details: details.value });
          form.reset();
          status.textContent = "Your privacy request has been received privately. The operator must review and respond through the contact address you supplied.";
        } catch (error) { status.textContent = error.message; }
        finally { submit.disabled = false; }
      });
      section.append(form);
      if (email) section.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(section);
    } else if (key === "advertise") {
      const section = h("section", { class: "legal-contact advertiser-contact" }, h("h2", {}, "Request an advertising proposal"));
      const form = h("form", { class: "report-form" });
      const company = h("input", { name: "company", type: "text", maxlength: "100", required: true, placeholder: "Company or brand name" });
      const name = h("input", { name: "reporter_name", type: "text", maxlength: "100", required: true, placeholder: "Contact person" });
      const address = h("input", { name: "reporter_email", type: "email", maxlength: "254", required: true, placeholder: "Business email" });
      const website = h("input", { name: "source_url", type: "url", maxlength: "2048", placeholder: "https://your-company.example" });
      const placement = h("select", { name: "placement", required: true },
        h("option", { value: "" }, "Choose a preferred placement"),
        h("option", { value: "home_top" }, "Site-wide top banner under the header"),
        h("option", { value: "feed_inline" }, "Between video cards"),
        h("option", { value: "detail_sidebar" }, "Video detail sidebar"),
        h("option", { value: "detail_related" }, "Above related videos"),
        h("option", { value: "preroll" }, "Pre-roll video"),
        h("option", { value: "not_sure" }, "Not sure yet")
      );
      const countries = h("input", { name: "countries", type: "text", maxlength: "120", placeholder: "Target countries (e.g. AT, DE, US)" });
      const dates = h("input", { name: "dates", type: "text", maxlength: "100", placeholder: "Preferred campaign dates" });
      const creative = h("input", { name: "creative", type: "url", maxlength: "2048", placeholder: "https://your-company.example/landing-page" });
      const details = h("textarea", { name: "details", rows: "4", maxlength: "800", required: true, placeholder: "Describe your product or service and campaign goals (20–800 characters)." });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      form.append(
        h("label", {}, "Company / brand *", company),
        h("label", {}, "Contact person *", name),
        h("label", {}, "Business email *", address),
        h("label", {}, "Company website (optional)", website),
        h("label", {}, "Preferred placement *", placement),
        h("div", { class: "report-two-col" },
          h("label", {}, "Target countries", countries),
          h("label", {}, "Campaign dates", dates)
        ),
        h("label", {}, "Creative or landing-page URL (optional)", creative),
        h("label", {}, "Campaign details *", details),
        h("p", { class: "report-help" }, "Submitting an enquiry does not book or activate a campaign. Do not send payment-card details, passwords or identity documents."),
        h("button", { type: "submit" }, "Send advertising enquiry"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        const message = [
          "Company / brand: " + company.value,
          "Company website: " + (website.value || "Not supplied"),
          "Preferred placement: " + placement.value,
          "Target countries: " + (countries.value || "Not specified"),
          "Campaign dates: " + (dates.value || "Not specified"),
          "Creative / landing-page: " + (creative.value || "Not supplied"),
          "Campaign details: " + details.value
        ].join("\n");
        try {
          await sendListingFeedback({ feedback_type: "advertiser", reporter_name: name.value, reporter_email: address.value, source_url: creative.value || website.value, details: message });
          form.reset();
          status.textContent = "Your advertising enquiry has been received privately. This is not a booking or campaign approval.";
        } catch (error) { status.textContent = error.message; }
        finally { submit.disabled = false; }
      });
      section.append(form);
      if (email) section.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(section);
    } else {
      article.append(h("section", { class: "legal-contact" },
        h("h2", {}, page.contactTitle),
        email
          ? h("a", { class: "legal-contact-link", href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(contactBody) }, page.contactLabel + " · " + email)
          : h("p", { class: "legal-contact-pending" }, "A dedicated public contact address has not been configured yet. This contact channel will be published before requests or campaign enquiries are accepted.")
      ));
    }
    if (key === "privacy") {
      article.append(h("p", { class: "legal-regulator-link" },
        "You may also contact the Austrian Data Protection Authority: ",
        h("a", { href: "https://dsb.gv.at/", target: "_blank", rel: "noopener noreferrer" }, "Datenschutzbehörde (DSB)")
      ));
    }
    ctx.view.append(article);
  }

  async function route(restoreScrollY = null) {
    if (routeController) routeController.abort();
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    routeController = new AbortController();
    const ctx = { version: ++routeVersion, signal: routeController.signal, view: h("div") };
    ctx.restoreScroll = () => {
      if (restoreScrollY == null || ctx.scrollRestoreScheduled) return;
      ctx.scrollRestoreScheduled = true;
      const targetY = Math.max(0, Number(restoreScrollY) || 0);
      pendingScrollRestoreY = targetY;
      const restore = async () => {
        if (!current(ctx)) return;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        try { await document.fonts?.ready; } catch {}
        if (!current(ctx)) return;
        // Wait for images that affect the restored viewport. Lazy images outside
        // this area must not block navigation.
        const relevantImages = [...root.querySelectorAll("img")].filter(img => {
          const rect = img.getBoundingClientRect();
          const absoluteTop = rect.top + window.scrollY;
          return absoluteTop < targetY + window.innerHeight * 1.5
            && absoluteTop + Math.max(rect.height, 180) > targetY - window.innerHeight * 0.5;
        });
        await Promise.all(relevantImages.map(img => {
          if (img.complete) return img.decode?.().catch(() => {}) || Promise.resolve();
          return new Promise(resolve => {
            img.addEventListener("load", resolve, { once: true });
            img.addEventListener("error", resolve, { once: true });
            setTimeout(resolve, 1200);
          });
        }));
        if (!current(ctx)) return;
        // The category list is rebuilt asynchronously; repeat restoration while
        // its height/images settle so late card insertion cannot pull the user
        // back to the top or leave them at an intermediate position.
        let previousHeight = -1;
        let stableFrames = 0;
        for (let attempt = 0; attempt < 18; attempt++) {
          if (!current(ctx)) return;
          window.scrollTo(0, targetY);
          await new Promise(resolve => setTimeout(resolve, 100));
          const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
          stableFrames = height === previousHeight ? stableFrames + 1 : 0;
          previousHeight = height;
          if (stableFrames >= 3 && height >= targetY + window.innerHeight * 0.8) break;
        }
        if (current(ctx)) window.scrollTo(0, targetY);
        pendingScrollRestoreY = null;
      };
      restore().catch(() => { pendingScrollRestoreY = null; });
    };
    root.replaceChildren(ctx.view);
    ctx.view.append(adSlot("home_top", ctx));
    document.getElementById("sug").replaceChildren();
    document.title = "Pornigo";
    window.scrollTo(0, 0);
    const [, page, arg] = location.pathname.split("/");
    const query = Object.fromEntries(new URLSearchParams(location.search));
    if (query.page !== undefined) {
      const requestedPage = Number(query.page);
      query.page = String(Number.isInteger(requestedPage) ? Math.min(50, Math.max(1, requestedPage)) : 1);
    }
    const fail = error => { if (current(ctx) && error.name !== "AbortError") ctx.view.append(h("p", { class: "mu" }, error.message)); };

    try {
      if (!page) {
        ctx.view.append(
          h("section", { class: "hero" },
            h("div", { class: "hero-kicker" }, "PORNIGO / GLOBAL SCENE INDEX"),
            h("h1", {}, copyText("heroTitle")),
            h("p", {}, copyText("heroCopy")),
            h("div", { class: "hero-tags" },
              h("a", { href: "/new" }, copyText("latest")),
              h("a", { href: "/studios" }, copyText("studios")),
              h("a", { href: "/performers" }, copyText("performers"))
            )
          ),
          ...(() => { const personal = personalizedCategorySection(ctx); return personal ? [personal] : []; })(),
          section(ctx, copyText("recentTitle"), "/catalogue/videos", { sort: "newest", per_page: 8 }, null, "/new"),
          section(ctx, copyText("trendingTitle"), "/videos/trending", { period:"7d", per_page:8 }, null, "/trending"),
          section(ctx, copyText("mostClickedTitle"), "/videos/most-clicked", { per_page:8 }, (data, el) => { if (!(data.results || []).length) el.remove(); }, "/most-clicked"),
          section(ctx, copyText("studioTitle"), "/catalogue/videos", { sort: "-release_date", per_page: 8 }, null, "/search?sort=-release_date"),
          section(ctx, copyText("moviesTitle"), "/catalogue/videos", { kind: "movie", sort: "-release_date", per_page: 8 }, null, "/search?kind=movie&sort=-release_date"));
      } else if (page === "trending") {
        await renderDiscoveryPage(ctx, copyText("trendingTitle"), "/videos/trending", copyText("trendingCopy"), copyText("noClicks"));
      } else if (page === "most-clicked") {
        await renderDiscoveryPage(ctx, copyText("mostClickedTitle"), "/videos/most-clicked", copyText("mostClickedCopy"), copyText("noClicks"));
      } else if (page === "saved") {
        renderSavedPage(ctx);
      } else if (page === "new") {
        searchPage(ctx, { sort: "newest", ...query }, {}, "New Videos", "/catalogue/videos");
      } else if (page === "search") searchPage(ctx, query, {}, null, "/catalogue/videos");
      else if (["category", "tag", "studio", "performer"].includes(page) && arg) {
        if (page === "category") {
          searchPage(ctx, query, {}, arg.replace(/-/g, " "), "/catalogue/categories/" + arg + "/videos");
        } else if (page === "tag") {
          searchPage(ctx, query, {}, arg.replace(/-/g, " "), "/catalogue/tags/" + arg + "/videos");
        } else {
          const key = page === "studio" ? "studios" : "performers";
          searchPage(ctx, query, { [key]: arg }, arg.replace(/-/g, " "), "/search");
        }
        if (page === "performer") performerProfile(ctx, arg);
      } else if (["categories", "tags", "performers", "studios"].includes(page)) {
        await taxonomyPage(ctx, page, query);
      } else if (page === "video" && arg) await videoPage(ctx, arg, query);
      else if (page === "stores") await storesPage(ctx);
      else if (pages[page]) renderInfoPage(ctx, page, query);
      else ctx.view.append(h("h1", {}, "Page not found"));
      if (current(ctx)) {
        if (!ctx.deferScrollRestore) ctx.restoreScroll?.();
        const heading = ctx.view.querySelector("h1,h2");
        if (heading) document.title = `${heading.textContent} | Pornigo`;
      }
    } catch (error) { fail(error); }
  }

  function go(url) {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) return;
    const state = { ...(history.state || {}) };
    skipSearchGuardBlur = true;
    const searchInput = document.querySelector("#sf input");
    if (document.activeElement === searchInput) {
      skipSearchGuardBlur = true;
      searchInput.blur();
    }
    delete state.searchFocusGuard;
    searchFocusGuardActive = false;
    history.replaceState({ ...state, scrollY: window.scrollY }, "", location.href);
    pendingScrollRestoreY = null;
    history.pushState({ pornigoRoute: true, scrollY: 0 }, "", target.pathname + target.search + target.hash);
    route();
  }
  addEventListener("popstate", event => {
    if (suppressSearchPopstate) { suppressSearchPopstate = false; return; }
    if (searchFocusGuardActive) {
      searchFocusGuardActive = false;
      const input = document.querySelector("#sf input");
      if (document.activeElement === input) input.blur();
      clearTimeout(suggestionTimer);
      if (suggestionController) suggestionController.abort();
      suggestionController = null;
      document.getElementById("sug")?.replaceChildren();
      return;
    }
    const targetY = Number.isFinite(event.state?.scrollY) ? event.state.scrollY : 0;
    const searchInput = document.querySelector("#sf input");
    if (searchInput && !event.state?.searchFocusGuard) searchInput.value = "";
    document.getElementById("sug")?.replaceChildren();
    pendingScrollRestoreY = targetY;
    route(targetY);
  });
  document.addEventListener("pointerdown", event => {
    const link = event.target.closest("a[href]");
    if (link && link.origin === location.origin && document.activeElement === document.querySelector("#sf input")) {
      skipSearchGuardBlur = true;
    }
  }, true);
  addEventListener("click", event => {
    const link = event.target.closest("a");
    if (link?.closest(".site-menu")) {
      const menu = link.closest(".site-menu");
      if (menu) menu.open = false;
    }
    if (link && !link.target && link.origin === location.origin && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault(); go(link.href);
    }
  });
  document.addEventListener("pointerdown", event => {
    const menu = document.querySelector(".site-menu");
    if (menu?.open && !menu.contains(event.target)) menu.open = false;
  });
  document.getElementById("sf").onsubmit = event => {
    event.preventDefault();
    const input = document.querySelector("#sf input");
    const query = input.value.trim();
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    document.getElementById("sug")?.replaceChildren();
    skipSearchGuardBlur = true;
    input.blur();
    go(query ? `/search?${new URLSearchParams({ query })}` : "/search");
  };

  const gate = document.getElementById("gate");
  updateSavedCount();
  const start = () => { gate.hidden = true; route(); };
  let ageConfirmed = false;
  try { ageConfirmed = localStorage.getItem("pornigo-age") === "1"; } catch {}
  if (ageConfirmed) start(); else gate.hidden = false;
  document.getElementById("enter").onclick = () => { try { localStorage.setItem("pornigo-age", "1"); } catch {} start(); };

  document.querySelector("#sf input").onfocus = () => {
    if (searchFocusGuardActive) return;
    searchFocusGuardActive = true;
    searchViewportBaseline = window.visualViewport?.height || window.innerHeight;
    searchKeyboardWasOpen = false;
    history.pushState({ ...(history.state || {}), searchFocusGuard: true }, "", location.href);
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      const input = document.querySelector("#sf input");
      if (!input || !searchFocusGuardActive) return;
      const height = window.visualViewport.height;
      if (searchViewportBaseline == null) searchViewportBaseline = Math.max(height, window.innerHeight);
      if (height < searchViewportBaseline * 0.78) {
        searchKeyboardWasOpen = true;
      } else if (searchKeyboardWasOpen && height > searchViewportBaseline * 0.9) {
        searchKeyboardWasOpen = false;
        searchViewportBaseline = null;
        if (document.activeElement === input) input.blur();
      }
    });
  }
  document.querySelector("#sf input").onblur = () => {
    if (skipSearchGuardBlur) { skipSearchGuardBlur = false; searchViewportBaseline = null; searchKeyboardWasOpen = false; return; }
    searchViewportBaseline = null;
    searchKeyboardWasOpen = false;
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    document.getElementById("sug")?.replaceChildren();
    if (searchFocusGuardActive && history.state?.searchFocusGuard) {
      searchFocusGuardActive = false;
      suppressSearchPopstate = true;
      history.back();
    }
  };
  document.querySelector("#sf input").onkeydown = event => {
    if (event.key === "Escape") {
      clearTimeout(suggestionTimer);
      if (suggestionController) suggestionController.abort();
      document.getElementById("sug")?.replaceChildren();
      event.currentTarget.blur();
    }
  };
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
        const normalize = text => String(text || "").normalize("NFKC").toLocaleLowerCase().trim();
        const needle = normalize(value);
        const items = Object.entries(kinds).flatMap(([key, page]) => (data[key] || data.results?.[key] || [])
          .filter(item => normalize(item.name).includes(needle) || normalize(item.slug).includes(needle))
          .slice(0, 6)
          .map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name} (${page})`)));
        box.replaceChildren(...items);
        if (!items.length) box.replaceChildren(h("p", { class: "mu suggestion-empty" }, "No matching tags or performers."));
      } catch (error) {
        if (error.name !== "AbortError") box.replaceChildren();
      }
    }, 250);
  };
})();
