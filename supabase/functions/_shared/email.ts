// Modelo dos e-mails automáticos. Também é usado pelo painel, na prévia em Configurações.
// Tabelas e estilos embutidos: é o que Gmail e Outlook entendem.

export interface EmailBrand {
  name: string; color: string; second?: string; logoUrl?: string | null; site: string;
  contact?: string | null; legal?: (string | null | undefined)[];
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Texto escuro sobre cor clara, branco sobre cor escura. */
function textOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#0c1030" : "#ffffff";
}

export function emailHtml(brand: EmailBrand, m: { title: string; body: string; link: string; action?: string }) {
  const color = /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : "#2b3fe0";
  const on = textOn(color);
  const second = /^#[0-9a-f]{6}$/i.test(brand.second ?? "") ? brand.second! : on;
  const bar = (h: number, fill = on) => `<td valign="bottom" style="padding-right:3px"><div style="width:6px;height:${h}px;background:${fill};font-size:0;line-height:0">&nbsp;</div></td>`;
  // Gmail não mostra SVG: nesse caso vale o nome com as barras.
  const logo = brand.logoUrl && !/\.svg($|\?)/i.test(brand.logoUrl)
    ? `<span style="display:inline-block;background:#ffffff;border-radius:8px;padding:8px 12px"><img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}" height="28" style="display:block;height:28px;border:0"></span>`
    : `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${bar(7)}${bar(14)}${bar(22, second)}<td valign="bottom" style="padding-left:8px;font-size:20px;line-height:22px;font-weight:700;color:${on}">${esc(brand.name)}</td></tr></table>`;
  const legal = (brand.legal ?? []).filter(Boolean).map((l) => esc(l!)).join(" · ");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#f4f5fa;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${color};border-radius:16px 16px 0 0;padding:26px 32px">${logo}</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:36px 32px 38px">
<h1 style="margin:0 0 14px;font-size:26px;line-height:1.2;color:#0c1030">${esc(m.title)}</h1>
<p style="margin:0 0 30px;font-size:16px;line-height:1.6;color:#454b66">${esc(m.body).replace(/\n/g, "<br>")}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${color};border-radius:9px">
<a href="${esc(m.link)}" style="display:inline-block;padding:15px 26px;font-size:16px;font-weight:700;color:${on};text-decoration:none">${esc(m.action ?? "Abrir no painel")}</a></td></tr></table>
</td></tr>
<tr><td style="padding:22px 32px;font-size:13px;line-height:1.6;color:#636a85">
Você recebe este aviso porque tem uma conta em <a href="${esc(brand.site)}" style="color:#636a85">${esc(brand.name)}</a>.${brand.contact ? `<br>Dúvidas: ${esc(brand.contact)}` : ""}${legal ? `<br>${legal}` : ""}
</td></tr></table></td></tr></table></body></html>`;
}
