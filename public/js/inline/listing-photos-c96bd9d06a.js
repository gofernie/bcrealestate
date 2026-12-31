/* listing-photos-v4: click arrows or swipe through a listing's photos on map popups and listing cards.
   Photos come from /api/listing-detail, fetched once per listing: when a popup opens, or when a card is hovered (desktop) / its arrow is tapped.
   DDF (crea) duplicates are dropped when the board feed has photos. v2: photos already on the card show at once (no wait for the first click), and the photo box keeps its size whatever shape each photo is. v4: later photos get the same white-border trim, measured before they are shown, so nothing jumps. */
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
  /* white-border trim, same method as the layout's pbz script, but measured before a photo is shown so it never jumps */
  var trims = {};
  function edges(d, w, h) {
    function wp(x, y) { var p = (y * w + x) * 4; return d[p] > 212 && d[p + 1] > 212 && d[p + 2] > 212 && Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]) < 18; }
    function rowWhite(y) { var a = Math.floor(w * .2), b = Math.ceil(w * .8), ok = 0; for (var x = a; x < b; x++) if (wp(x, y)) ok++; return ok / (b - a) > 0.85; }
    function colWhite(x) { var a = Math.floor(h * .2), b = Math.ceil(h * .8), ok = 0; for (var y = a; y < b; y++) if (wp(x, y)) ok++; return ok / (b - a) > 0.85; }
    var t = 0, bo = 0, l = 0, r = 0;
    while (t < h / 3 && rowWhite(t)) t++;
    while (bo < h / 3 && rowWhite(h - 1 - bo)) bo++;
    while (l < w / 3 && colWhite(l)) l++;
    while (r < w / 3 && colWhite(w - 1 - r)) r++;
    var pad = 3;
    return { t: t ? (t + pad) / h : 0, b: bo ? (bo + pad) / h : 0, l: l ? (l + pad) / w : 0, r: r ? (r + pad) / w : 0, ar: w / h };
  }
  function trim(u) {
    if (!u) return Promise.resolve(null);
    if (trims[u]) return trims[u];
    trims[u] = new Promise(function (res) {
      var probe = /[?&]class=/.test(u) ? u.replace(/([?&]class=)[a-z]+/, "$1small") : u;
      var p = new Image(); p.crossOrigin = "anonymous";
      p.onload = function () {
        try {
          var w = 200, h = Math.max(1, Math.round(w * p.naturalHeight / p.naturalWidth)), c = document.createElement("canvas"); c.width = w; c.height = h;
          var g = c.getContext("2d"); g.drawImage(p, 0, 0, w, h);
          res(edges(g.getImageData(0, 0, w, h).data, w, h));
        } catch (e) { res(null); }
      };
      p.onerror = function () { res(null); };
      p.src = probe + (probe.indexOf("?") > -1 ? "&" : "?") + "pbz=1";
    });
    return trims[u];
  }
  function applyTrim(img, e) {
    img.style.removeProperty("scale"); img.style.removeProperty("transform-origin"); img.style.removeProperty("object-position");
    if (!e || !(e.t || e.b || e.l || e.r)) return;
    var Wb = img.clientWidth, Hb = img.clientHeight, nw = e.ar, nh = 1;
    if (!Wb || !Hb) return;
    img.style.setProperty("object-position", "50% 50%", "important");
    var k = Math.max(Wb / nw, Hb / nh), Wr = nw * k, Hr = nh * k, ox = (Wr - Wb) / 2, oy = (Hr - Hb) / 2;
    var vt = Math.max(0, e.t * Hr - oy), vb = Math.max(0, e.b * Hr - oy), vl = Math.max(0, e.l * Wr - ox), vr = Math.max(0, e.r * Wr - ox);
    if (vt + vb < 0.5 && vl + vr < 0.5) return;
    var s = Math.min(2, Math.max(Hb / Math.max(1, Hb - vt - vb), Wb / Math.max(1, Wb - vl - vr)) * 1.01);
    img.style.setProperty("scale", String(Math.round(s * 1000) / 1000), "important");
    img.style.setProperty("transform-origin", (vl + vr > 0.5 ? Math.round(vl / (vl + vr) * 100) : 50) + "% " + (vt + vb > 0.5 ? Math.round(vt / (vt + vb) * 100) : 50) + "%", "important");
  }
  function loaded(u) { return new Promise(function (res) { var p = new Image(); p.onload = p.onerror = function () { res(); }; p.src = u; }); }
  function within(p, ms) { return Promise.race([p, new Promise(function (res) { setTimeout(res, ms); })]); }
  function btn(t, label, cls) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "lp-btn " + cls; b.setAttribute("aria-label", label); b.textContent = t;
    ["pointerdown", "mousedown", "touchstart"].forEach(function (ev) { b.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    return b;
  }
  /* wrap: element holding the img; id: listing id; localImages: photos already on the page */
  var lastWrap = null;
  var offscreen = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (!e.isIntersecting && e.target.__lpReset) e.target.__lpReset(); });
  }) : null;
  function attach(wrap, img, id, localImages) {
    var prev = btn("\u2039", "Previous photo", "lp-prev");
    var next = btn("\u203A", "Next photo", "lp-next");
    var count = document.createElement("span");
    count.className = "lp-count";
    wrap.append(prev, next, count);
    wrap.classList.add("lp-wrap");
    var first = img.getAttribute("src");
    var photos = [first];
    var i = 0;
    var ready = null;
    var locked = false;
    /* photos already on the page (the card's first few) work straight away; the full set replaces them when it arrives */
    function build(list) {
      var seen = {}; seen[norm(first)] = 1;
      return [first].concat(list.filter(function (u) { var k = norm(u); if (seen[k]) return false; seen[k] = 1; return true; }).map(sized));
    }
    function show() {
      count.textContent = (i + 1) + " / " + photos.length;
      wrap.classList.toggle("lp-multi", photos.length > 1);
    }
    photos = build(tidy(localImages || []));
    if (photos.length > 1) show();
    function ensure() {
      if (ready) return ready;
      ready = load(id).then(function (l) {
        if (!l.length) return;
        var current = norm(photos[i]);
        photos = build(tidy(localImages || []).concat(l));
        var at = -1;
        for (var k = 0; k < photos.length; k++) { if (norm(photos[k]) === current) { at = k; break; } }
        i = at > -1 ? at : 0;
        show();
        warm();
      });
      return ready;
    }
    /* hover-preload-v1: get the next photo and its white-border check done before the arrow is clicked, so it shows at once */
    function warm() {
      var u = photos[(i + 1) % photos.length];
      if (photos.length > 1 && u !== photos[0]) { preload(u); trim(u); }
    }
    ensure.warm = warm;
    /* keep the photo box the same size whatever shape the next photo is */
    function lock() {
      if (locked) return;
      var r = img.getBoundingClientRect();
      if (r.width && r.height) {
        img.style.aspectRatio = (r.width / r.height).toFixed(4);
        img.style.width = "100%";
        img.style.height = "auto";
        img.style.objectFit = "cover";
        locked = true;
      }
    }
    var seq = 0;
    function step(d) {
      lock();
      i = (i + d + photos.length) % photos.length;
      var at = i, my = ++seq, u = photos[at];
      wrap.classList.add("lp-moved");
      show();
      var after = photos[(at + 1) % photos.length];
      if (at === 0) {
        /* first photo: the layout's own trim handles it (already measured) */
        img.removeAttribute("srcset"); img.removeAttribute("sizes");
        img.__pbz = null; img.src = u;
      } else {
        /* swap only once the photo is loaded and its white border measured, then show both together */
        within(Promise.all([trim(u), loaded(u)]), 1500).then(function () {
          if (my !== seq) return;
          within(trims[u], 50).then(function (e) {
            if (my !== seq) return;
            img.removeAttribute("srcset"); img.removeAttribute("sizes");
            try { img.__pbz = new URL(u, location.href).href; } catch (x) {}
            img.src = u;
            applyTrim(img, e);
          });
        });
      }
      preload(after);
      if (after !== photos[0]) trim(after);
    }
    /* photo-reset-v1: once they've moved on, the card goes back to its first photo so they can recognise it again */
    function reset() {
      if (i === 0) return;
      seq++; i = 0;
      img.removeAttribute("srcset"); img.removeAttribute("sizes");
      img.__pbz = null; img.src = photos[0];
      wrap.classList.remove("lp-moved");
      show();
    }
    wrap.__lpReset = reset;
    /* open-same-photo-v1: which photo is up right now ("" = the first one). openSheet in intent-review-modal.js asks this */
    wrap.__lpCurrent = function () { return i > 0 ? photos[i] : ""; };
    function go(d) {
      if (lastWrap && lastWrap !== wrap && lastWrap.__lpReset) lastWrap.__lpReset();
      lastWrap = wrap;
      ensure();
      if (photos.length > 1) { step(d); return; }
      ready.then(function () { if (photos.length > 1) step(d); });
    }
    prev.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(-1); });
    next.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(1); });
    var x0 = null, y0 = null, swiped = 0;
    wrap.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; ensure(); }, { passive: true });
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
    var leave = null;
    el.addEventListener("mouseenter", function () { clearTimeout(leave); ensure.warm(); t = setTimeout(ensure, 120); });
    el.addEventListener("mouseleave", function () { clearTimeout(t); leave = setTimeout(function () { if (wrap.__lpReset) wrap.__lpReset(); }, 2500); });
    if (offscreen) offscreen.observe(wrap);
  }
  var css = document.createElement("style");
  css.textContent =
    ".lp-wrap{position:relative}.lp-wrap img{user-select:none;-webkit-user-drag:none}" +
    ".lp-btn{position:absolute;top:50%;z-index:3;transform:translateY(-50%);width:34px;height:34px;padding:0;border:1px solid rgba(255,255,255,.4);border-radius:50%;background:rgba(17,17,17,.42);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:transparent;font-size:0;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25);opacity:0;pointer-events:none;transition:opacity .15s,background .15s,transform .15s}.lp-btn:hover{background:rgba(17,17,17,.68);transform:translateY(-50%) scale(1.06)}.lp-btn::before{content:\"\";position:absolute;left:50%;top:50%;width:8px;height:8px;border:solid #fff;border-width:0 2px 2px 0}.lp-prev::before{transform:translate(-30%,-50%) rotate(135deg)}.lp-next::before{transform:translate(-70%,-50%) rotate(-45deg)}" + /* card-arrows-v2 */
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
