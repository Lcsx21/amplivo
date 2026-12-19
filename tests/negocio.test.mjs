// Vencimento de domínios, monitor dos sites publicados e propostas online.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { startMercadoPago } from "./mercadopago-mock.mjs";
import { startBackend } from "../scripts/local/server.mjs";

let api, mp, boss, ana, plan, site, siteUrl, siteStatus = 200;
const anon = () => createClient(api.url, api.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const sql = async (q, p) => (await api.db.query(q, p)).rows;
const ok = ({ data, error }) => { assert.equal(error, null, error?.message); return data; };
const fails = async (p, re) => { const { error } = await p; assert.ok(error, "deveria ter falhado"); if (re) assert.match(error.message, re); };
async function person(email) {
  const c = anon();
  c.userId = ok(await c.auth.signUp({ email, password: "senha-segura-1", options: { data: { full_name: email.split("@")[0] } } })).user.id;
  c.clientId = (await c.from("clients").select("id").maybeSingle()).data?.id;
  return c;
}
const notes = async (type) => (await sql("select title from notifications where type = $1 order by created_at", [type])).map((r) => r.title);
const check = (secret = "cron") => fetch(`${api.url}/functions/v1/check-sites`, { method: "POST", headers: { "x-cron-secret": secret } });

before(async () => {
  process.env.CRON_SECRET = "cron";
  mp = await startMercadoPago();
  api = await startBackend({ dir: undefined, filesDir: mkdtempSync(`${tmpdir()}/amplivo-`), port: 54396 });
  site = createServer((_, res) => { res.writeHead(siteStatus); res.end("ok"); }).listen(0);
  siteUrl = `http://127.0.0.1:${site.address().port}`;
  plan = (await sql("select id from plans where name = 'Starter'"))[0].id;
  boss = await person("dona@t.com");
  ana = await person("ana@t.com");
});
after(async () => { await api.close(); mp.close(); site.close(); });

test("domínio: avisa 30, 7, 1 dia antes e no dia, uma vez por dia", async () => {
  const id = (await sql("insert into projects (client_id, name, domain, domain_expires_on) values ($1, 'Site Ana', 'ana.com.br', private.today() + 7) returning id", [ana.clientId]))[0].id;
  await sql("select private.domain_reminders()");
  await sql("select private.domain_reminders()");
  assert.deepEqual(await notes("domain"), ["Domínio vence em 7 dias: ana.com.br"]);
  await sql("update projects set domain_expires_on = private.today() + 12 where id = $1", [id]);
  await sql("select private.domain_reminders()");
  assert.equal((await notes("domain")).length, 1, "fora dos marcos, não avisa");
  assert.equal(ok(await boss.rpc("admin_inbox")).domains, 1);
  await fails(ana.rpc("domain_reminders"));
  await sql("delete from projects where id = $1", [id]);
});

test("monitor: duas falhas seguidas tiram do ar, a volta também avisa", async () => {
  const id = (await sql("insert into projects (client_id, name, status, published_url) values ($1, 'Loja Ana', 'published', $2) returning id", [ana.clientId, siteUrl]))[0].id;
  assert.equal((await check("errado")).status, 401);
  assert.equal((await check()).status, 200);
  const state = async () => (await sql("select site_status, site_fail_count, site_error from projects where id = $1", [id]))[0];
  assert.equal((await state()).site_status, "up");
  siteStatus = 500;
  await check();
  assert.equal((await state()).site_status, "up", "uma falha só não alarma");
  await check();
  assert.deepEqual(await state(), { site_status: "down", site_fail_count: 2, site_error: "O site respondeu com erro 500" });
  await check();
  assert.deepEqual(await notes("site"), ["Site fora do ar: Loja Ana"], "não repete o aviso");
  assert.equal(ok(await boss.rpc("admin_inbox")).sites_down, 1);
  siteStatus = 403;
  await check();
  assert.equal((await state()).site_status, "up", "403 prova que o servidor responde");
  assert.deepEqual(await notes("site"), ["Site fora do ar: Loja Ana", "Site voltou ao ar: Loja Ana"]);
  // O botão do painel: só a equipe.
  const { error } = await ana.functions.invoke("check-sites", { body: {} });
  assert.equal(error.context.status, 403);
  ok(await boss.functions.invoke("check-sites", { body: {} }));
  await fails(ana.rpc("record_site_check", { p_project: id, p_ok: false }));
  await sql("delete from projects where id = $1", [id]);
});

test("proposta: link fechado, preço combinado e uso por uma só pessoa", async () => {
  const visitor = anon();
  await fails(ana.from("proposals").insert({ name: "X", email: "x@t.com", title: "Golpe", plan_id: plan, cycle: "monthly", price_cents: 100, valid_until: "2099-01-01" }));
  const pr = ok(await boss.from("proposals").insert({ name: "Bruno Lima", email: "bruno@t.com", title: "Site para a oficina", message: "Inclui fotos.",
    plan_id: plan, cycle: "monthly", price_cents: 7990, valid_until: "2099-01-01" }).select().single());
  assert.ok((await visitor.from("proposals").select("*")).error, "visitante não lista propostas");
  assert.equal(ok(await ana.from("proposals").select("id")).length, 0);
  assert.equal(ok(await visitor.rpc("get_proposal", { p_token: "0".repeat(64) })), null);
  ok(await boss.rpc("get_proposal", { p_token: pr.token }));
  assert.equal((await notes("proposal")).length, 0, "a equipe abrindo não conta como visita");
  const seen = ok(await visitor.rpc("get_proposal", { p_token: pr.token }));
  assert.deepEqual([seen.price_cents, seen.state, seen.plan_name, seen.token], [7990, "open", "Starter", undefined]);
  ok(await visitor.rpc("get_proposal", { p_token: pr.token }));
  assert.deepEqual(await notes("proposal"), ["Proposta aberta: Bruno Lima"]);

  ok(await boss.rpc("send_proposal", { p_id: pr.id }));
  const mail = (await sql("select link from message_queue where recipient = 'bruno@t.com'"))[0];
  assert.equal(mail.link, `/proposta/${pr.token}`);
  await fails(ana.rpc("send_proposal", { p_id: pr.id }));

  // Plano sem preço no site: só a proposta permite contratar, e com o valor dela.
  const bruno = await person("bruno@t.com");
  const buy = (c, extra) => c.functions.invoke("checkout", { body: { plan_id: plan, cycle: "yearly", method: "pix", code: "QUALQUER", ...extra } });
  assert.ok((await buy(bruno, {})).error, "sem preço no site, sem proposta não contrata");
  const r = ok(await buy(bruno, { proposal: pr.token }));
  assert.equal(r.pix.amount_cents, 7990);
  const sub = ok(await bruno.from("subscriptions").select("cycle, list_price_cents").single());
  assert.deepEqual(sub, { cycle: "monthly", list_price_cents: 7990 }, "período e preço vêm da proposta");
  const after = ok(await boss.from("proposals").select("status, client_id").eq("id", pr.id).single());
  assert.deepEqual(after, { status: "accepted", client_id: bruno.clientId });
  assert.ok(ok(await buy(bruno, { proposal: pr.token })), "quem aceitou pode tentar pagar de novo");
  const other = await person("carla@t.com");
  const { error } = await buy(other, { proposal: pr.token });
  assert.match((await error.context.json()).error, /já foi aceita/);

  const old = ok(await boss.from("proposals").insert({ name: "Dani", email: "dani@t.com", title: "Antiga", plan_id: plan, cycle: "monthly",
    price_cents: 5000, valid_until: "2020-01-01" }).select().single());
  assert.equal(ok(await visitor.rpc("get_proposal", { p_token: old.token })).state, "expired");
  const late = await buy(other, { proposal: old.token });
  assert.match((await late.error.context.json()).error, /venceu/);
  await fails(boss.rpc("send_proposal", { p_id: old.id }), /validade/);
});
