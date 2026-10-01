/* =============================================
   カード登録モード（設計図風エディタ）
   ─────────────────────────────────────────────
   - 画面中央に編集中カードのライブプレビューを表示
   - 各入力フィールドからカード上の該当パーツへ
     設計図のような引き出し線を描画する
   - イラストはカード上でドラッグ移動・ホイール拡縮
   - 画面モード（登録 / 印刷）の切り替えもここで管理
   ============================================= */

// 現在の画面モード（'edit' | 'print'）
let appMode = 'edit';

// 編集対象のDBレコード（null = 新規登録、値あり = 更新）
let editingDb = null; // { dbId, imagePath }

// フォームに未保存の入力があるか
let editorDirty = false;

// 編集中イラストの配置（x/y はカード寸法に対する割合、s は拡大率）
let currentImgPos = { x: 0, y: 0, s: 1 };

const IMG_POS_DEFAULT = () => ({ x: 0, y: 0, s: 1 });

// ─── エディタ定数 ─────────────────────────────
const EDITOR_PREVIEW_SCALE = 2;      // ライブプレビューの描画倍率（高解像度化）
const IMG_ZOOM_MIN  = 0.3;           // イラスト拡縮の下限
const IMG_ZOOM_MAX  = 4;             // イラスト拡縮の上限
const IMG_ZOOM_STEP = 1.08;          // ホイール1ノッチあたりの倍率
const MOBILE_BREAKPOINT_PX = 900;    // style.css の @media (max-width) と揃えること
const LINE_BEND_RATIO = 0.42;        // 引き出し線の折れ位置（始点→終点の割合）

// 各フィールドの引き出し線が指す、カード上の部位の高さ（カード高に対する割合）。
// 値は config.js の TEXT_POS（mm / カード高 88mm）に対応させている。
// 線はフィールドのある側（左/右）のカード辺に、この高さで接続する。
const EDITOR_ANCHORS = {
  monster: {
    name:   0.045,  // カード名  (y 2.0mm + 文字高の半分)
    cost:   0.072,  // コスト    (y 3.2mm)
    theme:   0.095,  // テーマ    (y 7.1mm)
    image:  0.350,  // イラスト  (名前欄の下〜効果欄の上の中央)
    atk:    0.145,  // パワー    (y 10.8mm)
    effect: 0.747,  // 効果      (y 55.4mm〜フレーバー上端の中央、ラベル廃止分繰り上げ)
    flavor: 0.890,  // フレーバー(y 76.1〜80.9mm)
    dirs:   0.965,  // 攻撃方向  (フッターボタン)
  },
  magic: {
    name:    0.045,  // カード名
    cost:    0.072,  // コスト
    theme:    0.095,  // テーマ
    image:   0.290,  // イラスト  (名前欄の下〜効果1欄の上の中央)
    effect:  0.597,  // 効果1     (y 43.9mm + maxH 17.3mm の中央、ラベル廃止分繰り上げ)
    effect2: 0.845,  // 効果2     (y 65.7mm + maxH 17.3mm の中央、ラベル廃止分繰り上げ)
    flavor:  0.965,  // フレーバー(y 83.0〜87.0mm)
  },
};


/* =============================================
   フォーム（フィールド）描画
   ============================================= */

/**
 * 現在の cardType に合わせてエディタ左右のフィールドを描画する
 * （旧 renderForm の置き換え。main.js から同名で呼ばれる）
 */
function renderForm() {
  const left  = document.getElementById('editor-left');
  const right = document.getElementById('editor-right');
  if (!left || !right) return;

  const nameField = ph => `
    <div class="ed-field" data-line="name">
      <label>カード名 <span class="ed-counter" id="cnt-name"></span></label>
      <input type="text" id="f-name" data-limit-key="name" placeholder="${ph}" maxlength="${FIELD_LIMITS.name.maxLength}">
    </div>`;

  const imageField = `
    <div class="ed-field" data-line="image">
      <label>イラスト</label>
      <input type="file" id="f-image" accept="image/*" onchange="previewImage(this)">
      <img id="f-image-preview" class="image-preview" alt="">
    </div>`;

  const themeField = ph => `
    <div class="ed-field" data-line="theme">
      <label>テーマ <span class="ed-counter" id="cnt-theme"></span></label>
      <input type="text" id="f-theme" data-limit-key="theme" placeholder="${ph}" maxlength="${FIELD_LIMITS.theme.maxLength}">
    </div>`;

  const flavorField = `
    <div class="ed-field" data-line="flavor">
      <label>フレーバーテキスト <span class="ed-counter" id="cnt-flavor"></span></label>
      <textarea id="f-flavor" data-limit-key="flavor" rows="2" maxlength="${FIELD_LIMITS.flavor.maxLength}"
                placeholder="カードの世界観を表す一文（任意）"></textarea>
    </div>`;

  // 効果欄の入力ヒント（発動条件・箇条書き表現のタグ記法）
  const effectHint = `
    <p class="ed-hint">
      <code>&lt;item&gt;&lt;if&gt;発動条件&lt;/if&gt;\n・効果1\n・効果2&lt;/item&gt;</code>
      と書くと「【発動条件】→箇条書き」の形式で表示されます（省略時は通常の文章表示）
    </p>`;

  if (cardType === 'monster') {
    left.innerHTML = `
      ${nameField('例: 炎竜ヴァルカン')}
      <div class="ed-field" data-line="cost">
        <div class="ed-inline">
          <div class="ed-sub">
            <label>コスト</label>
            <input type="number" id="f-cost" value="3"
                   min="${FIELD_LIMITS.cost.min}" max="${FIELD_LIMITS.cost.max}"
                   oninput="clampNumberField(this, ${FIELD_LIMITS.cost.min}, ${FIELD_LIMITS.cost.max})">
          </div>
          <div class="ed-sub">
            <label>神獣</label>
            <label class="switch">
              <input type="checkbox" id="f-anima">
              <span class="switch-track"></span>
            </label>
          </div>
        </div>
      </div>
      ${themeField('例: ドラゴン族')}
      ${imageField}
    `;
    right.innerHTML = `
      <div class="ed-field" data-line="atk">
        <label>パワー</label>
        <input type="number" id="f-atk" value="1500"
               min="${FIELD_LIMITS.atk.min}" max="${FIELD_LIMITS.atk.max}"
               oninput="clampNumberField(this, ${FIELD_LIMITS.atk.min}, ${FIELD_LIMITS.atk.max})">
      </div>
      <div class="ed-field" data-line="effect">
        <label>効果 <span class="ed-counter" id="cnt-effect"></span></label>
        <textarea id="f-effect" data-limit-key="effect" rows="4" maxlength="${EFFECT_RAW_MAXLENGTH}"
                  placeholder="このモンスターの効果を入力..."></textarea>
        ${effectHint}
      </div>
      ${flavorField}
      <div class="ed-field" data-line="dirs">
        <label>攻撃方向</label>
        <div class="atk-dir-group">
          <label class="dir-pill"><input type="checkbox" id="f-dir-l"><span>左</span></label>
          <label class="dir-pill"><input type="checkbox" id="f-dir-f" checked><span>前</span></label>
          <label class="dir-pill"><input type="checkbox" id="f-dir-r"><span>右</span></label>
        </div>
      </div>
    `;
  } else {
    left.innerHTML = `
      ${nameField('例: 業火の呪文')}
      <div class="ed-field" data-line="cost">
        <div class="ed-sub" style="max-width:110px">
          <label>コスト</label>
          <input type="number" id="f-cost" value="2"
                 min="${FIELD_LIMITS.cost.min}" max="${FIELD_LIMITS.cost.max}"
                 oninput="clampNumberField(this, ${FIELD_LIMITS.cost.min}, ${FIELD_LIMITS.cost.max})">
        </div>
      </div>
      ${themeField('例: 呪術')}
      ${imageField}
    `;
    right.innerHTML = `
      <div class="ed-field" data-line="effect">
        <label>効果 1 <span class="badge badge-top">上半分</span> <span class="ed-counter" id="cnt-effect"></span></label>
        <textarea id="f-effect" data-limit-key="effect" rows="3" maxlength="${EFFECT_RAW_MAXLENGTH}"
                  placeholder="魔法の効果を入力..."></textarea>
        ${effectHint}
      </div>
      <div class="ed-field" data-line="effect2">
        <label>効果 2 <span class="badge badge-bottom">下半分</span> <span class="ed-counter" id="cnt-effect2"></span></label>
        <textarea id="f-effect2" data-limit-key="effect2" rows="3" maxlength="${EFFECT_RAW_MAXLENGTH}"
                  placeholder="トラップの効果を入力..."></textarea>
        ${effectHint}
      </div>
      ${flavorField}
    `;
  }

  // イラストプレビューを復元
  if (currentImageData) {
    const preview = document.getElementById('f-image-preview');
    if (preview) { preview.src = currentImageData; preview.style.display = 'block'; }
  }

  initFieldCounters();

  requestAnimationFrame(() => {
    refreshEditorPreview();
    updateEditorLines();
  });
}


/* =============================================
   文字数カウンター・数値入力の上限クランプ
   ============================================= */

// 効果欄はタグ込みの生入力になるため、native maxlength では正しく
// 上限を強制できない（<item><if>...タグ分だけ多く打てる必要がある）。
// そのためタグ入力の余地を見て緩めの安全上限だけ設定し、
// 実際の上限判定は「表示される本文の文字数」（visibleEffectLength）で行う
const EFFECT_RAW_MAXLENGTH = 2000;

// 表示される本文の文字数（タグを除く）を数える対象のフィールド
const VISIBLE_COUNT_LIMIT_KEYS = new Set(['effect', 'effect2']);

// data-limit-key付きフィールドの現在値をラベル横のカウンターに反映する
function updateFieldCounter(el) {
  if (!el) return;
  const limitKey = el.dataset.limitKey;
  if (!limitKey) return;
  const limit = FIELD_LIMITS[limitKey]?.maxLength;
  if (limit == null) return;

  const len = VISIBLE_COUNT_LIMIT_KEYS.has(limitKey)
    ? visibleEffectLength(el.value)
    : el.value.length;

  const counter = el.closest('.ed-field')?.querySelector('.ed-counter');
  if (!counter) return;
  counter.textContent = `${len}/${limit}`;
  counter.classList.toggle('over-limit', len > limit);
}

// renderForm直後・editCardでの値復元後に、全カウンターを現在値で初期化する
function initFieldCounters() {
  document.querySelectorAll('#editor-left [data-limit-key], #editor-right [data-limit-key]')
    .forEach(updateFieldCounter);
}

// number入力を min〜max の範囲にその場でクランプする
function clampNumberField(el, min, max) {
  if (el.value === '') return;
  const n = Math.max(min, Math.min(max, parseInt(el.value, 10) || 0));
  if (String(n) !== el.value) el.value = n;
}


/* =============================================
   フォーム値の読み取り
   ============================================= */

/**
 * フォームの現在値からカードオブジェクトを組み立てる
 * DB登録・更新とライブプレビューの両方で使う
 */
function readFormCard() {
  const card = {
    type:      cardType,
    name:      document.getElementById('f-name')?.value.trim()   || '名称未設定',
    cost:      parseInt(document.getElementById('f-cost')?.value)  || 0,
    effect:    document.getElementById('f-effect')?.value.trim()  || '',
    flavor:    document.getElementById('f-flavor')?.value.trim()  || '',
    theme:      document.getElementById('f-theme')?.value.trim()    || '',
    imageData: currentImageData,
    _image:    currentImage,
    imgPos:    { ...currentImgPos },
  };
  if (cardType === 'monster') {
    card.atk     = parseInt(document.getElementById('f-atk')?.value) || 0;
    card.atkDirs = [
      document.getElementById('f-dir-l')?.checked ?? false,
      document.getElementById('f-dir-f')?.checked ?? false,
      document.getElementById('f-dir-r')?.checked ?? false,
    ];
    card.animaFlg = document.getElementById('f-anima')?.checked ?? false;
  } else {
    card.effect2 = document.getElementById('f-effect2')?.value.trim() || '';
  }
  return card;
}


/* =============================================
   ライブプレビュー描画
   ============================================= */

// rAF でスロットリング（連続入力・ドラッグ中でも1フレーム1回だけ描画）
let _previewQueued = false;

function refreshEditorPreview() {
  if (_previewQueued) return;
  _previewQueued = true;
  requestAnimationFrame(() => {
    _previewQueued = false;
    renderEditorCard();
  });
}

function renderEditorCard() {
  const canvas = document.getElementById('editor-card');
  if (!canvas) return;

  const S = EDITOR_PREVIEW_SCALE;
  canvas.width  = CW * S;
  canvas.height = CH * S;

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(S, S);
  const card = readFormCard();
  if (card.type === 'monster') {
    drawMonsterCard(ctx, card, 0, 0);
  } else {
    drawMagicCard(ctx, card, 0, 0);
  }
  ctx.restore();
}


/* =============================================
   引き出し線（設計図風）
   ============================================= */

function updateEditorLines() {
  const svg    = document.getElementById('editor-lines');
  const stage  = document.getElementById('editor-stage');
  const cardEl = document.getElementById('editor-card');
  if (!svg || !stage || !cardEl) return;

  // モバイルでは縦積みレイアウトになるため線は描かない
  if (window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`).matches) {
    svg.innerHTML = '';
    return;
  }

  const sr = stage.getBoundingClientRect();
  const cr = cardEl.getBoundingClientRect();
  if (sr.width === 0 || cr.width === 0) return;

  // スクロールしてもずれないよう、コンテンツ座標系（scroll考慮）で描く
  const ox = stage.scrollLeft - sr.left;
  const oy = stage.scrollTop  - sr.top;
  const w  = stage.scrollWidth;
  const h  = stage.scrollHeight;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.style.width  = w + 'px';
  svg.style.height = h + 'px';

  const anchors = EDITOR_ANCHORS[cardType] || {};

  // 対象フィールドを左右に分けて収集（上から順）
  const entries = { left: [], right: [] };
  stage.querySelectorAll('.ed-field[data-line]').forEach(field => {
    const key = field.dataset.line;
    if (anchors[key] == null) return;
    const isLeft = !!field.closest('#editor-left');
    entries[isLeft ? 'left' : 'right'].push({ field, key, isLeft });
  });

  // 縦の経路線が重なったり交差したりしないよう、レーンを分けて折る。
  // 左列: 線が上向きに伸びるため、下の項目ほどカード寄り（右側）で折る
  // 右列: 線が下向きに伸びるため、上の項目ほどカード寄り（左側）で折る
  const LANE_BASE = 16; // カード辺から最初のレーンまでの距離（px）
  const LANE_STEP = 13; // レーン同士の間隔（px）
  entries.left.forEach((e, i)  => { e.lane = entries.left.length - 1 - i; });
  entries.right.forEach((e, i) => { e.lane = i; });

  let html = '';
  [...entries.left, ...entries.right].forEach(({ field, key, isLeft, lane }) => {
    const a  = anchors[key];
    const fr = field.getBoundingClientRect();

    // 始点: フィールドボックスのカード側の辺の中央
    const sx = (isLeft ? fr.right : fr.left) + ox;
    const sy = fr.top + fr.height / 2 + oy;

    // 終点: カードの左右の辺 × 対象部位の高さ。
    // （SVGはカードの背面にあるためカード内部までは引けない。
    //   辺上の正しい高さに接続することで部位を指し示す）
    const ex = (isLeft ? cr.left : cr.right) + ox;
    const ey = cr.top + a * cr.height + oy;

    // 折れ位置: カード辺から自分のレーン分だけ離した位置
    const offset = LANE_BASE + lane * LANE_STEP;
    const bend   = isLeft ? ex - offset : ex + offset;

    // カギ折れ線（水平 → 垂直 → 水平）
    html += `
      <path class="ed-line" data-for="${key}"
            d="M ${sx} ${sy} L ${bend} ${sy} L ${bend} ${ey} L ${ex} ${ey}"/>
      <circle class="ed-dot ed-dot-start" data-for="${key}" cx="${sx}" cy="${sy}" r="3"/>
      <circle class="ed-dot" data-for="${key}" cx="${ex}" cy="${ey}" r="4"/>`;
  });

  svg.innerHTML = html;
  highlightEditorLine(focusedLineKey);
}

// フォーカス中フィールドの線をハイライトする
let focusedLineKey = null;

function highlightEditorLine(key) {
  focusedLineKey = key;
  const svg = document.getElementById('editor-lines');
  if (!svg) return;
  svg.querySelectorAll('[data-for]').forEach(el =>
    el.classList.toggle('hot', !!key && el.dataset.for === key)
  );
}


/* =============================================
   イラストのドラッグ移動・ホイール拡縮
   ============================================= */

function setupEditorCardInteraction() {
  const canvas = document.getElementById('editor-card');
  if (!canvas) return;

  let drag = null;

  canvas.addEventListener('pointerdown', e => {
    if (!currentImage) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, px: currentImgPos.x, py: currentImgPos.y };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const rect = canvas.getBoundingClientRect();
    currentImgPos.x = drag.px + (e.clientX - drag.x) / rect.width;
    currentImgPos.y = drag.py + (e.clientY - drag.y) / rect.height;
    refreshEditorPreview();
  });

  const endDrag = () => { drag = null; canvas.classList.remove('dragging'); };
  canvas.addEventListener('pointerup',     endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', e => {
    if (!currentImage) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? IMG_ZOOM_STEP : 1 / IMG_ZOOM_STEP;
    currentImgPos.s = Math.min(IMG_ZOOM_MAX, Math.max(IMG_ZOOM_MIN, currentImgPos.s * factor));
    refreshEditorPreview();
  }, { passive: false });

  canvas.addEventListener('dblclick', () => {
    currentImgPos = IMG_POS_DEFAULT();
    refreshEditorPreview();
  });

  // 画像ファイルをカード上にドロップしてイラスト登録
  const wrap = document.getElementById('editor-card-wrap');
  if (wrap) {
    wrap.addEventListener('dragover', e => {
      if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
      e.preventDefault();
      wrap.classList.add('drop-hover');
    });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('drop-hover'));
    wrap.addEventListener('drop', e => {
      e.preventDefault();
      wrap.classList.remove('drop-hover');
      const file = e.dataTransfer?.files?.[0];
      if (file && handleImageFile(file)) editorDirty = true;
    });
  }
}


/* =============================================
   画面モード切り替え（登録 / 印刷）
   ============================================= */

function switchMode(mode) {
  appMode = mode;
  const editView  = document.getElementById('edit-view');
  const printView = document.getElementById('print-view');
  if (editView)  editView.style.display  = mode === 'edit'  ? 'flex' : 'none';
  if (printView) printView.style.display = mode === 'print' ? 'flex' : 'none';
  document.getElementById('mode-btn-edit')?.classList.toggle('active',  mode === 'edit');
  document.getElementById('mode-btn-print')?.classList.toggle('active', mode === 'print');

  if (mode === 'print') {
    renderSheet();
  } else {
    requestAnimationFrame(() => {
      refreshEditorPreview();
      updateEditorLines();
    });
  }
}


/* =============================================
   一覧・ギャラリー・デッキからのカード編集
   （DB行をエディタへ読み込み、更新モードで開く）
   ============================================= */

function editDbCard(dbCard) {
  if (!confirmDiscard()) return;

  cardType         = dbCard.class === 0 ? 'monster' : 'magic';
  editingDb        = { dbId: dbCard.id, imagePath: dbCard.image_path || null };
  currentImageData = null;
  currentImage     = null;
  currentImgPos    = IMG_POS_DEFAULT();

  document.querySelectorAll('.type-toggle button').forEach(b =>
    b.classList.toggle('active', b.dataset.type === cardType)
  );
  renderForm();

  document.getElementById('f-name').value   = dbCard.name   || '';
  document.getElementById('f-cost').value   = dbCard.cost   ?? 0;
  document.getElementById('f-effect').value = dbCard.skill1 || '';
  document.getElementById('f-flavor').value = dbCard.flavor || '';
  document.getElementById('f-theme').value   = dbCard.theme   || '';
  if (cardType === 'monster') {
    document.getElementById('f-atk').value     = dbCard.atk       ?? 0;
    document.getElementById('f-dir-l').checked = dbCard.atk_left  ?? false;
    document.getElementById('f-dir-f').checked = dbCard.atk_front ?? false;
    document.getElementById('f-dir-r').checked = dbCard.atk_right ?? false;
    document.getElementById('f-anima').checked = dbCard.anima_flg ?? false;
  } else {
    document.getElementById('f-effect2').value = dbCard.skill2 || '';
  }
  initFieldCounters();
  editorDirty = false;
  updateEditorStatus();
  refreshEditorPreview();

  // 既存イラストを非同期で読み込んでプレビューに反映
  if (dbCard.image_path) {
    loadCardImageFromStorage(dbCard.image_path).then(img => {
      if (img && editingDb?.dbId === dbCard.id) {
        currentImage = img;
        refreshEditorPreview();
      }
    });
  }

  // パネルを閉じてエディタモードへ（デッキの保留変更もここで確定される）
  closeDBPanel();
  closeDeckPanel();
  switchMode('edit');
}


/* =============================================
   新規登録 / 更新の状態管理
   ============================================= */

/**
 * 状態バッジと保存ボタンのラベルを現在の状態に合わせて更新する
 */
function updateEditorStatus() {
  const badge = document.getElementById('editor-status');
  const btn   = document.getElementById('btn-save-one');
  if (badge) {
    badge.textContent = editingDb ? 'カード更新' : '新規登録';
    badge.classList.toggle('is-new',  !editingDb);
    badge.classList.toggle('is-edit', !!editingDb);
  }
  if (btn && !btn.disabled) btn.textContent = editingDb ? '更新' : '登録';
}

// 破棄確認ダイアログ（未入力なら true を返してそのまま進む）
function confirmDiscard() {
  if (!editorDirty) return true;
  return confirm('編集中の内容が保存されていません。破棄してよろしいですか？');
}

/**
 * 新規作成: フォームを初期状態に戻す
 */
function newCard() {
  if (!confirmDiscard()) return;
  editingDb        = null;
  currentImageData = null;
  currentImage     = null;
  currentImgPos    = IMG_POS_DEFAULT();
  editorDirty      = false;
  renderForm();
  updateEditorStatus();
}


/* =============================================
   カードのDB登録 / 更新
   ============================================= */

// 効果テキストの表示文字数が上限を超えていないか確認する（タグ自体は上限に含めない）
function validateEffectLimits(card) {
  if (visibleEffectLength(card.effect) > FIELD_LIMITS.effect.maxLength) {
    showSaveToast(`効果の本文が${FIELD_LIMITS.effect.maxLength}文字を超えています`, true);
    return false;
  }
  if (card.type === 'magic' && visibleEffectLength(card.effect2) > FIELD_LIMITS.effect2.maxLength) {
    showSaveToast(`効果2の本文が${FIELD_LIMITS.effect2.maxLength}文字を超えています`, true);
    return false;
  }
  return true;
}

async function saveCurrentCardToDB() {
  const btn  = document.getElementById('btn-save-one');
  const card = readFormCard();
  if (!validateEffectLimits(card)) return;

  if (btn) { btn.disabled = true; btn.textContent = '保存中...'; }
  try {
    if (editingDb) {
      // ── 既存カードの更新 ─────────────────
      card._dbId      = editingDb.dbId;
      card._imagePath = editingDb.imagePath;
      const { error, imagePath } = await updateCardInDB(card);
      if (error) {
        showSaveToast(`更新失敗: ${error.message}`, true);
        return;
      }
      editingDb.imagePath = imagePath ?? editingDb.imagePath;

      // 印刷シート上の同じDBカードにも反映（copies は各行のものを維持）
      let sheetTouched = false;
      cards.forEach(c => {
        if (c._dbId === editingDb.dbId) {
          Object.assign(c, card, { _saved: true, _imagePath: editingDb.imagePath });
          sheetTouched = true;
        }
      });
      if (sheetTouched) {
        updateChips();
        renderSheet();
      }
      editorDirty = false;
      showSaveToast(`「${card.name}」を更新しました`);
    } else {
      // ── 新規登録 ─────────────────────────
      const { data, error, imagePath } = await saveCardToDB(card);
      if (error) {
        showSaveToast(`登録失敗: ${error.message}`, true);
        return;
      }
      // 登録後はそのカードの「更新」モードに切り替わる（連打での重複登録を防止）
      editingDb   = { dbId: data.id, imagePath: imagePath || null };
      editorDirty = false;
      showSaveToast(`「${card.name}」を登録しました`);
    }
  } finally {
    if (btn) { btn.disabled = false; }
    updateEditorStatus();
  }
}


/* =============================================
   初期化
   ============================================= */

(function initEditor() {
  const stage = document.getElementById('editor-stage');
  if (!stage) return;

  // 入力のたびにライブプレビューを更新 + 未保存フラグを立てる
  stage.addEventListener('input',  e => { editorDirty = true; refreshEditorPreview(); updateFieldCounter(e.target); });
  stage.addEventListener('change', () => { editorDirty = true; refreshEditorPreview(); });

  // 未保存の入力があるままページを離れようとしたら確認ダイアログ
  window.addEventListener('beforeunload', e => {
    if (editorDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Ctrl+Enter（Mac は Cmd+Enter）で登録 / 更新
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    if (appMode !== 'edit') return;
    // パネル・ダイアログ・バージョン選択が開いているときは誤発火しない
    const overlayOpen = ['db-panel', 'deck-panel', 'deck-dialog', 'sim-panel', 'analysis-panel', 'version-overlay']
      .some(id => document.getElementById(id)?.style.display !== 'none');
    if (overlayOpen) return;
    const btn = document.getElementById('btn-save-one');
    if (btn?.disabled) return; // 保存処理中の連打防止
    e.preventDefault();
    saveCurrentCardToDB();
  });

  // フォーカス中のフィールドの引き出し線をハイライト
  stage.addEventListener('focusin', e => {
    const field = e.target.closest?.('.ed-field');
    highlightEditorLine(field?.dataset.line || null);
  });
  stage.addEventListener('focusout', () => highlightEditorLine(null));

  // レイアウト変化に追従して引き出し線を再計算
  window.addEventListener('resize', updateEditorLines);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => updateEditorLines());
    ro.observe(stage);
    const grid = stage.querySelector('.editor-grid');
    if (grid) ro.observe(grid);
  }

  setupEditorCardInteraction();
  updateEditorStatus();

  // Webフォント読込完了後に描き直す
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => refreshEditorPreview());
  }
})();
