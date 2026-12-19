/* listing-photos-v1: click arrows or swipe through a listing's photos on map popups and listing cards.
   Photos come from /api/listing-detail, fetched once per listing: when a popup opens, or when a card is hovered (desktop) / its arrow is tapped.
   DDF (crea) duplicates are dropped when the board feed has photos. Replaces popup-photos-cea5052131.js. */
(function () {
  if (window.__listingPhotosV1) return;
  window.__listingPhotosV1 = true;
  window.__popupPhotosV1 = true;
  var cache = {};
  function urlOf(x) { if (!x) return ""; if (typeof x === "string") return x; return x.url || x.highRes || x.mediumRes || x.lowRes || x.src || ""; }
  function sized(u) { return /cdn\.repliers\.io/.test(u) && !/[?&]class=/.test(u) ? u + (u.indexOf("?") > -1 ? "&" : "?") + "class=medium" : u; }
  function tidy(list) { list = list.map(urlOf).filter(Boolean); var own = list.filter(function (u) { return !/\/crea\d*\//.test(u); }); return own.length ? own : list; }
  function norm(u) { try { var m = String(u).match(/[?&]url=([^&]+)/); return decodeURIComponent(m ? m[1] : u).split("?")[0]; } catch (e) { return String(u); } }
  function load(id) {
    if (!cache[id]) {
      cache[id] = fetch("/api/listing-detail?id=" + encodeURIComponent(id))
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (d) { return tidy(Array.isArray(d && d.images) ? d.images : []); })
        .catch(function () { return []; });
    }
    return cache[id];
  }
  function preload(u) { if (u) { var p = new Image(); p.src = u; } }
  function btn(t, label, cls) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "lp-btn " + cls; b.setAttribute("aria-label", label); b.textContent = t;
    ["pointerdown", "mousedown", "touchstart"].forEach(function (ev) { b.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    return b;
  }
  /* wrap: element holding the img; id: listing id; localImages: photos already on the page */
  function attach(wrap, img, id, localImages) {
    var prev = btn("\u2039", "Previous photo", "lp-prev");
    var next = btn("\u203A", "Next photo", "lp-next");
    var count = document.createElement("span");
    count.className = "lp-count";
    wrap.append(prev, next, count);
    wrap.classList.add("lp-wrap");
    var photos = [img.getAttribute("src")];
    var i = 0;
    var ready = null;
    function ensure() {
      if (ready) return ready;
      ready = load(id).then(function (l) {
        if (!l.length) l = tidy(localImages || []);
        var seen = {}; seen[norm(photos[0])] = 1;
        photos = [photos[0]].concat(l.filter(function (u) { var k = norm(u); if (seen[k]) return false; seen[k] = 1; return true; }).map(sized));
        wrap.classList.toggle("lp-multi", photos.length > 1);
        count.textContent = (i + 1) + " / " + photos.length;
        preload(photos[1]);
      });
      return ready;
    }
    function go(d) {
      ensure().then(function () {
        if (photos.length < 2) return;
        i = (i + d + photos.length) % photos.length;
        img.removeAttribute("srcset");
        img.removeAttribute("sizes");
        img.src = photos[i];
        count.textContent = (i + 1) + " / " + photos.length;
        wrap.classList.add("lp-moved");
        preload(photos[(i + 1) % photos.length]);
      });
    }
    prev.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(-1); });
    next.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(1); });
    var x0 = null, y0 = null, swiped = 0;
    wrap.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    wrap.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = Date.now(); go(dx < 0 ? 1 : -1); }
    });
    /* a swipe must not also count as a tap that opens the listing */
    wrap.addEventListener("click", function (e) { if (Date.now() - swiped < 500) { e.preventDefault(); e.stopPropagation(); } }, true);
    return ensure;
  }
  /* map popups (listings map and "What's near" map) */
  function popup(content) {
    if (content.__lp) return;
    var img = content.querySelector("img");
    var b = content.querySelector("[data-map-listing-id]");
    var id = b && b.getAttribute("data-map-listing-id");
    if (!img || !id) return;
    content.__lp = true;
    var wrap = document.createElement("div");
    img.parentNode.insertBefore(wrap, img);
    wrap.appendChild(img);
    var c = null;
    try { c = document.querySelector('[data-listing-id="' + CSS.escape(id) + '"][data-images]'); } catch (e) {}
    var local = []; try { local = c ? JSON.parse(c.dataset.images || "[]") : []; } catch (e) {}
    attach(wrap, img, id, local)();
  }
  /* listing cards */
  function card(el) {
    if (el.__lp) return;
    var wrap = el.querySelector(".card-image-wrap");
    var img = wrap && wrap.querySelector("img");
    var id = el.dataset.listingId || el.dataset.mls;
    if (!img || !id) return;
    el.__lp = true;
    var local = []; try { local = JSON.parse(el.dataset.images || "[]"); } catch (e) {}
    var ensure = attach(wrap, img, id, local);
    var t = null;
    el.addEventListener("mouseenter", function () { t = setTimeout(ensure, 250); });
    el.addEventListener("mouseleave", function () { clearTimeout(t); });
  }
  var css = document.createElement("style");
  css.textContent =
    ".lp-wrap{position:relative}.lp-wrap img{user-select:none;-webkit-user-drag:none}" +
    ".lp-btn{position:absolute;top:50%;z-index:3;transform:translateY(-50%);width:30px;height:30px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#111;font:700 19px/28px system-ui,sans-serif;text-align:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25);opacity:0;pointer-events:none;transition:opacity .15s}" +
    ".lp-prev{left:9px}.lp-next{right:9px}" +
    ".lp-count{position:absolute;right:9px;bottom:9px;z-index:3;padding:2px 8px;border-radius:10px;background:rgba(0,0,0,.6);color:#fff;font:600 11px/16px system-ui,sans-serif;opacity:0;pointer-events:none}" +
    /* popups: arrows + count once photos are in */
    ".leaflet-popup .lp-multi .lp-btn,.leaflet-popup .lp-multi .lp-count{opacity:1;pointer-events:auto}" +
    /* cards: arrows on hover (desktop), always on touch; count after the first move */
    "@media (hover:hover){article.card:hover .card-image-wrap .lp-btn{opacity:1;pointer-events:auto}}" +
    "@media (hover:none){.card-image-wrap .lp-btn{opacity:.85;pointer-events:auto}}" +
    ".card-image-wrap.lp-moved .lp-count{opacity:1}";
  document.head.appendChild(css);
  function scan(n) {
    if (n.nodeType !== 1) return;
    if (n.classList.contains("leaflet-popup-content")) popup(n);
    if (n.matches && n.matches("article.card[data-listing-id]")) card(n);
    if (n.querySelectorAll) {
      n.querySelectorAll(".leaflet-popup-content").forEach(popup);
      n.querySelectorAll("article.card[data-listing-id]").forEach(card);
    }
  }
  function start() {
    document.querySelectorAll("article.card[data-listing-id]").forEach(card);
    new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(scan); }); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
