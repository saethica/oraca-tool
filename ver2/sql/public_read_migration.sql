-- =====================================================================
-- 公開カード一覧（ver2/cards.html）用マイグレーション
-- ---------------------------------------------------------------------
-- ログイン不要で全ユーザーのカードを閲覧できるようにする。
-- 変更するのは select（閲覧）だけ。insert / update / delete は従来通り
-- 本人（と管理者）のみ。
-- Supabase ダッシュボードの SQL Editor で全文を実行してください（冪等）。
-- =====================================================================

begin;

-- マスタ・テーマ: 未ログイン（anon）でも閲覧可
drop policy if exists v2_common_select on public.m_ver2_common;
create policy v2_common_select on public.m_ver2_common
  for select to anon, authenticated using (true);

drop policy if exists v2_theme_select on public.r_ver2_theme;
create policy v2_theme_select on public.r_ver2_theme
  for select to anon, authenticated using (true);

-- カード: 全ユーザーのカードを誰でも閲覧可
drop policy if exists v2_card_select on public.r_ver2_card;
create policy v2_card_select on public.r_ver2_card
  for select to anon, authenticated using (true);

-- 効果: 親カードが見える範囲で閲覧可（カードは全公開なので実質全件）
drop policy if exists v2_effects_select on public.r_ver2_card_effects;
create policy v2_effects_select on public.r_ver2_card_effects
  for select to anon, authenticated
  using (exists (select 1 from public.r_ver2_card c
                 where c.id = r_ver2_card_effects.card_id));

-- イラスト画像: ver2 フォルダの画像は誰でも閲覧可（署名付きURLの発行に必要）
drop policy if exists v2_images_public_select on storage.objects;
create policy v2_images_public_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'card_images'
         and (storage.foldername(name))[2] = 'ver2');

commit;
