-- Respostas automáticas do atendimento ao vivo. Sempre identificadas como automáticas: nunca se passam por alguém da equipe.
alter table public.admin_settings
  add column chat_greeting text not null default 'Olá! Escolha uma pergunta abaixo ou escreva a sua.'
    check (char_length(chat_greeting) between 1 and 200),
  add column chat_away_text text not null default 'Recebemos a sua mensagem. Ninguém da equipe está disponível agora, mas respondemos por aqui e avisamos no seu e-mail.'
    check (char_length(chat_away_text) between 1 and 400),
  add column chat_quick jsonb not null default jsonb_build_array(
    jsonb_build_object('q', 'Quanto custa?', 'a', 'Os valores de cada plano estão na seção Planos e preços do site. Se o seu caso for diferente, peça um orçamento pelo formulário.'),
    jsonb_build_object('q', 'Como funciona a contratação?', 'a', 'Você escolhe um plano, cria sua conta e paga online. Assim que o pagamento é confirmado, o projeto é aberto e o briefing fica disponível no seu painel.'),
    jsonb_build_object('q', 'Em quanto tempo fica pronto?', 'a', 'Depende do tamanho do projeto e de quando recebemos suas informações. Depois de analisar o briefing, definimos uma data estimada, que aparece no seu painel.'),
    jsonb_build_object('q', 'Posso pedir alterações?', 'a', 'Sim. No painel há uma área para descrever o que você quer mudar e acompanhar cada pedido. O que está incluído depende do seu plano.'),
    jsonb_build_object('q', 'Como cancelo?', 'a', 'Você pede o cancelamento a qualquer momento na área financeira do painel. Nossa equipe confirma e encerra as cobranças, conforme os termos de serviço.'))
    check (jsonb_typeof(chat_quick) = 'array' and jsonb_array_length(chat_quick) <= 8 and pg_column_size(chat_quick) < 20000);

alter table public.live_messages add column auto boolean not null default false;

-- Igual à anterior, mais o aviso automático de ausência: um por conversa a cada três horas.
create or replace function private.chat_visitor_message(c public.live_chats, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_body text := trim(coalesce(p_body, '')); v_new boolean; a record; st public.admin_settings;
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
  if not private.chat_online()
    and not exists (select 1 from public.live_messages where chat_id = c.id and auto and created_at > now() - interval '3 hours') then
    select * into st from public.admin_settings;
    insert into public.live_messages (chat_id, from_admin, auto, body)
    values (c.id, true, true, left(st.chat_away_text || case when st.chat_hours <> '' then ' Horário de atendimento: ' || st.chat_hours || '.' else '' end, 2000));
  end if;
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

-- O e-mail de acompanhamento leva só o que a equipe escreveu.
create or replace function private.chat_follow_up() returns void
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
    from public.live_messages where chat_id = c.id and from_admin and not auto and created_at > c.visitor_online_at;
    if v_body is not null then
      if c.client_id is not null then
        perform private.notify_client(c.client_id, 'live_chat', 'Respondemos a sua conversa', v_body, '/app/suporte?conversa=1');
      else
        perform private.enqueue(c.email, null, 'Respondemos a sua conversa', v_body, '/?conversa=1');
      end if;
    end if;
    update public.live_chats set emailed_at = now() where id = c.id;
  end loop;
end $$;

create or replace function public.chat_pull(p_token text default null, p_after bigint default 0, p_open boolean default false, p_typing boolean default false) returns jsonb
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
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_admin', m.from_admin, 'auto', m.auto, 'body', m.body, 'created_at', m.created_at) order by m.id)
      from (select * from public.live_messages where chat_id = c.id and id > coalesce(p_after, 0) order by id desc limit 200) m), '[]'::jsonb));
end $$;
