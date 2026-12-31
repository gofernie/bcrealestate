/* admin-photo-zoom-v1: click a photo in the Hero or Markets photo grids to see it big, step through the rest, and pick it from there.
   Works on any grid listed in GRIDS. The buttons in the pop-up press the ones on the photo's own card, so there is one set of rules. */
(function () {
  var GRIDS = "#featuredListingPhotoGrid, [data-market-photo-grid], #homepageHeroImages";
  var css = document.createElement("style");
  css.textContent =
    ":is(" + GRIDS + ") img{cursor:zoom-in}:is(" + GRIDS + ") img:focus-visible{outline:3px solid #1463b8;outline-offset:-3px}" +
    "dialog.apz{box-sizing:border-box;width:min(1500px,calc(100vw - 32px));max-width:none;max-height:calc(100vh - 32px);margin:auto;padding:14px;border:0;border-radius:12px;background:#fff;color:#1c2422;font:16px/1.4 'DM Sans',system-ui,sans-serif;box-shadow:0 30px 90px rgba(0,0,0,.45);overflow:hidden}" +
    "dialog.apz::backdrop{background:rgba(10,14,13,.78)}html:has(dialog.apz[open]){overflow:hidden}" +
    ".apz-pic{position:relative;display:grid;place-items:center;height:calc(100vh - 142px);border-radius:8px;background:#121615;overflow:hidden}.apz-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.apz-pic button{z-index:1}" +
    ".apz-pic button,.apz-x{position:absolute;display:grid;place-items:center;width:48px;height:48px;padding:0;border:1px solid rgba(255,255,255,.35);border-radius:50%;background:rgba(15,20,18,.72);color:#fff;font:600 26px/1 system-ui,sans-serif;cursor:pointer}.apz-pic button:hover,.apz-x:hover{background:#000}" +
    ".apz-prev{left:14px;top:calc(50% - 24px)}.apz-next{right:14px;top:calc(50% - 24px)}.apz-x{right:26px;top:26px;z-index:2}" +
    "@media(max-width:640px){.apz-pic{height:calc(100vh - 230px)}}" +
    ".apz-bar{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;min-height:46px;padding-top:14px}.apz-info{margin-right:auto}.apz-info small{display:block;color:#55605c;font-size:14px}.apz-info small.is-low{color:#9a4a12;font-weight:600}" +
    ".apz-bar button{min-height:44px;padding:0 18px;border:1px solid #b9c1bd;border-radius:8px;background:#fff;color:#1c2422;font:600 15px/1 inherit;font-family:inherit;cursor:pointer}.apz-bar button:hover{border-color:#1c2422}.apz-bar button.is-on{border-color:#1f6b4a;background:#1f6b4a;color:#fff}" +
    "dialog.apz button:focus-visible{outline:3px solid #6aa7e8;outline-offset:2px}";
  document.head.appendChild(css);
  var d = null, grid = null, at = 0, shown = 0;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === "button") e.type = "button"; return e; }
  function imgs() { return grid ? [].slice.call(grid.querySelectorAll("img")) : []; }
  // the grid shows small copies of some photos; this is the full one
  function full(src) {
    var m = String(src).match(/\/cdn-cgi\/image\/[^/]*\/(https?:.*)$/); if (m) src = m[1];
    try { var u = new URL(src, location.href); if (/unsplash\.com$/.test(u.hostname)) { u.searchParams.set("w", "2400"); u.searchParams.set("q", "85"); } if (u.hostname === "cdn.repliers.io") u.searchParams.delete("class"); return u.href; } catch (e) { return src; }
  }
  function buttons() { // the card's own buttons, by position, because the grid redraws after each click
    var im = imgs()[at], card = im && im.parentElement; return card ? [].slice.call(card.querySelectorAll("button")).filter(function (b) { return !/remove/i.test(b.textContent); }) : [];
  }
  function drawButtons() {
    var box = d.querySelector(".apz-acts"); box.textContent = "";
    buttons().forEach(function (b, k) {
      var c = el("button", /selected|shown|showing/i.test(b.textContent) ? "is-on" : "", b.textContent.trim()); c.disabled = b.disabled;
      c.addEventListener("click", function () { var real = buttons()[k]; if (real) real.click(); setTimeout(function () { drawButtons(); var n = box.querySelectorAll("button")[k]; if (n) n.focus(); }, 30); }); box.appendChild(c);
    });
  }
  function show(i) {
    var list = imgs(); if (!list.length) return d.close();
    at = (i + list.length) % list.length; var my = ++shown, pic = d.querySelector(".apz-pic img"), size = d.querySelector(".apz-info small"), src = full(list[at].src);
    d.querySelector(".apz-info b").textContent = "Photo " + (at + 1) + " of " + list.length; size.className = ""; size.textContent = "Loading the full photo...";
    pic.src = list[at].src; pic.alt = list[at].alt; // the small copy shows at once
    var big = new Image(); big.onload = function () {
      if (my !== shown) return; pic.src = src; var low = big.naturalWidth < 1500, tall = big.naturalHeight > big.naturalWidth;
      size.textContent = big.naturalWidth + " x " + big.naturalHeight + (tall ? ". Tall photo: a hero only shows a strip of it." : low ? ". Small for a hero, it will look soft on a big screen." : ""); size.className = tall || low ? "is-low" : "";
    }; big.onerror = function () { if (my === shown) size.textContent = "Couldn't load the full photo."; }; big.src = src;
    var one = list.length < 2; d.querySelector(".apz-prev").hidden = one; d.querySelector(".apz-next").hidden = one; drawButtons();
    if (!one) new Image().src = full(list[(at + 1) % list.length].src);
  }
  function build() {
    d = el("dialog", "apz"); d.setAttribute("aria-label", "Photo");
    var x = el("button", "apz-x", "\u00d7"), box = el("div", "apz-pic"), p = el("button", "apz-prev", "\u2039"), n = el("button", "apz-next", "\u203a"), bar = el("div", "apz-bar"), info = el("div", "apz-info");
    x.setAttribute("aria-label", "Close"); p.setAttribute("aria-label", "Previous photo"); n.setAttribute("aria-label", "Next photo");
    box.append(el("img"), p, n); info.append(el("b"), el("small")); var acts = el("div", "apz-acts"); acts.style.cssText = "display:flex;gap:10px;flex-wrap:wrap"; bar.append(info, acts); d.append(x, box, bar); document.body.appendChild(d);
    x.addEventListener("click", function () { d.close(); }); p.addEventListener("click", function () { show(at - 1); }); n.addEventListener("click", function () { show(at + 1); });
    d.addEventListener("click", function (e) { if (e.target === d || e.target === box) d.close(); });
    document.addEventListener("keydown", function (e) { if (!d.open) return; if (e.key === "ArrowLeft") { e.preventDefault(); show(at - 1); } if (e.key === "ArrowRight") { e.preventDefault(); show(at + 1); } if (e.key === "Enter") e.stopPropagation(); });
  }
  document.addEventListener("click", function (e) {
    var im = e.target.closest && e.target.closest("img"), g = im && im.closest(GRIDS); if (!g || e.target.closest("dialog")) return;
    e.preventDefault(); if (!d) build(); grid = g; if (!d.open) d.showModal(); show(imgs().indexOf(im));
  });
})();
