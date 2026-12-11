-- Hafıza v2: alias ve gözden geçirme tarihi, ağırlıklı Türkçe FTS tetikleyicisi,
-- Türkçe ek soyucu sorgu + abstain eşiği, çok kullanıcılı forget güvenliği,
-- bulut sohbet özeti kaydı ve review_at güncelleme RPC'si.

-- 1) memory_notes şema genişletmesi ve kısmi indeks
alter table public.memory_notes
  add column if not exists aliases text[] not null default '{}',
  add column if not exists review_at date;

create index if not exists memory_review_due
  on public.memory_notes (team_id, review_at)
  where status = 'active' and review_at is not null;

-- 2) fts sütununu generated expression'dan çıkarıp trigger ile ağırlıklı (A/B/C) senkronize et
alter table public.memory_notes alter column fts drop expression if exists;

create or replace function private.memory_notes_fts_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.fts :=
    setweight(to_tsvector('turkish', coalesce(new.title, '') || ' ' || array_to_string(coalesce(new.aliases, '{}'), ' ')), 'A')
    || setweight(to_tsvector('turkish', array_to_string(coalesce(new.tags, '{}'), ' ')), 'B')
    || setweight(to_tsvector('turkish', coalesce(new.body, '')), 'C');
  return new;
end $$;

drop trigger if exists memory_notes_fts_sync on public.memory_notes;
create trigger memory_notes_fts_sync
  before insert or update of title, body, tags, aliases on public.memory_notes
  for each row execute function private.memory_notes_fts_sync();

-- Mevcut satırları yeni ağırlıklı tsvector ile güncelle
update public.memory_notes
set fts =
  setweight(to_tsvector('turkish', coalesce(title, '') || ' ' || array_to_string(coalesce(aliases, '{}'), ' ')), 'A')
  || setweight(to_tsvector('turkish', array_to_string(coalesce(tags, '{}'), ' ')), 'B')
  || setweight(to_tsvector('turkish', coalesce(body, '')), 'C');

-- 3) Güvenli tarih ayrıştırıcı
create or replace function private.safe_date(raw text) returns date
language plpgsql stable set search_path = '' as $$
declare
  t text := trim(coalesce(raw, ''));
  d date;
begin
  if t !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  d := t::date;
  if d < current_date - 1 or d > current_date + 3650 then return null; end if;
  return d;
exception when others then return null;
end $$;

-- 4) Türkçe ekler için güçlendirilmiş FTS sorgusu
create or replace function private.fts_query(msg text) returns tsquery
language plpgsql immutable set search_path = '' as $$
declare
  cleaned text := regexp_replace(coalesce(msg, ''), '[''’][[:alpha:]çğıöşüÇĞİÖŞÜâîûÂÎÛ]+', '', 'g');
  w text;
  part tsquery;
  acc tsquery := null;
begin
  for w in
    select tok
    from regexp_split_to_table(lower(cleaned), '[^[:alnum:]çğıöşüâîû]+') with ordinality as t(tok, ord)
    where char_length(tok) >= 3
    group by tok
    order by min(ord)
    limit 12
  loop
    part := plainto_tsquery('turkish', w);
    if part is not null and numnode(part) > 0 then
      acc := case when acc is null then part else acc || part end;
    end if;
  end loop;
  return acc;
exception when others then return null;
end $$;

-- 5) memory_write: overload belirsizliğini önlemek için 9-arg imzayı düşür, 12-arg imzayı oluştur
-- (0003 kuralı korunur: yalnızca summary ve preference kişiye özel; person dahil diğerleri takım ortak notu)
drop function if exists private.memory_write(uuid, uuid, text, text, text, text[], text[], text, uuid);

create or replace function private.memory_write(
  t uuid,
  owner_user uuid,
  note_kind text,
  note_title text,
  note_body text,
  note_tags text[],
  note_links text[],
  note_source text,
  author uuid,
  note_aliases text[] default '{}',
  note_review_at date default null,
  allow_team_supersede boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k text := case when note_kind in ('core','person','fact','preference','decision','project','summary') then note_kind else 'fact' end;
  ttl text := left(trim(coalesce(note_title, '')), 120);
  bdy text := left(trim(coalesce(note_body, '')), 4000);
  own uuid := case when k in ('summary', 'preference') then owner_user else null end;
  clean_aliases text[] := coalesce(
    (select array_agg(distinct left(trim(x), 60))
     from unnest((coalesce(note_aliases, '{}'))[1:8]) x
     where char_length(trim(x)) >= 3 and trim(x) !~ '[%_\\]'),
    '{}'
  );
  final_aliases text[];
  final_review_at date;
  old public.memory_notes;
  nid uuid;
begin
  if ttl = '' or bdy = '' then return null; end if;
  select * into old from public.memory_notes
   where team_id = t and status = 'active' and lower(title) = lower(ttl) and user_id is not distinct from own limit 1;
  if old.id is not null and old.kind = 'core' and k <> 'core' then
    return null;
  end if;
  if old.id is not null and old.user_id is null and not allow_team_supersede and old.created_by is distinct from author then
    return null;
  end if;
  final_aliases := case
    when cardinality(clean_aliases) > 0 then clean_aliases
    when old.id is not null then old.aliases
    else '{}'
  end;
  final_review_at := coalesce(note_review_at, old.review_at);
  if old.id is not null and old.body = bdy and old.aliases = final_aliases and old.review_at is not distinct from final_review_at then
    return old.id;
  end if;
  if old.id is not null then
    update public.memory_notes set status = 'superseded', updated_at = now() where id = old.id;
  end if;
  insert into public.memory_notes (team_id, user_id, kind, title, body, tags, links, aliases, review_at, supersedes, source, created_by)
  values (
    t, own, k, ttl, bdy,
    coalesce((select array_agg(distinct left(trim(both '#' from x), 40)) from unnest((coalesce(note_tags, '{}'))[1:8]) x where trim(x) <> ''), '{}'),
    coalesce((select array_agg(distinct left(trim(x), 120)) from unnest((coalesce(note_links, '{}'))[1:12]) x where trim(x) <> ''), '{}'),
    final_aliases,
    final_review_at,
    old.id,
    note_source,
    author
  )
  returning id into nid;
  return nid;
end $$;

-- 6) build_job_payload: aliases + review_at alanları, abstain eşiği ve alias eşleşmesi
create or replace function private.build_job_payload(j public.ai_jobs) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  msg text; msg_at timestamptz; requester text; q tsquery; norm_msg text; ctx jsonb;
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
                   and kind = 'summary' and status = 'active' order by updated_at desc limit 1),
      'user_message_count', (select count(*) from public.ai_messages where team_id = j.team_id and user_id = j.requested_by and role = 'user' and created_at <= msg_at));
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
  norm_msg := ' ' || regexp_replace(lower(coalesce(msg, '')), '[^[:alnum:]çğıöşüâîû]+', ' ', 'g') || ' ';
  return jsonb_build_object(
    'job', jsonb_build_object('id', j.id, 'kind', j.kind, 'attempt', j.attempts),
    'user', jsonb_build_object('id', j.requested_by, 'name', requester),
    'team', jsonb_build_object('id', j.team_id, 'name', (select name from public.teams where id = j.team_id),
       'members', (select jsonb_agg(p.display_name order by p.display_name) from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = j.team_id)),
    'message', msg,
    'context', ctx,
    'open_todos', coalesce((select jsonb_agg(text) from (select text from public.todos where team_id = j.team_id and not done order by created_at desc limit 40) t), '[]'),
    'core_notes', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', body, 'links', links, 'aliases', aliases, 'review_at', review_at) order by kind)
       from public.memory_notes where team_id = j.team_id and status = 'active'
         and kind = 'core' and user_id is null), '[]'),
    'related_notes', coalesce((
       select jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', body, 'links', links, 'aliases', aliases, 'review_at', review_at))
       from (
         select kind, title, body, links, aliases, review_at
         from (
           select kind, title, body, links, aliases, review_at, fts, updated_at,
             exists (
               select 1 from unnest(aliases) a
               where char_length(a) >= 3 and a !~ '[%_\\]'
                 and strpos(norm_msg, ' ' || lower(a) || ' ') > 0
             ) as alias_hit
           from public.memory_notes
           where team_id = j.team_id and status = 'active' and kind not in ('core', 'summary')
             and (user_id is null or user_id = j.requested_by)
         ) m
         where (q is not null and fts @@ q and ts_rank_cd(fts, q) >= 0.05) or alias_hit
         order by
           (case when q is not null and fts @@ q then ts_rank_cd(fts, q) else 0 end
            + case when alias_hit then 0.5 else 0 end) desc,
           updated_at desc
         limit 6
       ) r), '[]'::jsonb));
end $$;

-- 7) complete_job: aliases/review_at desteği + çok kullanıcılı forget güvenliği
create or replace function private.complete_job(j public.ai_jobs, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  is_error boolean := coalesce((result ->> 'error')::boolean, false);
  reply text := left(coalesce(nullif(trim(result ->> 'reply'), ''), '…'), 8000);
  added jsonb := '[]';
  item jsonb; op jsonb; txt text; tid uuid; n int := 0; forget_count int := 0; requester text;
  is_requester_captain boolean := exists (
    select 1 from public.team_members tm
    where tm.team_id = j.team_id and tm.user_id = j.requested_by and tm.role = 'captain'
  );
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
        continue when forget_count >= 2;
        forget_count := forget_count + 1;
        update public.memory_notes set status = 'forgotten', updated_at = now()
         where team_id = j.team_id and status = 'active' and kind not in ('core')
           and lower(title) = lower(trim(op ->> 'title'))
           and (user_id = j.requested_by or (user_id is null and is_requester_captain));
      elsif op ->> 'op' in ('add', 'update') and coalesce(op ->> 'kind', 'fact') not in ('core', 'summary') then
        perform private.memory_write(
          j.team_id,
          j.requested_by,
          coalesce(op ->> 'kind', 'fact'),
          op ->> 'title',
          op ->> 'body',
          private.json_text_array(op -> 'tags'),
          private.json_text_array(op -> 'links'),
          j.kind || ':' || j.message_id,
          j.requested_by,
          private.json_text_array(op -> 'aliases'),
          private.safe_date(op ->> 'review_at'),
          allow_team_supersede => is_requester_captain
        );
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

-- 8) Bulut işçisi için sohbet özeti kaydetme RPC'si (SADECE service_role)
create or replace function public.cloud_save_summary(t uuid, target_user uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  nm text;
  trimmed text := array_to_string((string_to_array(coalesce(body, ''), E'\n'))[1:40], E'\n');
begin
  if not exists (select 1 from public.team_members where team_id = t and user_id = target_user) then
    raise exception 'Kişi takımda değil';
  end if;
  select coalesce(nullif(trim(display_name), ''), 'Üye') into nm from public.profiles where id = target_user;
  nm := coalesce(nm, 'Üye');
  perform private.memory_write(
    t, target_user, 'summary', 'Sohbet özeti: ' || nm,
    trimmed, '{özet}', array['Kişi: ' || nm], 'özet', target_user
  );
end $$;

-- 9) Hafıza notu unutma ve gözden geçirme tarihi güncelleme RPC'leri (NULL-safe yetki kontrolü)
create or replace function public.forget_memory(note uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.memory_notes;
begin
  select * into n from public.memory_notes where id = note and status = 'active';
  if n.id is null then raise exception 'Not bulunamadı'; end if;
  if n.kind = 'core' then raise exception 'Çekirdek not silinemez'; end if;
  if not (private.is_member(n.team_id) and (coalesce(n.user_id = auth.uid(), false) or private.is_captain(n.team_id))) then
    raise exception 'Yetki yok';
  end if;
  update public.memory_notes set status = 'forgotten', updated_at = now() where id = note;
end $$;

create or replace function public.set_memory_review(note uuid, next_review date) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.memory_notes;
begin
  select * into n from public.memory_notes where id = note and status = 'active';
  if n.id is null then raise exception 'Not bulunamadı'; end if;
  if not (private.is_member(n.team_id) and (coalesce(n.user_id = auth.uid(), false) or private.is_captain(n.team_id))) then
    raise exception 'Yetki yok';
  end if;
  update public.memory_notes set review_at = next_review, updated_at = now() where id = note;
end $$;

-- 10) Yetkiler
revoke all on function
  private.safe_date(text),
  private.memory_notes_fts_sync(),
  private.memory_write(uuid, uuid, text, text, text, text[], text[], text, uuid, text[], date, boolean),
  private.fts_query(text),
  private.build_job_payload(public.ai_jobs),
  private.complete_job(public.ai_jobs, jsonb)
from public, anon, authenticated;

revoke all on function public.cloud_save_summary(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cloud_save_summary(uuid, uuid, text) to service_role;

revoke all on function public.forget_memory(uuid) from public, anon;
grant execute on function public.forget_memory(uuid) to authenticated;

revoke all on function public.set_memory_review(uuid, date) from public, anon;
grant execute on function public.set_memory_review(uuid, date) to authenticated;
