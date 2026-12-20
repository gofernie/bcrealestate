import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import twilio from "twilio";

export const prerender = false;

const supabase = createClient(
  import.meta.env.PUBLIC_SUPABASE_URL,
  import.meta.env.SUPABASE_SERVICE_ROLE_KEY
);

function cleanHost(request: Request) {
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";

  return host
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .split(":")[0];
}

function alertPhone(raw: unknown) {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return null;
}

/** Criteria come from the save form, or (older saves) from the "Criteria: {...}" line of the message. */
function criteriaFromLead(body: any, message: string) {
  if (body?.criteria && typeof body.criteria === "object") return body.criteria;
  const line = String(message || "").match(/(?:^|\n)Criteria:\s*(\{.*\})\s*$/m);
  if (line) { try { return JSON.parse(line[1]); } catch {} }
  return null;
}

async function createSavedSearchAlert(body: any, lead: any, leadId?: string) {
  const criteria = criteriaFromLead(body, lead.message);
  const url = String(criteria?.url || String(lead.message || "").match(/Search URL:\s*(\S+)/)?.[1] || "");
  const city = String(lead.city || "").trim().toLowerCase();
  if (!city || (!criteria && !url)) return;
  const email = String(lead.email || "").trim() || null;
  const phone = alertPhone(lead.phone);
  if (!email && !phone) return;
  const { error } = await supabase.from("saved_searches").insert({
    city,
    channel: email ? "email" : "sms",
    frequency: "update",
    email,
    phone,
    active: true,
    filters: {
      url,
      criteria: criteria || {},
      name: String(body.search_name || "").trim() || String(lead.message || "").split("\n")[0],
      lead_id: leadId || null,
      pending_baseline: true,
    },
  });
  if (error) throw error;
  // saved-search-welcome-v1
  return {
    channel: email ? "email" : "sms",
    email,
    phone,
    label: String(body.search_name || "").trim() || String(lead.message || "").split("\n")[0].trim(),
    url,
  };
}

const escHtml = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();

    // site-resolution-for-intent-lead
    const sessionId =
      String(body.session_id || "").trim();

    const intentPageId =
      String(body.intent_page_id || "").trim() ||
      null;

    let siteId: string | null = null;

    if (intentPageId) {
      const { data: intentPage } = await supabase
        .from("intent_pages")
        .select("site_id")
        .eq("id", intentPageId)
        .maybeSingle();

      siteId =
        String(intentPage?.site_id || "").trim() ||
        null;
    }

    if (!siteId) {
      const host = cleanHost(request);

      const { data: domainSite } = await supabase
        .from("sites")
        .select("id")
        .eq("domain", host)
        .maybeSingle();

      siteId =
        String(domainSite?.id || "").trim() ||
        null;
    }

    if (!siteId && body.site_id) {
      const requestedSiteId =
        String(body.site_id).trim();

      const { data: requestedSite } = await supabase
        .from("sites")
        .select("id")
        .eq("id", requestedSiteId)
        .maybeSingle();

      siteId =
        String(requestedSite?.id || "").trim() ||
        null;
    }

    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim();
   const phone = String(body.phone || "").trim();
const question = String(body.question || "").trim();
const originalMessage = String(body.message || "").trim();
const submittedListingUrl = String(body.listing_url || "").trim();
const message = [
  originalMessage,
  submittedListingUrl && !/(?:^|\n)Listing:\s*/i.test(originalMessage)
    ? `Listing: ${submittedListingUrl}`
    : "",
].filter(Boolean).join("\n");

    if (!email && !phone) {
      return new Response(JSON.stringify({ ok: false, error: "Email or phone required" }), {
        status: 400,
      });
    }
    // site-id-city-fallback
    if (!siteId && body.city) {
      const reqHost = String(request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
        .split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
      const { data: cityRows } = await supabase
        .from("sites")
        .select("id, domain")
        .eq("city", String(body.city).trim());
      const rows = cityRows || [];
      const norm = (d: unknown) => String(d || "").toLowerCase().replace(/^www\./, "");
      const match =
        rows.find((r) => norm(r.domain) === reqHost) ||
        rows.find((r) => norm(r.domain) === "bc.realestate") ||
        (rows.length === 1 ? rows[0] : null);
      siteId = match?.id || null;
    }
    /* person-link-v1: no site for this city — file the lead under the main bc.realestate site so it shows in Contacts */
    if (!siteId) {
      try {
        const { data: fb } = await supabase.from("sites").select("id").eq("domain", "bc.realestate").not("agent_id", "is", null).limit(1);
        siteId = fb?.[0]?.id || null;
      } catch {}
    }
    const effectiveSessionId = sessionId || crypto.randomUUID();
    const lead = {
      session_id: effectiveSessionId,
      intent_page_id: intentPageId,
      site_id: siteId,
      city: body.city || "",
      slug: body.slug || "",
      name,
      email,
      phone,
      source:
        body.source ||
        "intent_refined_search",
      question,
      message,
    };

    const { data, error } = await supabase
      .from("intent_leads")
      .insert(lead)
      .select()
      .single();

    if (error) throw error;

    // A saved search also becomes a real alert (saved_searches), not just a lead.
    let savedAlert: any = null; // saved-search-welcome-v1
    if (lead.source === "saved_search") {
      try {
        savedAlert = await createSavedSearchAlert(body, lead, data?.id);
      } catch (alertError) {
        console.error("Saved search alert could not be created:", alertError);
      }
    }

    // upsert-intent-session-for-lead
    if (effectiveSessionId) {
      const { error: sessionError } = await supabase
        .from("intent_sessions")
        .upsert(
          {
            session_id: effectiveSessionId,
            intent_page_id: intentPageId,
            site_id: siteId,
            city: body.city || "",
            slug: body.slug || "",
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: "session_id",
          }
        );

      if (sessionError) {
        console.error(
          "Intent session save failed:",
          sessionError.message
        );
      }
    }

    // Email the configured agent for this site instead of sending an SMS.
    const resendApiKey = import.meta.env.RESEND_API_KEY;
    const leadEmailFrom =
      import.meta.env.LEAD_EMAIL_FROM ||
      "Locus Leads <onboarding@resend.dev>";

    let agentEmail = "";
    let agentName = "Your agent";
    let siteName = "your real estate site";
    let memberEmail = "";
    let memberName = "";

    if (siteId) {
      const { data: siteForLead, error: siteLookupError } = await supabase
        .from("sites")
        .select("agent_id, site_name, team_members")
        .eq("id", siteId)
        .maybeSingle();

      if (siteLookupError) {
        console.error("Lead notification site lookup failed:", siteLookupError.message);
      }

      siteName = String(siteForLead?.site_name || siteName).trim();

      // team-lead-routing-v1: a message from a team member's profile goes to that member (team inbox cc'd)
      const wantedMember = String(body.team_member || String(body.source || "").match(/^Team member:\s*(.+)$/i)?.[1] || "").trim().toLowerCase();
      if (wantedMember && Array.isArray(siteForLead?.team_members)) {
        const tm: any = siteForLead.team_members.find((m: any) => m && m.active !== false && String(m.name || "").trim().toLowerCase() === wantedMember);
        if (tm) {
          memberName = String(tm.name).trim();
          const me = String(tm.email || "").trim();
          if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(me)) memberEmail = me;
        }
      }

      const agentId = String(siteForLead?.agent_id || "").trim();

      if (agentId) {
        const { data: agentForLead, error: agentLookupError } = await supabase
          .from("agents")
          .select("name, email")
          .eq("id", agentId)
          .maybeSingle();

        if (agentLookupError) {
          console.error("Lead notification agent lookup failed:", agentLookupError.message);
        }

        agentName = String(agentForLead?.name || agentName).trim();
        agentEmail = String(agentForLead?.email || "").trim();
      }
    }

    /* lead-sign-off-v1: a lead with no matched site (bc.realestate cities without their own site row) signs off as the main site's agent, not "Your agent / your real estate site" */
    if (!siteId) {
      const h = cleanHost(request);
      const dom = h && h !== "localhost" && h !== "127.0.0.1" ? h : "bc.realestate";
      try {
        const { data: fb } = await supabase.from("sites").select("agent_id").eq("domain", dom).not("agent_id", "is", null).limit(1);
        const fbAgent = String(fb?.[0]?.agent_id || "").trim();
        if (fbAgent) {
          const { data: ag } = await supabase.from("agents").select("name, email").eq("id", fbAgent).maybeSingle();
          if (ag?.name) agentName = String(ag.name).trim();
          if (ag?.email && !agentEmail) agentEmail = String(ag.email).trim();
        }
      } catch {}
      if (agentName === "Your agent") agentName = String(import.meta.env.DEFAULT_AGENT_NAME || "Chris Crump").trim();
      if (siteName === "your real estate site") siteName = dom;
    }

    // saved-search-welcome-v1: confirm the alert to the buyer (email, or text if no email)
    if (savedAlert) {
      const origin = new URL(request.url).origin;
      const rawUrl = String(savedAlert.url || "");
      const searchUrl = /^https?:\/\//.test(rawUrl) ? rawUrl : rawUrl.startsWith("/") ? origin + rawUrl : "";
      const label = /^saved property search$/i.test(savedAlert.label) ? "" : savedAlert.label;
      const what = label ? `"${label}"` : "your search";
      const firstName = String(name || "").split(/\s+/)[0];
      const signOff = memberName || agentName;
      try {
        if (savedAlert.channel === "email" && savedAlert.email && resendApiKey) {
          const fromAddr = import.meta.env.SAVED_SEARCH_EMAIL_FROM || leadEmailFrom;
          const replyTo = memberEmail || agentEmail || undefined;
          const r = await new Resend(resendApiKey).emails.send({
            from: fromAddr,
            to: [savedAlert.email],
            ...(replyTo ? { replyTo } : {}),
            subject: `You're set: alerts for ${label || "your search"}`,
            text: [
              `Hi${firstName ? " " + firstName : ""},`,
              "",
              `Your search is saved. I'll email you when a new listing matches ${what}.`,
              "You won't get an email for homes already on the market, only new ones.",
              searchUrl ? `\nSee what matches right now: ${searchUrl}` : "",
              "",
              "Have a question about any of them? Just reply to this email.",
              "",
              signOff,
              siteName,
              "",
              "Don't want these alerts? Reply \"stop\" and I'll turn them off.",
            ].filter((l) => l !== null).join("\n"),
            html: `
              <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px 20px;color:#14201c;line-height:1.55;">
                <h2 style="margin:0 0 14px;font-size:22px;">You're set${firstName ? ", " + escHtml(firstName) : ""}.</h2>
                <p style="margin:0 0 12px;">Your search is saved. I'll email you when a new listing matches <strong>${escHtml(label || "your search")}</strong>.</p>
                <p style="margin:0 0 20px;color:#65716c;font-size:14px;">You won't get an email for homes already on the market, only new ones.</p>
                ${searchUrl ? `<p style="margin:0 0 24px;"><a href="${escHtml(searchUrl)}" style="display:inline-block;padding:12px 18px;border-radius:7px;background:#14201c;color:#fff;font-weight:700;text-decoration:none;">See current matches</a></p>` : ""}
                <p style="margin:0 0 20px;">Have a question about any of them? Just reply to this email.</p>
                <p style="margin:0;">${escHtml(signOff)}<br><span style="color:#65716c;">${escHtml(siteName)}</span></p>
                <p style="margin:28px 0 0;color:#8a948f;font-size:12px;">Don't want these alerts? Reply "stop" and I'll turn them off.</p>
              </div>
            `,
          });
          if (r.error) console.error("Saved search welcome email failed:", r.error);
        } else if (savedAlert.channel === "sms" && savedAlert.phone) {
          const sid = String(import.meta.env.TWILIO_ACCOUNT_SID || "").trim();
          const tok = String(import.meta.env.TWILIO_AUTH_TOKEN || "").trim();
          const from = String(import.meta.env.TWILIO_FROM_NUMBER || "").trim();
          if (sid && tok && from) {
            await twilio(sid, tok).messages.create({
              from,
              to: savedAlert.phone,
              body: `Hi${firstName ? " " + firstName : ""}, you're set. I'll text you when a new listing matches ${what}.${searchUrl ? " Current matches: " + searchUrl : ""} - ${signOff}, ${siteName}. Reply STOP to opt out.`,
            });
          }
        }
      } catch (welcomeError) {
        console.error("Saved search welcome failed:", welcomeError);
      }
    }

    // lead-alert-name-v1: no matched site (e.g. a bc.realestate city with no site row) -> name the domain instead of "your real estate site"
    if (siteName === "your real estate site") siteName = cleanHost(request) || siteName;

    // Primary alert: send Chris an SMS for every new lead.
    const leadSmsTo = String(import.meta.env.AGENT_PHONE_NUMBER || "").trim();
    const twilioAccountSid = String(import.meta.env.TWILIO_ACCOUNT_SID || "").trim();
    const twilioAuthToken = String(import.meta.env.TWILIO_AUTH_TOKEN || "").trim();
    const twilioFrom = String(import.meta.env.TWILIO_FROM_NUMBER || "").trim();

    if (!leadSmsTo || !twilioAccountSid || !twilioAuthToken || !twilioFrom) {
      console.error("Lead saved, but Twilio lead-alert settings are incomplete.");
    } else {
      const leadSms = [
        `New lead from ${siteName}`,
        `Name: ${name || "Not provided"}`,
        `Email: ${email || "Not provided"}`,
        `Phone: ${phone || "Not provided"}`,
        lead.source ? `Type: ${String(lead.source).replace(/_/g, " ")}` : "", // lead-alert-name-v1
        lead.city && lead.slug ? `Page: /${lead.city}/${lead.slug}` : "",
        question ? `Question: ${question}` : "",
        body.address ? `Property: ${body.address}` : "",
        body.mls_number ? `MLS: ${body.mls_number}` : "",
        /^https?:\/\//.test(String(body.alert_link || "")) ? `Review: ${String(body.alert_link).slice(0, 300)}` : "", // home-worth-review v1
      ].filter(Boolean).join("\n");

      try {
        await twilio(twilioAccountSid, twilioAuthToken).messages.create({
          from: twilioFrom,
          to: leadSmsTo,
          body: leadSms,
        });
      } catch (smsError) {
        console.error("Lead SMS notification failed:", smsError);
      }
    }
    const toEmail = memberEmail || agentEmail;
    const ccEmail = memberEmail && agentEmail && agentEmail.toLowerCase() !== memberEmail.toLowerCase() ? agentEmail : "";
    if (resendApiKey && toEmail) {
      const source = String(body.source || "intent_refined_search");
      const adminUrl =
        `${new URL(request.url).origin}/admin/leads?${
          siteId ? `site_id=${encodeURIComponent(siteId)}` : ""
        }`;

      const leadText = [
        "New website lead",
        "",
        `Site: ${siteName}`,
        `Source: ${source}`,
        `Name: ${name || "Not provided"}`,
        `Email: ${email || "Not provided"}`,
        `Phone: ${phone || "Not provided"}`,
        `City: ${lead.city || "Not provided"}`,
        `Page: ${lead.slug || "Not provided"}`,
        `Address: ${body.address || "Not provided"}`,
        `Price: ${body.price || "Not provided"}`,
        `MLS: ${body.mls_number || "Not provided"}`,
        question ? `Question: ${question}` : "",
        message ? `Message: ${message}` : "",
        "",
        `View lead: ${adminUrl}`,
      ].filter(Boolean).join("\n");

      try {
        const resend = new Resend(resendApiKey);

        await resend.emails.send({
          from: leadEmailFrom,
          to: [toEmail],
          ...(ccEmail ? { cc: [ccEmail] } : {}),
          replyTo: email || undefined,
          subject: memberName ? `New lead for ${memberName} from ${siteName}` : `New lead from ${siteName}`,
          text: leadText,
          html: `
            <div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;padding:28px 20px;color:#17202a;line-height:1.55;">
              <p style="margin:0 0 8px;color:#667085;font-size:13px;text-transform:uppercase;letter-spacing:.08em;">New website lead</p>
              <h2 style="margin:0 0 22px;">${name || "New enquiry"}</h2>
              <p><strong>Site:</strong> ${siteName}</p>
              <p><strong>Source:</strong> ${source}</p>
              <p><strong>Email:</strong> ${email || "Not provided"}</p>
              <p><strong>Phone:</strong> ${phone || "Not provided"}</p>
              ${question ? `<p><strong>Question:</strong><br>${question}</p>` : ""}
              ${message ? `<p><strong>Message:</strong><br>${message.replace(/\n/g, "<br>")}</p>` : ""}
              <p style="margin-top:26px;">
                <a href="${adminUrl}" style="display:inline-block;padding:11px 16px;border-radius:7px;background:#143958;color:#fff;text-decoration:none;font-weight:700;">
                  View lead in admin
                </a>
              </p>
            </div>
          `,
        });
      } catch (notificationError) {
        console.error("Lead email notification failed:", notificationError);
      }
    } else if (!toEmail) {
      console.warn("Lead saved, but no agent email is configured for this site.");
    }
    return new Response(JSON.stringify({ ok: true, lead: data }), {    
      status: 200,
    });
  } catch (error) {
    console.error("intent-lead error", error);

    return new Response(JSON.stringify({ ok: false, error: "Could not save lead" }), {
      status: 500,
    });
  }
};