import { createPix, userHandler, UserError } from "../_shared/lib.ts";

// Gera o Pix de uma fatura em aberto do próprio cliente.
Deno.serve(userHandler(async ({ db, userId, body }) => {
  const { data: client } = await db.from("clients").select("id, name, email, document").eq("profile_id", userId).maybeSingle();
  if (!client) throw new UserError("Cadastro de cliente não encontrado.", 404);
  const { data: settings } = await db.from("admin_settings").select("pix_enabled").single();
  if (!settings?.pix_enabled) throw new UserError("O pagamento por Pix não está disponível no momento.");

  const { data: invoice } = await db.from("invoices")
    .select("id, amount_cents, description, status, subscription:subscriptions(method, gateway_subscription_id)")
    .eq("id", String(body.invoice_id ?? "")).eq("client_id", client.id).maybeSingle();
  if (!invoice || !["open", "overdue"].includes(invoice.status)) throw new UserError("Esta fatura não está em aberto.", 404);
  const sub = invoice.subscription as unknown as { gateway_subscription_id: string | null } | null;
  if (sub?.gateway_subscription_id) throw new UserError("Esta fatura é cobrada automaticamente no seu cartão.");

  return createPix({
    invoice_id: invoice.id, amount_cents: invoice.amount_cents, description: invoice.description,
    email: client.email, name: client.name, document: client.document,
  });
}));
