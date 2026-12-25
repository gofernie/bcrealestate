/* speed-scripts-v1: moved from src/components/SlugSaveSearch.astro (was inline). Edit here, then rename with a new hash so browsers refetch. */

  document.querySelectorAll("[data-slug-save-search]").forEach((root) => {
    if (root.dataset.saveSearchReady === "true") return;
    root.dataset.saveSearchReady = "true";

    const openButton = root.querySelector("[data-slug-save-open]");
    const form = root.querySelector("[data-slug-save-form]");
    const cancelButton = root.querySelector("[data-slug-save-cancel]");
    const status = root.querySelector("[data-slug-save-status]");
    const submitButton = root.querySelector(".slug-save-search__submit");
    const readback = root.querySelector("[data-slug-save-readback]");
    const savedList = root.querySelector("[data-slug-saved-list]");
    const savedItems = root.querySelector("[data-slug-saved-list-items]");
    const savedEmpty = root.querySelector("[data-slug-saved-list-empty]");
    const savedError = root.querySelector("[data-slug-saved-list-error]");
    const savedKey = "locus:buyer-saved-searches:v1";
    const contactKey = "locus:buyer-search-contact:v1";

    const prefillContact = () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(contactKey) || "null");
        if (!saved || typeof saved !== "object") return;
        for (const field of ["name", "email", "phone"]) {
          const input = form.querySelector(`input[name="${field}"]`);
          if (input && !input.value.trim() && typeof saved[field] === "string") {
            input.value = saved[field];
          }
        }
      } catch {
        // The form still works if browser storage is unavailable.
      }
    };

    const readSavedSearches = () => {
      const data = JSON.parse(localStorage.getItem(savedKey) || "[]");
      return Array.isArray(data) ? data : [];
    };

    const renderSavedSearches = () => {
      let searches;
      try {
        searches = readSavedSearches();
      } catch {
        savedItems.replaceChildren();
        savedEmpty.hidden = true;
        savedError.hidden = false;
        return;
      }

      savedItems.replaceChildren();
      savedError.hidden = true;
      for (const search of searches) {
        if (!search || typeof search.url !== "string") continue;
        let url;
        try {
          url = new URL(search.url);
        } catch {
          continue;
        }
        if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) continue;

        const item = document.createElement("article");
        item.className = "slug-saved-list__item";
        const title = document.createElement("h3");
        title.textContent = String(search.name || search.summary || "Saved search");
        item.appendChild(title);
        if (search.summary && search.summary !== search.name) {
          const summary = document.createElement("p");
          summary.textContent = String(search.summary);
          item.appendChild(summary);
        }
        const actions = document.createElement("div");
        actions.className = "slug-saved-list__actions";
        const open = document.createElement("a");
        open.href = url.href;
        open.textContent = "View homes";
        actions.append(open);
        item.appendChild(actions);
        savedItems.appendChild(item);
      }
      savedEmpty.hidden = savedItems.childElementCount > 0;
    };

    root.querySelector("[data-slug-saved-list-open]")?.addEventListener("click", () => {
      renderSavedSearches();
      savedList.showModal();
    });
    root.querySelector("[data-slug-saved-list-close]")?.addEventListener("click", () => savedList.close());
    savedList?.addEventListener("click", (event) => {
      if (event.target === savedList) savedList.close();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === savedKey && savedList?.open) renderSavedSearches();
    });

    const getLiveSearch = () => {
      const params = new URLSearchParams(window.location.search);
      const select = (selector) => document.querySelector(selector);
      const value = (selector, key) =>
        select(selector)?.value || params.get(key) || "";

      const areaSelect = select(".area-filter-select");
      const chosenAreas = areaSelect instanceof HTMLSelectElement
        ? [...areaSelect.selectedOptions]
            .filter((option) => option.value !== "all")
            .map((option) => ({
              value: option.value,
              label: option.textContent.trim(),
            }))
        : params.getAll("area").map((area) => ({
            value: area,
            label: area.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          }));

      if (!chosenAreas.length && root.dataset.area) {
        chosenAreas.push({
          value: root.dataset.area,
          label: root.dataset.area.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        });
      }

      const homePriceCandidate = document.querySelector(
  '#home-hero-search select[name="maxPrice"], #home-filter-form select[name="maxPrice"]'
);

const homePriceSelect =
  homePriceCandidate instanceof HTMLSelectElement
    ? homePriceCandidate
    : null;

const pagePriceSelect = select(".price-filter-select");

// On the homepage, the native hero select is the source of truth.
// Other pages continue to use their local price control.
const priceSelect = homePriceSelect || pagePriceSelect;

const priceBand =
  String(homePriceSelect?.value || "").trim() ||
  String(value(".price-filter-select", "price") || "").trim();

const hasPriceBand =
  Boolean(priceBand) &&
  priceBand !== "all" &&
  priceBand !== "0";
      const savedMaxPrice = String(root.dataset.maxPrice || "").trim();
const savedOverPrice = savedMaxPrice.match(/^over-(\d+)$/);
const savedMaxPriceNumber = Number(savedMaxPrice);
const hasSavedMaxPrice =
  Number.isFinite(savedMaxPriceNumber) &&
  savedMaxPriceNumber > 0;

const priceLabel = hasPriceBand
  ? priceSelect?.selectedOptions?.[0]?.textContent?.trim() || priceBand
  : savedOverPrice
    ? `Over $${Number(savedOverPrice[1]).toLocaleString("en-CA")}`
    : hasSavedMaxPrice
      ? `Up to $${savedMaxPriceNumber.toLocaleString("en-CA")}`
      : root.dataset.minPrice && Number(root.dataset.minPrice) > 0
        ? `From $${Number(root.dataset.minPrice).toLocaleString("en-CA")}`
        : "";

      const beds = value(".beds-filter-select", "beds");
      const baths = value(".baths-filter-select", "baths");
      const type = value(".type-filter-select", "type") ||
        root.dataset.propertyType || "";
      const expansionKm = Number(document.body.dataset.areaExpansionKm || 0);

      const criteria = {
        areaBufferKm: expansionKm || 0,
        url: window.location.href,
        area: params.getAll("area").length
          ? params.getAll("area")
          : root.dataset.area || "",
        propertyType: params.get("type") || root.dataset.propertyType || "",
        price:
  priceBand ||
  params.get("price") ||
  params.get("maxPrice") ||
  params.get("minPrice") ||
  root.dataset.maxPrice ||
  root.dataset.minPrice ||
  "",
        beds: params.get("beds") || root.dataset.bedsMin || "",
        baths: params.get("baths") || root.dataset.bathsMin || "",
        minSqft: params.get("minSqft") || root.dataset.minSqft || "",
        minLotSqft: params.get("minLotSqft") || root.dataset.minLotSqft || "",
        minYear: params.get("minYear") || root.dataset.minYear || "",
        viewType: params.get("viewType") || root.dataset.viewType || "",
        waterfrontType: params.get("waterfrontType") || root.dataset.waterfrontType || "",
        primaryOnMain: params.get("primaryOnMain") === "true" || root.dataset.primaryOnMain === "true",
        threeSameFloor: params.get("threeSameFloor") === "true",
        fourSameFloor: params.get("fourSameFloor") === "true",
        sort: params.get("sort") || "newest",
      };

      const ncYear = new Date().getFullYear() - 1;
      const typeWord = type && type !== "all" && type !== "house" ? type.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Homes"; /* wf-label-v1 */ const __wf = String(criteria.waterfrontType || "").trim().toLowerCase(); const __wfLabel = __wf === "any" ? "Waterfront" : __wf ? __wf.charAt(0).toUpperCase() + __wf.slice(1) : "";
      const lotSqft = Number(criteria.minLotSqft || 0);
      const lotLabel = lotSqft >= 21780 ? `on ${+(lotSqft / 43560).toFixed(2)}+ acres` : lotSqft ? `on ${lotSqft.toLocaleString("en-CA")}+ sq ft lots` : "";
      const yearNum = Number(criteria.minYear || 0);
      const cityLabel = (root.dataset.city || "this market").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      const parts = [
        `${__wfLabel ? __wfLabel + " " : ""}${yearNum >= ncYear ? `New construction ${typeWord.toLowerCase()}` : typeWord}${lotLabel ? ` ${lotLabel}` : ""}`,
        chosenAreas.length ? `in ${chosenAreas.map((area) => area.label).join(", ")}` : `in ${cityLabel}`,
        priceLabel,
        criteria.beds ? `${criteria.beds}+ beds` : "",
        criteria.baths ? `${criteria.baths}+ baths` : "",
        criteria.minSqft ? `${Number(criteria.minSqft).toLocaleString("en-CA")}+ sq ft` : "",
        yearNum && yearNum < ncYear ? `built ${yearNum}+` : "",
        criteria.viewType ? `${criteria.viewType} view` : "",
        criteria.primaryOnMain ? "primary bedroom on main" : "",
        expansionKm ? `${expansionKm} km beyond the selected area` : "",
      ].filter(Boolean);

      /* summary-page-title-v1 */ const __pt = String(root.dataset.pageTitle || "").trim(); if (__pt) parts.splice(0, chosenAreas.length ? 1 : 2, __pt);

      /* save-features-v1 */ { const pf = window.__pageFeatures || {}; criteria.features = pf; const fx = []; if (pf.detachedSuite) fx.push("a detached suite"); else if (pf.inhomeSuite) fx.push("an in-home suite"); else if (pf.suite) fx.push("a suite"); if (pf.shop) fx.push("a shop"); if (pf.heatPump) fx.push("a heat pump"); if (pf.ac) fx.push("A/C"); if (pf.fireplace) fx.push("a fireplace"); if (pf.singleLevel) fx.push("no stairs"); if (pf.updatedKitchen) fx.push("an updated kitchen"); if (pf.minKitchens > 1) fx.push(`${pf.minKitchens}+ kitchens`); if (pf.minParking > 0) fx.push(`${pf.minParking}+ parking spaces`); if (pf.oceanView) fx.push("an ocean view"); const st = Array.isArray(pf.styles) ? pf.styles : []; if (parts.length) { if (st.length) parts[0] = `${st.join(" / ")} ${String(parts[0]).toLowerCase()}`; if (fx.length) parts[0] = `${parts[0]} with ${fx.length > 1 ? fx.slice(0, -1).join(", ") + " and " + fx[fx.length - 1] : fx[0]}`; } }
    return { criteria, summary: parts.join(" · ") };
    };

    const updateReadback = () => {
      if (!readback) return;
      const { summary } = getLiveSearch();
      readback.replaceChildren();
      const title = document.createElement("strong");
      title.textContent = "Your saved search";
      title.style.display = "block";
      title.style.marginBottom = "3px";
      readback.append(title, document.createTextNode(summary));
    };

    root.addEventListener("change", updateReadback);
    document.querySelector(".intent-controls")?.addEventListener("change", updateReadback);
    window.addEventListener("listing-filters-updated", updateReadback);
    window.addEventListener("popstate", updateReadback);
    document.addEventListener("homepage-fast-results-replaced", updateReadback);
    updateReadback();


    const setOpen = (open) => {
      form.hidden = !open;
      openButton.setAttribute("aria-expanded", String(open));
      openButton.textContent = open ? "Close saved search" : "Save this search";

      if (open) {
        status.hidden = true;
        updateReadback();
        prefillContact();
        const searchNameInput = form.querySelector('input[name="searchName"style="background:#f0f7f5;border-color:#cfe3df;color:#2f4f50;font-weight:600;" ]');
        if (searchNameInput && !searchNameInput.value.trim()) {
          searchNameInput.value = root.dataset.pageTitle || getLiveSearch().summary; /* save-name-v1 */
        }
        searchNameInput?.focus();
      }
    };

    openButton?.addEventListener("click", () => {
      setOpen(form.hidden);
    });

    cancelButton?.addEventListener("click", () => {
      setOpen(false);
    });

    form?.addEventListener("submit", async (event) => {
      event.preventDefault();

      const formData = new FormData(form);
      const name = String(formData.get("name") || "").trim();
      const email = String(formData.get("email") || "").trim();
      const phone = String(formData.get("phone") || "").trim();
      const searchName =
        String(formData.get("searchName") || "").trim() ||
        "Saved property search";

      status.hidden = true;
      status.className = "slug-save-search__status";

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { /* saved-search-email-only-v1 */
        status.textContent = "Please enter your email address so we can send you new matches.";
        status.classList.add("is-error");
        status.hidden = false;
        return;
      }

      submitButton.disabled = true;
      submitButton.textContent = "Saving...";

      const { criteria, summary } = getLiveSearch();

      try {
        const response = await fetch("/api/intent-lead", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            email,
            phone,
            city: root.dataset.city || "",
            slug:
              window.location.pathname
                .split("/")
                .filter(Boolean)
                .pop() || "",
            source: "saved_search",
            criteria,
            search_name: searchName,
            message:
              `${searchName}\nSaved search: ${summary}\nSearch URL: ${window.location.href}\nCriteria: ${JSON.stringify(criteria)}`,
          }),
        });

        if (!response.ok) {
          throw new Error(`Save request failed (${response.status})`);
        }

        try {
          sessionStorage.setItem(contactKey, JSON.stringify({ name, email, phone }));
        } catch {
          // The search was submitted even if browser storage is unavailable.
        }

        let savedInBrowser = false;
        try {
          const key = "locus:buyer-saved-searches:v1";
          const existing = JSON.parse(localStorage.getItem(key) || "[]");
          const searches = Array.isArray(existing) ? existing : [];
          const searchUrl = new URL(window.location.href);
          searchUrl.hash = "listing-results-anchor";
          const entry = {
            id: crypto.randomUUID(),
            name: searchName,
            summary,
            url: searchUrl.href,
            city: root.dataset.city || "",
            savedAt: new Date().toISOString(),
          };
          localStorage.setItem(key, JSON.stringify([
            entry,
            ...searches.filter((item) => item?.url !== entry.url).slice(0, 99),
          ]));
          savedInBrowser = true;
        } catch (error) {
          console.warn("Search submitted, but could not save it in this browser:", error);
        }

        status.textContent =
          savedInBrowser
            ? "Search sent. You can reopen it from My searches on this browser."
            : "Search sent, but this browser could not keep a shortcut. Bookmark this page to return to it."; /* status-autohide-v1 */ clearTimeout(status.__hideT); status.__hideT = setTimeout(() => { status.hidden = true; }, 5000);
        status.classList.add("is-success");
        status.hidden = false;

        form.reset();
        submitButton.disabled = false;
        submitButton.textContent = "Save my search";
        setOpen(false);
        openButton.textContent = "Save another search";
      } catch (error) {
        console.error("Could not save search:", error);

        status.textContent =
          "We couldn’t save this search. Please try again.";
        status.classList.add("is-error");
        status.hidden = false;

        submitButton.disabled = false;
        submitButton.textContent = "Save my search";
      }
    });
  });
