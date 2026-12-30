/* more-like-this-v1: "More like this" inside the listing modal.
   Shows up to 6 active homes like the one open (same type, same area, similar price, same beds), lets the visitor
   open any of them in the modal, links to the full filtered search, and offers "Text me new ones like this",
   which saves a real alert (intent-lead with source "saved_search" -> saved_searches), the same as Save this search.
   Called from renderSheetTabs() in listing-sheet-tabs.js each time a listing opens. */
(() => {
  if (window.renderMoreLikeThis) return;

  const CONTACT_KEY = "locus:buyer-search-contact:v1"; // shared with SlugSaveSearch
  const DONE_KEY = "locus:more-like-this:v1";
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const k$ = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 2 : 0).replace(/\.?0+$/, "")}M` : `$${Math.round(n / 1000)}K`);
  const cache = new Map();
  let section = null, current = "", nopeKey = "";

  const css = `
  #sheet-mlt { text-align: left; margin: 26px 16px 18px; padding: 18px 18px 16px; border: 1px solid #e3e7e4; border-radius: 6px; background: #fff; color: #152536; }
  #sheet-mlt .mlt-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  #sheet-mlt .mlt-eyebrow { color: var(--accent-text, var(--accent, #2f6f73)); font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  #sheet-mlt h3 { margin: 4px 0 2px; font-size: 1.2rem; }
  #sheet-mlt .mlt-sub { margin: 0; color: #65717c; font-size: .9rem; }
  #sheet-mlt .mlt-all { color: var(--accent-text, var(--accent, #2f6f73)); font-weight: 750; font-size: .9rem; text-decoration: none; white-space: nowrap; }
  #sheet-mlt .mlt-all:hover { text-decoration: underline; }
  #sheet-mlt .mlt-row { display: grid; grid-auto-flow: column; grid-auto-columns: max(170px, calc((100% - 36px) / 4)); justify-content: start; /* mlt-fixed-cards-v1: same card size whether there is 1 home or 8 */ gap: 12px; margin: 14px 0; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: thin; padding-bottom: 4px; }
  #sheet-mlt .mlt-card { scroll-snap-align: start; display: block; padding: 0; border: 1px solid #e3e7e4; border-radius: 6px; overflow: hidden; background: #fff; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: transform .12s ease, border-color .12s ease; }
  #sheet-mlt .mlt-card:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent, #2f6f73) 40%, #fff); }
  #sheet-mlt .mlt-img { display: block; width: 100%; height: auto; max-height: none; aspect-ratio: 4 / 3; object-fit: cover; background: #eef1ef; }
  #sheet-mlt .mlt-body { display: block; padding: 8px 10px 10px; }
  #sheet-mlt .mlt-price { display: block; font-weight: 800; font-size: .98rem; }
  #sheet-mlt .mlt-meta, #sheet-mlt .mlt-addr { display: block; color: #65717c; font-size: .8rem; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #sheet-mlt .mlt-skel { height: 190px; border-radius: 6px; background: linear-gradient(90deg, #f1f3f2 25%, #f8f9f8 50%, #f1f3f2 75%); background-size: 200% 100%; animation: mltShimmer 1.2s infinite; }
  @keyframes mltShimmer { to { background-position: -200% 0; } }
  #sheet-mlt .mlt-alert { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 14px; border-radius: 6px; background: color-mix(in srgb, var(--accent, #2f6f73) 8%, #f6f5f1); }
  #sheet-mlt .mlt-alert-text { flex: 1 1 220px; }
  #sheet-mlt .mlt-alert-text b { display: block; font-size: .98rem; }
  #sheet-mlt .mlt-alert-text small { display: block; color: #4a5864; font-size: .82rem; margin-top: 2px; }
  #sheet-mlt form { display: flex; gap: 8px; flex: 1 1 260px; }
  #sheet-mlt input { flex: 1; min-width: 0; height: 44px; padding: 0 12px; border: 1.5px solid #d5dbd8; border-radius: 3px; font: inherit; background: #fff; color: #152536; }
  #sheet-mlt form button { height: 44px; padding: 0 16px; border: 0; border-radius: 3px; background: var(--accent, #2f6f73); color: var(--on-accent, #fff); font: inherit; font-weight: 750; cursor: pointer; white-space: nowrap; }
  #sheet-mlt form button:disabled { opacity: .6; cursor: default; }
  #sheet-mlt .mlt-msg { flex-basis: 100%; margin: 0; font-size: .8rem; color: #65717c; }
  #sheet-mlt .mlt-msg.err { color: #b3261e; }
  #sheet-mlt .mlt-alert.done form { display: none; }
  #sheet-mlt .mlt-alert-text, #sheet-mlt .mlt-msg { text-align: left; }
  #sheet-mlt.is-nope { border-color: color-mix(in srgb, var(--accent, #2f6f73) 45%, #fff); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent, #2f6f73) 12%, transparent); transition: box-shadow .3s ease; }
  #sheet-mlt form { min-width: 0; } #sheet-mlt form input, #sheet-mlt form button { box-sizing: border-box; max-width: 100%; }
  @media (max-width: 640px) { #sheet-mlt { margin: 22px 0 14px; padding: 16px 14px; } #sheet-mlt .mlt-row { grid-auto-columns: 62%; } #sheet-mlt form { flex-direction: column; flex-basis: 100%; } #sheet-mlt form button { width: 100%; } #sheet-mlt form input { flex: 0 0 auto; height: 46px; width: 100%; } }
  html[data-theme="dark"] #sheet-mlt { background: #151918; border-color: #2c3533; color: #e8eeee; }
  html[data-theme="dark"] #sheet-mlt .mlt-card { background: #1b201f; border-color: #2c3533; }
  html[data-theme="dark"] #sheet-mlt input { background: #0f1312; color: #e8eeee; border-color: #3a4645; }
  html[data-theme="dark"] #sheet-mlt .mlt-alert { background: color-mix(in srgb, var(--accent, #2f6f73) 18%, #151918); }
  html[data-theme="dark"] #sheet-mlt .mlt-alert-text small, html[data-theme="dark"] #sheet-mlt .mlt-sub { color: #a9b5b3; }
  `;
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);

  // --- what "like this" means ---------------------------------------------------------------------------
  const typeKey = (t) => {
    const s = String(t || "").toLowerCase();
    if (/condo|apartment/.test(s)) return "condo";
    if (/town|row|duplex/.test(s)) return "townhouse";
    if (/mobile|manufactured/.test(s)) return "mobile";
    if (/land|lot|acreage/.test(s) && !/house|home/.test(s)) return "land";
    return "house";
  };
  const TYPE_PAGE = { house: "homes", condo: "condos", townhouse: "townhomes", mobile: "mobile-homes", land: "land" };
  const TYPE_WORD = { house: "homes", condo: "condos", townhouse: "townhomes", mobile: "mobile homes", land: "lots" };

  const pageCity = (card) =>
    document.querySelector("[data-city]")?.dataset.city || document.body.dataset.city || card.dataset.city || "nanaimo";

  // Page links work on agent sites too (their nav decides the paths) and keep ?siteDomain= in local dev.
  const devSite = new URLSearchParams(location.search).get("siteDomain") || "";
  const pagePath = (page, city) => {
    if (window.__lsPagePath) return window.__lsPagePath(page);
    for (const a of document.querySelectorAll("a[href]")) {
      try { const u = new URL(a.href, location.href); const p = u.pathname.replace(/\/+$/, ""); if (u.origin === location.origin && p.endsWith("/" + page)) return p; } catch {}
    }
    return `/${city}/${page}`;
  };

  function criteriaFor(card, wide) {
    const price = Number(card.dataset.rawPrice || String(card.dataset.price || "").replace(/[^\d]/g, "")) || 0;
    const beds = Math.round(Number(card.dataset.beds)) || 0;
    const type = typeKey(card.dataset.type || card.dataset.propertyType);
    const area = wide ? "" : String(card.dataset.area || "").replace(/-/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    const step = 25000;
    const minPrice = price ? Math.max(0, Math.floor((price * 0.85) / step) * step) : 0;
    const maxPrice = price ? Math.ceil((price * 1.15) / step) * step : 0;
    return { type, area, beds: type === "land" ? 0 : beds, minPrice, maxPrice, city: pageCity(card) };
  }

  function apiUrl(c, limit) {
    const p = new URLSearchParams({ city: c.city, type: c.type, sort: "newest", markers: "0", offset: "0", limit: String(limit) });
    if (c.area) p.set("area", c.area);
    if (c.minPrice) p.set("minPrice", String(c.minPrice));
    if (c.maxPrice) p.set("maxPrice", String(c.maxPrice));
    if (c.beds) { p.set("beds", String(c.beds)); if (c.beds < 4) p.set("bedsMode", "exact"); }
    return "/api/home-listings?" + p;
  }

  function pageUrl(c) {
    const p = new URLSearchParams();
    if (c.area) p.set("area", c.area);
    if (c.minPrice || c.maxPrice) p.set("price", `${Math.round(c.minPrice / 1000)}-${Math.round(c.maxPrice / 1000)}`);
    if (c.beds) p.set("beds", String(c.beds));
    if (devSite) p.set("siteDomain", devSite);
    const q = p.toString();
    return new URL(pagePath(TYPE_PAGE[c.type], c.city) + (q ? "?" + q : ""), location.origin).href;
  }

  const title = (s) => String(s || "").replace(/\b\w/g, (m) => m.toUpperCase());
  function describe(c) {
    const what = `${c.beds ? `${c.beds}${c.beds >= 4 ? "+" : ""} bed ` : ""}${TYPE_WORD[c.type]}`;
    const where = c.area ? ` in ${title(c.area)}` : "";
    const price = c.minPrice && c.maxPrice ? ` from ${k$(c.minPrice)} to ${k$(c.maxPrice)}` : "";
    return what + where + price;
  }

  // --- data ---------------------------------------------------------------------------------------------
  async function load(card, key) {
    if (cache.has(key)) return cache.get(key);
    const self = [card.dataset.listingId, card.dataset.mls, card.dataset.itemId].filter(Boolean).map(String);
    const isSelf = (l) => self.includes(String(l.id)) || (l.mls && self.includes(String(l.mls)));
    let result = null;
    for (const wide of [false, true]) {
      const c = criteriaFor(card, wide);
      if (wide && !criteriaFor(card, false).area) break; // already city-wide
      try {
        const r = await fetch(apiUrl(c, 10));
        if (!r.ok) continue;
        const d = await r.json();
        const list = (d.listings || []).filter((l) => !isSelf(l)).slice(0, 6);
        const total = Math.max(0, Number(d.total || 0) - ((d.listings || []).some(isSelf) ? 1 : 0));
        result = { c, list, total };
        if (list.length >= 3) break; // enough in the same area; otherwise widen to the whole city
      } catch {}
    }
    cache.set(key, result);
    return result;
  }

  // --- render -------------------------------------------------------------------------------------------
  function place() {
    const engage = document.getElementById("sheet-engage");
    if (!engage) return null;
    if (!section) { section = document.createElement("section"); section.id = "sheet-mlt"; section.setAttribute("aria-label", "More like this"); }
    // mlt-bottom-v1: last thing in the listing, after the details, so the top stays about this home
    const body = engage.parentElement;
    if (body && body.lastElementChild !== section) body.appendChild(section);
    return section;
  }

  const contact = () => { try { return JSON.parse(sessionStorage.getItem(CONTACT_KEY) || "null") || {}; } catch { return {}; } };
  const doneSet = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || "[]")); } catch { return new Set(); } };
  const markDone = (url) => { try { const s = doneSet(); s.add(url); localStorage.setItem(DONE_KEY, JSON.stringify([...s].slice(-50))); } catch {} };

  function draw(card, key, res) {
    if (current !== key || !place()) return;
    if (!res || !res.list.length) { section.hidden = true; return; }
    section.hidden = false;
    const { c, list, total } = res;
    const all = pageUrl(c);
    const already = doneSet().has(all);
    const mail = String(contact().email || ""); /* mlt-email-v1: alerts go by email */
    section.innerHTML = `
      <div class="mlt-head">
        <div>
          <span class="mlt-eyebrow">More like this</span>
          <h3>${nopeKey === key ? "Not this one? Here are similar homes" : `${total > list.length ? `${total} more` : "More"} ${esc(TYPE_WORD[c.type])} like this one`}</h3>
          <p class="mlt-sub">${esc(describe(c).replace(/^\w/, (m) => m.toUpperCase()))}</p>
        </div>
        ${total > list.length ? `<a class="mlt-all" href="${esc(all)}" data-astro-reload>See all ${total} →</a>` : ""}
      </div>
      <div class="mlt-row">${list.map((l) => `
        <button type="button" class="mlt-card" data-open="${esc(l.id || l.mls)}">
          ${l.image ? `<img class="mlt-img" src="${esc(l.image)}" alt="" loading="lazy" />` : `<span class="mlt-img"></span>`}
          <span class="mlt-body">
            <span class="mlt-price">${esc(l.price)}</span>
            <span class="mlt-meta">${[l.beds ? `${l.beds} bd` : "", l.baths ? `${l.baths} ba` : "", l.sqft ? `${Number(l.sqft).toLocaleString("en-CA")} sq ft` : ""].filter(Boolean).join(" · ")}</span>
            <span class="mlt-addr">${esc(String(l.address || "").split(",")[0])}${l.area ? ` · ${esc(title(l.area))}` : ""}</span>
          </span>
        </button>`).join("")}
      </div>
      <div class="mlt-alert${already ? " done" : ""}">
        <div class="mlt-alert-text">
          <b>${already ? "You're on the list for homes like this" : "Be first to see the next one"}</b>
          <small>${already ? "We'll let you know when a new one comes on the market." : "Get an email when a new home like this is listed, before it's everywhere else."}</small>
        </div>
        <form novalidate>
          <input type="email" inputmode="email" autocomplete="email" placeholder="Your email" value="${esc(mail)}" aria-label="Your email" />
          <button type="submit">Email me new ones</button>
        </form>
        ${already ? "" : `<p class="mlt-msg">Only new homes like this one. Stop anytime.</p>`}
      </div>`;

    section.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.open;
      try { window.__lsTrack?.("more_like_this_open", { from: key, to: id }); } catch {}
      if (window.__openListingById) window.__openListingById(id);
      else location.href = `${pagePath(TYPE_PAGE[c.type], c.city)}?listing_id=${encodeURIComponent(id)}`;
    }));

    section.querySelector("form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.currentTarget, input = form.querySelector("input"), btn = form.querySelector("button");
      const msg = section.querySelector(".mlt-msg");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) {
        msg.textContent = "Please enter your email address."; msg.classList.add("err"); input.focus(); return;
      }
      btn.disabled = true; btn.textContent = "Saving…"; msg.classList.remove("err");
      const address = String(card.dataset.address || "this home").split(",")[0].trim();
      const searchName = `Homes like ${address}`;
      const criteria = {
        url: all, area: c.area || "", propertyType: c.type,
        price: c.minPrice || c.maxPrice ? `${Math.round(c.minPrice / 1000)}-${Math.round(c.maxPrice / 1000)}` : "",
        beds: c.beds ? String(c.beds) : "", sort: "newest", likeListing: card.dataset.mls || card.dataset.listingId || "",
      };
      const known = contact();
      try {
        const r = await fetch("/api/intent-lead", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: known.name || "", email: input.value.trim(), phone: known.phone || "",
            city: c.city, slug: TYPE_PAGE[c.type], source: "saved_search", criteria, search_name: searchName,
            listing_url: location.href,
            message: `${searchName}\nMore like this: ${describe(c)}\nSearch URL: ${all}\nCriteria: ${JSON.stringify(criteria)}`,
          }),
        });
        if (!r.ok) throw new Error(String(r.status));
        try { sessionStorage.setItem(CONTACT_KEY, JSON.stringify({ ...known, email: input.value.trim() })); } catch {}
        markDone(all);
        const box = section.querySelector(".mlt-alert");
        box.classList.add("done");
        box.querySelector("b").textContent = "You're on the list for homes like this";
        box.querySelector("small").textContent = "We'll email you when a new one comes on the market.";
        msg.textContent = "";
      } catch {
        btn.disabled = false; btn.textContent = "Email me new ones";
        msg.textContent = "That didn't go through. Please try again."; msg.classList.add("err");
      }
    });
  }

  // mlt-bottom-v1: the "… more like this" pill jumps down to this section; tapping Nope brings it into view.
  const reveal = (asNope) => {
    if (!section || section.hidden) return false;
    if (asNope) {
      nopeKey = current; section.classList.add("is-nope");
      const h = section.querySelector("h3"); if (h) h.textContent = "Not this one? Here are similar homes";
    }
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    return true;
  };
  document.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null; if (!t) return;
    const pill = t.closest("#preview-sheet a.ls-link");
    if (pill && /more like this/i.test(pill.textContent || "") && reveal(false)) { e.preventDefault(); e.stopPropagation(); return; }
    if (t.closest("#preview-sheet .decision-btn--pass")) setTimeout(() => reveal(true), 350);
  }, true);

  window.renderMoreLikeThis = (card) => {
    if (!card) return;
    const key = String(card.dataset.mls || card.dataset.listingId || "").toLowerCase();
    if (!key || !place()) return;
    current = key;
    section.classList.toggle("is-nope", nopeKey === key);
    if (!cache.has(key)) {
      section.hidden = false;
      section.innerHTML = `<span class="mlt-eyebrow">More like this</span><div class="mlt-row"><div class="mlt-skel"></div><div class="mlt-skel"></div><div class="mlt-skel"></div></div>`;
    }
    load(card, key).then((res) => draw(card, key, res));
  };
})();
