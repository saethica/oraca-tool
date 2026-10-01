---
name: verify
description: このリポジトリ（静的サイト + Supabase）の動作確認手順
---

# 動作確認レシピ

ビルド不要の静的サイト。ver1（ルート直下）と ver2（`ver2/`、ES modules）の2本立て。
ログイン後はバージョン選択（`version-select.js`）が挟まる。

ver1: Supabase 認証が全面オーバーレイでブロックするが、
`showApp({ email: 'test@example.com' })` → `chooseVersion('ver1')` を page.evaluate で呼べば
ログインなしで UI を表示できる（DB 通信を伴わないローカル機能はすべて検証可能）。

ver2: `requireSession()` が localStorage のセッションを読むので、addInitScript で
`sb-fhtggayvdgnmxcupxzqn-auth-token` に有効期限が未来のダミーセッション
（`{access_token, refresh_token, expires_at, user:{id,email}}`）を入れ、
`page.route('https://fhtggayvdgnmxcupxzqn.supabase.co/**')` で REST / RPC / Storage を
インメモリでモックすれば、保存・一覧・デッキまで通しで検証できる。
CSP が厳しい（インラインスクリプト禁止）ので、コンソールに CSP 違反が出たら新規の問題として扱う。
DB 側（`ver2/sql/ver2_setup.sql`）は PGlite に auth.uid()/auth.jwt()/ロールのスタブを作って流すと RLS まで検証できる。

## 手順

1. 構文チェック: `node --check main.js editor.js panel.js deck.js db.js auth.js config.js version-select.js`
   ver2 は ES modules なので `node --input-type=module --check < ver2/js/xxx.js`（theme-init.js のみ通常スクリプト）
2. 静的サーバー: Node の http でリポジトリルートを配信（8123 番など）
3. Playwright（chromium）でドライブ:
   - `npx playwright install chromium`（未導入時）
   - `page.evaluate(() => { showApp({ email: 'test@example.com' }); chooseVersion('ver1'); })` で認証バイパス
   - デスクトップ 1440x900 とモバイル 390x844 の両方を確認
4. 確認ポイント:
   - カード登録モード: 入力→中央カードのライブプレビュー反映、引き出し線表示
   - イラスト: `#f-image` にアップロード→カード上でドラッグ/ホイール（`currentImgPos` が変化）
   - 状態バッジ: 初期は「新規登録」+「登録」ボタン。シート上のDB由来カードをクリックすると
     「カード更新」+「更新」ボタンに切替（`#editor-status` / `#btn-save-one`）
   - 破棄確認: 入力後に「新規作成」やカード切替で confirm ダイアログ
     （Playwright はダイアログを自動 dismiss するので `page.on('dialog')` で制御すること）
   - 印刷モード: ボタンは「シートをクリア」「シートを出力」のみ。シートへのカード投入は
     一覧パネルの「追加」から（テストでは `cards.push({...})` で偽装投入すると速い）
   - パネルタブ: カード一覧⇄デッキ一覧の切替（ヘッダー右の「一覧」ボタンから開く）
   - モバイル: モード切替非表示、「一覧」「新規作成」「登録」ボタンは表示

## 既知の無害なエラー

- なし（かつて存在した `card-design/*.html` の 404 は、未使用の loadCardSvgTemplates
  ごと削除済み。コンソールにエラーが出たら新規の問題として扱うこと）
