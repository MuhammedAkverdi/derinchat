-- Hesap silme hazırlık RPC'si (delete-account Edge Function için, yalnızca service_role çağırabilir).
-- Tüm ifadeler idempotenttir.

create or replace function public.prepare_account_deletion_for_service(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_paths text[] := '{}'::text[];
begin
  if p_user_id is null then
    raise exception 'Geçersiz kullanıcı';
  end if;

  -- Eşzamanlı üyelik/silme yarışlarını önlemek için kullanıcının takımlarını kilitle
  perform 1
     from public.teams
    where id in (
      select team_id
        from public.team_members
       where user_id = p_user_id
    )
    order by id
    for update;

  -- Kaptanı olduğu çok üyeli takımlarda başka kaptan yoksa silmeyi engelle
  for r in
    select team_id
      from public.team_members
     where user_id = p_user_id
       and role = 'captain'
  loop
    if exists (
      select 1
        from public.team_members tm
       where tm.team_id = r.team_id
         and tm.user_id <> p_user_id
    ) and not exists (
      select 1
        from public.team_members tm
       where tm.team_id = r.team_id
         and tm.role = 'captain'
         and tm.user_id <> p_user_id
    ) then
      raise exception 'Takımın tek kaptanısın. Hesabını silmeden önce Ayarlar bölümünden kaptanlığı başka bir üyeye devretmelisin.'
        using errcode = 'P0409';
    end if;
  end loop;

  -- Storage temizliği için geri bildirim ekran görüntüsü yollarını topla
  select coalesce(array_agg(p), '{}'::text[])
    into v_paths
    from (
      select unnest(screenshot_paths) as p
        from public.feedback
       where user_id = p_user_id
    ) s
   where p is not null
     and btrim(p) <> '';

  -- Kullanıcının tek üye olduğu takımları sil (ilişkili kayıtlar cascade ile silinir)
  delete from public.teams t
   where exists (
     select 1
       from public.team_members tm
      where tm.team_id = t.id
        and tm.user_id = p_user_id
   )
     and not exists (
     select 1
       from public.team_members tm
      where tm.team_id = t.id
        and tm.user_id <> p_user_id
   );

  -- Üyesi hiç kalmamış ve kullanıcının oluşturduğu yetim takımları sil
  delete from public.teams t
   where t.created_by = p_user_id
     and not exists (
       select 1
         from public.team_members tm
        where tm.team_id = t.id
     );

  -- Kalan takımlarda created_by referansını başka bir kaptana (yoksa en eski üyeye) devret
  update public.teams t
     set created_by = (
       select tm.user_id
         from public.team_members tm
        where tm.team_id = t.id
          and tm.user_id <> p_user_id
        order by (tm.role = 'captain') desc, tm.joined_at asc, tm.user_id asc
        limit 1
     )
   where t.created_by = p_user_id;

  -- Kalan köprülerde kaptan yoksa köprüyü sil, varsa created_by referansını kalan kaptana devret
  delete from public.bridges b
   where b.created_by = p_user_id
     and not exists (
       select 1
         from public.team_members tm
        where tm.team_id = b.team_id
          and tm.role = 'captain'
          and tm.user_id <> p_user_id
     );

  update public.bridges b
     set created_by = (
       select tm.user_id
         from public.team_members tm
        where tm.team_id = b.team_id
          and tm.role = 'captain'
          and tm.user_id <> p_user_id
        order by tm.joined_at asc, tm.user_id asc
        limit 1
     )
   where b.created_by = p_user_id;

  -- Sağ kalan takımlarda kullanıcının kanal mesajları on delete set null ile DerinAI (NULL) görünmesin
  delete from public.channel_messages
   where user_id = p_user_id;

  -- Kişisel hafıza notlarını ve eski bildirim belirteçlerini temizle
  delete from public.memory_notes
   where user_id = p_user_id;

  -- auth.users silinmeden önce üyelik satırlarını temizle
  delete from public.team_members
   where user_id = p_user_id;

  return jsonb_build_object(
    'ok', true,
    'screenshot_paths', coalesce(v_paths, '{}'::text[])
  );
end $$;

revoke all on function public.prepare_account_deletion_for_service(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion_for_service(uuid) to service_role;
