-- Amplivo: interessados, depoimentos, cupons, indicação, serviços extras, resultados do site,
-- comentários na prévia, tarefas, contrato e limite de alterações.

-- ---------------------------------------------------------------- colunas novas
alter table public.admin_settings
  add column contract text not null default '' check (char_length(contract) <= 100000),
  -- Identifica o texto exato que o cliente leu; muda sozinho quando o contrato muda.
  add column contract_version text generated always as (md5(contract)) stored,
  add column referral_reward_cents integer check (referral_reward_cents > 0),
  add column referral_discount_percent integer check (referral_discount_percent between 1 and 90);

alter table public.plans add column monthly_requests integer check (monthly_requests between 1 and 1000);

alter table public.clients
  add column referral_code text not null default upper(substr(md5(gen_random_uuid()::text), 1, 8)) unique,
  add column credit_cents integer not null default 0 check (credit_cents >= 0);
grant update (credit_cents) on public.clients to authenticated;

alter table public.invoices
  add column discount_cents integer not null default 0 check (discount_cents >= 0),
  add column credit_cents integer not null default 0 check (credit_cents >= 0);

-- Chave pública do medidor de visitas: só permite somar acessos, nunca ler.
alter table public.projects add column tracking_key uuid not null default gen_random_uuid() unique;

alter table public.project_files drop constraint project_files_kind_check;
alter table public.project_files add constraint project_files_kind_check
  check (kind in ('logo', 'photo', 'material', 'attachment', 'preview'));

-- ---------------------------------------------------------------- tabelas
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (char_length(phone) <= 30),
  company text check (char_length(company) <= 160),
  interest text not null default '' check (char_length(interest) <= 80),
  message text not null default '' check (char_length(message) <= 3000),
  status text not null default 'new' check (status in ('new', 'contacted', 'won', 'lost')),
  notes text not null default '' check (char_length(notes) <= 3000),
  client_id uuid references public.clients (id) on delete set null,
  created_at timestamptz not null default now()
);
create index leads_created_at_idx on public.leads (created_at desc);
create index leads_client_id_idx on public.leads (client_id);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  client_name text not null check (char_length(client_name) between 1 and 120),
  role text not null default '' check (char_length(role) <= 120),
  company text not null default '' check (char_length(company) <= 120),
  quote text not null check (char_length(quote) between 1 and 600),
  photo_path text,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent', 'fixed')),
  value integer not null check (value > 0 and (kind <> 'percent' or value <= 90)),
  duration text not null default 'first' check (duration in ('first', 'always')),
  active boolean not null default true,
  expires_at date,
  max_uses integer check (max_uses > 0),
  created_at timestamptz not null default now()
);
alter table public.subscriptions add column coupon_id uuid references public.coupons (id) on delete restrict;
create index subscriptions_coupon_id_idx on public.subscriptions (coupon_id);

-- Uma indicação por cliente indicado. Só vira crédito quando ele paga pela primeira vez.
create table public.referrals (
  client_id uuid primary key references public.clients (id) on delete cascade,
  referrer_id uuid not null references public.clients (id) on delete cascade,
  reward_cents integer,
  earned_at timestamptz,
  created_at timestamptz not null default now(),
  check (client_id <> referrer_id)
);
create index referrals_referrer_id_idx on public.referrals (referrer_id);

create table public.addons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 600),
  price_cents integer not null check (price_cents >= 100),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create table public.addon_orders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  addon_id uuid references public.addons (id) on delete set null,
  invoice_id uuid not null unique references public.invoices (id) on delete restrict,
  name text not null,
  amount_cents integer not null,
  note text not null default '' check (char_length(note) <= 2000),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'in_progress', 'done', 'cancelled')),
  created_at timestamptz not null default now()
);
create index addon_orders_client_id_idx on public.addon_orders (client_id, created_at desc);
create index addon_orders_addon_id_idx on public.addon_orders (addon_id);

create table public.site_stats (
  project_id uuid not null references public.projects (id) on delete cascade,
  day date not null,
  visits integer not null default 0,
  contacts integer not null default 0,
  primary key (project_id, day)
);
create table public.site_reports (
  project_id uuid not null references public.projects (id) on delete cascade,
  month date not null,
  sent_at timestamptz not null default now(),
  primary key (project_id, month)
);

create table public.preview_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  file_id uuid not null references public.project_files (id) on delete cascade,
  x numeric(5, 2) not null check (x between 0 and 100),
  y numeric(5, 2) not null check (y between 0 and 100),
  body text not null check (char_length(body) between 1 and 2000),
  author_id uuid references public.profiles (id) on delete set null,
  from_admin boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index preview_comments_file_id_idx on public.preview_comments (file_id, created_at);
create index preview_comments_project_id_idx on public.preview_comments (project_id, created_at desc);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  assignee text not null default '' check (char_length(assignee) <= 80),
  due_date date,
  done_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index project_tasks_project_id_idx on public.project_tasks (project_id, sort_order);
create table public.task_templates (
  sort_order integer primary key,
  title text not null check (char_length(title) between 1 and 200)
);
insert into public.task_templates (sort_order, title) values
  (1, 'Conferir o briefing'), (2, 'Definir a estrutura das páginas'), (3, 'Criar o layout'), (4, 'Revisar os textos'),
  (5, 'Montar o site'), (6, 'Testar no celular'), (7, 'Testar formulários e links'), (8, 'Enviar a prévia ao cliente'),
  (9, 'Configurar o domínio'), (10, 'Publicar');

-- Guarda o texto aceito por inteiro: mudar o contrato depois não altera o que já foi aceito.
create table public.contract_acceptances (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete restrict,
  version text not null,
  sha256 text not null,
  body text not null,
  summary text not null,
  signer_name text not null,
  signer_email text not null,
  signer_document text,
  ip text,
  user_agent text,
  accepted_at timestamptz not null default now()
);
create index contract_acceptances_client_id_idx on public.contract_acceptances (client_id, accepted_at desc);
create index contract_acceptances_subscription_id_idx on public.contract_acceptances (subscription_id);

-- ---------------------------------------------------------------- interessados
create function public.submit_lead(p_name text, p_email text, p_phone text default '', p_company text default '',
  p_interest text default '', p_message text default '', p_site text default '') returns void
language plpgsql security definer set search_path = ''
as $$
declare v_email text := lower(trim(coalesce(p_email, '')));
begin
  -- Campo invisível para pessoas: se veio preenchido, é robô.
  if coalesce(p_site, '') <> '' then return; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then raise exception 'Confira o seu e-mail.'; end if;
  if (select count(*) from public.leads where email = v_email and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Já recebemos o seu pedido. Vamos responder em breve.';
  end if;
  if (select count(*) from public.leads where created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Muitos pedidos neste momento. Tente de novo mais tarde.';
  end if;
  insert into public.leads (name, email, phone, company, interest, message)
  values (left(trim(p_name), 120), v_email, nullif(left(trim(coalesce(p_phone, '')), 30), ''), nullif(left(trim(coalesce(p_company, '')), 160), ''),
    left(trim(coalesce(p_interest, '')), 80), left(trim(coalesce(p_message, '')), 3000));
  perform private.notify_admins('lead', 'Novo pedido de orçamento',
    left(trim(p_name), 120) || coalesce(' · ' || nullif(left(trim(p_interest), 80), ''), ''), '/admin/interessados');
end $$;

-- ---------------------------------------------------------------- cupons e indicação
-- Descobre o que um código vale. "recurring" baixa todas as cobranças; "first" só a primeira.
create function private.resolve_code(p_client uuid, p_code text, p_price integer, p_method public.payment_method) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare k public.coupons; st public.admin_settings; r public.clients; d integer;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  select * into k from public.coupons where code = v_code;
  if k.id is not null then
    if not k.active or k.expires_at < private.today() then raise exception 'Este cupom não está mais valendo.'; end if;
    if (select count(*) from public.subscriptions where coupon_id = k.id and started_at is not null) >= k.max_uses then
      raise exception 'Este cupom já atingiu o limite de usos.';
    end if;
    if exists (select 1 from public.subscriptions where client_id = p_client and coupon_id = k.id and started_at is not null) then
      raise exception 'Você já usou este cupom.';
    end if;
    if k.duration = 'first' and p_method = 'card' then raise exception 'Este cupom vale para pagamento por Pix.'; end if;
    d := case k.kind when 'percent' then round(p_price * k.value / 100.0) else k.value end;
    if p_price - d < 100 then raise exception 'Este cupom não vale para este plano.'; end if;
    return jsonb_build_object('code', v_code, 'coupon_id', k.id,
      'recurring', case k.duration when 'always' then d else 0 end, 'first', case k.duration when 'first' then d else 0 end,
      'message', case k.duration when 'always' then 'Desconto em todas as cobranças.' else 'Desconto na primeira cobrança.' end);
  end if;

  select * into st from public.admin_settings;
  select * into r from public.clients where referral_code = v_code;
  if r.id is null or (st.referral_reward_cents is null and st.referral_discount_percent is null)
    or not exists (select 1 from public.subscriptions where client_id = r.id and status in ('active', 'past_due')) then
    raise exception 'Código não encontrado.';
  end if;
  if r.id = p_client then raise exception 'Você não pode usar o seu próprio código.'; end if;
  if exists (select 1 from public.subscriptions where client_id = p_client and started_at is not null) then
    raise exception 'O código de indicação vale só para a primeira assinatura.';
  end if;
  d := case when p_method = 'pix' then round(p_price * coalesce(st.referral_discount_percent, 0) / 100.0) else 0 end;
  if p_price - d < 100 then d := 0; end if;
  return jsonb_build_object('code', v_code, 'referrer_id', r.id, 'recurring', 0, 'first', d,
    'message', case when d > 0 then 'Indicação reconhecida. Desconto na primeira cobrança.'
      when st.referral_discount_percent is not null and p_method = 'card' then 'Indicação reconhecida. O desconto vale para pagamento por Pix.'
      else 'Indicação reconhecida.' end);
end $$;

create function public.check_code(p_code text, p_plan uuid, p_cycle public.billing_cycle, p_method public.payment_method) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_client uuid := private.my_client_id(); v_price integer; r jsonb;
begin
  if v_client is null then raise exception 'Cadastro de cliente não encontrado.'; end if;
  select case p_cycle when 'yearly' then price_yearly_cents else price_monthly_cents end into v_price from public.plans where id = p_plan and active;
  if v_price is null then raise exception 'Escolha um plano antes de aplicar o código.'; end if;
  r := private.resolve_code(v_client, p_code, v_price, p_method);
  return jsonb_build_object('code', r -> 'code', 'message', r -> 'message', 'recurring', r -> 'recurring', 'first', r -> 'first');
end $$;

-- Crédito de indicação: entra quando o indicado paga e sai na próxima fatura que não é de cartão.
create function private.on_subscription_activated() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r public.referrals; v_reward integer;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status <> 'pending') then return new; end if;
  select referral_reward_cents into v_reward from public.admin_settings;
  if v_reward is null then return new; end if;
  update public.referrals set earned_at = now(), reward_cents = v_reward
   where client_id = new.client_id and earned_at is null returning * into r;
  if r.client_id is not null then
    update public.clients set credit_cents = credit_cents + v_reward where id = r.referrer_id;
    perform private.notify_client(r.referrer_id, 'referral', 'Sua indicação virou assinante',
      'Você ganhou ' || private.brl(v_reward) || ' de crédito, descontado na próxima fatura paga por Pix.', '/app/indicar');
  end if;
  return new;
end $$;
create trigger on_subscription_activated after insert or update of status on public.subscriptions
  for each row execute function private.on_subscription_activated();

create or replace function private.create_invoice(p_sub public.subscriptions, p_start date) returns public.invoices
language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; v_plan text; v_credit integer := 0;
begin
  select name into v_plan from public.plans where id = p_sub.plan_id;
  -- No cartão o valor é fixo no gateway, então o crédito espera uma fatura por Pix ou manual.
  if p_sub.status in ('active', 'past_due') and p_sub.gateway_subscription_id is null then
    select least(credit_cents, greatest(p_sub.amount_cents - 100, 0)) into v_credit from public.clients where id = p_sub.client_id for update;
    if v_credit > 0 then update public.clients set credit_cents = credit_cents - v_credit where id = p_sub.client_id; end if;
  end if;
  insert into public.invoices (client_id, subscription_id, description, amount_cents, credit_cents, due_date, period_start, period_end)
  values (p_sub.client_id, p_sub.id,
    'Plano ' || v_plan || case p_sub.cycle when 'yearly' then ' (anual)' else ' (mensal)' end,
    p_sub.amount_cents - v_credit, v_credit, p_start, p_start, private.cycle_end(p_start, p_sub.cycle))
  returning * into i;
  return i;
end $$;

-- ---------------------------------------------------------------- contrato
create function private.record_acceptance(p_client public.clients, p_sub uuid, p_version text, p_summary text, p_ip text, p_agent text) returns void
language plpgsql security definer set search_path = ''
as $$
declare st public.admin_settings;
begin
  select * into st from public.admin_settings;
  if st.contract = '' then return; end if;
  if p_version is null then raise exception 'Para continuar, leia e aceite o contrato.'; end if;
  if p_version <> st.contract_version then raise exception 'O contrato foi atualizado. Recarregue a página e leia a nova versão.'; end if;
  insert into public.contract_acceptances (client_id, subscription_id, version, sha256, body, summary, signer_name, signer_email, signer_document, ip, user_agent)
  values (p_client.id, p_sub, st.contract_version, encode(sha256(convert_to(st.contract, 'UTF8')), 'hex'), st.contract, p_summary,
    p_client.name, p_client.email, p_client.document, left(p_ip, 100), left(p_agent, 400));
end $$;

-- Aceite de quem já é assinante (contratação feita pela equipe ou contrato publicado depois).
create function public.accept_contract(p_version text) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.clients; s public.subscriptions; h jsonb := nullif(current_setting('request.headers', true), '')::jsonb; v_plan text;
begin
  select * into c from public.clients where id = private.my_client_id();
  select * into s from public.subscriptions where client_id = c.id and status not in ('pending', 'cancelled');
  if s.id is null then raise exception 'Não há assinatura em vigor para vincular ao contrato.'; end if;
  select name into v_plan from public.plans where id = s.plan_id;
  perform private.record_acceptance(c, s.id, coalesce(p_version, ''), 'Plano ' || v_plan || ', ' || private.brl(s.amount_cents) ||
    case s.cycle when 'yearly' then ' por ano' else ' por mês' end, split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'user-agent');
  perform private.notify_admins('contract', 'Contrato aceito', c.name || ' aceitou o contrato.', '/admin/clientes/' || c.id);
end $$;

-- ---------------------------------------------------------------- contratação, agora com código e contrato
drop function public.start_checkout(uuid, uuid, public.billing_cycle, public.payment_method);
create function public.start_checkout(p_user uuid, p_plan uuid, p_cycle public.billing_cycle, p_method public.payment_method,
  p_code text default null, p_contract text default null, p_ip text default null, p_agent text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare c public.clients; pl public.plans; s public.subscriptions; i public.invoices; st public.admin_settings;
  v_price integer; v_old text; k jsonb; v_recurring integer := 0; v_first integer := 0;
begin
  select * into c from public.clients where profile_id = p_user for update;
  if c.id is null then raise exception 'Confirme o seu e-mail antes de assinar.'; end if;
  if c.status <> 'active' then raise exception 'Sua conta está suspensa. Fale com o suporte.'; end if;
  select * into st from public.admin_settings;
  if (p_method = 'card' and not st.card_enabled) or (p_method = 'pix' and not st.pix_enabled) or p_method = 'manual' then
    raise exception 'Forma de pagamento indisponível.';
  end if;
  select * into pl from public.plans where id = p_plan and active;
  v_price := case p_cycle when 'yearly' then pl.price_yearly_cents else pl.price_monthly_cents end;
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
    case when v_first > 0 then ', primeira cobrança de ' || private.brl(i.amount_cents) else '' end, p_ip, p_agent);

  return jsonb_build_object('subscription_id', s.id, 'invoice_id', i.id, 'amount_cents', i.amount_cents,
    'cycle', s.cycle, 'plan_name', pl.name, 'email', c.email, 'name', c.name, 'document', c.document, 'replaced_gateway_id', v_old);
end $$;

-- ---------------------------------------------------------------- serviços extras
create function public.order_addon(p_addon uuid, p_note text default '') returns uuid
language plpgsql security definer set search_path = ''
as $$
declare c public.clients; a public.addons; i public.invoices;
begin
  select * into c from public.clients where id = private.my_active_client_id() for update;
  if c.id is null then raise exception 'Sua conta não pode contratar serviços agora. Fale com o suporte.'; end if;
  select * into a from public.addons where id = p_addon and active;
  if a.id is null then raise exception 'Este serviço não está mais disponível.'; end if;
  if (select count(*) from public.addon_orders where client_id = c.id and status = 'awaiting_payment') >= 5 then
    raise exception 'Você tem pedidos aguardando pagamento. Pague ou cancele um deles antes de pedir outro.';
  end if;
  insert into public.invoices (client_id, description, amount_cents, due_date)
  values (c.id, 'Serviço extra: ' || a.name, a.price_cents, private.today() + 3) returning * into i;
  insert into public.addon_orders (client_id, addon_id, invoice_id, name, amount_cents, note)
  values (c.id, a.id, i.id, a.name, a.price_cents, left(trim(coalesce(p_note, '')), 2000));
  perform private.notify_admins('addon', 'Serviço extra pedido',
    c.name || ' pediu "' || a.name || '" (' || private.brl(a.price_cents) || '). Aguarda o pagamento.', '/admin/extras');
  return i.id;
end $$;

create function public.cancel_addon_order(p_order uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_invoice uuid;
begin
  select invoice_id into v_invoice from public.addon_orders
   where id = p_order and (client_id = private.my_client_id() or private.is_admin());
  if v_invoice is null then raise exception 'Pedido não encontrado.'; end if;
  update public.invoices set status = 'void' where id = v_invoice and status in ('open', 'overdue');
  if not found then raise exception 'Este pedido já foi pago ou cancelado.'; end if;
end $$;

create function private.on_invoice_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare o public.addon_orders; v_name text;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'void' and new.credit_cents > 0 then
    update public.clients set credit_cents = credit_cents + new.credit_cents where id = new.client_id;
  end if;
  if new.subscription_id is not null then return new; end if;
  if new.status = 'paid' then
    update public.addon_orders set status = 'paid' where invoice_id = new.id and status = 'awaiting_payment' returning * into o;
    if o.id is not null then
      select name into v_name from public.clients where id = o.client_id;
      perform private.notify_admins('addon', 'Serviço extra pago', '"' || o.name || '" de ' || v_name || ' já pode começar.', '/admin/extras');
    end if;
  elsif new.status in ('void', 'refunded') then
    update public.addon_orders set status = 'cancelled' where invoice_id = new.id;
  end if;
  return new;
end $$;
create trigger on_invoice_status after update of status on public.invoices
  for each row execute function private.on_invoice_status();

create function private.guard_addon_order() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (old.status in ('awaiting_payment', 'cancelled') or new.status in ('awaiting_payment', 'cancelled')) then
    raise exception 'A situação deste pedido muda sozinha com o pagamento.';
  end if;
  return new;
end $$;
create trigger guard_addon_order before update on public.addon_orders
  for each row execute function private.guard_addon_order();

create function private.on_addon_order_progress() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status and new.status in ('in_progress', 'done') then
    perform private.notify_client(new.client_id, 'addon', case new.status when 'done' then 'Serviço concluído' else 'Serviço em andamento' end,
      new.name, '/app/extras');
  end if;
  return new;
end $$;
create trigger on_addon_order_progress after update of status on public.addon_orders
  for each row execute function private.on_addon_order_progress();

-- ---------------------------------------------------------------- resultados do site
create function public.track_event(p_key uuid, p_kind text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_kind is null or p_kind not in ('visit', 'contact') then return; end if;
  insert into public.site_stats (project_id, day, visits, contacts)
  select id, private.today(), (p_kind = 'visit')::integer, (p_kind = 'contact')::integer
    from public.projects where tracking_key = p_key and status = 'published'
  on conflict (project_id, day) do update set
    visits = least(site_stats.visits + excluded.visits, 200000), contacts = least(site_stats.contacts + excluded.contacts, 20000);
end $$;

create function public.site_report(p_project uuid, p_months integer default 12) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', private.today())::date;
begin
  if not (private.owns_project(p_project) or private.is_admin()) then raise exception 'Projeto não encontrado.'; end if;
  return (select jsonb_agg(jsonb_build_object('month', to_char(m.d, 'YYYY-MM'), 'visits', coalesce(s.visits, 0), 'contacts', coalesce(s.contacts, 0)) order by m.d)
    from generate_series(v_month - make_interval(months => least(greatest(p_months, 1), 36) - 1), v_month::timestamp, interval '1 month') m(d)
    left join lateral (select sum(visits) visits, sum(contacts) contacts from public.site_stats
      where project_id = p_project and day >= m.d and day < m.d + interval '1 month') s on true);
end $$;

-- Roda todo dia, mas cada mês fechado é enviado uma vez só.
create function private.send_monthly_reports() returns void
language plpgsql security definer set search_path = ''
as $$
declare r record; v_month date := (date_trunc('month', private.today()) - interval '1 month')::date;
  v_name text := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from v_month)::integer];
begin
  for r in select p.id, p.client_id, sum(s.visits) visits, sum(s.contacts) contacts
      from public.site_stats s join public.projects p on p.id = s.project_id
     where s.day >= v_month and s.day < v_month + interval '1 month' group by p.id, p.client_id loop
    insert into public.site_reports (project_id, month) values (r.id, v_month) on conflict do nothing;
    if found then
      perform private.notify_client(r.client_id, 'report', 'Resultados do seu site em ' || v_name,
        'Visitas: ' || r.visits || E'.\nContatos iniciados pelo site: ' || r.contacts || '.', '/app/resultados');
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- comentários na prévia
create function private.preview_comment_defaults() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.author_id := auth.uid();
  new.from_admin := private.is_admin();
  new.project_id := (select project_id from public.project_files
    where id = new.file_id and kind = 'preview' and (visible_to_client or new.from_admin));
  if new.project_id is null then raise exception 'Imagem da prévia não encontrada.'; end if;
  return new;
end $$;
create trigger preview_comment_defaults before insert on public.preview_comments
  for each row execute function private.preview_comment_defaults();

create function private.on_preview_comment() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare p public.projects;
begin
  -- Quem marca vários pontos seguidos gera um aviso só por hora.
  if exists (select 1 from public.preview_comments where project_id = new.project_id and id <> new.id
    and from_admin = new.from_admin and created_at > now() - interval '1 hour') then return new; end if;
  select * into p from public.projects where id = new.project_id;
  if new.from_admin then
    perform private.notify_client(p.client_id, 'preview_comment', 'Novo comentário na prévia', left(new.body, 300), '/app/previa');
  else
    perform private.notify_admins('preview_comment', 'Comentário na prévia de ' || p.name, left(new.body, 300), '/admin/projetos/' || p.id);
  end if;
  return new;
end $$;
create trigger on_preview_comment after insert on public.preview_comments
  for each row execute function private.on_preview_comment();

-- ---------------------------------------------------------------- tarefas
create function public.save_task_template(p_titles text[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  delete from public.task_templates where true;
  insert into public.task_templates (sort_order, title)
  select n, left(trim(t), 200) from unnest(p_titles) with ordinality x(t, n) where trim(t) <> '';
end $$;

-- ---------------------------------------------------------------- limite de alterações por plano
create function private.request_usage(p_client uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'limit', (select pl.monthly_requests from public.subscriptions s join public.plans pl on pl.id = s.plan_id
       where s.client_id = p_client and s.status <> 'cancelled'),
    'used', (select count(*) from public.change_requests r join public.projects p on p.id = r.project_id
       where p.client_id = p_client and r.status <> 'declined'
         and r.created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')) $$;

create function public.my_request_usage() returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.request_usage(private.my_client_id()) $$;

create function private.enforce_request_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_client uuid; u jsonb;
begin
  select c.id into v_client from public.clients c join public.projects p on p.client_id = c.id where p.id = new.project_id for update of c;
  u := private.request_usage(v_client);
  if (u ->> 'used')::integer >= (u ->> 'limit')::integer then
    raise exception 'Você já usou o limite de alterações do seu plano neste mês (%). O contador zera no dia 1º.', u ->> 'limit';
  end if;
  return new;
end $$;
create trigger enforce_request_limit before insert on public.change_requests
  for each row execute function private.enforce_request_limit();

-- ---------------------------------------------------------------- pendências do painel
create function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.leads where status = 'new'),
    'orders', (select count(*) from public.addon_orders where status = 'paid'),
    'comments', (select count(*) from public.preview_comments where resolved_at is null and not from_admin),
    'late_tasks', (select count(*) from public.project_tasks where done_at is null and due_date < private.today()));
end $$;

-- ---------------------------------------------------------------- permissões
do $$
declare t text;
begin
  foreach t in array array['leads', 'testimonials', 'coupons', 'referrals', 'addons', 'addon_orders', 'site_stats', 'site_reports',
    'preview_comments', 'project_tasks', 'task_templates', 'contract_acceptances'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- Só o admin mexe
  foreach t in array array['testimonials', 'coupons', 'addons', 'project_tasks'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "admin insere" on public.%I for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "admin altera" on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('create policy "admin exclui" on public.%I for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
  foreach t in array array['coupons', 'project_tasks', 'leads', 'task_templates', 'site_stats'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "admin lê" on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

grant select on public.testimonials to anon;
create policy "depoimento publicado é público" on public.testimonials for select to anon using (published);
create policy "depoimento para quem tem conta" on public.testimonials for select to authenticated using (published or (select private.is_admin()));
create policy "serviço ativo ou admin" on public.addons for select to authenticated using (active or (select private.is_admin()));

grant update (status, notes, client_id), delete on public.leads to authenticated;
create policy "admin altera" on public.leads for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.leads for delete to authenticated using ((select private.is_admin()));

grant select on public.referrals, public.addon_orders, public.contract_acceptances to authenticated;
create policy "quem indicou ou admin lê" on public.referrals for select to authenticated
  using (referrer_id = (select private.my_client_id()) or (select private.is_admin()));
create policy "dono ou admin lê" on public.addon_orders for select to authenticated
  using (client_id = (select private.my_client_id()) or (select private.is_admin()));
grant update (status) on public.addon_orders to authenticated;
create policy "admin altera" on public.addon_orders for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "dono ou admin lê" on public.contract_acceptances for select to authenticated
  using (client_id = (select private.my_client_id()) or (select private.is_admin()));

grant select, delete on public.preview_comments to authenticated;
grant insert (file_id, x, y, body), update (resolved_at) on public.preview_comments to authenticated;
create policy "quem vê a imagem vê os comentários" on public.preview_comments for select to authenticated
  using (exists (select 1 from public.project_files f where f.id = file_id));
create policy "dono ou admin comenta" on public.preview_comments for insert to authenticated
  with check ((select private.is_admin()) or private.can_write_project(project_id));
create policy "admin resolve" on public.preview_comments for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin ou autor exclui" on public.preview_comments for delete to authenticated
  using ((select private.is_admin()) or (author_id = (select auth.uid()) and resolved_at is null and private.can_write_project(project_id)));

-- Imagem de prévia só a equipe envia.
drop policy "dono ou admin anexa" on public.project_files;
create policy "dono ou admin anexa" on public.project_files for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and ((select private.is_admin())
    or (visible_to_client and kind <> 'preview' and private.can_write_project(project_id)
      and (change_request_id is null or exists (
        select 1 from public.change_requests r where r.id = change_request_id and r.project_id = project_files.project_id)))));

revoke execute on all functions in schema private from public;
do $$
declare f regprocedure;
begin
  foreach f in array array['public.submit_lead(text,text,text,text,text,text,text)', 'public.track_event(uuid,text)']::regprocedure[] loop
    execute format('revoke execute on function %s from public, service_role', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  foreach f in array array['public.check_code(text,uuid,public.billing_cycle,public.payment_method)', 'public.accept_contract(text)',
    'public.order_addon(uuid,text)', 'public.cancel_addon_order(uuid)', 'public.site_report(uuid,integer)',
    'public.save_task_template(text[])', 'public.my_request_usage()', 'public.admin_inbox()']::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  f := 'public.start_checkout(uuid,uuid,public.billing_cycle,public.payment_method,text,text,text,text)'::regprocedure;
  execute format('revoke execute on function %s from public, anon, authenticated', f);
  execute format('grant execute on function %s to service_role', f);
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('amplivo-resultados', '15 9 * * *', 'select private.send_monthly_reports()');
  end if;
end $$;
