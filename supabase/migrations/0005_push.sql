-- Anlık bildirim (Expo Push) jetonları
-- RLS: her kullanıcı yalnızca kendi cihaz jetonlarını görebilir, ekleyebilir, güncelleyebilir ve silebilir.

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (char_length(token) between 1 and 512),
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);

create index push_tokens_user on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

create policy "push jetonu: sahibi okur" on public.push_tokens
  for select to authenticated
  using (user_id = auth.uid());

create policy "push jetonu: sahibi yazar" on public.push_tokens
  for insert to authenticated
  with check (user_id = auth.uid());

create policy "push jetonu: sahibi günceller" on public.push_tokens
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "push jetonu: sahibi siler" on public.push_tokens
  for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.push_tokens from anon;
