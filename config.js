/* =============================================
   オラカ作成ツール - 設定ファイル
   ============================================= */

// 管理者メールアドレス（全ユーザーのカードを閲覧・削除可能）
const ADMIN_EMAILS = ['oraorashare@gmail.com'];

// テキストカラー
const TEXT_FILL_COLOR    = '#000000';  // 文字色
const TEXT_STROKE_COLOR  = '#ffffff';  // 縁取り色
const TEXT_OUTLINE_RATIO = 0.00;     // 縁取り幅 = フォントサイズ × この比率（0=無効）

// フォントサイズ（px）
const FONT_SIZE = {
  cost:        35,  // コスト数字
  name:        25,  // カード名
  race:        12,  // 種族
  atk:         30,  // 攻撃力
  effectLabel: 10,  // 効果ラベル
  effectText:  12,  // 効果テキスト（モンスター）
  magicText:   12,  // 効果テキスト（魔法）
  flavorText:  10,  // フレーバーテキスト
};

// SVGオーバーレイの不透明度（0.0=完全透明 〜 1.0=完全不透明）
const SVG_ALPHA = 0.3;

// フッターボタンの不透明度
const FOOT_BTN_ON_ALPHA  = 0.8;
const FOOT_BTN_OFF_ALPHA = 0.3;

// テクスチャ合成設定
const TEXTURE_BLEND = 'screen'; // 'multiply' | 'overlay' | 'screen' など
const TEXTURE_ALPHA = 0.6;        // 0.0〜1.0

// カード枠の太さ（px）— 上下左右それぞれ変更可（神獣はモンスターと共用）
const CARD_BORDER_MONSTER = { top: 7, bottom: 40, left: 7, right: 7 };
const CARD_BORDER_MAGIC   = { top: 7, bottom: 7, left: 7, right: 7 };

// カード種別ごとの固定テーマ色
const CARD_THEMES = {
  monster: {
    bg:         '#000000',
    border:     '#1a1b29',
    cost:       '#6a1512',
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
    textColor:  '#1a1b29',
    flavorText: '#1a1b29',
    footBtnOn:  '#742e19',
    footBtnOff: '#252525',
  },
  magic: {
    bg:         '#000000',
    border:     '#1a1b29',
    cost:       '#1c2e48',
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
    textColor:  '#1a1b29',
    flavorText: '#1a1b29',
  },
  anima: {
    bg:         '#000000',
    border:     '#1a1b29',
    cost:       '#646269',
    nameText:   '#1a1b29',
    labelText:  '#1a1b29',
    textColor:  '#1a1b29',
    flavorText: '#1a1b29',
    footBtnOn:  '#788997',
    footBtnOff: '#252525',
  },
};
