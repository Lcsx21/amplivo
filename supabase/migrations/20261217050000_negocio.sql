-- Domínios com vencimento, monitor dos sites publicados e propostas online.

-- ---------------------------------------------------------------- domínio e monitor
alter table public.projects
  add column domain_expires_on date,
  add column domain_notice_on date,
  add column site_status text check (site_status in ('up', 'down')),
  add column site_checked_at timestamptz,
  add column site_down_since timestamptz,
  add column site_fail_count integer not null default 0,
  add column site_error text check (char_length(site_error) <= 200);
create index projects_domain_expires_idx on public.projects (domain_expires_on) where domain_expires_on is not null;

-- Avisa a equipe 30, 7 e 1 dia antes e no dia. Pode rodar várias vezes no mesmo dia sem repetir.
create function private.domain_reminders() returns void
language plpgsql security definer set search_path = ''
as $$
declare p record; v_days integer;
begin
  for p in
    select pr.id, pr.name, pr.domain, pr.domain_expires_on, c.name as client_name
    from public.projects pr join public.clients c on c.id = pr.client_id
    where pr.domain_expires_on - private.today() in (30, 7, 1, 0) and pr.domain_notice_on is distinct from private.today()
    for update of pr
  loop
    v_days := p.domain_expires_on - private.today();
    perform private.notify_admins('domain',
      case v_days when 0 then 'Domínio vence hoje: ' when 1 then 'Domínio vence amanhã: ' else 'Domínio vence em ' || v_days || ' dias: ' end || coalesce(p.domain, p.name),
      'Site ' || p.name || ', de ' || p.client_name || '. Renove para o site não sair do ar.', '/admin/sites');
    update public.projects set domain_notice_on = private.today() where id = p.id;
  end loop;
end $$;

-- Resultado de cada verificação. Duas falhas seguidas contam como fora do ar, para não alarmar à toa.
create function public.record_site_check(p_project uuid, p_ok boolean, p_detail text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare p public.projects; v_for interval; v_detail text := left(coalesce(nullif(trim(p_detail), ''), 'Sem resposta'), 200);
begin
  select * into p from public.projects where id = p_project for update;
  if p.id is null then return; end if;
  if p_ok then
    if p.site_status = 'down' then
      v_for := now() - p.site_down_since;
      perform private.notify_admins('site', 'Site voltou ao ar: ' || p.name,
        'Ficou fora do ar por cerca de ' || case when v_for < interval '1 hour' then greatest(1, (extract(epoch from v_for) / 60)::integer) || ' min'
          else round(extract(epoch from v_for) / 3600)::integer || ' h' end || '.', '/admin/sites');
    end if;
    update public.projects set site_status = 'up', site_fail_count = 0, site_down_since = null, site_error = null, site_checked_at = now() where id = p.id;
  else
    update public.projects set site_fail_count = site_fail_count + 1, site_checked_at = now(), site_error = v_detail,
      site_down_since = coalesce(site_down_since, now()), site_status = case when site_fail_count + 1 >= 2 then 'down' else site_status end
     where id = p.id;
    if p.site_fail_count + 1 = 2 then
      perform private.notify_admins('site', 'Site fora do ar: ' || p.name, v_detail || '. Endereço: ' || p.published_url, '/admin/sites');
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- propostas
create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  lead_id uuid references public.leads (id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  phone text check (char_length(phone) <= 30),
  title text not null check (char_length(title) between 2 and 120),
  message text not null default '' check (char_length(message) <= 3000),
  plan_id uuid not null references public.plans (id) on delete restrict,
  cycle public.billing_cycle not null,
  price_cents integer not null check (price_cents between 100 and 100000000),
  valid_until date not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'cancelled')),
  sent_at timestamptz,
  viewed_at timestamptz,
  accepted_at timestamptz,
  client_id uuid references public.clients (id) on delete set null,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  created_at timestamptz not null default now()
);
create index proposals_created_idx on public.proposals (created_at desc);
create index proposals_lead_id_idx on public.proposals (lead_id);
create index proposals_plan_id_idx on public.proposals (plan_id);
create index proposals_client_id_idx on public.proposals (client_id);
create index proposals_subscription_id_idx on public.proposals (subscription_id);
alter table public.proposals enable row level security;
revoke all on public.proposals from anon, authenticated;
grant all on public.proposals to service_role;
grant select, insert, update, delete on public.proposals to authenticated;
create policy "admin lê" on public.proposals for select to authenticated using ((select private.is_admin()));
create policy "admin cria" on public.proposals for insert to authenticated with check ((select private.is_admin()));
create policy "admin altera" on public.proposals for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.proposals for delete to authenticated using ((select private.is_admin()));

-- O que a pessoa vê pelo link. A primeira abertura avisa a equipe.
create function public.get_proposal(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare pr public.proposals; pl public.plans;
begin
  if char_length(coalesce(p_token, '')) <> 64 then return null; end if;
  select * into pr from public.proposals where token = p_token;
  if pr.id is null then return null; end if;
  select * into pl from public.plans where id = pr.plan_id;
  if pr.viewed_at is null and not private.is_admin() then
    update public.proposals set viewed_at = now() where id = pr.id;
    perform private.notify_admins('proposal', 'Proposta aberta: ' || pr.name, '"' || pr.title || '" foi aberta agora.', '/admin/propostas');
  end if;
  return jsonb_build_object('title', pr.title, 'name', pr.name, 'message', pr.message, 'plan_id', pl.id, 'plan_name', pl.name,
    'plan_description', pl.description, 'features', to_jsonb(pl.features), 'conditions', pl.conditions,
    'cycle', pr.cycle, 'price_cents', pr.price_cents, 'valid_until', pr.valid_until,
    'state', case when pr.status <> 'open' then pr.status when pr.valid_until < private.today() then 'expired' else 'open' end);
end $$;

create function public.send_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pr public.proposals;
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  select * into pr from public.proposals where id = p_id for update;
  if pr.id is null then raise exception 'Proposta não encontrada.'; end if;
  if pr.status <> 'open' or pr.valid_until < private.today() then raise exception 'Só dá para enviar uma proposta em aberto e dentro da validade.'; end if;
  perform private.enqueue(pr.email, null, 'Proposta: ' || pr.title,
    'Olá, ' || split_part(pr.name, ' ', 1) || '. Preparamos uma proposta para você. Ela vale até ' || to_char(pr.valid_until, 'DD/MM/YYYY') || '.',
    '/proposta/' || pr.token);
  update public.proposals set sent_at = now() where id = pr.id;
end $$;

-- Igual à anterior, mais a proposta: plano, período e preço vêm dela, sem cupom.
drop function public.start_checkout(uuid, uuid, public.billing_cycle, public.payment_method, text, text, text, text);
create function public.start_checkout(p_user uuid, p_plan uuid, p_cycle public.billing_cycle, p_method public.payment_method,
  p_code text default null, p_contract text default null, p_ip text default null, p_agent text default null, p_proposal text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare c public.clients; pl public.plans; s public.subscriptions; i public.invoices; st public.admin_settings; pr public.proposals;
  v_price integer; v_old text; k jsonb; v_recurring integer := 0; v_first integer := 0;
begin
  select * into c from public.clients where profile_id = p_user for update;
  if c.id is null then raise exception 'Confirme o seu e-mail antes de assinar.'; end if;
  if c.status <> 'active' then raise exception 'Sua conta está suspensa. Fale com o suporte.'; end if;
  select * into st from public.admin_settings;
  if (p_method = 'card' and not st.card_enabled) or (p_method = 'pix' and not st.pix_enabled) or p_method = 'manual' then
    raise exception 'Forma de pagamento indisponível.';
  end if;
  if p_proposal is not null then
    select * into pr from public.proposals where token = p_proposal for update;
    if pr.id is null or pr.status = 'cancelled' then raise exception 'Proposta não encontrada.'; end if;
    if pr.status = 'accepted' and pr.client_id is distinct from c.id then raise exception 'Esta proposta já foi aceita.'; end if;
    if pr.status = 'open' and pr.valid_until < private.today() then raise exception 'Esta proposta venceu. Peça uma nova à nossa equipe.'; end if;
    select * into pl from public.plans where id = pr.plan_id;
    p_cycle := pr.cycle;
    v_price := pr.price_cents;
    p_code := null;
  else
    select * into pl from public.plans where id = p_plan and active;
    v_price := case p_cycle when 'yearly' then pl.price_yearly_cents else pl.price_monthly_cents end;
  end if;
  if v_price is null then raise exception 'Este plano não está disponível para contratação online.'; end if;

  select * into s from public.subscriptions where client_id = c.id and status <> 'cancelled' for update;
  if s.id is not null and (s.status <> 'pending' or s.gateway_subscription_id is not null) then
    raise exception 'Você já tem uma assinatura. Para trocar de plano, fale com o suporte.';
  end if;
  v_old := s.gateway_pending_id;

  delete from public.referrals where client_id = c.id and earned_at is null;
  if trim(coalesce(p_code, '')) <> '' then
    k := private.resolve_code(c.id, p_code, v_price, p_method);
    v_recurring := (k ->> 'recurring')::integer;
    v_first := (k ->> 'first')::integer;
    if k ? 'referrer_id' then
      insert into public.referrals (client_id, referrer_id) values (c.id, (k ->> 'referrer_id')::uuid);
    end if;
  end if;

  if s.id is null then
    insert into public.subscriptions (client_id, plan_id, cycle, method, list_price_cents, discount_cents, coupon_id)
    values (c.id, pl.id, p_cycle, p_method, v_price, v_recurring, (k ->> 'coupon_id')::uuid) returning * into s;
  else
    update public.invoices set status = 'void' where subscription_id = s.id and status in ('open', 'overdue');
    update public.subscriptions set plan_id = pl.id, cycle = p_cycle, method = p_method, list_price_cents = v_price,
      discount_cents = v_recurring, coupon_id = (k ->> 'coupon_id')::uuid, gateway_pending_id = null
     where id = s.id returning * into s;
  end if;
  i := private.create_invoice(s, private.today());
  if v_first > 0 then
    update public.invoices set amount_cents = amount_cents - v_first, discount_cents = v_first where id = i.id returning * into i;
  end if;
  perform private.record_acceptance(c, s.id, p_contract, 'Plano ' || pl.name || ', ' || private.brl(s.amount_cents) ||
    case s.cycle when 'yearly' then ' por ano' else ' por mês' end ||
    case when v_first > 0 then ', primeira cobrança de ' || private.brl(i.amount_cents) else '' end ||
    case when pr.id is not null then ', conforme a proposta "' || pr.title || '"' else '' end, p_ip, p_agent);
  if pr.id is not null then
    if pr.status = 'open' then
      perform private.notify_admins('proposal', 'Proposta aceita: ' || pr.name,
        c.name || ' aceitou "' || pr.title || '" e está pagando (' || private.brl(v_price) || ').', '/admin/propostas');
    end if;
    update public.proposals set status = 'accepted', accepted_at = coalesce(accepted_at, now()), client_id = c.id, subscription_id = s.id where id = pr.id;
  end if;

  return jsonb_build_object('subscription_id', s.id, 'invoice_id', i.id, 'amount_cents', i.amount_cents,
    'cycle', s.cycle, 'plan_name', pl.name, 'email', c.email, 'name', c.name, 'document', c.document, 'replaced_gateway_id', v_old);
end $$;

-- ---------------------------------------------------------------- painel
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
    'late_tasks', (select count(*) from public.project_tasks where done_at is null and due_date < private.today()),
    'sites_down', (select count(*) from public.projects where status = 'published' and site_status = 'down'),
    'domains', (select count(*) from public.projects where domain_expires_on <= private.today() + 30));
end $$;

-- ---------------------------------------------------------------- permissões e rotinas
do $$
declare f regprocedure;
begin
  f := 'public.get_proposal(text)'::regprocedure;
  execute format('revoke execute on function %s from public, service_role', f);
  execute format('grant execute on function %s to anon, authenticated', f);
  f := 'public.send_proposal(uuid)'::regprocedure;
  execute format('revoke execute on function %s from public, anon, service_role', f);
  execute format('grant execute on function %s to authenticated', f);
  foreach f in array array['public.record_site_check(uuid,boolean,text)',
    'public.start_checkout(uuid,uuid,public.billing_cycle,public.payment_method,text,text,text,text,text)']::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke execute on function private.domain_reminders() from public;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('amplivo-dominios', '30 9 * * *', 'select private.domain_reminders()');
  end if;
end $$;
