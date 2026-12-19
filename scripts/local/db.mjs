// Postgres local (PGlite) com o mínimo do Supabase que as migrations esperam.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SHIM = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; create schema storage;
grant usage on schema auth, storage to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, encrypted_password text,
  email_confirmed_at timestamptz, raw_user_meta_data jsonb not null default '{}', created_at timestamptz not null default now());
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text not null,
  owner_id text, mime text, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
`;

export async function openDb(dir) {
  // Datas como texto (AAAA-MM-DD), igual à API real.
  const db = new PGlite({ dataDir: dir, parsers: { 1082: (v) => v } });
  const { rows } = await db.query("select to_regclass('public.admin_settings') as t");
  const fresh = !rows[0].t;
  if (fresh) await db.exec(SHIM);
  await db.exec("create table if not exists auth.applied_migrations (name text primary key)");
  const base = new URL("../../supabase/migrations/", import.meta.url);
  const files = readdirSync(base).sort();
  const done = new Set((await db.query("select name from auth.applied_migrations")).rows.map((r) => r.name));
  // Bancos criados antes deste controle já tinham as três primeiras.
  if (!fresh && !done.size) for (const f of files.slice(0, 3)) {
    await db.query("insert into auth.applied_migrations values ($1)", [f]);
    done.add(f);
  }
  for (const f of files.filter((f) => !done.has(f))) {
    try {
      await db.transaction(async (tx) => {
        await tx.exec(readFileSync(new URL(f, base), "utf8"));
        await tx.query("insert into auth.applied_migrations values ($1)", [f]);
      });
    } catch (e) {
      throw new Error(`${f}: ${e.message}`);
    }
  }
  return db;
}

/** Executa como um papel do Supabase, com RLS valendo. */
export const as = (db, role, userId, run) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(userId ? { sub: userId, role } : { role })]);
    await tx.exec(`set local role ${role}`);
    return run(tx);
  });
