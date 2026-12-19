import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const env = (name: string) => Deno.env.get(name) ?? "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** Erro cuja mensagem pode ser mostrada ao usuário. */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const admin = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Envolve uma função chamada pelo navegador: CORS, sessão válida e erros sem vazar detalhes. */
export function userHandler(
  run: (ctx: { db: SupabaseClient; userId: string; body: Record<string, unknown>; req: Request }) => Promise<unknown>,
) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
    try {
      const db = admin();
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) throw new UserError("Sua sessão expirou. Entre novamente.", 401);
      const body = await req.json().catch(() => ({}));
      return json(await run({ db, userId: data.user.id, body, req }));
    } catch (e) {
      if (e instanceof UserError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Não foi possível concluir agora. Tente de novo em instantes." }, 500);
    }
  };
}

/** Exceções lançadas pelas nossas funções SQL (P0001) já têm texto para o usuário. */
export function sqlError(error: { code?: string; message: string }): never {
  if (error.code === "P0001") throw new UserError(error.message);
  throw new Error(error.message);
}

export async function requireAdmin(db: SupabaseClient, userId: string) {
  const { data } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (data?.role !== "admin") throw new UserError("Acesso restrito ao administrador.", 403);
}

// ------------------------------------------------------------ Mercado Pago

export async function mp<T = Record<string, any>>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  const token = env("MP_ACCESS_TOKEN");
  if (!token) throw new UserError("O pagamento online ainda não foi ativado. Fale com o suporte.", 503);
  const res = await fetch((env("MP_API_URL") || "https://api.mercadopago.com") + path, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.key ? { "X-Idempotency-Key": init.key } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Pago ${init.method ?? "GET"} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

export const cancelPreapproval = (id: string) =>
  mp(`/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: { status: "cancelled" } });

/** Cria a autorização de cobrança recorrente no cartão e guarda o id como pendente. */
export async function createPreapproval(
  db: SupabaseClient,
  s: { subscription_id: string; plan_name: string; email: string; amount_cents: number; cycle: string; start?: string },
) {
  const created = await mp("/preapproval", {
    method: "POST",
    body: {
      reason: `Plano ${s.plan_name}`,
      external_reference: `sub_${s.subscription_id}`,
      payer_email: s.email,
      back_url: `${env("APP_URL")}/app/financeiro?retorno=cartao`,
      status: "pending",
      auto_recurring: {
        frequency: s.cycle === "yearly" ? 12 : 1,
        frequency_type: "months",
        transaction_amount: s.amount_cents / 100,
        currency_id: "BRL",
        ...(s.start ? { start_date: s.start } : {}),
      },
    },
  });
  const { error } = await db.from("subscriptions").update({ gateway_pending_id: created.id }).eq("id", s.subscription_id);
  if (error) throw new Error(error.message);
  return { redirect_url: created.init_point as string };
}

export async function createPix(i: {
  invoice_id: string; amount_cents: number; description: string; email: string; name: string; document: string | null;
}) {
  const doc = (i.document ?? "").replace(/\D/g, "");
  const day = new Date().toISOString().slice(0, 10);
  const p = await mp("/v1/payments", {
    method: "POST",
    key: `${i.invoice_id}-${i.amount_cents}-${day}`,
    body: {
      transaction_amount: i.amount_cents / 100,
      description: i.description,
      payment_method_id: "pix",
      external_reference: `inv_${i.invoice_id}`,
      notification_url: `${env("SUPABASE_URL")}/functions/v1/mp-webhook`,
      payer: {
        email: i.email,
        first_name: i.name.split(" ")[0],
        ...(doc.length === 11 || doc.length === 14
          ? { identification: { type: doc.length === 11 ? "CPF" : "CNPJ", number: doc } }
          : {}),
      },
    },
  });
  const tx = p.point_of_interaction?.transaction_data;
  if (!tx?.qr_code) throw new Error("Mercado Pago não devolveu o QR Code.");
  return {
    pix: {
      invoice_id: i.invoice_id,
      code: tx.qr_code as string,
      image: tx.qr_code_base64 as string,
      amount_cents: i.amount_cents,
      expires_at: (p.date_of_expiration ?? null) as string | null,
    },
  };
}
