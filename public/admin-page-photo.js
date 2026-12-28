/* page-photo-v1: upload / Unsplash / remove for the Photo field on the page editor. It fills the link box; the page's own Save button saves it. */
(function () {
  var f = document.getElementById("page-photo"); if (!f) return;
  var $ = function (s) { return f.querySelector(s); };
  var link = f.querySelector('[name="hero_image_url"]'), st = $("[data-status]"), file = $("[data-file]"), pic = $("[data-preview]"), up = $("[data-upload]"), q = $("[data-q]"), grid = $("[data-grid]");
  function say(m, bad) { st.textContent = m; st.style.color = bad ? "#b42318" : "#7a837e"; }
  function show() { var u = link.value.trim(); pic.hidden = !u; if (u) pic.src = u; else pic.removeAttribute("src"); $("[data-remove]").hidden = !u; }
  function use(url, note) { link.value = url; link.dispatchEvent(new Event("input", { bubbles: true })); say(note); }
  link.addEventListener("input", show); show();
  up.onclick = function () { file.click(); };
  file.onchange = async function () {
    var img = file.files[0]; if (!img) return;
    say("Uploading\u2026"); up.disabled = true;
    try {
      // Netlify rejects big uploads, so shrink large photos here first
      if (img.size > 1.5 * 1024 * 1024) {
        try {
          var bm = await createImageBitmap(img, { imageOrientation: "from-image" }), k = Math.min(1, 2400 / Math.max(bm.width, bm.height)), c = document.createElement("canvas");
          c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
          var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
          var blob = await new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.85); });
          if (blob && blob.size < img.size) img = new File([blob], "photo.jpg", { type: "image/jpeg" });
        } catch (e) {}
      }
      if (img.size > 4 * 1024 * 1024) throw new Error("That photo is too large. Try a JPG under 4 MB.");
      var fd = new FormData(); fd.append("siteId", f.dataset.site); fd.append("marketCity", f.dataset.city); fd.append("image", img);
      var r = await fetch("/api/admin/hero-image-upload", { method: "POST", body: fd }), d = await r.json().catch(function () { return {}; });
      if (!r.ok || !d.url) throw new Error(d.error || "Upload failed (" + r.status + ").");
      use(d.url, "Uploaded. Save the page to keep it.");
    } catch (e) { say(e.message, true); }
    up.disabled = false; file.value = "";
  };
  $("[data-remove]").onclick = function () { use("", "Removed. Save the page to keep it that way."); };
  q.value = String(f.dataset.city || "").replace(/-/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }) + " BC";
  async function search() {
    if (!q.value.trim()) return;
    say("Searching\u2026"); grid.textContent = "";
    try {
      var r = await fetch("/api/admin/social-unsplash?o=landscape&q=" + encodeURIComponent(q.value.trim()) + "&page=1"), d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(d.error || "Search failed.");
      (d.results || []).forEach(function (p) {
        var b = document.createElement("button"), i = document.createElement("img"); b.type = "button"; b.title = "Photo by " + p.name + " on Unsplash";
        b.style.cssText = "padding:0;border:0;border-radius:8px;overflow:hidden;cursor:pointer;aspect-ratio:3/2;background:#ece8e0"; i.src = p.thumb; i.alt = b.title; i.style.cssText = "display:block;width:100%;height:100%;object-fit:cover"; b.appendChild(i);
        b.onclick = function () {
          if (p.download) fetch("/api/admin/social-unsplash", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ download: p.download }) }).catch(function () {});
          use(p.raw + "&w=1600&q=80&fit=max", "Picked. Save the page to keep it."); $("[data-search]").hidden = true; pic.scrollIntoView({ behavior: "smooth", block: "center" });
        };
        grid.appendChild(b);
      });
      say((d.results || []).length ? "Click a photo to use it." : "No photos found. Try other words.");
    } catch (e) { say(e.message, true); }
  }
  $("[data-find]").onclick = function () { $("[data-search]").hidden = false; search(); };
  $("[data-go]").onclick = search;
  q.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); search(); } };
})();
