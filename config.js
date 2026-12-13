/* =============================================
   オラカ作成ツール - 設定ファイル
   ============================================= */

// ─── 管理者 ───────────────────────────────────
const ADMIN_EMAILS = ['oraorashare@gmail.com'];

// ─── Supabase テーブル / ストレージ ──────────
const TABLE            = 'r_card';        // カードテーブル
const BUCKET           = 'card_images';   // 画像バケット
const DECK_TABLE       = 'r_deck';        // デッキテーブル
const DECK_CARD_TABLE  = 'r_deck_card';   // デッキカードテーブル
const FIELD_LIMIT_TABLE = 'm_field_limit'; // 入力上限マスタ

// ─── テーマ（ライト / ダーク） ─────────────────
const THEME_STORAGE_KEY = 'oraka-theme';

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const sw = document.getElementById('theme-switch');
  if (sw) sw.checked = theme === 'dark';
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch {}
  applyTheme(next);
}

// 保存済み設定 > OSの配色設定 の優先順で初期テーマを決める
(function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_STORAGE_KEY); } catch {}
  applyTheme(saved
    || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
})();

// ─── シート・カードサイズ ─────────────────────
const SHEET_DPI        = 150;   // プレビュー表示 DPI
const SHEET_MARGIN_MM  = 6;     // 用紙外周の余白（mm）
const CARD_GAP_MM      = 1.5;   // カード間の隙間（mm）

// ─── パネル UI ────────────────────────────────
const PREVIEW_WIDTH         = 500;   // DBパネル・デッキパネルのプレビュー幅（px）
const DB_PANEL_MAX_WIDTH    = 2000;  // DBパネルの最大幅（px）
const DECK_PANEL_MAX_WIDTH  = 2000;  // デッキパネルの最大幅（px）
;(function() {
  const r = document.documentElement.style;
  r.setProperty('--preview-width',        `${PREVIEW_WIDTH + 40}px`);
  r.setProperty('--db-panel-max-width',   `${DB_PANEL_MAX_WIDTH}px`);
  r.setProperty('--deck-panel-max-width', `${DECK_PANEL_MAX_WIDTH}px`);
})();

// フォント設定
// TTF/OTF/WOFFファイルのパス、またはGoogle FontsのURL
const FONT_URL    = 'fonts/京華老宋体v2.002.ttf';
const FONT_FAMILY = '京華老宋体v2.002';
(function() {
  if (/\.(ttf|otf|woff2?|eot)(\?.*)?$/i.test(FONT_URL)) {
    // ローカルフォントファイル → @font-face で読み込む
    const style = document.createElement('style');
    style.textContent = `@font-face { font-family: '${FONT_FAMILY}'; src: url('${FONT_URL}'); }`;
    document.head.appendChild(style);
  } else {
    // Google Fonts など外部CSSリンク
    const link = document.createElement('link');
    link.rel  = 'stylesheet';
    link.href = FONT_URL;
    document.head.appendChild(link);
  }
})();

// テキストカラー
const TEXT_FILL_COLOR    = '#000000';  // 文字色
const TEXT_STROKE_COLOR  = '#ffffff';  // 縁取り色
const TEXT_OUTLINE_RATIO = 0.00;     // 縁取り幅 = フォントサイズ × この比率（0=無効）

// テキスト位置（mm単位、カード左上が原点）。
// name/theme の x はコストバッジを避けて動的に決まるため持たない（main.js の nameCenterX 参照）。
// 効果ラベルは廃止し、ラベルが占めていた分そのまま本文の開始位置に充てている
const TEXT_POS = {
  monster: {
    cost:        { x:  6.0, y: 3.2 },
    name:        { y: 2.0 },
    theme:        { y: 7.1 },
    atk:         { x: 60.6, y: 10.8 },
    effectText:  { x:  2.4, y: 55.4, maxW: 58.3, lineH: 2.4 },
    flavorText:  { x: 31.5, y: 80.9, maxW: 58.3, lineH: 2.4, maxH: 4.8 },
  },
  magic: {
    cost:         { x:  6.0, y: 3.2 },
    name:         { y: 2.0 },
    theme:         { y: 7.1 },
    effect1Text:  { x:  2.4, y: 43.9, maxW: 58.3, lineH: 2.4, maxH: 17.3 },
    effect2Text:  { x:  2.4, y: 65.7, maxW: 58.3, lineH: 2.4, maxH: 17.3 },
    // 効果2の下の余白に収まるよう、y は文字エリアの下端（上方向に maxH ぶん描画）
    flavorText:   { x: 31.5, y: 87.0, maxW: 58.3, lineH: 2.2, maxH: 4.0 },
  },
};

// カード名の字間（px、負の値で詰める）
const NAME_LETTER_SPACING = -1.5;


// フォントサイズ（px）
const FONT_SIZE = {
  cost:        35,  // コスト数字
  name:        22,  // カード名
  theme:        12,  // テーマ
  atk:         28,  // パワー
  effectText:  12,  // 効果テキスト（モンスター）
  magicText:   12,  // 効果テキスト（魔法）
  flavorText:  10,  // フレーバーテキスト
};

// SVGオーバーレイの不透明度（0.0=完全透明 〜 1.0=完全不透明）
const SVG_ALPHA = 0.1;

// SVGシェイプの縁取り
const SVG_SHAPE_STROKE_COLOR = '#000000';  // 縁取り色
const SVG_SHAPE_STROKE_WIDTH = 0.2;        // 縁取り幅（mm）（0=無効）

// フッターボタンの不透明度
const FOOT_BTN_ON_ALPHA  = 0.9;
const FOOT_BTN_OFF_ALPHA = 0.6;

// ─── 入力文字数・数値の上限 ────────────────────
// 実体は Supabase の m_field_limit テーブルで管理する。
// ここに書く値はテーブル未取得時（オフライン等）のフォールバックのみ。
// 数値を変えたいときはコードではなく m_field_limit の行を編集すること。
const FIELD_LIMITS = {
  cost:    { min: 0, max: 99   },  // コスト: 2桁（0以上）
  atk:     { min: 0, max: 9999 },  // パワー: 4桁
  name:    { maxLength: 14  },     // カード名: 14桁
  theme:    { maxLength: 23  },     // テーマ: 23桁
  effect:  { maxLength: 224 },     // 効果（モンスター）/ 効果1（魔法）: 224桁
  effect2: { maxLength: 140 },     // 効果2（魔法）: 140桁
  flavor:  { maxLength: 68  },     // フレーバーテキスト: 68桁
};

// m_field_limit から実際の上限値を取得し、FIELD_LIMITS を上書きする。
// 取得に失敗した場合は上のフォールバック値のまま動作する。
async function loadFieldLimitsFromDB() {
  const { data, error } = await sb.from(FIELD_LIMIT_TABLE).select('*');
  if (error || !data) {
    console.warn('入力上限の取得に失敗、フォールバック値を使用します:', error?.message);
    return;
  }
  if (data.length === 0) {
    // エラーにはならないが、テーブルが空 or RLSで全行フィルタされた場合はここに来る。
    // フォールバック値のまま動いてしまうため、気づけるよう明示的に警告しておく
    console.warn(
      `m_field_limit が0件でした。テーブルが空か、RLSで読み取りできない可能性があります。` +
      `フォールバック値を使用します。`
    );
    return;
  }
  data.forEach(row => {
    FIELD_LIMITS[row.field_key] = row.kind === 'range'
      ? { min: row.min_value ?? 0, max: row.max_value }
      : { maxLength: row.max_value };
  });
  // 既にエディタが表示済みなら、取得した上限で描き直す。
  // ただし、この取得は非同期でユーザーの入力開始と競合しうるため、
  // 編集中（editorDirty）の場合は再描画で入力内容を消さないようスキップする
  if (document.getElementById('editor-left')?.innerHTML && !editorDirty) renderForm();
}
