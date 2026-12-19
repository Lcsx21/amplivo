// Testa permissões e cobrança contra as migrations e funções reais, com um Mercado Pago simulado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { startMercadoPago } from "./mercadopago-mock.mjs";
import { startBackend } from "../scripts/local/server.mjs";

let api, mp;
before(async () => {
  mp = await startMercadoPago();
  Object.assign(process.env, { CRON_SECRET: "cron" });
  api = await startBackend({ dir: undefined, filesDir: mkdtempSync(`${tmpdir()}/amplivo-`), port: 54399 });
  mpState = mp.state;
});
let mpState;
const webhook = (type, id, secret) => mp.notify(api.url, type, id, secret);
after(async () => { await api.close(); mp.close(); });

const anon = () => createClient(api.url, api.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const people = {};
async function person(email) {
  if (people[email]) return people[email];
  const c = anon();
  const { data, error } = await c.auth.signUp({ email, password: "senha-segura-1", options: { data: { full_name: email.split("@")[0] } } });
  assert.ifError(error);
  c.userId = data.user.id;
  c.clientId = (await c.from("clients").select("id").maybeSingle()).data?.id;
  return (people[email] = c);
}
const ok = ({ data, error }) => { assert.equal(error, null, error?.message); return data; };
const sql = async (q, p) => (await api.db.query(q, p)).rows;
const setPrices = () => sql("update plans set price_monthly_cents = 10000, price_yearly_cents = 100000");
const planId = async () => (await sql("select id from plans where name = 'Starter'"))[0].id;

test("primeira conta vira admin; as demais são clientes e não se promovem", async () => {
  const boss = await person("dona@t.com"), ana = await person("ana@t.com");
  assert.equal(ok(await boss.from("profiles").select("role").eq("id", boss.userId).single()).role, "admin");
  assert.ok((await ana.from("profiles").update({ role: "admin" }).eq("id", ana.userId)).error);
  const hacker = anon();
  const { data } = await hacker.auth.signUp({ email: "h@t.com", password: "senha-segura-1", options: { data: { role: "admin" } } });
  assert.equal((await sql("select role from profiles where id = $1", [data.user.id]))[0].role, "client");
});

test("visitante só lê o que é público", async () => {
  const v = anon();
  assert.equal(ok(await v.from("plans").select("*")).length, 3);
  assert.equal(ok(await v.from("admin_settings").select("*")).length, 1);
  for (const t of ["clients", "projects", "payments", "invoices", "subscriptions", "profiles", "project_briefings", "support_tickets",
    "project_notes", "message_queue", "webhook_events", "notifications", "change_requests", "project_files"]) {
    assert.ok((await v.from(t).select("*")).error, `${t} deveria negar visitante`);
  }
  for (const f of ["start_checkout", "apply_gateway_payment", "claim_messages", "admin_metrics"]) assert.ok((await v.rpc(f, {})).error);
});

test("plano sem preço não pode ser contratado", async () => {
  const ana = await person("ana@t.com");
  const { error } = await ana.functions.invoke("checkout", { body: { plan_id: await planId(), cycle: "monthly", method: "pix" } });
  assert.match((await error.context.json()).error, /não está disponível/);
});

test("pix: só o webhook assinado aprova, e repetir o aviso não duplica", async () => {
  await setPrices();
  const ana = await person("ana@t.com");
  const r = ok(await ana.functions.invoke("checkout", { body: { plan_id: await planId(), cycle: "monthly", method: "pix", amount_cents: 1 } }));
  assert.equal(r.pix.amount_cents, 10000);
  const status = async () => ok(await ana.from("subscriptions").select("status").single()).status;
  assert.equal(await status(), "pending");

  const pay = Object.values(mpState.payments).at(-1);
  assert.equal((await webhook("payment", pay.id, "segredo-errado")).status, 401);
  await webhook("payment", pay.id);
  assert.equal(await status(), "pending", "pagamento ainda pendente no gateway não ativa");

  pay.status = "approved";
  pay.date_approved = new Date().toISOString();
  assert.equal((await webhook("payment", pay.id)).status, 200);
  await webhook("payment", pay.id);
  assert.equal(await status(), "active");
  assert.equal(ok(await ana.from("payments").select("*")).length, 1);
  assert.equal(ok(await ana.from("projects").select("status")).length, 1);
  assert.equal(ok(await ana.from("invoices").select("status").single()).status, "paid");
  assert.ok((await ana.functions.invoke("checkout", { body: { plan_id: await planId(), cycle: "monthly", method: "pix" } })).error, "não assina duas vezes");
});

test("pagamento menor que a fatura não ativa e vai para conferência", async () => {
  const bia = await person("bia@t.com");
  ok(await bia.functions.invoke("checkout", { body: { plan_id: await planId(), cycle: "monthly", method: "pix" } }));
  const pay = Object.values(mpState.payments).at(-1);
  Object.assign(pay, { status: "approved", transaction_amount: 1 });
  await webhook("payment", pay.id);
  assert.equal(ok(await bia.from("subscriptions").select("status").single()).status, "pending");
  assert.equal((await sql("select count(*)::int n from notifications where type = 'payment_review'"))[0].n, 1);
});

test("cartão: contratação, renovação, troca de cartão e estorno", async () => {
  const caio = await person("caio@t.com");
  const r = ok(await caio.functions.invoke("checkout", { body: { plan_id: await planId(), cycle: "monthly", method: "card" } }));
  assert.equal(r.redirect_url, "https://mp.test/checkout");
  const pre = Object.values(mpState.preapprovals).at(-1);
  pre.status = "authorized";
  await webhook("subscription_preapproval", pre.id);
  let s = ok(await caio.from("subscriptions").select("*").single());
  assert.equal(s.gateway_subscription_id, pre.id);
  assert.equal(s.status, "pending", "autorizar o cartão não é pagar");

  const charge = (id) => (mpState.payments[id] = { id, status: "approved", currency_id: "BRL", transaction_amount: 100, payment_method_id: "visa",
    external_reference: pre.external_reference, date_approved: new Date().toISOString() });
  charge(501);
  await webhook("payment", 501);
  s = ok(await caio.from("subscriptions").select("*").single());
  assert.equal(s.status, "active");

  // Renovação: a rotina diária gera a fatura e a cobrança seguinte a quita.
  await sql("update subscriptions set next_billing_at = private.today() + 5 where id = $1", [s.id]);
  await sql("select private.run_daily_billing()");
  await sql("select private.run_daily_billing()");
  assert.equal((await sql("select count(*)::int n from invoices where subscription_id = $1 and status = 'open'", [s.id]))[0].n, 1);
  charge(502);
  await webhook("payment", 502);
  assert.equal((await sql("select count(*)::int n from invoices where subscription_id = $1 and status = 'paid'", [s.id]))[0].n, 2);

  // Troca de cartão: a autorização antiga só é cancelada depois que a nova vale.
  ok(await caio.functions.invoke("update-card", { body: {} }));
  const next = Object.values(mpState.preapprovals).at(-1);
  assert.ok(new Date(next.auto_recurring.start_date) > new Date(), "não cobra duas vezes o período pago");
  assert.equal(pre.status, "authorized");
  next.status = "authorized";
  await webhook("subscription_preapproval", next.id);
  assert.equal(pre.status, "cancelled");
  await webhook("subscription_preapproval", pre.id);
  s = ok(await caio.from("subscriptions").select("*").single());
  assert.deepEqual([s.status, s.gateway_subscription_id], ["active", next.id]);

  mpState.payments[502].status = "charged_back";
  await webhook("payment", 502);
  assert.equal(ok(await caio.from("subscriptions").select("status").single()).status, "past_due");

  // Admin não altera valores por fora do gateway; pela função, os dois lados mudam.
  const boss = await person("dona@t.com");
  assert.match((await boss.from("subscriptions").update({ discount_cents: 500 }).eq("id", s.id)).error.message, /Mercado Pago/);
  assert.ok((await caio.functions.invoke("manage-subscription", { body: { subscription_id: s.id, action: "cancel" } })).error);
  ok(await boss.functions.invoke("manage-subscription", { body: { subscription_id: s.id, action: "change", list_price_cents: 10000, discount_cents: 500 } }));
  assert.equal(next.auto_recurring.transaction_amount, 95);
  ok(await boss.functions.invoke("manage-subscription", { body: { subscription_id: s.id, action: "cancel" } }));
  assert.equal(next.status, "cancelled");
  assert.equal((await sql("select status from subscriptions where id = $1", [s.id]))[0].status, "cancelled");
});

test("um cliente não vê nem altera nada de outro", async () => {
  const ana = await person("ana@t.com"), bia = await person("bia@t.com");
  const project = ok(await ana.from("projects").select("*").single());
  for (const t of ["projects", "project_briefings", "project_updates"]) assert.equal(ok(await bia.from(t).select("*")).length, 0, t);
  for (const t of ["payments", "invoices", "subscriptions"]) assert.ok(ok(await bia.from(t).select("client_id")).every((r) => r.client_id === bia.clientId), t);
  assert.equal(ok(await bia.from("clients").select("*")).length, 1);
  assert.equal(ok(await bia.from("project_briefings").update({ about: "x" }).eq("project_id", project.id).select()).length, 0);
  assert.ok((await bia.from("change_requests").insert({ project_id: project.id, title: "invadir", description: "invadir" })).error);
  assert.ok((await bia.rpc("submit_briefing", { p_project: project.id })).error);
  assert.ok((await bia.storage.from("project-files").upload(`${project.id}/x.png`, new Blob(["x"], { type: "image/png" }))).error);
  assert.equal(ok(await ana.from("projects").update({ status: "published", published_url: "https://x.com" }).eq("id", project.id).select()).length, 0);
  assert.equal(ok(await ana.from("subscriptions").update({ discount_cents: 9999 }).eq("client_id", ana.clientId).select()).length, 0);
  assert.ok((await ana.from("payments").insert({ client_id: ana.clientId, amount_cents: 1, method: "pix", status: "approved" })).error);
  assert.ok((await ana.rpc("register_manual_payment", { p_invoice: project.id, p_paid_on: "2026-01-01" })).error);
  assert.ok((await ana.rpc("admin_metrics", {})).error);
});

test("briefing, arquivos, aprovação e publicação", async () => {
  const ana = await person("ana@t.com"), boss = await person("dona@t.com");
  const { id } = ok(await ana.from("projects").select("id").single());
  assert.match((await ana.rpc("submit_briefing", { p_project: id })).error.message, /obrigatórios/);
  assert.ok((await ana.from("project_briefings").update({ status: "submitted" }).eq("project_id", id)).error, "envio só pela função");
  ok(await ana.from("project_briefings").update({ company: "Padaria", segment: "s", about: "a", offerings: "o", visual_style: "v", whatsapp: "21" }).eq("project_id", id));
  ok(await ana.rpc("submit_briefing", { p_project: id }));
  assert.equal(ok(await ana.from("projects").select("status").single()).status, "briefing_received");
  assert.equal(ok(await ana.from("project_briefings").update({ about: "mudou" }).eq("project_id", id).select()).length, 0, "enviado fica travado");

  ok(await boss.storage.from("project-files").upload(`${id}/interno.png`, new Blob(["x"], { type: "image/png" })));
  ok(await boss.from("project_files").insert({ project_id: id, storage_path: `${id}/interno.png`, name: "interno.png", visible_to_client: false, uploaded_by: boss.userId }));
  ok(await boss.from("project_notes").insert({ project_id: id, body: "nota interna" }));
  assert.equal(ok(await ana.from("project_files").select("*")).length, 0);
  assert.equal(ok(await ana.from("project_notes").select("*")).length, 0);
  assert.ok((await ana.storage.from("project-files").createSignedUrl(`${id}/interno.png`, 60)).error);

  assert.ok((await ana.rpc("approve_project", { p_project: id })).error);
  assert.ok((await boss.from("projects").update({ status: "published" }).eq("id", id)).error, "publicar exige o link");
  ok(await boss.from("projects").update({ status: "awaiting_approval", preview_url: "https://previa.com" }).eq("id", id));
  ok(await ana.rpc("approve_project", { p_project: id }));
  ok(await boss.from("projects").update({ status: "published", published_url: "https://padaria.com" }).eq("id", id));
  const p = ok(await ana.from("projects").select("*").single());
  assert.ok(p.approved_at && p.published_at);
});

test("suporte: papel vem da sessão e avisos chegam dos dois lados", async () => {
  const ana = await person("ana@t.com"), bia = await person("bia@t.com"), boss = await person("dona@t.com");
  const id = ok(await ana.rpc("open_ticket", { p_subject: "Dúvida", p_category: "question", p_body: "Oi" }));
  assert.ok((await ana.from("support_messages").insert({ ticket_id: id, body: "x", from_admin: true })).error);
  assert.ok((await bia.from("support_messages").insert({ ticket_id: id, body: "intrusa" })).error);
  ok(await boss.from("support_messages").insert({ ticket_id: id, body: "Resposta" }));
  const t = ok(await ana.from("support_tickets").select("status, support_messages(from_admin)").eq("id", id).single());
  assert.equal(t.status, "answered");
  assert.deepEqual(t.support_messages.map((m) => m.from_admin).sort(), [false, true]);
});

test("cliente suspenso lê, mas não grava", async () => {
  const ana = await person("ana@t.com"), boss = await person("dona@t.com");
  const { id } = ok(await ana.from("projects").select("id").single());
  ok(await boss.from("clients").update({ status: "suspended" }).eq("id", ana.clientId));
  assert.ok((await ana.from("change_requests").insert({ project_id: id, title: "Trocar foto", description: "Trocar a foto" })).error);
  ok(await boss.from("clients").update({ status: "active" }).eq("id", ana.clientId));
  ok(await ana.from("change_requests").insert({ project_id: id, title: "Trocar foto", description: "Trocar a foto" }));
});

test("assinatura manual, atraso e indicadores", async () => {
  const boss = await person("dona@t.com");
  const c = ok(await boss.from("clients").insert({ name: "Dora", email: "dora@t.com" }).select("id").single());
  const due = (await sql("select (private.today() - 10)::text d"))[0].d;
  const sid = ok(await boss.rpc("create_manual_subscription", { p_client: c.id, p_plan: await planId(), p_cycle: "yearly", p_price_cents: 120000, p_discount_cents: 0, p_first_due: due }));
  await sql("select private.run_daily_billing()");
  assert.equal((await sql("select status from subscriptions where id = $1", [sid]))[0].status, "past_due");
  const inv = ok(await boss.from("invoices").select("id, status").eq("subscription_id", sid).single());
  assert.equal(inv.status, "overdue");
  ok(await boss.rpc("register_manual_payment", { p_invoice: inv.id, p_paid_on: due }));
  assert.equal((await sql("select status from subscriptions where id = $1", [sid]))[0].status, "active");
  const m = ok(await boss.rpc("admin_metrics", { p_months: 6 }));
  assert.equal(m.series.length, 6);
  assert.equal(m.mrr, 10000 + 10000); // Ana (mensal) + Dora (anual / 12)

  // Cadastro feito pelo admin é vinculado quando a pessoa cria a conta com o mesmo e-mail.
  const dora = await person("dora@t.com");
  assert.equal(dora.clientId, c.id);
});

test("fila de mensagens exige segredo e não perde mensagens sem provedor", async () => {
  const call = (s) => fetch(`${api.url}/functions/v1/send-messages`, { method: "POST", headers: { "x-cron-secret": s } });
  assert.equal((await call("errado")).status, 401);
  const r = await (await call("cron")).json();
  assert.ok(r.claimed > 0 && r.sent === 0);
  assert.ok((await sql("select count(*)::int n from message_queue where status = 'pending'"))[0].n > 0);
});
