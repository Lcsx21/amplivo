import { admin, cancelPreapproval, env, json, mp } from "../_shared/lib.ts";

// Único caminho que aprova pagamentos online. Nunca confia no conteúdo do aviso:
// valida a assinatura e busca o estado real direto na API do Mercado Pago.

const PAYMENT_STATUS: Record<string, string> = {
  approved: "approved",
  pending: "pending",
  in_process: "pending",
  in_mediation: "pending",
  authorized: "pending",
  rejected: "rejected",
  cancelled: "cancelled",
  refunded: "refunded",
  charged_back: "refunded",
};

async function validSignature(req: Request, dataId: string) {
  const secret = env("MP_WEBHOOK_SECRET");
  const parts = Object.fromEntries(
    (req.headers.get("x-signature") ?? "").split(",").map((p) => p.split("=", 2).map((s) => s.trim())),
  );
  if (!secret || !parts.ts || !/^[0-9a-f]{64}$/i.test(parts.v1 ?? "")) return false;
  const requestId = req.headers.get("x-request-id");
  const manifest = `id:${dataId.toLowerCase()};${requestId ? `request-id:${requestId};` : ""}ts:${parts.ts};`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const sig = Uint8Array.from(parts.v1.match(/../g)!, (h: string) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", key, sig, enc.encode(manifest));
}

type Db = ReturnType<typeof admin>;

async function handlePayment(db: Db, id: string, subscriptionId?: string) {
  const p = await mp(`/v1/payments/${encodeURIComponent(id)}`);
  const status = PAYMENT_STATUS[p.status];
  if (!status || p.currency_id !== "BRL") return;

  let reference: string | null = p.external_reference ?? null;
  const preapproval = subscriptionId ?? p.point_of_interaction?.transaction_data?.subscription_id ?? p.metadata?.preapproval_id;
  if (!/^(sub|inv)_/.test(reference ?? "") && preapproval) {
    reference = (await mp(`/preapproval/${encodeURIComponent(preapproval)}`)).external_reference ?? null;
  }

  const { error } = await db.rpc("apply_gateway_payment", {
    p_payment_id: String(p.id),
    p_reference: reference,
    p_amount_cents: Math.round(Number(p.transaction_amount) * 100),
    p_method: p.payment_method_id === "pix" ? "pix" : "card",
    p_status: status,
    p_detail: p.status_detail ?? null,
    p_paid_at: p.date_approved ?? null,
  });
  if (error) throw new Error(error.message);
}

async function handleSubscription(db: Db, id: string) {
  const s = await mp(`/preapproval/${encodeURIComponent(id)}`);
  const { data: obsolete, error } = await db.rpc("apply_gateway_subscription", {
    p_reference: s.external_reference ?? null,
    p_gateway_id: String(s.id),
    p_status: s.status,
  });
  if (error) throw new Error(error.message);
  if (obsolete) await cancelPreapproval(obsolete as string);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const url = new URL(req.url);
  const payload = await req.json().catch(() => ({}));
  const topic = String(payload.type ?? url.searchParams.get("type") ?? "");
  const id = url.searchParams.get("data.id") ?? "";
  if (!id || !(await validSignature(req, id))) return json({ error: "Assinatura inválida." }, 401);

  const db = admin();
  const { data: event } = await db.from("webhook_events")
    .insert({ gateway: "mercadopago", topic, resource_id: id, payload }).select("id").single();
  const finish = (fields: Record<string, unknown>) =>
    event ? db.from("webhook_events").update(fields).eq("id", event.id) : Promise.resolve();

  try {
    if (topic === "payment") await handlePayment(db, id);
    else if (topic === "subscription_preapproval") await handleSubscription(db, id);
    else if (topic === "subscription_authorized_payment") {
      const charge = await mp(`/authorized_payments/${encodeURIComponent(id)}`);
      if (charge.payment?.id) await handlePayment(db, String(charge.payment.id), charge.preapproval_id);
    }
    await finish({ processed_at: new Date().toISOString() });
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    await finish({ error: e instanceof Error ? e.message : String(e) });
    // Com 500 o Mercado Pago tenta de novo; o processamento é idempotente.
    return json({ error: "Falha ao processar." }, 500);
  }
});
