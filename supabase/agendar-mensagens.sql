-- Rodar uma vez no SQL Editor, depois de publicar as funções send-messages e check-sites.
-- Troque os dois valores entre <...>. O segredo precisa ser igual ao CRON_SECRET das funções.
create extension if not exists pg_net;
select vault.create_secret('https://<REF-DO-PROJETO>.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule('amplivo-enviar-mensagens', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-messages',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb)
  where exists (select 1 from public.message_queue where status in ('pending', 'sending'));
$$);

-- Monitor dos sites publicados: a cada 10 minutos.
select cron.schedule('amplivo-monitor-sites', '*/10 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/check-sites',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$$);
