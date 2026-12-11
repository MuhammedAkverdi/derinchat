-- Hafıza v3: pgvector ile anlamsal arama (hybrid FTS + vektör RRF),
-- içerik değişiminde vektör sıfırlama tetikleyicisi ve arka plan embedding RPC'leri.

-- 1) pgvector uzantısı ve memory_notes vektör sütunları
create extension if not exists vector with schema extensions;

alter table public.memory_notes
  add column if not exists embedding extensions.vector(768),
  add column if not exists embedding_model text,
  add column if not exists embedded_at timestamptz;

create index if not exists memory_embedding_hnsw
  on public.memory_notes
  using hnsw (embedding extensions.vector_cosine_ops)
  where status = 'active' and embedding is not null;

-- 2) Ağırlıklı FTS senkronizasyonu + içerik değişiminde eski embedding'i sıfırlama
create or replace function private.memory_notes_fts_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.fts :=
    setweight(to_tsvector('turkish', coalesce(new.title, '') || ' ' || array_to_string(coalesce(new.aliases, '{}'), ' ')), 'A')
    || setweight(to_tsvector('turkish', array_to_string(coalesce(new.tags, '{}'), ' ')), 'B')
    || setweight(to_tsvector('turkish', coalesce(new.body, '')), 'C');

  if TG_OP = 'UPDATE' and (
    old.title is distinct from new.title
    or old.body is distinct from new.body
    or old.tags is distinct from new.tags
    or old.aliases is distinct from new.aliases
  ) then
    new.embedding := null;
    new.embedding_model := null;
    new.embedded_at := null;
  end if;

  return new;
end $$;

-- 3) Hibrit hafıza araması (FTS + alias + pgvector kosinüs benzerliği, RRF birleştirme)
create or replace function public.cloud_search_memory(
  t uuid,
  requester uuid,
  msg text,
  query_embedding extensions.vector(768) default null,
  max_results int default 6,
  min_similarity double precision default 0.55
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  lim int := least(greatest(coalesce(max_results, 6), 1), 12);
  min_sim double precision := case
    when min_similarity is null or min_similarity <> min_similarity then 0.55
    else least(greatest(min_similarity, 0.0), 1.0)
  end;
  max_dist double precision := 1.0 - min_sim;
  q tsquery := private.fts_query(msg);
  norm_msg text := ' ' || regexp_replace(lower(coalesce(msg, '')), '[^[:alnum:]çğıöşüâîû]+', ' ', 'g') || ' ';
begin
  if t is null or requester is null
     or not exists (select 1 from public.team_members where team_id = t and user_id = requester) then
    return '[]'::jsonb;
  end if;

  if query_embedding is not null then
    perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  end if;

  return coalesce((
    with scoped as (
      select
        id,
        fts,
        updated_at,
        exists (
          select 1 from unnest(aliases) a
          where char_length(a) >= 3
            and a !~ '[%_\\]'
            and strpos(norm_msg, ' ' || lower(a) || ' ') > 0
        ) as alias_hit
      from public.memory_notes
      where team_id = t
        and status = 'active'
        and kind not in ('core', 'summary')
        and (user_id is null or user_id = requester)
    ),
    lex as (
      select
        id,
        alias_hit,
        row_number() over (
          order by (
            case when q is not null and fts @@ q then ts_rank_cd(fts, q) else 0 end
            + case when alias_hit then 0.5 else 0 end
          ) desc,
          updated_at desc
        ) as lex_rank
      from scoped
      where (q is not null and fts @@ q and ts_rank_cd(fts, q) >= 0.05) or alias_hit
      order by (
        case when q is not null and fts @@ q then ts_rank_cd(fts, q) else 0 end
        + case when alias_hit then 0.5 else 0 end
      ) desc,
      updated_at desc
      limit 20
    ),
    -- Doğrudan memory_notes üzerinde order by ... limit 20 yaparak partial HNSW indeksini kullan
    sem_raw as (
      select
        m.id,
        (m.embedding operator(extensions.<=>) query_embedding) as dist
      from public.memory_notes m
      where query_embedding is not null
        and m.team_id = t
        and m.status = 'active'
        and m.kind not in ('core', 'summary')
        and (m.user_id is null or m.user_id = requester)
        and m.embedding is not null
      order by m.embedding operator(extensions.<=>) query_embedding asc
      limit 20
    ),
    sem as (
      select
        id,
        row_number() over (order by dist asc) as sem_rank
      from sem_raw
      where dist <= max_dist
    ),
    fused as (
      select
        n.kind,
        n.title,
        n.body,
        n.links,
        n.aliases,
        n.review_at,
        n.updated_at,
        coalesce(1.0 / (60.0 + lex.lex_rank), 0.0)
          + coalesce(1.0 / (60.0 + sem.sem_rank), 0.0)
          + case when coalesce(lex.alias_hit, false) then 0.015 else 0.0 end as rrf_score
      from lex
      full outer join sem on lex.id = sem.id
      join public.memory_notes n on n.id = coalesce(lex.id, sem.id)
      order by rrf_score desc, n.updated_at desc
      limit lim
    )
    select jsonb_agg(
      jsonb_build_object(
        'kind', kind,
        'title', title,
        'body', body,
        'links', links,
        'aliases', aliases,
        'review_at', review_at
      )
      order by rrf_score desc, updated_at desc
    )
    from fused
  ), '[]'::jsonb);
end $$;

-- 4) Vektörü eksik notları listeleme ve embedding yazma RPC'leri (yalnızca service_role)
create or replace function public.cloud_list_unembedded_notes(
  t uuid default null,
  max_rows int default 20
) returns table (
  id uuid,
  team_id uuid,
  kind text,
  title text,
  body text,
  tags text[],
  aliases text[]
)
language sql security definer set search_path = '' as $$
  select id, team_id, kind, title, body, tags, aliases
  from public.memory_notes
  where status = 'active'
    and kind not in ('core', 'summary')
    and embedding is null
    and (t is null or team_id = t)
  order by updated_at desc
  limit least(greatest(coalesce(max_rows, 20), 1), 50);
$$;

create or replace function public.cloud_set_note_embedding(
  note_id uuid,
  vec extensions.vector(768),
  model_name text default 'gemini-embedding-001'
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if note_id is null or vec is null then
    return false;
  end if;

  -- updated_at sütununa dokunma: yalnızca gömme meta verilerini güncelle
  update public.memory_notes
  set
    embedding = vec,
    embedding_model = left(trim(coalesce(nullif(trim(model_name), ''), 'gemini-embedding-001')), 80),
    embedded_at = now()
  where id = note_id
    and status = 'active'
    and kind not in ('core', 'summary');

  return found;
end $$;

-- 5) Yetkiler
revoke all on function private.memory_notes_fts_sync() from public, anon, authenticated;

revoke all on function public.cloud_search_memory(uuid, uuid, text, extensions.vector, int, double precision) from public, anon, authenticated;
grant execute on function public.cloud_search_memory(uuid, uuid, text, extensions.vector, int, double precision) to service_role;

revoke all on function public.cloud_list_unembedded_notes(uuid, int) from public, anon, authenticated;
grant execute on function public.cloud_list_unembedded_notes(uuid, int) to service_role;

revoke all on function public.cloud_set_note_embedding(uuid, extensions.vector, text) from public, anon, authenticated;
grant execute on function public.cloud_set_note_embedding(uuid, extensions.vector, text) to service_role;
