-- Kişiler hakkındaki notlar takımın ortak hafızasıdır; kişiye özel yalnızca sohbet özeti ve tercihler.
-- Ayrıca team_ai_status yalnızca giriş yapmış kullanıcılara açık.

create or replace function private.memory_write(t uuid, owner_user uuid, note_kind text, note_title text, note_body text,
  note_tags text[], note_links text[], note_source text, author uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k text := case when note_kind in ('core','person','fact','preference','decision','project','summary') then note_kind else 'fact' end;
  ttl text := left(trim(coalesce(note_title, '')), 120);
  bdy text := left(trim(coalesce(note_body, '')), 4000);
  own uuid := case when k in ('summary', 'preference') then owner_user else null end;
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
revoke all on function private.memory_write(uuid, uuid, text, text, text, text[], text[], text, uuid) from public;
update public.memory_notes set user_id = null where kind = 'person' and status = 'active';

revoke execute on function public.team_ai_status(uuid) from anon;
