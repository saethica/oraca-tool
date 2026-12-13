-- =====================================================================
-- 管理者が他ユーザーのカードも編集できるようにするマイグレーション
-- ---------------------------------------------------------------------
-- Supabase ダッシュボードの SQL Editor で、このファイル全体を
-- そのまま実行してください（何度実行しても同じ結果になります）。
--
-- 変更内容:
--   1. r_ver2_card の更新ポリシーに管理者を追加
--   2. r_ver2_card_effects の登録・削除ポリシーに管理者を追加
--      （効果の更新は「削除→再登録」で行うため）
--   3. v2_save_card の所有者チェックに管理者を追加
--   4. Storage: 管理者は他ユーザーのフォルダにも画像を
--      アップロード・削除できるポリシーを追加
--      （画像パスは「所有者ID/ver2/<UUID>.jpg」の制約があるため、
--        管理者が編集した場合も所有者のフォルダに保存します）
--
-- 削除（カード自体の削除）は所有者のみのままです。
-- =====================================================================

begin;

-- 1. カード更新
drop policy if exists v2_card_update on public.r_ver2_card;
create policy v2_card_update on public.r_ver2_card
  for update to authenticated
  using      (user_id = (select auth.uid()) or (select public.v2_is_admin()))
  with check (user_id = (select auth.uid()) or (select public.v2_is_admin()));

-- 2. 効果の登録・削除
drop policy if exists v2_effects_insert on public.r_ver2_card_effects;
create policy v2_effects_insert on public.r_ver2_card_effects
  for insert to authenticated
  with check (exists (select 1 from public.r_ver2_card c
                      where c.id = r_ver2_card_effects.card_id
                        and (c.user_id = (select auth.uid())
                             or (select public.v2_is_admin()))));

drop policy if exists v2_effects_delete on public.r_ver2_card_effects;
create policy v2_effects_delete on public.r_ver2_card_effects
  for delete to authenticated
  using (exists (select 1 from public.r_ver2_card c
                 where c.id = r_ver2_card_effects.card_id
                   and (c.user_id = (select auth.uid())
                        or (select public.v2_is_admin()))));

-- 3. 保存 RPC の所有者チェック（関数全体を差し替え）
create or replace function public.v2_save_card(p_card jsonb, p_effects jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_id     uuid;
  v_effect jsonb;
  v_seq    integer := 0;
begin
  if v_uid is null then
    raise exception 'ログインが必要です' using errcode = '42501';
  end if;
  if p_card is null or jsonb_typeof(p_card) <> 'object' then
    raise exception 'カードの形式が不正です' using errcode = '22023';
  end if;
  p_effects := coalesce(p_effects, '[]'::jsonb);
  if jsonb_typeof(p_effects) <> 'array' or jsonb_array_length(p_effects) > 3 then
    raise exception '効果は3つまでです' using errcode = '22023';
  end if;

  v_id := nullif(p_card ->> 'id', '')::uuid;

  if v_id is null then
    insert into public.r_ver2_card
      (user_id, card_class, event_class, name, theme, cost, power, direction, flavor, image_path)
    values (
      v_uid,
      (p_card ->> 'card_class')::numeric,
      (p_card ->> 'event_class')::numeric,
      p_card ->> 'name',
      nullif(p_card ->> 'theme', '')::uuid,
      (p_card ->> 'cost')::numeric,
      (p_card ->> 'power')::numeric,
      (p_card ->> 'direction')::numeric,
      nullif(p_card ->> 'flavor', ''),
      nullif(p_card ->> 'image_path', '')
    )
    returning id into v_id;
  else
    update public.r_ver2_card set
      card_class  = (p_card ->> 'card_class')::numeric,
      event_class = (p_card ->> 'event_class')::numeric,
      name        = p_card ->> 'name',
      theme        = nullif(p_card ->> 'theme', '')::uuid,
      cost        = (p_card ->> 'cost')::numeric,
      power       = (p_card ->> 'power')::numeric,
      direction   = (p_card ->> 'direction')::numeric,
      flavor      = nullif(p_card ->> 'flavor', ''),
      image_path  = nullif(p_card ->> 'image_path', '')
    where id = v_id and (user_id = v_uid or public.v2_is_admin());

    if not found then
      raise exception 'カードが見つからないか、更新する権限がありません' using errcode = '42501';
    end if;

    -- 効果は丸ごと入れ替える（並べ替え・削除にも対応するため）
    delete from public.r_ver2_card_effects where card_id = v_id;
  end if;

  for v_effect in select value from jsonb_array_elements(p_effects) loop
    if jsonb_typeof(v_effect) <> 'object' then
      raise exception '効果の形式が不正です' using errcode = '22023';
    end if;
    v_seq := v_seq + 1;
    insert into public.r_ver2_card_effects (card_id, seq, area, count, phase, target, sentence)
    values (
      v_id,
      v_seq,
      (v_effect ->> 'area')::numeric,
      (v_effect ->> 'count')::numeric,
      (v_effect ->> 'phase')::numeric,
      nullif(v_effect ->> 'target', ''),
      v_effect ->> 'sentence'
    );
  end loop;

  return v_id;
end;
$$;

revoke all on function public.v2_save_card(jsonb, jsonb) from public, anon;
grant execute on function public.v2_save_card(jsonb, jsonb) to authenticated;

-- 4. Storage: 管理者の画像アップロード・削除
--    既存ポリシーとは OR で効くので、追加するだけでよい
drop policy if exists v2_images_admin_insert on storage.objects;
create policy v2_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'card_images'
              and (storage.foldername(name))[2] = 'ver2'
              and (select public.v2_is_admin()));

drop policy if exists v2_images_admin_delete on storage.objects;
create policy v2_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'card_images'
         and (storage.foldername(name))[2] = 'ver2'
         and (select public.v2_is_admin()));

commit;
