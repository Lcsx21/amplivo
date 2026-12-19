// Interessados, cupons, indicação, extras, resultados, prévia, tarefas, contrato e limite de alterações.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { startMercadoPago } from "./mercadopago-mock.mjs";
import { openDb } from "../scripts/local/db.mjs";
import { startBackend } from "../scripts/local/server.mjs";

let api, mp, boss, ana, plan;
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
const buy = (c, extra = {}) => c.functions.invoke("checkout", { body: { plan_id: plan, cycle: "monthly", method: "pix", ...extra } });
const buyError = async (c, extra) => { const { error } = await buy(c, extra); assert.ok(error); return (await error.context.json()).error; };
const payLast = async () => {
  const p = Object.values(mp.state.payments).at(-1);
  Object.assign(p, { status: "approved", date_approved: new Date().toISOString() });
  assert.equal((await mp.notify(api.url, "payment", p.id)).status, 200);
  return p;
};

before(async () => {
  mp = await startMercadoPago();
  api = await startBackend({ dir: undefined, filesDir: mkdtempSync(`${tmpdir()}/amplivo-`), port: 54397 });
  await sql("update plans set price_monthly_cents = 10000, price_yearly_cents = 100000");
  plan = (await sql("select id from plans where name = 'Starter'"))[0].id;
  boss = await person("dona@t.com");
  ana = await person("ana@t.com");
});
after(async () => { await api.close(); mp.close(); });

test("orçamento: visitante envia, só o admin lê, robô e excesso são barrados", async () => {
  const v = anon();
  const lead = { p_name: "Rui", p_email: "Rui@Loja.com", p_phone: "21999990000", p_interest: "Loja virtual", p_message: "Quero vender online." };
  ok(await v.rpc("submit_lead", lead));
  ok(await v.rpc("submit_lead", { ...lead, p_site: "http://spam" }));
  assert.equal(ok(await boss.from("leads").select("*")).length, 1);
  await fails(v.rpc("submit_lead", { ...lead, p_email: "errado" }), /e-mail/);
  await fails(v.from("leads").select("*"));
  assert.equal(ok(await ana.from("leads").select("*")).length, 0);
  ok(await v.rpc("submit_lead", lead)); ok(await v.rpc("submit_lead", lead));
  await fails(v.rpc("submit_lead", lead), /Já recebemos/);
  assert.equal((await sql("select count(*)::int n from notifications where type = 'lead'"))[0].n, 3);
});

test("visitante não alcança nada das áreas novas", async () => {
  const v = anon();
  for (const t of ["coupons", "referrals", "addons", "addon_orders", "site_stats", "site_reports", "preview_comments", "project_tasks", "task_templates", "contract_acceptances"]) await fails(v.from(t).select("*"));
  for (const f of ["admin_inbox", "my_request_usage", "save_task_template", "order_addon", "accept_contract"]) await fails(v.rpc(f, {}));
  for (const t of ["coupons", "project_tasks", "task_templates", "site_stats"]) assert.equal(ok(await ana.from(t).select("*")).length, 0, t);
  await fails(ana.from("coupons").insert({ code: "MEU90", kind: "percent", value: 90 }));
  await fails(ana.rpc("save_task_template", { p_titles: ["x"] }));
  await fails(ana.rpc("admin_inbox", {}));
});

test("contrato: sem aceite não contrata, e o texto aceito fica guardado", async () => {
  ok(await boss.from("admin_settings").update({ contract: "Contrato de teste, versão 1." }).eq("id", true));
  const { contract_version } = ok(await ana.from("admin_settings").select("contract_version").single());
  assert.match(await buyError(ana, {}), /aceite o contrato/);
  assert.match(await buyError(ana, { contract_version: "velha" }), /foi atualizado/);
  assert.equal((await sql("select count(*)::int n from subscriptions"))[0].n, 0, "falha não deixa assinatura pela metade");
  ok(await buy(ana, { contract_version }));
  ok(await boss.from("admin_settings").update({ contract: "Versão 2." }).eq("id", true));
  const a = ok(await ana.from("contract_acceptances").select("*").single());
  assert.equal(a.body, "Contrato de teste, versão 1.");
  assert.match(a.summary, /Plano Starter, R\$ 100,00 por mês/);
  await fails(ana.from("contract_acceptances").insert({ client_id: ana.clientId }));
  await payLast();
  const v2 = ok(await ana.from("admin_settings").select("contract_version").single()).contract_version;
  ok(await ana.rpc("accept_contract", { p_version: v2 }));
  assert.equal(ok(await ana.from("contract_acceptances").select("id")).length, 2);
  ok(await boss.from("admin_settings").update({ contract: "" }).eq("id", true));
});

test("cupom: primeira cobrança, todas as cobranças, limites e validade", async () => {
  ok(await boss.from("coupons").insert([
    { code: "PRIMEIRA20", kind: "percent", value: 20, duration: "first", max_uses: 1 },
    { code: "SEMPRE15", kind: "fixed", value: 1500, duration: "always" },
    { code: "VENCIDO", kind: "percent", value: 10, expires_at: "2020-01-01" },
    { code: "ENORME", kind: "fixed", value: 10000 },
  ]));
  await fails(boss.from("coupons").insert({ code: "CEM", kind: "percent", value: 100 }));
  const bia = await person("bia@t.com");
  assert.match(await buyError(bia, { code: "NAOEXISTE" }), /não encontrado/);
  assert.match(await buyError(bia, { code: "VENCIDO" }), /não está mais valendo/);
  assert.match(await buyError(bia, { code: "ENORME" }), /não vale para este plano/);
  assert.match(await buyError(bia, { code: "PRIMEIRA20", method: "card" }), /Pix/);
  const preview = ok(await bia.rpc("check_code", { p_code: " primeira20 ", p_plan: plan, p_cycle: "monthly", p_method: "pix" }));
  assert.deepEqual([preview.first, preview.recurring], [2000, 0]);
  assert.equal(ok(await buy(bia, { code: "primeira20" })).pix.amount_cents, 8000);
  assert.equal((await payLast()).transaction_amount, 80);
  const s = ok(await bia.from("subscriptions").select("*").single());
  assert.deepEqual([s.status, s.amount_cents], ["active", 10000], "só a primeira tem desconto");
  await sql("update subscriptions set next_billing_at = private.today() + 5 where id = $1", [s.id]);
  await sql("select private.run_daily_billing()");
  assert.equal((await sql("select amount_cents from invoices where subscription_id = $1 and status = 'open'", [s.id]))[0].amount_cents, 10000);

  const caio = await person("caio@t.com");
  assert.match(await buyError(caio, { code: "PRIMEIRA20" }), /limite de usos/);
  ok(await buy(caio, { code: "SEMPRE15", method: "card" }));
  assert.equal(Object.values(mp.state.preapprovals).at(-1).auto_recurring.transaction_amount, 85);
  // Refazer o pedido sem o código tira o desconto.
  assert.equal(ok(await buy(caio)).pix.amount_cents, 10000);
});

test("indicação: desconto para quem chega, crédito para quem indicou, só depois do pagamento", async () => {
  ok(await boss.from("admin_settings").update({ referral_reward_cents: 3000, referral_discount_percent: 10 }).eq("id", true));
  const code = ok(await ana.from("clients").select("referral_code").single()).referral_code;
  const credit = async () => ok(await ana.from("clients").select("credit_cents").single()).credit_cents;
  await fails(ana.rpc("check_code", { p_code: code, p_plan: plan, p_cycle: "monthly", p_method: "pix" }), /próprio código/);
  const duda = await person("duda@t.com");
  assert.equal(ok(await buy(duda, { code })).pix.amount_cents, 9000);
  assert.equal(await credit(), 0, "pedido sem pagamento não gera crédito");
  const paid = await payLast();
  await mp.notify(api.url, "payment", paid.id);
  assert.equal(await credit(), 3000, "aviso repetido não dobra o crédito");
  assert.equal(ok(await ana.from("clients").update({ credit_cents: 999999 }).eq("id", ana.clientId).select()).length, 0);

  // O crédito sai na próxima fatura e volta se ela for cancelada.
  const sub = ok(await ana.from("subscriptions").select("id").single()).id;
  await sql("update subscriptions set next_billing_at = private.today() + 5 where id = $1", [sub]);
  await sql("select private.run_daily_billing()");
  const inv = ok(await ana.from("invoices").select("id, amount_cents, credit_cents").eq("status", "open").single());
  assert.deepEqual([inv.amount_cents, inv.credit_cents, await credit()], [7000, 3000, 0]);
  await sql("update invoices set status = 'void' where id = $1", [inv.id]);
  assert.equal(await credit(), 3000);
});

test("serviço extra: nasce fatura, o Pix libera, e a assinatura não muda", async () => {
  const a = ok(await boss.from("addons").insert({ name: "Logotipo", price_cents: 25000 }).select("id").single());
  const before = ok(await ana.from("subscriptions").select("status, next_billing_at").single());
  const invoice = ok(await ana.rpc("order_addon", { p_addon: a.id, p_note: "Em azul" }));
  const order = async () => ok(await ana.from("addon_orders").select("*").eq("invoice_id", invoice).single());
  assert.equal((await order()).status, "awaiting_payment");
  await fails(boss.from("addon_orders").update({ status: "paid" }).eq("invoice_id", invoice), /muda sozinha/);
  assert.equal(ok(await ana.functions.invoke("pay-invoice", { body: { invoice_id: invoice } })).pix.amount_cents, 25000);
  await payLast();
  assert.equal((await order()).status, "paid");
  assert.deepEqual(ok(await ana.from("subscriptions").select("status, next_billing_at").single()), before);
  ok(await boss.from("addon_orders").update({ status: "done" }).eq("invoice_id", invoice));
  assert.equal((await order()).status, "done");
  const o = await order();
  await fails(ana.rpc("cancel_addon_order", { p_order: o.id }), /já foi pago/);

  ok(await ana.rpc("order_addon", { p_addon: a.id }));
  const open = ok(await ana.from("addon_orders").select("id").eq("status", "awaiting_payment").single());
  const bia = anon(); ok(await bia.auth.signInWithPassword({ email: "bia@t.com", password: "senha-segura-1" }));
  await fails(bia.rpc("cancel_addon_order", { p_order: open.id }), /não encontrado/);
  ok(await ana.rpc("cancel_addon_order", { p_order: open.id }));
  assert.equal(ok(await ana.from("addon_orders").select("status").eq("id", open.id).single()).status, "cancelled");
});

test("resultados: só site publicado conta, cliente vê o próprio, e o resumo sai uma vez", async () => {
  const v = anon();
  const p = ok(await ana.from("projects").select("id, tracking_key").single());
  ok(await v.rpc("track_event", { p_key: p.tracking_key, p_kind: "visit" }));
  assert.equal((await sql("select count(*)::int n from site_stats"))[0].n, 0);
  ok(await boss.from("projects").update({ status: "published", published_url: "https://ana.com" }).eq("id", p.id));
  for (const k of ["visit", "visit", "contact", "outro"]) ok(await v.rpc("track_event", { p_key: p.tracking_key, p_kind: k }));
  const r = ok(await ana.rpc("site_report", { p_project: p.id, p_months: 3 }));
  assert.deepEqual([r.length, r[2].visits, r[2].contacts], [3, 2, 1]);
  const duda = anon(); ok(await duda.auth.signInWithPassword({ email: "duda@t.com", password: "senha-segura-1" }));
  await fails(duda.rpc("site_report", { p_project: p.id }), /não encontrado/);
  await sql("update site_stats set day = (date_trunc('month', private.today()) - interval '3 days')::date");
  await sql("select private.send_monthly_reports()"); await sql("select private.send_monthly_reports()");
  assert.equal((await sql("select count(*)::int n from notifications where type = 'report'"))[0].n, 1);
});

test("prévia: cliente comenta só na própria imagem, e a equipe resolve", async () => {
  const { id } = ok(await ana.from("projects").select("id").single());
  const add = async (path, visible) => {
    ok(await boss.storage.from("project-files").upload(path, new Blob(["x"], { type: "image/png" })));
    return ok(await boss.from("project_files").insert({ project_id: id, storage_path: path, name: "tela.png", kind: "preview", visible_to_client: visible, uploaded_by: boss.userId }).select("id").single()).id;
  };
  const file = await add(`${id}/tela.png`, true), hidden = await add(`${id}/rascunho.png`, false);
  ok(await ana.from("preview_comments").insert({ file_id: file, x: 10.5, y: 80, body: "Trocar esta cor" }));
  assert.equal(ok(await ana.from("preview_comments").select("*")).length, 1, "o cliente vê o próprio comentário");
  assert.equal(ok(await ana.from("projects").select("id, comments:preview_comments(*)").single()).comments[0].body, "Trocar esta cor");
  await fails(ana.from("preview_comments").insert({ file_id: hidden, x: 1, y: 1, body: "oi" }));
  await fails(ana.from("preview_comments").insert({ file_id: file, x: 1, y: 1, body: "oi", from_admin: true }));
  await fails(ana.from("project_files").insert({ project_id: id, storage_path: `${id}/falsa.png`, name: "f.png", kind: "preview", uploaded_by: ana.userId }));
  const bia = anon(); ok(await bia.auth.signInWithPassword({ email: "bia@t.com", password: "senha-segura-1" }));
  await fails(bia.from("preview_comments").insert({ file_id: file, x: 1, y: 1, body: "intrusa" }));
  assert.equal(ok(await bia.from("preview_comments").select("*")).length, 0);
  const c = ok(await boss.from("preview_comments").select("*").single());
  assert.deepEqual([c.from_admin, c.project_id], [false, id]);
  assert.equal(ok(await ana.from("preview_comments").update({ resolved_at: new Date().toISOString() }).eq("id", c.id).select()).length, 0);
  ok(await boss.from("preview_comments").update({ resolved_at: new Date().toISOString() }).eq("id", c.id));
  assert.equal(ok(await ana.from("preview_comments").delete().eq("id", c.id).select()).length, 0, "resolvido não some");
});

test("tarefas são internas e a lista padrão é editável", async () => {
  const { id } = ok(await ana.from("projects").select("id").single());
  ok(await boss.from("project_tasks").insert({ project_id: id, title: "Layout", assignee: "Léo", due_date: "2020-01-01" }));
  assert.equal(ok(await ana.from("project_tasks").select("*")).length, 0);
  assert.equal(ok(await boss.rpc("admin_inbox", {})).late_tasks, 1);
  ok(await boss.rpc("save_task_template", { p_titles: ["Um", " ", "Dois"] }));
  assert.deepEqual(ok(await boss.from("task_templates").select("title").order("sort_order")).map((t) => t.title), ["Um", "Dois"]);
});

test("limite de alterações do plano vale no banco, e recusada não conta", async () => {
  ok(await boss.from("plans").update({ monthly_requests: 2 }).eq("id", plan));
  const { id } = ok(await ana.from("projects").select("id").single());
  const ask = () => ana.from("change_requests").insert({ project_id: id, title: "Trocar foto", description: "Trocar a foto" });
  ok(await ask()); ok(await ask());
  await fails(ask(), /limite de alterações/);
  assert.deepEqual(ok(await ana.rpc("my_request_usage", {})), { limit: 2, used: 2 });
  const one = ok(await boss.from("change_requests").select("id").limit(1))[0];
  ok(await boss.from("change_requests").update({ status: "declined" }).eq("id", one.id));
  ok(await ask());
});

test("depoimento só aparece para o visitante depois de publicado", async () => {
  ok(await boss.from("testimonials").insert({ client_name: "Teste", quote: "Texto" }));
  assert.equal(ok(await anon().from("testimonials").select("*")).length, 0);
  ok(await boss.from("testimonials").update({ published: true }).eq("client_name", "Teste"));
  assert.equal(ok(await anon().from("testimonials").select("*")).length, 1);
});

test("banco local antigo recebe a atualização sem perder dados", { skip: !process.env.OLD_DB }, async () => {
  const dir = mkdtempSync(`${tmpdir()}/amplivo-db-`);
  cpSync(process.env.OLD_DB, dir, { recursive: true });
  const db = await openDb(dir);
  const { rows } = await db.query("select (select count(*)::int from auth.users) users, (select count(*)::int from plans) plans, (select count(*)::int from task_templates) tasks");
  console.log(rows[0]);
  assert.equal(rows[0].tasks, 10);
  await db.close();
});

test("página do projeto é pública só depois de publicada, e o comparativo só o admin altera", async () => {
  const row = ok(await boss.from("portfolio").insert({ title: "Caso", challenge: "Desafio", gallery: ["portfolio/a.png", "portfolio/b.png"], before_path: "portfolio/c.png", sort_order: 1 }).select().single());
  assert.deepEqual(row.gallery, ["portfolio/a.png", "portfolio/b.png"]);
  assert.equal(ok(await anon().from("portfolio").select().eq("id", row.id)).length, 0);
  ok(await boss.from("portfolio").update({ published: true }).eq("id", row.id));
  assert.equal(ok(await anon().from("portfolio").select().eq("id", row.id))[0].challenge, "Desafio");
  const table = [{ label: "Suporte", values: { [plan]: "Sim" } }];
  ok(await ana.from("admin_settings").update({ plan_comparison: table }).eq("id", true));
  assert.deepEqual(ok(await anon().from("admin_settings").select("plan_comparison").single()).plan_comparison, [], "cliente não altera");
  ok(await boss.from("admin_settings").update({ plan_comparison: table }).eq("id", true));
  assert.deepEqual(ok(await anon().from("admin_settings").select("plan_comparison").single()).plan_comparison, table);
  ok(await boss.from("portfolio").delete().eq("id", row.id));
});

test("e-mail leva a marca e não aceita HTML vindo dos dados", async () => {
  const { emailHtml } = await import("../supabase/functions/_shared/email.ts");
  const make = (brand) => emailHtml({ name: "Marca <b>", color: "#f2b705", site: "https://x.com", ...brand }, { title: "<script>oi</script>", body: "Linha 1\nLinha 2", link: "https://x.com/app?a=1&b=2" });
  const html = make({ legal: ["Empresa Ltda", null] });
  assert.ok(!html.includes("<script>") && !html.includes("Marca <b>"));
  assert.ok(html.includes("Linha 1<br>Linha 2") && html.includes("#f2b705") && html.includes("Empresa Ltda"));
  assert.ok(html.includes("font-weight:700;color:#0c1030"), "texto escuro sobre cor clara");
  assert.ok(make({ logoUrl: "https://x.com/logo.png" }).includes('src="https://x.com/logo.png"'));
  assert.ok(!make({ logoUrl: "https://x.com/logo.svg" }).includes("<img"), "SVG vira texto");
});

test("equipe só aparece publicada, e só o admin edita", async () => {
  const m = ok(await boss.from("team_members").insert({ name: "Teste" }).select().single());
  assert.equal(ok(await anon().from("team_members").select()).length, 0);
  assert.ok((await ana.from("team_members").insert({ name: "Intruso" })).error);
  assert.equal(ok(await ana.from("team_members").update({ name: "x" }).eq("id", m.id).select()).length, 0);
  ok(await boss.from("team_members").update({ published: true }).eq("id", m.id));
  assert.equal(ok(await anon().from("team_members").select())[0].name, "Teste");
});

test("conversa ao vivo: só a dona da chave lê, o resto é da equipe", async () => {
  const guest = anon(), other = anon();
  assert.equal(ok(await guest.rpc("chat_status")), false);
  await fails(guest.rpc("chat_start", { p_body: "Oi", p_name: "Bia", p_email: "errado" }), /e-mail/);
  await fails(guest.rpc("chat_start", { p_body: "Oi", p_name: "Bia", p_email: "visita@t.com", p_site: "robô" }));
  const token = ok(await guest.rpc("chat_start", { p_body: "Oi", p_name: "Bia", p_email: "visita@t.com" }));
  assert.equal(token.length, 64);
  assert.equal(ok(await other.rpc("chat_pull", { p_token: "0".repeat(64) })), null);
  assert.equal(ok(await other.rpc("chat_pull")), null);
  await fails(other.rpc("chat_send", { p_body: "x", p_token: "0".repeat(64) }), /não encontrada/);
  assert.ok((await guest.from("live_messages").select()).error, "visitante não lê a tabela");
  assert.equal(ok(await ana.from("live_chats").select("id")).length, 0);
  assert.ok((await boss.from("live_chats").select("token_hash")).error, "o resumo da chave não sai do banco");
  const chat = ok(await boss.from("live_chats").select("id, email").eq("email", "visita@t.com").single());
  await fails(ana.rpc("admin_chat_send", { p_chat: chat.id, p_body: "x" }));
  await fails(ana.rpc("admin_chat_presence", { p_available: true }));
  await fails(guest.rpc("admin_chat_touch", { p_chat: chat.id }));
  ok(await boss.rpc("admin_chat_presence", { p_available: true }));
  assert.equal(ok(await guest.rpc("chat_status")), true);
  ok(await boss.rpc("admin_chat_send", { p_chat: chat.id, p_body: "Olá, Bia" }));
  const mails = async () => (await sql("select count(*)::int n from message_queue where recipient = 'visita@t.com'"))[0].n;
  assert.equal(await mails(), 0, "no site, não manda e-mail");
  let pull = ok(await guest.rpc("chat_pull", { p_token: token }));
  assert.deepEqual(pull.messages.filter((m) => !m.auto).map((m) => m.body), ["Oi", "Olá, Bia"]);
  assert.equal(pull.unread, 1, "o aviso automático chega já lido");
  ok(await guest.rpc("chat_pull", { p_token: token, p_open: true }));
  pull = ok(await guest.rpc("chat_pull", { p_token: token, p_after: pull.messages.at(-2).id }));
  assert.equal(pull.unread, 0);
  assert.equal(pull.messages.length, 1);
  await sql("update live_chats set visitor_online_at = now() - interval '5 minutes', last_message_at = now() - interval '6 minutes'");
  ok(await boss.rpc("admin_chat_presence", { p_available: true }));
  assert.equal(await mails(), 0, "já tinha visto tudo, não há o que avisar");
  // Respondida um instante depois da saída: o aviso segue quando a ausência se confirma.
  await sql("update live_chats set visitor_online_at = now() - interval '30 seconds'");
  ok(await boss.rpc("admin_chat_send", { p_chat: chat.id, p_body: "Ainda aí?" }));
  assert.equal(await mails(), 0);
  await sql("update live_chats set visitor_online_at = now() - interval '5 minutes'");
  ok(await boss.rpc("admin_chat_presence", { p_available: true }));
  assert.equal(await mails(), 1);
  ok(await boss.rpc("admin_chat_send", { p_chat: chat.id, p_body: "Fico à disposição." }));
  assert.equal(await mails(), 1, "um e-mail só até a pessoa voltar");
  for (let i = 0; i < 14; i++) ok(await guest.rpc("chat_send", { p_body: "m" + i, p_token: token }));
  await fails(guest.rpc("chat_send", { p_body: "demais", p_token: token }), /Muitas mensagens/);
  assert.equal(ok(await ana.rpc("chat_start", { p_body: "Sou cliente" })), null);
  assert.deepEqual(ok(await ana.rpc("chat_pull")).messages.map((m) => m.body), ["Sou cliente"]);
  await sql("update live_presence set seen_at = now() - interval '10 minutes'");
  assert.equal(ok(await guest.rpc("chat_status")), false, "sem sinal, fica ausente");
  ok(await boss.from("live_chats").delete().eq("id", chat.id));
  assert.equal(ok(await guest.rpc("chat_pull", { p_token: token })), null);
});

test("respostas automáticas: aviso de ausência uma vez, sem contar como resposta da equipe", async () => {
  await sql("update live_presence set available = false");
  const guest = anon();
  const token = ok(await guest.rpc("chat_start", { p_body: "Oi, alguém?", p_name: "Caio", p_email: "ausente@t.com" }));
  ok(await guest.rpc("chat_send", { p_body: "Mais uma", p_token: token }));
  const pull = ok(await guest.rpc("chat_pull", { p_token: token }));
  assert.deepEqual(pull.messages.map((m) => [m.auto, m.from_admin]), [[false, false], [true, true], [false, false]]);
  assert.match(pull.messages[1].body, /Ninguém da equipe está disponível/);
  const chat = ok(await boss.from("live_chats").select("id, last_from_admin").eq("email", "ausente@t.com").single());
  assert.equal(chat.last_from_admin, false, "continua esperando resposta de alguém");
  assert.ok(ok(await boss.rpc("admin_inbox")).chats >= 1);
  await sql("update live_chats set visitor_online_at = now() - interval '10 minutes' where email = 'ausente@t.com'");
  ok(await boss.rpc("admin_chat_presence", { p_available: false }));
  assert.equal((await sql("select count(*)::int n from message_queue where recipient = 'ausente@t.com'"))[0].n, 0, "aviso automático não vira e-mail");
  ok(await boss.rpc("admin_chat_presence", { p_available: true }));
  ok(await guest.rpc("chat_send", { p_body: "E agora?", p_token: token }));
  assert.equal(ok(await guest.rpc("chat_pull", { p_token: token })).messages.filter((m) => m.auto).length, 1, "com alguém disponível, nada automático");
  assert.ok((await ana.from("admin_settings").update({ chat_quick: [] }).eq("id", true)).error || (await sql("select jsonb_array_length(chat_quick) n from admin_settings"))[0].n > 0, "cliente não altera as respostas");
  ok(await boss.from("live_chats").delete().eq("id", chat.id));
});
