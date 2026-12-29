// system-status-v1: each scheduled job reports when it starts, finishes or fails, for /admin/system and the alert emails.
// Never lets a reporting problem break the job itself.
async function beat(job: string, event: "started" | "ok" | "fail", message = "") {
  const url = process.env.PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/system_job_beat`, {
      method: "POST", signal: AbortSignal.timeout(4000),
      headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ p_job: job, p_event: event, p_message: message.slice(0, 300) || null }),
    });
    if (!r.ok) console.error("system beat", job, event, r.status);
  } catch (e) { console.error("system beat", job, event, e); }
}

export function tracked(job: string, run: (req: Request, ctx?: any) => Promise<any>) {
  return async (req: Request, ctx?: any) => {
    await beat(job, "started");
    try {
      const res = await run(req, ctx);
      const status = Number(res?.status || 200);
      if (status === 401 || status === 403) return res; // a stranger hitting the URL is not a failure
      if (status >= 400) await beat(job, "fail", `HTTP ${status} ${await res.clone().text().catch(() => "")}`);
      else await beat(job, "ok");
      return res;
    } catch (e: any) {
      await beat(job, "fail", String(e?.message || e));
      throw e;
    }
  };
}
