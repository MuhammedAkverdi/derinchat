-- 0014: Birimler (Elektronik, Organizasyon, Yazılım, Mekanik...). Kaptan birim oluşturur/siler ve üyelere atar.
-- Üyeler birimleri okur; yazma yalnızca kaptan RPC'leriyle. DerinAI bağlamına team.units eklenir.

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists units_team_name_uniq on public.units (team_id, lower(name));

create table if not exists public.unit_members (
  unit_id uuid not null references public.units (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (unit_id, user_id)
);
create index if not exists unit_members_team_user on public.unit_members (team_id, user_id);

alter table public.units enable row level security;
alter table public.unit_members enable row level security;
drop policy if exists "birim: üyeler okur" on public.units;
create policy "birim: üyeler okur" on public.units for select to authenticated using (private.is_member(team_id));
drop policy if exists "birim üyeliği: üyeler okur" on public.unit_members;
create policy "birim üyeliği: üyeler okur" on public.unit_members for select to authenticated using (private.is_member(team_id));
revoke insert, update, delete on public.units, public.unit_members from anon, authenticated;

-- Takımdan ayrılan/çıkarılan/silinen üyenin birim kayıtları temizlenir
create or replace function private.cleanup_unit_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.unit_members where team_id = old.team_id and user_id = old.user_id;
  return old;
end $$;
drop trigger if exists team_members_cleanup_units on public.team_members;
create trigger team_members_cleanup_units after delete on public.team_members
  for each row execute function private.cleanup_unit_members();

create or replace function public.create_unit(t uuid, unit_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n text := btrim(coalesce(unit_name, '')); new_id uuid;
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  if char_length(n) < 1 or char_length(n) > 40 then raise exception 'Birim adı 1-40 karakter olmalı'; end if;
  if (select count(*) from public.units where team_id = t) >= 20 then raise exception 'En fazla 20 birim oluşturulabilir'; end if;
  if exists (select 1 from public.units where team_id = t and lower(name) = lower(n)) then raise exception 'Bu birim zaten var'; end if;
  insert into public.units (team_id, name, created_by) values (t, n, auth.uid()) returning id into new_id;
  return new_id;
end $$;

create or replace function public.delete_unit(unit uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  select team_id into t from public.units where id = unit;
  if t is null then raise exception 'Birim bulunamadı'; end if;
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  delete from public.units where id = unit;
end $$;

-- Üyenin birimlerini TAMAMEN değiştirir (boş dizi = hiçbir birimde değil)
create or replace function public.set_member_units(t uuid, u uuid, unit_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare ids uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(unit_ids, '{}')) x where x is not null), '{}');
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  if not exists (select 1 from public.team_members where team_id = t and user_id = u) then raise exception 'Bu kişi takımda değil'; end if;
  if coalesce(array_length(ids, 1), 0) > 10 then raise exception 'Bir üye en fazla 10 birimde olabilir'; end if;
  if (select count(*) from public.units where team_id = t and id = any(ids)) <> coalesce(array_length(ids, 1), 0) then
    raise exception 'Geçersiz birim';
  end if;
  delete from public.unit_members where team_id = t and user_id = u and not (unit_id = any(ids));
  insert into public.unit_members (unit_id, team_id, user_id)
    select x, t, u from unnest(ids) x on conflict do nothing;
end $$;

revoke all on function public.create_unit(uuid, text), public.delete_unit(uuid), public.set_member_units(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.create_unit(uuid, text), public.delete_unit(uuid), public.set_member_units(uuid, uuid, uuid[]) to authenticated;

alter table public.units replica identity full;
alter table public.unit_members replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.units;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.unit_members;
exception when duplicate_object then null;
end $$;

-- AI bağlamı: team.units = [{name, members:[...]}]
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
       'units', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'members', coalesce((
           select jsonb_agg(p.display_name order by p.display_name) from public.unit_members um join public.profiles p on p.id = um.user_id where um.unit_id = u.id), '[]'::jsonb))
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
