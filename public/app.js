(() => {
  const root = document.getElementById("app");
  const config = window.__PORNIGO_CONFIG__ || {};
  let routeVersion = 0;
  let routeController = null;
  let suggestionTimer = null;
  let suggestionController = null;
  let pendingScrollRestoreY = null;
  let scrollSaveFrame = 0;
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
    const body = JSON.stringify({ id: ad.id, placement, event_type: eventType });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/ad-events", new Blob([body], { type: "application/json" }))) return;
    } catch {}
    fetch("/api/ad-events", { method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "content-type": "application/json" }, body }).catch(() => {});
  }
  function adSlot(placement, ctx) {
    const slot = h("div", { class: "ad-slot", "aria-label": "Advertisement" });
    getAds(placement).then(data => {
      if (!current(ctx) || !slot.isConnected) return;
      const ad = (data.ads || []).find(item => item.format === "banner" && item.image_url && item.target_url);
      if (!ad) { slot.remove(); return; }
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
      image.addEventListener("error", () => slot.remove(), { once: true });
      slot.replaceChildren(link);
    }).catch(() => slot.remove());
    return slot;
  }
  async function showPreRoll(source) {
    let ad = null;
    try {
      const data = await getAds("preroll");
      ad = (data.ads || []).find(item => item.format === "video" && item.media_url && item.target_url);
    } catch {}
    if (!ad) { location.assign(source); return; }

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
    if (days === 0) return "Today";
    if (days === 1) return "1 day ago";
    if (days < 30) return `${days} days ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return months === 1 ? "1 month ago" : `${months} months ago`;
    const years = Math.floor(days / 365);
    return years === 1 ? "1 year ago" : `${years} years ago`;
  }

  const card = item => {
    const preview = safeMedia(item.preview_url);
    const poster = safeMedia(item.thumbnail);
    const sourceType = item.source_link_type || "watch";
    const sourceName = item.source_site || (sourceType === "database" ? "Perverzija DB" : sourceType === "official" ? "Official site" : "Perverzija");
    const coverFallback = () => h("div", { class: "cover-fallback", role: "img", "aria-label": "Source cover unavailable" },
      h("span", { class: "cover-kicker" }, "ORIGINAL SOURCE"),
      h("strong", {}, "Cover unavailable"),
      h("span", {}, "Scene details are still available")
    );
    const image = poster ? h("img", { src: poster, alt: item.title || "Original video cover", loading: "lazy", decoding: "async" }) : coverFallback();
    const media = h("div", { class: "th" },
      image,
      preview ? h("video", { class: "card-preview", src: preview, muted: true, playsinline: true, preload: "metadata", loop: true }) : null,
      item.duration ? h("span", { class: "duration" }, item.duration) : null,
      h("span", { class: "preview-label" }, preview ? "PREVIEW" : poster ? "COVER" : "NO COVER")
    );
    const categoryContext = activeCategoryContext();
    const destination = `/video/${String(item.id).replace(/^pvdb-/, "")}-${slug(item.title)}${categoryContext ? `?from_category=${encodeURIComponent(categoryContext)}` : ""}`;
    const link = h("a", { class: "card", href: destination, "aria-label": `Open Pornigo details: ${item.title || "scene"}` },
      media,
      h("b", {}, item.title || "Untitled"),
      h("div", { class: "card-meta" },
        h("span", { class: "card-source" }, item.source_site || sourceName),
        relativeDate(item.last_updated || item.published_at) ? h("time", { class: "card-date", datetime: item.last_updated || item.published_at }, relativeDate(item.last_updated || item.published_at)) : null
      ),
      h("small", { class: "card-submeta" }, [item.studio?.name || item.network?.name || "", item.duration || ""].filter(Boolean).join(" · "))
    );
    if (poster) image.addEventListener("error", () => image.replaceWith(coverFallback()), { once: true });
    if (preview) {
      const video = media.querySelector("video");
      let previewTimer = null;
      const stopPreview = () => {
        clearTimeout(previewTimer);
        video.pause();
        try { video.currentTime = 0; } catch {}
      };
      const startPreview = () => {
        clearTimeout(previewTimer);
        try { video.currentTime = 0; } catch {}
        video.play().catch(() => {});
        previewTimer = setTimeout(stopPreview, 8000);
      };
      link.addEventListener("pointerenter", startPreview);
      link.addEventListener("pointerleave", stopPreview);
      link.addEventListener("focusin", startPreview);
      link.addEventListener("focusout", stopPreview);
    }
    return link;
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
    const content = [h("p", { class: "mu" }, `${items.length} matching videos loaded`), ...cards];
    if (items.length >= 8) content.splice(9, 0, adSlot("feed_inline", ctx));
    box.replaceChildren(...content);
  }

  function section(ctx, title, path, query = {}, onLoaded = null, viewAllHref = null) {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const el = h("section", {}, h("h2", {}, title), box);
    if (viewAllHref) el.append(h("a", { class: "section-more", href: viewAllHref }, "View all"));
    const load = async () => {
      box.replaceChildren(h("p", { class: "mu" }, "Loading…"));
      try {
        const data = await api(path, query, ctx.signal);
        if (!current(ctx)) return;
        renderVideoResults(box, data, ctx);
        onLoaded?.(data);
        ctx.restoreScroll?.();
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, "Retry");
        retry.onclick = load;
        box.replaceChildren(h("p", { class: "mu" }, error.message), retry);
        ctx.restoreScroll?.();
      }
    };
    load();
    return el;
  }

  function relatedSection(ctx, title, query = {}, excludedId = null, sharedSeen = new Set(), viewAllHref = null, path = "/catalogue/videos") {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const more = viewAllHref ? h("a", { class: "related-more", href: viewAllHref, hidden: true }, "View more") : null;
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
    const page = Math.max(1, Math.min(10000, Number(query.page || pageInfo?.page || 1)));
    const reportedPages = Number(pageInfo?.pages || 0);
    const pages = Math.max(page, Math.min(10000, reportedPages || (pageInfo?.next_page ? page + 1 : page)));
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
    const list = section(ctx, title || (query.query ? `Results for “${query.query}”` : "Videos"), endpoint, params, data => nav.replaceChildren(pager({ ...query, ...fixed }, data, location.pathname)));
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


  async function videoPage(ctx, rawId, query = {}) {
    const id = String(rawId || "").split("-")[0].replace(/^pvdb-/, "");
    if (!/^\d{1,12}$/.test(id)) throw new Error("Invalid video.");
    const scene = await api(`/scene/${id}`, {}, ctx.signal);
    if (!current(ctx)) return;
    const poster = safeMedia(scene.thumbnail);
    const source = safeSourceUrl(scene.source_url);
    const sourceLabel = scene.source_site || "Original source";
    const posterContent = poster
      ? h("img", { class: "detail-poster", src: poster, alt: scene.title || "Original video cover", loading: "eager" })
      : h("div", { class: "detail-poster detail-poster-empty" }, h("strong", {}, scene.title || "Video"), h("span", {}, "Original cover unavailable"));
    const posterLink = source ? h("a", {
      class: "detail-poster-link",
      href: source,
      "aria-label": `Watch ${scene.title || "video"} at ${sourceLabel}`
    }, posterContent, h("span", { class: "poster-play", "aria-hidden": "true" }, "▶")) : posterContent;
    if (source && posterLink instanceof HTMLElement) {
      posterLink.addEventListener("click", event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        showPreRoll(source);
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
    const detailInfo = h("section", { class: "detail-info" },
      h("h1", {}, scene.title || "Untitled video"),
      h("div", { class: "detail-source" }, "Available to watch on: ", sourceLabel, scene.published_at ? ` · ${scene.published_at}` : ""),
      adSlot("detail_sidebar", ctx),
      studio ? h("p", {}, h("b", {}, "Studio: "), studio) : null,
      performerLinks.length ? h("div", { class: "detail-block" }, h("b", {}, "Performers"), h("div", { class: "chips" }, performerLinks)) : null,
      tagLinks.length ? h("div", { class: "detail-block" }, h("b", {}, "Tags"), h("div", { class: "chips" }, tagLinks)) : null,
      h("p", { class: "detail-attribution" }, "Metadata provided by Perverzija DB. The video is not hosted by Pornigo.")
    );
    ctx.view.append(h("div", { class: "video-detail" }, player, detailInfo));
    ctx.view.append(adSlot("detail_related", ctx));
    const relatedSeen = new Set([String(scene.id)]);
    if (performers[0]?.slug) {
      ctx.view.append(relatedSection(ctx, "More from " + performers[0].name, { performers: performers[0].slug }, scene.id, relatedSeen, "/performer/" + performers[0].slug));
    } else if (scene.studio?.slug) {
      ctx.view.append(relatedSection(ctx, "More from " + scene.studio.name, { studios: scene.studio.slug }, scene.id, relatedSeen, "/studio/" + scene.studio.slug));
    }
    const categorySlug = String(query.from_category || "");
    if (/^[a-z0-9-]{1,100}$/i.test(categorySlug)) {
      const categoryName = categorySlug.split("-").map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
      ctx.view.append(relatedSection(ctx, "More in " + categoryName, {}, scene.id, relatedSeen, "/category/" + categorySlug, "/catalogue/categories/" + categorySlug + "/videos"));
    } else {
      const primaryTag = tagSlugs[0];
      if (primaryTag) ctx.view.append(relatedSection(ctx, "Similar videos", {}, scene.id, relatedSeen, "/tag/" + primaryTag, "/catalogue/tags/" + primaryTag + "/videos"));
    }
    ctx.restoreScroll?.();
    try {
      const response = await fetch("/catalog.json", { signal: ctx.signal });
      if (response.ok && current(ctx)) {
        const stores = await response.json();
        const eligible = (stores.stores || []).filter(store => store?.affiliate && store?.url);
        ctx.view.append(h("section", { class: "detail-stores" },
          h("h2", {}, "Partner stores"),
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
    terms: {
      title: "Terms of Use",
      kicker: "SERVICE RULES",
      intro: "Pornigo is an adults-only discovery catalogue. It organises scene metadata and directs visitors to the original source websites; it is not a video-hosting service.",
      notice: "This is a pre-launch version. The service operator details and final legal terms will be completed after the operating structure has been reviewed. Nothing here limits rights that cannot legally be excluded.",
      contactKey: "contactEmail",
      contactTitle: "General enquiries",
      contactLabel: "Contact Pornigo",
      sections: [
        ["Age and lawful access", ["You may use Pornigo only if you are at least 18 years old (or older where the law requires) and accessing this type of material is lawful where you are. The age screen is a basic access prompt, not identity or age verification."]],
        ["What Pornigo provides", ["Pornigo indexes descriptive information such as titles, source names, categories, tags, performers and cover images where supplied by the source. Video files are not uploaded, stored or streamed by Pornigo. Watch destinations are controlled by independent third parties and may change or become unavailable."]],
        ["Prohibited material and conduct", ["Pornigo does not permit material involving minors, non-consensual sexual activity, coercion, trafficking, exploitation, or other unlawful content. Do not use the service to facilitate abuse, evade access controls, interfere with the site, or access it unlawfully. Report suspected violations through the Content Removal page."]],
        ["Third-party websites", ["When you follow a source or advertiser link, you leave Pornigo. The destination website is independently operated and applies its own terms, privacy practices, age controls and availability rules. Pornigo does not control or endorse every statement, product or service on an external website."]],
        ["Rights and removal requests", ["Names, metadata, photographs and other materials may belong to their respective rights holders or source providers. If you believe a listing infringes your rights or should not appear, use the Content Removal page and provide the Pornigo listing URL, the original source URL and a clear explanation."]],
        ["Availability and responsibility", ["Catalogue data can be incomplete, inaccurate, delayed or removed by a source. Pornigo is provided on an as-available basis. To the extent permitted by applicable law, Pornigo does not guarantee uninterrupted access or the accuracy of third-party metadata. Mandatory statutory rights remain unaffected."]],
        ["Updates", ["These terms may be revised as the service develops. The date shown above indicates the current pre-launch draft; material changes will be reflected on this page."]]
      ]
    },
    privacy: {
      title: "Privacy",
      kicker: "DATA AND PRIVACY",
      intro: "This page explains the data flows currently visible in the Pornigo pre-launch application. It is not yet the final privacy notice for a commercial service.",
      notice: "Before commercial launch, the controller identity and address, legal bases, processor details, retention periods and complete data-subject request process must be verified and published. The current notice is intentionally provisional rather than inventing those details.",
      contactKey: "privacyEmail",
      contactTitle: "Privacy enquiries",
      contactLabel: "Contact the privacy mailbox",
      sections: [
        ["No visitor accounts or uploads", ["The public site currently has no visitor account registration, profile system, comment feature or video-upload form. Pornigo's catalogue is populated from an external metadata source."]],
        ["Age-screen preference", ["When you confirm that you are an adult, the browser stores a small local-storage value named pornigo-age so the age screen does not appear on every visit. This flag stays in that browser until it is cleared. The application does not send this age-confirmation flag to Pornigo's API."]],
        ["Technical request information", ["Requests to the site pass through hosting and delivery infrastructure. The infrastructure provider may process technical data such as an IP address, requested URL, timestamps, browser or device information and security signals to deliver and protect the service. Provider-side logging and retention settings must be confirmed before commercial operation. Search terms are sent to the catalogue API to retrieve matching metadata."]],
        ["Catalogue images and external services", ["Cover images are requested from source-provider image hosts. The site also requests its web font from Google Fonts. Those third-party services may receive network information, including your IP address, when your browser requests their resources. When you open an external source or advertiser link, that destination processes the visit under its own privacy notice."]],
        ["Advertising measurements", ["When a campaign is enabled, Pornigo records advertising events such as banner impressions and clicks or pre-roll impressions, skips, completions and continuation. The application event record contains the campaign identifier, placement, event type, country code and timestamp; it does not include a visitor name, email address or Pornigo visitor-account ID. Hosting infrastructure may separately process technical request data."]],
        ["Browser storage and administrator access", ["The public age prompt uses browser local storage as described above. The password-protected administrator area uses a secure, HTTP-only session cookie for authorised administration; it is not a visitor account feature."]],
        ["Retention and your rights", ["The local age flag remains until cleared in your browser. Advertising event retention and infrastructure-log retention depend on service configuration and still need to be formally defined. Depending on the applicable law, you may have rights to access, correct, erase, restrict or object to certain processing. Use the privacy contact below for a request; the final procedure and responsible controller details will be published before commercial launch."]]
      ]
    },
    removal: {
      title: "Content Removal",
      kicker: "REPORT A LISTING",
      intro: "Use this process to report a Pornigo listing that appears unlawful, non-consensual, inaccurate or infringing. Pornigo is a discovery index and does not host the underlying video files.",
      notice: "A request can lead to review and removal of a Pornigo listing or outbound link. It cannot by itself remove material from the original source website; contact that source directly as well.",
      contactKey: "removalEmail",
      contactTitle: "Removal and safety reports",
      contactLabel: "Prepare a removal request",
      sections: [
        ["What to include", ["Include the Pornigo page URL or numeric scene ID, the original source URL, the reason for the report and a short explanation of the issue. For a copyright or other rights claim, explain which right you own or are authorised to enforce and identify the material concerned."]],
        ["Privacy and supporting information", ["Send only information reasonably needed to identify and assess the listing. Do not attach intimate images, copies of identity documents or other highly sensitive material in an initial email. If additional proof is genuinely required, an appropriate method can be discussed separately."]],
        ["How review works", ["Pornigo may check the listing metadata and source destination, request clarification, restrict or remove a listing, or decline a request that does not provide enough information. A removal request does not guarantee a particular outcome or response time."]],
        ["Original source website", ["Because playback and video files are provided by third parties, you must also contact the original source website if your request concerns the underlying file. Removing a Pornigo listing does not remove a copy hosted elsewhere."]],
        ["Urgent safety concerns", ["For an immediate threat or suspected criminal content, contact the appropriate law-enforcement authority or competent reporting service. Do not download, repost or circulate the material as evidence."]]
      ]
    },
    advertise: {
      title: "Advertise with Us",
      kicker: "PARTNER WITH PORNIGO",
      intro: "Reach an adults-only audience through clearly labelled placements across the Pornigo discovery experience. Campaigns are configured directly by the site operator; there is no self-service advertiser account at this stage.",
      notice: "Advertising is still in pre-launch preparation. An enquiry is not an approval, campaign booking or guarantee of impressions, clicks, sales or audience size.",
      contactKey: "advertiseEmail",
      contactTitle: "Advertising enquiries",
      contactLabel: "Contact the advertising team",
      sections: [
        ["Available placements", ["Homepage top banner; an in-feed banner between video cards; a banner in the video-detail sidebar; a banner above related videos; and a short pre-roll video shown before a visitor continues to an external source. All paid placements are labelled as advertising."]],
        ["Creative formats", ["Banner campaigns use a direct HTTPS image URL and an advertiser destination URL. Pre-roll campaigns use a direct HTTPS video-file URL and a destination URL; the skip threshold is configurable within the supported range. Creatives and destination links must be lawful, secure and suitable for an adults-only service."]],
        ["Targeting and reporting", ["Campaigns can be configured for selected country codes. The administrator dashboard reports available event counts such as impressions, clicks, pre-roll skips and completions for the supported placements. Reporting is not a promise of unique reach or conversion."]],
        ["Current technical limits", ["The current campaign manager supports direct banner and direct video-file creatives. VAST tags, third-party ad-network scripts and automated programmatic buying are not connected. Campaigns require manual configuration and activation by the site operator."]],
        ["Advertiser standards", ["Pornigo may decline or pause an advertisement that is misleading, unlawful, deceptive, non-consensual, or otherwise unsuitable. Advertisers are responsible for the rights to their creatives, landing pages, products and claims, and for compliance with laws that apply to their campaigns."]],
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
    const email = config[page.contactKey] || "";
    const contactBody = key === "removal"
      ? "Pornigo page URL: " + (query.video && /^[0-9]{1,12}$/.test(String(query.video)) ? location.origin + "/video/" + query.video : "[paste the Pornigo page URL]") + "\nOriginal source URL: [paste the original source URL]\nReason for request: [explain the issue]\n"
      : key === "advertise"
        ? "Brand or business: [name]\nProduct or service category: [category]\nPreferred placement: [placement]\nTarget countries: [countries]\nCampaign dates: [dates]\nCreative or landing-page URL: [URL]\n"
        : "Please describe your enquiry.\n";
    const subject = key === "removal" ? "Pornigo content removal request"
      : key === "advertise" ? "Pornigo advertising enquiry"
        : key === "privacy" ? "Pornigo privacy enquiry" : "Pornigo enquiry";
    article.append(h("section", { class: "legal-contact" },
      h("h2", {}, page.contactTitle),
      email
        ? h("a", { class: "legal-contact-link", href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(contactBody) }, page.contactLabel + " · " + email)
        : h("p", { class: "legal-contact-pending" }, "A dedicated public contact address has not been configured yet. This contact channel will be published before requests or campaign enquiries are accepted.")
    ));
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
    document.getElementById("sug").replaceChildren();
    document.title = "Pornigo";
    window.scrollTo(0, 0);
    const [, page, arg] = location.pathname.split("/");
    const query = Object.fromEntries(new URLSearchParams(location.search));
    const fail = error => { if (current(ctx) && error.name !== "AbortError") ctx.view.append(h("p", { class: "mu" }, error.message)); };

    try {
      if (!page) {
        ctx.view.append(
          h("section", { class: "hero" },
            h("div", { class: "hero-kicker" }, "PORNIGO / GLOBAL SCENE INDEX"),
            h("h1", {}, "Find scenes. Follow the source."),
            h("p", {}, "Search releases, studios, performers and tags in one discovery space. Every watch link opens at its original source."),
            h("div", { class: "hero-tags" },
              h("a", { href: "/new" }, "LATEST ADDITIONS"),
              h("a", { href: "/studios" }, "STUDIOS"),
              h("a", { href: "/performers" }, "PERFORMERS")
            )
          ),
          adSlot("home_top", ctx),
          section(ctx, "Recently indexed", "/catalogue/videos", { sort: "newest", per_page: 8 }, null, "/new"),
          section(ctx, "Latest studio releases", "/catalogue/videos", { sort: "-release_date", per_page: 8 }, null, "/search?sort=-release_date"),
          section(ctx, "Full-length movies", "/catalogue/videos", { kind: "movie", sort: "-release_date", per_page: 8 }, null, "/search?kind=movie&sort=-release_date"));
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
    history.replaceState({ ...(history.state || {}), scrollY: window.scrollY }, "", location.href);
    pendingScrollRestoreY = null;
    history.pushState({ pornigoRoute: true, scrollY: 0 }, "", target.pathname + target.search + target.hash);
    route();
  }
  addEventListener("popstate", event => {
    const targetY = Number.isFinite(event.state?.scrollY) ? event.state.scrollY : 0;
    pendingScrollRestoreY = targetY;
    route(targetY);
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
  const start = () => { gate.hidden = true; route(); };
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
