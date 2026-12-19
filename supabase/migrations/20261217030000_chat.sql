-- Atendimento ao vivo. Cliente logado é reconhecido pela conta; visitante, por uma chave que só o navegador dele guarda.
alter table public.admin_settings
  add column chat_enabled boolean not null default true,
  add column chat_hours text not null default '' check (char_length(chat_hours) <= 80);

create table public.live_chats (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique,
  client_id uuid references public.clients (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email text not null,
  page text not null default '' check (char_length(page) <= 200),
  status text not null default 'open' check (status in ('open', 'closed')),
  last_message_at timestamptz not null default now(),
  last_from_admin boolean not null default false,
  visitor_online_at timestamptz not null default now(),
  visitor_read_at timestamptz not null default now(),
  visitor_typing_at timestamptz,
  admin_read_at timestamptz,
  admin_typing_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((client_id is null) <> (token_hash is null))
);
create index live_chats_recent_idx on public.live_chats (last_message_at desc);
create index live_chats_client_id_idx on public.live_chats (client_id, created_at desc);

create table public.live_messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.live_chats (id) on delete cascade,
  from_admin boolean not null default false,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index live_messages_chat_id_idx on public.live_messages (chat_id, id);
create index live_messages_author_id_idx on public.live_messages (author_id);

-- Quem da equipe está disponível. Sem sinal há dois minutos e meio, conta como ausente.
create table public.live_presence (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  available boolean not null default false,
  seen_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- internas
create function private.chat_online() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.live_presence where available and seen_at > now() - interval '150 seconds') $$;

create function private.find_chat(p_token text) returns public.live_chats
language plpgsql stable security definer set search_path = ''
as $$
declare c public.live_chats; v_client uuid := private.my_client_id();
begin
  if v_client is not null then
    select * into c from public.live_chats where client_id = v_client order by created_at desc limit 1;
  elsif char_length(coalesce(p_token, '')) = 64 then
    select * into c from public.live_chats where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  end if;
  return c;
end $$;

create function private.chat_visitor_message(c public.live_chats, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_body text := trim(coalesce(p_body, '')); v_new boolean; a record;
begin
  if v_body = '' then raise exception 'Escreva a sua mensagem.'; end if;
  if char_length(v_body) > 2000 then raise exception 'A mensagem pode ter até 2.000 letras.'; end if;
  if (select count(*) from public.live_messages where chat_id = c.id and not from_admin and created_at > now() - interval '1 minute') >= 15
    or (select count(*) from public.live_messages where chat_id = c.id and not from_admin and created_at > now() - interval '1 day') >= 300 then
    raise exception 'Muitas mensagens seguidas. Aguarde um pouco.';
  end if;
  v_new := not exists (select 1 from public.live_messages where chat_id = c.id);
  insert into public.live_messages (chat_id, body) values (c.id, v_body);
  update public.live_chats set status = 'open', last_message_at = now(), last_from_admin = false, visitor_typing_at = null,
    visitor_online_at = now(), visitor_read_at = now() where id = c.id;
  -- Avisa no começo e quando o visitante responde depois da equipe. Com alguém atendendo, só o aviso no painel.
  if v_new or c.status = 'closed' or (c.last_from_admin and not private.chat_online()) then
    if private.chat_online() then
      for a in select id from public.profiles where role = 'admin' loop
        insert into public.notifications (user_id, type, title, body, link)
        values (a.id, 'live_chat', 'Conversa ao vivo: ' || c.name, left(v_body, 160), '/admin/ao-vivo?conversa=' || c.id);
      end loop;
    else
      perform private.notify_admins('live_chat', 'Conversa ao vivo: ' || c.name, left(v_body, 160), '/admin/ao-vivo?conversa=' || c.id);
    end if;
  end if;
end $$;

-- Respostas que a pessoa não viu porque saiu do site seguem por e-mail, uma vez até ela voltar.
create function private.chat_follow_up() returns void
language plpgsql security definer set search_path = ''
as $$
declare c record; v_body text;
begin
  for c in select * from public.live_chats
    where last_from_admin and last_message_at > visitor_online_at and visitor_online_at < now() - interval '90 seconds'
      and (emailed_at is null or emailed_at < visitor_online_at)
    for update skip locked
  loop
    select left(string_agg(body, E'\n\n' order by id), 4000) into v_body
    from public.live_messages where chat_id = c.id and from_admin and created_at > c.visitor_online_at;
    if c.client_id is not null then
      perform private.notify_client(c.client_id, 'live_chat', 'Respondemos a sua conversa', v_body, '/app/suporte?conversa=1');
    else
      perform private.enqueue(c.email, null, 'Respondemos a sua conversa', v_body, '/?conversa=1');
    end if;
    update public.live_chats set emailed_at = now() where id = c.id;
  end loop;
end $$;

-- ---------------------------------------------------------------- visitante e cliente
create function public.chat_status() returns boolean
language sql stable security definer set search_path = ''
as $$ select private.chat_online() $$;

-- Devolve a chave do visitante, ou nulo para quem tem conta.
create function public.chat_start(p_body text, p_name text default '', p_email text default '', p_page text default '', p_site text default '') returns text
language plpgsql security definer set search_path = ''
as $$
declare c public.live_chats; cl public.clients; v_token text; v_email text := lower(trim(coalesce(p_email, '')));
begin
  if coalesce(p_site, '') <> '' then raise exception 'Não foi possível abrir a conversa.'; end if;
  if not (select chat_enabled from public.admin_settings) then raise exception 'O atendimento ao vivo está desligado.'; end if;
  if private.is_admin() then raise exception 'Você já é da equipe. Atenda pelo painel.'; end if;
  select * into cl from public.clients where id = private.my_client_id();
  if cl.id is not null then
    c := private.find_chat(null);
    if c.id is null then
      insert into public.live_chats (client_id, name, email, page) values (cl.id, left(cl.name, 120), cl.email, left(coalesce(p_page, ''), 200)) returning * into c;
    end if;
  else
    if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then raise exception 'Confira o seu e-mail.'; end if;
    if (select count(*) from public.live_chats where email = v_email and token_hash is not null and created_at > now() - interval '1 day') >= 5
      or (select count(*) from public.live_chats where token_hash is not null and created_at > now() - interval '1 hour') >= 60 then
      raise exception 'Muitas conversas abertas agora. Tente de novo mais tarde.';
    end if;
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.live_chats (token_hash, name, email, page)
    values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), left(trim(p_name), 120), v_email, left(coalesce(p_page, ''), 200)) returning * into c;
  end if;
  perform private.chat_visitor_message(c, p_body);
  return v_token;
end $$;

create function public.chat_send(p_body text, p_token text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.live_chats := private.find_chat(p_token);
begin
  if c.id is null then raise exception 'Conversa não encontrada.'; end if;
  perform private.chat_visitor_message(c, p_body);
end $$;

-- Novidades da conversa. p_open: a janela está aberta, então a pessoa está lendo. Nulo: não há conversa.
create function public.chat_pull(p_token text default null, p_after bigint default 0, p_open boolean default false, p_typing boolean default false) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare c public.live_chats := private.find_chat(p_token);
begin
  if c.id is null then return null; end if;
  update public.live_chats set visitor_online_at = now(), visitor_read_at = case when p_open then now() else visitor_read_at end,
    visitor_typing_at = case when p_typing then now() else null end where id = c.id;
  return jsonb_build_object('online', private.chat_online(), 'status', c.status,
    'typing', coalesce(c.admin_typing_at > now() - interval '6 seconds', false),
    'read_at', c.admin_read_at,
    'unread', (select count(*) from public.live_messages where chat_id = c.id and from_admin and created_at > c.visitor_read_at),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_admin', m.from_admin, 'body', m.body, 'created_at', m.created_at) order by m.id)
      from (select * from public.live_messages where chat_id = c.id and id > coalesce(p_after, 0) order by id desc limit 200) m), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- equipe
create function public.admin_chat_presence(p_available boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  insert into public.live_presence (profile_id, available) values (auth.uid(), p_available)
  on conflict (profile_id) do update set available = excluded.available, seen_at = now();
  perform private.chat_follow_up();
end $$;

create function public.admin_chat_touch(p_chat uuid, p_typing boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  update public.live_chats set admin_read_at = now(), admin_typing_at = case when p_typing then now() else null end where id = p_chat;
end $$;

create function public.admin_chat_send(p_chat uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.live_chats; v_body text := trim(coalesce(p_body, ''));
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  select * into c from public.live_chats where id = p_chat for update;
  if c.id is null then raise exception 'Conversa não encontrada.'; end if;
  if v_body = '' then raise exception 'Escreva a sua mensagem.'; end if;
  if char_length(v_body) > 2000 then raise exception 'A mensagem pode ter até 2.000 letras.'; end if;
  insert into public.live_messages (chat_id, from_admin, author_id, body) values (c.id, true, auth.uid(), v_body);
  update public.live_chats set status = 'open', last_message_at = now(), last_from_admin = true, admin_read_at = now(), admin_typing_at = null where id = c.id;
  perform private.chat_follow_up();
end $$;

create or replace function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.leads where status = 'new'),
    'orders', (select count(*) from public.addon_orders where status = 'paid'),
    'comments', (select count(*) from public.preview_comments where resolved_at is null and not from_admin),
    'chats', (select count(*) from public.live_chats where status = 'open' and not last_from_admin),
    'late_tasks', (select count(*) from public.project_tasks where done_at is null and due_date < private.today()));
end $$;

-- ---------------------------------------------------------------- permissões
do $$
declare t text; f text;
begin
  foreach t in array array['live_chats', 'live_messages', 'live_presence'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy "admin lê" on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
  foreach f in array array['public.chat_status()', 'public.chat_start(text, text, text, text, text)', 'public.chat_send(text, text)', 'public.chat_pull(text, bigint, boolean, boolean)'] loop
    execute format('revoke execute on function %s from public, service_role', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  foreach f in array array['public.admin_chat_presence(boolean)', 'public.admin_chat_touch(uuid, boolean)', 'public.admin_chat_send(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function private.chat_follow_up(), private.chat_online(), private.find_chat(text), private.chat_visitor_message(public.live_chats, text) from public;
-- A chave do visitante não sai do banco, nem como resumo.
grant select (id, client_id, name, email, page, status, last_message_at, last_from_admin, visitor_online_at, visitor_read_at, visitor_typing_at, admin_read_at, created_at)
  on public.live_chats to authenticated;
grant select on public.live_messages, public.live_presence to authenticated;
grant update (status), delete on public.live_chats to authenticated;
create policy "admin altera" on public.live_chats for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.live_chats for delete to authenticated using ((select private.is_admin()));

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('amplivo-conversas', '*/5 * * * *', 'select private.chat_follow_up()');
  end if;
end $$;
