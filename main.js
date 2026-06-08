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

// 基準DPI（プレビュー表示用）
// 150dpiでA4・カードサイズをピクセルに変換する
const DPI = 150;
const MM  = DPI / 25.4; // 1mmあたりのピクセル数

// A4用紙サイズ（mm → px）
const A4W = Math.round(210 * MM); // 横
const A4H = Math.round(297 * MM); // 縦

// カードサイズ（mm → px）
const CW = Math.round(63 * MM); // カード横
const CH = Math.round(88 * MM); // カード縦

// シート上のマージン・カード間隔（mm → px）
const MAR = Math.round(6   * MM); // 用紙外周の余白
const GAP = Math.round(1.5 * MM); // カード同士の隙間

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
let editingIndex = -1;

// フォームで選択中のイラスト
let currentImageData = null;
let currentImage     = null;


/* =============================================
   2b. カード枠描画
   ============================================= */

function drawCardBorder(ctx, W, H, color, b) {
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 12);
  ctx.clip();
  ctx.fillStyle = color;
  if (b.top)    ctx.fillRect(0, 0, W, b.top);
  if (b.bottom) ctx.fillRect(0, H - b.bottom, W, b.bottom);
  if (b.left)   ctx.fillRect(0, 0, b.left, H);
  if (b.right)  ctx.fillRect(W - b.right, 0, b.right, H);
  ctx.restore();
}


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
  cardType     = type;
  editingIndex = -1;
  currentImageData = null;
  currentImage     = null;

  document.querySelectorAll('.type-toggle button').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelector('.btn-add').textContent = 'シートに追加';
  renderForm();
}

/**
 * フォーム本体を現在の cardType に合わせて HTML で描画する
 * モンスターと魔法でフィールド構成が異なるため、まるごと差し替える方式
 */
function renderForm() {
  const body = document.getElementById('form-body');

  if (cardType === 'monster') {
    // --- モンスター用フォーム ---
    body.innerHTML = `
      <div class="field-group">
        <div class="section-divider">基本情報</div>

        <div class="field">
          <label>カード名</label>
          <input type="text" id="f-name" placeholder="例: 炎竜ヴァルカン" maxlength="20">
        </div>

        <div class="field">
          <label>イラスト</label>
          <input type="file" id="f-image" accept="image/*" onchange="previewImage(this)">
          <img id="f-image-preview" class="image-preview">
        </div>

        <div class="field">
          <label>テーマ</label>
          <input type="text" id="f-race" placeholder="例: ドラゴン族">
        </div>

        <div class="field-row" style="grid-template-columns:64px 1fr;align-items:start">
          <div class="field">
            <label>コスト</label>
            <input type="number" id="f-cost" value="3" min="0" max="99">
          </div>
          <div class="field" style="align-items:flex-start">
            <label for="f-anima">神獣</label>
            <input type="checkbox" id="f-anima" class="anima-checkbox">
          </div>
        </div>
      </div>

      <div class="field-group">
        <div class="section-divider">効果・テキスト</div>

        <div class="field">
          <label>効果</label>
          <textarea id="f-effect" rows="4" placeholder="このモンスターの効果を入力..."></textarea>
        </div>

        <div class="field">
          <label>フレーバーテキスト</label>
          <textarea id="f-flavor" rows="2" placeholder="カードの世界観を表す一文（任意）"></textarea>
        </div>
      </div>

      <div class="field-group">
        <div class="section-divider">ステータス</div>

        <div class="field-row" style="grid-template-columns:120px 1fr;align-items:start">
          <div class="field">
            <label>パワー</label>
            <input type="number" id="f-atk" value="1500" min="0" max="9999">
          </div>
          <div class="field">
            <label>攻撃方向</label>
            <div class="atk-dir-group">
              <label class="atk-dir-label"><input type="checkbox" id="f-dir-l"> 左</label>
              <label class="atk-dir-label"><input type="checkbox" id="f-dir-f" checked> 前</label>
              <label class="atk-dir-label"><input type="checkbox" id="f-dir-r"> 右</label>
            </div>
          </div>
        </div>
      </div>

    `;

  } else {
    // --- 魔法用フォーム ---
    // 効果1 = カード上半分（MAGICゾーン）
    // 効果2 = カード下半分（TRAPゾーン）
    body.innerHTML = `
      <div class="field-group">
        <div class="section-divider">基本情報</div>

        <div class="field">
          <label>カード名</label>
          <input type="text" id="f-name" placeholder="例: 業火の呪文" maxlength="20">
        </div>

        <div class="field">
          <label>イラスト</label>
          <input type="file" id="f-image" accept="image/*" onchange="previewImage(this)">
          <img id="f-image-preview" class="image-preview">
        </div>

        <div class="field">
          <label>テーマ</label>
          <input type="text" id="f-race" placeholder="例: 呪術">
        </div>

        <div class="field" style="max-width:80px">
          <label>コスト</label>
          <input type="number" id="f-cost" value="2" min="0" max="99">
        </div>
      </div>

      <div class="field-group">
        <div class="section-divider">効果・テキスト</div>

        <div class="field">
          <div class="effect-label">
            <label>効果 1</label>
            <span class="badge badge-top">上半分</span>
          </div>
          <textarea id="f-effect" rows="3" placeholder="魔法の効果を入力..."></textarea>
        </div>

        <div class="field">
          <div class="effect-label">
            <label>効果 2</label>
            <span class="badge badge-bottom">下半分</span>
          </div>
          <textarea id="f-effect2" rows="3" placeholder="トラップの効果を入力..."></textarea>
        </div>

        <div class="field">
          <label>フレーバーテキスト</label>
          <textarea id="f-flavor" rows="2" placeholder="カードの世界観を表す一文（任意）"></textarea>
        </div>
      </div>

    `;
  }
}

function previewImage(input) {
  if (!input.files || !input.files[0]) return;
  const reader = new FileReader();
  reader.onload = e => {
    currentImageData = e.target.result;
    currentImage = new Image();
    currentImage.src = currentImageData;
    const preview = document.getElementById('f-image-preview');
    if (preview) { preview.src = currentImageData; preview.style.display = 'block'; }
  };
  reader.readAsDataURL(input.files[0]);
}

// ページ読み込み時にフォームを初期描画
renderForm();


/* =============================================
   4. カードの追加・削除
   ============================================= */

/**
 * フォームの入力値を読み取り、cards 配列に追加する
 * 枚数がシートの空きを超える場合は自動的にカットする
 */
function addCard() {
  const name   = document.getElementById('f-name')?.value.trim()   || '名称未設定';
  const cost   = parseInt(document.getElementById('f-cost')?.value)  || 0;
  const effect = document.getElementById('f-effect')?.value.trim()  || '';
  const flavor = document.getElementById('f-flavor')?.value.trim()  || '';
  const copies = Math.max(1, parseInt(document.getElementById('f-copies')?.value) || 1);
  const animaFlg  = document.getElementById('f-anima')?.checked ?? false;

  const readTypeFields = card => {
    if (card.type === 'monster') {
      card.race     = document.getElementById('f-race')?.value.trim() || '';
      card.atk      = parseInt(document.getElementById('f-atk')?.value)  || 0;
      card.atkDirs  = [
        document.getElementById('f-dir-l')?.checked ?? false,
        document.getElementById('f-dir-f')?.checked ?? false,
        document.getElementById('f-dir-r')?.checked ?? false,
      ];
      card.animaFlg = animaFlg;
    } else {
      card.race    = document.getElementById('f-race')?.value.trim()   || '';
      card.effect2 = document.getElementById('f-effect2')?.value.trim() || '';
    }
  };

  if (editingIndex >= 0) {
    const c = cards[editingIndex];
    const available = MAX - cards.reduce((s, x) => s + x.copies, 0) + c.copies;
    c.name      = name;
    c.cost      = cost;
    c.effect    = effect;
    c.flavor    = flavor;
    c.copies    = Math.min(Math.max(1, copies), available);
    c.imageData = currentImageData;
    c._image    = currentImage;
    c._saved    = false;
    readTypeFields(c);
    editingIndex = -1;
    currentImageData = null;
    currentImage     = null;
    document.querySelector('.btn-add').textContent = 'シートに追加';
    updateChips();
    renderSheet();
    renderForm();
    return;
  }

  const total   = cards.reduce((s, c) => s + c.copies, 0);
  const allowed = Math.min(copies, MAX - total);
  if (allowed <= 0) { alert(`シートが満杯です（最大 ${MAX} 枚）`); return; }

  const card = { type: cardType, name, cost, effect, flavor, copies: allowed, imageData: currentImageData, _image: currentImage };
  readTypeFields(card);
  cards.push(card);
  currentImageData = null;
  currentImage     = null;
  updateChips();
  renderSheet();
  renderForm();
}

/**
 * 指定インデックスのカードを配列から削除する
 *
 * @param {number} index - cards 配列のインデックス
 */
function removeCard(index) {
  if (editingIndex === index) {
    editingIndex = -1;
    currentImageData = null;
    currentImage     = null;
    document.querySelector('.btn-add').textContent = 'シートに追加';
    renderForm();
  } else if (editingIndex > index) {
    editingIndex--;
  }
  cards.splice(index, 1);
  updateChips();
  renderSheet();
}

function editCard(index) {
  const card = cards[index];
  editingIndex = index;
  cardType     = card.type;

  document.querySelectorAll('.type-toggle button').forEach(b =>
    b.classList.toggle('active', b.dataset.type === card.type)
  );

  currentImageData = null;
  currentImage     = null;
  renderForm();

  document.getElementById('f-name').value    = card.name    || '';
  document.getElementById('f-cost').value    = card.cost    ?? 0;
  document.getElementById('f-effect').value  = card.effect  || '';
  document.getElementById('f-flavor').value  = card.flavor  || '';
  document.getElementById('f-copies').value  = card.copies  || 1;

  if (card.type === 'monster') {
    document.getElementById('f-race').value    = card.race     || '';
    document.getElementById('f-atk').value      = card.atk      ?? 0;
    document.getElementById('f-dir-l').checked  = card.atkDirs?.[0] ?? false;
    document.getElementById('f-dir-f').checked  = card.atkDirs?.[1] ?? false;
    document.getElementById('f-dir-r').checked  = card.atkDirs?.[2] ?? false;
    document.getElementById('f-anima').checked  = card.animaFlg ?? false;
  } else {
    document.getElementById('f-race').value    = card.race    || '';
    document.getElementById('f-effect2').value = card.effect2 || '';
  }

  currentImageData = card.imageData || null;
  currentImage     = card._image    || null;
  if (currentImageData) {
    const preview = document.getElementById('f-image-preview');
    if (preview) { preview.src = currentImageData; preview.style.display = 'block'; }
  }

  document.querySelector('.btn-add').textContent = '更新する';
  document.querySelector('.form-panel').scrollTop = 0;
}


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
      <span>${card.name}</span>
      <span style="color:var(--text-muted)">x${card.copies}</span>
      ${card._saved ? '<span class="chip-saved" title="DB保存済み">✓</span>' : ''}
      <button class="btn-edit" onclick="editCard(${i})"   title="編集">✏</button>
      <button class="btn-del"  onclick="removeCard(${i})" title="削除">✕</button>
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
function wrapText(ctx, text, x, y, maxW, lineH, maxH) {
  if (!text) return;

  const stroke = TEXT_OUTLINE_RATIO > 0;
  let line = '';
  let ly   = y;

  for (const ch of text) {
    if (ch === '\n' || ctx.measureText(line + ch).width > maxW) {
      if (ly + lineH > y + maxH) {
        if (stroke) ctx.strokeText(line + '…', x, ly);
        ctx.fillText(line + '…', x, ly);
        return;
      }
      if (stroke) ctx.strokeText(line, x, ly);
      ctx.fillText(line, x, ly);
      line = ch === '\n' ? '' : ch;
      ly  += lineH;
    } else {
      line += ch;
    }
  }

  if (line && ly <= y + maxH) {
    if (stroke) ctx.strokeText(line, x, ly);
    ctx.fillText(line, x, ly);
  }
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

function drawImageContain(ctx, img, dx, dy, dw, dh) {
  const ir = img.width / img.height;
  const dr = dw / dh;
  let w, h, x, y;
  if (ir > dr) {
    w = dw; h = dw / ir;
    x = dx; y = dy + (dh - h) / 2;
  } else {
    h = dh; w = dh * ir;
    y = dy; x = dx + (dw - w) / 2;
  }
  ctx.drawImage(img, x, y, w, h);
}

function truncateName(ctx, name, maxW) {
  let nm = name;
  while (ctx.measureText(nm).width > maxW && nm.length > 1) nm = nm.slice(0, -1);
  return nm.length < name.length ? nm + '…' : nm;
}

// ─── テクスチャキャッシュ ────────────────────
let cardTexture = null;

async function loadCardTexture() {
  await new Promise(resolve => {
    const img = new Image();
    img.onload  = () => { cardTexture = img; resolve(); };
    img.onerror = () => { console.warn('テクスチャ読込失敗'); resolve(); };
    img.src = 'card-design/texture.jpg';
  });
  renderSheet();
}

// オフスクリーンcanvasをキャッシュ（描画ごとのDOM生成を避ける）
let _offCanvas = null, _offCtx = null;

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

function drawSvgWithTexture(ctx, W, H, svgImg) {
  if (!svgImg) return;
  ctx.globalAlpha = SVG_ALPHA;
  ctx.drawImage(svgImg, 0, 0, W, H);
  ctx.globalAlpha = 1;
  if (!cardTexture || !cardTexture.complete) return;

  if (!_offCanvas) {
    _offCanvas = document.createElement('canvas');
    _offCtx    = _offCanvas.getContext('2d');
  }
  _offCanvas.width  = W;
  _offCanvas.height = H;

  // destination-in: テクスチャをSVGの不透明領域のみ残す
  _offCtx.drawImage(cardTexture, 0, 0, W, H);
  _offCtx.globalCompositeOperation = 'destination-in';
  _offCtx.drawImage(svgImg, 0, 0, W, H);

  ctx.globalCompositeOperation = TEXTURE_BLEND;
  ctx.globalAlpha = TEXTURE_ALPHA;
  ctx.drawImage(_offCanvas, 0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

loadCardTexture();

// ─── SVGテンプレートキャッシュ ───────────────
// 各カード種別のSVGファイルを読み込み、グラデーション形状だけ抜き出して
// ImageBitmapとしてキャッシュする。描画時に drawImage でオーバーレイする。
const cardSvgTemplates = {};

async function loadCardSvgTemplates() {
  // カードがA4ページ上に置かれた位置からカード範囲だけを切り出すviewBox
  const defs = {
    monster: { file: 'card-design/通常モンスター.html', viewBox: '11.115 19.320 187.775 266.627' },
    anima:   { file: 'card-design/神獣モンスター.html', viewBox: '10.760 19.276 187.775 266.627' },
    magic:   { file: 'card-design/魔法.html',           viewBox: '10.984 21.410 187.775 266.627' },
  };

  for (const [type, { file, viewBox }] of Object.entries(defs)) {
    try {
      const html = await (await fetch(file)).text();
      // text/html でパースすると xlink 名前空間が壊れて linearGradient 参照が切れるため、
      // SVG 文字列を取り出してから image/svg+xml として XML パースする
      const svgStart = html.indexOf('<svg');
      const svgEnd   = html.lastIndexOf('</svg>') + 6;
      if (svgStart < 0 || svgEnd < 6) continue;
      const svgStr = html.slice(svgStart, svgEnd);
      const svgDoc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
      const svg    = svgDoc.documentElement;

      // カード領域だけに切り出す
      svg.setAttribute('viewBox', viewBox);
      svg.removeAttribute('width');
      svg.removeAttribute('height');

      const blob = new Blob([new XMLSerializer().serializeToString(svgDoc)], { type: 'image/svg+xml' });
      const url  = URL.createObjectURL(blob);
      await new Promise(resolve => {
        const img = new Image();
        img.onload  = () => { cardSvgTemplates[type] = img; URL.revokeObjectURL(url); resolve(); };
        img.onerror = () => { console.warn(`SVGテンプレート読込失敗: ${type}`); URL.revokeObjectURL(url); resolve(); };
        img.src = url;
      });
    } catch (e) {
      console.warn(`SVGテンプレート読込エラー (${type}):`, e);
    }
  }
  renderSheet();
}

// ページ読み込み時にSVGテンプレートをキャッシュ
loadCardSvgTemplates();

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
      { key: 'behind',   hide: ['path3', 'g1', 'path2-8', 'rect2-2'] },
      { key: 'pathMain', hide: ['rect1', 'g1'],                        pathIds: ['path3', 'path2-8', 'rect2-2'] },
      { key: 'fb',       hide: ['rect1', 'path3', 'path2-8', 'rect2-2'], pathIds: ['g1'] },
    ], monsterParts),
    loadSvgParts('card-design/神獣モンスター.svg', [
      { key: 'behind',   hide: ['g3', 'g1-2', 'path2-8-9', 'rect2-2-2'] },
      { key: 'pathMain', hide: ['rect1', 'g1-2'],                          pathIds: ['g3', 'path2-8-9', 'rect2-2-2'] },
      { key: 'fb',       hide: ['rect1', 'g3', 'path2-8-9', 'rect2-2-2'],  pathIds: ['g1-2'] },
    ], animaParts),
    loadSvgParts('card-design/魔法.svg', [
      { key: 'behind',   hide: ['g3', 'path2-8-9-3'] },
      { key: 'pathMain', hide: ['rect1'],               pathIds: ['g3', 'path2-8-9-3'] },
    ], magicParts),
  ]);
  renderSheet();
}

loadAllSvgParts();

/* =============================================
   6a. モンスターカードの描画
   ============================================= */
function drawMonsterCard(ctx, card, x, y) {
  const W = CW, H = CH;
  ctx.save();
  ctx.translate(x, y);

  const theme = card.animaFlg ? CARD_THEMES.anima : CARD_THEMES.monster;
  const parts = card.animaFlg ? animaParts : monsterParts;
  const tp    = TEXT_POS.monster;
  const px    = v => Math.round(v * MM);

  // ── 1. 背景(behind) + イラスト ─────────────────
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 12);
  ctx.clip();

  ctx.fillStyle = '#a07c7a';
  ctx.fillRect(0, 0, W, H);

  if (card._image && card._image.complete) {
    drawImageContain(ctx, card._image, 0, 0, W, H);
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
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, String(card.cost), px(tp.cost.x), px(tp.cost.y));

  ctx.lineWidth     = FONT_SIZE.name * TEXT_OUTLINE_RATIO;
  ctx.font          = `bold ${FONT_SIZE.name}px '${FONT_FAMILY}', serif`;
  ctx.textAlign     = 'center';
  ctx.letterSpacing = `${NAME_LETTER_SPACING}px`;
  fillTextOutlined(ctx, truncateName(ctx, card.name, W - 72), px(tp.name.x), px(tp.name.y));
  ctx.letterSpacing = '0px';

  ctx.lineWidth = FONT_SIZE.race * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.race}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'center';
  if (card.race) fillTextOutlined(ctx, truncateName(ctx, card.race, W - 72), px(tp.race.x), px(tp.race.y));

  ctx.lineWidth = FONT_SIZE.atk * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.atk}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'right';
  fillTextOutlined(ctx, String(card.atk), px(tp.atk.x), px(tp.atk.y));

  ctx.lineWidth    = FONT_SIZE.effectLabel * TEXT_OUTLINE_RATIO;
  ctx.font         = `${FONT_SIZE.effectLabel}px '${FONT_FAMILY}', sans-serif`;
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, '効果', px(tp.effectLabel.x), px(tp.effectLabel.y));

  if (card.effect) {
    ctx.lineWidth    = FONT_SIZE.effectText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.effectText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textBaseline = 'top';
    const flvRes = card.flavor ? Math.round(tp.effectText.lineH * MM * 3) : 0;
    wrapText(ctx, card.effect,
      px(tp.effectText.x), px(tp.effectText.y),
      px(tp.effectText.maxW), px(tp.effectText.lineH),
      px(tp.flavorText.y) - px(tp.effectText.y) - flvRes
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
      px(tp.flavorText.maxH)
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

  const theme = CARD_THEMES.magic;
  const tp    = TEXT_POS.magic;
  const px    = v => Math.round(v * MM);

  ctx.save();
  roundRect(ctx, 0, 0, W, H, 12);
  ctx.clip();

  ctx.fillStyle = '#869d9e';
  ctx.fillRect(0, 0, W, H);

  if (card._image && card._image.complete) {
    drawImageContain(ctx, card._image, 0, 0, W, H);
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
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, String(card.cost), px(tp.cost.x), px(tp.cost.y));

  // カード名（中央）
  ctx.lineWidth     = FONT_SIZE.name * TEXT_OUTLINE_RATIO;
  ctx.font          = `bold ${FONT_SIZE.name}px '${FONT_FAMILY}', serif`;
  ctx.textAlign     = 'center';
  ctx.letterSpacing = `${NAME_LETTER_SPACING}px`;
  fillTextOutlined(ctx, truncateName(ctx, card.name, W - 72), px(tp.name.x), px(tp.name.y));
  ctx.letterSpacing = '0px';

  // テーマ（中央）
  ctx.lineWidth = FONT_SIZE.race * TEXT_OUTLINE_RATIO;
  ctx.font      = `bold ${FONT_SIZE.race}px '${FONT_FAMILY}', serif`;
  ctx.textAlign = 'center';
  if (card.race) fillTextOutlined(ctx, truncateName(ctx, card.race, W - 72), px(tp.race.x), px(tp.race.y));

  // ボックス1: 魔法効果
  ctx.lineWidth    = FONT_SIZE.effectLabel * TEXT_OUTLINE_RATIO;
  ctx.font         = `${FONT_SIZE.effectLabel}px '${FONT_FAMILY}', sans-serif`;
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, '魔法効果', px(tp.effect1Label.x), px(tp.effect1Label.y));
  if (card.effect) {
    ctx.lineWidth    = FONT_SIZE.magicText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.magicText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textBaseline = 'top';
    wrapText(ctx, card.effect,
      px(tp.effect1Text.x), px(tp.effect1Text.y),
      px(tp.effect1Text.maxW), px(tp.effect1Text.lineH),
      px(tp.effect1Text.maxH)
    );
  }

  // ボックス2: 罠効果
  ctx.lineWidth    = FONT_SIZE.effectLabel * TEXT_OUTLINE_RATIO;
  ctx.font         = `${FONT_SIZE.effectLabel}px '${FONT_FAMILY}', sans-serif`;
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';
  fillTextOutlined(ctx, '罠効果', px(tp.effect2Label.x), px(tp.effect2Label.y));
  if (card.effect2) {
    ctx.lineWidth    = FONT_SIZE.magicText * TEXT_OUTLINE_RATIO;
    ctx.font         = `${FONT_SIZE.magicText}px '${FONT_FAMILY}', sans-serif`;
    ctx.textBaseline = 'top';
    wrapText(ctx, card.effect2,
      px(tp.effect2Text.x), px(tp.effect2Text.y),
      px(tp.effect2Text.maxW), px(tp.effect2Text.lineH),
      px(tp.effect2Text.maxH)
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
  const scale = Math.min(2.2, 860 / A4W);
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
function exportPNG() {
  const all = expandCards();
  if (all.length === 0) {
    alert('シートにカードがありません。');
    return;
  }

  // 出力倍率（150dpi → 300dpi = 2倍）
  const EX = 2;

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

  // a タグを動的生成してクリック → ダウンロード
  const a = document.createElement('a');
  a.download = `oraka-sheet-${Date.now()}.png`;
  a.href     = canvas.toDataURL('image/png');
  a.click();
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
