-- 0016: Özel birim kanallarında da DerinAI todo ve hafıza yazabilsin.
-- private.complete_job 0008_memory_v2.sql davranışına geri döner (is_unit_channel kısıtı kaldırılır).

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
