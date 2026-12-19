import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, env, json, requireAdmin, userHandler } from "../_shared/lib.ts";

// Confere se os sites publicados respondem. Chamada pelo agendador a cada 10 minutos (com CRON_SECRET)
// ou pelo botão "Verificar agora" do painel (só administradores).

async function probe(url: string): Promise<{ ok: boolean; detail?: string }> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15_000);
  try {
    const r = await fetch(url, { redirect: "follow", signal: stop.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; AmplivoMonitor/1.0)" } });
    await r.body?.cancel();
    // 401 e 403 também provam que o servidor está de pé; erro de servidor ou página inicial sumida, não.
    if (r.status >= 500 || r.status === 404 || r.status === 410) return { ok: false, detail: `O site respondeu com erro ${r.status}` };
    return { ok: true };
  } catch {
    return { ok: false, detail: stop.signal.aborted ? "O site não respondeu em 15 segundos" : "Não foi possível conectar ao site" };
  } finally {
    clearTimeout(timer);
  }
}

async function checkAll(db: SupabaseClient) {
  const { data, error } = await db.from("projects").select("id, published_url").eq("status", "published").not("published_url", "is", null);
  if (error) throw error;
  let down = 0;
  for (let i = 0; i < data.length; i += 8) {
    await Promise.all(data.slice(i, i + 8).map(async (p) => {
      const r = await probe(p.published_url);
      if (!r.ok) down++;
      const { error: e } = await db.rpc("record_site_check", { p_project: p.id, p_ok: r.ok, p_detail: r.detail ?? null });
      if (e) console.error(e.message);
    }));
  }
  return { checked: data.length, failing: down };
}

const byAdmin = userHandler(async ({ db, userId }) => {
  await requireAdmin(db, userId);
  return checkAll(db);
});

Deno.serve(async (req) => {
  const secret = env("CRON_SECRET");
  if (secret && req.headers.get("x-cron-secret") === secret) {
    try { return json(await checkAll(admin())); } catch (e) { return json({ error: String(e) }, 500); }
  }
  return byAdmin(req);
});
