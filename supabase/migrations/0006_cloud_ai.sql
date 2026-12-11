-- Bulut AI: Vertex AI (Gemini) hesap türü, ortak iş paketleme/tamamlama yardımcıları,
-- service_role bulut RPC'leri ve pg_net + Vault tetikleyicisi.

create extension if not exists pg_net with schema extensions;

-- 1) ai_accounts.kind kısıtına 'vertex' ekle (mevcut tüm türler korunur)
alter table public.ai_accounts drop constraint if exists ai_accounts_kind_check;
alter table public.ai_accounts add constraint ai_accounts_kind_check
  check (kind in ('vertex', 'codex', 'opencode', 'anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'demo'));

-- 2) Ortak iş bağlamı paketleme (köprü ve bulut aynı paketi üretir)
create or replace function private.build_job_payload(j public.ai_jobs) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  msg text; msg_at timestamptz; requester text; q tsquery; ctx jsonb;
begin
  select display_name into requester from public.profiles where id = j.requested_by;

  if j.kind = 'ai_chat' then
    select content, created_at into msg, msg_at from public.ai_messages where id = j.message_id;
    ctx := jsonb_build_object(
      'history', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'content', content) order by created_at)
         from (select role, content, created_at from public.ai_messages
               where conversation_id = j.conversation_id and created_at < msg_at order by created_at desc limit 12) h), '[]'),
      'conversation_title', (select title from public.conversations where id = j.conversation_id),
      'summary', (select body from public.memory_notes where team_id = j.team_id and user_id = j.requested_by
                   and kind = 'summary' and status = 'active' limit 1),
      'user_message_count', (select count(*) from public.ai_messages where team_id = j.team_id and user_id = j.requested_by and role = 'user'));
  else
    select content, created_at into msg, msg_at from public.channel_messages where id = j.message_id;
    ctx := jsonb_build_object(
      'channel', (select name from public.channels where id = j.channel_id),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('who', who, 'content', content) order by created_at)
         from (select coalesce(p.display_name, 'DerinAI') who, m.content, m.created_at from public.channel_messages m
               left join public.profiles p on p.id = m.user_id
               where m.channel_id = j.channel_id and m.created_at < msg_at order by m.created_at desc limit 20) r), '[]'));
  end if;

  q := private.fts_query(msg);
  return jsonb_build_object(
    'job', jsonb_build_object('id', j.id, 'kind', j.kind, 'attempt', j.attempts),
    'user', jsonb_build_object('id', j.requested_by, 'name', requester),
    'team', jsonb_build_object('id', j.team_id, 'name', (select name from public.teams where id = j.team_id),
       'members', (select jsonb_agg(p.display_name order by p.display_name) from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = j.team_id)),
    'message', msg,
    'context', ctx,
    'open_todos', coalesce((select jsonb_agg(text) from (select text from public.todos where team_id = j.team_id and not done order by created_at desc limit 40) t), '[]'),
    'core_notes', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', body, 'links', links) order by kind)
       from public.memory_notes where team_id = j.team_id and status = 'active'
         and ((kind = 'core' and user_id is null) or (kind = 'person' and user_id = j.requested_by))), '[]'),
    'related_notes', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', body, 'links', links))
       from (select kind, title, body, links from public.memory_notes
             where team_id = j.team_id and status = 'active' and kind not in ('core', 'summary')
               and (user_id is null or user_id = j.requested_by)
               and (q is null or fts @@ q)
             order by case when q is null then 0 else ts_rank(fts, q) end desc, updated_at desc
             limit case when q is null then 3 else 6 end) r), '[]'));
end $$;

-- 3) Ortak iş tamamlama mantığı (cevap, todo, hafıza, başlık)
create or replace function private.complete_job(j public.ai_jobs, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  is_error boolean := coalesce((result ->> 'error')::boolean, false);
  reply text := left(coalesce(nullif(trim(result ->> 'reply'), ''), '…'), 8000);
  added jsonb := '[]';
  item jsonb; op jsonb; txt text; tid uuid; n int := 0; requester text;
begin
  select display_name into requester from public.profiles where id = j.requested_by;

  if not is_error then
    for item in select * from jsonb_array_elements(case when jsonb_typeof(result -> 'todos') = 'array' then result -> 'todos' else '[]' end) loop
      exit when n >= 10;
      txt := left(trim(coalesce(case when jsonb_typeof(item) = 'string' then item #>> '{}' else item ->> 'text' end, '')), 300);
      continue when char_length(txt) < 3;
      continue when exists (select 1 from public.todos where team_id = j.team_id and not done
        and regexp_replace(lower(text), '[^[:alnum:]]+', ' ', 'g') = regexp_replace(lower(txt), '[^[:alnum:]]+', ' ', 'g'));
      insert into public.todos (team_id, text, raw_text, source, source_ref)
      values (j.team_id, txt, left(item ->> 'quote', 1000),
              case when j.kind = 'ai_chat' then 'ai_chat' else 'team_chat' end,
              jsonb_strip_nulls(jsonb_build_object('conversation_id', j.conversation_id, 'channel_id', j.channel_id, 'message_id', j.message_id)))
      returning id into tid;
      insert into public.todo_authors (todo_id, team_id, user_id) values (tid, j.team_id, j.requested_by);
      added := added || jsonb_build_object('id', tid, 'text', txt);
      n := n + 1;
    end loop;

    n := 0;
    for op in select * from jsonb_array_elements(case when jsonb_typeof(result -> 'memory') = 'array' then result -> 'memory' else '[]' end) loop
      exit when n >= 5;
      n := n + 1;
      if op ->> 'op' = 'forget' then
        update public.memory_notes set status = 'forgotten', updated_at = now()
         where team_id = j.team_id and status = 'active' and kind not in ('core')
           and lower(title) = lower(trim(op ->> 'title')) and (user_id is null or user_id = j.requested_by);
      elsif op ->> 'op' in ('add', 'update') and coalesce(op ->> 'kind', 'fact') not in ('core', 'summary') then
        perform private.memory_write(j.team_id, j.requested_by, coalesce(op ->> 'kind', 'fact'), op ->> 'title', op ->> 'body',
          private.json_text_array(op -> 'tags'), private.json_text_array(op -> 'links'), j.kind || ':' || j.message_id, j.requested_by);
      end if;
    end loop;

    if j.kind = 'ai_chat' and nullif(trim(result ->> 'title'), '') is not null then
      update public.conversations set title = left(trim(result ->> 'title'), 80) where id = j.conversation_id and title = 'Yeni sohbet';
    end if;
  end if;

  if j.kind = 'ai_chat' then
    insert into public.ai_messages (conversation_id, team_id, user_id, role, content, meta)
    values (j.conversation_id, j.team_id, j.requested_by, 'assistant', reply,
            jsonb_build_object('provider', result ->> 'provider', 'added', added, 'error', is_error, 'job_id', j.id));
  else
    insert into public.channel_messages (channel_id, team_id, user_id, content, meta)
    values (j.channel_id, j.team_id, null, reply,
            jsonb_build_object('provider', result ->> 'provider', 'added', added, 'error', is_error, 'for', requester,
                               'for_id', j.requested_by, 'reply_to', j.message_id, 'job_id', j.id));
  end if;

  update public.ai_jobs set status = case when is_error then 'error' else 'done' end,
         error = case when is_error then left(reply, 500) end, finished_at = now() where id = j.id;
  return jsonb_build_object('added', added);
end $$;

-- 4) Köprü RPC'leri: ortak yardımcıları kullanır; ana hesap vertex ise ilk 60 sn köprü işi almaz
create or replace function public.bridge_claim_job(tok text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bridges := private.bridge_by_token(tok);
  j public.ai_jobs;
begin
  update public.bridges set last_seen = now() where id = b.id;
  -- takılı kalan işleri geri al, çok denenenleri hataya düşür
  update public.ai_jobs set status = 'error', error = 'Zaman aşımı', finished_at = now()
   where team_id = b.team_id and ((status = 'running' and claimed_at < now() - interval '3 minutes' and attempts >= 3)
                                   or (status = 'queued' and created_at < now() - interval '1 hour'));
  update public.ai_jobs set status = 'queued'
   where team_id = b.team_id and status = 'running' and claimed_at < now() - interval '3 minutes';

  select * into j from public.ai_jobs
   where team_id = b.team_id and status = 'queued'
     and (
       not exists (select 1 from public.ai_accounts a where a.team_id = b.team_id and a.is_main and a.kind = 'vertex')
       or attempts > 0
       or created_at < now() - interval '60 seconds'
     )
   order by created_at limit 1 for update skip locked;
  if j.id is null then return null; end if;
  update public.ai_jobs set status = 'running', attempts = attempts + 1, claimed_at = now(), bridge_id = b.id
   where id = j.id returning * into j;
  return private.build_job_payload(j);
end $$;

create or replace function public.bridge_complete_job(tok text, job uuid, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bridges := private.bridge_by_token(tok);
  j public.ai_jobs;
begin
  select * into j from public.ai_jobs where id = job and team_id = b.team_id and status = 'running' for update;
  if j.id is null then raise exception 'İş bulunamadı ya da zaten bitti'; end if;
  return private.complete_job(j, result);
end $$;

-- 5) Bulut Edge Function RPC'leri: SADECE service_role çalıştırabilir
create or replace function public.cloud_claim_job(job uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  j public.ai_jobs;
begin
  select * into j from public.ai_jobs
   where id = job and status = 'queued'
     and exists (select 1 from public.ai_accounts a where a.team_id = ai_jobs.team_id and a.is_main and a.kind = 'vertex')
   for update skip locked;
  if j.id is null then return null; end if;
  update public.ai_jobs set status = 'running', attempts = attempts + 1, claimed_at = now(), bridge_id = null
   where id = j.id returning * into j;
  return private.build_job_payload(j);
end $$;

create or replace function public.cloud_complete_job(job uuid, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  j public.ai_jobs;
begin
  select * into j from public.ai_jobs where id = job and status = 'running' and bridge_id is null for update;
  if j.id is null then raise exception 'İş bulunamadı ya da zaten bitti'; end if;
  return private.complete_job(j, result);
end $$;

-- Ana hesap bulut (vertex) ise takım AI durumu çevrimiçi görünür
create or replace function public.team_ai_status(t uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(t) then raise exception 'Yetki yok'; end if;
  return jsonb_build_object(
    'online', exists (select 1 from public.bridges where team_id = t and last_seen > now() - interval '45 seconds')
              or exists (select 1 from public.ai_accounts where team_id = t and is_main and kind = 'vertex'),
    'last_seen', (select max(last_seen) from public.bridges where team_id = t),
    'main', (select jsonb_build_object('label', label, 'kind', kind, 'model', model) from public.ai_accounts where team_id = t and is_main));
end $$;

-- 6) ai_jobs insert tetikleyicisi: ana hesap vertex ise pg_net ile Edge Function'ı çağır
create or replace function private.on_ai_job_cloud() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  worker_url text;
  worker_secret text;
begin
  if new.status <> 'queued' then return new; end if;
  if not exists (
    select 1 from public.ai_accounts a
     where a.team_id = new.team_id and a.is_main and a.kind = 'vertex'
  ) then
    return new;
  end if;

  if not exists (select 1 from pg_catalog.pg_namespace where nspname = 'net') then
    return new;
  end if;

  begin
    select decrypted_secret into worker_url
      from vault.decrypted_secrets where name = 'ai_worker_url' limit 1;
    select decrypted_secret into worker_secret
      from vault.decrypted_secrets where name = 'ai_worker_secret' limit 1;
  exception when undefined_table or invalid_schema_name then
    return new;
  end;

  if nullif(trim(coalesce(worker_url, '')), '') is null
     or nullif(trim(coalesce(worker_secret, '')), '') is null then
    return new;
  end if;

  perform net.http_post(
    url := worker_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', worker_secret
    ),
    body := jsonb_build_object('job_id', new.id),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- Tetikleyici hatası kuyruğu veya mesaj kaydını bozmamalı
  return new;
end $$;

drop trigger if exists ai_job_cloud_dispatch on public.ai_jobs;
create trigger ai_job_cloud_dispatch
  after insert on public.ai_jobs
  for each row execute function private.on_ai_job_cloud();

-- Yetkiler: private yardımcılar kapalı, cloud_* sadece service_role
revoke all on function private.build_job_payload(public.ai_jobs), private.complete_job(public.ai_jobs, jsonb),
  private.on_ai_job_cloud() from public, anon, authenticated;
revoke all on function public.cloud_claim_job(uuid), public.cloud_complete_job(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cloud_claim_job(uuid), public.cloud_complete_job(uuid, jsonb) to service_role;
