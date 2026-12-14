/* speed-scripts-v1: moved from src/pages/[city]/index.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

/* explore-map-v1: List / Map toggle for "Explore by area". Leaflet loads only when Map is opened. */
(function () {
  function loadLeaflet(cb) {
    if (window.L) return cb();
    if (!document.querySelector('link[href*="leaflet@1.9.4"]')) { var c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(c); }
    var s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.onload = cb; document.head.appendChild(s);
  }
  function build(box) {
    if (box.dataset.built) return; box.dataset.built = "1";
    var shapes = []; try { shapes = JSON.parse((document.getElementById("home-area-boundaries-json") || {}).textContent || "[]"); } catch (e) {}
    var counts = {}; try { counts = JSON.parse(box.dataset.counts || "{}"); } catch (e) {}
    var city = box.dataset.city, accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#2f6f73";
    var pages = []; try { pages = JSON.parse((document.querySelector("[data-area-pages]") || {}).getAttribute("data-area-pages") || "[]"); } catch (e) {}
    var cnt = function (slug) { return Number(counts[slug] || counts[slug.replace(/\s+/g, "-")] || 0); };
    var max = Math.max.apply(null, shapes.map(function (s) { return cnt(s.slug); }).concat([1]));
    var title = function (t) { return t.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); };
    var map = window.L.map(box, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    window.L.tileLayer(window.__JAWG_TILE_URL__ || "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { maxZoom: 18, attribution: window.__JAWG_TILE_URL__ ? "&copy; Jawg &copy; OpenStreetMap" : "&copy; OpenStreetMap &copy; CARTO" }).addTo(map);
    var group = window.L.featureGroup().addTo(map);
    shapes.forEach(function (s) {
      if (!s.geometry) return;
      var n = cnt(s.slug), t = n / max;
      var layer = window.L.geoJSON(s.geometry, { style: { color: "#111", weight: 1, opacity: .55, fillColor: accent, fillOpacity: n ? .12 + t * .55 : .04 } });
      var slugDash = s.slug.replace(/\s+/g, "-");
      var href = pages.indexOf(slugDash) >= 0 ? "/" + city + "/" + slugDash : "/" + city + "?area=" + encodeURIComponent(s.slug) + "#homepage-listings";
      layer.bindTooltip(title(s.slug) + " \u00b7 " + n + (n === 1 ? " listing" : " listings"), { sticky: true, className: "hn-tip", direction: "top" });
      layer.on("mouseover", function () { layer.setStyle({ weight: 2.5, opacity: 1 }); });
      layer.on("mouseout", function () { layer.setStyle({ weight: 1, opacity: .55 }); });
      layer.on("click", function () { location.href = href; });
      layer.addTo(group);
    });
    var legend = window.L.control({ position: "bottomleft" });
    legend.onAdd = function () { var d = window.L.DomUtil.create("div", "hn-legend"); d.innerHTML = "Fewer<i></i>More listings"; return d; };
    legend.addTo(map);
    box._hnFit = function () { map.invalidateSize(); if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [16, 16] }); };
  }
  function init() {
    var sec = document.querySelector(".locus-home-explore"); if (!sec || sec.dataset.mapBound) return;
    var box = sec.querySelector(".hn-map"), grid = sec.querySelector("#explore-panel-areas .locus-home-neighbourhood-grid");
    if (!box || !grid) return; sec.dataset.mapBound = "1";
    sec.querySelectorAll("[data-hn-view]").forEach(function (b) {
      b.addEventListener("click", function () {
        var map = b.getAttribute("data-hn-view") === "map";
        sec.querySelectorAll("[data-hn-view]").forEach(function (x) { x.classList.toggle("on", x === b); });
        box.hidden = !map; grid.classList.toggle("hn-hide", map);
        if (map) loadLeaflet(function () { build(box); requestAnimationFrame(function () { box._hnFit && box._hnFit(); }); });
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  document.addEventListener("astro:page-load", init);
})();
