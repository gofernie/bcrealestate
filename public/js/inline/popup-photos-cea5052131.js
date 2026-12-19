/* popup-photos-v1: arrows + swipe through a listing's photos in map popups (photos load from /api/listing-detail when a popup opens; DDF duplicates dropped when the board feed has photos) */
(function () {
  if (window.__popupPhotosV1) return;
  window.__popupPhotosV1 = true;
  var cache = {};
  function urlOf(x) { if (!x) return ""; if (typeof x === "string") return x; return x.url || x.highRes || x.mediumRes || x.lowRes || x.src || ""; }
  function sized(u) { return /cdn\.repliers\.io/.test(u) && !/[?&]class=/.test(u) ? u + (u.indexOf("?") > -1 ? "&" : "?") + "class=medium" : u; }
  function tidy(list) { list = list.map(urlOf).filter(Boolean); var own = list.filter(function (u) { return !/\/crea\d*\//.test(u); }); return own.length ? own : list; }
  function norm(u) { try { var m = String(u).match(/[?&]url=([^&]+)/); return decodeURIComponent(m ? m[1] : u).split("?")[0]; } catch (e) { return String(u); } }
  function fromCard(id) {
    try {
      var c = document.querySelector('[data-listing-id="' + CSS.escape(id) + '"][data-images]');
      return c ? tidy(JSON.parse(c.dataset.images || "[]")) : [];
    } catch (e) { return []; }
  }
  function load(id) {
    if (!cache[id]) {
      cache[id] = fetch("/api/listing-detail?id=" + encodeURIComponent(id))
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (d) { return tidy(Array.isArray(d && d.images) ? d.images : []); })
        .catch(function () { return []; });
    }
    return cache[id];
  }
  function mk(t, label, cls) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "pp-btn " + cls; b.setAttribute("aria-label", label); b.textContent = t;
    return b;
  }
  function preload(u) { if (u) { var p = new Image(); p.src = u; } }
  function enhance(content) {
    if (content.__pp) return;
    var img = content.querySelector("img");
    var btn = content.querySelector("[data-map-listing-id]");
    if (!img || !btn) return;
    var id = btn.getAttribute("data-map-listing-id");
    if (!id) return;
    content.__pp = true;
    var wrap = document.createElement("div");
    wrap.className = "pp-wrap";
    img.parentNode.insertBefore(wrap, img);
    wrap.appendChild(img);
    var prev = mk("\u2039", "Previous photo", "pp-prev");
    var next = mk("\u203A", "Next photo", "pp-next");
    var count = document.createElement("span");
    count.className = "pp-count";
    wrap.append(prev, next, count);
    var photos = [img.getAttribute("src")];
    var i = 0;
    var ready = null;
    function label() { count.textContent = (i + 1) + " / " + photos.length; }
    function ensure() {
      if (ready) return ready;
      var local = fromCard(id);
      var p = local.length > 3 ? Promise.resolve(local) : load(id).then(function (l) { return l.length ? l : local; });
      ready = p.then(function (list) {
        var first = norm(photos[0]);
        var seen = {}; seen[first] = 1;
        var rest = list.filter(function (u) { var k = norm(u); if (seen[k]) return false; seen[k] = 1; return true; }).map(sized);
        photos = [photos[0]].concat(rest);
        label();
        wrap.classList.toggle("pp-multi", photos.length > 1);
        preload(photos[1]);
      });
      return ready;
    }
    function go(d) {
      ensure().then(function () {
        if (photos.length < 2) return;
        i = (i + d + photos.length) % photos.length;
        img.src = photos[i];
        label();
        preload(photos[(i + 1) % photos.length]);
      });
    }
    prev.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(-1); });
    next.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); go(1); });
    var x0 = null;
    wrap.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    wrap.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 30) go(dx < 0 ? 1 : -1);
    });
    ensure();
  }
  var css = document.createElement("style");
  css.textContent =
    ".pp-wrap{position:relative}.pp-wrap img{user-select:none;-webkit-user-drag:none}" +
    ".pp-btn{position:absolute;top:50%;transform:translateY(-50%);width:28px;height:28px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#111;font:700 18px/26px system-ui,sans-serif;text-align:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25);opacity:0;pointer-events:none;transition:opacity .15s}" +
    ".pp-prev{left:8px}.pp-next{right:8px}" +
    ".pp-count{position:absolute;right:8px;bottom:8px;padding:2px 7px;border-radius:10px;background:rgba(0,0,0,.6);color:#fff;font:600 11px/16px system-ui,sans-serif;opacity:0}" +
    ".pp-multi .pp-btn,.pp-multi .pp-count{opacity:1;pointer-events:auto}";
  document.head.appendChild(css);
  function scan(n) {
    if (n.classList && n.classList.contains("leaflet-popup-content")) enhance(n);
    if (n.querySelectorAll) n.querySelectorAll(".leaflet-popup-content").forEach(enhance);
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
  }).observe(document.body, { childList: true, subtree: true });
})();
