      // ============================================================
// LEAFLET MAP REPLACEMENT
// Drop this entire block in place of the Google Maps <script is:inline> block
// in [slug].astro. Remove the existing Google Maps script block entirely.
// ============================================================

// --- Load Leaflet after the initial page paint ---
let leafletLoadStarted = false;

function loadLeaflet() {
  if (window.__leafletReady || leafletLoadStarted) return;

  leafletLoadStarted = true;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(link);

  const gestureLink = document.createElement("link");
  gestureLink.rel = "stylesheet";
  gestureLink.href = "https://unpkg.com/leaflet-gesture-handling@1.2.2/dist/leaflet-gesture-handling.min.css";
  document.head.appendChild(gestureLink);

  const script = document.createElement("script");
  script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  script.async = true;

  script.onload = () => {
    const gestureScript = document.createElement("script");
    gestureScript.src = "https://unpkg.com/leaflet-gesture-handling@1.2.2/dist/leaflet-gesture-handling.min.js";
    gestureScript.async = true;

    gestureScript.onload = () => {
      if (window.GestureHandling && !window.__gestureHandlingRegistered) {
        L.Map.addInitHook("addHandler", "gestureHandling", GestureHandling);
        window.__gestureHandlingRegistered = true;
      }

      window.__leafletReady = true;
    };

    document.body.appendChild(gestureScript);
  };

  document.body.appendChild(script);
}
function scheduleLeafletLoad() {
  loadLeaflet();
}

// Leaflet is loaded only when an interactive map is requested.

function waitForLeaflet(callback) {
  if (window.__leafletReady) {
    callback();
    return;
  }

  loadLeaflet();

  let attempts = 0;
  const maxAttempts = 200;

  const check = () => {
    if (window.__leafletReady) {
      callback();
      return;
    }

    attempts += 1;

    if (attempts < maxAttempts) {
      window.setTimeout(check, 50);
    }
  };

  check();
}

function initTypeHeroMap() {
  const heroMapEl = document.getElementById("type-hero-map");

  if (
    document.querySelector(".type-hero .area-hero-visual")
  ) {
    return;
  }

  if (!heroMapEl || heroMapEl.dataset.mapReady === "true") {
    return;
  }

  waitForLeaflet(() => {
    if (!document.body.contains(heroMapEl)) return;

    const listingCards = Array.from(
      document.querySelectorAll(".grid .card[data-lat][data-lng]")
    );

    const cardPoints = listingCards
      .map((card) => {
        const lat = Number(card.dataset.lat || "");
        const lng = Number(card.dataset.lng || "");

        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          !lat ||
          !lng
        ) {
          return null;
        }

        return {
          lat,
          lng,
          price:
            card.querySelector(".price")?.textContent?.trim() || "",
          address:
            card.querySelector(".address")?.textContent?.trim() || "",
          image:
            card.dataset.image ||
            card.querySelector("img")?.src ||
            "",
          listingId:
            card.dataset.listingId ||
            card.dataset.mls ||
            "",
        };
      })
      .filter(Boolean);

    let remainingPoints = [];

    try {
      const remainingDataEl =
        document.getElementById("remaining-listings-data");

      const remainingListings = JSON.parse(
        remainingDataEl?.textContent || "[]"
      );

      remainingPoints = remainingListings
        .map((listing) => {
          const lat = Number(listing.lat || "");
          const lng = Number(listing.lng || "");

          if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            !lat ||
            !lng
          ) {
            return null;
          }

          return {
            lat,
            lng,
            price: listing.price
              ? (Number.isFinite(Number(listing.price)) ? `$${Number(listing.price).toLocaleString()}` : String(listing.price))
              : "",
            address:
              typeof listing.address === "string"
                ? listing.address
                : "",
            image: listing.image || "",
            listingId:
              listing.id ||
              listing.mls_number ||
              "",
          };
        })
        .filter(Boolean);
    } catch (error) {
      console.warn(
        "Could not parse remaining listings for hero map:",
        error
      );
    }

    const points = [...cardPoints, ...remainingPoints];

    if (!points.length) {
      heroMapEl.innerHTML = `
        <div style="
          height:100%;
          display:grid;
          place-items:center;
          padding:24px;
          color:#6b7280;
          font-size:.85rem;
          text-align:center;
        ">
          Map locations are not available for these listings.
        </div>
      `;
      return;
    }

    heroMapEl.dataset.mapReady = "true";

const heroMap = L.map(heroMapEl, {
  zoomControl: false,
  attributionControl: false,
  scrollWheelZoom: false,
  doubleClickZoom: true,
  dragging: !L.Browser.mobile,
  touchZoom: true,
  tap: true,
});

if (L.Browser.mobile) {
  heroMap.dragging.disable();
}

    L.tileLayer(window.__JAWG_TILE_URL__, { maxZoom: 19, attribution: window.__JAWG_ATTRIBUTION__ }).addTo(heroMap);

    L.control
      .zoom({
        position: "topright",
      })
      .addTo(heroMap);

    const heroMarkerIcon = L.divIcon({
      className: "",
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -10],
      html: `
        <div style="
          width:24px;
          height:24px;
          display:grid;
          place-items:center;
          border:3px solid rgba(255,255,255,.96);
          border-radius:50%;
          background:${accentColor};
          color:#fff;
          box-shadow:0 5px 14px rgba(18,58,90,.28);
          font-size:10px;
          font-weight:900;
        "><span style="width:6px;height:6px;border-radius:50%;background:#fff;display:block;"></span></div>
      `,
    });

    const bounds = L.latLngBounds([]);

    points.forEach((point) => {
      const marker = L.marker(
        [point.lat, point.lng],
        { icon: heroMarkerIcon }
      ).addTo(heroMap);

      marker.bindPopup(
        `
          <div style="
            width:240px;
            overflow:hidden;
            border-radius:9px;
            font-family:DM Sans,system-ui,sans-serif;
            background:#fff;
          ">
            ${
              point.image
                ? `<img
                    src="${point.image}"
                    alt="${point.address || "Listing"}"
                    style="
                      display:block;
                      width:100%;
                      height:132px;
                      object-fit:cover;
                      background:#eef1f3;
                    "
                  />`
                : ""
            }

            <div style="padding:13px 14px 14px;">
              ${
                point.price
                  ? `<strong style="
                      display:block;
                      margin-bottom:4px;
                      color:#172033;
                      font-size:1rem;
                      line-height:1.2;
                    ">${point.price}</strong>`
                  : ""
              }

              ${
                point.address
                  ? `<span style="
                      display:block;
                      margin-bottom:11px;
                      color:#687080;
                      font-size:.78rem;
                      line-height:1.4;
                    ">${point.address}</span>`
                  : ""
              }

              <a
                href="#type-listings"
                data-map-listing-id="${point.listingId || ""}"
                onclick="event.preventDefault();event.stopPropagation();document.querySelector('[data-listing-id=&quot;${point.listingId || ""}&quot;]')?.click();"
                ontouchend="event.preventDefault();event.stopPropagation();document.querySelector('[data-listing-id=&quot;${point.listingId || ""}&quot;]')?.click();"
                style="
                  display:inline-flex;
                  align-items:center;
                  justify-content:center;
                  min-height:36px;
                  padding:0 14px;
                  border-radius:6px;
                  background:${accentColor};
                  color:#fff;
                  font-size:.78rem;
                  font-weight:750;
                  text-decoration:none;
                "
              >
                View listing
              </a>
            </div>
          </div>
        `,
        {
          closeButton: true,
          offset: [0, -8],
          maxWidth: 260,
          minWidth: 240,
        }
      );


      bounds.extend([point.lat, point.lng]);
    });

    if (bounds.isValid()) {
      heroMap.fitBounds(bounds, {
        paddingTopLeft: [205, 34],
        paddingBottomRight: [34, 34],
        maxZoom: 13,
      });
    }

    setTimeout(() => {
      heroMap.invalidateSize();
    }, 150);
  });
}

function prepareTypeHeroMap() {
  const heroMapEl =
    document.getElementById("type-hero-map");

  if (
    !heroMapEl ||
    heroMapEl.dataset.mapReady === "true" ||
    heroMapEl.dataset.mapDeferred === "true"
  ) {
    return;
  }

  heroMapEl.dataset.mapDeferred = "true";

  const useFeaturedHero =
  Boolean(document.querySelector(".area-intelligence")) ||
  Boolean(document.querySelector(".type-hero"));

  if (useFeaturedHero) {
    const allFeaturedCards = Array.from(
        document.querySelectorAll(".original-card")
      ).filter(
        (card) => card instanceof HTMLElement
      );

      // Prefer actual homes over land/lots for the hero; fall back to everything (e.g. Lot / Land pages).
      const isLandCard = (card) => /^(land|lots?|vacant land)$/i.test(String(card.dataset.type || "").trim());
      // land-hero-v1: on a page that's mostly land (Lot / Land), the lots ARE the homes; don't narrow to the odd house-typed lot
      const mostlyLand = allFeaturedCards.filter(isLandCard).length * 2 >= allFeaturedCards.length;
      const homeFeaturedCards = mostlyLand ? allFeaturedCards : allFeaturedCards.filter((card) => !isLandCard(card));

      const __withPhoto = (list) => list.filter((card) => { const im = String(card.dataset.image || "").trim(); return im && !/placehold\.co/i.test(im); }); const featuredCards = __withPhoto(homeFeaturedCards).length > 1 ? __withPhoto(homeFeaturedCards) : (__withPhoto(allFeaturedCards).length > 0 ? __withPhoto(allFeaturedCards) : allFeaturedCards);

    const rotationKey =
      `featured-listing-index:${window.location.pathname}`;

    let previousFeaturedIndex = -1;

    try {
      previousFeaturedIndex = Number(
        sessionStorage.getItem(rotationKey) || "-1"
      );
    } catch {
      previousFeaturedIndex = -1;
    }

    const featuredIndex =
      featuredCards.length > 0
        ? (previousFeaturedIndex + 1) % featuredCards.length
        : 0;

    const featuredCard =
      featuredCards[featuredIndex] || null;

    try {
      sessionStorage.setItem(
        rotationKey,
        String(featuredIndex)
      );
    } catch {
      // Ignore storage failures.
    }

    let listingImages = [];

    if (featuredCard instanceof HTMLElement) {
      try {
        const parsedImages = JSON.parse(
          featuredCard.dataset.images || "[]"
        );

        if (Array.isArray(parsedImages)) {
          listingImages = [
            ...new Set(
              parsedImages
                .map((image) =>
                  String(image || "").trim()
                )
                .filter(Boolean)
            ),
          ];
        }
      } catch (error) {
        console.warn(
          "Could not parse featured listing images:",
          error
        );
      }
    }

    const savedNeighbourhoodImage =
      heroMapEl.dataset.areaHeroImage?.trim() || "";

    const fallbackImage =
      listingImages[0] ||
      savedNeighbourhoodImage ||
      "/images/maps/nanaimo-static-map.webp";

    // All collage images belong to one featured listing.
    const imageOne =
      listingImages[0] ||
      savedNeighbourhoodImage ||
      fallbackImage;

    const normalizeComparableImage = (value) =>
      String(value || "")
        .trim()
        .replace(/[?#].*$/, "");

    const mainImageKey =
      normalizeComparableImage(imageOne);

    const supportingImages = [
      ...new Set(
        listingImages
          .filter(Boolean)
          .filter(
            (image) =>
              normalizeComparableImage(image) !==
              mainImageKey
          )
      ),
    ];

    const imageTwo =
      supportingImages[0] ||
      imageOne;

    const imageThree =
      supportingImages[1] ||
      supportingImages[0] ||
      imageOne;

    const featuredBadges = [];

    if (featuredCard instanceof HTMLElement) {
      const listedAtValue =
        featuredCard.dataset.listedAt || "";

      const listedAt = listedAtValue
        ? new Date(listedAtValue)
        : null;

      if (listedAt && Number.isFinite(listedAt.getTime())) {
        const ageDays =
          (Date.now() - listedAt.getTime()) / 86400000;

        if (ageDays >= 0 && ageDays < 1) {
          featuredBadges.push({
            label: "New today",
            className: "new",
          });
        } else if (ageDays >= 0 && ageDays < 7) {
          featuredBadges.push({
            label: "New this week",
            className: "new",
          });
        }
      }

      if (featuredCard.dataset.hasFloorplan === "true") {
        featuredBadges.push({
          label: "Floorplan",
          className: "floorplan",
        });
      }

      if (featuredCard.dataset.hasUpdatedKitchen === "true") {
        featuredBadges.push({
          label: "Updated kitchen",
          className: "updated",
        });
      }

      if (featuredCard.dataset.hasDetachedShop === "true") {
        featuredBadges.push({
          label: "Detached shop",
          className: "shop",
        });
      }

      if (featuredCard.dataset.primaryOnMain === "true") {
        featuredBadges.push({
          label: "Primary on main",
          className: "layout",
        });
      }
    }

    const featuredBadgesMarkup =
      featuredBadges
        .slice(0, 3)
        .map(
          (badge) => `
            <span
              class="area-hero-feature-badge area-hero-feature-badge--${badge.className}"
            >
              ${badge.label}
            </span>
          `
        )
        .join("");

    const statCards = Array.from(
      document.querySelectorAll(".stat-card")
    );

    const statValue = (index, fallback) =>
      statCards[index]
        ?.querySelector(".stat-value")
        ?.textContent
        ?.trim() || fallback;

    const statLabel = (index, fallback) =>
      statCards[index]
        ?.querySelector(".stat-label")
        ?.textContent
        ?.trim() || fallback;

    const optimizeCollageImage = (
      value,
      width,
      quality = 68
    ) => {
      const image = String(value || "").trim();

      if (!image) return "";

      return window.__optImg ? window.__optImg(image, width, Math.round(width * 0.625), quality) : image;
    };

    heroMapEl.innerHTML = `
      <div
        class="area-hero-visual"
        data-featured-hero-listing
        role="button"
        tabindex="0"
        aria-label="View featured home"
      >
        <div class="area-hero-collage">
          <img
            class="area-hero-collage__main"
            src="${optimizeCollageImage(imageOne, 960, 68)}"
            alt=""
            loading="eager"
            fetchpriority="high"
            decoding="async"
          />

          <img
            class="area-hero-collage__secondary"
            src="${optimizeCollageImage(imageTwo, 400, 64)}"
            alt=""
            loading="lazy"
            decoding="async"
          />

          <img
            class="area-hero-collage__secondary"
            src="${optimizeCollageImage(imageThree, 400, 64)}"
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>

        <div class="area-hero-visual__shade"></div>

        <div class="area-hero-visual__label">
          <span>Featured home</span>

          ${
            featuredBadgesMarkup
              ? `<div class="area-hero-feature-badges">
                   ${featuredBadgesMarkup}
                 </div>`
              : ""
          }

          <strong>View this listing &rarr;</strong>
        </div>
      </div>
    `;

    const featuredHero =
      heroMapEl.querySelector(
        "[data-featured-hero-listing]"
      );

    let heroCurrentCard = featuredCard;
    // area-hero-credit-v1: an MLS® photo in the hero is credited to its listing brokerage
    const setHeroCredit = (card) => {
      if (!(featuredHero instanceof HTMLElement)) return;
      const box = featuredHero; // area-hero-credit-v2: in the photo's top-right corner, not inside the info box
      let el = featuredHero.querySelector(".area-hero-credit");
      const t = String(card?.querySelector?.(".card-brokerage")?.textContent || "").replace(/\s+/g, " ").trim();
      if (!el) { el = document.createElement("div"); el.className = "area-hero-credit"; box.appendChild(el); }
      el.textContent = t ? "Photo: MLS\u00ae listing \u00b7 " + t : "Photo: MLS\u00ae listing";
    };
    setHeroCredit(featuredCard);
const openFeaturedListing = () => {
  const card = heroCurrentCard || featuredCard;
  if (!(card instanceof HTMLElement)) return;
  if (typeof window.openSheet === "function") {
    window.openSheet(card);
  } else {
    card.click();
  }
};
// hero-stepper-v1: step through listings in the hero
(() => {
  if (!(featuredHero instanceof HTMLElement) || featuredCards.length < 2) return;
  const n = featuredCards.length;
  const wrap = (i) => ((i % n) + n) % n;
  let idx = wrap(featuredIndex);
  const imgsOf = (card) => {
    try {
      const a = JSON.parse(card?.dataset?.images || "[]");
      return Array.isArray(a) ? a.map((s) => String(s || "").trim()).filter(Boolean) : [];
    } catch { return []; }
  };
  const firstImg = (i) => imgsOf(featuredCards[wrap(i)])[0] || "";
  const mainImg = featuredHero.querySelector(".area-hero-collage__main");
  const thumbs = Array.from(featuredHero.querySelectorAll(".area-hero-collage__secondary"));
  const label = featuredHero.querySelector(".area-hero-visual__label > span");
  const badges = featuredHero.querySelector(".area-hero-feature-badges");
  const labelBox = featuredHero.querySelector(".area-hero-visual__label");
  let details = featuredHero.querySelector(".hero-step-details");
  if (!details && labelBox) { details = document.createElement("div"); details.className = "hero-step-details"; labelBox.insertBefore(details, labelBox.querySelector("strong")); }
  const preload = (src) => { if (!src) return; const im = new Image(); im.decoding = "async"; im.src = src; };
  if (getComputedStyle(featuredHero).position === "static") featuredHero.style.position = "relative";
  if (mainImg) mainImg.style.transition = "opacity .2s ease";
  const render = (animate) => {
    heroCurrentCard = featuredCards[idx];
    const src = firstImg(idx);
    if (mainImg && src) {
      const next = optimizeCollageImage(src, 960, 68);
      if (animate && mainImg.getAttribute("src") !== next) {
        mainImg.style.opacity = "0.35";
        mainImg.onload = () => { mainImg.style.opacity = "1"; };
      }
      mainImg.src = next;
    }
    const own = imgsOf(featuredCards[idx]);
    thumbs.forEach((t, k) => {
      const ts = own[k + 1] || "";
      t.hidden = !ts;
      if (ts) t.src = optimizeCollageImage(ts, 400, 64);
      t.loading = "eager";
    });
    const c = featuredCards[idx];
    if (details && c) {
      const d = c.dataset;
      const sq = Number(String(d.sqft || "").replace(/[^\d.]/g, ""));
      const facts = [
        d.beds && d.beds !== "-" ? `${d.beds} bd` : "",
        d.baths && d.baths !== "-" ? `${d.baths} ba` : "",
        sq ? `${sq.toLocaleString("en-CA")} sq ft` : "",
      ].filter(Boolean).join(" · ");
      details.innerHTML = "";
      const mk = (cls, txt) => { if (!txt) return; const el = document.createElement("div"); el.className = cls; el.textContent = txt; details.appendChild(el); };
      mk("hero-step-details__price", d.price || "");
      mk("hero-step-details__address", d.address || "");
      mk("hero-step-details__facts", facts);
    }
    if (label) label.hidden = true;
    setHeroCredit(c);
    const bd = c ? c.dataset : {};
    let ageDays = String(bd.dom || "").trim() !== "" && Number.isFinite(Number(bd.dom)) ? Number(bd.dom) : NaN;
    if (!Number.isFinite(ageDays) && bd.listedAt) { const t0 = new Date(bd.listedAt).getTime(); if (Number.isFinite(t0)) ageDays = (Date.now() - t0) / 86400000; }
    const num = (v) => Number(String(v || "").replace(/[^\d.]/g, ""));
    const op = num(bd.originalPrice), rp = num(bd.rawPrice);
    const list = [];
    if (op > 0 && rp > 0 && rp < op) list.push(["Price reduced", "reduced"]);
    if (Number.isFinite(ageDays) && ageDays >= 0 && ageDays <= 7) list.push(["New this week", "new"]);
    const bom = bd.backOnMarket ? new Date(bd.backOnMarket).getTime() : NaN;
    if (Number.isFinite(bom) && (Date.now() - bom) / 86400000 <= 14) list.push(["Back on market", "back"]);
    if (bd.waterfront === "true") list.push(["Waterfront", "view"]);
    else if (bd.oceanView === "true") list.push(["Ocean view", "view"]);
    const yb = num(bd.yearBuilt);
    if (yb && yb >= new Date().getFullYear() - 1) list.push(["New build", "build"]);
    { let ac = num(bd.lotAcres); if (!ac && bd.lotSize) { const ls = String(bd.lotSize).toLowerCase(); ac = /acre/.test(ls) ? num(ls) : (/ft/.test(ls) ? num(ls) / 43560 : 0); } if (ac >= 1) list.push(["Acreage", "land"]); }
    if (bd.hasFloorplan === "true") list.push(["Floorplan", "info"]);
    if (bd.primaryOnMain === "true") list.push(["Primary on main", "info"]);
    if (bd.hasUpdatedKitchen === "true") list.push(["Updated kitchen", "info"]);
    if (bd.hasDetachedShop === "true") list.push(["Detached shop", "info"]);
    let bx = labelBox ? labelBox.querySelector(".area-hero-feature-badges") : null;
    if (!bx && labelBox) { bx = document.createElement("div"); bx.className = "area-hero-feature-badges"; labelBox.prepend(bx); }
    if (bx) bx.innerHTML = list.slice(0, 2).map(([txt, k]) => `<span class="hero-badge hero-badge--${k}">${txt}</span>`).join("");
    preload(optimizeCollageImage(firstImg(idx + 1), 960, 68));
    preload(optimizeCollageImage(imgsOf(featuredCards[wrap(idx + 1)])[1] || "", 400, 64));
  };
  let atEnd = false;
  const lastIdx = wrap(featuredIndex - 1);
  const total = String(statValue(0, "") || "").trim();
  const endEl = document.createElement("div");
  endEl.className = "hero-step-end";
  endEl.hidden = true;
  endEl.innerHTML = `<div class="hero-step-end__inner"><div class="hero-step-end__title">You've seen the highlights</div><button type="button" class="hero-step-end__btn">See all ${/^\d[\d,]*$/.test(total) ? total + " " : ""}homes &darr;</button><button type="button" class="hero-step-end__again">Start over</button></div>`;
  endEl.addEventListener("click", (e) => e.stopPropagation());
  endEl.addEventListener("keydown", (e) => e.stopPropagation());
  featuredHero.appendChild(endEl);
  const go = (i) => {
    const dir = i > idx ? 1 : -1;
    if (atEnd) { atEnd = false; endEl.hidden = true; if (dir > 0) idx = wrap(featuredIndex); render(true); return; }
    if (dir > 0 && idx === lastIdx) { atEnd = true; endEl.hidden = false; return; }
    idx = wrap(idx + dir);
    render(true);
  };
  endEl.querySelector(".hero-step-end__btn").addEventListener("click", () => {
    const heroBottom = featuredHero.getBoundingClientRect().bottom;
    const target = Array.from(document.querySelectorAll(".card")).find((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top > heroBottom; });
    if (!target) return;
    const navH = document.querySelector(".site-nav")?.offsetHeight || 60;
    const barH = document.querySelector(".shared-listing-filter-bar")?.offsetHeight || 78;
    const want = () => target.getBoundingClientRect().top + window.scrollY - (navH + barH + 40); let goal = want(); window.scrollTo({ top: goal, behavior: "smooth" }); const onScroll = () => { const g = want(); if (Math.abs(g - goal) > 4) { goal = g; window.scrollTo({ top: goal, behavior: "smooth" }); } }; addEventListener("scroll", onScroll, { passive: true });
    const land = () => {
      const tops = Array.from(document.querySelectorAll("body *")).filter((el) => { const p = getComputedStyle(el).position; if (p !== "fixed" && p !== "sticky") return false; const r = el.getBoundingClientRect(); return r.height > 0 && r.width > innerWidth * 0.5 && r.top < 120 && r.bottom < innerHeight / 2; }).map((el) => el.getBoundingClientRect().bottom);
      const delta = target.getBoundingClientRect().top - (Math.max(0, ...tops) + 40);
      if (Math.abs(delta) > 4) window.scrollBy({ top: delta, behavior: "smooth" });
    };
    let landed = false;
    const once = () => { if (landed) return; landed = true; removeEventListener("scroll", onScroll); land(); };
    addEventListener("scrollend", once, { once: true });
    setTimeout(once, 1400);
  });
  endEl.querySelector(".hero-step-end__again").addEventListener("click", () => go(idx + 1));

  const makeBtn = (dir) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", dir < 0 ? "Previous home" : "Next home");
    b.innerHTML = dir < 0 ? "&lsaquo;" : "&rsaquo;";
    b.style.cssText = `position:absolute;top:50%;${dir < 0 ? "left" : "right"}:12px;transform:translateY(-50%);z-index:4;width:40px;height:40px;border-radius:999px;border:1px solid rgba(255,255,255,.5);background:rgba(14,20,24,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#fff;font-size:26px;line-height:1;display:grid;place-items:center;cursor:pointer;padding:0 0 3px;`;
    b.addEventListener("click", (e) => { e.stopPropagation(); go(idx + dir); });
    b.addEventListener("keydown", (e) => e.stopPropagation());
    featuredHero.appendChild(b);
  };
  makeBtn(-1);
  makeBtn(1);
  featuredHero.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
  });
  let sx = 0, sy = 0, swiped = false;
  featuredHero.addEventListener("touchstart", (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; swiped = false; }, { passive: true });
  featuredHero.addEventListener("touchend", (e) => {
    const p = e.changedTouches[0];
    const dx = p.clientX - sx, dy = p.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; go(idx + (dx < 0 ? 1 : -1)); }
  }, { passive: true });
  featuredHero.addEventListener("click", (e) => {
    if (swiped) { swiped = false; e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  render(false);
})();

    featuredHero?.addEventListener(
      "click",
      openFeaturedListing
    );

    featuredHero?.addEventListener(
      "keydown",
      (event) => {
        if (
          event.key === "Enter" ||
          event.key === " "
        ) {
          event.preventDefault();
          openFeaturedListing();
        }
      }
    );

    return;
  }

  heroMapEl.innerHTML = `
    <div style="
      position:absolute;
      inset:0;
      display:grid;
      place-items:center;
      overflow:hidden;
      background:#e8f0f3;
    ">
      <img
        src="/images/maps/nanaimo-static-map.webp"
        alt=""
        width="900"
        height="560"
        loading="eager"
        decoding="async"
        aria-hidden="true"
        style="
          position:absolute;
          inset:0;
          width:100%;
          height:100%;
          object-fit:cover;
          opacity:.68;
        "
      />

      <div style="
        position:relative;
        z-index:1;
        width:min(290px,calc(100% - 36px));
        padding:20px;
        border:1px solid rgba(23,32,51,.12);
        border-radius:12px;
        background:rgba(255,255,255,.92);
        box-shadow:0 12px 34px rgba(23,32,51,.12);
        text-align:center;
        backdrop-filter:blur(8px);
      ">
        <p style="
          margin:0 0 5px;
          color: var(--accent-text, var(--accent));
          font-size:.66rem;
          font-weight:850;
          letter-spacing:.12em;
          text-transform:uppercase;
        ">
          Explore the listings
        </p>

        <strong style="
          display:block;
          margin-bottom:12px;
          color:#172033;
          font-family:Georgia,'Times New Roman',serif;
          font-size:1.2rem;
          font-weight:500;
          line-height:1.2;
        ">
          View homes on the map
        </strong>

        <button
          type="button"
          data-load-type-hero-map
          style="
            min-height:42px;
            padding:0 18px;
            border:0;
            border-radius:7px;
            background:var(--accent);
            color: var(--on-accent, #fff);
            font:inherit;
            font-size:.78rem;
            font-weight:800;
            cursor:pointer;
          "
        >
          Open interactive map
        </button>

        <small style="
          display:block;
          margin-top:9px;
          color:#6b7280;
          font-size:.58rem;
          line-height:1.2;
        ">
          Map &copy; OpenStreetMap contributors
        </small>
      </div>
    </div>
  `;

  const loadButton =
    heroMapEl.querySelector(
      "[data-load-type-hero-map]"
    );

  loadButton?.addEventListener(
    "click",
    () => {
      heroMapEl.innerHTML = "";
      heroMapEl.dataset.mapDeferred = "false";

      initTypeHeroMap();
    },
    { once: true }
  );
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    prepareTypeHeroMap,
    { once: true }
  );
} else {
  prepareTypeHeroMap();
}

// --- State ---
const intentMapEl = document.getElementById("intent-map");
const gridEl = document.querySelector(".grid");
const listViewBtn = document.getElementById("list-view-btn");
const mapViewBtn = document.getElementById("map-view-btn");

let leafletMap = null;
let listingMarkers = [];
let listingMarkerLayer = null;
let listingsVisible = true;
let markerClusterLoadPromise = null;

function ensureMarkerCluster() {
  if (typeof window.L?.markerClusterGroup === "function") {
    return Promise.resolve();
  }

  if (markerClusterLoadPromise) {
    return markerClusterLoadPromise;
  }

  markerClusterLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");

    script.src =
      "https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js";

    script.onload = () => {
      if (typeof window.L?.markerClusterGroup === "function") {
        resolve();
      } else {
        reject(
          new Error("MarkerCluster loaded without registering.")
        );
      }
    };

    script.onerror = () => {
      reject(new Error("MarkerCluster failed to load."));
    };

    document.head.appendChild(script);
  });

  return markerClusterLoadPromise;
}
let amenityMarkers = [];
let polygonLayer = null;
let maskLayer = null;
let selectedAreaBoundaryLayer = null;
let selectedAreaHaloLayer = null;
let selectedAreaHaloMap = null;
let selectedAreaHaloZoomHandler = null;
let refinedLeafletMap = null;
let refinedMarkers = [];
let currentIntentMapBounds = null;

const searchAreaGeojsonRaw = JSON.parse(
  document.querySelector("[data-search-area-geojson]")?.dataset.searchAreaGeojson || "null"
);

const searchAreaGeojson =
  searchAreaGeojsonRaw?.type === "Feature"
    ? searchAreaGeojsonRaw.geometry
    : searchAreaGeojsonRaw;

const mapAreaBoundaries = (() => {
  try {
    return JSON.parse(
      document.getElementById("map-area-boundaries-data")?.textContent || "[]"
    );
  } catch {
    return [];
  }
})();

const accentColor = getComputedStyle(document.documentElement)
  .getPropertyValue("--accent").trim() || "#2f6f73";

const amenityCategoryMap = {
  schools: "schools",
  grocery: "grocery",
  transit: "transit",
  parks: "parks",
  restaurants: "restaurants",
  medical: "medical",

  childcare: "childcare",
  playgrounds: "playgrounds",
  recreation: "recreation",
  trails: "trails",
  beaches: "beaches",
  golf: "golf",
  marinas: "marina",
  "ev-charging": "ev_charging",
};

// --- Helpers ---
function getCardLatLng(card) {
  const lat = Number(card.dataset.lat || "");
  const lng = Number(card.dataset.lng || "");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return null;
  return [lat, lng];
}

function makeListingIcon() {
  return L.divIcon({
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -10],
    html: `
      <div style="
        width:24px;
        height:24px;
        display:grid;
        place-items:center;
        border:3px solid rgba(255,255,255,.96);
        border-radius:50%;
        background:${accentColor};
        box-shadow:0 5px 14px rgba(18,58,90,.28);
      ">
        <span style="
          width:6px;
          height:6px;
          display:block;
          border-radius:50%;
          background:#fff;
        "></span>
      </div>
    `,
  });
}

function makeAmenityIcon(number) {
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width:36px;
        height:36px;
        display:grid;
        place-items:center;
        border-radius:50%;
        background:#fff;
        border:4px solid ${accentColor};
        color:${accentColor};
        font-family:'DM Sans',system-ui,sans-serif;
        font-size:17px;
        font-weight:800;
        line-height:1;
        box-shadow:0 2px 7px rgba(0,0,0,.28);
      ">${number}</div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -20],
  });
}

function makeUnnamedAmenityIcon() {
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width:18px;
        height:18px;
        border-radius:50%;
        background:${accentColor};
        border:3px solid #fff;
        box-shadow:0 2px 6px rgba(0,0,0,.32);
      "></div>
    `,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -12],
  });
}

function buildListingPopup(card) {
  let imgs = [];

  try {
    imgs = JSON.parse(card.dataset.images || "[]").filter(Boolean);
  } catch {}

  if (!imgs.length && card.dataset.image) {
    imgs = [card.dataset.image];
  }

  const firstImage = imgs[0] || "";
  const image =
    typeof firstImage === "string"
      ? firstImage
      : firstImage?.mediumRes ||
        firstImage?.highRes ||
        firstImage?.lowRes ||
        firstImage?.url ||
        "";

  const listingId =
    card.dataset.listingId ||
    card.dataset.mls ||
    "";

  return `
    <div style="
      width:240px;
      overflow:hidden;
      border-radius:9px;
      background:#fff;
      font-family:DM Sans,system-ui,sans-serif;
    ">
      ${
        image
          ? `<img
              src="${image}"
              alt="${card.dataset.address || "Listing"}"
              style="
                display:block;
                width:100%;
                height:132px;
                object-fit:cover;
                background:#eef1f3;
              "
            />`
          : ""
      }

      <div style="padding:13px 14px 14px;">
        <strong style="
          display:block;
          margin-bottom:4px;
          color:#172033;
          font-size:1rem;
          line-height:1.2;
        ">
          ${card.dataset.price || ""}
        </strong>

        <span style="
          display:block;
          margin-bottom:5px;
          color:#687080;
          font-size:.78rem;
          line-height:1.4;
        ">
          ${card.dataset.address || ""}
        </span>

        <span style="
          display:block;
          margin-bottom:11px;
          color:#9c9590;
          font-size:.74rem;
        ">
          ${card.dataset.beds || "-"} bd &nbsp;|&nbsp; ${card.dataset.baths || "-"} ba
        </span>

        <button
          type="button"
          data-map-listing-id="${listingId}"
          style="
            display:inline-flex;
            align-items:center;
            justify-content:center;
            min-height:36px;
            padding:0 14px;
            border:0;
            border-radius:6px;
            background:${accentColor};
            color:#fff;
            font-family:inherit;
            font-size:.78rem;
            font-weight:750;
            cursor:pointer;
          "
        >
          View listing
        </button>
      </div>
    </div>
  `;
}

// --- Draw polygon ---
// Keep listing-popup actions reliable when Leaflet rebuilds popup DOM.
if (!window.__mapListingPopupClickBound) {
  window.__mapListingPopupClickBound = true;

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      const button =
        target instanceof Element
          ? target.closest("[data-map-listing-id]")
          : null;

      if (!button) return;

      const listingId = String(
        button.getAttribute("data-map-listing-id") || ""
      ).trim();

      const card = window.__mapListingCards?.[listingId];
      if (!card || typeof window.openSheet !== "function") return;

      event.preventDefault();
      event.stopPropagation();
      leafletMap?.closePopup();
      window.openSheet(card);
    },
    true
  );
}
function drawSearchPolygon(map) {
  const currentSlug = String(
    document.querySelector("[data-slug]")?.dataset.slug || ""
  )
    .trim()
    .toLowerCase();

  const savedBoundary = mapAreaBoundaries.find(
    (boundary) =>
      String(boundary.slug || "").trim().toLowerCase() === currentSlug
  );

  let geometry = searchAreaGeojson || savedBoundary?.polygon || null;

  if (typeof geometry === "string") {
    try {
      geometry = JSON.parse(geometry);
    } catch {
      geometry = null;
    }
  }

  if (!geometry?.type) return null;

  polygonLayer = L.geoJSON(geometry, {
    interactive: false,
    style: {
      color: accentColor,
      weight: 2,
      opacity: 0.82,
      fillColor: accentColor,
      fillOpacity: 0.09,
      dashArray: "5 5",
    },
  }).addTo(map);

  const bounds = polygonLayer.getBounds();

  return bounds.isValid() ? bounds : null;
}

function drawSelectedAreaBoundaries(map) {
  if (selectedAreaHaloMap && selectedAreaHaloZoomHandler) {
    selectedAreaHaloMap.off("zoomend", selectedAreaHaloZoomHandler);
  }
  selectedAreaHaloMap = null;
  selectedAreaHaloZoomHandler = null;
  selectedAreaHaloLayer?.remove();
  selectedAreaHaloLayer = null;
  selectedAreaBoundaryLayer?.remove();
  selectedAreaBoundaryLayer = null;

  const select = document.querySelector(".area-filter-select");
  const selectedFromControl = select instanceof HTMLSelectElement
    ? Array.from(select.selectedOptions)
        .map((option) => String(option.value || "").trim().toLowerCase())
        .filter((value) => value && value !== "all")
    : [];

  // The custom multi-select is progressively enhanced. On first map paint
  // its hidden native select may not yet reflect the URL, so use both.
  const selectedFromUrl = new URLSearchParams(window.location.search)
    .getAll("area")
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);

  const normalise = (value) => String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  // URLSearchParams turns `north+nanaimo` into `north nanaimo`, while
  // boundaries are usually stored as `north-nanaimo`. Compare normalised
  // forms so both labels match the same boundary.
  const selectedValues = Array.from(
    new Set([...selectedFromControl, ...selectedFromUrl].map(normalise))
  );

  if (!selectedValues.length || !mapAreaBoundaries.length) return null;

  const features = mapAreaBoundaries
    .filter((boundary) =>
      selectedValues.includes(normalise(boundary.slug)) ||
      selectedValues.includes(normalise(boundary.name))
    )
    .map((boundary) => {
      let geometry = boundary.polygon;

      if (typeof geometry === "string") {
        try {
          geometry = JSON.parse(geometry);
        } catch {
          return null;
        }
      }

      if (geometry?.type === "Feature") return geometry;
      if (!geometry?.type) return null;

      return {
        type: "Feature",
        properties: { name: boundary.name },
        geometry,
      };
    })
    .filter(Boolean);

  if (!features.length) return null;

  // The backend is now returning listings within the chosen area plus the
  // selected distance. Make that expanded-search state visible without
  // pretending this screen-space glow is a precise second boundary.
  const expansionKm = Number(document.body.dataset.areaExpansionKm || "0");

  if (expansionKm > 0) {
    // Leaflet strokes are measured in screen pixels. Convert the requested
    // geographic radius to pixels at the current map latitude and zoom. The
    // stroke is centred on the boundary, hence twice the requested radius
    // gives a 2 km outer edge when `areaExpansionKm` is 2.
    const metresPerPixel =
      156543.03392 *
      Math.cos((map.getCenter().lat * Math.PI) / 180) /
      Math.pow(2, map.getZoom());

    const haloWeight = Math.max(
      4,
      (expansionKm * 1000 * 2) / Math.max(metresPerPixel, 0.01)
    );

    selectedAreaHaloLayer = L.geoJSON(
      { type: "FeatureCollection", features },
      {
        interactive: false,
        style: {
          className: "locus-area-expansion-halo",
          color: accentColor,
          weight: haloWeight,
          opacity: 0.11,
          fill: false,
          lineCap: "round",
          lineJoin: "round",
        },
      }
    ).addTo(map);

    selectedAreaHaloLayer.getLayers().forEach((layer) => {
      layer.bringToBack?.();
    });

    // Recalculate the pixel thickness after zooming so the outer edge keeps
    // representing the same real-world distance.
    selectedAreaHaloMap = map;
    selectedAreaHaloZoomHandler = () => drawSelectedAreaBoundaries(map);
    map.on("zoomend", selectedAreaHaloZoomHandler);
  }

  selectedAreaBoundaryLayer = L.geoJSON(
    { type: "FeatureCollection", features },
    {
      interactive: false,
      style: {
        color: accentColor,
        weight: 2,
        opacity: 0.82,
        fillColor: accentColor,
        fillOpacity: 0.09,
        dashArray: "5 5",
      },
    }
  ).addTo(map);

  return selectedAreaBoundaryLayer.getBounds();
}

// --- Init main map ---
function initLeafletMap(mode = "all") {
  if (!intentMapEl) return;

  waitForLeaflet(async () => {
    const selector = mode === "refined" ? ".refined-card" : ".original-card";
    const cards = Array.from(document.querySelectorAll(selector)).filter(
      (c) => c.dataset.lat && c.dataset.lng
    );

    let points = cards
      .map((c) => ({ card: c, latlng: getCardLatLng(c) }))
      .filter((i) => i.latlng);

    if (mode !== "refined") {
      try {
        const remainingDataEl =
          document.getElementById("remaining-listings-data");

        const remainingListings = JSON.parse(
          remainingDataEl?.textContent || "[]"
        );

        const remainingPoints = remainingListings
          .map((listing) => {
            const lat = Number(listing.lat || "");
            const lng = Number(listing.lng || "");

            if (
              !Number.isFinite(lat) ||
              !Number.isFinite(lng) ||
              !lat ||
              !lng
            ) {
              return null;
            }

            const card = document.createElement("article");
            card.dataset.listingId = String(
              listing.id || listing.mls_number || ""
            );
            card.dataset.mls = String(
              listing.mls_number || listing.id || ""
            );
            card.dataset.price = listing.price
              ? (Number.isFinite(Number(listing.price)) ? `$${Number(listing.price).toLocaleString()}` : String(listing.price))
              : "";
            card.dataset.address =
              typeof listing.address === "string"
                ? listing.address
                : "";
            card.dataset.beds = String(listing.beds || "");
            card.dataset.baths = String(listing.baths || "");
            card.dataset.image = String(listing.image || "");
            card.dataset.lat = String(lat);
            card.dataset.lng = String(lng);

            return {
              card,
              latlng: [lat, lng],
            };
          })
          .filter(Boolean);

        points = [...points, ...remainingPoints];
      } catch (error) {
        console.warn(
          "Could not parse remaining listings for main map:",
          error
        );
      }
    }

    const shouldCluster = points.length > 120;

    if (shouldCluster) {
      try {
        await ensureMarkerCluster();
      } catch (error) {
        console.warn(
          "Marker clustering unavailable:",
          error
        );
      }
    }
    // Init map if needed
    if (!leafletMap) {
    leafletMap = L.map(intentMapEl, {
  gestureHandling: true,
  zoomControl: true,
  attributionControl: false,
  scrollWheelZoom: false,
});

      L.tileLayer(window.__JAWG_TILE_URL__, { maxZoom: 19, attribution: window.__JAWG_ATTRIBUTION__ }).addTo(leafletMap);

      L.control.attribution({ prefix: false }).addAttribution('| <a href="https://openstreetmap.org">OSM</a>').addTo(leafletMap);
      if (points.length) leafletMap.setView(points[0].latlng, 12);
    }

    // Clear and rebuild the listing layer.
    if (listingMarkerLayer) {
      listingMarkerLayer.clearLayers();
      leafletMap.removeLayer(listingMarkerLayer);
    }

    listingMarkers = [];

    const clusteringAvailable =
      shouldCluster &&
      typeof window.L?.markerClusterGroup === "function";

    if (clusteringAvailable) {
      listingMarkerLayer = L.markerClusterGroup({
        maxClusterRadius: 44,
        disableClusteringAtZoom: 15,
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: true,
        removeOutsideVisibleBounds: true,

        iconCreateFunction(cluster) {
          const count = cluster.getChildCount();
          const width =
            count >= 100 ? 58 :
            count >= 25 ? 52 :
            46;

          return L.divIcon({
            className: "",
            iconSize: [width, 32],
            iconAnchor: [width / 2, 16],
            html: `
              <div style="
                width:${width}px;
                height:32px;
                display:flex;
                align-items:center;
                justify-content:center;
                gap:5px;
                border:2px solid #fff;
                border-radius:8px;
                background:#123a5a;
                color:#fff;
                box-shadow:0 3px 10px rgba(8,36,25,.28);
                font:800 12px/1 'DM Sans',system-ui,sans-serif;
              ">
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m3 11 9-7 9 7" />
                  <path d="M5 10v10h14V10" />
                  <path d="M10 20v-6h4v6" />
                </svg>
                <span>${count}</span>
              </div>
            `,
          });
        },
      });
    } else {
      listingMarkerLayer = L.layerGroup();
    }

    if (listingsVisible) {
      listingMarkerLayer.addTo(leafletMap);
    }

    amenityMarkers.forEach((marker) => marker.remove());
    amenityMarkers = [];

    if (polygonLayer) {
      polygonLayer.remove();
      polygonLayer = null;
    }

    if (maskLayer) {
      maskLayer.remove();
      maskLayer = null;
    }
    // Keep the page's own boundary when present, but also draw a selected
    // search-area halo after the buyer expands beyond that area.
    const searchAreaBounds = drawSearchPolygon(leafletMap);
    const selectedAreaBounds = drawSelectedAreaBoundaries(leafletMap);
    const areaBounds = searchAreaBounds || selectedAreaBounds;

    // Add listing markers
    points.forEach(({ card, latlng }) => {
      const marker = L.marker(latlng, { icon: makeListingIcon() }).addTo(listingMarkerLayer);


      window.__mapListingCards = window.__mapListingCards || {};
      window.__mapListingCards[
        String(card.dataset.listingId || card.dataset.mls || "")
      ] = card;

      const popup = L.popup({
        maxWidth: 260,
        closeButton: true,
        offset: [0, -8],
        minWidth: 240,
        className: "leaflet-listing-popup",
      }).setContent(buildListingPopup(card));

      marker.bindPopup(popup);


      marker.setOpacity(1);
      marker.getElement()?.style.setProperty("pointer-events", "auto");

      listingMarkers.push(marker);
    });

    // Fit bounds
    if (areaBounds) {
      leafletMap.fitBounds(areaBounds, { padding: [40, 40] });
    } else if (points.length) {
      const bounds = L.latLngBounds(points.map((p) => p.latlng));
      leafletMap.fitBounds(bounds, { padding: [40, 40] });
    }

    // Track bounds for refine
    leafletMap.on("moveend", () => {
      const b = leafletMap.getBounds();
      currentIntentMapBounds = {
        north: b.getNorth(),
        east: b.getEast(),
        south: b.getSouth(),
        west: b.getWest(),
      };
    });

    // Load amenities on area pages
    if (document.querySelector(".area-intelligence") && !window.__amenitiesLoaded) {
      window.__amenitiesLoaded = true;
      setTimeout(() => loadAreaAmenities("schools"), 200);
    }

    setTimeout(() => leafletMap.invalidateSize(), 100);
  });
}
const searchAreaRings = (() => {
  const geometries =
    searchAreaGeojson?.type === "FeatureCollection"
      ? (searchAreaGeojson.features || []).map((feature) => feature?.geometry)
      : searchAreaGeojson?.type === "Feature"
        ? [searchAreaGeojson.geometry]
        : [searchAreaGeojson];

  return geometries.flatMap((geometry) => {
    if (!geometry?.coordinates?.length) return [];

    return geometry.type === "MultiPolygon"
      ? geometry.coordinates.flat()
      : geometry.coordinates;
  });
})();

function pointInAreaPolygon(lat, lng) {
  if (!searchAreaRings.length) return false;

  return searchAreaRings.some((ring) => {
    let inside = false;
    const x = lng;
    const y = lat;

    for (
      let i = 0, j = ring.length - 1;
      i < ring.length;
      j = i++
    ) {
      const xi = Number(ring[i][0]);
      const yi = Number(ring[i][1]);
      const xj = Number(ring[j][0]);
      const yj = Number(ring[j][1]);

      const intersects =
        yi > y !== yj > y &&
        x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

      if (intersects) inside = !inside;
    }

    return inside;
  });
}

function distanceToAreaBoundaryKm(lat, lng) {
  if (!searchAreaRings.length) {
    return Number.POSITIVE_INFINITY;
  }

  if (pointInAreaPolygon(lat, lng)) return 0;

  const kmPerLatDegree = 111;
  const kmPerLngDegree =
    111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.1);

  let closestKm = Number.POSITIVE_INFINITY;

  for (const ring of searchAreaRings) {
    if (!Array.isArray(ring)) continue;

    for (let index = 0; index < ring.length; index++) {
      const start = ring[index];
      const end = ring[(index + 1) % ring.length];

      if (!Array.isArray(start) || !Array.isArray(end)) continue;

      const ax = (Number(start[0]) - lng) * kmPerLngDegree;
      const ay = (Number(start[1]) - lat) * kmPerLatDegree;
      const bx = (Number(end[0]) - lng) * kmPerLngDegree;
      const by = (Number(end[1]) - lat) * kmPerLatDegree;

      const dx = bx - ax;
      const dy = by - ay;
      const segmentLengthSquared = dx * dx + dy * dy;

      const projection =
        segmentLengthSquared > 0
          ? Math.max(
              0,
              Math.min(
                1,
                -(ax * dx + ay * dy) / segmentLengthSquared
              )
            )
          : 0;

      const closestX = ax + projection * dx;
      const closestY = ay + projection * dy;

      closestKm = Math.min(
        closestKm,
        Math.sqrt(closestX * closestX + closestY * closestY)
      );
    }
  }

  return closestKm;
}

// --- Amenity radius (computed from every district polygon) ---
let amenityRadius = 4;

const searchAreaCoordinates = searchAreaRings.flat();

if (searchAreaCoordinates.length) {
  const lats = searchAreaCoordinates.map((coord) => Number(coord[1]));
  const lngs = searchAreaCoordinates.map((coord) => Number(coord[0]));

  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  const spanKm = Math.max(latSpan, lngSpan) * 111;

  amenityRadius = Math.min(
    Math.max(spanKm * 0.6 + 2, 4),
    12
  );
}
// --- Load amenities ---
let amenityClusterLayer = null;
let amenityLoadVersion = 0;

async function loadAreaAmenities(category = "schools") {
  if (!leafletMap) return;

  const version = ++amenityLoadVersion;
  const currentMap = leafletMap;
  const escapeAmenityText = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  const labels = {
    schools: "Schools",
    parks: "Parks & recreation",
    restaurants: "Food & cafés",
    grocery: "Grocery places",
    medical: "Medical places",
    childcare: "Childcare places",
    playgrounds: "Playgrounds",
    recreation: "Recreation places",
    trails: "Trails",
    beaches: "Beaches",
    golf: "Golf courses",
    marinas: "Marinas",
    transit: "Transit stops",
    evCharging: "EV charging places",
  };

  const requestedCity = String(
    document.querySelector("[data-city]")?.dataset.city || "nanaimo"
  ).trim().toLowerCase().replace(/\s+/g, "-");

  const osmCity = [
    "victoria", "saanich", "saanich-east", "saanich-west", "oak-bay"
  ].includes(requestedCity)
    ? "victoria"
    : requestedCity.replace(/-/g, " ");

  const areaEl = document.querySelector("[data-area-center-lat]");
  const lat = Number(areaEl?.dataset.areaCenterLat || 0);
  const lng = Number(areaEl?.dataset.areaCenterLng || 0);
  if (!lat || !lng) return;

  try {
    const response = await fetch(
      `/api/osm-amenities?city=${encodeURIComponent(osmCity)}&lat=${lat}&lng=${lng}&radius=${Math.min(Math.max(amenityRadius + 2, 6), 15)}&limit=500`
    );
    if (!response.ok) throw new Error(`Amenities request failed: ${response.status}`);

    const payload = await response.json();
    if (payload.error) throw new Error(payload.error);
    if (version !== amenityLoadVersion || leafletMap !== currentMap) return;

    const inScope = (item) => {
      const itemLat = Number(item.lat);
      const itemLng = Number(item.lng);
      if (!Number.isFinite(itemLat) || !Number.isFinite(itemLng)) return false;

      if (searchAreaRings.length) {
        return pointInAreaPolygon(itemLat, itemLng) ||
          distanceToAreaBoundaryKm(itemLat, itemLng) <= 2;
      }

      return Number(item.distKm) <= 2;
    };

    const scopedCategories = {};
    const amenityCategoryAliases = {
      school: "schools",
      park: "parks",
      restaurant: "restaurants",
      playground: "playgrounds",
      trail: "trails",
      beach: "beaches",
      marina: "marinas",
      ev_charging: "evCharging",
    };

    for (const [key, items] of Object.entries(payload.categories || {})) {
      const normalizedKey = amenityCategoryAliases[key] || key;
      scopedCategories[normalizedKey] = (items || [])
        .filter(inScope)
        .sort((a, b) => Number(a.distKm) - Number(b.distKm));
    }

    const chips = Array.from(
      document.querySelectorAll(".amenity-chip:not(#toggle-listings-btn)")
    );

    chips.forEach((chip) => {
      const key = amenityCategoryMap[chip.dataset.amenity] || chip.dataset.amenity;
      const count = scopedCategories[key]?.length || 0;
      const countEl = chip.querySelector("strong");
      if (countEl) countEl.textContent = String(count);
      chip.hidden = count === 0;
    });

    document.querySelectorAll(".area-amenity-group").forEach((group) => {
      group.hidden = !Array.from(group.querySelectorAll(".amenity-chip"))
        .some((chip) => !chip.hidden);
    });

    let activeCategory = amenityCategoryMap[category] || category;
    if (!(scopedCategories[activeCategory]?.length)) {
      const firstChip = chips.find((chip) => !chip.hidden);
      if (firstChip) {
        activeCategory =
          amenityCategoryMap[firstChip.dataset.amenity] ||
          firstChip.dataset.amenity;
      }
    }

    chips.forEach((chip) => {
      const key = amenityCategoryMap[chip.dataset.amenity] || chip.dataset.amenity;
      chip.classList.toggle("active", key === activeCategory && !chip.hidden);
    });

    // amenity-few-v1: drop repeats of the same place (same name), keep the nearest
    const rows = (scopedCategories[activeCategory] || []).filter((r, i, all) => { const n = String(r?.name || r?.title || "").trim().toLowerCase(); return !n || all.findIndex((x) => String(x?.name || x?.title || "").trim().toLowerCase() === n) === i; });
    const label = labels[activeCategory] || "Places";
    const title = document.querySelector("#area-amenity-panel h3");
    const copy = document.querySelector("#area-amenity-panel p");
    const list = document.getElementById("amenity-list");

    if (title) title.textContent = `${rows.length.toLocaleString()} ${label.toLowerCase()}`;
    if (copy) {
      copy.textContent = searchAreaRings.length
        ? "Within this neighbourhood and 2 km of its boundary."
        : "Within 2 km of the area centre.";
    }

    try {
      await ensureMarkerCluster();
    } catch (error) {
      console.warn("Amenity clustering unavailable; showing nearest 20 markers.", error);
    }
    if (version !== amenityLoadVersion || leafletMap !== currentMap) return;

    amenityClusterLayer?.remove();
    amenityClusterLayer = null;
    amenityMarkers.forEach((marker) => marker.remove());
    amenityMarkers = [];

    // Keep category places above listing pins on high-inventory area maps.
    const amenityPaneName = "areaAmenityPane";
    if (!currentMap.getPane(amenityPaneName)) {
      const amenityPane = currentMap.createPane(amenityPaneName);
      amenityPane.style.zIndex = "650";
      amenityPane.style.pointerEvents = "auto";
    }

    // amenity-few-v1: up to 30 places are shown as individual pins; only bigger sets get grouped
    const clusteringAvailable = typeof L.markerClusterGroup === "function" && rows.length > 30;

    if (clusteringAvailable) {
      amenityClusterLayer = L.markerClusterGroup({
        clusterPane: amenityPaneName,
        maxClusterRadius: 60,
        // Keep clustering until maximum zoom; overlapping places can spiderfy.
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: true,
        removeOutsideVisibleBounds: false,
        iconCreateFunction(cluster) {
          return L.divIcon({
  className: "area-amenity-cluster",
  html: `<span style="
    display:flex!important;
    align-items:center!important;
    justify-content:center!important;
    width:78px!important;
    height:34px!important;
    min-width:78px!important;
    margin:0!important;
    padding:0!important;
    border:2px solid white!important;
    border-radius:8px!important;
    background:#263440!important;
    color:white!important;
    font:700 12px/1 system-ui,sans-serif!important;
    white-space:nowrap!important;
    box-sizing:border-box!important;
    box-shadow:0 2px 6px #0003!important;
  ">${cluster.getChildCount()} places</span>`,
  iconSize: [78, 34],
  iconAnchor: [39, 17],
});
        },
      }).addTo(currentMap);
    }

    const markerByIndex = new Map();
    const mapRows = clusteringAvailable ? rows : rows.slice(0, 30);

    mapRows.forEach((item, index) => {
      const marker = L.marker(
        [Number(item.lat), Number(item.lng)],
        {
          icon: makeAmenityIcon(index + 1),
          pane: amenityPaneName,
        }
      );

      const name = String(item.name || "").trim() || label;
      marker.bindPopup(
        `<div class="area-amenity-popup">
          <strong>${escapeAmenityText(name)}</strong>
          <span>${Number(item.distKm || 0).toFixed(1)} km from area centre</span>
        </div>`,
        { closeButton: false, offset: [0, -7] }
      );

      marker.__amenityName = name;
      marker.__amenityCategory = activeCategory;
      markerByIndex.set(index, marker);
      amenityMarkers.push(marker);

      if (amenityClusterLayer) amenityClusterLayer.addLayer(marker);
      else marker.addTo(currentMap);
    });

    if (mapRows.length) {
      const bounds = L.latLngBounds(
        mapRows.map((item) => [Number(item.lat), Number(item.lng)])
      );

      currentMap.invalidateSize();
      currentMap.fitBounds(bounds, {
        paddingTopLeft: [40, 75],
        paddingBottomRight: [40, 40],
        maxZoom: 15,
        animate: false,
      });
    }

    if (list) {
      let visibleCount = 20;
      list.classList.add("show-all-amenities", "is-expanded", "amenity-paged-list");

      const revealMarker = (index) => {
        const marker = markerByIndex.get(index);
        if (!marker) return;

        if (amenityClusterLayer) {
          amenityClusterLayer.zoomToShowLayer(marker, () => marker.openPopup());
        } else {
          currentMap.flyTo(
            marker.getLatLng(),
            Math.max(currentMap.getZoom(), 16),
            { duration: 0.45 }
          );
          marker.openPopup();
        }
      };

      const renderList = () => {
        const previousScroll = list.scrollTop;
        list.innerHTML = rows.slice(0, visibleCount).map((item, index) => `
          <div
            class="amenity-row"
            data-amenity-number="${index + 1}"
            data-amenity-index="${index}"
            tabindex="0"
            role="button"
            aria-label="Show ${escapeAmenityText(item.name || label)} on map"
          >
            <strong>${escapeAmenityText(item.name || label)}</strong>
            <span>${Number(item.distKm || 0).toFixed(1)} km from area centre</span>
          </div>
        `).join("") || `<div class="amenity-empty-message">No ${escapeAmenityText(label.toLowerCase())} found in this area.</div>`;

        list.querySelectorAll(".amenity-row").forEach((row) => {
          const index = Number(row.dataset.amenityIndex);
          const marker = markerByIndex.get(index);

          row.addEventListener("click", () => revealMarker(index));
          row.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              revealMarker(index);
            }
          });
          row.addEventListener("mouseenter", () => {
            if (window.matchMedia("(max-width: 800px)").matches) return;
            if (marker?.getElement()) {
              marker.openPopup();
              marker.setZIndexOffset(1000);
            }
          });
          row.addEventListener("mouseleave", () => {
            marker?.closePopup();
            marker?.setZIndexOffset(0);
          });
        });

        if (rows.length > visibleCount) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "amenity-more-page";
          button.textContent =
            `Show ${Math.min(20, rows.length - visibleCount)} more`;
          button.addEventListener("click", () => {
            visibleCount += 20;
            renderList();
          });
          list.appendChild(button);
        }

        list.scrollTop = previousScroll;
      };

      renderList();
    }
  } catch (error) {
    if (version !== amenityLoadVersion) return;
    console.warn("Amenity load failed:", error);
    const copy = document.querySelector("#area-amenity-panel p");
    if (copy) copy.textContent = "Places could not be loaded. Select a category to retry.";
  }
}

// --- End amenity renderer ---
// --- Init refined map ---
function initRefinedLeafletMap() {
  const refinedMapEl = document.getElementById("refined-intent-map");
  if (!refinedMapEl) return;

  waitForLeaflet(() => {
    const cards = Array.from(document.querySelectorAll(".refined-card")).filter(
      (c) => c.style.display !== "none"
    );
    const points = cards.map((c) => ({ card: c, latlng: getCardLatLng(c) })).filter((i) => i.latlng);

    if (!points.length) {
      refinedMapEl.innerHTML = "<p style='padding:16px;color:#6b6560;'>No map locations available.</p>";
      return;
    }

    if (!refinedLeafletMap) {
      refinedLeafletMap = L.map(refinedMapEl, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
      L.tileLayer(window.__JAWG_TILE_URL__, { maxZoom: 19, attribution: window.__JAWG_ATTRIBUTION__ }).addTo(refinedLeafletMap);
    }

    refinedMarkers.forEach((m) => m.remove());
    refinedMarkers = [];

    points.forEach(({ card, latlng }) => {
      const marker = L.marker(latlng, { icon: makeListingIcon() }).addTo(refinedLeafletMap);
      marker.bindPopup(buildListingPopup(card), { maxWidth: 210, closeButton: false, className: "leaflet-listing-popup" });
      refinedMarkers.push(marker);
    });

    const bounds = L.latLngBounds(points.map((p) => p.latlng));
    refinedLeafletMap.fitBounds(bounds, { padding: [40, 40] });
    setTimeout(() => refinedLeafletMap.invalidateSize(), 100);
  });
}

// --- Dedicated homes map for area pages ---
const areaHomesMapEl = document.getElementById("area-homes-map");
let areaHomesLeafletMap = null;
let areaHomesMarkerLayer = null;
let areaHomesBoundaryLayer = null;
let areaHomesHaloLayer = null;
let areaHomesMapTouchModeBound = false;

function installAreaHomesMapTouchMode() {
  if (!areaHomesLeafletMap || !areaHomesMapEl) return;

  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

  const passive = () => {
    if (!isMobile()) return;
    areaHomesLeafletMap.dragging.disable();
    areaHomesLeafletMap.touchZoom.disable();
    areaHomesMapEl.dataset.mapMode = 'passive';
  };

  const active = () => {
    if (!isMobile()) return;
    areaHomesLeafletMap.dragging.enable();
    areaHomesLeafletMap.touchZoom.enable();
    areaHomesMapEl.dataset.mapMode = 'active';
  };

  if (!areaHomesMapTouchModeBound) {
    areaHomesMapTouchModeBound = true;

    // A deliberate tap activates the map. A swipe before that scrolls the page.
    areaHomesMapEl.addEventListener('click', active);

    // Touching anywhere outside the map returns it to normal page scrolling.
    document.addEventListener('touchstart', (event) => {
      if (!areaHomesMapEl.contains(event.target)) passive();
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (isMobile()) {
        passive();
      } else {
        areaHomesLeafletMap.dragging.enable();
        areaHomesLeafletMap.touchZoom.enable();
      }
    }, { passive: true });
  }

  if (isMobile()) passive();
}

function showAreaHomesMap() {
  if (!areaHomesMapEl) return;

  areaHomesMapEl.hidden = false;
  areaHomesMapEl.style.display = "block";
  gridEl?.classList.add("map-hidden");
  mapViewBtn?.classList.add("active");
  listViewBtn?.classList.remove("active");

  waitForLeaflet(() => {
    const cards = Array.from(gridEl?.querySelectorAll(".card") || []);
    let points = cards
      .filter((card) => card.style.display !== "none")
      .map((card) => ({ card, latlng: getCardLatLng(card) }))
      .filter(({ latlng }) => latlng);

    try {
      const remainingDataEl = document.getElementById("remaining-listings-data");
      const remainingListings = JSON.parse(remainingDataEl?.textContent || "[]");

      const remainingPoints = remainingListings
        .map((listing) => {
          const lat = Number(listing.lat || "");
          const lng = Number(listing.lng || "");
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) {
            return null;
          }

          const card = document.createElement("article");
          card.dataset.listingId = String(listing.id || listing.mls_number || "");
          card.dataset.mls = String(listing.mls_number || listing.id || "");
          card.dataset.price = listing.price
            ? (Number.isFinite(Number(listing.price)) ? `$${Number(listing.price).toLocaleString()}` : String(listing.price))
            : "";
          card.dataset.address = typeof listing.address === "string" ? listing.address : "";
          card.dataset.beds = String(listing.beds || "");
          card.dataset.baths = String(listing.baths || "");
          card.dataset.image = String(listing.image || "");
          card.dataset.lat = String(lat);
          card.dataset.lng = String(lng);

          return { card, latlng: [lat, lng] };
        })
        .filter(Boolean);

      points = [...points, ...remainingPoints];
    } catch (error) {
      console.warn("Could not parse remaining listings for area map:", error);
    }

    if (!points.length) {
      areaHomesMapEl.innerHTML =
        "<p style='padding:20px'>No map locations available for these homes.</p>";
      return;
    }

    if (!areaHomesLeafletMap) {
      areaHomesLeafletMap = L.map(areaHomesMapEl, {
        zoomControl: true,
        scrollWheelZoom: false
      });
      L.tileLayer(window.__JAWG_TILE_URL__, {
        maxZoom: 19,
        attribution: window.__JAWG_ATTRIBUTION__
      }).addTo(areaHomesLeafletMap);
      areaHomesMarkerLayer = L.layerGroup().addTo(areaHomesLeafletMap);
    }


    installAreaHomesMapTouchMode();

    areaHomesMarkerLayer.clearLayers();

    areaHomesBoundaryLayer?.remove();
    areaHomesBoundaryLayer = null;
    areaHomesHaloLayer?.remove();
    areaHomesHaloLayer = null;

    let areaHomeGeometry = searchAreaGeojson;

    if (!areaHomeGeometry?.type) {
      const currentAreaSlug = String(
        document.querySelector("[data-search-area-geojson]")?.dataset.slug || ""
      )
        .trim()
        .toLowerCase();

      areaHomeGeometry = mapAreaBoundaries.find(
        (boundary) =>
          String(boundary.slug || "").trim().toLowerCase() === currentAreaSlug
      )?.polygon || null;
    }

    if (typeof areaHomeGeometry === "string") {
      try {
        areaHomeGeometry = JSON.parse(areaHomeGeometry);
      } catch {
        areaHomeGeometry = null;
      }
    }

    if (areaHomeGeometry?.type) {
      const expansionKm = Number(
        document.body.dataset.areaExpansionKm || "0"
      );

      if (expansionKm > 0) {
        const metresPerPixel =
          156543.03392 *
          Math.cos((areaHomesLeafletMap.getCenter().lat * Math.PI) / 180) /
          Math.pow(2, areaHomesLeafletMap.getZoom());

        areaHomesHaloLayer = L.geoJSON(areaHomeGeometry, {
          interactive: false,
          style: {
            color: accentColor,
            weight: Math.max(
              4,
              (expansionKm * 1000 * 2) / Math.max(metresPerPixel, 0.01)
            ),
            opacity: 0.11,
            fill: false,
            lineCap: "round",
            lineJoin: "round",
          },
        }).addTo(areaHomesLeafletMap);

        areaHomesHaloLayer.bringToBack?.();
      }

      areaHomesBoundaryLayer = L.geoJSON(areaHomeGeometry, {
        interactive: false,
        style: {
          color: accentColor,
          weight: 2,
          opacity: 0.82,
          fillColor: accentColor,
          fillOpacity: 0.09,
          dashArray: "5 5",
        },
      }).addTo(areaHomesLeafletMap);

      areaHomesBoundaryLayer.bringToBack?.();
    }

    points.forEach(({ card, latlng }) => {
      L.marker(latlng, { icon: makeListingIcon() })
        .bindPopup(buildListingPopup(card), {
          className: "leaflet-listing-popup",
          maxWidth: 260,
          closeButton: true
        })
        .addTo(areaHomesMarkerLayer);
    });

    const areaHomeBounds = areaHomesBoundaryLayer?.getBounds();

    areaHomesLeafletMap.fitBounds(
      areaHomeBounds?.isValid()
        ? areaHomeBounds
        : L.latLngBounds(points.map(({ latlng }) => latlng)),
      { padding: [28, 28], maxZoom: 15 }
    );

    window.setTimeout(() => areaHomesLeafletMap.invalidateSize(), 100);
  });
}

function showAreaHomesList() {
  if (!areaHomesMapEl) return;
  areaHomesMapEl.hidden = true;
  areaHomesMapEl.style.display = "none";
  gridEl?.classList.remove("map-hidden");
  listViewBtn?.classList.add("active");
  mapViewBtn?.classList.remove("active");
}

// --- View toggle ---
listViewBtn?.addEventListener("click", () => {
  if (areaHomesMapEl) {
    showAreaHomesList();
    return;
  }
  document.body.classList.remove("is-map-mode");
  const keepNeighbourhoodMapVisible =
    Boolean(document.querySelector(".area-intelligence"));

  intentMapEl.hidden = !keepNeighbourhoodMapVisible;

  if (keepNeighbourhoodMapVisible) {
    requestAnimationFrame(() => {
      initLeafletMap();

      window.setTimeout(() => {
        leafletMap?.invalidateSize();
      }, 100);
    });
  }
  gridEl?.classList.remove("map-hidden");
  listViewBtn.classList.add("active");
  mapViewBtn?.classList.remove("active");
});

mapViewBtn?.addEventListener("click", () => {
  if (areaHomesMapEl) {
    showAreaHomesMap();
    return;
  }
  document.body.classList.add("is-map-mode");
  intentMapEl.hidden = false;
  gridEl?.classList.add("map-hidden");
  mapViewBtn.classList.add("active");
  listViewBtn?.classList.remove("active");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      initLeafletMap();
      window.setTimeout(() => {
        leafletMap?.invalidateSize();
      }, 300);
    });
  });
});

// Area intelligence map initializes only when it approaches the viewport.
// The separate listings map still waits for the Map button.
const areaIntelligenceSection =
  document.querySelector(".area-intelligence");

if (areaIntelligenceSection && intentMapEl) {
  const initializeVisibleAreaMap = () => {
    intentMapEl.hidden = false;

    waitForLeaflet(() => {
      initLeafletMap();

      window.setTimeout(() => {
        leafletMap?.invalidateSize();
      }, 100);
    });
  };

  if ("IntersectionObserver" in window) {
    const areaMapObserver = new IntersectionObserver(
      (entries, observer) => {
        const isNearViewport =
          entries.some((entry) => entry.isIntersecting);

        if (!isNearViewport) return;

        observer.disconnect();
        initializeVisibleAreaMap();
      },
      {
        rootMargin: "300px 0px",
        threshold: 0.01,
      }
    );

    areaMapObserver.observe(areaIntelligenceSection);
  } else {
    initializeVisibleAreaMap();
  }
}

// Show more listings
let visibleListingCount = 12;
document.getElementById("show-more-listings-btn")?.addEventListener("click", () => {
  if (
    document.getElementById("remaining-listings-data")?.dataset.fastListings === "true"
  ) {
    return;
  }

  visibleListingCount += 12;
  const cards = Array.from(document.querySelectorAll(".original-card"));
  cards.forEach((card, index) => { if (index < visibleListingCount) card.hidden = false; });
  if (visibleListingCount >= cards.length) {
    document.getElementById("show-more-listings-btn")?.setAttribute("hidden", "");
  }
});

// Re-init map on filter changes
window.addEventListener("listing-filters-updated", () => {
  if (leafletMap && intentMapEl && !intentMapEl.hidden) initLeafletMap();
});

// Amenity chip clicks
document.querySelectorAll(".amenity-chip").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".amenity-chip").forEach((c) => c.classList.remove("active"));
    button.classList.add("active");

    // Show the selected places clearly on high-inventory area maps.
    const listingsToggle = document.getElementById("toggle-listings-btn");
    if (listingsToggle?.dataset.listingsVisible !== "false") {
      listingsToggle.click();
    }

    const category = amenityCategoryMap[button.dataset.amenity] || "schools";
    loadAreaAmenities(category);
  });
});

// Nearby profile card clicks
document.querySelectorAll("[data-nearby-target]").forEach((card) => {
  card.addEventListener("click", () => {
    const target = card.dataset.nearbyTarget;

    if (!target) return;

    const chip = document.querySelector(
      `.amenity-chip[data-amenity="${target}"]`
    );

    if (!chip || chip.hidden) return;

    chip.click();

   document
  .querySelector("#amenity-groups-anchor")
  ?.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
  });
});

// Expose for refined map toggle
window.__initRefinedLeafletMap = initRefinedLeafletMap;
window.__initLeafletMap = initLeafletMap;

document.querySelectorAll(".area-census-snapshot__stat").forEach((stat) => {
  const label = stat.querySelector("span")?.textContent?.trim();

  if (label !== "Current market") return;

  stat.style.cursor = "pointer";
  stat.setAttribute("role", "link");
  stat.setAttribute("tabindex", "0");
  stat.setAttribute("aria-label", "Open market intelligence");

  const openMarketIntel = () => {
    const city = document.querySelector("[data-city]")?.dataset.city || "nanaimo";
    window.location.href = `/${encodeURIComponent(city)}/market-intelligence`;
  };

  stat.addEventListener("click", openMarketIntel);
  stat.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMarketIntel();
    }
  });
});

document.getElementById("toggle-listings-btn")?.addEventListener("click", function() {
  listingsVisible = !listingsVisible;

  if (!listingsVisible) {
    leafletMap?.closePopup();

    if (listingMarkerLayer && leafletMap?.hasLayer(listingMarkerLayer)) {
      leafletMap.removeLayer(listingMarkerLayer);
    }

    this.textContent = "Show listings";
    this.dataset.listingsVisible = "false";
    this.classList.add("active");
    return;
  }

  if (listingMarkerLayer && leafletMap && !leafletMap.hasLayer(listingMarkerLayer)) {
    listingMarkerLayer.addTo(leafletMap);
  }

  this.textContent = "Hide listings";
  this.dataset.listingsVisible = "true";
  this.classList.remove("active");
});
