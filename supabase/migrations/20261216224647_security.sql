-- Amplivo: permissões. RLS em todas as tabelas; o visitante só lê o que é público.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to service_role;

-- ---------------------------------------------------------------- público
grant select on public.plans, public.portfolio, public.admin_settings to anon, authenticated;
create policy "planos ativos são públicos" on public.plans for select to anon using (active);
create policy "planos para quem tem conta" on public.plans for select to authenticated
  using (active or (select private.is_admin())
    or exists (select 1 from public.subscriptions s where s.plan_id = plans.id and s.client_id = (select private.my_client_id())));
create policy "portfólio publicado é público" on public.portfolio for select to anon using (published);
create policy "portfólio para quem tem conta" on public.portfolio for select to authenticated
  using (published or (select private.is_admin()));
create policy "configurações públicas" on public.admin_settings for select to anon, authenticated using (true);

-- Catálogo: só o admin altera
grant insert, update, delete on public.plans, public.portfolio to authenticated;
grant update on public.admin_settings to authenticated;
do $$
declare t text;
begin
  foreach t in array array['plans', 'portfolio'] loop
    execute format('create policy "admin insere" on public.%I for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "admin altera" on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('create policy "admin exclui" on public.%I for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;
create policy "admin altera" on public.admin_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------------------------------------------------------------- pessoas
-- O papel (role) não pode ser alterado pela API por ninguém.
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
create policy "próprio perfil ou admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "altera o próprio perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, delete on public.clients to authenticated;
grant update (name, company, email, phone, document, status) on public.clients to authenticated;
create policy "próprio cadastro ou admin" on public.clients for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.is_admin()));
create policy "admin insere" on public.clients for insert to authenticated
  with check ((select private.is_admin()) and profile_id is null);
create policy "admin altera" on public.clients for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.clients for delete to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------- cobrança
-- Cliente só lê. Pagamento e fatura nunca são gravados direto pela API.
grant select on public.subscriptions, public.invoices, public.payments to authenticated;
grant update (plan_id, cycle, list_price_cents, discount_cents, status, next_billing_at, cancel_requested_at, cancel_reason)
  on public.subscriptions to authenticated;
do $$
declare t text;
begin
  foreach t in array array['subscriptions', 'invoices', 'payments'] loop
    execute format('create policy "dono ou admin lê" on public.%I for select to authenticated
      using (client_id = (select private.my_client_id()) or (select private.is_admin()))', t);
  end loop;
end $$;
create policy "admin altera" on public.subscriptions for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select on public.webhook_events, public.message_queue to authenticated;
create policy "admin lê" on public.webhook_events for select to authenticated using ((select private.is_admin()));
create policy "admin lê" on public.message_queue for select to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------- projetos
grant select, insert, update, delete on public.projects to authenticated;
create policy "dono ou admin lê" on public.projects for select to authenticated
  using (client_id = (select private.my_client_id()) or (select private.is_admin()));
create policy "admin insere" on public.projects for insert to authenticated with check ((select private.is_admin()));
create policy "admin altera" on public.projects for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.projects for delete to authenticated using ((select private.is_admin()));

-- Briefing: o cliente edita só enquanto é rascunho; o envio passa por submit_briefing().
grant select, update on public.project_briefings to authenticated;
create policy "dono ou admin lê" on public.project_briefings for select to authenticated
  using (private.owns_project(project_id) or (select private.is_admin()));
create policy "dono edita rascunho ou admin" on public.project_briefings for update to authenticated
  using ((select private.is_admin()) or (status = 'draft' and private.can_write_project(project_id)))
  with check ((select private.is_admin()) or (status = 'draft' and submitted_at is null and private.can_write_project(project_id)));

grant select, delete on public.project_updates to authenticated;
create policy "dono ou admin lê" on public.project_updates for select to authenticated
  using (private.owns_project(project_id) or (select private.is_admin()));
create policy "admin exclui" on public.project_updates for delete to authenticated using ((select private.is_admin()));

grant select, insert, delete on public.project_notes to authenticated;
create policy "só admin" on public.project_notes for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert on public.change_requests to authenticated;
grant update (status, admin_response) on public.change_requests to authenticated;
create policy "dono ou admin lê" on public.change_requests for select to authenticated
  using (private.owns_project(project_id) or (select private.is_admin()));
create policy "dono solicita" on public.change_requests for insert to authenticated
  with check (private.can_write_project(project_id) and status = 'open' and admin_response is null and resolved_at is null);
create policy "admin altera" on public.change_requests for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert, delete on public.project_files to authenticated;
grant update (visible_to_client) on public.project_files to authenticated;
create policy "dono vê o que é visível" on public.project_files for select to authenticated
  using ((select private.is_admin()) or (visible_to_client and private.owns_project(project_id)));
create policy "dono ou admin anexa" on public.project_files for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and ((select private.is_admin())
    or (visible_to_client and private.can_write_project(project_id)
      and (change_request_id is null or exists (
        select 1 from public.change_requests r where r.id = change_request_id and r.project_id = project_files.project_id)))));
create policy "admin altera" on public.project_files for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin ou autor exclui" on public.project_files for delete to authenticated
  using ((select private.is_admin())
    or (uploaded_by = (select auth.uid()) and change_request_id is null and private.can_write_project(project_id)));

-- ---------------------------------------------------------------- suporte
grant select on public.support_tickets to authenticated;
grant update (status) on public.support_tickets to authenticated;
create policy "dono ou admin lê" on public.support_tickets for select to authenticated
  using (client_id = (select private.my_client_id()) or (select private.is_admin()));
create policy "admin altera" on public.support_tickets for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select on public.support_messages to authenticated;
grant insert (ticket_id, body) on public.support_messages to authenticated;
create policy "participantes leem" on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id));
create policy "participantes escrevem" on public.support_messages for insert to authenticated
  with check (exists (select 1 from public.support_tickets t where t.id = ticket_id));

-- Notificações: só o destinatário, e só para marcar como lida.
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "próprias notificações" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "marca como lida" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- arquivos (Storage)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-assets', 'public-assets', true, 5242880, array['image/png','image/jpeg','image/webp','image/avif','image/svg+xml']),
  ('project-files', 'project-files', false, 26214400, array['image/png','image/jpeg','image/webp','image/avif','image/gif',
    'image/svg+xml','application/pdf','text/plain','application/zip','application/x-zip-compressed',
    'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

-- Pasta = id do projeto. Compara como texto para nunca falhar com caminhos inválidos.
create function private.can_use_folder(p_path text, p_write boolean) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.projects where id::text = split_part(p_path, '/', 1)
  and client_id = case when p_write then private.my_active_client_id() else private.my_client_id() end) $$;
revoke execute on function private.can_use_folder(text, boolean) from public;
grant execute on function private.can_use_folder(text, boolean) to authenticated;

create policy "admin gerencia arquivos públicos" on storage.objects for all to authenticated
  using (bucket_id = 'public-assets' and (select private.is_admin()))
  with check (bucket_id = 'public-assets' and (select private.is_admin()));
create policy "admin gerencia arquivos de projetos" on storage.objects for all to authenticated
  using (bucket_id = 'project-files' and (select private.is_admin()))
  with check (bucket_id = 'project-files' and (select private.is_admin()));
create policy "cliente envia para o próprio projeto" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and private.can_use_folder(name, true));
create policy "cliente lê arquivos visíveis" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and private.can_use_folder(name, false)
    and (owner_id = (select auth.uid())::text
      or exists (select 1 from public.project_files f where f.storage_path = objects.name and f.visible_to_client)));
create policy "cliente exclui o que enviou" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and owner_id = (select auth.uid())::text and private.can_use_folder(name, true));

-- ---------------------------------------------------------------- rotina diária (06h em São Paulo)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('amplivo-cobranca-diaria', '0 9 * * *', 'select private.run_daily_billing()');
  end if;
end $$;
