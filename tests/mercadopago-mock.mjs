// Mercado Pago simulado: guarda o que foi criado e envia avisos assinados como o gateway real.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const SECRET = "segredo-do-webhook";
// PNG de 1x1, só para a tela do Pix ter uma imagem válida.
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export async function startMercadoPago() {
  const state = { payments: {}, preapprovals: {} };
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    const id = req.url.split("/").pop();
    const send = (d, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(d)); };
    if (req.method === "POST" && req.url === "/preapproval") {
      const p = { ...body, id: `pre${Object.keys(state.preapprovals).length + 1}`, init_point: "https://mp.test/checkout" };
      state.preapprovals[p.id] = p;
      return send(p, 201);
    }
    if (req.method === "POST" && req.url === "/v1/payments") {
      const p = { ...body, id: 9000 + Object.keys(state.payments).length, status: "pending", currency_id: "BRL",
        point_of_interaction: { transaction_data: { qr_code: "00020126580014br.gov.bcb.pix-teste", qr_code_base64: PIXEL } } };
      state.payments[p.id] = p;
      return send(p, 201);
    }
    if (req.method === "PUT") return send(Object.assign(state.preapprovals[id], body));
    const found = req.url.startsWith("/v1/payments") ? state.payments[id] : state.preapprovals[id];
    return found ? send(found) : send({ message: "not found" }, 404);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  Object.assign(process.env, { MP_API_URL: `http://127.0.0.1:${server.address().port}`, MP_ACCESS_TOKEN: "t", MP_WEBHOOK_SECRET: SECRET });

  const notify = (api, type, id, secret = SECRET) => {
    const ts = "1700000000", rid = "req-1";
    const v1 = createHmac("sha256", secret).update(`id:${id};request-id:${rid};ts:${ts};`).digest("hex");
    return fetch(`${api}/functions/v1/mp-webhook?data.id=${id}&type=${type}`, {
      method: "POST", headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid, "content-type": "application/json" },
      body: JSON.stringify({ type, data: { id } }),
    });
  };
  return { state, notify, close: () => server.close() };
}
