-- 0013: DerinAI'a ANLIK kaptan bilgisini ver (kaptan devri sonrası AI eski kaptanı sanmasın).
-- team.captain alanı her işte canlı team_members.role = 'captain' kaydından okunur;
-- yetkiler zaten role sütunuyla (private.is_captain) çalıştığı için devir anında yeni kaptana geçer.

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
       'captain', (select p.display_name from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = j.team_id and m.role = 'captain' order by m.joined_at limit 1)),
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
