-- Köprü RPC'leri ve hafıza mantığı.
-- Köprü giriş yapmaz; yalnızca kendi jetonuyla bu fonksiyonları çağırır (anon anahtar + jeton).

create or replace function private.memory_write(t uuid, owner_user uuid, note_kind text, note_title text, note_body text,
  note_tags text[], note_links text[], note_source text, author uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k text := case when note_kind in ('core','person','fact','preference','decision','project','summary') then note_kind else 'fact' end;
  ttl text := left(trim(coalesce(note_title, '')), 120);
  bdy text := left(trim(coalesce(note_body, '')), 4000);
  own uuid := case when k in ('person', 'summary', 'preference') then owner_user else null end;
  old public.memory_notes;
  nid uuid;
begin
  if ttl = '' or bdy = '' then return null; end if;
  select * into old from public.memory_notes
   where team_id = t and status = 'active' and lower(title) = lower(ttl) and user_id is not distinct from own limit 1;
  if old.id is not null and old.body = bdy then return old.id; end if;
  if old.id is not null then update public.memory_notes set status = 'superseded', updated_at = now() where id = old.id; end if;
  insert into public.memory_notes (team_id, user_id, kind, title, body, tags, links, supersedes, source, created_by)
  values (t, own, k, ttl, bdy,
          coalesce((select array_agg(distinct left(trim(both '#' from x), 40)) from unnest(note_tags[1:8]) x where trim(x) <> ''), '{}'),
          coalesce((select array_agg(distinct left(trim(x), 120)) from unnest(note_links[1:12]) x where trim(x) <> ''), '{}'),
          old.id, note_source, author)
  returning id into nid;
  return nid;
end $$;

create or replace function private.bridge_by_token(tok text) returns public.bridges
language plpgsql stable security definer set search_path = '' as $$
declare b public.bridges;
begin
  select * into b from public.bridges where token_hash = encode(extensions.digest(coalesce(tok, ''), 'sha256'), 'hex');
  if b.id is null then raise exception 'Geçersiz köprü jetonu' using errcode = '28000'; end if;
  return b;
end $$;

-- Mesajdaki kelimelerden Türkçe tam metin sorgusu (önek eşleşmeli, VEYA ile)
create or replace function private.fts_query(msg text) returns tsquery
language plpgsql immutable set search_path = '' as $$
declare q text;
begin
  select string_agg(w || ':*', ' | ') into q from (
    select distinct w from regexp_split_to_table(lower(coalesce(msg, '')), '[^[:alnum:]]+') w where char_length(w) >= 3 limit 12) s;
  if q is null then return null; end if;
  return to_tsquery('turkish', q);
exception when others then return null;
end $$;

create or replace function private.json_text_array(j jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end) x;
$$;

-- Köprü yaşıyor: bilgisini güncelle, takımın AI hesaplarını döndür
create or replace function public.bridge_heartbeat(tok text, info jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bridges := private.bridge_by_token(tok);
begin
  update public.bridges set last_seen = now(),
    public_key = coalesce(info -> 'public_key', public_key),
    providers = coalesce(info -> 'providers', providers),
    version = coalesce(info ->> 'version', version)
  where id = b.id;
  return jsonb_build_object(
    'bridge_id', b.id, 'team_id', b.team_id,
    'team_name', (select name from public.teams where id = b.team_id),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'label', a.label, 'model', a.model,
        'base_url', a.base_url, 'secret_enc', a.secret_enc, 'is_main', a.is_main, 'is_fallback', a.is_fallback) order by a.is_main desc, a.created_at)
      from public.ai_accounts a where a.team_id = b.team_id), '[]'));
end $$;

-- Sıradaki işi al ve AI'ın ihtiyaç duyduğu bağlamı tek pakette döndür
create or replace function public.bridge_claim_job(tok text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bridges := private.bridge_by_token(tok);
  j public.ai_jobs;
  msg text; msg_at timestamptz; requester text; q tsquery; ctx jsonb;
begin
  update public.bridges set last_seen = now() where id = b.id;
  -- takılı kalan işleri geri al, çok denenenleri hataya düşür
  update public.ai_jobs set status = 'error', error = 'Zaman aşımı', finished_at = now()
   where team_id = b.team_id and ((status = 'running' and claimed_at < now() - interval '3 minutes' and attempts >= 3)
                                   or (status = 'queued' and created_at < now() - interval '1 hour'));
  update public.ai_jobs set status = 'queued'
   where team_id = b.team_id and status = 'running' and claimed_at < now() - interval '3 minutes';

  select * into j from public.ai_jobs where team_id = b.team_id and status = 'queued'
   order by created_at limit 1 for update skip locked;
  if j.id is null then return null; end if;
  update public.ai_jobs set status = 'running', attempts = attempts + 1, claimed_at = now(), bridge_id = b.id where id = j.id;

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
    'job', jsonb_build_object('id', j.id, 'kind', j.kind, 'attempt', j.attempts + 1),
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

-- Sonucu yaz: cevap mesajı, todo'lar, hafıza işlemleri
create or replace function public.bridge_complete_job(tok text, job uuid, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bridges := private.bridge_by_token(tok);
  j public.ai_jobs;
  is_error boolean := coalesce((result ->> 'error')::boolean, false);
  reply text := left(coalesce(nullif(trim(result ->> 'reply'), ''), '…'), 8000);
  added jsonb := '[]';
  item jsonb; op jsonb; txt text; tid uuid; n int := 0; requester text;
begin
  select * into j from public.ai_jobs where id = job and team_id = b.team_id and status = 'running' for update;
  if j.id is null then raise exception 'İş bulunamadı ya da zaten bitti'; end if;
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

create or replace function public.bridge_set_summary(tok text, target_user uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bridges := private.bridge_by_token(tok); nm text;
begin
  if not exists (select 1 from public.team_members where team_id = b.team_id and user_id = target_user) then raise exception 'Kişi takımda değil'; end if;
  select display_name into nm from public.profiles where id = target_user;
  perform private.memory_write(b.team_id, target_user, 'summary', 'Sohbet özeti: ' || nm,
    array_to_string((string_to_array(body, E'\n'))[1:40], E'\n'), '{özet}', array['Kişi: ' || nm], 'özet', target_user);
end $$;

create or replace function public.bridge_export_memory(tok text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.bridges := private.bridge_by_token(tok);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'tags', n.tags,
     'links', n.links, 'status', n.status, 'supersedes', n.supersedes, 'owner', p.display_name, 'source', n.source,
     'created_at', n.created_at, 'updated_at', n.updated_at) order by n.created_at)
   from public.memory_notes n left join public.profiles p on p.id = n.user_id where n.team_id = b.team_id), '[]');
end $$;

create or replace function public.bridge_report_account(tok text, account uuid, err text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bridges := private.bridge_by_token(tok);
begin
  update public.ai_accounts set last_error = left(err, 500) where id = account and team_id = b.team_id;
end $$;

-- Üyeler için: AI çevrimiçi mi, ana AI hangisi
create or replace function public.team_ai_status(t uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(t) then raise exception 'Yetki yok'; end if;
  return jsonb_build_object(
    'online', exists (select 1 from public.bridges where team_id = t and last_seen > now() - interval '45 seconds'),
    'last_seen', (select max(last_seen) from public.bridges where team_id = t),
    'main', (select jsonb_build_object('label', label, 'kind', kind, 'model', model) from public.ai_accounts where team_id = t and is_main));
end $$;

revoke all on function public.bridge_heartbeat(text, jsonb), public.bridge_claim_job(text), public.bridge_complete_job(text, uuid, jsonb),
  public.bridge_set_summary(text, uuid, text), public.bridge_export_memory(text), public.bridge_report_account(text, uuid, text),
  public.team_ai_status(uuid) from public;
grant execute on function public.bridge_heartbeat(text, jsonb), public.bridge_claim_job(text), public.bridge_complete_job(text, uuid, jsonb),
  public.bridge_set_summary(text, uuid, text), public.bridge_export_memory(text), public.bridge_report_account(text, uuid, text) to anon, authenticated;
grant execute on function public.team_ai_status(uuid) to authenticated;
revoke all on function private.memory_write(uuid, uuid, text, text, text, text[], text[], text, uuid), private.bridge_by_token(text),
  private.fts_query(text), private.json_text_array(jsonb) from public;
