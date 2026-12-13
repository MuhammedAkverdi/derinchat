-- 0015: Birim kaptanı yetkisi ve birimlere özel otomatik kanallar.
-- 1) unit_members.role: 'unit_captain' | 'member' (takım kaptanı her ikisini atar; birim kaptanı kendi birimine üye ekler/çıkarır)
-- 2) channels.unit_id: birim açıldığında aynı adla otomatik özel kanal açılır; yalnızca takım kaptanı + o birimin kaptanı ve üyeleri görebilir/yazabilir
-- 3) AI bağlamı (team.units): her birimin kaptanları ve üyeleri ayrı verilir.

alter table public.unit_members
  add column if not exists role text not null default 'member' check (role in ('unit_captain', 'member'));

alter table public.channels
  add column if not exists unit_id uuid references public.units (id) on delete cascade;

create unique index if not exists channels_unit_uniq
  on public.channels (unit_id) where unit_id is not null;

alter table public.channels replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.channels;
exception when duplicate_object then null;
end $$;

-- ============ 1) Yardımcı güvenlik ve kanal adı fonksiyonları ============

create or replace function private.is_unit_captain(u_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.unit_members um
    join public.team_members tm on tm.team_id = um.team_id and tm.user_id = um.user_id
    where um.unit_id = u_id
      and um.user_id = auth.uid()
      and um.role = 'unit_captain'
  );
$$;

create or replace function private.can_access_channel(c_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.channels c
    where c.id = c_id
      and private.is_member(c.team_id)
      and (
        c.unit_id is null
        or private.is_captain(c.team_id)
        or exists (
          select 1 from public.unit_members um
          where um.unit_id = c.unit_id and um.user_id = auth.uid()
        )
      )
  );
$$;

grant execute on function private.is_unit_captain(uuid), private.can_access_channel(uuid) to authenticated;

create or replace function private.unit_channel_slug(t uuid, unit_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s text;
  base text;
  candidate text;
  n int := 2;
begin
  s := coalesce(unit_name, '');
  -- Türkçe büyük harfleri doğru küçült
  s := replace(replace(replace(replace(replace(replace(replace(
    s, 'İ', 'i'), 'I', 'ı'), 'Ğ', 'ğ'), 'Ü', 'ü'), 'Ş', 'ş'), 'Ö', 'ö'), 'Ç', 'ç');
  s := lower(s);
  s := regexp_replace(s, '[^a-z0-9ğüşıöç]+', '-', 'g');
  s := regexp_replace(s, '^-+|-+$', '', 'g');
  if s = '' then s := 'birim'; end if;
  base := left(s, 32);
  candidate := base;
  while exists (select 1 from public.channels where team_id = t and name = candidate) loop
    candidate := left(base, 32 - char_length('-' || n::text)) || '-' || n::text;
    n := n + 1;
    if n > 999 then raise exception 'Kanal adı üretilemedi'; end if;
  end loop;
  return candidate;
end $$;

revoke all on function private.unit_channel_slug(uuid, text) from public, anon, authenticated;

-- ============ 2) Özel birim kanalı RLS politikaları ============

drop policy if exists "kanal: üyeler okur" on public.channels;
create policy "kanal: üyeler okur" on public.channels for select to authenticated
  using (
    private.is_member(team_id)
    and (
      unit_id is null
      or private.is_captain(team_id)
      or exists (select 1 from public.unit_members um where um.unit_id = channels.unit_id and um.user_id = auth.uid())
    )
  );

drop policy if exists "kanal: kaptan yönetir" on public.channels;
drop policy if exists "kanal: kaptan ekler" on public.channels;
drop policy if exists "kanal: kaptan günceller" on public.channels;
drop policy if exists "kanal: kaptan siler" on public.channels;
create policy "kanal: kaptan ekler" on public.channels for insert to authenticated
  with check (private.is_captain(team_id) and unit_id is null);
create policy "kanal: kaptan günceller" on public.channels for update to authenticated
  using (private.is_captain(team_id) and unit_id is null)
  with check (private.is_captain(team_id) and unit_id is null);
create policy "kanal: kaptan siler" on public.channels for delete to authenticated
  using (private.is_captain(team_id) and unit_id is null);

drop policy if exists "kanal mesajı: üyeler okur" on public.channel_messages;
create policy "kanal mesajı: üyeler okur" on public.channel_messages for select to authenticated
  using (private.can_access_channel(channel_id));

drop policy if exists "kanal mesajı: üye yazar" on public.channel_messages;
create policy "kanal mesajı: üye yazar" on public.channel_messages for insert to authenticated
  with check (
    user_id = auth.uid()
    and meta = '{}'::jsonb
    and private.can_access_channel(channel_id)
    and exists (select 1 from public.channels c where c.id = channel_id and c.team_id = channel_messages.team_id)
  );

drop policy if exists "okundu: kendi" on public.channel_reads;
create policy "okundu: kendi" on public.channel_reads for all to authenticated
  using (user_id = auth.uid() and private.can_access_channel(channel_id))
  with check (user_id = auth.uid() and private.can_access_channel(channel_id));

-- ============ 3) Birim oluşturma (otomatik özel kanal) ve birim rolü/üye yönetimi RPC'leri ============

create or replace function public.create_unit(t uuid, unit_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  n text := btrim(coalesce(unit_name, ''));
  new_id uuid;
  slug text;
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  if char_length(n) < 1 or char_length(n) > 40 then raise exception 'Birim adı 1-40 karakter olmalı'; end if;
  if (select count(*) from public.units where team_id = t) >= 20 then raise exception 'En fazla 20 birim oluşturulabilir'; end if;
  if exists (select 1 from public.units where team_id = t and lower(name) = lower(n)) then raise exception 'Bu birim zaten var'; end if;

  insert into public.units (team_id, name, created_by) values (t, n, auth.uid()) returning id into new_id;
  slug := private.unit_channel_slug(t, n);
  insert into public.channels (team_id, name, topic, unit_id)
    values (t, slug, left(n || ' birimi özel kanalı', 200), new_id);
  return new_id;
end $$;

-- Takım kaptanı: 'unit_captain' | 'member' | 'none' (kaldır)
-- Birim kaptanı (kendi biriminde): sıradan üye ekler ('member') veya sıradan üyeyi çıkarır ('none')
create or replace function public.set_unit_member(unit uuid, u uuid, member_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t uuid;
  caller_is_team_captain boolean;
  caller_is_unit_captain boolean;
  existing_role text;
  desired text := coalesce(nullif(btrim(member_role), ''), 'none');
begin
  select team_id into t from public.units where id = unit;
  if t is null then raise exception 'Birim bulunamadı'; end if;

  caller_is_team_captain := private.is_captain(t);
  caller_is_unit_captain := private.is_unit_captain(unit);
  if not caller_is_team_captain and not caller_is_unit_captain then
    raise exception 'Yalnızca takım kaptanı veya birim kaptanı';
  end if;

  if desired not in ('unit_captain', 'member', 'none') then
    raise exception 'Geçersiz birim rolü';
  end if;

  if not exists (select 1 from public.team_members where team_id = t and user_id = u) then
    raise exception 'Bu kişi takımda değil';
  end if;

  select role into existing_role from public.unit_members where unit_id = unit and user_id = u;

  if not caller_is_team_captain then
    -- Birim kaptanı birim kaptanı atayamaz veya mevcut birim kaptanını değiştiremez/çıkaramaz
    if desired = 'unit_captain' or existing_role = 'unit_captain' then
      raise exception 'Birim kaptanını yalnızca takım kaptanı değiştirebilir';
    end if;
  end if;

  if desired = 'none' then
    delete from public.unit_members where unit_id = unit and user_id = u;
    return;
  end if;

  if existing_role is null then
    if (select count(*) from public.unit_members where team_id = t and user_id = u) >= 10 then
      raise exception 'Bir üye en fazla 10 birimde olabilir';
    end if;
    insert into public.unit_members (unit_id, team_id, user_id, role) values (unit, t, u, desired);
  else
    update public.unit_members set role = desired where unit_id = unit and user_id = u;
  end if;
end $$;

revoke all on function public.set_unit_member(uuid, uuid, text) from public, anon;
grant execute on function public.set_unit_member(uuid, uuid, text) to authenticated;

-- Mevcut birimler (ör. önceden açılmış Elektronik) için eksik özel kanalları otomatik oluştur
do $$
declare
  u_rec record;
  slug text;
begin
  for u_rec in
    select u.id, u.team_id, u.name
    from public.units u
    where not exists (select 1 from public.channels c where c.unit_id = u.id)
    order by u.created_at
  loop
    slug := private.unit_channel_slug(u_rec.team_id, u_rec.name);
    insert into public.channels (team_id, name, topic, unit_id)
      values (u_rec.team_id, slug, left(u_rec.name || ' birimi özel kanalı', 200), u_rec.id);
  end loop;
end $$;

-- ============ 4) AI bağlamı: birim kaptanları ve üyeleri ayrı verilir ============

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
       'members', (select jsonb_agg(p.display_name order by p.display_name) from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = j.team_id),
       'captain', (select p.display_name from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = j.team_id and m.role = 'captain' order by m.joined_at limit 1),
       'units', coalesce((select jsonb_agg(jsonb_build_object(
           'name', u.name,
           'captains', coalesce((select jsonb_agg(p.display_name order by p.display_name) from public.unit_members um join public.profiles p on p.id = um.user_id where um.unit_id = u.id and um.role = 'unit_captain'), '[]'::jsonb),
           'members', coalesce((select jsonb_agg(p.display_name order by p.display_name) from public.unit_members um join public.profiles p on p.id = um.user_id where um.unit_id = u.id and um.role = 'member'), '[]'::jsonb))
           order by u.name) from (select id, name from public.units where team_id = j.team_id order by name limit 20) u), '[]'::jsonb)),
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

-- Eski set_member_units RPC'si artık kullanılmıyor; unit_captain rolünü bilmediği için kaldırılır
drop function if exists public.set_member_units(uuid, uuid, uuid[]);

-- ============ 5) Özel birim kanalından takım geneline todo/hafıza sızıntısını önle ============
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
  is_unit_channel boolean := j.channel_id is not null and exists (
    select 1 from public.channels c where c.id = j.channel_id and c.unit_id is not null
  );
begin
  select display_name into requester from public.profiles where id = j.requested_by;

  if not is_error and not is_unit_channel then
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
