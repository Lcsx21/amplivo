import { emailHtml } from "../_shared/email.ts";
import { admin, env, json } from "../_shared/lib.ts";

// Esvazia a fila de e-mails (Resend) e WhatsApp (Cloud API da Meta).
// Chamada pelo agendador a cada minuto, protegida por CRON_SECRET.

async function post(url: string, token: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
}

Deno.serve(async (req) => {
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "Não autorizado." }, 401);

  const channels = {
    email: Boolean(env("RESEND_API_KEY") && env("EMAIL_FROM")),
    whatsapp: Boolean(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID") && env("WHATSAPP_TEMPLATE")),
  };
  const db = admin();
  const { data: settings } = await db.from("admin_settings").select("platform_name, accent_color, second_color, logo_path, contact_email, legal_name, legal_document, legal_address").single();
  const brand = {
    name: settings?.platform_name ?? "Amplivo", color: settings?.accent_color ?? "#2B3FE0", second: settings?.second_color, site: env("APP_URL"),
    logoUrl: settings?.logo_path ? db.storage.from("public-assets").getPublicUrl(settings.logo_path).data.publicUrl : null,
    contact: settings?.contact_email, legal: [settings?.legal_name, settings?.legal_document, settings?.legal_address],
  };
  const { data: messages, error } = await db.rpc("claim_messages", { p_limit: 50 });
  if (error) return json({ error: error.message }, 500);

  let sent = 0;
  for (const m of messages ?? []) {
    const link = m.link ? env("APP_URL") + m.link : env("APP_URL");
    let patch: Record<string, unknown> = { status: "sent", sent_at: new Date().toISOString(), last_error: null };
    try {
      if (!channels[m.channel as keyof typeof channels]) throw new Error("Canal não configurado.");
      if (m.channel === "email") {
        await post("https://api.resend.com/emails", env("RESEND_API_KEY"), {
          from: env("EMAIL_FROM"), to: [m.recipient], subject: m.subject, text: `${m.body}\n\n${link}`,
          html: emailHtml(brand, { title: m.subject, body: m.body, link }),
        });
      } else {
        const digits = String(m.recipient).replace(/\D/g, "");
        await post(`https://graph.facebook.com/${env("WHATSAPP_API_VERSION") || "v23.0"}/${env("WHATSAPP_PHONE_ID")}/messages`, env("WHATSAPP_TOKEN"), {
          messaging_product: "whatsapp", to: digits.length <= 11 ? `55${digits}` : digits, type: "template",
          template: {
            name: env("WHATSAPP_TEMPLATE"), language: { code: "pt_BR" },
            // Parâmetros de modelo não aceitam quebra de linha.
            components: [{ type: "body", parameters: [m.subject, `${m.body} ${link}`].map((text) => ({ type: "text", text: text.replace(/\s+/g, " ").trim() })) }],
          },
        });
      }
      sent++;
    } catch (e) {
      patch = { status: m.attempts >= 5 ? "failed" : "pending", last_error: String(e instanceof Error ? e.message : e).slice(0, 500) };
    }
    await db.from("message_queue").update(patch).eq("id", m.id);
  }
  return json({ claimed: messages?.length ?? 0, sent });
});
