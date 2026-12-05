// pitch-site-first-v1: the "Lead with their demo site" pitch email. The draft is plain text with a little markup
// (so it stays editable in the pitch builder), and this turns it into the styled email.
//   [[SITE]]           their demo site card (screenshot, address, password, button)
//   ## Heading          a numbered section ("## ★ ..." makes the highlighted plan box)
//   > text              tinted callout
//   >> line one | two   the big two-line quote box
//   • Label: text       a feature card
//   ✓ Label: text       a checklist row
//   **bold**, [label](https://url)
//   ---                 ends the sections (the sign-off follows)
const esc = (s: string) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const INK = "#1f2933", MUTED = "#52606d", LINE = "#e5e8ec", TINT = "#f1f5fa", BAND = "#f6f7f9";

export type SiteCard = { domain: string; password?: string; shot?: string; accent?: string };

function inline(t: string, accent: string) {
  const links: string[] = [];
  let s = esc(t).replace(/\[([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+)\)/g, (_m, l, u) => { links.push(`<a href="${u}" style="color:${accent};font-weight:bold;">${l}</a>`); return `\u0001${links.length - 1}\u0001`; });
  s = s.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:${accent};font-weight:bold;">${u.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>`);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  return s.replace(/\u0001(\d+)\u0001/g, (_m, i) => links[Number(i)] || "");
}

function siteCard(c: SiteCard, accent: string) {
  const url = `https://${c.domain}`;
  const shot = c.shot && /^https:\/\//.test(c.shot)
    ? `<a href="${url}" style="text-decoration:none;"><img src="${esc(c.shot)}" width="572" alt="Your demo site" style="display:block;width:100%;height:auto;border:1px solid #dfe3e8;border-radius:8px;"></a>`
    : "";
  return `<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:12px 14px 22px;">${shot}
    <p style="margin:${shot ? "14px" : "0"} 0 2px;font-size:12px;letter-spacing:1px;color:#8a94a0;">YOUR DEMO SITE</p>
    <p style="margin:0 0 2px;font-size:20px;font-weight:bold;"><a href="${url}" style="color:${INK};text-decoration:none;"><font color="${INK}">${esc(c.domain)}</font></a></p>
    ${c.password ? `<p style="margin:0 0 14px;font-size:14px;color:${MUTED};">Password: <b style="color:${INK};">${esc(c.password)}</b></p>` : `<p style="margin:0 0 14px;"></p>`}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td bgcolor="${accent}" style="background-color:${accent};border-radius:8px;"><a href="${url}" style="display:inline-block;padding:11px 20px;color:#ffffff;font-weight:bold;font-size:14px;text-decoration:none;"><font color="#ffffff">Open your site &rarr;</font></a></td>
    </tr></table></td></tr>`;
}

export function renderSiteEmail(text: string, card: SiteCard): string {
  const accent = /^#[0-9a-f]{6}$/i.test(card.accent || "") ? String(card.accent) : "#2c5aa0";
  const rows: string[] = [];
  let sec: { title: string; plan: boolean; body: string[]; cards: number } | null = null;
  let num = 0, ended = false;
  let intro: string[] = [];
  const flushIntro = () => { if (intro.length) { rows.push(`<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:16px 14px 4px;">${intro.join("")}</td></tr>`); intro = []; } };
  const flushSec = () => {
    if (!sec) return;
    const inner = sec.body.join("");
    if (sec.plan) {
      rows.push(`<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:4px 14px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${BAND}" style="background-color:${BAND};border:1px solid ${LINE};border-radius:10px;padding:14px;">
        <p style="margin:0 0 6px;font-size:18px;font-weight:bold;color:${INK};"><span style="color:${accent};">&#9733;</span> ${inline(sec.title.replace(/^★\s*/, ""), accent)}</p>${inner}</td></tr></table></td></tr>`);
    } else {
      num++;
      const band = sec.cards > 0;
      const bg = band ? BAND : "#ffffff";
      rows.push(`<tr><td bgcolor="${bg}" style="background-color:${bg};padding:18px 14px 16px;${band ? `border-top:1px solid ${LINE};border-bottom:1px solid ${LINE};` : ""}">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px;"><tr>
          <td bgcolor="${accent}" width="26" height="26" align="center" style="background-color:${accent};border-radius:13px;color:#ffffff;font-size:13px;font-weight:bold;"><font color="#ffffff">${num}</font></td>
          <td style="padding-left:10px;font-size:18px;font-weight:bold;color:${INK};">${inline(sec.title, accent)}</td>
        </tr></table>${inner}</td></tr>`);
    }
    sec = null;
  };
  const p = (t: string, extra = "") => `<p style="margin:0 0 12px;${extra}">${inline(t, accent)}</p>`;

  const out: string[] = [];
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (line === "[[SITE]]") { flushIntro(); flushSec(); rows.push(siteCard(card, accent)); continue; }
    if (!ended && line === "---") { flushIntro(); flushSec(); ended = true; continue; }
    if (!ended && /^##\s+/.test(line)) { flushIntro(); flushSec(); const t = line.replace(/^##\s+/, ""); sec = { title: t, plan: /^★/.test(t), body: [], cards: 0 }; continue; }
    if (!line) continue;
    const target = ended ? out : sec ? sec.body : intro;
    if (/^>>\s*/.test(line)) {
      const [a, b] = line.replace(/^>>\s*/, "").split("|").map((x) => x.trim());
      target.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 16px;"><tr><td bgcolor="${TINT}" align="center" style="background-color:${TINT};border-radius:8px;padding:16px 14px;color:${INK};font-size:17px;font-weight:bold;line-height:1.45;">${inline(a || "", accent)}${b ? `<br><span style="color:${accent};">${inline(b, accent)}</span>` : ""}</td></tr></table>`);
    } else if (/^>\s*/.test(line)) {
      target.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td bgcolor="${TINT}" style="background-color:${TINT};border-left:4px solid ${accent};padding:10px 12px;border-radius:0 8px 8px 0;">${inline(line.replace(/^>\s*/, ""), accent)}</td></tr></table>`);
    } else if (/^•\s*/.test(line)) {
      const m = line.replace(/^•\s*/, "").match(/^([^:]{2,40}):\s*(.*)$/);
      if (sec) sec.cards++;
      target.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${LINE};border-radius:8px;padding:10px 12px;">${m ? `<b>${inline(m[1], accent)}</b><br>${inline(m[2], accent)}` : inline(line.replace(/^•\s*/, ""), accent)}</td></tr></table>`);
    } else if (/^✓\s*/.test(line)) {
      const m = line.replace(/^✓\s*/, "").match(/^([^:?]{2,40}[:?])\s*(.*)$/);
      target.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="22" valign="top" style="color:${accent};font-weight:bold;padding:0 0 10px;">&#10003;</td><td style="padding:0 0 10px;">${m ? `<b>${inline(m[1], accent)}</b> ${inline(m[2], accent)}` : inline(line.replace(/^✓\s*/, ""), accent)}</td></tr></table>`);
    } else target.push(p(line));
  }
  flushIntro(); flushSec();
  if (out.length) rows.push(`<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:6px 14px 20px;">${out.join("")}</td></tr>`);

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color:#ffffff;"><tr><td align="center" bgcolor="#ffffff" style="background-color:#ffffff;padding:0;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;font-size:15px;line-height:1.55;">
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:12px 14px;border-bottom:1px solid ${LINE};color:${INK};font-size:12px;font-weight:bold;letter-spacing:1px;">YOUR NEW WEBSITE&nbsp;&nbsp;<span style="color:#8a94a0;font-weight:normal;">&middot; private demo</span></td></tr>
${rows.join("\n")}
</table></td></tr></table>`;
}

export function plainSiteEmail(text: string, card: SiteCard): string {
  return String(text || "").split("\n").map((l) => {
    const t = l.trim();
    if (t === "[[SITE]]") return `https://${card.domain}${card.password ? `\nPassword: ${card.password}` : ""}`;
    if (t === "---") return "";
    const q = /^>>/.test(t) ? t.replace(/^>>\s*/, "").split("|").map((x) => x.trim()).join(" ") : null;
    return (q ?? l).replace(/^##\s+/, "").replace(/^>\s*/, "").replace(/^✓\s*/, "- ").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/\[([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)");
  }).join("\n");
}
