-- Geri bildirim (bug / fikir / diğer) sistemi, uygulama yöneticileri (app_admins)
-- ve özel ekran görüntüsü depolama alanı (feedback-attachments).
-- Tüm ifadeler idempotenttir.

-- ============ 1) Uygulama Yöneticileri (private.app_admins) ============

create schema if not exists private;

create table if not exists private.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now()
);

revoke all on table private.app_admins from public, anon, authenticated;

insert into private.app_admins (user_id, note)
select id, 'Kurucu'
  from auth.users
 where id = '2560630e-ff8e-49cc-be49-42fd5ea619eb'
on conflict (user_id) do nothing;

-- ============ 2) Admin Yardımcı Fonksiyonları ============

create or replace function private.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.app_admins where user_id = auth.uid()
  );
$$;

revoke all on function private.is_app_admin() from public;
grant execute on function private.is_app_admin() to authenticated;

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_app_admin();
$$;

revoke all on function public.is_app_admin() from public, anon, authenticated;
grant execute on function public.is_app_admin() to authenticated;

-- ============ 3) public.feedback Tablosu ve İndeksleri ============

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  team_id uuid references public.teams (id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(trim(message)) between 5 and 2000),
  screenshot_paths text[] not null default '{}' check (coalesce(cardinality(screenshot_paths), 0) <= 3),
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) <= 4096),
  status text not null default 'open' check (status in ('open', 'planned', 'done', 'closed')),
  admin_note text not null default '' check (char_length(admin_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists feedback_user_created_idx
  on public.feedback (user_id, created_at desc);

create index if not exists feedback_status_created_idx
  on public.feedback (status, created_at desc);

create index if not exists feedback_created_idx
  on public.feedback (created_at desc);

-- ============ 4) BEFORE INSERT Tetikleyicisi (Doğrulama & Hız Limiti) ============

create or replace function private.feedback_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p text;
begin
  if auth.uid() is null or new.user_id is distinct from auth.uid() then
    raise exception 'Oturum gerekli' using errcode = '42501';
  end if;

  new.message := trim(new.message);
  new.screenshot_paths := coalesce(new.screenshot_paths, '{}'::text[]);
  new.created_at := now();
  new.updated_at := now();

  if coalesce(cardinality(new.screenshot_paths), 0) > 3 then
    raise exception 'En fazla 3 ekran görüntüsü eklenebilir.' using errcode = '22023';
  end if;

  if cardinality(new.screenshot_paths) > 0 then
    if array_ndims(new.screenshot_paths) <> 1 then
      raise exception 'Geçersiz görsel listesi.' using errcode = '22023';
    end if;

    foreach p in array new.screenshot_paths loop
      if p is null or p !~ ('^' || auth.uid()::text || '/[a-zA-Z0-9_-]{1,64}/[a-zA-Z0-9_-]{1,64}\.(png|jpg|jpeg|webp)$') then
        raise exception 'Geçersiz ekran görüntüsü yolu.' using errcode = '42501';
      end if;
    end loop;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('feedback:' || auth.uid()::text));

  if (
    select count(*)
      from public.feedback
     where user_id = auth.uid()
       and created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'Çok sık geri bildirim gönderdin. Lütfen birkaç dakika sonra tekrar dene.' using errcode = 'P0001';
  end if;

  return new;
end $$;

revoke all on function private.feedback_before_insert() from public, anon, authenticated;

drop trigger if exists feedback_before_insert on public.feedback;
create trigger feedback_before_insert
  before insert on public.feedback
  for each row execute function private.feedback_before_insert();

-- ============ 5) RLS ve Tablo İzinleri (public.feedback) ============

alter table public.feedback enable row level security;

revoke all on public.feedback from public, anon, authenticated;
grant select, insert on public.feedback to authenticated;

drop policy if exists "feedback: sahibi veya admin okur" on public.feedback;
create policy "feedback: sahibi veya admin okur"
  on public.feedback for select to authenticated
  using (user_id = auth.uid() or private.is_app_admin());

drop policy if exists "feedback: kullanıcı yazar" on public.feedback;
create policy "feedback: kullanıcı yazar"
  on public.feedback for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and admin_note = ''
    and (team_id is null or private.is_member(team_id))
  );

-- ============ 6) Güvenli RPC'ler ============

create or replace function public.list_feedback(
  p_scope text default 'mine',
  p_status text default null,
  p_kind text default null
) returns table (
  id uuid,
  user_id uuid,
  team_id uuid,
  kind text,
  message text,
  screenshot_paths text[],
  meta jsonb,
  status text,
  admin_note text,
  created_at timestamptz,
  updated_at timestamptz,
  author_name text,
  author_email text,
  author_color text,
  team_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_scope text := lower(coalesce(nullif(trim(p_scope), ''), 'mine'));
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_kind text := nullif(trim(coalesce(p_kind, '')), '');
begin
  if v_uid is null then
    raise exception 'Oturum gerekli' using errcode = '42501';
  end if;

  if v_scope = 'all' and not private.is_app_admin() then
    raise exception 'Yetkisiz erişim' using errcode = '42501';
  end if;

  return query
  select
    f.id,
    f.user_id,
    f.team_id,
    f.kind,
    f.message,
    f.screenshot_paths,
    f.meta,
    f.status,
    f.admin_note,
    f.created_at,
    f.updated_at,
    p.display_name as author_name,
    u.email::text as author_email,
    p.avatar_color as author_color,
    t.name as team_name
  from public.feedback f
  left join public.profiles p on p.id = f.user_id
  left join auth.users u on u.id = f.user_id
  left join public.teams t on t.id = f.team_id
  where (case when v_scope = 'all' then true else f.user_id = v_uid end)
    and (v_status is null or f.status = v_status)
    and (v_kind is null or f.kind = v_kind)
  order by f.created_at desc
  limit case when v_scope = 'all' then 150 else 100 end;
end $$;

revoke all on function public.list_feedback(text, text, text) from public, anon, authenticated;
grant execute on function public.list_feedback(text, text, text) to authenticated;

create or replace function public.update_feedback_admin(
  p_id uuid,
  p_status text,
  p_admin_note text default null
) returns public.feedback
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.feedback;
begin
  if not private.is_app_admin() then
    raise exception 'Yetkisiz erişim' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('open', 'planned', 'done', 'closed') then
    raise exception 'Geçersiz durum' using errcode = '22023';
  end if;

  if p_admin_note is not null and char_length(trim(p_admin_note)) > 500 then
    raise exception 'Yönetici notu en fazla 500 karakter olabilir' using errcode = '22023';
  end if;

  update public.feedback
     set status = p_status,
         admin_note = case when p_admin_note is null then admin_note else trim(p_admin_note) end,
         updated_at = now()
   where id = p_id
  returning * into v_row;

  if not found then
    raise exception 'Geri bildirim bulunamadı' using errcode = 'P0002';
  end if;

  return v_row;
end $$;

revoke all on function public.update_feedback_admin(uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_feedback_admin(uuid, text, text) to authenticated;

-- ============ 7) Özel Storage Bucket ve Politikaları ============

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-attachments',
  'feedback-attachments',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "feedback ekleri: sahibi yükler" on storage.objects;
create policy "feedback ekleri: sahibi yükler"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'feedback-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "feedback ekleri: sahibi veya admin okur" on storage.objects;
create policy "feedback ekleri: sahibi veya admin okur"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'feedback-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or private.is_app_admin())
  );

drop policy if exists "feedback ekleri: sahibi veya admin siler" on storage.objects;
create policy "feedback ekleri: sahibi veya admin siler"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'feedback-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or private.is_app_admin())
  );
