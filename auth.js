/* =============================================
   Supabase 認証モジュール
   ============================================= */

const SUPABASE_URL     = 'https://fhtggayvdgnmxcupxzqn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZodGdnYXl2ZGdubXhjdXB4enFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MDU5OTUsImV4cCI6MjA5NDA4MTk5NX0.LLR6QRUpym-lb1tSABQixyENzAwmNxU1KD9guuH2X_o';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── タブ状態 ─────────────────────────────────
let authMode = 'login'; // 'login' | 'signup'

// ログイン中のユーザー情報をキャッシュ（onAuthStateChangeで更新）。
// sb.auth.getUser() は毎回Authサーバーへ問い合わせる（≠getSessionのローカル読み取り）ため、
// 各操作のたびに呼ぶと無駄なネットワーク往復が増える。ここに保持した値を使い回す。
let currentUser = null;

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('.auth-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.tab === mode)
  );
  document.getElementById('auth-submit').textContent =
    mode === 'login' ? 'ログイン' : 'アカウント作成';
  document.getElementById('auth-error').textContent = '';
  document.getElementById('auth-confirm-wrap').style.display =
    mode === 'signup' ? 'block' : 'none';
}

// ─── 認証状態の監視 ───────────────────────────
sb.auth.onAuthStateChange((_event, session) => {
  if (session?.user) {
    showApp(session.user);
  } else {
    showAuthOverlay();
  }
});

// ─── ログイン / 新規登録 ──────────────────────
async function submitAuth() {
  const email    = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errorEl  = document.getElementById('auth-error');
  const btn      = document.getElementById('auth-submit');

  if (!email || !password) {
    errorEl.textContent = 'メールアドレスとパスワードを入力してください';
    return;
  }
  if (authMode === 'signup') {
    const confirm = document.getElementById('auth-confirm').value;
    if (password !== confirm) {
      errorEl.textContent = 'パスワードが一致しません';
      return;
    }
    if (password.length < 6) {
      errorEl.textContent = 'パスワードは6文字以上にしてください';
      return;
    }
  }

  btn.disabled = true;
  btn.textContent = '処理中...';
  errorEl.textContent = '';

  try {
    let result;
    if (authMode === 'login') {
      result = await sb.auth.signInWithPassword({ email, password });
    } else {
      result = await sb.auth.signUp({ email, password });
    }

    if (result.error) throw result.error;

    if (authMode === 'signup' && !result.data.session) {
      errorEl.style.color = '#2e7d32';
      errorEl.textContent = '確認メールを送信しました。メールのリンクをクリックしてください。';
      btn.disabled = false;
      btn.textContent = 'アカウント作成';
    }
  } catch (err) {
    errorEl.style.color = '#c0392b';
    errorEl.textContent = getAuthErrorMessage(err.message);
    btn.disabled = false;
    btn.textContent = authMode === 'login' ? 'ログイン' : 'アカウント作成';
  }
}

// ─── ログアウト ───────────────────────────────
async function signOut() {
  await sb.auth.signOut();
}

// ─── UI 表示制御 ──────────────────────────────
function showApp(user) {
  currentUser = user;
  window.isAdmin = ADMIN_EMAILS.includes(user.email);
  loadFieldLimitsFromDB(); // 入力上限をDBから取得してフォームへ反映
  document.getElementById('auth-overlay').style.display = 'none';
  // ログイン直後はバージョン選択（version-select.js）を挟む。ver1 を選択済みなら本体を表示
  if (versionChosen) {
    document.getElementById('app-root').style.display = 'contents'; // 透過ラッパー：子要素が body 直下扱いになる
  } else {
    showVersionSelect();
  }
  document.getElementById('user-email-display').textContent = user.email;
  document.getElementById('btn-logout').style.display   = 'inline-flex';
  const badge = document.getElementById('admin-badge');
  if (badge) badge.style.display = window.isAdmin ? 'inline-flex' : 'none';
}

function showAuthOverlay() {
  currentUser = null;
  window.isAdmin = false;
  resetVersionSelect();
  document.getElementById('auth-overlay').style.display = 'flex';
  document.getElementById('app-root').style.display     = 'none';
  document.getElementById('btn-logout').style.display   = 'none';
  document.getElementById('user-email-display').textContent = '';
  // フォームリセット
  document.getElementById('auth-email').value    = '';
  document.getElementById('auth-password').value = '';
  if (document.getElementById('auth-confirm'))
    document.getElementById('auth-confirm').value = '';
  document.getElementById('auth-error').textContent = '';
  document.getElementById('auth-error').style.color = '#c0392b';
  setAuthMode('login');
}

// ─── エラーメッセージ日本語化 ─────────────────
function getAuthErrorMessage(msg) {
  if (msg.includes('Invalid login credentials')) return 'メールアドレスまたはパスワードが正しくありません';
  if (msg.includes('Email not confirmed'))        return 'メールアドレスの確認が完了していません';
  if (msg.includes('User already registered'))    return 'このメールアドレスはすでに登録されています';
  if (msg.includes('Password should be'))         return 'パスワードは6文字以上にしてください';
  if (msg.includes('rate limit'))                 return 'しばらく時間をおいてから再試行してください';
  return `エラー: ${msg}`;
}

// ─── Enterキーでサブミット ────────────────────
document.addEventListener('keydown', e => {
  const overlay = document.getElementById('auth-overlay');
  if (e.key === 'Enter' && overlay.style.display !== 'none') {
    submitAuth();
  }
});
