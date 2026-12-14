/* speed-scripts-v1: moved from src/components/IntentModalController.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

(() => {
  if (window.__watchHomeInit) return;
  window.__watchHomeInit = true;
  const KEY = "watchedListings";
  const $ = (id) => document.getElementById(id);
  const readMap = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const writeMap = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {} };
  const txt = (id) => ($(id)?.textContent || "").trim();
  let lastClickedCard = null;
  document.addEventListener("click", (e) => {
    const c = e.target instanceof Element ? e.target.closest("[data-listing-id]") : null;
    if (c && !c.closest("#preview-sheet")) lastClickedCard = c;
  }, true);
  const idOf = (el) => (el ? String(el.dataset.listingId || el.dataset.itemId || el.dataset.mls || "").trim() : "");
  const listingId = () => {
    const a = idOf(window.__activeIntentCard);
    if (a) return a;
    const p = new URLSearchParams(location.search).get("listing_id") || new URLSearchParams(location.search).get("mls");
    if (p) return p.trim();
    const addr = txt("sheet-address").toLowerCase();
    if (addr && addr !== "address") {
      const cards = [...document.querySelectorAll("[data-listing-id]")];
      for (const c of cards) {
        const ca = String(c.dataset.address || "").trim().toLowerCase();
        if (ca && (ca === addr || ca.startsWith(addr) || addr.startsWith(ca))) return idOf(c);
      }
      for (const c of cards) {
        if ((c.textContent || "").toLowerCase().includes(addr)) return idOf(c);
      }
    }
    return idOf(lastClickedCard);
  };
  window.__modalListingId = listingId;

  function setWatching(on, last4) {
    const btn = $("watch-home-btn"), card = $("watch-home-card");
    if (!btn || !card) return;
    btn.classList.toggle("is-watching", on);
    btn.querySelector(".watch-home__label").textContent = on ? "You're watching" : "Watch";
    card.classList.toggle("is-done", on);
    card.querySelector(".watch-home__title").textContent = on ? "You're watching this home" : "Watch this home?";
    card.querySelector(".watch-home__sub").textContent = on
      ? "We'll text \u2022\u2022\u2022" + (last4 || "") + " if the price drops or it sells."
      : "Get a text if the price drops or it sells.";
    $("watch-home-msg").textContent = "No calls. Reply STOP anytime.";
  }

  function reset() { if (document.activeElement?.closest?.("#watch-home-card, #together-card")) return;
    const card = $("watch-home-card"), home = $("watch-home");
    if (!card || !home) return;
    if (card.parentElement !== home) home.appendChild(card);
    card.hidden = true;
    $("watch-home-btn")?.setAttribute("aria-expanded", "false");
    const w = readMap()[listingId()];
    setWatching(!!w, w);
  }

  function openCard(anchor, focus) {
    const card = $("watch-home-card");
    if (!card) return;
    if (anchor && anchor.isConnected) anchor.insertAdjacentElement("afterend", card);
    else $("watch-home").appendChild(card);
    card.hidden = false;
    $("watch-home-btn")?.setAttribute("aria-expanded", "true");
    if (focus && !card.classList.contains("is-done") && !matchMedia("(pointer: coarse)").matches) $("watch-home-phone")?.focus({ preventScroll: true });
  }

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest("#watch-home-btn")) {
      const card = $("watch-home-card");
      if (card.hidden || card.parentElement !== $("watch-home")) openCard(null, true);
      else { card.hidden = true; $("watch-home-btn").setAttribute("aria-expanded", "false"); }
      return;
    }
  });

  document.addEventListener("submit", async (e) => {
    if (!(e.target instanceof Element) || e.target.id !== "watch-home-form") return;
    e.preventDefault();
    const msg = $("watch-home-msg"), sub = $("watch-home-submit");
    const id = listingId();
    if (!id) { msg.textContent = "Couldn't find this listing. Refresh and try again."; return; }
    sub.disabled = true; sub.textContent = "\u2026";
    try {
      const res = await fetch("/api/watch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: $("watch-home-phone").value,
          listing_id: id,
          address: txt("sheet-address"),
          price: txt("sheet-price"),
          page_path: location.pathname,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) { msg.textContent = j.error || "Couldn't save that. Try again."; return; }
      const m = readMap(); m[id] = j.last4; writeMap(m);
      setWatching(true, j.last4);
    } catch {
      msg.textContent = "Network error. Try again.";
    } finally {
      sub.disabled = false; sub.textContent = "Watch";
    }
  });

  function init() {
    reset();
    const addr = $("sheet-address");
    if (addr) new MutationObserver(reset).observe(addr, { childList: true, characterData: true, subtree: true });
    window.addEventListener("popstate", reset);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
