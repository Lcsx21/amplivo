import { mp, requireAdmin, userHandler, UserError } from "../_shared/lib.ts";

// Ações do admin em assinaturas cobradas pelo Mercado Pago.
// Altera primeiro lá; só grava aqui se o gateway aceitar.
Deno.serve(userHandler(async ({ db, userId, body }) => {
  await requireAdmin(db, userId);
  const { data: s } = await db.from("subscriptions")
    .select("id, status, plan_id, list_price_cents, discount_cents, gateway_subscription_id, gateway_pending_id")
    .eq("id", String(body.subscription_id ?? "")).maybeSingle();
  if (!s) throw new UserError("Assinatura não encontrada.", 404);
  if (s.status === "cancelled") throw new UserError("Esta assinatura já foi cancelada.");

  const remote = async (id: string | null, change: Record<string, unknown>) => {
    if (id) await mp(`/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: change });
  };
  let patch: Record<string, unknown>;

  switch (body.action) {
    case "change": {
      const list = Number(body.list_price_cents), discount = Number(body.discount_cents ?? 0);
      if (!Number.isInteger(list) || !Number.isInteger(discount) || list <= 0 || discount < 0 || discount >= list) {
        throw new UserError("Confira o valor e o desconto.");
      }
      await remote(s.gateway_subscription_id, { auto_recurring: { transaction_amount: (list - discount) / 100, currency_id: "BRL" } });
      patch = { plan_id: body.plan_id ?? s.plan_id, list_price_cents: list, discount_cents: discount };
      break;
    }
    case "suspend":
      await remote(s.gateway_subscription_id, { status: "paused" });
      patch = { status: "suspended" };
      break;
    case "resume":
      if (s.status !== "suspended") throw new UserError("Só é possível reativar uma assinatura suspensa.");
      await remote(s.gateway_subscription_id, { status: "authorized" });
      patch = { status: "active" };
      break;
    case "cancel":
      await remote(s.gateway_subscription_id, { status: "cancelled" });
      await remote(s.gateway_pending_id, { status: "cancelled" });
      patch = { status: "cancelled", gateway_pending_id: null };
      break;
    default:
      throw new UserError("Ação desconhecida.");
  }
  const { error } = await db.from("subscriptions").update(patch).eq("id", s.id);
  if (error) throw new Error(error.message);
  return { ok: true };
}));
