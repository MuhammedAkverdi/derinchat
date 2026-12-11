-- Anlık bildirim (push) Edge Function tetikleyicileri (Database Webhook yerine pg_net + Vault).
-- Aynı desen: 0006_cloud_ai.sql (private.on_ai_job_cloud). Tetikleyici hatası asla kaydı bozmaz.

create extension if not exists pg_net with schema extensions;

create or replace function private.on_push_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  push_url text;
  webhook_secret text;
  rec jsonb := to_jsonb(new);
  old_rec jsonb;
begin
  if tg_op = 'UPDATE' then
    old_rec := to_jsonb(old);
  end if;

  -- Edge Function'ın zaten görmezden geldiği durumları erken ele
  if tg_table_name = 'ai_messages' then
    if tg_op <> 'INSERT'
       or coalesce(rec ->> 'role', '') <> 'assistant'
       or nullif(rec ->> 'user_id', '') is null
       or nullif(rec ->> 'conversation_id', '') is null then
      return new;
    end if;
  elsif tg_table_name = 'todos' then
    if tg_op not in ('INSERT', 'UPDATE')
       or nullif(rec ->> 'assignee_id', '') is null
       or coalesce((rec ->> 'done')::boolean, false) then
      return new;
    end if;
    if tg_op = 'UPDATE'
       and coalesce(rec ->> 'assignee_id', '') = coalesce(old_rec ->> 'assignee_id', '') then
      return new;
    end if;
  elsif tg_table_name = 'channel_messages' then
    if tg_op <> 'INSERT'
       or position('@' in coalesce(rec ->> 'content', '')) = 0
       or nullif(rec ->> 'team_id', '') is null
       or nullif(rec ->> 'channel_id', '') is null then
      return new;
    end if;
  else
    return new;
  end if;

  if not exists (select 1 from pg_catalog.pg_namespace where nspname = 'net') then
    return new;
  end if;

  begin
    select decrypted_secret into push_url
      from vault.decrypted_secrets where name = 'push_url' limit 1;
    select decrypted_secret into webhook_secret
      from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1;
  exception when undefined_table or invalid_schema_name then
    return new;
  end;

  if nullif(trim(coalesce(push_url, '')), '') is null
     or nullif(trim(coalesce(webhook_secret, '')), '') is null then
    return new;
  end if;

  perform net.http_post(
    url := push_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'schema', tg_table_schema,
      'record', rec,
      'old_record', old_rec
    ),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- Tetikleyici hatası mesaj veya todo kaydını bozmamalı
  return new;
end $$;

-- 1) DerinAI cevabı (ai_messages, INSERT, role = 'assistant')
drop trigger if exists push_ai_reply on public.ai_messages;
create trigger push_ai_reply
  after insert on public.ai_messages
  for each row
  when (new.role = 'assistant' and new.user_id is not null and new.conversation_id is not null)
  execute function private.on_push_event();

-- 2) Todo ataması (todos, INSERT / UPDATE assignee_id)
drop trigger if exists push_todo_assigned_insert on public.todos;
create trigger push_todo_assigned_insert
  after insert on public.todos
  for each row
  when (new.assignee_id is not null and not coalesce(new.done, false))
  execute function private.on_push_event();

drop trigger if exists push_todo_assigned_update on public.todos;
create trigger push_todo_assigned_update
  after update of assignee_id on public.todos
  for each row
  when (new.assignee_id is not null and not coalesce(new.done, false) and new.assignee_id is distinct from old.assignee_id)
  execute function private.on_push_event();

-- 3) Takım mesajında @kişi etiketi (channel_messages, INSERT)
drop trigger if exists push_channel_mention on public.channel_messages;
create trigger push_channel_mention
  after insert on public.channel_messages
  for each row
  when (position('@' in coalesce(new.content, '')) > 0 and new.team_id is not null and new.channel_id is not null)
  execute function private.on_push_event();

revoke all on function private.on_push_event() from public, anon, authenticated;
