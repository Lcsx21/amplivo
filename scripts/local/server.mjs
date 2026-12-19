// Imita, para desenvolvimento, a parte da API do Supabase que o app usa:
// Auth, REST (subconjunto do PostgREST), Storage e Edge Functions. NÃO usar em produção.
import { createHmac, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { as, openDb } from "./db.mjs";

const SERVICE_KEY = "local-service-key";
const SECRET = "local-jwt-secret-only-for-development";
const b64 = (v) => Buffer.from(v).toString("base64url");
const sign = (data) => createHmac("sha256", SECRET).update(data).digest("base64url");
const makeJwt = (claims) => {
  const data = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify(claims))}`;
  return `${data}.${sign(data)}`;
};
const readJwt = (token) => {
  const [h, p, s] = (token ?? "").split(".");
  if (!s || sign(`${h}.${p}`) !== s) return null;
  const c = JSON.parse(Buffer.from(p, "base64url"));
  return c.exp > Date.now() / 1000 ? c : null;
};

class HttpError extends Error {
  constructor(status, body) {
    super(body.message ?? body.msg);
    this.status = status;
    this.body = body;
  }
}
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new HttpError(400, { message: `identificador inválido: ${s}` });
  return `"${s}"`;
};

export async function startBackend({ dir, filesDir, port = 54321, promoteFirst = true }) {
  const db = await openDb(dir);
  const fks = (await db.query(`select c.conrelid::regclass::text as src, a.attname as col, c.confrelid::regclass::text as dst, f.attname as ref,
      exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indisunique and i.indnatts = 1 and i.indkey[0] = c.conkey[1] and i.indpred is null) as one
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute f on f.attrelid = c.confrelid and f.attnum = c.confkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)).rows;
  const types = {};
  for (const r of (await db.query("select table_name t, column_name c, data_type d from information_schema.columns where table_schema = 'public'")).rows) {
    (types[r.t] ??= {})[r.c] = r.d;
  }
  const returnsSet = new Set((await db.query("select proname from pg_proc where pronamespace = 'public'::regnamespace and proretset")).rows.map((r) => r.proname));

  // ---------------------------------------------------------------- REST
  const splitTop = (s) => {
    const out = []; let depth = 0, cur = "";
    for (const ch of s) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && !depth) { out.push(cur); cur = ""; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  };
  const columns = (table, select, alias, depth = 0) =>
    splitTop(select.replace(/\s/g, "")).map((item) => {
      if (item === "*") return `${alias}.*`;
      const m = item.match(/^(?:(\w+):)?(\w+)\((.*)\)$/);
      if (!m) return `${alias}.${ident(item)}`;
      const [, name, target, inner] = m;
      const a = `e${depth}_${target}`;
      const up = fks.find((f) => f.src === table && f.dst === target);
      const down = fks.find((f) => f.src === target && f.dst === table);
      if (!up && !down) throw new HttpError(400, { code: "PGRST200", message: `sem relação entre ${table} e ${target}` });
      const where = up ? `${a}.${ident(up.ref)} = ${alias}.${ident(up.col)}` : `${a}.${ident(down.col)} = ${alias}.${ident(down.ref)}`;
      const sub = `select ${columns(target, inner, a, depth + 1)} from public.${ident(target)} ${a} where ${where}`;
      return up || down.one
        ? `(select row_to_json(row_) from (${sub}) row_) as ${ident(name ?? target)}`
        : `(select coalesce(json_agg(row_), '[]') from (${sub}) row_) as ${ident(name ?? target)}`;
    }).join(", ");

  const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ilike" };
  const filters = (table, query, params, alias) => {
    const parts = [];
    for (const [col, raw] of query) {
      if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(col)) continue;
      const not = raw.startsWith("not.");
      const [, op, value] = (not ? raw.slice(4) : raw).match(/^(\w+)\.([\s\S]*)$/);
      const c = `${alias}.${ident(col)}`;
      let sql;
      if (op === "is") sql = `${c} is ${{ null: "null", true: "true", false: "false" }[value]}`;
      else if (op === "in") {
        params.push(value.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")));
        sql = `${c}::text = any($${params.length})`;
      } else {
        params.push(value);
        sql = `${c} ${OPS[op]} $${params.length}`;
      }
      parts.push(not ? `not (${sql})` : sql);
    }
    return parts.length ? ` where ${parts.join(" and ")}` : "";
  };
  const param = (table, col, v, params) => {
    params.push(/^json/.test(types[table][col]) ? JSON.stringify(v) : v);
    return `$${params.length}`;
  };

  async function rest(req, url, who, body) {
    const path = url.pathname.slice("/rest/v1/".length);
    const run = (fn) => as(db, who.role, who.id, fn);
    const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");

    if (path.startsWith("rpc/")) {
      const fn = path.slice(4);
      const args = Object.entries(body ?? {});
      const params = args.map(([, v]) => v);
      const call = `public.${ident(fn)}(${args.map(([k], i) => `${ident(k)} => $${i + 1}`).join(", ")})`;
      const { rows } = await run((tx) => tx.query(returnsSet.has(fn) ? `select * from ${call}` : `select ${call} as r`, params));
      return returnsSet.has(fn) ? rows : rows[0].r === "" ? null : rows[0].r;
    }

    const table = path, T = `public.${ident(table)}`, params = [];
    const wantRows = (req.headers.prefer ?? "").includes("return=representation");
    const select = url.searchParams.get("select") ?? "*";
    let sql;
    if (req.method === "GET") {
      sql = `select ${columns(table, select, "t")} from ${T} t${filters(table, url.searchParams, params, "t")}`;
      const order = url.searchParams.get("order");
      if (order) {
        sql += " order by " + order.split(",").map((o) => {
          const [c, ...m] = o.split(".");
          return `t.${ident(c)}${m.includes("desc") ? " desc" : ""}${m.includes("nullslast") ? " nulls last" : m.includes("nullsfirst") ? " nulls first" : ""}`;
        }).join(", ");
      }
      if (url.searchParams.get("limit")) sql += ` limit ${Number(url.searchParams.get("limit"))}`;
    } else {
      let write;
      if (req.method === "POST") {
        const list = Array.isArray(body) ? body : [body];
        const cols = [...new Set(list.flatMap(Object.keys))];
        write = `insert into ${T} (${cols.map(ident)}) values ${list.map((r) => `(${cols.map((c) => (c in r ? param(table, c, r[c], params) : "default"))})`)}`;
      } else if (req.method === "PATCH") {
        write = `update ${T} t set ${Object.keys(body).map((c) => `${ident(c)} = ${param(table, c, body[c], params)}`)}${filters(table, url.searchParams, params, "t")}`;
      } else write = `delete from ${T} t${filters(table, url.searchParams, params, "t")}`;
      // Como no PostgREST, RETURNING só pede as colunas necessárias.
      sql = wantRows ? `with w as (${write} returning *) select ${columns(table, select, "w")} from w` : write;
    }
    const { rows } = await run((tx) => tx.query(sql, params));
    if (req.method !== "GET" && !wantRows) return undefined;
    if (!single) return rows;
    if (rows.length !== 1) throw new HttpError(406, { code: "PGRST116", message: "Cannot coerce the result to a single JSON object", details: `The result contains ${rows.length} rows` });
    return rows[0];
  }

  // ---------------------------------------------------------------- Auth
  const hash = (password, salt = randomUUID()) => `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
  const publicUser = (u) => ({
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.email_confirmed_at,
    user_metadata: u.raw_user_meta_data, app_metadata: { provider: "email" }, identities: [{ id: u.id }], created_at: u.created_at,
  });
  const session = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return {
      access_token: makeJwt({ sub: u.id, role: "authenticated", aud: "authenticated", email: u.email, exp }),
      refresh_token: makeJwt({ refresh: u.id, exp: exp + 30 * 86400 }),
      token_type: "bearer", expires_in: 3600, expires_at: exp, user: publicUser(u),
    };
  };
  const userBy = async (col, v) => (await db.query(`select * from auth.users where ${col} = $1`, [v])).rows[0];
  async function auth(req, url, who, body) {
    const route = url.pathname.slice("/auth/v1/".length);
    if (route === "signup") {
      const email = String(body.email).trim().toLowerCase();
      if (await userBy("email", email)) throw new HttpError(422, { code: "user_already_exists", error_code: "user_already_exists", msg: "User already registered" });
      const first = promoteFirst && !(await db.query("select 1 from public.profiles where role = 'admin'")).rows.length;
      const { rows } = await db.query(
        "insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3) returning *",
        [email, hash(body.password), JSON.stringify(body.data ?? {})]);
      if (first) await db.query("select private.promote_admin($1)", [email]);
      return session(rows[0]);
    }
    if (route === "token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const u = await userBy("id", readJwt(body.refresh_token)?.refresh ?? null);
        if (!u) throw new HttpError(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        return session(u);
      }
      const u = await userBy("email", String(body.email).trim().toLowerCase());
      const ok = u && timingSafeEqual(Buffer.from(u.encrypted_password), Buffer.from(hash(body.password, u.encrypted_password.split(":")[0])));
      if (!ok) throw new HttpError(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
      return session(u);
    }
    if (route === "user") {
      if (!who.id) throw new HttpError(401, { error_code: "bad_jwt", msg: "invalid JWT" });
      if (req.method === "PUT" && body.password) await db.query("update auth.users set encrypted_password = $1 where id = $2", [hash(body.password), who.id]);
      return publicUser(await userBy("id", who.id));
    }
    if (route === "recover") {
      const u = await userBy("email", String(body.email).trim().toLowerCase());
      if (u) {
        const s = session(u);
        const target = url.searchParams.get("redirect_to") ?? "http://localhost:5173/redefinir-senha";
        console.log(`\n[local] Link para redefinir a senha de ${u.email}:\n${target}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer&type=recovery\n`);
      }
      return {};
    }
    if (route === "logout") return undefined;
    throw new HttpError(404, { msg: "rota não implementada no ambiente local" });
  }

  // ---------------------------------------------------------------- Storage
  const onDisk = (bucket, name) => {
    const root = resolve(filesDir), p = resolve(root, bucket, name);
    if (!p.startsWith(root)) throw new HttpError(400, { message: "caminho inválido" });
    return p;
  };
  const deny = (e) => { throw new HttpError(400, { statusCode: "403", error: "Unauthorized", message: e.message }); };
  async function storage(req, url, who, raw) {
    const parts = decodeURIComponent(url.pathname.slice("/storage/v1/object/".length)).split("/");
    if (req.method === "GET") {
      const kind = parts.shift(), bucket = parts.shift(), name = parts.join("/");
      const { rows } = await db.query("select o.mime, b.public from storage.objects o join storage.buckets b on b.id = o.bucket_id where o.bucket_id = $1 and o.name = $2", [bucket, name]);
      const allowed = rows[0] && (kind === "public" ? rows[0].public : readJwt(url.searchParams.get("token"))?.url === `${bucket}/${name}`);
      if (!allowed) throw new HttpError(404, { message: "Object not found" });
      return { file: readFileSync(onDisk(bucket, name)), type: rows[0].mime };
    }
    if (parts[0] === "sign") {
      const bucket = parts[1], name = parts.slice(2).join("/");
      const { rows } = await as(db, who.role, who.id, (tx) => tx.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, name]));
      if (!rows.length) throw new HttpError(400, { message: "Object not found" });
      return { signedURL: `/object/sign/${bucket}/${encodeURI(name)}?token=${makeJwt({ url: `${bucket}/${name}`, exp: Date.now() / 1000 + 3600 })}` };
    }
    const bucket = parts.shift(), name = parts.join("/");
    if (req.method === "DELETE") {
      const { prefixes } = JSON.parse(raw.toString());
      const { rows } = await as(db, who.role, who.id, (tx) => tx.query("delete from storage.objects where bucket_id = $1 and name = any($2) returning name", [bucket, prefixes]));
      for (const r of rows) rmSync(onDisk(bucket, r.name), { force: true });
      return rows;
    }
    let data = raw, mime = req.headers["content-type"] ?? "application/octet-stream";
    if (mime.startsWith("multipart/form-data")) {
      const form = await new Response(raw, { headers: { "content-type": mime } }).formData();
      const file = [...form.values()].find((v) => typeof v !== "string");
      data = Buffer.from(await file.arrayBuffer());
      mime = file.type;
    }
    const b = (await db.query("select * from storage.buckets where id = $1", [bucket])).rows[0];
    if (!b.allowed_mime_types.includes(mime)) throw new HttpError(400, { statusCode: "415", error: "invalid_mime_type", message: `mime type ${mime} is not supported` });
    if (data.length > b.file_size_limit) throw new HttpError(400, { statusCode: "413", message: "The object exceeded the maximum allowed size" });
    await as(db, who.role, who.id, (tx) => tx.query("insert into storage.objects (bucket_id, name, owner_id, mime) values ($1, $2, $3, $4)", [bucket, name, who.id, mime])).catch(deny);
    mkdirSync(dirname(onDisk(bucket, name)), { recursive: true });
    writeFileSync(onDisk(bucket, name), data);
    return { Id: randomUUID(), Key: `${bucket}/${name}`, path: name };
  }

  // ---------------------------------------------------------------- Edge Functions
  const handlers = {};
  process.env.SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  process.env.APP_URL ??= "http://localhost:5173";
  for (const name of ["checkout", "pay-invoice", "update-card", "manage-subscription", "mp-webhook", "send-messages", "check-sites"]) {
    globalThis.Deno = { env: { get: (k) => process.env[k] }, serve: (h) => { handlers[name] = h; } };
    await import(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url));
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const cors = {
      "access-control-allow-origin": "*", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, { ...cors, "content-type": type });
      res.end(body);
    };
    if (req.method === "OPTIONS") return send(200);
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks);

      const fn = url.pathname.match(/^\/functions\/v1\/([\w-]+)$/)?.[1];
      if (fn) {
        if (!handlers[fn]) return send(404, "{}");
        const r = await handlers[fn](new Request(url, { method: req.method, headers: req.headers, body: raw.length ? raw : undefined }));
        return send(r.status, await r.text(), r.headers.get("content-type") ?? undefined);
      }

      const token = (req.headers.authorization ?? "").replace(/^Bearer /i, "");
      const claims = readJwt(token);
      if (!claims && token.split(".").length === 3) throw new HttpError(401, { code: "PGRST303", message: "JWT expired" });
      const who = token === SERVICE_KEY ? { role: "service_role" } : claims?.sub ? { role: "authenticated", id: claims.sub } : { role: "anon" };
      const parse = () => (raw.length ? JSON.parse(raw.toString()) : null);

      let out;
      if (url.pathname.startsWith("/rest/v1/")) out = await rest(req, url, who, parse());
      else if (url.pathname.startsWith("/auth/v1/")) out = await auth(req, url, who, parse());
      else if (url.pathname.startsWith("/storage/v1/object/")) {
        out = await storage(req, url, who, raw);
        if (out.file) return send(200, out.file, out.type);
      } else throw new HttpError(404, { message: "não encontrado" });
      return out === undefined ? send(204) : send(200, JSON.stringify(out));
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, JSON.stringify(e.body));
      if (!e.code) console.error(req.method, url.pathname, e);
      return send(e.code === "42501" ? 403 : 400, JSON.stringify({ code: e.code, message: e.message, details: e.detail ?? null }));
    }
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(port, "127.0.0.1", ok));
  return { db, url: `http://127.0.0.1:${port}`, anonKey: "local-anon-key", close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }).then(() => db.close()) };
}
