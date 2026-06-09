/* =============================================
   オラカ作成ツール - 設定ファイル
   ============================================= */

// 管理者メールアドレス（全ユーザーのカードを閲覧・削除可能）
const ADMIN_EMAILS = ['oraorashare@gmail.com'];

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

// テキスト位置（mm単位、カード左上が原点）
const TEXT_POS = {
  monster: {
    cost:        { x:  4.2, y: 3.2 },
    name:        { x: 35.5, y: 2.0 },
    race:        { x: 35.5, y: 7.1 },
    atk:         { x: 60.6, y: 10.8 },
    effectLabel: { x:  1.7, y: 55.4 },
    effectText:  { x:  2.4, y: 57.6, maxW: 58.3, lineH: 2.4 },
    flavorText:  { x: 31.5, y: 80.9, maxW: 58.3, lineH: 2.4, maxH: 4.8 },
  },
  magic: {
    cost:         { x:  4.2, y: 3.2 },
    name:         { x: 35.5, y: 2.0 },
    race:         { x: 35.5, y: 7.1 },
    effect1Label: { x:  2.4, y: 43.9 },
    effect1Text:  { x:  2.4, y: 46.6, maxW: 58.3, lineH: 2.4, maxH: 14.6 },
    effect2Label: { x:  2.4, y: 65.7 },
    effect2Text:  { x:  2.4, y: 68.4, maxW: 58.3, lineH: 2.4, maxH: 14.6 },
  },
};

// カード名の字間（px、負の値で詰める）
const NAME_LETTER_SPACING = -1.5;

// DBパネル・デッキパネルのプレビュー幅（px）
const PREVIEW_WIDTH = 500;
document.documentElement.style.setProperty('--preview-width', `${PREVIEW_WIDTH + 40}px`);

// フォントサイズ（px）
const FONT_SIZE = {
  cost:        35,  // コスト数字
  name:        22,  // カード名
  race:        12,  // テーマ
  atk:         28,  // パワー
  effectLabel: 10,  // 効果ラベル
  effectText:  12,  // 効果テキスト（モンスター）
  magicText:   12,  // 効果テキスト（魔法）
  flavorText:  10,  // フレーバーテキスト
};

// SVGオーバーレイの不透明度（0.0=完全透明 〜 1.0=完全不透明）
const SVG_ALPHA = 0.3;

// SVGシェイプの縁取り
const SVG_SHAPE_STROKE_COLOR = '#000000';  // 縁取り色
const SVG_SHAPE_STROKE_WIDTH = 0.2;        // 縁取り幅（mm）（0=無効）

// フッターボタンの不透明度
const FOOT_BTN_ON_ALPHA  = 0.8;
const FOOT_BTN_OFF_ALPHA = 0.3;

// カード種別ごとの固定テーマ色
const CARD_THEMES = {
  monster: {
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
    textColor:  '#1a1b29',
    flavorText: '#1a1b29',
  },
  magic: {
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
  },
  anima: {
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
    textColor:  '#1a1b29',
    flavorText: '#1a1b29',
  },
};
