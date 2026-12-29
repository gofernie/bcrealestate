import type {
  SupabaseClient,
} from "@supabase/supabase-js";

import {
  Resend,
} from "resend";

import twilio from "twilio";
import { stopSearchUrl } from "../stopSearch";

type SavedSearch = {
  id: string;
  city: string;
  channel: "sms" | "email";
  frequency: "update" | "daily";
  phone?: string | null;
  email?: string | null;
  filters?: Record<string, any>;
};

type Env = {
  RESEND_API_KEY: string;
  TWILIO_ACCOUNT_SID: string;
  TWILIO_AUTH_TOKEN: string;
  TWILIO_FROM_NUMBER: string;
  PUBLIC_SITE_URL?: string;
};

export async function sendSavedSearchNotifications(
  supabase: SupabaseClient,
  savedSearch: SavedSearch,
  env: Env
) {
  const {
    data: pendingRows,
    error: pendingError,
  } = await supabase
    .from(
      "saved_search_notifications"
    )
    .select(
      `
        id,
        mls_number,
        discovered_at
      `
    )
    .eq(
      "saved_search_id",
      savedSearch.id
    )
    .is("sent_at", null)
    .order(
      "discovered_at",
      {
        ascending: true,
      }
    );

  if (pendingError) {
    throw pendingError;
  }

  if (!pendingRows?.length) {
    return {
      sent: 0,
    };
  }

  const mlsNumbers =
    pendingRows.map(
      (row) =>
        String(
          row.mls_number
        )
    );

  const {
    data: listings,
    error: listingsError,
  } = await supabase
    .from("listing_rows")
    .select(
      `
        mls_number,
        price,
        beds,
        baths,
        address,
        image_url
      `
    )
    .in(
      "mls_number",
      mlsNumbers
    );

  if (listingsError) {
    throw listingsError;
  }

  const listingMap =
    new Map(
      (listings || []).map(
        (listing) => [
          String(
            listing.mls_number
          ),
          listing,
        ]
      )
    );

  const orderedListings =
    mlsNumbers
      .map(
        (mlsNumber) =>
          listingMap.get(
            mlsNumber
          )
      )
      .filter(Boolean);

  if (!orderedListings.length) {
    return {
      sent: 0,
    };
  }

  let siteUrl =
    String(
      env.PUBLIC_SITE_URL ||
      ""
    ).replace(/\/$/, "");

  /* alert-session-v1: alert links carry the buyer's lead session (vs=) so what they do after clicking shows on their lead. vs is not a cache key, so the warmed pages still serve. */
  let vs = "", fromName = "", replyEmail = "";
  try {
    const leadId = String(savedSearch.filters?.lead_id || "").trim();
    if (leadId) {
      const { data: leadRow } = await supabase.from("intent_leads").select("session_id, site_id").eq("id", leadId).maybeSingle();
      vs = String(leadRow?.session_id || "").trim();
      /* alert-agent-v1: the alert comes from the agent whose site they signed up on, and links back to that site (demo addresses are password-locked, so those keep the main site) */
      const { data: st } = leadRow?.site_id ? await supabase.from("sites").select("*").eq("id", leadRow.site_id).maybeSingle() : { data: null as any };
      const dom = String(st?.domain || "").replace(/^www\./, "").toLowerCase();
      if (dom && (st?.is_public === true || !/\.bc\.realestate$/.test(dom))) siteUrl = `https://${dom}`;
      if (st?.agent_id) {
        const { data: ag } = await supabase.from("agents").select("name, email").eq("id", st.agent_id).maybeSingle();
        const mail = String(ag?.email || "").trim();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) && !/@demo\.bc\.realestate$/i.test(mail)) { replyEmail = mail; fromName = String(ag?.name || "").replace(/["<>\r\n]/g, "").trim(); }
      }
    }
  } catch {}
  const vsQ = vs ? `vs=${encodeURIComponent(vs)}` : "";

  const cityLabel =
    savedSearch.city
      .replace(/-/g, " ")
      .replace(
        /\b\w/g,
        (letter) =>
          letter.toUpperCase()
      );

  const count =
    orderedListings.length;

  if (
    savedSearch.channel ===
      "email" &&
    savedSearch.email
  ) {
    const resend =
      new Resend(
        env.RESEND_API_KEY
      );

    const emailNewMlsNumbers =
      orderedListings
        .map((listing: any) =>
          String(
            listing.mls_number ||
            ""
          )
        )
        .filter(Boolean)
        .slice(0, 20);

    const encodedEmailNewMatches =
      encodeURIComponent(
        emailNewMlsNumbers.join(",")
      );

    const newMatchesUrl =
      siteUrl &&
      encodedEmailNewMatches
        ? `${siteUrl}/${savedSearch.city}?new=${encodedEmailNewMatches}${vsQ ? `&${vsQ}` : ""}#new-matches`
        : siteUrl
          ? `${siteUrl}/${savedSearch.city}${vsQ ? `?${vsQ}` : ""}#new-matches`
          : "#";

    /* cache-warm-v2: render the alert pages (all matches + each home) into the CDN before the buyer clicks */
    {
      const warmUrls = [
        newMatchesUrl.split("#")[0],
        ...orderedListings
          .map((listing: any) => String(listing.mls_number || "").trim())
          .filter(Boolean)
          .map((mls: string) => `${siteUrl}/${savedSearch.city}/?listing_id=${encodeURIComponent(mls)}`),
      ].filter((u) => u.startsWith("http")).slice(0, 20);
      if (warmUrls.length) {
        await Promise.race([
          Promise.allSettled(warmUrls.map((u) => fetch(u, { headers: { "user-agent": "locus-cache-warm" } }))),
          new Promise((r) => setTimeout(r, 15000)),
        ]);
      }
    }
    const listingHtml =
      orderedListings
        .map(
          (listing: any) => {
            const price =
              listing.price
                ? `$${Number(
                    listing.price
                  ).toLocaleString()}`
                : "Price unavailable";

            const mlsNumber =
              String(
                listing.mls_number ||
                ""
              );

            const imageUrl =
              String(
                listing.image_url ||
                ""
              ).trim();

            const href =
              siteUrl &&
              mlsNumber
                ? `${siteUrl}/${savedSearch.city}/?listing_id=${encodeURIComponent(
                    mlsNumber
                  )}${vsQ ? `&${vsQ}` : ""}`
                : "#";

            return `
              <div
                style="
                  margin:0 0 22px;
                  overflow:hidden;
                  border:1px solid #e1e5e3;
                  border-radius:10px;
                  background:#ffffff;
                "
              >
                ${
                  imageUrl
                    ? `
                      <a
                        href="${href}"
                        style="
                          display:block;
                          text-decoration:none;
                        "
                      >
                        <img
                          src="${imageUrl}"
                          alt="${listing.address || "New listing"}"
                          width="600"
                          style="
                            display:block;
                            width:100%;
                            height:auto;
                            max-height:320px;
                            object-fit:cover;
                            border:0;
                          "
                        />
                      </a>
                    `
                    : ""
                }

                <div
                  style="
                    padding:16px 18px 18px;
                  "
                >
                  <strong
                    style="
                      display:block;
                      margin-bottom:4px;
                      color:#14201c;
                      font-size:18px;
                    "
                  >
                    ${price}
                  </strong>

                  <div
                    style="
                      margin-bottom:3px;
                      color:#14201c;
                      font-size:15px;
                      font-weight:600;
                    "
                  >
                    ${listing.address || ""}
                  </div>

                  <div
                    style="
                      margin-bottom:12px;
                      color:#65716c;
                      font-size:13px;
                    "
                  >
                    ${listing.beds ?? "-"} beds
                    &middot;
                    ${listing.baths ?? "-"} baths
                  </div>

                  ${
                    href !== "#"
                      ? `
                        <a
                          href="${href}"
                          style="
                            display:inline-block;
                            padding:10px 15px;
                            border-radius:6px;
                            background:#14201c;
                            color:#ffffff;
                            font-size:13px;
                            font-weight:700;
                            text-decoration:none;
                          "
                        >
                          View home
                        </a>
                      `
                      : ""
                  }
                </div>
              </div>
            `;
          }
        )
        .join("");

    /* alert-label-v1 */
    const __f: Record<string, any> = savedSearch.filters || {};
    const __rawName = String((savedSearch as any).search_name || (savedSearch as any).name || __f.searchName || __f.search_name || __f.name || __f.label || "").trim();
    const __named = /^saved property search$/i.test(__rawName) ? "" : __rawName;
    const __wf = String(__f.waterfrontType || "").trim().toLowerCase();
    const __type = String(__f.propertyType || __f.type || "").trim();
    const __typeWord = __type && __type !== "all" ? __type.replace(/[-_]/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()) : "Homes";
    const __wfWord = __wf === "any" ? "Waterfront " : __wf ? __wf.charAt(0).toUpperCase() + __wf.slice(1) + " " : "";
    const __alertLabel = __named || `${__wfWord}${__typeWord} in ${cityLabel}`;
    const emailResult =
      await resend
        .emails
        .send({
          from:
            (fromName
              ? `${fromName} <${String(process.env.SAVED_SEARCH_EMAIL_FROM || "onboarding@resend.dev").replace(/^.*<|>.*$/g, "").trim()}>`
              : process.env.SAVED_SEARCH_EMAIL_FROM || "Locus <onboarding@resend.dev>"),
          ...(replyEmail ? { replyTo: replyEmail } : {}),
          headers: { "List-Unsubscribe": `<${stopSearchUrl(savedSearch.id)}>` },

          to: [
            savedSearch.email,
          ],

          subject:
            count === 1
              ? `New match: ${__alertLabel}`
              : `${count} new matches: ${__alertLabel}`,

          html: `
            <div
              style="
                font-family:Arial,sans-serif;
                max-width:600px;
                margin:0 auto;
                color:#14201c;
                line-height:1.5;
              "
            >
              <h2
                style="
                  margin:0 0 8px;
                  color:#14201c;
                  font-size:26px;
                  line-height:1.25;
                "
              >
                ${
                  count === 1
                    ? `🏡 New match: ${__alertLabel}`
                    : `🏡 ${count} new matches: ${__alertLabel}`
                }
              </h2>

              <p
                style="
                  margin:0 0 22px;
                  color:#65716c;
                  font-size:14px;
                "
              >
                These are the homes that triggered your alert.
              </p>


              ${
                newMatchesUrl !== "#"
                  ? `
                    <div style="margin:20px 0 24px;">
                      <a
                        href="${newMatchesUrl}"
                        style="
                          display:inline-block;
                          padding:12px 18px;
                          border-radius:7px;
                          background:#14201c;
                          color:#ffffff;
                          font-size:14px;
                          font-weight:700;
                          text-decoration:none;
                        "
                      >
                        View all new matches
                      </a>
                    </div>
                  `
                  : ""
              }

              ${listingHtml}
              <p style="margin:26px 0 0;padding-top:14px;border-top:1px solid #e1e5e3;color:#65716c;font-size:12px;">
                ${fromName ? `Sent by ${fromName}. ` : ""}You asked for these alerts when you saved this search.
                <a href="${stopSearchUrl(savedSearch.id)}" style="color:#65716c;">Stop this alert</a>
              </p>
            </div>
          `,
        });

    if (emailResult.error) {
      throw new Error(
        emailResult.error.message
      );
    }
  }

  if (
    savedSearch.channel ===
      "sms" &&
    savedSearch.phone
  ) {
    const twilioClient =
      twilio(
        env.TWILIO_ACCOUNT_SID,
        env.TWILIO_AUTH_TOKEN
      );

    const firstListing =
      orderedListings[0] as any;

    const firstPrice =
      firstListing?.price
        ? `$${Number(
            firstListing.price
          ).toLocaleString()}`
        : "";

const searchParams =
  new URLSearchParams();

Object.entries(
  savedSearch.filters || {}
).forEach(
  ([key, value]) => {
    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(
        (item) => {
          searchParams.append(
            key,
            String(item)
          );
        }
      );

      return;
    }

    searchParams.set(
      key,
      String(value)
    );
  }
);

const newMlsNumbers =
  orderedListings
    .map((listing: any) =>
      String(
        listing.mls_number ||
        ""
      )
    )
    .filter(Boolean)
    .slice(0, 20);

if (newMlsNumbers.length > 0) {
  searchParams.set(
    "new",
    newMlsNumbers.join(",")
  );
}

if (vs) searchParams.set("vs", vs); // alert-session-v1
const searchQuery =
  searchParams.toString();

const searchUrl =
  siteUrl
    ? `${siteUrl}/${savedSearch.city}${
        searchQuery
          ? `?${searchQuery}`
          : ""
      }#new-matches`
    : "";

const body =
  count === 1
    ? `1 new ${cityLabel} home matches your search${firstPrice ? ` at ${firstPrice}` : ""}.${searchUrl ? ` ${searchUrl}` : ""}`
    : `${count} new ${cityLabel} homes match your search.${searchUrl ? ` ${searchUrl}` : ""}`;

    await twilioClient
      .messages
      .create({
        from:
          env.TWILIO_FROM_NUMBER,

        to:
          savedSearch.phone,

        body,
      });
  }

  const sentAt =
    new Date().toISOString();

  const notificationIds =
    pendingRows.map(
      (row) => row.id
    );

  const {
    error: updateError,
  } = await supabase
    .from(
      "saved_search_notifications"
    )
    .update({
      sent_at: sentAt,
    })
    .in(
      "id",
      notificationIds
    );

  if (updateError) {
    throw updateError;
  }

  return {
    sent:
      notificationIds.length,
  };
}

