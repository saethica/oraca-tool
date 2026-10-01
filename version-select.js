/* =============================================
   バージョン選択（ver1 / ver2）
   ---------------------------------------------
   ログイン後、アプリ本体を表示する前に選択画面を挟む。
     ver1 … このページ（これまでの画面）をそのまま表示
     ver2 … ver2/index.html へ遷移（ログイン状態は引き継がれる）
   auth.js の showApp / showAuthOverlay から呼ばれる。
   ============================================= */

const VER2_URL = 'ver2/index.html';

// このページで ver1 を選択済みか（トークン更新で showApp が再度呼ばれても選択画面に戻さない）
let versionChosen = false;

function showVersionSelect() {
  document.getElementById('app-root').style.display        = 'none';
  document.getElementById('version-overlay').style.display = 'flex';
}

function hideVersionSelect() {
  document.getElementById('version-overlay').style.display = 'none';
}

function chooseVersion(version) {
  if (version === 'ver2') {
    // 未保存の入力がある場合は、ver1 の beforeunload で確認ダイアログが出る
    location.href = VER2_URL;
    return;
  }
  versionChosen = true;
  hideVersionSelect();
  document.getElementById('app-root').style.display = 'contents';
}

// ヘッダーの「バージョン選択」ボタンから選択画面を開き直す
function openVersionSelect() {
  versionChosen = false;
  showVersionSelect();
}

// ログアウト時は選択状態をリセット（次のログインで再び選択画面を出す）
function resetVersionSelect() {
  versionChosen = false;
  hideVersionSelect();
}
