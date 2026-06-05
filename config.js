/* =============================================
   オラカ作成ツール - 設定ファイル
   ============================================= */

// 管理者メールアドレス（全ユーザーのカードを閲覧・削除可能）
const ADMIN_EMAILS = ['oraorashare@gmail.com'];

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
