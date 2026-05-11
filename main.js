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
          <label>種族</label>
          <input type="text" id="f-race" placeholder="例: ドラゴン族">
        </div>

        <div class="field-row">
          <div class="field">
            <label>コスト</label>
            <input type="number" id="f-cost" value="3" min="0" max="99">
          </div>
          <div class="field"></div>
        </div>

        <div class="field">
          <label>色</label>
          <div class="color-swatches">
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#aa4f37"><span class="swatch" style="background:#aa4f37" title="赤"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#5a79ba"><span class="swatch" style="background:#5a79ba" title="青"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#839b5c"><span class="swatch" style="background:#839b5c" title="緑"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#ebd842"><span class="swatch" style="background:#ebd842" title="黄"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#e9e4d4"><span class="swatch" style="background:#e9e4d4" title="白"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#5a5359"><span class="swatch" style="background:#5a5359" title="黒"></span></label>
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

        <div class="field-row">
          <div class="field">
            <label>攻撃力</label>
            <input type="number" id="f-atk" value="1500" min="0" max="9999">
          </div>
          <div class="field">
            <label>守備力</label>
            <input type="number" id="f-def" value="1000" min="0" max="9999">
          </div>
        </div>
      </div>

      <div class="field-group">
        <div class="section-divider">印刷</div>
        <div class="field">
          <label>枚数</label>
          <div class="copies-wrap">
            <input type="number" id="f-copies" value="1" min="1" max="20">
            <span>枚</span>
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

        <div class="field-row">
          <div class="field">
            <label>コスト</label>
            <input type="number" id="f-cost" value="2" min="0" max="99">
          </div>
          <div class="field"><!-- 右側は空き --></div>
        </div>

        <div class="field">
          <label>色</label>
          <div class="color-swatches">
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#aa4f37"><span class="swatch" style="background:#aa4f37" title="赤"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#5a79ba"><span class="swatch" style="background:#5a79ba" title="青"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#839b5c"><span class="swatch" style="background:#839b5c" title="緑"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#ebd842"><span class="swatch" style="background:#ebd842" title="黄"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#e9e4d4"><span class="swatch" style="background:#e9e4d4" title="白"></span></label>
            <label class="swatch-item"><input type="checkbox" name="f-color" value="#5a5359"><span class="swatch" style="background:#5a5359" title="黒"></span></label>
          </div>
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

      <div class="field-group">
        <div class="section-divider">印刷</div>
        <div class="field">
          <label>枚数</label>
          <div class="copies-wrap">
            <input type="number" id="f-copies" value="1" min="1" max="20">
            <span>枚</span>
          </div>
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
  const colors = [...document.querySelectorAll('input[name="f-color"]:checked')].map(el => el.value);

  const readTypeFields = card => {
    if (card.type === 'monster') {
      card.race = document.getElementById('f-race')?.value.trim() || '';
      card.atk  = parseInt(document.getElementById('f-atk')?.value)  || 0;
      card.def  = parseInt(document.getElementById('f-def')?.value)   || 0;
    } else {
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
    c.colors    = colors;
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
    return;
  }

  const total   = cards.reduce((s, c) => s + c.copies, 0);
  const allowed = Math.min(copies, MAX - total);
  if (allowed <= 0) { alert(`シートが満杯です（最大 ${MAX} 枚）`); return; }

  const card = { type: cardType, name, cost, effect, flavor, copies: allowed, colors, imageData: currentImageData, _image: currentImage };
  readTypeFields(card);
  cards.push(card);
  updateChips();
  renderSheet();
}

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
    document.getElementById('f-race').value = card.race || '';
    document.getElementById('f-atk').value  = card.atk  ?? 0;
    document.getElementById('f-def').value  = card.def  ?? 0;
  } else {
    document.getElementById('f-effect2').value = card.effect2 || '';
  }

  document.querySelectorAll('input[name="f-color"]').forEach(cb => {
    cb.checked = (card.colors || []).includes(cb.value);
  });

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

  const chars = text.split(''); // 1文字ずつ分割
  let line = '';   // 現在行の文字列
  let ly   = y;    // 現在行のY座標

  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];

    // 改行文字 or 幅オーバーで改行処理
    if (chars[i] === '\n' || ctx.measureText(testLine).width > maxW) {

      // 高さオーバーなら「…」で終端して中断
      if (ly + lineH > y + maxH) {
        ctx.fillText(line + '…', x, ly);
        return;
      }

      ctx.fillText(line, x, ly);
      line = chars[i] === '\n' ? '' : chars[i]; // 改行文字自体は捨てる
      ly  += lineH;

    } else {
      line = testLine;
    }
  }

  // 最後の行を描画（高さ内に収まる場合のみ）
  if (line && ly <= y + maxH) {
    ctx.fillText(line, x, ly);
  }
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

function darkenColor(hex, t) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.round(r * t)},${Math.round(g * t)},${Math.round(b * t)})`;
}

function lightenColor(hex, t) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)})`;
}

function makeGradient(ctx, colors, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (colors.length === 1) {
    g.addColorStop(0, colors[0]);
    g.addColorStop(1, colors[0]);
  } else {
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  }
  return g;
}


/* =============================================
   6a. モンスターカードの描画
   ============================================= */

/**
 * モンスターカードを1枚描画する
 * レイアウト（上→下）:
 *   [名前バー（茶色）]
 *   [イラストエリア（プレースホルダー）]
 *   [種族バー]
 *   [効果テキストボックス]
 *   [ATK / DEF バー]
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} card - カードデータ
 * @param {number} x, y - 描画開始座標（シート上の位置）
 */
function drawMonsterCard(ctx, card, x, y) {
  const W = CW, H = CH;
  ctx.save();
  ctx.translate(x, y);
  roundRect(ctx, 0, 0, W, H, 4);
  ctx.clip();

  const cols = card.colors && card.colors.length > 0 ? card.colors : null;
  const midY = Math.floor(H / 2);

  // --- フルカード背景（イラスト or カラー or デフォルト）---
  if (card._image && card._image.complete) {
    ctx.drawImage(card._image, 0, 0, W, H);
  } else if (cols) {
    ctx.fillStyle = makeGradient(ctx, cols, 0, 0, W, H);
    ctx.fillRect(0, 0, W, H);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#c8b898');
    bg.addColorStop(1, '#e8d8b0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // --- 下半分（効果エリア）半透明白オーバーレイ ---
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  ctx.fillRect(0, midY, W, H - midY);

  // --- 名前バー（上部オーバーレイ）---
  const nbH = 56;
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  ctx.fillRect(0, 0, W, nbH);

  // コスト（左端ボックス）
  const costW = 60;
  ctx.fillStyle = cols ? darkenColor(cols[0], 0.65) : '#5a2a0e';
  ctx.fillRect(4, 4, costW, nbH - 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 26px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.cost, 4 + costW / 2, nbH / 2);

  // カード名（コストの右）
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 24px 'Noto Sans JP', sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let nm = card.name;
  while (ctx.measureText(nm).width > W - costW - 18 && nm.length > 1) nm = nm.slice(0, -1);
  if (nm !== card.name) nm += '…';
  ctx.fillText(nm, costW + 18, nbH / 2);

  // 種族（名前バー直下、左揃え）
  if (card.race) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, nbH, W, 28);
    ctx.fillStyle = '#e8e4d8';
    ctx.font = `18px 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.race, 14, nbH + 14);
  }

  // --- 効果テキスト（下半分）---
  const statH  = 36;
  const effTop = midY + 10;
  const effBot = H - statH - 8;

  const flvLH  = 17;
  const flvH   = flvLH * 3;
  const flvTop = card.flavor ? effBot - flvH - 2 : effBot;

  if (card.effect) {
    ctx.fillStyle = '#1a1814';
    ctx.font = `14px 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    wrapText(ctx, card.effect, 7, effTop, W - 14, 18, Math.min(flvTop - effTop - 6, 18 * 10));
  }

  if (card.flavor) {
    ctx.fillStyle = '#5a4a2a';
    ctx.font = `italic 14px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    wrapText(ctx, `「${card.flavor}」`, W / 2, flvTop, W - 14, flvLH, flvH);
  }

  // --- ATK / DEF バー（最下部）---
  ctx.fillStyle = cols ? darkenColor(cols[0], 0.48) : 'rgba(30,20,10,0.82)';
  ctx.fillRect(0, H - statH, W, statH);
  ctx.fillStyle = '#f0f0f0';
  ctx.font = `bold 20px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${card.atk}  /  ${card.def}`, 14, H - statH / 2 - 3);

  // --- 外枠 ---
  roundRect(ctx, 2, 2, W - 4, H - 4, 3);
  ctx.strokeStyle = cols ? makeGradient(ctx, cols, 0, 0, W, 0) : '#8a6030';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.restore();
}


/* =============================================
   6b. 魔法カードの描画
   ============================================= */

/**
 * 魔法カードを1枚描画する
 * レイアウト（上→下）:
 *   [名前バー（半透明オーバーレイ）]
 *   [上半分: MAGICゾーン（青）+ 効果1テキスト]
 *   [中央分割線]
 *   [下半分: TRAPゾーン（赤）+ 効果2テキスト]
 *   [フレーバーテキスト（最下部）]
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} card - カードデータ
 * @param {number} x, y - 描画開始座標
 */
function drawMagicCard(ctx, card, x, y) {
  const W = CW, H = CH;
  ctx.save();
  ctx.translate(x, y);
  roundRect(ctx, 0, 0, W, H, 4);
  ctx.clip();

  const cols = card.colors && card.colors.length > 0 ? card.colors : null;

  // 三等分のY座標
  const z1 = Math.floor(H / 3);      // イラスト / MAGIC の境界
  const z2 = Math.floor(H * 2 / 3);  // MAGIC / TRAP の境界

  // --- フルカード背景 ---
  if (card._image && card._image.complete) {
    ctx.drawImage(card._image, 0, 0, W, H);
  } else if (cols) {
    ctx.fillStyle = makeGradient(ctx, cols, 0, 0, 0, H);
    ctx.fillRect(0, 0, W, H);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0,    '#1a3060');
    bg.addColorStop(0.5,  '#3d2060');
    bg.addColorStop(1,    '#7a1a40');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // --- MAGIC ゾーン オーバーレイ（中 1/3）---
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillRect(0, z1, W, z2 - z1);

  // --- TRAP ゾーン オーバーレイ（下 1/3）---
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillRect(0, z2, W, H - z2);

  // ゾーン区切り線
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, z1); ctx.lineTo(W, z1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, z2); ctx.lineTo(W, z2); ctx.stroke();

  // --- 名前バー（上部オーバーレイ）---
  const nbH = 56;
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  ctx.fillRect(0, 0, W, nbH);

  const costW = 60;
  ctx.fillStyle = cols ? darkenColor(cols[0], 0.65) : '#1a2a50';
  ctx.fillRect(4, 4, costW, nbH - 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 26px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.cost, 4 + costW / 2, nbH / 2);

  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 24px 'Noto Sans JP', sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let nm = card.name;
  while (ctx.measureText(nm).width > W - costW - 18 && nm.length > 1) nm = nm.slice(0, -1);
  if (nm !== card.name) nm += '…';
  ctx.fillText(nm, costW + 18, nbH / 2);

  // --- MAGIC ラベル＋効果テキスト ---
  const magicColor = cols ? darkenColor(cols[0], 0.5) : '#1a3060';
  ctx.fillStyle = magicColor;
  ctx.font = `bold 16px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MAGIC', 7, z1 + 7);

  if (card.effect) {
    ctx.fillStyle = '#1a1814';
    ctx.font = `14px 'Noto Sans JP', sans-serif`;
    wrapText(ctx, card.effect, 7, z1 + 28, W - 14, 18, Math.min(z2 - z1 - 36, 18 * 10));
  }

  // --- TRAP ラベル＋効果テキスト ---
  const trapColor = cols ? darkenColor(cols[cols.length - 1], 0.5) : '#7a1a40';
  ctx.fillStyle = trapColor;
  ctx.font = `bold 16px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('TRAP', 7, z2 + 7);

  const flvLH2  = 17;
  const flvH2   = flvLH2 * 3;
  const flvTop2 = card.flavor ? H - 5 - flvH2 : H - 5;

  if (card.effect2) {
    ctx.fillStyle = '#1a1814';
    ctx.font = `14px 'Noto Sans JP', sans-serif`;
    wrapText(ctx, card.effect2, 7, z2 + 28, W - 14, 18, Math.min(flvTop2 - (z2 + 28) - 4, 18 * 10));
  }

  if (card.flavor) {
    ctx.fillStyle = '#5a4a2a';
    ctx.font = `italic 14px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    wrapText(ctx, `「${card.flavor}」`, W / 2, flvTop2, W - 14, flvLH2, flvH2);
  }

  // --- 外枠 ---
  roundRect(ctx, 2, 2, W - 4, H - 4, 3);
  ctx.strokeStyle = cols ? makeGradient(ctx, cols, 0, 0, W, 0) : '#3a1560';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.restore();
}


/* =============================================
   7. シートのレンダリング
   ============================================= */

/**
 * cards 配列の内容をもとに印刷シートを Canvas に描画する
 * カードが0枚のときは空状態メッセージを表示する
 */
function renderSheet() {
  const canvas  = document.getElementById('print-sheet');
  const emptyEl = document.getElementById('empty-state');

  // copies を展開してフラットなカード配列を作る
  // 例: copies:3 のカードは同じオブジェクトが3回入る
  const all = [];
  cards.forEach(card => {
    for (let i = 0; i < card.copies; i++) all.push(card);
  });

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
  ctx.setLineDash([2, 5]); // 点線パターン

  all.forEach((_, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx  = MAR + col * (CW + GAP);
    const cy  = MAR + row * (CH + GAP);

    // カードの上辺・下辺・左辺・右辺にラインを引く
    ctx.beginPath(); ctx.moveTo(0, cy);       ctx.lineTo(A4W, cy);       ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, cy + CH);  ctx.lineTo(A4W, cy + CH);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0);       ctx.lineTo(cx, A4H);       ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + CW, 0);  ctx.lineTo(cx + CW, A4H);  ctx.stroke();
  });

  ctx.setLineDash([]); // 点線を解除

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
  // カードがなければ中断
  const all = [];
  cards.forEach(card => {
    for (let i = 0; i < card.copies; i++) all.push(card);
  });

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

  all.forEach((_, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx  = eMAR + col * (eCW + eGAP);
    const cy  = eMAR + row * (eCH + eGAP);

    ctx.beginPath(); ctx.moveTo(0, cy);        ctx.lineTo(eW, cy);        ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, cy + eCH);  ctx.lineTo(eW, cy + eCH);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0);        ctx.lineTo(cx, eH);        ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + eCW, 0);  ctx.lineTo(cx + eCW, eH);  ctx.stroke();
  });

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
