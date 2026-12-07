-- DerinChat şeması v2
-- Tablolar, satır güvenliği (RLS), kullanıcı RPC'leri. Köprü RPC'leri ve hafıza: 0002_bridge.sql

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ============ Tablolar ============

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_color text not null default '#2563eb',
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 8)),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('captain', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user on public.team_members (user_id);

-- Kişinin DerinAI ile sohbetleri
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Yeni sohbet' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user on public.conversations (user_id, updated_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 8000),
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index ai_messages_conv on public.ai_messages (conversation_id, created_at);

-- Takım sohbeti
create table public.channels (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9ğüşıöç-]{1,32}$'),
  topic text not null default '' check (char_length(topic) <= 200),
  created_at timestamptz not null default now(),
  unique (team_id, name)
);

create table public.channel_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,   -- NULL = DerinAI
  content text not null check (char_length(content) between 1 and 8000),
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index channel_messages_ch on public.channel_messages (channel_id, created_at);

create table public.channel_reads (
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

-- Todo'lar. Kimin eklediği ayrı tabloda: yalnızca kendisi ve kaptan görebilir.
create table public.todos (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 300),
  raw_text text check (char_length(raw_text) <= 1000),
  source text not null check (source in ('ai_chat', 'team_chat', 'manual')),
  source_ref jsonb not null default '{}',
  assignee_id uuid references auth.users (id) on delete set null,
  due_date date,
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index todos_team on public.todos (team_id, done, created_at desc);

create table public.todo_authors (
  todo_id uuid primary key references public.todos (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade
);
create index todo_authors_user on public.todo_authors (user_id);

-- AI köprüsü (kaptanın bilgisayarında çalışan servis)
create table public.bridges (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null default 'Köprü' check (char_length(name) <= 60),
  token_hash text not null unique,
  public_key jsonb,                 -- anahtarları tarayıcıda şifrelemek için (RSA-OAEP, JWK)
  providers jsonb not null default '[]',   -- köprünün bulduğu hesaplar (ör. Codex girişli mi)
  version text,
  last_seen timestamptz,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

-- AI hesapları. secret_enc köprünün açık anahtarıyla şifreli; düz metin hiç saklanmaz.
create table public.ai_accounts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('codex', 'anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'demo')),
  label text not null check (char_length(label) <= 60),
  model text not null default '' check (char_length(model) <= 100),
  base_url text check (char_length(base_url) <= 300),
  secret_enc text,
  key_hint text,
  is_main boolean not null default false,
  is_fallback boolean not null default false,
  last_error text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index ai_accounts_one_main on public.ai_accounts (team_id) where is_main;

-- AI iş kuyruğu: mesajlar tetikleyiciyle iş oluşturur, köprü alır ve sonucu yazar.
create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('ai_chat', 'team_mention')),
  message_id uuid not null,
  conversation_id uuid references public.conversations (id) on delete cascade,
  channel_id uuid references public.channels (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  attempts int not null default 0,
  error text,
  bridge_id uuid references public.bridges (id) on delete set null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz
);
create index ai_jobs_queue on public.ai_jobs (team_id, status, created_at);

-- Hafıza: modelden bağımsız notlar (ayrıntı: docs/HAFIZA.md)
create table public.memory_notes (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,   -- NULL = takımın ortak notu
  kind text not null check (kind in ('core', 'person', 'fact', 'preference', 'decision', 'project', 'summary')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 4000),
  tags text[] not null default '{}',
  links text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'superseded', 'forgotten')),
  supersedes uuid references public.memory_notes (id) on delete set null,
  source text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fts tsvector generated always as (to_tsvector('turkish', title || ' ' || body)) stored
);
create index memory_active on public.memory_notes (team_id, status);
create index memory_fts on public.memory_notes using gin (fts);

-- ============ Yardımcılar (API'ye açık olmayan şema) ============

create or replace function private.is_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid());
$$;

create or replace function private.is_captain(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid() and role = 'captain');
$$;

create or replace function private.shares_team(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = auth.uid() or exists (
    select 1 from public.team_members a join public.team_members b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = u);
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_captain(uuid), private.shares_team(uuid) to authenticated;

-- Yeni kullanıcı → profil
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_color)
  values (new.id,
          left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)), 60),
          (array['#2563eb','#7c3aed','#db2777','#ea580c','#16a34a','#0891b2','#ca8a04','#4f46e5'])[1 + floor(random() * 8)::int]);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ============ RLS ============

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.channels enable row level security;
alter table public.channel_messages enable row level security;
alter table public.channel_reads enable row level security;
alter table public.todos enable row level security;
alter table public.todo_authors enable row level security;
alter table public.bridges enable row level security;
alter table public.ai_accounts enable row level security;
alter table public.ai_jobs enable row level security;
alter table public.memory_notes enable row level security;

create policy "profil: takım arkadaşları okur" on public.profiles for select to authenticated using (private.shares_team(id));
create policy "profil: kendini günceller" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "takım: üyeler okur" on public.teams for select to authenticated using (private.is_member(id));
create policy "takım: kaptan adını değiştirir" on public.teams for update to authenticated using (private.is_captain(id)) with check (private.is_captain(id));

create policy "üyelik: üyeler okur" on public.team_members for select to authenticated using (private.is_member(team_id));

create policy "sohbet: sahibi" on public.conversations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.is_member(team_id));

create policy "ai mesaj: sahibi okur" on public.ai_messages for select to authenticated using (user_id = auth.uid());
create policy "ai mesaj: sahibi yazar" on public.ai_messages for insert to authenticated
  with check (user_id = auth.uid() and role = 'user' and meta = '{}'::jsonb
              and exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = auth.uid() and c.team_id = ai_messages.team_id));

create policy "kanal: üyeler okur" on public.channels for select to authenticated using (private.is_member(team_id));
create policy "kanal: kaptan yönetir" on public.channels for all to authenticated using (private.is_captain(team_id)) with check (private.is_captain(team_id));

create policy "kanal mesajı: üyeler okur" on public.channel_messages for select to authenticated using (private.is_member(team_id));
create policy "kanal mesajı: üye yazar" on public.channel_messages for insert to authenticated
  with check (user_id = auth.uid() and meta = '{}'::jsonb and private.is_member(team_id)
              and exists (select 1 from public.channels c where c.id = channel_id and c.team_id = channel_messages.team_id));
create policy "kanal mesajı: sahibi siler" on public.channel_messages for delete to authenticated using (user_id = auth.uid());

create policy "okundu: kendi" on public.channel_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "todo: üyeler okur" on public.todos for select to authenticated using (private.is_member(team_id));
create policy "todo: ekleyen ya da atanan günceller" on public.todos for update to authenticated
  using (private.is_member(team_id) and (assignee_id = auth.uid() or exists (select 1 from public.todo_authors a where a.todo_id = todos.id and a.user_id = auth.uid())))
  with check (private.is_member(team_id));
create policy "todo: ekleyen siler" on public.todos for delete to authenticated
  using (exists (select 1 from public.todo_authors a where a.todo_id = todos.id and a.user_id = auth.uid()));

create policy "todo sahibi: kendisi ve kaptan görür" on public.todo_authors for select to authenticated
  using (user_id = auth.uid() or private.is_captain(team_id));

create policy "köprü: kaptan görür" on public.bridges for select to authenticated using (private.is_captain(team_id));
create policy "köprü: kaptan siler" on public.bridges for delete to authenticated using (private.is_captain(team_id));

create policy "ai hesabı: üyeler okur" on public.ai_accounts for select to authenticated using (private.is_member(team_id));
create policy "ai hesabı: kaptan yönetir" on public.ai_accounts for all to authenticated using (private.is_captain(team_id)) with check (private.is_captain(team_id));

create policy "ai işi: isteyen görür" on public.ai_jobs for select to authenticated using (requested_by = auth.uid());

create policy "hafıza: görünür notlar" on public.memory_notes for select to authenticated
  using (private.is_member(team_id) and (user_id is null or user_id = auth.uid() or private.is_captain(team_id)));

-- Hassas sütunlar: jeton özeti hiçbir istemciye gitmez
revoke select on public.bridges from authenticated, anon;
grant select (id, team_id, name, public_key, providers, version, last_seen, created_by, created_at) on public.bridges to authenticated;
revoke insert, update on public.bridges from authenticated, anon;
revoke insert, update, delete on public.todo_authors from authenticated, anon;
revoke insert, update, delete on public.ai_jobs from authenticated, anon;
revoke insert, update, delete on public.memory_notes from authenticated, anon;
revoke insert, delete on public.todos from anon;

-- ============ Tetikleyiciler ============

-- Kullanıcı DerinAI'a yazınca iş oluştur, sohbetin zamanını güncelle
create or replace function private.on_ai_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  if new.role = 'user' then
    insert into public.ai_jobs (team_id, kind, message_id, conversation_id, requested_by)
    values (new.team_id, 'ai_chat', new.id, new.conversation_id, new.user_id);
  end if;
  return new;
end $$;
create trigger ai_message_job after insert on public.ai_messages for each row execute function private.on_ai_message();

-- Takım mesajında @derinai geçerse iş oluştur
create or replace function private.on_channel_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and new.content ~* '(^|[^[:alnum:]_])@derinai([^[:alnum:]_]|$)' then
    insert into public.ai_jobs (team_id, kind, message_id, channel_id, requested_by)
    values (new.team_id, 'team_mention', new.id, new.channel_id, new.user_id);
  end if;
  return new;
end $$;
create trigger channel_message_job after insert on public.channel_messages for each row execute function private.on_channel_message();

create or replace function private.on_todo_done() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.done is distinct from old.done then new.done_at := case when new.done then now() end; end if;
  return new;
end $$;
create trigger todo_done before update on public.todos for each row execute function private.on_todo_done();

-- ============ Kullanıcı RPC'leri ============

create or replace function public.create_team(team_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  insert into public.teams (name, created_by) values (trim(team_name), auth.uid()) returning id into t;
  insert into public.team_members (team_id, user_id, role) values (t, auth.uid(), 'captain');
  insert into public.channels (team_id, name, topic) values (t, 'genel', 'Takımın ortak sohbeti');
  insert into public.memory_notes (team_id, kind, title, body, tags, source, created_by)
  values (t, 'core', 'Takım profili', 'Takımın adı: ' || trim(team_name) || '.', '{takım}', 'sistem', auth.uid());
  return t;
end $$;

create or replace function public.join_team(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  select id into t from public.teams where invite_code = upper(trim(code));
  if t is null then raise exception 'Davet kodu bulunamadı'; end if;
  insert into public.team_members (team_id, user_id) values (t, auth.uid()) on conflict do nothing;
  return t;
end $$;

create or replace function public.preview_invite(code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'members', (select count(*) from public.team_members m where m.team_id = t.id))
  from public.teams t where t.invite_code = upper(trim(code));
$$;

create or replace function public.regenerate_invite(t uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  c := upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 8));
  update public.teams set invite_code = c where id = t;
  return c;
end $$;

create or replace function public.remove_member(t uuid, u uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_captain(t) or u = auth.uid()) then raise exception 'Yetki yok'; end if;
  if exists (select 1 from public.team_members where team_id = t and user_id = u and role = 'captain')
     and (select count(*) from public.team_members where team_id = t and role = 'captain') = 1 then
    raise exception 'Takımın son kaptanı ayrılamaz; önce kaptanlığı devret';
  end if;
  delete from public.team_members where team_id = t and user_id = u;
end $$;

create or replace function public.transfer_captain(t uuid, u uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan'; end if;
  if not exists (select 1 from public.team_members where team_id = t and user_id = u) then raise exception 'Bu kişi takımda değil'; end if;
  update public.team_members set role = 'captain' where team_id = t and user_id = u;
  update public.team_members set role = 'member' where team_id = t and user_id = auth.uid() and u <> auth.uid();
end $$;

create or replace function public.add_todo(t uuid, todo_text text, assignee uuid default null, due date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare id uuid;
begin
  if not private.is_member(t) then raise exception 'Takım üyesi değilsin'; end if;
  if assignee is not null and not exists (select 1 from public.team_members where team_id = t and user_id = assignee) then
    raise exception 'Atanan kişi takımda değil';
  end if;
  insert into public.todos (team_id, text, source, assignee_id, due_date) values (t, trim(todo_text), 'manual', assignee, due) returning todos.id into id;
  insert into public.todo_authors (todo_id, team_id, user_id) values (id, t, auth.uid());
  return id;
end $$;

-- Köprü kaydı: ham jeton yalnızca bir kez döner
create or replace function public.create_bridge(t uuid, bridge_name text default 'Köprü') returns text
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  if not private.is_captain(t) then raise exception 'Yalnızca kaptan köprü ekleyebilir'; end if;
  tok := 'dcb_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.bridges (team_id, name, token_hash, created_by)
  values (t, coalesce(nullif(trim(bridge_name), ''), 'Köprü'), encode(extensions.digest(tok, 'sha256'), 'hex'), auth.uid());
  return tok;
end $$;

create or replace function public.forget_memory(note uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.memory_notes;
begin
  select * into n from public.memory_notes where id = note and status = 'active';
  if n.id is null then raise exception 'Not bulunamadı'; end if;
  if not (private.is_captain(n.team_id) or (n.user_id = auth.uid())) then raise exception 'Yetki yok'; end if;
  update public.memory_notes set status = 'forgotten', updated_at = now() where id = note;
end $$;

create or replace function public.set_main_account(acc uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  select team_id into t from public.ai_accounts where id = acc;
  if t is null or not private.is_captain(t) then raise exception 'Yetki yok'; end if;
  update public.ai_accounts set is_main = false where team_id = t and is_main;
  update public.ai_accounts set is_main = true, is_fallback = false where id = acc;
end $$;

revoke all on function public.create_team(text), public.join_team(text), public.preview_invite(text), public.regenerate_invite(uuid),
  public.remove_member(uuid, uuid), public.transfer_captain(uuid, uuid), public.add_todo(uuid, text, uuid, date),
  public.create_bridge(uuid, text), public.forget_memory(uuid), public.set_main_account(uuid) from public, anon;
grant execute on function public.create_team(text), public.join_team(text), public.preview_invite(text), public.regenerate_invite(uuid),
  public.remove_member(uuid, uuid), public.transfer_captain(uuid, uuid), public.add_todo(uuid, text, uuid, date),
  public.create_bridge(uuid, text), public.forget_memory(uuid), public.set_main_account(uuid) to authenticated;

-- Canlı yayın
alter publication supabase_realtime add table public.channel_messages, public.ai_messages, public.todos,
  public.todo_authors, public.ai_jobs, public.team_members, public.ai_accounts, public.conversations;
