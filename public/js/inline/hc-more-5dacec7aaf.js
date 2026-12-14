/* speed-scripts-v1: moved from src/layouts/Layout.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

/* hc-more-v4: expand "Popular searches" with the rest of the site's searches */
(function () {
  var tries = 0;
  function run() {
    var b = document.querySelector(".hc-intents");
    if (!b || !b.querySelector(".hc-intent")) { if (++tries < 40) setTimeout(run, 250); return; }
    if (b.querySelector(".hc-see-all")) return;
    var first = b.querySelector(".hc-intent").getAttribute("href") || "";
    var city = first.split("/").filter(Boolean)[0] || "nanaimo";
    var cityName = city.replace(/-/g, " ");
    var norm = function (h) { return String(h || "").replace(/\/+$/, "").toLowerCase(); };
    var have = new Set([].map.call(b.querySelectorAll(".hc-intent"), function (a) { return norm(a.getAttribute("href")); }));
    var esc = function (s) { return String(s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var clip = function (s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trim() + "\u2026" : s; };
    fetch("/api/intent-pages?city=" + encodeURIComponent(city)).then(function (r) { return r.json(); }).then(function (j) {
      var seen = new Set(), extra = [];
      (j.pages || []).filter(function (p) { return p && p.slug; })
        .sort(function (a, c) { return (Number(a.featured_rank) || 999) - (Number(c.featured_rank) || 999); })
        .forEach(function (p) { var h = "/" + city + "/" + p.slug; if (seen.has(p.slug) || have.has(norm(h))) return; seen.add(p.slug); extra.push(p); });
      extra = extra.slice(0, 9);
      if (!extra.length) return;
      extra.forEach(function (p) {
        var a = document.createElement("a");
        a.className = "hc-intent"; a.setAttribute("data-hc-extra", ""); a.style.setProperty("display", "none", "important");
        a.href = "/" + city + "/" + p.slug;
        var title = String(p.card_title || p.hero_heading || p.slug.replace(/-/g, " ")).replace(new RegExp("^" + cityName + "\\s+", "i"), "");
        a.innerHTML = "<strong>" + esc(clip(title, 48)) + "</strong><span>" + esc(clip(p.intro_copy || p.lifestyle_angle || "", 110)) + "</span>";
        b.appendChild(a);
      });
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "hc-see-all"; btn.innerHTML = "Show more searches &darr;";
      btn.style.cssText = "grid-column:1/-1;justify-self:center;margin-top:10px;background:none;border:1px solid rgba(255,255,255,.45);color:#fff;border-radius:999px;padding:7px 18px;font:inherit;font-size:.9rem;font-weight:600;cursor:pointer;";
      btn.addEventListener("click", function () {
        var open = btn.getAttribute("data-open") !== "1";
        b.querySelectorAll("[data-hc-extra]").forEach(function (e) { if (open) e.style.removeProperty("display"); else e.style.setProperty("display", "none", "important"); });
        btn.setAttribute("data-open", open ? "1" : "0");
        btn.innerHTML = open ? "Show fewer &uarr;" : "Show more searches &darr;";
      });
      b.appendChild(btn);
    }).catch(function () {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
