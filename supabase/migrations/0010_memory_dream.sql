-- Hafıza Rüya (Dream) taraması: ortak hafıza notlarını periyodik/manuel gözden geçirme,
-- birleştirme/güncelleme/arşivleme/görev önerisi üretme ve kaptan onayıyla atomik uygulama.

-- ============ 1) Tablolar ve İndeksler ============

create table if not exists public.memory_reviews (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  summary text,
  error text,
  provider text,
  note_count int not null default 0,
  todo_count int not null default 0,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create index if not exists memory_reviews_team
  on public.memory_reviews (team_id, created_at desc);

create table if not exists public.memory_review_items (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.memory_reviews (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  action text not null check (action in ('merge', 'update', 'archive', 'review_clear', 'add_todo')),
  status text not null default 'pending' check (status in ('pending', 'applied', 'dismissed')),
  reason text not null,
  target_note_id uuid references public.memory_notes (id) on delete set null,
  secondary_note_ids uuid[] not null default '{}',
  proposed_kind text check (proposed_kind is null or proposed_kind in ('person', 'fact', 'decision', 'project')),
  proposed_title text,
  proposed_body text,
  proposed_tags text[] not null default '{}',
  proposed_aliases text[] not null default '{}',
  proposed_review_at date,
  proposed_todo_text text,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists memory_review_items_rev
  on public.memory_review_items (review_id, created_at);

create index if not exists memory_review_items_pending
  on public.memory_review_items (team_id, status)
  where status = 'pending';

-- ============ 2) RLS (yalnızca kaptan SELECT; doğrudan yazma kapalı) ============

alter table public.memory_reviews enable row level security;
alter table public.memory_review_items enable row level security;

drop policy if exists "hafıza taraması: kaptan okur" on public.memory_reviews;
create policy "hafıza taraması: kaptan okur"
  on public.memory_reviews for select to authenticated
  using (private.is_captain(team_id));

drop policy if exists "hafıza önerisi: kaptan okur" on public.memory_review_items;
create policy "hafıza önerisi: kaptan okur"
  on public.memory_review_items for select to authenticated
  using (private.is_captain(team_id));

revoke all on public.memory_reviews, public.memory_review_items from authenticated, anon;
grant select on public.memory_reviews, public.memory_review_items to authenticated;

-- ============ 3) Yardımcılar ve Bulut Tetikleyicisi ============

create or replace function private.safe_uuid(raw text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare
  t text := trim(coalesce(raw, ''));
begin
  if t = '' then return null; end if;
  return t::uuid;
exception when invalid_text_representation then
  return null;
end $$;

create or replace function private.on_memory_review_cloud() returns trigger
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
    body := jsonb_build_object('action', 'dream', 'review_id', new.id),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- Tetikleyici hatası tarama kaydını bozmamalı
  return new;
end $$;

drop trigger if exists memory_review_cloud_dispatch on public.memory_reviews;
create trigger memory_review_cloud_dispatch
  after insert on public.memory_reviews
  for each row execute function private.on_memory_review_cloud();

-- ============ 4) RPC'ler ============

-- 4.1) Kaptan tarama başlatır (idempotent + zaman aşımı temizliği + hız limiti)
create or replace function public.start_memory_review(t uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  rev_id uuid;
begin
  if not private.is_captain(t) then
    raise exception 'Sadece takım kaptanı hafıza taraması başlatabilir';
  end if;
  if not exists (
    select 1 from public.ai_accounts where team_id = t and is_main and kind = 'vertex'
  ) then
    raise exception 'Bulut AI (Vertex AI) bağlı değil';
  end if;

  -- Eşzamanlı çift tıklamalarda aynı takım için yarışı engelle
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('memory_review:' || t::text));

  update public.memory_reviews
     set status = 'error', error = 'Zaman aşımı', finished_at = now()
   where team_id = t
     and status in ('queued', 'running')
     and coalesce(started_at, created_at) < now() - interval '3 minutes';

  select id into existing_id
    from public.memory_reviews
   where team_id = t and status in ('queued', 'running')
   order by created_at desc
   limit 1;
  if existing_id is not null then
    return existing_id;
  end if;

  if (
    select count(*) from public.memory_reviews
     where team_id = t and created_at > now() - interval '5 minutes'
  ) >= 3 then
    raise exception 'Çok sık tarama başlatıldı; birkaç dakika sonra tekrar dene';
  end if;

  insert into public.memory_reviews (team_id, requested_by)
  values (t, auth.uid())
  returning id into rev_id;

  return rev_id;
end $$;

-- 4.2) Bulut işçisi taramayı üstlenir (SADECE service_role, kişisel notlar ASLA dahil edilmez)
create or replace function public.cloud_claim_memory_review(rev uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.memory_reviews;
  v_team_name text;
  v_today_date date := (now() at time zone 'Europe/Istanbul')::date;
  v_today text := to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD');
  v_core_notes jsonb;
  v_notes jsonb;
  v_open_todos jsonb;
  v_note_count int;
  v_todo_count int;
begin
  select * into r
    from public.memory_reviews
   where id = rev
     and status = 'queued'
     and exists (
       select 1 from public.ai_accounts a
        where a.team_id = memory_reviews.team_id and a.is_main and a.kind = 'vertex'
     )
   for update skip locked;

  if r.id is null then
    return null;
  end if;

  update public.memory_reviews
     set status = 'running', started_at = now()
   where id = r.id;

  select name into v_team_name from public.teams where id = r.team_id;

  select coalesce(
    (select jsonb_agg(
      jsonb_build_object(
        'kind', kind,
        'title', title,
        'body', body,
        'links', links,
        'aliases', aliases,
        'review_at', review_at
      ) order by updated_at desc
    )
    from public.memory_notes
    where team_id = r.team_id
      and status = 'active'
      and kind = 'core'
      and user_id is null),
    '[]'::jsonb
  ) into v_core_notes;

  select coalesce(
    (select jsonb_agg(
      jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'title', n.title,
        'body', n.body,
        'tags', n.tags,
        'links', n.links,
        'aliases', n.aliases,
        'review_at', n.review_at,
        'updated_at', n.updated_at
      ) order by n.due_rank asc, n.due_date asc nulls last, n.updated_at desc
    )
    from (
      select
        id, kind, title, body, tags, links, aliases, review_at, updated_at,
        case when review_at is not null and review_at <= v_today_date then 0 else 1 end as due_rank,
        case when review_at is not null and review_at <= v_today_date then review_at else null end as due_date
      from public.memory_notes
      where team_id = r.team_id
        and status = 'active'
        and user_id is null
        and kind not in ('core', 'summary')
      order by
        case when review_at is not null and review_at <= v_today_date then 0 else 1 end asc,
        case when review_at is not null and review_at <= v_today_date then review_at else null end asc nulls last,
        updated_at desc
      limit 40
    ) n),
    '[]'::jsonb
  ) into v_notes;

  select coalesce(
    (select jsonb_agg(t.text order by t.created_at desc)
     from (
       select text, created_at
       from public.todos
       where team_id = r.team_id and not done
       order by created_at desc
       limit 40
     ) t),
    '[]'::jsonb
  ) into v_open_todos;

  v_note_count := jsonb_array_length(v_notes);
  v_todo_count := jsonb_array_length(v_open_todos);

  update public.memory_reviews
     set note_count = v_note_count, todo_count = v_todo_count
   where id = r.id;

  return jsonb_build_object(
    'review', jsonb_build_object(
      'id', r.id,
      'team_id', r.team_id,
      'team_name', coalesce(v_team_name, '')
    ),
    'today', v_today,
    'core_notes', v_core_notes,
    'notes', v_notes,
    'open_todos', v_open_todos
  );
end $$;

-- 4.3) Bulut işçisi tarama sonucunu DB-tarafı sıkı doğrulamayla kaydeder (SADECE service_role)
create or replace function public.cloud_complete_memory_review(rev uuid, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.memory_reviews;
  is_err boolean := case
    when jsonb_typeof(payload -> 'error') = 'boolean' then (payload ->> 'error')::boolean
    else false
  end;
  item jsonb;
  v_action text;
  v_reason text;
  v_target_id uuid;
  v_secondary_ids uuid[];
  v_kind text;
  v_title text;
  v_body text;
  v_tags text[];
  v_aliases text[];
  v_review_at date;
  v_todo_text text;
  inserted_count int := 0;
begin
  select * into r from public.memory_reviews where id = rev and status = 'running' for update;
  if r.id is null then
    raise exception 'Hafıza taraması bulunamadı veya çalışmıyor';
  end if;

  if is_err then
    update public.memory_reviews
       set status = 'error',
           provider = left(nullif(trim(payload ->> 'provider'), ''), 100),
           error = left(coalesce(nullif(trim(payload ->> 'error_message'), ''), 'Analiz başarısız'), 500),
           finished_at = now()
     where id = r.id;
    return;
  end if;

  for item in
    select *
    from jsonb_array_elements(
      case when jsonb_typeof(payload -> 'items') = 'array' then payload -> 'items' else '[]'::jsonb end
    )
  loop
    exit when inserted_count >= 8;
    continue when jsonb_typeof(item) <> 'object';

    v_action := trim(coalesce(item ->> 'action', ''));
    continue when v_action not in ('merge', 'update', 'archive', 'review_clear', 'add_todo');

    v_reason := left(trim(coalesce(item ->> 'reason', '')), 500);
    continue when char_length(v_reason) < 1;

    v_target_id := null;
    v_secondary_ids := '{}';

    if v_action in ('merge', 'update', 'archive', 'review_clear') then
      v_target_id := private.safe_uuid(item ->> 'target_note_id');
      continue when v_target_id is null;
      continue when not exists (
        select 1 from public.memory_notes
         where id = v_target_id
           and team_id = r.team_id
           and status = 'active'
           and user_id is null
           and kind not in ('core', 'summary')
      );
    end if;

    v_kind := trim(coalesce(item ->> 'proposed_kind', ''));
    if v_kind not in ('person', 'fact', 'decision', 'project') or v_action not in ('merge', 'update') then
      v_kind := null;
    end if;

    v_title := left(nullif(trim(coalesce(item ->> 'proposed_title', '')), ''), 120);
    v_body := left(nullif(trim(coalesce(item ->> 'proposed_body', '')), ''), 4000);
    v_review_at := private.safe_date(item ->> 'proposed_review_at');
    v_todo_text := left(nullif(trim(coalesce(item ->> 'proposed_todo_text', '')), ''), 300);

    select coalesce(
      (select array_agg(distinct left(trim(both '#' from trim(x)), 40))
         from unnest((private.json_text_array(item -> 'proposed_tags'))[1:8]) x
        where trim(both '#' from trim(x)) <> ''),
      '{}'
    ) into v_tags;

    select coalesce(
      (select array_agg(distinct left(trim(x), 60))
         from unnest((private.json_text_array(item -> 'proposed_aliases'))[1:8]) x
        where char_length(trim(x)) >= 3 and trim(x) !~ '[%_\\]'),
      '{}'
    ) into v_aliases;

    if v_action = 'merge' then
      select coalesce(array_agg(id), '{}')
        into v_secondary_ids
        from (
          select distinct mn.id
          from jsonb_array_elements_text(
            case when jsonb_typeof(item -> 'secondary_note_ids') = 'array'
                 then item -> 'secondary_note_ids' else '[]'::jsonb end
          ) elem
          join public.memory_notes mn on mn.id = private.safe_uuid(elem)
          where mn.team_id = r.team_id
            and mn.status = 'active'
            and mn.user_id is null
            and mn.kind not in ('core', 'summary')
            and mn.id <> v_target_id
          limit 5
        ) sub;
      continue when cardinality(v_secondary_ids) = 0 or v_body is null;
      v_todo_text := null;
    elsif v_action = 'update' then
      continue when v_body is null;
      v_todo_text := null;
    elsif v_action = 'add_todo' then
      continue when v_todo_text is null or char_length(v_todo_text) < 3;
      v_target_id := null;
      v_secondary_ids := '{}';
      v_title := null;
      v_body := null;
      v_tags := '{}';
      v_aliases := '{}';
      v_review_at := null;
    else
      -- archive / review_clear
      v_title := null;
      v_body := null;
      v_tags := '{}';
      v_aliases := '{}';
      v_todo_text := null;
      if v_action = 'archive' then
        v_review_at := null;
      end if;
    end if;

    insert into public.memory_review_items (
      review_id, team_id, action, reason, target_note_id, secondary_note_ids,
      proposed_kind, proposed_title, proposed_body, proposed_tags, proposed_aliases,
      proposed_review_at, proposed_todo_text
    ) values (
      r.id, r.team_id, v_action, v_reason, v_target_id, v_secondary_ids,
      v_kind, v_title, v_body, v_tags, v_aliases,
      v_review_at, v_todo_text
    );

    inserted_count := inserted_count + 1;
  end loop;

  update public.memory_reviews
     set status = 'done',
         summary = left(nullif(trim(payload ->> 'summary'), ''), 2000),
         provider = left(nullif(trim(payload ->> 'provider'), ''), 100),
         error = null,
         finished_at = now()
   where id = r.id;
end $$;

-- 4.4) Kaptan tek bir öneriyi onaylayıp uygular
create or replace function public.apply_memory_review_item(item_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  it public.memory_review_items;
  target public.memory_notes;
  v_sec_ids uuid[];
  v_kind text;
  v_title text;
  v_body text;
  v_tags text[];
  v_links text[];
  v_aliases text[];
  v_review_at date;
  v_todo_txt text;
  new_note_id uuid := null;
  new_todo_id uuid := null;
  is_duplicate boolean := false;
begin
  select * into it from public.memory_review_items where id = item_id for update;
  if it.id is null then raise exception 'Öneri bulunamadı'; end if;
  if not private.is_captain(it.team_id) then raise exception 'Yetki yok'; end if;
  if it.status <> 'pending' then raise exception 'Bu öneri zaten işlendi'; end if;

  if it.action = 'archive' then
    select * into target
      from public.memory_notes
     where id = it.target_note_id
       and team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary')
     for update;
    if target.id is null then raise exception 'Hedef not artık aktif değil'; end if;

    update public.memory_notes set status = 'forgotten', updated_at = now() where id = target.id;

  elsif it.action = 'review_clear' then
    select * into target
      from public.memory_notes
     where id = it.target_note_id
       and team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary')
     for update;
    if target.id is null then raise exception 'Hedef not artık aktif değil'; end if;

    if it.proposed_review_at is not null and it.proposed_review_at < ((now() at time zone 'Europe/Istanbul')::date - 1) then
      raise exception 'Geçmiş bir gözden geçirme tarihi atanamaz';
    end if;

    update public.memory_notes set review_at = it.proposed_review_at, updated_at = now() where id = target.id;

  elsif it.action = 'update' then
    select * into target
      from public.memory_notes
     where id = it.target_note_id
       and team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary')
     for update;
    if target.id is null then raise exception 'Hedef not artık aktif değil'; end if;

    v_kind := case
      when it.proposed_kind in ('person', 'fact', 'decision', 'project') then it.proposed_kind
      else target.kind
    end;
    v_title := left(coalesce(nullif(trim(it.proposed_title), ''), target.title), 120);
    v_body := left(nullif(trim(it.proposed_body), ''), 4000);
    if v_body is null then raise exception 'Önerilen not içeriği boş'; end if;

    v_tags := case when cardinality(it.proposed_tags) > 0 then it.proposed_tags[1:8] else target.tags end;
    v_aliases := case when cardinality(it.proposed_aliases) > 0 then it.proposed_aliases[1:8] else target.aliases end;
    v_links := target.links;
    v_review_at := coalesce(it.proposed_review_at, target.review_at);

    update public.memory_notes set status = 'superseded', updated_at = now() where id = target.id;

    insert into public.memory_notes (
      team_id, user_id, kind, title, body, tags, links, aliases, review_at, supersedes, source, created_by
    ) values (
      it.team_id, null, v_kind, v_title, v_body, v_tags, v_links, v_aliases, v_review_at,
      target.id, 'dream:' || it.review_id, auth.uid()
    )
    returning id into new_note_id;

  elsif it.action = 'merge' then
    -- Deadlock önlemek için hedef ve ikincil notları id sırasıyla kilitle
    perform 1
      from public.memory_notes
     where team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary')
       and (id = it.target_note_id or id = any(it.secondary_note_ids))
     order by id
     for update;

    select * into target
      from public.memory_notes
     where id = it.target_note_id
       and team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary');
    if target.id is null then raise exception 'Hedef not artık aktif değil'; end if;

    select coalesce(array_agg(id order by id), '{}')
      into v_sec_ids
      from public.memory_notes
     where team_id = it.team_id
       and status = 'active'
       and user_id is null
       and kind not in ('core', 'summary')
       and id = any(it.secondary_note_ids)
       and id <> target.id;

    if cardinality(v_sec_ids) = 0
       or cardinality(v_sec_ids) <> (select count(distinct s) from unnest(it.secondary_note_ids) s) then
      raise exception 'Birleştirilecek ikincil notların bir kısmı artık aktif değil';
    end if;

    v_kind := case
      when it.proposed_kind in ('person', 'fact', 'decision', 'project') then it.proposed_kind
      else target.kind
    end;
    v_title := left(coalesce(nullif(trim(it.proposed_title), ''), target.title), 120);
    v_body := left(nullif(trim(it.proposed_body), ''), 4000);
    if v_body is null then raise exception 'Önerilen not içeriği boş'; end if;

    select coalesce(array_agg(tag order by prio, ord), '{}')
      into v_tags
      from (
        select tag, prio, ord
        from (
          select distinct on (lower(trim(both '#' from trim(tag)))) left(trim(both '#' from trim(tag)), 40) as tag, prio, ord
          from (
            select t as tag, 0 as prio, o as ord from unnest(it.proposed_tags) with ordinality as u(t, o)
            union all
            select t as tag, case when m.id = target.id then 1 else 2 end as prio, o as ord
            from public.memory_notes m, unnest(m.tags) with ordinality as u(t, o)
            where m.id = target.id or m.id = any(v_sec_ids)
          ) t_all
          where trim(both '#' from trim(tag)) <> ''
          order by lower(trim(both '#' from trim(tag))), prio, ord
        ) t_unique
        order by prio, ord
        limit 8
      ) t_lim;

    select coalesce(array_agg(lnk order by prio, ord), '{}')
      into v_links
      from (
        select lnk, prio, ord
        from (
          select distinct on (lower(trim(lnk))) left(trim(lnk), 120) as lnk, prio, ord
          from (
            select l as lnk, case when m.id = target.id then 0 else 1 end as prio, o as ord
            from public.memory_notes m, unnest(m.links) with ordinality as u(l, o)
            where m.id = target.id or m.id = any(v_sec_ids)
          ) l_all
          where trim(lnk) <> ''
          order by lower(trim(lnk)), prio, ord
        ) l_unique
        order by prio, ord
        limit 12
      ) l_lim;

    select coalesce(array_agg(al order by prio, ord), '{}')
      into v_aliases
      from (
        select al, prio, ord
        from (
          select distinct on (lower(trim(al))) left(trim(al), 60) as al, prio, ord
          from (
            select a as al, 0 as prio, o as ord from unnest(it.proposed_aliases) with ordinality as u(a, o)
            union all
            select a as al, case when m.id = target.id then 1 else 2 end as prio, o as ord
            from public.memory_notes m, unnest(m.aliases) with ordinality as u(a, o)
            where m.id = target.id or m.id = any(v_sec_ids)
          ) a_all
          where char_length(trim(al)) >= 3 and trim(al) !~ '[%_\\]'
          order by lower(trim(al)), prio, ord
        ) a_unique
        order by prio, ord
        limit 8
      ) a_lim;

    select coalesce(
      it.proposed_review_at,
      (select min(review_at) from public.memory_notes where id = target.id or id = any(v_sec_ids))
    ) into v_review_at;

    update public.memory_notes
       set status = 'superseded', updated_at = now()
     where id = target.id or id = any(v_sec_ids);

    insert into public.memory_notes (
      team_id, user_id, kind, title, body, tags, links, aliases, review_at, supersedes, source, created_by
    ) values (
      it.team_id, null, v_kind, v_title, v_body, v_tags, v_links, v_aliases, v_review_at,
      target.id, 'dream:' || it.review_id, auth.uid()
    )
    returning id into new_note_id;

  elsif it.action = 'add_todo' then
    v_todo_txt := left(trim(coalesce(it.proposed_todo_text, '')), 300);
    if char_length(v_todo_txt) < 3 then raise exception 'Görev metni çok kısa'; end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('dream_todo:' || it.team_id::text));

    if exists (
      select 1 from public.todos
       where team_id = it.team_id
         and not done
         and trim(regexp_replace(lower(trim(text)), '[^[:alnum:]]+', ' ', 'g'))
           = trim(regexp_replace(lower(v_todo_txt), '[^[:alnum:]]+', ' ', 'g'))
    ) then
      is_duplicate := true;
    else
      insert into public.todos (team_id, text, source, source_ref)
      values (
        it.team_id,
        v_todo_txt,
        'ai_chat',
        jsonb_build_object('memory_review_id', it.review_id, 'memory_review_item_id', it.id)
      )
      returning id into new_todo_id;

      insert into public.todo_authors (todo_id, team_id, user_id)
      values (new_todo_id, it.team_id, auth.uid());
    end if;
  end if;

  update public.memory_review_items
     set status = 'applied',
         decided_by = auth.uid(),
         decided_at = now()
   where id = it.id;

  return jsonb_build_object(
    'ok', true,
    'action', it.action,
    'created_note_id', new_note_id,
    'created_todo_id', new_todo_id,
    'duplicate', is_duplicate
  );
end $$;

-- 4.5) Kaptan öneriyi reddeder
create or replace function public.dismiss_memory_review_item(item_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  it public.memory_review_items;
begin
  select * into it from public.memory_review_items where id = item_id for update;
  if it.id is null then raise exception 'Öneri bulunamadı'; end if;
  if not private.is_captain(it.team_id) then raise exception 'Yetki yok'; end if;
  if it.status <> 'pending' then raise exception 'Bu öneri zaten işlendi'; end if;

  update public.memory_review_items
     set status = 'dismissed',
         decided_by = auth.uid(),
         decided_at = now()
   where id = it.id;
end $$;

-- ============ 5) Yetkiler ============

revoke all on function private.safe_uuid(text), private.on_memory_review_cloud() from public, anon, authenticated;

revoke all on function public.cloud_claim_memory_review(uuid), public.cloud_complete_memory_review(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cloud_claim_memory_review(uuid), public.cloud_complete_memory_review(uuid, jsonb) to service_role;

revoke all on function public.start_memory_review(uuid), public.apply_memory_review_item(uuid), public.dismiss_memory_review_item(uuid) from public, anon;
grant execute on function public.start_memory_review(uuid), public.apply_memory_review_item(uuid), public.dismiss_memory_review_item(uuid) to authenticated;
