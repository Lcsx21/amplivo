-- Amplivo: regras de negócio. Funções internas ficam em "private", fora da API.

-- ---------------------------------------------------------------- quem é quem
create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin') $$;

create function private.my_client_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.clients where profile_id = (select auth.uid()) $$;

-- Clientes suspensos continuam lendo os próprios dados, mas não gravam nada.
create function private.my_active_client_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.clients where profile_id = (select auth.uid()) and status = 'active' $$;

create function private.owns_project(p_project uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.projects where id = p_project and client_id = private.my_client_id()) $$;

create function private.can_write_project(p_project uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.projects where id = p_project and client_id = private.my_active_client_id()) $$;

create function private.cycle_end(p_start date, p_cycle public.billing_cycle) returns date
language sql immutable set search_path = ''
as $$ select (p_start + case p_cycle when 'yearly' then interval '1 year' else interval '1 month' end)::date $$;

create function private.brl(p_cents integer) returns text
language sql immutable set search_path = ''
as $$ select 'R$ ' || translate(to_char(p_cents / 100.0, 'FM999,999,990.00'), '.,', ',.') $$;

-- ---------------------------------------------------------------- avisos
create function private.enqueue(p_email text, p_phone text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = ''
as $$
declare s public.admin_settings;
begin
  select * into s from public.admin_settings;
  if s.email_enabled and p_email is not null then
    insert into public.message_queue (channel, recipient, subject, body, link)
    values ('email', p_email, p_title, p_body, p_link);
  end if;
  if s.whatsapp_enabled and coalesce(p_phone, '') <> '' then
    insert into public.message_queue (channel, recipient, subject, body, link)
    values ('whatsapp', p_phone, p_title, p_body, p_link);
  end if;
end $$;

create function private.notify_client(p_client uuid, p_type text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.clients;
begin
  select * into c from public.clients where id = p_client;
  if c.profile_id is not null then
    insert into public.notifications (user_id, type, title, body, link)
    values (c.profile_id, p_type, p_title, p_body, p_link);
  end if;
  perform private.enqueue(c.email, c.phone, p_title, p_body, p_link);
end $$;

create function private.notify_admins(p_type text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = ''
as $$
declare a record;
begin
  for a in select id, email, phone from public.profiles where role = 'admin' loop
    insert into public.notifications (user_id, type, title, body, link)
    values (a.id, p_type, p_title, p_body, p_link);
    perform private.enqueue(a.email, a.phone, p_title, p_body, p_link);
  end loop;
end $$;

-- ---------------------------------------------------------------- cadastro
-- O cadastro de cliente só nasce (ou é vinculado a um já criado pelo admin)
-- depois do e-mail confirmado, para ninguém assumir o cadastro de outra pessoa.
create function private.provision_client(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare p public.profiles; v_client uuid; v_platform text;
begin
  select * into p from public.profiles where id = p_user;
  if p.role = 'admin' or exists (select 1 from public.clients where profile_id = p_user) then return; end if;

  update public.clients set profile_id = p_user
   where lower(email) = lower(p.email) and profile_id is null
  returning id into v_client;

  if v_client is null then
    insert into public.clients (profile_id, name, email, phone)
    values (p_user, coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)), p.email, p.phone)
    returning id into v_client;
    perform private.notify_admins('client_new', 'Novo cadastro', p.email || ' criou uma conta.', '/admin/clientes/' || v_client);
  end if;

  select platform_name into v_platform from public.admin_settings;
  perform private.notify_client(v_client, 'welcome', 'Boas-vindas à ' || v_platform,
    'Sua conta está pronta. Acompanhe por aqui o seu plano, o briefing e cada etapa do seu site.', '/app');
end $$;

create function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    nullif(left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 30), ''));
  if new.email_confirmed_at is not null then perform private.provision_client(new.id); end if;
  return new;
end $$;

create function private.on_auth_user_updated() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
    update public.clients set email = new.email where profile_id = new.id;
  end if;
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform private.provision_client(new.id);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.on_auth_user_created();
create trigger on_auth_user_updated after update of email, email_confirmed_at on auth.users
  for each row execute function private.on_auth_user_updated();

-- Rodar uma vez no SQL Editor: select private.promote_admin('voce@exemplo.com');
create function private.promote_admin(p_email text) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  update public.profiles set role = 'admin' where lower(email) = lower(p_email) returning id into v_id;
  if v_id is null then raise exception 'Nenhuma conta encontrada com o e-mail %', p_email; end if;
  delete from public.clients c where c.profile_id = v_id
    and not exists (select 1 from public.subscriptions s where s.client_id = c.id)
    and not exists (select 1 from public.projects j where j.client_id = c.id);
  return p_email || ' agora é administrador.';
end $$;

-- ---------------------------------------------------------------- assinaturas
-- Assinaturas ligadas ao gateway só mudam pelas funções que também avisam o gateway.
create function private.guard_gateway_subscription() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and old.gateway_subscription_id is not null and (
       new.status is distinct from old.status
    or new.cycle is distinct from old.cycle
    or new.list_price_cents is distinct from old.list_price_cents
    or new.discount_cents is distinct from old.discount_cents)
  then
    raise exception 'Esta assinatura é cobrada pelo Mercado Pago e precisa ser alterada em conjunto com ele.';
  end if;
  return new;
end $$;
create trigger guard_gateway before update on public.subscriptions
  for each row execute function private.guard_gateway_subscription();

create function private.subscription_defaults() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'active' and new.started_at is null then new.started_at := now(); end if;
  if new.status = 'cancelled' and new.cancelled_at is null then new.cancelled_at := now(); end if;
  return new;
end $$;
create trigger subscription_defaults before insert or update on public.subscriptions
  for each row execute function private.subscription_defaults();

create function private.on_subscription_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare c public.clients; v_plan text; v_first boolean;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  select * into c from public.clients where id = new.client_id;
  select name into v_plan from public.plans where id = new.plan_id;
  v_first := new.status = 'active' and (tg_op = 'INSERT' or old.status = 'pending');

  if v_first then
    perform private.notify_admins('subscription_new', 'Nova assinatura',
      c.name || ' assinou o plano ' || v_plan || '.', '/admin/clientes/' || c.id);
    perform private.notify_client(c.id, 'subscription_active', 'Assinatura confirmada',
      'Seu plano ' || v_plan || ' está ativo. O próximo passo é preencher o briefing.', '/app/briefing');
    if not exists (select 1 from public.projects where subscription_id = new.id) then
      insert into public.projects (client_id, subscription_id, name)
      values (c.id, new.id, 'Site de ' || coalesce(nullif(c.company, ''), c.name));
    end if;
  elsif new.status = 'cancelled' then
    update public.invoices set status = 'void' where subscription_id = new.id and status in ('open', 'overdue');
    if tg_op = 'UPDATE' and old.status <> 'pending' then
      perform private.notify_client(c.id, 'subscription_cancelled', 'Assinatura cancelada',
        'Sua assinatura do plano ' || v_plan || ' foi cancelada.', '/app/financeiro');
      perform private.notify_admins('subscription_cancelled', 'Assinatura cancelada',
        c.name || ' não tem mais assinatura ativa.', '/admin/clientes/' || c.id);
    end if;
  elsif new.status = 'suspended' then
    perform private.notify_client(c.id, 'subscription_suspended', 'Assinatura suspensa',
      'Sua assinatura está suspensa. Fale com o suporte para regularizar.', '/app/suporte');
  elsif new.status = 'past_due' then
    perform private.notify_admins('subscription_past_due', 'Assinatura inadimplente',
      c.name || ' está com pagamento em atraso.', '/admin/clientes/' || c.id);
  end if;
  return new;
end $$;
create trigger on_subscription_change after insert or update of status on public.subscriptions
  for each row execute function private.on_subscription_change();

-- ---------------------------------------------------------------- projetos
create function private.project_defaults() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  -- Voltou para ajustes: a aprovação anterior deixa de valer.
  if new.status not in ('awaiting_approval', 'published') then new.approved_at := null; end if;
  return new;
end $$;
create trigger project_defaults before insert or update on public.projects
  for each row execute function private.project_defaults();

create function private.on_project_created() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.project_briefings (project_id, contact_name, company, whatsapp, email)
  select new.id, c.name, coalesce(c.company, ''), coalesce(c.phone, ''), c.email
    from public.clients c where c.id = new.client_id;
  insert into public.project_updates (project_id, title, body)
  values (new.id, 'Projeto criado', 'Preencha o briefing para começarmos o desenvolvimento.');
  return new;
end $$;
create trigger on_project_created after insert on public.projects
  for each row execute function private.on_project_created();

create function private.status_label(p public.project_status) returns text
language sql immutable set search_path = ''
as $$ select case p
  when 'awaiting_briefing' then 'Aguardando briefing'
  when 'briefing_received' then 'Briefing recebido'
  when 'in_development' then 'Em desenvolvimento'
  when 'in_review' then 'Em revisão'
  when 'awaiting_approval' then 'Aguardando aprovação'
  when 'published' then 'Publicado' end $$;

create function private.on_project_status_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_body text;
begin
  if new.status is not distinct from old.status then return new; end if;
  v_body := case new.status
    when 'awaiting_approval' then 'A prévia do seu site está pronta. Confira e aprove para publicarmos.'
    when 'published' then 'Seu site está no ar: ' || new.published_url
    else 'Seu projeto avançou para a etapa "' || private.status_label(new.status) || '".' end;
  insert into public.project_updates (project_id, author_id, title, body)
  values (new.id, (select id from public.profiles where id = auth.uid()), private.status_label(new.status), v_body);
  perform private.notify_client(new.client_id, 'project_status', private.status_label(new.status), v_body, '/app/projeto');
  return new;
end $$;
create trigger on_project_status_change after update of status on public.projects
  for each row execute function private.on_project_status_change();

create function public.submit_briefing(p_project uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare b public.project_briefings;
begin
  if not private.can_write_project(p_project) then raise exception 'Projeto não encontrado.'; end if;
  select * into b from public.project_briefings where project_id = p_project for update;
  if b.status = 'submitted' then raise exception 'Este briefing já foi enviado.'; end if;
  if '' in (trim(b.contact_name), trim(b.company), trim(b.segment), trim(b.about), trim(b.offerings),
            trim(b.visual_style), trim(b.whatsapp), trim(b.email)) then
    raise exception 'Preencha todos os campos obrigatórios antes de enviar.';
  end if;
  update public.project_briefings set status = 'submitted', submitted_at = now() where project_id = p_project;
  update public.projects set status = 'briefing_received' where id = p_project and status = 'awaiting_briefing';
  perform private.notify_admins('briefing', 'Briefing enviado', b.company || ' enviou o briefing.', '/admin/projetos/' || p_project);
end $$;

create function public.approve_project(p_project uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pr public.projects;
begin
  if not private.can_write_project(p_project) then raise exception 'Projeto não encontrado.'; end if;
  update public.projects set approved_at = now()
   where id = p_project and status = 'awaiting_approval' and approved_at is null returning * into pr;
  if pr.id is null then raise exception 'Este projeto não está aguardando aprovação.'; end if;
  insert into public.project_updates (project_id, author_id, title, body)
  values (pr.id, auth.uid(), 'Site aprovado', 'A prévia foi aprovada. O próximo passo é a publicação.');
  perform private.notify_admins('project_approved', 'Projeto aprovado', pr.name || ' foi aprovado e pode ser publicado.', '/admin/projetos/' || pr.id);
end $$;

-- Atualização manual do admin para o cliente, com aviso.
create function public.post_project_update(p_project uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_client uuid;
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  select client_id into v_client from public.projects where id = p_project;
  if v_client is null then raise exception 'Projeto não encontrado.'; end if;
  insert into public.project_updates (project_id, author_id, title, body) values (p_project, auth.uid(), trim(p_title), trim(p_body));
  perform private.notify_client(v_client, 'project_update', trim(p_title), trim(p_body), '/app/projeto');
end $$;

-- ---------------------------------------------------------------- alterações e suporte
create function private.on_change_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare pr public.projects; v_label text;
begin
  select * into pr from public.projects where id = new.project_id;
  if tg_op = 'INSERT' then
    perform private.notify_admins('change_request', 'Nova solicitação de alteração', pr.name || ': ' || new.title, '/admin/solicitacoes');
  elsif new.status is distinct from old.status or new.admin_response is distinct from old.admin_response then
    v_label := case new.status when 'open' then 'recebida' when 'in_progress' then 'em andamento'
      when 'done' then 'concluída' else 'não atendida' end;
    perform private.notify_client(pr.client_id, 'change_request', 'Solicitação ' || v_label,
      new.title || coalesce(E'\n' || nullif(new.admin_response, ''), ''), '/app/alteracoes');
  end if;
  return new;
end $$;
create trigger on_change_request after insert or update on public.change_requests
  for each row execute function private.on_change_request();

create function private.change_request_defaults() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.resolved_at := case when new.status in ('done', 'declined') then coalesce(old.resolved_at, now()) end;
  return new;
end $$;
create trigger change_request_defaults before update on public.change_requests
  for each row execute function private.change_request_defaults();

create function private.message_author() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Autor e papel vêm da sessão, nunca do que o navegador mandou.
  new.author_id := auth.uid();
  new.from_admin := private.is_admin();
  return new;
end $$;
create trigger message_author before insert on public.support_messages
  for each row execute function private.message_author();

create function private.on_support_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare t public.support_tickets; v_name text;
begin
  update public.support_tickets
     set status = (case when new.from_admin then 'answered' else 'open' end)::public.ticket_status, last_message_at = now()
   where id = new.ticket_id returning * into t;
  if new.from_admin then
    perform private.notify_client(t.client_id, 'support', 'Resposta do suporte: ' || t.subject, left(new.body, 300), '/app/suporte/' || t.id);
  else
    select name into v_name from public.clients where id = t.client_id;
    perform private.notify_admins('support', 'Mensagem de ' || v_name, t.subject, '/admin/suporte/' || t.id);
  end if;
  return new;
end $$;
create trigger on_support_message after insert on public.support_messages
  for each row execute function private.on_support_message();

create function public.open_ticket(p_subject text, p_category public.ticket_category, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_client uuid := private.my_client_id();
begin
  -- Cliente suspenso também pode falar com o suporte, para regularizar a conta.
  if v_client is null then raise exception 'Cadastro de cliente não encontrado.'; end if;
  insert into public.support_tickets (client_id, subject, category) values (v_client, trim(p_subject), p_category) returning id into v_id;
  insert into public.support_messages (ticket_id, body) values (v_id, trim(p_body));
  return v_id;
end $$;

-- ---------------------------------------------------------------- conta do cliente
create function public.update_my_account(p_name text, p_phone text, p_company text, p_document text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sessão expirada.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Informe o seu nome.'; end if;
  update public.profiles set full_name = trim(p_name), phone = nullif(trim(p_phone), '') where id = auth.uid();
  update public.clients set name = trim(p_name), phone = nullif(trim(p_phone), ''),
    company = nullif(trim(p_company), ''), document = nullif(trim(p_document), '') where profile_id = auth.uid();
end $$;

create function public.request_cancellation(p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare s public.subscriptions; v_name text;
begin
  update public.subscriptions set cancel_requested_at = now(), cancel_reason = nullif(trim(p_reason), '')
   where client_id = private.my_client_id() and status <> 'cancelled' and cancel_requested_at is null returning * into s;
  if s.id is null then raise exception 'Não há assinatura para cancelar ou o pedido já foi enviado.'; end if;
  select name into v_name from public.clients where id = s.client_id;
  perform private.notify_admins('cancel_request', 'Pedido de cancelamento', v_name || ' pediu o cancelamento da assinatura.', '/admin/assinaturas');
end $$;

-- ---------------------------------------------------------------- cobrança
-- subscriptions.next_billing_at = início do próximo período que ainda não virou fatura.
create function private.create_invoice(p_sub public.subscriptions, p_start date) returns public.invoices
language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; v_plan text;
begin
  select name into v_plan from public.plans where id = p_sub.plan_id;
  insert into public.invoices (client_id, subscription_id, description, amount_cents, due_date, period_start, period_end)
  values (p_sub.client_id, p_sub.id,
    'Plano ' || v_plan || case p_sub.cycle when 'yearly' then ' (anual)' else ' (mensal)' end,
    p_sub.amount_cents, p_start, p_start, private.cycle_end(p_start, p_sub.cycle))
  returning * into i;
  return i;
end $$;

create function private.settle_invoice(p_invoice uuid, p_paid_at timestamptz) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; s public.subscriptions; v_start date;
begin
  update public.invoices set status = 'paid', paid_at = p_paid_at where id = p_invoice returning * into i;
  if i.subscription_id is null then return; end if;
  select * into s from public.subscriptions where id = i.subscription_id for update;
  if s.status = 'pending' then
    -- O primeiro período começa no dia em que o pagamento foi confirmado.
    v_start := (p_paid_at at time zone 'America/Sao_Paulo')::date;
    update public.invoices set period_start = v_start, period_end = private.cycle_end(v_start, s.cycle) where id = i.id returning * into i;
  end if;
  update public.subscriptions set
    next_billing_at = greatest(next_billing_at, i.period_end),
    status = case
      when status = 'pending' then 'active'::public.subscription_status
      when status = 'past_due' and not exists (select 1 from public.invoices x where x.subscription_id = s.id and x.status = 'overdue')
        then 'active'::public.subscription_status
      else status end
   where id = s.id;
end $$;

-- Chamada pela função "checkout" com a chave de serviço. O preço sai sempre da tabela de planos.
create function public.start_checkout(p_user uuid, p_plan uuid, p_cycle public.billing_cycle, p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare c public.clients; pl public.plans; s public.subscriptions; i public.invoices; st public.admin_settings;
  v_price integer; v_old text;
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

  if s.id is null then
    insert into public.subscriptions (client_id, plan_id, cycle, method, list_price_cents)
    values (c.id, pl.id, p_cycle, p_method, v_price) returning * into s;
  else
    update public.invoices set status = 'void' where subscription_id = s.id and status in ('open', 'overdue');
    update public.subscriptions set plan_id = pl.id, cycle = p_cycle, method = p_method,
      list_price_cents = v_price, discount_cents = 0, gateway_pending_id = null
     where id = s.id returning * into s;
  end if;
  i := private.create_invoice(s, private.today());

  return jsonb_build_object('subscription_id', s.id, 'invoice_id', i.id, 'amount_cents', s.amount_cents,
    'cycle', s.cycle, 'plan_name', pl.name, 'email', c.email, 'name', c.name, 'document', c.document, 'replaced_gateway_id', v_old);
end $$;

-- Ponto único que decide se um pagamento vale. Idempotente: o gateway repete avisos.
create function public.apply_gateway_payment(
  p_payment_id text, p_reference text, p_amount_cents integer, p_method public.payment_method,
  p_status public.payment_status, p_detail text, p_paid_at timestamptz)
returns text language plpgsql security definer set search_path = ''
as $$
declare s public.subscriptions; i public.invoices; pay public.payments; v_id uuid; v_client text;
begin
  if p_reference is null or p_reference !~ '^(sub|inv)_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return 'ignored'; end if;
  v_id := substr(p_reference, 5)::uuid;

  if left(p_reference, 3) = 'inv' then
    select * into i from public.invoices where id = v_id;
    if i.id is null then return 'ignored'; end if;
    select * into s from public.subscriptions where id = i.subscription_id for update;
    select * into i from public.invoices where id = v_id for update;
  else
    select * into s from public.subscriptions where id = v_id for update;
    if s.id is null then return 'ignored'; end if;
  end if;

  select * into pay from public.payments where gateway_payment_id = p_payment_id for update;
  if pay.id is not null then
    if pay.status = p_status or (pay.status = 'approved' and p_status <> 'refunded') or pay.status = 'refunded' then return 'unchanged'; end if;
    select * into i from public.invoices where id = pay.invoice_id for update;
  elsif i.id is null then
    select * into i from public.invoices where subscription_id = s.id and status in ('open', 'overdue')
     order by due_date limit 1 for update;
    if i.id is null and s.status <> 'cancelled' then
      i := private.create_invoice(s, coalesce(s.next_billing_at, private.today()));
      update public.subscriptions set next_billing_at = i.period_end where id = s.id and s.status <> 'pending';
    end if;
  end if;

  if pay.id is null then
    insert into public.payments (invoice_id, subscription_id, client_id, amount_cents, method, status, gateway_payment_id, status_detail, paid_at)
    values (i.id, s.id, coalesce(i.client_id, s.client_id), p_amount_cents, p_method, p_status, p_payment_id, p_detail,
      case when p_status = 'approved' then coalesce(p_paid_at, now()) end)
    returning * into pay;
  else
    update public.payments set status = p_status, status_detail = p_detail,
      paid_at = case when p_status = 'approved' then coalesce(p_paid_at, now()) else paid_at end
     where id = pay.id returning * into pay;
  end if;
  select name into v_client from public.clients where id = pay.client_id;

  if p_status = 'approved' then
    if i.id is null or i.status not in ('open', 'overdue') or p_amount_cents < i.amount_cents then
      perform private.notify_admins('payment_review', 'Pagamento precisa de conferência',
        v_client || ' pagou ' || private.brl(p_amount_cents) || ', mas não há fatura em aberto com esse valor.', '/admin/financeiro');
      return 'review';
    end if;
    perform private.notify_client(pay.client_id, 'payment_approved', 'Pagamento aprovado',
      'Recebemos ' || private.brl(p_amount_cents) || ' referente à fatura #' || i.number || '.', '/app/financeiro');
    perform private.notify_admins('payment_approved', 'Pagamento aprovado',
      v_client || ' pagou ' || private.brl(p_amount_cents) || '.', '/admin/financeiro');
    perform private.settle_invoice(i.id, pay.paid_at);
  elsif p_status = 'rejected' then
    if s.status = 'active' and i.due_date <= private.today() then
      update public.subscriptions set status = 'past_due' where id = s.id;
    end if;
    perform private.notify_client(pay.client_id, 'payment_rejected', 'Pagamento recusado',
      'Não conseguimos processar o pagamento de ' || private.brl(p_amount_cents) || '. Confira a forma de pagamento.', '/app/financeiro');
    perform private.notify_admins('payment_rejected', 'Pagamento recusado',
      'O pagamento de ' || v_client || ' foi recusado.', '/admin/financeiro');
  elsif p_status = 'refunded' then
    update public.invoices set status = 'refunded' where id = i.id and status = 'paid';
    update public.subscriptions set status = 'past_due' where id = s.id and status = 'active';
    perform private.notify_admins('payment_refunded', 'Pagamento devolvido ou contestado',
      v_client || ': ' || private.brl(p_amount_cents) || ' foi devolvido.', '/admin/financeiro');
  end if;
  return p_status::text;
end $$;

-- Reflete o estado da assinatura no Mercado Pago. Devolve o id que deve ser cancelado lá, se houver.
create function public.apply_gateway_subscription(p_reference text, p_gateway_id text, p_status text)
returns text language plpgsql security definer set search_path = ''
as $$
declare s public.subscriptions;
begin
  if p_reference is null or p_reference !~ '^sub_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return null; end if;
  select * into s from public.subscriptions where id = substr(p_reference, 5)::uuid for update;
  if s.id is null then return null; end if;

  if p_status = 'authorized' then
    if s.gateway_subscription_id = p_gateway_id then
      return case when s.status = 'cancelled' then p_gateway_id end;
    end if;
    if s.gateway_pending_id = p_gateway_id and s.status <> 'cancelled' then
      update public.subscriptions set gateway_subscription_id = p_gateway_id, gateway_pending_id = null, method = 'card' where id = s.id;
      return s.gateway_subscription_id;
    end if;
    -- Autorização de um checkout que já foi substituído ou cancelado: não pode seguir cobrando.
    return p_gateway_id;
  elsif p_status = 'cancelled' then
    if s.gateway_subscription_id = p_gateway_id and s.status <> 'cancelled' then
      update public.subscriptions set status = 'cancelled' where id = s.id;
    elsif s.gateway_pending_id = p_gateway_id then
      update public.subscriptions set gateway_pending_id = null where id = s.id;
    end if;
  elsif p_status = 'paused' and s.gateway_subscription_id = p_gateway_id and s.status in ('active', 'past_due') then
    update public.subscriptions set status = 'suspended' where id = s.id;
  end if;
  return null;
end $$;

-- Admin: baixa manual (transferência, dinheiro, Pix direto).
create function public.register_manual_payment(p_invoice uuid, p_paid_on date) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; v_at timestamptz;
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  select * into i from public.invoices where id = p_invoice for update;
  if i.id is null or i.status not in ('open', 'overdue') then raise exception 'Esta fatura não está em aberto.'; end if;
  if p_paid_on is null or p_paid_on > private.today() then raise exception 'A data do pagamento não pode ser futura.'; end if;
  v_at := (p_paid_on + time '12:00') at time zone 'America/Sao_Paulo';
  insert into public.payments (invoice_id, subscription_id, client_id, amount_cents, method, status, gateway, paid_at)
  values (i.id, i.subscription_id, i.client_id, i.amount_cents, 'manual', 'approved', 'manual', v_at);
  perform private.settle_invoice(i.id, v_at);
  perform private.notify_client(i.client_id, 'payment_approved', 'Pagamento confirmado',
    'Confirmamos o pagamento da fatura #' || i.number || ' (' || private.brl(i.amount_cents) || ').', '/app/financeiro');
end $$;

-- Admin: assinatura criada à mão, já ativa, com a primeira fatura em aberto.
create function public.create_manual_subscription(p_client uuid, p_plan uuid, p_cycle public.billing_cycle,
  p_price_cents integer, p_discount_cents integer, p_first_due date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare s public.subscriptions;
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  select * into s from public.subscriptions where client_id = p_client and status <> 'cancelled' for update;
  if s.id is not null and s.status <> 'pending' then raise exception 'Este cliente já tem uma assinatura em vigor.'; end if;
  -- Se o cliente concluir depois o checkout antigo, o webhook cancela aquela autorização no gateway.
  if s.id is not null then update public.subscriptions set status = 'cancelled' where id = s.id; end if;
  insert into public.subscriptions (client_id, plan_id, cycle, method, status, list_price_cents, discount_cents, next_billing_at)
  values (p_client, p_plan, p_cycle, 'manual', 'active', p_price_cents, p_discount_cents, private.cycle_end(p_first_due, p_cycle))
  returning * into s;
  perform private.create_invoice(s, p_first_due);
  return s.id;
end $$;

-- Rotina diária: gera faturas, marca atrasos e envia lembretes.
create function private.run_daily_billing() returns void
language plpgsql security definer set search_path = ''
as $$
declare st public.admin_settings; s public.subscriptions; i record; d date := private.today();
begin
  select * into st from public.admin_settings;

  for s in select * from public.subscriptions
    where status in ('active', 'past_due') and next_billing_at <= d + st.invoice_lead_days for update loop
    -- Período já faturado (ex.: data ajustada à mão) é pulado, para não travar a rotina dos demais.
    if not exists (select 1 from public.invoices where subscription_id = s.id and period_start = s.next_billing_at and status <> 'void') then
      perform private.create_invoice(s, s.next_billing_at);
    end if;
    update public.subscriptions set next_billing_at = private.cycle_end(s.next_billing_at, s.cycle) where id = s.id;
  end loop;

  for i in select inv.*, sub.method from public.invoices inv
      join public.subscriptions sub on sub.id = inv.subscription_id and sub.status in ('active', 'past_due')
     where inv.status = 'open' and inv.reminder_sent_at is null
       and inv.due_date between d and d + st.reminder_days loop
    perform private.notify_client(i.client_id, 'invoice_reminder', 'Sua fatura vence em ' || to_char(i.due_date, 'DD/MM'),
      'Fatura #' || i.number || ' de ' || private.brl(i.amount_cents) ||
      case i.method when 'card' then '. A cobrança será feita no seu cartão.' else '. Pague pela área financeira.' end, '/app/financeiro');
    update public.invoices set reminder_sent_at = now() where id = i.id;
  end loop;

  for i in update public.invoices inv set status = 'overdue' from public.subscriptions sub
     where sub.id = inv.subscription_id and sub.status <> 'pending' and inv.status = 'open' and inv.due_date < d returning inv.* loop
    perform private.notify_client(i.client_id, 'invoice_overdue', 'Fatura em atraso',
      'A fatura #' || i.number || ' de ' || private.brl(i.amount_cents) || ' venceu em ' || to_char(i.due_date, 'DD/MM') || '.', '/app/financeiro');
  end loop;

  update public.subscriptions sub set status = 'past_due' where sub.status = 'active' and exists (
    select 1 from public.invoices x where x.subscription_id = sub.id and x.status = 'overdue' and x.due_date < d - st.grace_days);

  update public.message_queue set status = 'expired' where status = 'pending' and created_at < now() - interval '2 days';
end $$;

-- Reserva mensagens para envio sem duplicar entre execuções simultâneas.
create function public.claim_messages(p_limit integer) returns setof public.message_queue
language sql security definer set search_path = ''
as $$
  update public.message_queue set status = 'sending', attempts = attempts + 1
   where id in (select id from public.message_queue
     where (status = 'pending' or (status = 'sending' and updated_at < now() - interval '10 minutes'))
       and attempts < 5 and created_at > now() - interval '2 days'
     order by created_at limit p_limit for update skip locked)
  returning *;
$$;

-- ---------------------------------------------------------------- indicadores
create function private.mrr() returns bigint
language sql stable security definer set search_path = ''
as $$ select coalesce(round(sum(case cycle when 'yearly' then amount_cents / 12.0 else amount_cents end)), 0)::bigint
  from public.subscriptions where status in ('active', 'past_due') $$;

create function public.admin_metrics(p_months integer default 12) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', private.today())::date; v_n integer := least(greatest(p_months, 1), 36);
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'month_revenue', (select coalesce(sum(amount_cents), 0) from public.payments where status = 'approved'
        and (paid_at at time zone 'America/Sao_Paulo')::date >= v_month),
    'mrr', private.mrr(),
    'active_subscriptions', (select count(*) from public.subscriptions where status in ('active', 'past_due')),
    'cancelled_subscriptions', (select count(*) from public.subscriptions where status = 'cancelled' and started_at is not null),
    'new_clients', (select count(*) from public.clients where (created_at at time zone 'America/Sao_Paulo')::date >= v_month),
    'projects', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.projects group by status) x),
    'open_requests', (select count(*) from public.change_requests where status in ('open', 'in_progress')),
    'open_tickets', (select count(*) from public.support_tickets where status = 'open'),
    'cancel_requests', (select count(*) from public.subscriptions where cancel_requested_at is not null and status <> 'cancelled'),
    'series', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m.d, 'YYYY-MM'),
        'revenue', (select coalesce(sum(amount_cents), 0) from public.payments where status = 'approved'
            and date_trunc('month', paid_at at time zone 'America/Sao_Paulo') = m.d),
        'subscribers', (select count(*) from public.subscriptions
            where (started_at at time zone 'America/Sao_Paulo') < m.d + interval '1 month'
              and (cancelled_at is null or (cancelled_at at time zone 'America/Sao_Paulo') >= m.d + interval '1 month')),
        'new_clients', (select count(*) from public.clients where date_trunc('month', created_at at time zone 'America/Sao_Paulo') = m.d)
      ) order by m.d)
      from generate_series(v_month - make_interval(months => v_n - 1), v_month::timestamp, interval '1 month') m(d)));
end $$;

create function public.finance_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Acesso restrito.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'received', (select jsonb_build_object('total', coalesce(sum(amount_cents), 0), 'count', count(*)) from public.payments
       where status = 'approved' and (paid_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
    'pending', (select jsonb_build_object('total', coalesce(sum(amount_cents), 0), 'count', count(*)) from public.invoices
       where status = 'open' and due_date between p_from and p_to),
    'overdue', (select jsonb_build_object('total', coalesce(sum(amount_cents), 0), 'count', count(*)) from public.invoices
       where status = 'overdue' and due_date between p_from and p_to),
    'cancelled', (select count(*) from public.subscriptions where status = 'cancelled' and started_at is not null
       and (cancelled_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
    'all_time', (select coalesce(sum(amount_cents), 0) from public.payments where status = 'approved'),
    'mrr', private.mrr());
end $$;

-- ---------------------------------------------------------------- quem pode executar o quê
revoke execute on all functions in schema private from public;
grant execute on function private.is_admin(), private.my_client_id(), private.my_active_client_id(),
  private.owns_project(uuid), private.can_write_project(uuid) to authenticated;

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.submit_briefing(uuid)', 'public.approve_project(uuid)', 'public.post_project_update(uuid,text,text)',
    'public.open_ticket(text,public.ticket_category,text)', 'public.update_my_account(text,text,text,text)',
    'public.request_cancellation(text)', 'public.register_manual_payment(uuid,date)',
    'public.create_manual_subscription(uuid,uuid,public.billing_cycle,integer,integer,date)',
    'public.admin_metrics(integer)', 'public.finance_report(date,date)']::regprocedure[]
  loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'public.start_checkout(uuid,uuid,public.billing_cycle,public.payment_method)',
    'public.apply_gateway_payment(text,text,integer,public.payment_method,public.payment_status,text,timestamptz)',
    'public.apply_gateway_subscription(text,text,text)', 'public.claim_messages(integer)']::regprocedure[]
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
