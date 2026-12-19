-- Amplivo: estrutura do banco.
-- Valores monetários ficam sempre em centavos (integer).
-- A tabela "users" do Supabase é auth.users; "profiles" a complementa 1:1.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.user_role as enum ('client', 'admin');
create type public.client_status as enum ('active', 'suspended');
create type public.billing_cycle as enum ('monthly', 'yearly');
create type public.payment_method as enum ('card', 'pix', 'manual');
create type public.subscription_status as enum ('pending', 'active', 'past_due', 'suspended', 'cancelled');
create type public.project_status as enum
  ('awaiting_briefing', 'briefing_received', 'in_development', 'in_review', 'awaiting_approval', 'published');
create type public.invoice_status as enum ('open', 'overdue', 'paid', 'void', 'refunded');
create type public.payment_status as enum ('pending', 'approved', 'rejected', 'refunded', 'cancelled');
create type public.request_status as enum ('open', 'in_progress', 'done', 'declined');
create type public.ticket_status as enum ('open', 'answered', 'closed');
create type public.ticket_category as enum ('question', 'request', 'billing', 'technical');
create type public.message_status as enum ('pending', 'sending', 'sent', 'failed', 'expired');

create function private.today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- pessoas
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'client',
  email text not null,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (char_length(phone) <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  company text check (char_length(company) <= 160),
  email text not null check (char_length(email) <= 254 and position('@' in email) > 1),
  phone text check (char_length(phone) <= 30),
  document text check (char_length(document) <= 20),
  status public.client_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index clients_email_key on public.clients (lower(email));
create index clients_created_at_idx on public.clients (created_at desc);

-- ---------------------------------------------------------------- planos e cobrança
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  price_monthly_cents integer check (price_monthly_cents > 0),
  price_yearly_cents integer check (price_yearly_cents > 0),
  features text[] not null default '{}',
  conditions text not null default '' check (char_length(conditions) <= 2000),
  highlighted boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  plan_id uuid not null references public.plans (id) on delete restrict,
  status public.subscription_status not null default 'pending',
  cycle public.billing_cycle not null default 'monthly',
  method public.payment_method not null default 'card',
  list_price_cents integer not null check (list_price_cents > 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  amount_cents integer generated always as (list_price_cents - discount_cents) stored,
  started_at timestamptz,
  next_billing_at date,
  cancel_requested_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 2000),
  cancelled_at timestamptz,
  gateway_subscription_id text unique,
  gateway_pending_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_cents < list_price_cents)
);
create unique index subscriptions_one_live_per_client
  on public.subscriptions (client_id) where status <> 'cancelled';
create index subscriptions_plan_id_idx on public.subscriptions (plan_id);
create index subscriptions_status_idx on public.subscriptions (status, next_billing_at);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  client_id uuid not null references public.clients (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete restrict,
  description text not null,
  amount_cents integer not null check (amount_cents > 0),
  status public.invoice_status not null default 'open',
  due_date date not null,
  period_start date,
  period_end date,
  paid_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_client_id_idx on public.invoices (client_id, due_date desc);
create index invoices_subscription_id_idx on public.invoices (subscription_id);
create index invoices_status_idx on public.invoices (status, due_date);
create unique index invoices_period_key
  on public.invoices (subscription_id, period_start) where status <> 'void';

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.invoices (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  gateway text not null default 'mercadopago' check (gateway in ('mercadopago', 'manual')),
  gateway_payment_id text unique,
  status_detail text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_client_id_idx on public.payments (client_id, created_at desc);
create index payments_invoice_id_idx on public.payments (invoice_id);
create index payments_subscription_id_idx on public.payments (subscription_id);
create index payments_paid_at_idx on public.payments (paid_at) where status = 'approved';

-- Registro bruto de cada aviso do gateway, para auditoria.
create table public.webhook_events (
  id bigint generated always as identity primary key,
  gateway text not null,
  topic text not null,
  resource_id text not null,
  payload jsonb not null default '{}',
  processed_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- projetos
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  name text not null check (char_length(name) between 1 and 160),
  status public.project_status not null default 'awaiting_briefing',
  due_date date,
  preview_url text check (preview_url ~* '^https?://'),
  published_url text check (published_url ~* '^https?://'),
  domain text check (char_length(domain) <= 253),
  domain_status text check (char_length(domain_status) <= 120),
  hosting_status text check (char_length(hosting_status) <= 120),
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or published_url is not null)
);
create index projects_client_id_idx on public.projects (client_id);
create index projects_subscription_id_idx on public.projects (subscription_id);
create index projects_status_idx on public.projects (status);

create table public.project_briefings (
  project_id uuid primary key references public.projects (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  company text not null default '' check (char_length(company) <= 160),
  segment text not null default '' check (char_length(segment) <= 120),
  about text not null default '' check (char_length(about) <= 5000),
  offerings text not null default '' check (char_length(offerings) <= 5000),
  colors text not null default '' check (char_length(colors) <= 500),
  visual_style text not null default '' check (char_length(visual_style) <= 500),
  reference_sites text not null default '' check (char_length(reference_sites) <= 2000),
  whatsapp text not null default '' check (char_length(whatsapp) <= 30),
  instagram text not null default '' check (char_length(instagram) <= 120),
  email text not null default '' check (char_length(email) <= 254),
  address text not null default '' check (char_length(address) <= 500),
  content_notes text not null default '' check (char_length(content_notes) <= 10000),
  extra text not null default '' check (char_length(extra) <= 5000),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 5000),
  created_at timestamptz not null default now()
);
create index project_updates_project_id_idx on public.project_updates (project_id, created_at desc);

-- Observações internas: tabela separada para nunca vazar numa consulta do cliente.
create table public.project_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index project_notes_project_id_idx on public.project_notes (project_id, created_at desc);

create table public.change_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text not null check (char_length(description) between 5 and 5000),
  status public.request_status not null default 'open',
  admin_response text check (char_length(admin_response) <= 5000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index change_requests_project_id_idx on public.change_requests (project_id, created_at desc);
create index change_requests_status_idx on public.change_requests (status);

create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  change_request_id uuid references public.change_requests (id) on delete cascade,
  kind text not null default 'attachment' check (kind in ('logo', 'photo', 'material', 'attachment')),
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 255),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  visible_to_client boolean not null default true,
  uploaded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (split_part(storage_path, '/', 1) = project_id::text)
);
create index project_files_project_id_idx on public.project_files (project_id);
create index project_files_change_request_id_idx on public.project_files (change_request_id);

-- ---------------------------------------------------------------- site público, suporte, avisos
create table public.portfolio (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  client_name text not null default '' check (char_length(client_name) <= 120),
  category text not null default '' check (char_length(category) <= 60),
  image_path text,
  description text not null default '' check (char_length(description) <= 600),
  url text check (url ~* '^https?://'),
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 160),
  category public.ticket_category not null default 'question',
  status public.ticket_status not null default 'open',
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_client_id_idx on public.support_tickets (client_id, last_message_at desc);
create index support_tickets_status_idx on public.support_tickets (status, last_message_at desc);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  from_admin boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket_id_idx on public.support_messages (ticket_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_id_idx on public.notifications (user_id, created_at desc);

-- Fila de saída de e-mail e WhatsApp, consumida pela função send-messages.
create table public.message_queue (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('email', 'whatsapp')),
  recipient text not null,
  subject text not null,
  body text not null,
  link text,
  status public.message_status not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index message_queue_pending_idx on public.message_queue (created_at) where status in ('pending', 'sending');

-- Linha única. Tudo aqui é exibido no site público: nunca guardar segredos.
create table public.admin_settings (
  id boolean primary key default true check (id),
  platform_name text not null default 'Amplivo' check (char_length(platform_name) between 1 and 60),
  logo_path text,
  accent_color text not null default '#2B3FE0' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  instagram_url text check (instagram_url ~* '^https?://'),
  facebook_url text check (facebook_url ~* '^https?://'),
  linkedin_url text check (linkedin_url ~* '^https?://'),
  youtube_url text check (youtube_url ~* '^https?://'),
  whatsapp text,
  contact_email text,
  legal_name text,
  legal_document text,
  legal_address text,
  card_enabled boolean not null default true,
  pix_enabled boolean not null default true,
  invoice_lead_days integer not null default 7 check (invoice_lead_days between 0 and 30),
  reminder_days integer not null default 3 check (reminder_days between 0 and 30),
  grace_days integer not null default 5 check (grace_days between 0 and 60),
  email_enabled boolean not null default true,
  whatsapp_enabled boolean not null default false,
  terms text not null default '',
  privacy text not null default '',
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['profiles','clients','plans','subscriptions','invoices','payments','projects',
    'project_briefings','change_requests','portfolio','support_tickets','message_queue','admin_settings']
  loop
    execute format('create trigger touch_updated_at before update on public.%I
      for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- dados iniciais
insert into public.admin_settings (id) values (true);

-- Planos sem preço de propósito: só podem ser contratados depois que o administrador definir o valor.
insert into public.plans (name, description, features, conditions, highlighted, sort_order) values
('Starter', 'Uma página bem-feita para apresentar o seu negócio e receber contatos.',
  array['Landing page profissional','Design personalizado','Responsivo','Formulário de contato','Hospedagem conforme condições do plano','Suporte básico'],
  '', false, 1),
('Profissional', 'Um site completo, com manutenção mensal, para quem quer crescer na internet.',
  array['Site de até 5 páginas','Design personalizado','Formulários','Integração com WhatsApp','SEO básico','Hospedagem','Manutenção mensal'],
  '', true, 2),
('Premium', 'Projeto sob medida, com integrações e atendimento prioritário.',
  array['Site personalizado completo','Páginas adicionais conforme contrato','Integrações avançadas','SEO','Manutenção prioritária','Suporte prioritário'],
  '', false, 3);

-- Fecha o acesso pela API até a migration de permissões criar as políticas.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
