-- Segunda cor, frase de abertura editável e as pessoas da equipe no site.
alter table public.admin_settings
  add column second_color text not null default '#FF7A59' check (second_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column hero_title text not null default 'Seu site pronto e bem cuidado, por uma mensalidade.' check (char_length(hero_title) between 1 and 90),
  add column hero_text text not null default 'Nós criamos, publicamos e fazemos as mudanças. Você acompanha tudo pelo painel e cuida do seu negócio.' check (char_length(hero_text) <= 240);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  role text not null default '' check (char_length(role) <= 120),
  bio text not null default '' check (char_length(bio) <= 300),
  photo_path text,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.team_members enable row level security;
revoke all on public.team_members from anon, authenticated;
grant all on public.team_members to service_role;
grant select on public.team_members to anon;
grant select, insert, update, delete on public.team_members to authenticated;
create policy "equipe publicada é pública" on public.team_members for select to anon using (published);
create policy "equipe para quem tem conta" on public.team_members for select to authenticated using (published or (select private.is_admin()));
create policy "admin insere" on public.team_members for insert to authenticated with check ((select private.is_admin()));
create policy "admin altera" on public.team_members for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin exclui" on public.team_members for delete to authenticated using ((select private.is_admin()));
