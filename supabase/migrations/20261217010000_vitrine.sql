-- Página própria de cada projeto do portfólio, antes e depois, e tabela que compara os planos.
alter table public.portfolio
  add column before_path text,
  add column challenge text not null default '' check (char_length(challenge) <= 2000),
  add column solution text not null default '' check (char_length(solution) <= 2000),
  add column result text not null default '' check (char_length(result) <= 2000),
  add column gallery text[] not null default '{}' check (cardinality(gallery) <= 12);

-- Linhas no formato [{"label": "Suporte", "values": {"<id do plano>": "Prioritário"}}].
-- Vazia: o site monta a tabela a partir dos benefícios de cada plano.
alter table public.admin_settings
  add column plan_comparison jsonb not null default '[]'
    check (jsonb_typeof(plan_comparison) = 'array' and pg_column_size(plan_comparison) < 60000);
