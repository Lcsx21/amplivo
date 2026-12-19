import { cancelPreapproval, createPreapproval, userHandler, UserError } from "../_shared/lib.ts";

// Cadastra ou troca o cartão: cria uma nova autorização, e o webhook cancela a antiga
// só depois que a nova for aprovada pelo cliente.
Deno.serve(userHandler(async ({ db, userId }) => {
  const { data: client } = await db.from("clients").select("id, email, status").eq("profile_id", userId).maybeSingle();
  if (client?.status !== "active") throw new UserError("Sua conta está suspensa. Fale com o suporte.", 403);
  const { data: settings } = await db.from("admin_settings").select("card_enabled").single();
  if (!settings?.card_enabled) throw new UserError("O pagamento por cartão não está disponível no momento.");

  const { data: s } = await db.from("subscriptions")
    .select("id, cycle, amount_cents, next_billing_at, gateway_pending_id, plan:plans(name)")
    .eq("client_id", client.id).in("status", ["active", "past_due"]).maybeSingle();
  if (!s) throw new UserError("Você não tem uma assinatura ativa.");

  if (s.gateway_pending_id) await cancelPreapproval(s.gateway_pending_id).catch((e) => console.error(e));

  const { data: open } = await db.from("invoices").select("due_date").eq("subscription_id", s.id)
    .in("status", ["open", "overdue"]).order("due_date").limit(1).maybeSingle();
  // A primeira cobrança no novo cartão acontece no próximo vencimento, ou já, se houver atraso.
  const due = open?.due_date ?? s.next_billing_at;
  const start = due ? new Date(`${due}T12:00:00-03:00`) : null;

  return createPreapproval(db, {
    subscription_id: s.id, plan_name: (s.plan as unknown as { name: string }).name, email: client.email,
    amount_cents: s.amount_cents, cycle: s.cycle,
    start: start && start.getTime() > Date.now() ? start.toISOString() : undefined,
  });
}));
