/* =============================================
   オラカ作成ツール - 設定ファイル
   ============================================= */

// 管理者メールアドレス（全ユーザーのカードを閲覧・削除可能）
const ADMIN_EMAILS = ['oraorashare@gmail.com'];

// カード種別ごとの固定テーマ色
const CARD_THEMES = {
  monster: {
    bg:         '#000000',
    border:     '#694a48',
    cost:       '#6a1512',
    nameText:   '#cacfd3',
    labelText:  '#cacfd3',
    textColor:  '#cacfd3',
    flavorText: '#cacfd3',
    footBtnOn:  '#774a4a',
    footBtnOff: '#444444',
  },
  magic: {
    bg:         '#000000',
    border:     '#2a4060',
    cost:       '#1c2e48',
    nameText:   '#cacfd3',
    labelText:  '#cbd6e0',
    textColor:  '#cbd6e0',
    flavorText: '#cbd6e0',
  },
  anima: {
    bg:         '#000000',
    border:     '#9a989c',
    cost:       '#646269',
    nameText:   '#000000',
    labelText:  '#000000',
    textColor:  '#000000',
    flavorText: '#000000',
    footBtnOn:  '#cacfd3',
    footBtnOff: '#444444',
  },
};
