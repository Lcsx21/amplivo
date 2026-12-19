import { cancelPreapproval, createPix, createPreapproval, sqlError, userHandler, UserError } from "../_shared/lib.ts";

// Inicia a contratação. Só prepara a cobrança: quem ativa a assinatura é o mp-webhook.
Deno.serve(userHandler(async ({ db, userId, body, req }) => {
  const { plan_id, cycle, method } = body;
  if (typeof plan_id !== "string" || !["monthly", "yearly"].includes(cycle as string) || !["card", "pix"].includes(method as string)) {
    throw new UserError("Escolha o plano, o período e a forma de pagamento.");
  }
  const { data: c, error } = await db.rpc("start_checkout", {
    p_user: userId, p_plan: plan_id, p_cycle: cycle, p_method: method,
    p_code: typeof body.code === "string" ? body.code : null,
    // Proposta aceita pelo link: o banco usa o plano, o período e o preço combinados nela.
    p_proposal: typeof body.proposal === "string" ? body.proposal : null,
    // Versão do contrato que a pessoa leu e aceitou, com a origem do aceite.
    p_contract: typeof body.contract_version === "string" ? body.contract_version : null,
    p_ip: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
    p_agent: req.headers.get("user-agent"),
  });
  if (error) sqlError(error);

  if (c.replaced_gateway_id) {
    // Se falhar, o webhook ainda cancela a autorização antiga quando ela for usada.
    await cancelPreapproval(c.replaced_gateway_id).catch((e) => console.error(e));
  }
  if (method === "card") return createPreapproval(db, c);
  return createPix({ ...c, description: `Plano ${c.plan_name}` });
}));
