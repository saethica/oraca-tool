/* =============================================
   オラカ作成ツール - メインスクリプト
   =============================================
   構成:
     1. 定数定義（用紙サイズ・カードサイズ）
     2. アプリ状態
     3. フォーム描画・切り替え
     4. カードの追加・削除
     5. チップ一覧の更新
     6. Canvas描画（モンスター・魔法）
     7. シートのレンダリング
     8. PNG出力
     9. クリア
   ============================================= */


/* =============================================
   1. 定数定義
   ============================================= */

// config.js の SHEET_DPI を基準に各ピクセル値を計算
const MM  = SHEET_DPI / 25.4; // 1mmあたりのピクセル数

// A4用紙サイズ（mm → px）
const A4W = Math.round(210 * MM); // 横
const A4H = Math.round(297 * MM); // 縦

// カードサイズ（mm → px）
const CW = Math.round(63 * MM); // カード横
const CH = Math.round(88 * MM); // カード縦

// シート上のマージン・カード間隔（config の mm 値 → px）
const MAR = Math.round(SHEET_MARGIN_MM * MM);
const GAP = Math.round(CARD_GAP_MM    * MM);

// A4に収まるカードの列数・行数を自動計算
const COLS = Math.floor((A4W - MAR * 2 + GAP) / (CW + GAP));
const ROWS = Math.floor((A4H - MAR * 2 + GAP) / (CH + GAP));

// 1シートに置けるカードの最大枚数
const MAX = COLS * ROWS;


/* =============================================
   2. アプリ状態
   ============================================= */

// 現在選択中のカード種別（'monster' or 'magic'）
let cardType = 'monster';

// シートに追加されたカードの配列
const cards = [];

// 編集中のカードインデックス（-1 = 新規追加モード）

// フォームで選択中のイラスト
let currentImageData = null;
let currentImage     = null;


/* =============================================
   2b. 描画定数
   ============================================= */

// カードの角丸半径（px）
const CARD_RADIUS = 12;

// カード名・テーマの最大幅を計算するときの左右余白（px）
const NAME_MAX_W_PAD = 72;

// 画面プレビューの表示上限（px / 倍率）
const PREVIEW_SHEET_MAX_W  = 860;
const PREVIEW_SHEET_MAX_SCALE = 2.2;

// PNG出力の倍率（150dpi → 300dpi）
const EXPORT_SCALE = 2;


/* =============================================
   3. フォーム描画・切り替え
   ============================================= */

/**
 * タブボタンをクリックしたときの処理
 * カード種別を切り替えて、フォームを再描画する
 *
 * @param {string} type - 'monster' または 'magic'
 * @param {HTMLElement} btn - クリックされたボタン要素
 */
function switchType(type, btn) {
  if (type === cardType) return;
  if (!confirmDiscard()) return; // 未保存入力の破棄確認（editor.js）

  cardType     = type;
  editingDb    = null;
  currentImageData = null;
  currentImage     = null;
  currentImgPos    = IMG_POS_DEFAULT();
  editorDirty      = false;

  document.querySelectorAll('.type-toggle button').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderForm();
  updateEditorStatus();
}

/* renderForm は editor.js（カード登録モード）で定義 */

// アップロード可能なイラストの上限サイズ（MB）
const MAX_IMAGE_MB = 20;

function previewImage(input) {
  if (!input.files || !input.files[0]) return;
  if (!handleImageFile(input.files[0])) input.value = '';
}

/**
 * 画像ファイルを検証してエディタに読み込む
 * （ファイル選択・ドラッグ&ドロップの両方から使う共通処理）
 * @returns {boolean} 受け付けた場合 true
 */
function handleImageFile(file) {
  // 入力検証: 画像ファイル以外・過大サイズは受け付けない
  if (!file.type.startsWith('image/')) {
    showSaveToast('画像ファイルを選択してください', true);
    return false;
  }
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    showSaveToast(`画像サイズは${MAX_IMAGE_MB}MB以下にしてください`, true);
    return false;
  }

  const reader = new FileReader();
  reader.onload = e => {
    currentImageData = e.target.result;
    currentImgPos    = IMG_POS_DEFAULT();
    currentImage = new Image();
    currentImage.onload = () => refreshEditorPreview();
    currentImage.src = currentImageData;
    const preview = document.getElementById('f-image-preview');
    if (preview) { preview.src = currentImageData; preview.style.display = 'block'; }
  };
  reader.readAsDataURL(file);
  return true;
}

// ページ読み込み時にフォームを初期描画
renderForm();


/* =============================================
   4. カードの追加・削除
   ============================================= */

/* シートへの追加は一覧パネル（copyCardToSheet）から行う。
   フォームからの登録・更新は editor.js の saveCurrentCardToDB が担当 */

/**
 * 指定インデックスのカードを配列から削除する
 *
 * @param {number} index - cards 配列のインデックス
 */
function removeCard(index) {
  cards.splice(index, 1);
  updateChips();
  renderSheet();
}

/* カードの編集（更新）は一覧・ギャラリーのダブルクリックから行う
   （editor.js の editDbCard）。印刷モードからの編集は廃止 */


/* =============================================
   5. チップ一覧の更新
   ============================================= */

/**
 * プレビューバー上部のカードチップ一覧と枚数情報を更新する
 * cards 配列が変わるたびに呼ぶ
 */
function updateChips() {
  const chipsEl = document.getElementById('card-chips');
  const metaEl  = document.getElementById('sheet-meta');

  // 合計枚数を計算
  const total = cards.reduce((sum, c) => sum + c.copies, 0);

  if (cards.length === 0) {
    chipsEl.innerHTML = '';
    metaEl.innerHTML  = 'シートにカードがありません';
    return;
  }

  // 枚数情報を表示
  metaEl.innerHTML = `合計 <strong>${total}</strong> 枚 / 残り <strong>${MAX - total}</strong> 枚`;

  // 各カードをチップとして表示（削除ボタン付き）
  chipsEl.innerHTML = cards.map((card, i) => `
    <div class="card-chip">
      <span class="chip-type ${card.type}">${card.type === 'monster' ? 'M' : 'S'}</span>
      <span>${escapeHtml(card.name)}</span>
      <span style="color:var(--text-muted)">x${card.copies}</span>
      ${card._saved ? '<span class="chip-saved" title="DB保存済み">✓</span>' : ''}
      <button class="btn-del" onclick="removeCard(${i})" title="削除">✕</button>
    </div>
  `).join('');
}


/* =============================================
   6. Canvas描画ユーティリティ
   ============================================= */

/**
 * テキストを指定幅で折り返して描画する
 * 日本語は1文字ずつ処理する
 *
 * @param {CanvasRenderingContext2D} ctx  - 描画コンテキスト
 * @param {string} text    - 描画するテキスト
 * @param {number} x       - 描画開始X座標
 * @param {number} y       - 描画開始Y座標
 * @param {number} maxW    - 1行の最大幅（px）
 * @param {number} lineH   - 行間（px）
 * @param {number} maxH    - 描画エリアの最大高さ（px）、はみ出したら「…」で打ち切り
 */
// 行頭に来てはいけない文字（句読点・閉じ括弧・小書き文字・長音など）。
// 折り返し時にこれらが次行の先頭に来る場合は、前の行の末尾へ送る（禁則処理）
const NO_LINE_START_CHARS = new Set(
  '。、，．,.!?！？」』）)]｝}】〉》〕:;・ー' +
  'ゝゞぁぃぅぇぉっゃゅょァィゥェォッャュョヵヶ'
);

// 数値（符号つき可）を強調表示するため、太字ぶんのフォントを作る
function boldVariantOf(font) {
  return /\bbold\b/.test(font) ? font : `bold ${font}`;
}

// テキストを「数値（[+-]?\d+）は分割不可能な1トークン」「それ以外は1文字ずつ」
// のユニット列に変換する。数値トークンは行の途中で分割されず、太字で描画される。
// emphasize=false のときは数値強調をせず、全文字を1文字ずつのユニットにする
// （フレーバーテキストなど、数値を強調したくない文章向け）
function tokenizeForEmphasis(text, emphasize = true) {
  if (!emphasize) return [...text].map(ch => ({ str: ch, bold: false }));

  const units = [];
  const re = /[+-]?\d+/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    for (const ch of text.slice(last, m.index)) units.push({ str: ch, bold: false });
    units.push({ str: m[0], bold: true });
    last = re.lastIndex;
  }
  for (const ch of text.slice(last)) units.push({ str: ch, bold: false });
  return units;
}

// emphasizeNumbers=false を渡すと数値強調をしない（フレーバーテキスト用）
function wrapText(ctx, text, x, y, maxW, lineH, maxH, emphasizeNumbers = true) {
  if (!text) return;

  const baseFont = ctx.font;
  const boldFont = boldVariantOf(baseFont);
  const stroke   = TEXT_OUTLINE_RATIO > 0;

  const widthOf = (str, bold) => {
    ctx.font = bold ? boldFont : baseFont;
    return ctx.measureText(str).width;
  };
  const draw = (segments, atY) => {
    let dx = x;
    for (const seg of segments) {
      ctx.font = seg.bold ? boldFont : baseFont;
      if (stroke) ctx.strokeText(seg.str, dx, atY);
      ctx.fillText(seg.str, dx, atY);
      dx += ctx.measureText(seg.str).width;
    }
    ctx.font = baseFont;
  };

  let segs  = [];
  let segsW = 0;
  let ly    = y;

  for (const unit of tokenizeForEmphasis(text, emphasizeNumbers)) {
    if (unit.str === '\n') {
      if (ly + lineH > y + maxH) { draw([...segs, { str: '…', bold: false }], ly); return; }
      draw(segs, ly);
      segs = []; segsW = 0; ly += lineH;
      continue;
    }

    const w = widthOf(unit.str, unit.bold);
    if (segsW + w > maxW) {
      // 禁則文字は行頭に置かず、はみ出しても前の行の末尾に付ける（数値トークンは対象外）
      const kinsoku = !unit.bold && NO_LINE_START_CHARS.has(unit.str);
      const toDraw  = kinsoku ? [...segs, unit] : segs;

      if (ly + lineH > y + maxH) { draw([...toDraw, { str: '…', bold: false }], ly); return; }
      draw(toDraw, ly);
      segs  = kinsoku ? [] : [unit];
      segsW = kinsoku ? 0 : w;
      ly   += lineH;
    } else {
      segs.push(unit);
      segsW += w;
    }
  }

  if (segs.length && ly <= y + maxH) draw(segs, ly);
}

/**
 * 先頭行には firstPrefix、折り返した2行目以降には contPrefix
 * （firstPrefixと同じ幅のインデント）を付けて禁則処理付きで描画する。
 * 箇条書きの「矢印は最初の行だけ、続きはインデントで揃える」表現に使う。
 * 本文中の数値（[+-]?\d+）は太字で強調される。
 *
 * @returns {number} 描画後の次のY座標
 */
function wrapTextIndented(ctx, text, x, y, maxW, lineH, maxH, firstPrefix, contPrefix) {
  const baseFont = ctx.font;
  const boldFont = boldVariantOf(baseFont);
  const stroke   = TEXT_OUTLINE_RATIO > 0;

  const widthOf = (str, bold) => {
    ctx.font = bold ? boldFont : baseFont;
    return ctx.measureText(str).width;
  };
  const draw = (segments, atY) => {
    let dx = x;
    for (const seg of segments) {
      ctx.font = seg.bold ? boldFont : baseFont;
      if (stroke) ctx.strokeText(seg.str, dx, atY);
      ctx.fillText(seg.str, dx, atY);
      dx += ctx.measureText(seg.str).width;
    }
    ctx.font = baseFont;
  };

  let ly    = y;
  let segs  = [{ str: firstPrefix, bold: false }];
  let segsW = widthOf(firstPrefix, false);

  for (const unit of tokenizeForEmphasis(text)) {
    const w = widthOf(unit.str, unit.bold);
    if (segsW + w > maxW) {
      const kinsoku = !unit.bold && NO_LINE_START_CHARS.has(unit.str);
      if (kinsoku) { segs.push(unit); segsW += w; }

      if (ly + lineH > y + maxH) { draw(segs, ly); return ly + lineH; }
      draw(segs, ly);
      ly += lineH;
      segs  = [{ str: contPrefix, bold: false }];
      segsW = widthOf(contPrefix, false);
      if (!kinsoku) { segs.push(unit); segsW += w; }
    } else {
      segs.push(unit);
      segsW += w;
    }
  }

  // プレフィックスだけ（実質空）の行は描画しない
  if (segs.length > 1 && ly + lineH <= y + maxH) { draw(segs, ly); ly += lineH; }

  return ly;
}

// 効果テキストの <item>/<if> タグをパースする。
// <item> が無ければ null を返し、呼び出し側は従来通りの段落表示にフォールバックする。
//   <item>
//     <if>発動条件</if>
//     ・効果1
//     ・効果2
//   </item>
function parseEffectItems(text) {
  if (!text || !/<item>/.test(text)) return null;

  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(text))) {
    let body = m[1];
    let condition = null;

    const ifMatch = /<if>([\s\S]*?)<\/if>/.exec(body);
    if (ifMatch) {
      condition = ifMatch[1].trim();
      body = body.slice(0, ifMatch.index) + body.slice(ifMatch.index + ifMatch[0].length);
    }

    const effects = body.split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0)
      .map(l => l.replace(/^[・\-]\s*/, '')); // 先頭の ・ や - は描画側で付け直すため除去

    if (condition || effects.length > 0) items.push({ condition, effects });
  }
  return items.length > 0 ? items : null;
}

// 効果テキストとして実際にカードへ表示される文字数（タグを除いた本文のみ）。
// 文字数カウンター・上限チェックで使う
function visibleEffectLength(text) {
  if (!text) return 0;
  const items = parseEffectItems(text);
  if (!items) return text.length;
  let n = 0;
  for (const { condition, effects } of items) {
    if (condition) n += condition.length;
    for (const e of effects) n += e.length;
  }
  return n;
}

/**
 * 効果テキストを描画する。<item>/<if> タグがあれば
 * 「【発動条件】→ ・効果1 ・効果2」の箇条書き形式、
 * 無ければ従来通りの折り返し段落として描画する
 */
function drawEffectText(ctx, text, x, y, maxW, lineH, maxH, fontFamily, fontSizePx) {
  const items = parseEffectItems(text);
  if (!items) {
    wrapText(ctx, text, x, y, maxW, lineH, maxH);
    return;
  }

  const bottom = y + maxH;
  let ly = y;

  items.forEach((item, itemIdx) => {
    if (ly >= bottom) return;

    if (item.condition) {
      ctx.font = `bold ${fontSizePx}px '${fontFamily}', sans-serif`;
      ly = wrapTextIndented(ctx, `【${item.condition}】`, x, ly, maxW, lineH, bottom - ly, '', '　');
    }

    ctx.font = `${fontSizePx}px '${fontFamily}', sans-serif`;
    item.effects.forEach((effect, i) => {
      if (ly >= bottom) return;
      const firstPrefix = '　・';
      ly = wrapTextIndented(ctx, effect, x, ly, maxW, lineH, bottom - ly, firstPrefix, '　');
    });

    // 項目間の余白（最後の項目の後ろには入れない）
    if (itemIdx < items.length - 1) ly += lineH * 0.3;
  });
}

function fillTextOutlined(ctx, text, x, y) {
  if (TEXT_OUTLINE_RATIO > 0) ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

/**
 * 角丸矩形のパスを作成する（clipやfillに使う）
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x, y - 左上座標
 * @param {number} w, h - 幅・高さ
 * @param {number} r    - 角丸半径
 */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y,     x + w, y + r,     r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x,     y + h, x,     y + h - r, r);
  ctx.lineTo(x,     y + r);
  ctx.arcTo(x,     y,     x + r, y,         r);
  ctx.closePath();
}

/**
 * カードイラストを描画する（cover フィット + ユーザー調整）
 * card.imgPos = { x, y, s } … x/y はカード寸法比のオフセット、s は拡大率
 */
function drawCardIllustration(ctx, card, W, H) {
  const img = card._image;
  if (!img || !img.complete || !img.naturalWidth) return;
  const p    = card.imgPos || { x: 0, y: 0, s: 1 };
  const base = Math.max(W / img.naturalWidth, H / img.naturalHeight) * (p.s || 1);
  const w = img.naturalWidth  * base;
  const h = img.naturalHeight * base;
  const x = (W - w) / 2 + (p.x || 0) * W;
  const y = (H - h) / 2 + (p.y || 0) * H;
  ctx.drawImage(img, x, y, w, h);
}

function truncateName(ctx, name, maxW) {
  let nm = name;
  while (ctx.measureText(nm).width > maxW && nm.length > 1) nm = nm.slice(0, -1);
  return nm.length < name.length ? nm + '…' : nm;
}

// カード名・テーマの中心位置（mm）。コストの丸バッジ（cx=6, r=4.5mm → 右端10.5mm）
// と重ならないよう、通常はカード中心だがテキストが長い場合は右へ寄せる
const NAME_CENTER_DEFAULT_MM = 31.5; // カード中心（63mm ÷ 2）
const NAME_SAFE_LEFT_MM      = 12.0; // コストバッジの右端(10.5mm) + 余白

function nameCenterX(ctx, text) {
  const halfWidthMM = (ctx.measureText(text).width / MM) / 2;
  const defaultLeftEdge = NAME_CENTER_DEFAULT_MM - halfWidthMM;
  return defaultLeftEdge >= NAME_SAFE_LEFT_MM
    ? NAME_CENTER_DEFAULT_MM
    : NAME_SAFE_LEFT_MM + halfWidthMM;
}

// SVG要素 (<path>/<rect>/<circle>) を Path2D に変換する
function svgElToPath2D(el) {
  if (el.localName === 'path') {
    const d = el.getAttribute('d');
    return d ? new Path2D(d) : null;
  }
  if (el.localName === 'rect') {
    const x = parseFloat(el.getAttribute('x'))      || 0;
    const y = parseFloat(el.getAttribute('y'))      || 0;
    const w = parseFloat(el.getAttribute('width'))  || 0;
    const h = parseFloat(el.getAttribute('height')) || 0;
    const r = Math.min(
      parseFloat(el.getAttribute('ry') || el.getAttribute('rx') || 0),
      w / 2, h / 2
    );
    const p = new Path2D();
    if (r > 0) {
      p.moveTo(x + r, y);   p.lineTo(x + w - r, y);
      p.arcTo(x + w, y,     x + w, y + r,     r);
      p.lineTo(x + w, y + h - r);
      p.arcTo(x + w, y + h, x + w - r, y + h, r);
      p.lineTo(x + r, y + h);
      p.arcTo(x,     y + h, x,     y + h - r, r);
      p.lineTo(x,     y + r);
      p.arcTo(x,     y,     x + r, y,          r);
      p.closePath();
    } else {
      p.rect(x, y, w, h);
    }
    return p;
  }
  if (el.localName === 'circle') {
    const cx = parseFloat(el.getAttribute('cx')) || 0;
    const cy = parseFloat(el.getAttribute('cy')) || 0;
    const r  = parseFloat(el.getAttribute('r'))  || 0;
    const p  = new Path2D();
    p.arc(cx, cy, r, 0, Math.PI * 2);
    return p;
  }
  return null;
}

// SVG transform="translate(...)" を DOMMatrix に変換
function parseSvgTranslate(transform) {
  const m = new DOMMatrix();
  const match = /translate\(\s*([\d.eE+-]+)(?:[,\s]\s*([\d.eE+-]+))?\s*\)/.exec(transform || '');
  if (match) m.translateSelf(parseFloat(match[1]), parseFloat(match[2] || '0'));
  return m;
}

// SVG要素ツリーから Path2D を再帰的に収集する（<use> のコピーも展開）
function extractSvgPaths(el) {
  const result = [];
  const p = svgElToPath2D(el);
  if (p) { result.push(p); return result; }

  if (el.localName === 'use') {
    // xlink:href は XML 名前空間付きで取得する（getAttributeNS が確実）
    const href = el.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
               || el.getAttribute('xlink:href')
               || el.getAttribute('href')
               || '';
    const refEl = href.startsWith('#') ? el.ownerDocument.getElementById(href.slice(1)) : null;
    if (refEl) {
      const base = svgElToPath2D(refEl);
      if (base) {
        const p2 = new Path2D();
        const m  = parseSvgTranslate(el.getAttribute('transform'));
        // DOMMatrix をそのまま渡すと一部環境で失敗するため plain object に変換
        p2.addPath(base, { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f });
        result.push(p2);
      }
    }
    return result;
  }

  for (const child of el.children) result.push(...extractSvgPaths(child));
  return result;
}

// ─── SVGパーツキャッシュ ─────────────────────────
const monsterParts = {};
const animaParts   = {};
const magicParts   = {};

async function loadSvgParts(file, partsConfig, target) {
  let svgText;
  try {
    svgText = await (await fetch(file)).text();
  } catch (e) {
    console.warn(`${file} 読込失敗:`, e);
    return;
  }
  for (const { key, hide, pathIds } of partsConfig) {
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    for (const id of hide) {
      const el = doc.getElementById(id);
      if (el) el.setAttribute('display', 'none');
    }
    const blob = new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
    const url  = URL.createObjectURL(blob);
    await new Promise(resolve => {
      const img = new Image();
      img.onload  = () => { target[key] = img; URL.revokeObjectURL(url); resolve(); };
      img.onerror = () => { console.warn(`${file} ${key} 読込失敗`); URL.revokeObjectURL(url); resolve(); };
      img.src = url;
    });
    // Path2D 抽出（pathIds が指定されている場合）
    if (pathIds) {
      const pDoc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
      target[`${key}Paths`] = pathIds.flatMap(id => {
        const el = pDoc.getElementById(id);
        return el ? extractSvgPaths(el) : [];
      });
    }
  }
}

async function loadAllSvgParts() {
  await Promise.all([
    loadSvgParts('card-design/通常モンスター.svg', [
      { key: 'pathMain', hide: ['rect1', 'g1'],                        pathIds: ['path3', 'path2-8', 'rect2-2'] },
      { key: 'fb',       hide: ['rect1', 'path3', 'path2-8', 'rect2-2'], pathIds: ['g1'] },
    ], monsterParts),
    loadSvgParts('card-design/神獣モンスター.svg', [
      { key: 'pathMain', hide: ['rect1', 'g1-2'],                          pathIds: ['g3', 'path2-8-9', 'rect2-2-2'] },
      { key: 'fb',       hide: ['rect1', 'g3', 'path2-8-9', 'rect2-2-2'],  pathIds: ['g1-2'] },
    ], animaParts),
    loadSvgParts('card-design/魔法.svg', [
      { key: 'pathMain', hide: ['rect1'],               pathIds: ['g3', 'path2-8-9-3'] },
    ], magicParts),
  ]);
  renderSheet();
  refreshEditorPreview();
}

loadAllSvgParts();

/* =============================================
   6a. モンスターカードの描画
   ============================================= */
function drawMonsterCard(ctx, card, x, y) {
  const W = CW, H = CH;
  ctx.save();
  ctx.translate(x, y);

  const parts = card.animaFlg ? animaParts : monsterParts;
  const tp    = TEXT_POS.monster;
  const px    = v => Math.round(v * MM);

  // ── 1. 背景 + イラスト ─────────────────────────
  ctx.save();
  roundRect(ctx, 0, 0, W, H, CARD_RADIUS);
  ctx.clip();

  ctx.fillStyle = '#a07c7a';
  ctx.fillRect(0, 0, W, H);

  if (card._image && card._image.complete) {
    drawCardIllustration(ctx, card, W, H);
  }
  ctx.restore();

  // ── 2. テキストフレーム(path-main) — ボタンと同じ stroke→fill ──
  if (parts.pathMainPaths?.length) {
    ctx.save();
    ctx.scale(MM, MM);
    ctx.globalAlpha = SVG_ALPHA;
    ctx.fillStyle   = 'white';
    ctx.strokeStyle = SVG_SHAPE_STROKE_COLOR;
    ctx.lineWidth   = SVG_SHAPE_STROKE_WIDTH;
    ctx.lineJoin    = 'round';
    for (const p of parts.pathMainPaths) {
      if (SVG_SHAPE_STROKE_WIDTH > 0) ctx.stroke(p);
      ctx.fill(p);
    }
    ctx.restore();
  } else if (parts.pathMain) {
    ctx.save();
    ctx.globalAlpha = SVG_ALPHA;
    ctx.drawImage(parts.pathMain, 0, 0, W, H);
    ctx.restore();
  }

  // ── 3. テキスト ────────────────────────────────
  ctx.fillStyle   = TEXT_FILL_COLOR;
  ctx.strokeStyle = TEXT_STROKE_COLOR;
  ctx.lineJoin    = 'round';

  ctx.lineWidth    = FONT_SIZE.cost * TEXT_OUTLINE_RATIO;
  ctx.font         = `bold ${FONT_SIZE.cost}px '${FONT_FAMILY}', serif`;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, String(card.cost), px(tp.cost.x), px(tp.cost.y));

  ctx.lineWidth     = FONT_SIZE.name * TEXT_OUTLINE_RATIO;
  ctx.font          = `bold ${FONT_SIZE.name}px '${FONT_FAMILY}', serif`;
  ctx.textAlign     = 'center';
  ctx.letterSpacing = `${NAME_LETTER_SPACING}px`;
  {
    const nameText = truncateName(ctx, card.name, W - NAME_MAX_W_PAD);
    fillTextOutlined(ctx, nameText, px(nameCenterX(ctx, nameText)), px(tp.name.y));
  }
  ctx.letterSpacing = '0px';

  ctx.lineWidth = FONT_SIZE.theme * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.theme}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'center';
  if (card.theme) {
    const themeText = truncateName(ctx, card.theme, W - NAME_MAX_W_PAD);
    fillTextOutlined(ctx, themeText, px(nameCenterX(ctx, themeText)), px(tp.theme.y));
  }

  ctx.lineWidth = FONT_SIZE.atk * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.atk}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'right';
  fillTextOutlined(ctx, String(card.atk), px(tp.atk.x), px(tp.atk.y));

  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  if (card.effect) {
    ctx.lineWidth    = FONT_SIZE.effectText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.effectText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textAlign    = 'left';
    ctx.textBaseline = 'top';
    const flvRes = card.flavor ? Math.round(tp.effectText.lineH * MM * 3) : 0;
    drawEffectText(ctx, card.effect,
      px(tp.effectText.x), px(tp.effectText.y),
      px(tp.effectText.maxW), px(tp.effectText.lineH),
      px(tp.flavorText.y) - px(tp.effectText.y) - flvRes,
      FONT_FAMILY, FONT_SIZE.effectText
    );
  }

  if (card.flavor) {
    ctx.lineWidth    = FONT_SIZE.flavorText * TEXT_OUTLINE_RATIO;
    ctx.font         = `italic ${FONT_SIZE.flavorText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'top';
    wrapText(ctx, card.flavor,
      px(tp.flavorText.x),
      px(tp.flavorText.y) - px(tp.flavorText.maxH),
      px(tp.flavorText.maxW), px(tp.flavorText.lineH),
      px(tp.flavorText.maxH),
      false // フレーバーテキストは数値強調しない
    );
  }

  // ── 5. フッターボタン(fb) — SVGから取得した Path2D で描画 ──
  const dirs = card.atkDirs || [];
  if (parts.fbPaths?.length) {
    ctx.save();
    ctx.scale(MM, MM);
    ctx.fillStyle   = 'white';
    ctx.strokeStyle = SVG_SHAPE_STROKE_COLOR;
    ctx.lineWidth   = SVG_SHAPE_STROKE_WIDTH;
    ctx.lineJoin    = 'round';
    for (let i = 0; i < parts.fbPaths.length; i++) {
      ctx.globalAlpha = dirs[i] ? FOOT_BTN_ON_ALPHA : FOOT_BTN_OFF_ALPHA;
      if (SVG_SHAPE_STROKE_WIDTH > 0) ctx.stroke(parts.fbPaths[i]);
      ctx.fill(parts.fbPaths[i]);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  ctx.restore();
}


/* =============================================
   6b. 魔法カードの描画
   ============================================= */
function drawMagicCard(ctx, card, x, y) {
  const W = CW, H = CH;
  ctx.save();
  ctx.translate(x, y);

  const tp = TEXT_POS.magic;
  const px = v => Math.round(v * MM);

  ctx.save();
  roundRect(ctx, 0, 0, W, H, CARD_RADIUS);
  ctx.clip();

  ctx.fillStyle = '#869d9e';
  ctx.fillRect(0, 0, W, H);

  if (card._image && card._image.complete) {
    drawCardIllustration(ctx, card, W, H);
  }
  ctx.restore();

  if (magicParts.pathMainPaths?.length) {
    ctx.save();
    ctx.scale(MM, MM);
    ctx.globalAlpha = SVG_ALPHA;
    ctx.fillStyle   = 'white';
    ctx.strokeStyle = SVG_SHAPE_STROKE_COLOR;
    ctx.lineWidth   = SVG_SHAPE_STROKE_WIDTH;
    ctx.lineJoin    = 'round';
    for (const p of magicParts.pathMainPaths) {
      if (SVG_SHAPE_STROKE_WIDTH > 0) ctx.stroke(p);
      ctx.fill(p);
    }
    ctx.restore();
  } else if (magicParts.pathMain) {
    ctx.save();
    ctx.globalAlpha = SVG_ALPHA;
    ctx.drawImage(magicParts.pathMain, 0, 0, W, H);
    ctx.restore();
  }

  ctx.fillStyle   = TEXT_FILL_COLOR;
  ctx.strokeStyle = TEXT_STROKE_COLOR;
  ctx.lineJoin    = 'round';

  // コスト（左上）
  ctx.lineWidth    = FONT_SIZE.cost * TEXT_OUTLINE_RATIO;
  ctx.font         = `bold ${FONT_SIZE.cost}px '${FONT_FAMILY}', serif`;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, String(card.cost), px(tp.cost.x), px(tp.cost.y));

  // カード名（中央）
  ctx.lineWidth     = FONT_SIZE.name * TEXT_OUTLINE_RATIO;
  ctx.font          = `bold ${FONT_SIZE.name}px '${FONT_FAMILY}', serif`;
  ctx.textAlign     = 'center';
  ctx.letterSpacing = `${NAME_LETTER_SPACING}px`;
  {
    const nameText = truncateName(ctx, card.name, W - NAME_MAX_W_PAD);
    fillTextOutlined(ctx, nameText, px(nameCenterX(ctx, nameText)), px(tp.name.y));
  }
  ctx.letterSpacing = '0px';

  // テーマ（中央）
  ctx.lineWidth = FONT_SIZE.theme * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.theme}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'center';
  if (card.theme) {
    const themeText = truncateName(ctx, card.theme, W - NAME_MAX_W_PAD);
    fillTextOutlined(ctx, themeText, px(nameCenterX(ctx, themeText)), px(tp.theme.y));
  }

  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';

  // ボックス1: 魔法効果
  if (card.effect) {
    ctx.lineWidth    = FONT_SIZE.magicText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.magicText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textBaseline = 'top';
    drawEffectText(ctx, card.effect,
      px(tp.effect1Text.x), px(tp.effect1Text.y),
      px(tp.effect1Text.maxW), px(tp.effect1Text.lineH),
      px(tp.effect1Text.maxH),
      FONT_FAMILY, FONT_SIZE.magicText
    );
  }

  // ボックス2: 罠効果
  if (card.effect2) {
    ctx.lineWidth    = FONT_SIZE.magicText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.magicText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textBaseline = 'top';
    drawEffectText(ctx, card.effect2,
      px(tp.effect2Text.x), px(tp.effect2Text.y),
      px(tp.effect2Text.maxW), px(tp.effect2Text.lineH),
      px(tp.effect2Text.maxH),
      FONT_FAMILY, FONT_SIZE.magicText
    );
  }

  // フレーバーテキスト（効果2の下）
  if (card.flavor) {
    ctx.lineWidth    = FONT_SIZE.flavorText * TEXT_OUTLINE_RATIO;
    ctx.font         = `italic ${FONT_SIZE.flavorText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'top';
    wrapText(ctx, card.flavor,
      px(tp.flavorText.x),
      px(tp.flavorText.y) - px(tp.flavorText.maxH),
      px(tp.flavorText.maxW), px(tp.flavorText.lineH),
      px(tp.flavorText.maxH),
      false // フレーバーテキストは数値強調しない
    );
  }

  ctx.restore();
}


/* =============================================
   7. シートのレンダリング
   ============================================= */

function expandCards() {
  return cards.flatMap(c => Array(c.copies).fill(c));
}

function drawGuideLines(ctx, count, pageW, pageH, mar, cardW, cardH, gap) {
  for (let i = 0; i < count; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx  = mar + col * (cardW + gap);
    const cy  = mar + row * (cardH + gap);
    ctx.beginPath(); ctx.moveTo(0, cy);          ctx.lineTo(pageW, cy);          ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, cy + cardH);  ctx.lineTo(pageW, cy + cardH);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0);          ctx.lineTo(cx, pageH);          ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + cardW, 0);  ctx.lineTo(cx + cardW, pageH);  ctx.stroke();
  }
}

/**
 * cards 配列の内容をもとに印刷シートを Canvas に描画する
 * カードが0枚のときは空状態メッセージを表示する
 */
function renderSheet() {
  const canvas  = document.getElementById('print-sheet');
  const emptyEl = document.getElementById('empty-state');

  const all = expandCards();

  // カードが空なら empty-state を表示して終了
  if (all.length === 0) {
    canvas.style.display  = 'none';
    emptyEl.style.display = 'flex';
    return;
  }

  emptyEl.style.display = 'none';
  canvas.style.display  = 'block';

  // プレビュー用スケール（画面幅に合わせて縮小）
  const scale = Math.min(PREVIEW_SHEET_MAX_SCALE, PREVIEW_SHEET_MAX_W / A4W);
  canvas.width  = Math.round(A4W * scale);
  canvas.height = Math.round(A4H * scale);

  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  // A4 白背景
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4W, A4H);

  // --- 切り取りガイド線（点線）---
  ctx.strokeStyle = '#cccccc';
  ctx.lineWidth   = 0.4;
  ctx.setLineDash([2, 5]);
  drawGuideLines(ctx, all.length, A4W, A4H, MAR, CW, CH, GAP);
  ctx.setLineDash([]);

  // --- 各カードを描画 ---
  all.forEach((card, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx  = MAR + col * (CW + GAP);
    const cy  = MAR + row * (CH + GAP);

    if (card.type === 'monster') {
      drawMonsterCard(ctx, card, cx, cy);
    } else {
      drawMagicCard(ctx, card, cx, cy);
    }
  });

  // --- フッターラベル ---
  ctx.fillStyle = '#aaaaaa';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`オラカ作成ツール — ${all.length}枚 / 63×88mm`, MAR, A4H - 3);
}


/* =============================================
   8. PNG出力
   ============================================= */

/**
 * シートを高解像度（300dpi相当）でレンダリングし、PNGとしてダウンロードする
 * 非表示の #render-canvas に描画してから a タグでダウンロードする
 */
/**
 * Canvas を PNG としてダウンロードする（toBlob 使用でメモリ効率が良い）
 */
function downloadCanvasPNG(canvas, filename) {
  return new Promise(resolve => {
    canvas.toBlob(blob => {
      if (!blob) { resolve(false); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = filename;
      a.href     = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve(true);
    }, 'image/png');
  });
}

function exportPNG() {
  const all = expandCards();
  if (all.length === 0) {
    alert('シートにカードがありません。');
    return;
  }

  // 出力倍率（150dpi → 300dpi = 2倍）
  const EX = EXPORT_SCALE;

  const eW   = A4W * EX;
  const eH   = A4H * EX;
  const eCW  = CW  * EX;
  const eCH  = CH  * EX;
  const eMAR = MAR * EX;
  const eGAP = GAP * EX;

  const canvas = document.getElementById('render-canvas');
  canvas.width  = eW;
  canvas.height = eH;

  const ctx = canvas.getContext('2d');

  // 白背景
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, eW, eH);

  // 切り取りガイド線
  ctx.strokeStyle = '#cccccc';
  ctx.lineWidth   = 0.8;
  ctx.setLineDash([4, 10]);
  drawGuideLines(ctx, all.length, eW, eH, eMAR, eCW, eCH, eGAP);
  ctx.setLineDash([]);

  // 各カードを高解像度で描画
  // scale(EX, EX) してから座標を EX で割ることで、
  // drawMonsterCard/drawMagicCard の内部ロジックをそのまま使い回せる
  all.forEach((card, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx  = eMAR + col * (eCW + eGAP);
    const cy  = eMAR + row * (eCH + eGAP);

    ctx.save();
    ctx.scale(EX, EX);

    if (card.type === 'monster') {
      drawMonsterCard(ctx, card, cx / EX, cy / EX);
    } else {
      drawMagicCard(ctx, card, cx / EX, cy / EX);
    }

    ctx.restore();
  });

  // フッターラベル
  ctx.fillStyle = '#aaaaaa';
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`オラカ作成ツール — ${all.length}枚 / 63×88mm / 300dpi`, eMAR, eH - 6);

  downloadCanvasPNG(canvas, `oraka-sheet-${Date.now()}.png`);
}


/* =============================================
   9. クリア
   ============================================= */

/**
 * シートのカードをすべて削除する
 * 確認ダイアログを出してから実行する
 */
function clearAll() {
  if (cards.length === 0) return;
  if (!confirm('シートのカードをすべて削除しますか？')) return;

  cards.length = 0; // 配列を空にする
  updateChips();
  renderSheet();
}
