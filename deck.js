/* =============================================
   デッキ管理
   ============================================= */

// DECK_TABLE / DECK_CARD_TABLE は config.js で定義

let deckList            = [];
let pendingDeckCardId   = null;
let pendingDeckCopies   = 1;
let selectedDeckId      = null;
let deckFilter          = { name: '', type: 'all' };
let deckItemsByDeck     = {};
let deckPreviewImgCache = {};
let hoveredDeckCardId   = null;

// パネル内での除外・枚数変更は即DB送信せず保留し、
// パネルを閉じる/デッキ切替のタイミングで1回のRPCにまとめて送る
let pendingRemovals     = new Set(); // deckCardId
let pendingCopyChanges  = new Map(); // deckCardId -> copies

// デッキ一覧のソートキー1〜3（UIヘルパーは panel.js と共用）
let deckSortKeys = [
  { col: 'name', dir: 'asc' },
  { col: '', dir: 'asc' },
  { col: '', dir: 'asc' },
];

function initDeckSortControls() { initSortControlsUI('deck-sort', deckSortKeys); }

function applyDeckSort() {
  readSortKeysFromUI('deck-sort', deckSortKeys);
  renderDeckPanel();
}

function toggleDeckSortDir(i) {
  toggleSortKeyDir('deck-sort', deckSortKeys, i);
  renderDeckPanel();
}

// デッキ一覧の表示形式（'table' | 'gallery'）。前回の選択を復元する
let deckView = 'table';
try { deckView = localStorage.getItem('oraka-deck-view') || 'table'; } catch {}

function setDeckView(view, btn) {
  deckView = view;
  try { localStorage.setItem('oraka-deck-view', view); } catch {}
  renderDeckPanel();
}

function syncDeckViewButtons() {
  document.querySelectorAll('.deck-view-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.view === deckView)
  );
}

// ─── デッキパネルを開く ───────────────────────
async function openDeckPanel() {
  const panel = document.getElementById('deck-panel');
  panel.style.display = 'flex';
  hoveredDeckCardId = null;
  pendingRemovals.clear();
  pendingCopyChanges.clear();

  deckFilter = { name: '', type: 'all' };
  const nameEl = document.getElementById('deck-filter-name');
  if (nameEl) nameEl.value = '';
  document.querySelectorAll('.deck-filter-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.type === 'all')
  );
  hideDeckPreview();

  document.getElementById('deck-panel-body').innerHTML =
    '<div class="deck-loading">読み込み中...</div>';

  initDeckSortControls();

  const user = currentUser;
  if (!user) return;

  // RLSに関係なく本人 or 管理者の行だけを確実に返すRPC経由で取得
  const { data: decks, error: deckErr } = await sb.rpc('list_decks');

  if (deckErr) {
    document.getElementById('deck-panel-body').innerHTML =
      `<div class="deck-loading" style="color:#c0392b">取得失敗: ${escapeHtml(deckErr.message)}</div>`;
    return;
  }

  deckList = decks || [];

  // セレクタを更新（選択中 ID が残っていれば維持、なければ先頭）
  if (!deckList.find(d => d.id === selectedDeckId)) {
    selectedDeckId = deckList[0]?.id || null;
  }
  renderDeckSelector();

  if (deckList.length === 0) {
    document.getElementById('deck-panel-body').innerHTML =
      '<div class="deck-loading">デッキがまだありません。<br>DB参照パネルのカードから「デッキへ」ボタンで追加してください。</div>';
    return;
  }

  // 全デッキのカード行を一括取得（こちらもRLSに関係なく確実に返すRPC経由）
  const deckIds = deckList.map(d => d.id);
  const { data: deckCardRows } = await sb.rpc('list_deck_cards', { p_deck_ids: deckIds });

  // カード詳細を一括取得
  const cardIds = [...new Set((deckCardRows || []).map(r => r.card_id))];
  let cardsMap = {};
  if (cardIds.length > 0) {
    const { data: cardData } = await sb.from(TABLE).select('*').in('id', cardIds);
    (cardData || []).forEach(c => { cardsMap[c.id] = c; });
  }

  deckItemsByDeck = {};
  (deckCardRows || []).forEach(dc => {
    if (!deckItemsByDeck[dc.deck_id]) deckItemsByDeck[dc.deck_id] = [];
    deckItemsByDeck[dc.deck_id].push({ deckCardId: dc.id, card: cardsMap[dc.card_id], copies: dc.copies ?? 1 });
  });

  renderDeckPanel();
}

// デッキ名の重複を許容するため、表示名の末尾に一意な連番IDを付ける
// （例: デーモンコマンド#0001）。deck_no は変更不可の連番列
function deckLabel(deck) {
  const no = deck?.deck_no != null ? `#${String(deck.deck_no).padStart(4, '0')}` : '';
  return `${deck?.name ?? ''}${no}`;
}

// ─── デッキセレクタを更新 ─────────────────────
function renderDeckSelector() {
  const select = document.getElementById('deck-selector');
  if (!select) return;
  select.innerHTML = deckList.length === 0
    ? '<option value="">（デッキなし）</option>'
    : deckList.map(d =>
        `<option value="${d.id}">${escapeHtml(deckLabel(d))}</option>`
      ).join('');
  if (selectedDeckId) select.value = selectedDeckId;
}

async function onDeckSelectorChange() {
  const nextId = document.getElementById('deck-selector')?.value || null;
  // 切替前に、いま選択中のデッキの保留分を確定させる
  const ok = await flushPendingDeckChanges();
  if (!ok) return; // 失敗時はセレクタを元のデッキに戻して中断（resync済み）

  selectedDeckId = nextId;
  hoveredDeckCardId = null;
  hideDeckPreview();
  renderDeckPanel();
}

// ─── 保留中の除外・枚数変更を1回のRPCにまとめて送信 ───
async function flushPendingDeckChanges() {
  if (pendingRemovals.size === 0 && pendingCopyChanges.size === 0) return true;
  if (!selectedDeckId) { pendingRemovals.clear(); pendingCopyChanges.clear(); return true; }

  const removals = [...pendingRemovals];
  // 除外予定のカードへの枚数変更は送らない
  const updates = [...pendingCopyChanges]
    .filter(([id]) => !pendingRemovals.has(id))
    .map(([id, copies]) => ({ id, copies }));

  const deckId = selectedDeckId;
  pendingRemovals.clear();
  pendingCopyChanges.clear();

  const { error } = await sb.rpc('apply_deck_card_changes', {
    p_deck_id:  deckId,
    p_removals: removals,
    p_updates:  updates,
  });

  if (error) {
    alert(`保存に失敗しました: ${error.message}\nデッキの内容を最新の状態に戻します。`);
    await openDeckPanel();
    return false;
  }

  showSaveToast('デッキの変更を保存しました');
  return true;
}

// ─── デッキパネルを閉じる ─────────────────────
async function closeDeckPanel() {
  const ok = await flushPendingDeckChanges();
  if (!ok) return false; // 保存失敗時はパネルを開いたままにする
  document.getElementById('deck-panel').style.display = 'none';
  return true;
}

function handleDeckPanelOverlayClick(e) {
  if (e.target === document.getElementById('deck-panel')) closeDeckPanel();
}

// ─── フィルター ───────────────────────────────
function applyDeckFilter() {
  deckFilter.name = (document.getElementById('deck-filter-name')?.value || '').trim().toLowerCase();
  renderDeckPanel();
}

function setDeckTypeFilter(type, btn) {
  deckFilter.type = type;
  document.querySelectorAll('.deck-filter-btn').forEach(b =>
    b.classList.toggle('active', b === btn)
  );
  renderDeckPanel();
}

// ─── デッキパネルを描画（選択中デッキのみ） ───
function renderDeckPanel() {
  const body = document.getElementById('deck-panel-body');
  if (!body) return;

  if (!selectedDeckId) {
    body.innerHTML = '<div class="deck-loading">デッキを選択してください</div>';
    return;
  }

  const deck = deckList.find(d => d.id === selectedDeckId);
  if (!deck) {
    body.innerHTML = '<div class="deck-loading">デッキが見つかりません</div>';
    return;
  }

  const allItems = deckItemsByDeck[deck.id] || [];

  // フィルター
  const filtered = allItems.filter(({ card }) => {
    if (!card) return false;
    if (deckFilter.type === 'monster' && card.class !== 0) return false;
    if (deckFilter.type === 'magic'   && card.class !== 1) return false;
    if (deckFilter.name && !(card.name || '').toLowerCase().includes(deckFilter.name)) return false;
    return true;
  });

  // ソートキー1→2→3の優先順で並べ替え（比較ロジックはカード一覧と共用）
  const sortKeys = deckSortKeys.filter(k => k.col);
  const sorted = [...filtered].sort((a, b) =>
    sortKeys.length ? compareCardsBySortKeys(a.card, b.card, sortKeys) : 0);

  const total   = allItems.reduce((s, i) => s + (i.copies ?? 1), 0);
  const shown   = sorted.reduce((s, i) => s + (i.copies ?? 1), 0);
  const countLabel = shown < total ? `${shown} / ${total}枚` : `${total}枚`;

  const colDefs = [
    { label: '種別',     width: '44px' },
    { label: 'カード名'                },
    { label: 'コスト',   width: '52px' },
    { label: 'テーマ',   width: '72px' },
    { label: 'パワー',   width: '52px' },
    { label: '攻撃方向', width: '68px' },
    { label: '神獣',     width: '48px' },
  ];
  const headerHtml = colDefs.map(c =>
    `<th class="db-th" ${c.width ? `style="width:${c.width}"` : ''}>${c.label}</th>`
  ).join('') +
    '<th class="db-th db-td-center" style="width:84px">枚数</th>' +
    '<th class="db-th" style="width:52px">操作</th>';

  const dash = '<span style="color:var(--text-muted)">—</span>';
  const rows = sorted.map(({ deckCardId, card, copies }, i) => {
    const isMonster = card.class === 0;
    const dirCell   = isMonster
      ? ['左','前','右'].map((label, i) => {
          const on = [card.atk_left, card.atk_front, card.atk_right][i];
          return `<span style="color:${on ? '#2563eb' : 'var(--text-muted)'}">${label}</span>`;
        }).join('')
      : dash;
    return `
      <tr class="db-row" style="animation-delay:${Math.min(i, 15) * 22}ms"
          title="ダブルクリックで編集"
          onmouseenter="onDeckRowHover('${card.id}','${card.image_path || ''}')"
          ondblclick="rowDblClickDeck(event, '${card.id}')">
        <td class="db-td db-td-center">
          <span class="chip-type ${isMonster ? 'monster' : 'magic'}">${isMonster ? 'M' : 'S'}</span>
        </td>
        <td class="db-td db-td-name">${escapeHtml(card.name || '名称未設定')}</td>
        <td class="db-td db-td-center">${card.cost ?? '—'}</td>
        <td class="db-td">${escapeHtml(card.theme || '—')}</td>
        <td class="db-td db-td-center">${isMonster ? (card.atk ?? 0) : dash}</td>
        <td class="db-td db-td-center">${dirCell}</td>
        <td class="db-td db-td-center">
          <input type="checkbox" class="anima-checkbox-panel" ${card.anima_flg ? 'checked' : ''} disabled>
        </td>
        <td class="db-td db-td-center">
          <div class="copies-stepper">
            <button class="copies-step-btn" ${(copies ?? 1) <= 1 ? 'disabled' : ''}
                    onclick="changeDeckCardCopies('${deckCardId}', -1)">−</button>
            <span class="copies-value">${copies ?? 1}</span>
            <button class="copies-step-btn" ${(copies ?? 1) >= MAX_DECK_COPIES ? 'disabled' : ''}
                    onclick="changeDeckCardCopies('${deckCardId}', 1)">＋</button>
          </div>
        </td>
        <td class="db-td db-td-op">
          <button class="btn-db-delete" onclick="removeCardFromDeck('${deckCardId}')">除外</button>
        </td>
      </tr>`;
  }).join('');

  const sectionHeader = `
    <div class="deck-section-header">
      <button class="btn-deck-sim" onclick="openDeckSimulator()">シミュレート</button>
      <button class="btn-deck-sim btn-deck-analysis" onclick="openDeckAnalysis()">分析</button>
      <span class="deck-count">${countLabel}</span>
      <button id="btn-deck-export" class="btn-deck-export" onclick="exportDeckPNG()">PNG出力</button>
      <button class="btn-deck-delete" onclick="deleteDeck('${deck.id}')">デッキ削除</button>
    </div>`;

  syncDeckViewButtons();

  // ── ギャラリー表示（1カード1枚・枚数はバッジ表示） ──
  if (deckView === 'gallery') {
    body.innerHTML = sectionHeader + (sorted.length > 0
      ? '<div id="deck-gallery" class="db-gallery deck-gallery"></div>'
      : '<div class="deck-loading">該当するカードがありません</div>');
    renderDeckGallery(sorted, document.getElementById('deck-gallery'));
    return;
  }

  // ── テーブル表示 ──
  body.innerHTML = sectionHeader + (sorted.length > 0
    ? `<table class="db-table">
         <thead><tr>${headerHtml}</tr></thead>
         <tbody>${rows}</tbody>
       </table>`
    : '<div class="deck-loading">該当するカードがありません</div>');

  // 列幅リサイズを適用
  const table = body.querySelector('.db-table');
  // キー末尾の v2 は枚数列をステッパー化した際の幅リセット用
  makeTableResizable(table, 'oraka-col-widths-deck-v2');
}

// ─── デッキのギャラリー表示 ───────────────────
function renderDeckGallery(items, wrap) {
  if (!wrap) return;
  wrap.innerHTML = '';

  const W = GALLERY_CARD_W;
  const H = Math.round(W * CH / CW);
  const scale = W / CW;

  items.forEach(({ deckCardId, card, copies }, idx) => {
    const item = document.createElement('div');
    item.className = 'gallery-card';
    item.style.animationDelay = `${Math.min(idx, 20) * 25}ms`;
    item.title = 'ダブルクリックで編集';

    const canvas  = document.createElement('canvas');
    canvas.width  = W;
    canvas.height = H;
    item.appendChild(canvas);

    // 枚数バッジ（2枚以上のときだけ表示）
    if ((copies ?? 1) > 1) {
      const badge = document.createElement('span');
      badge.className = 'copies-badge';
      badge.textContent = `×${copies}`;
      item.appendChild(badge);
    }

    const bar = document.createElement('div');
    bar.className = 'gallery-actions';
    bar.innerHTML =
      `<button class="btn-db-delete" onclick="removeCardFromDeck('${deckCardId}')">除外</button>`;
    item.appendChild(bar);
    wrap.appendChild(item);

    const local = dbCardToLocal(card);
    if (card.image_path && deckPreviewImgCache[card.image_path]) {
      local._image = deckPreviewImgCache[card.image_path];
    }
    drawPreviewCard(canvas, local, scale);

    if (card.image_path && !deckPreviewImgCache[card.image_path]) {
      loadCardImageFromStorage(card.image_path).then(img => {
        if (!img) return;
        deckPreviewImgCache[card.image_path] = img;
        if (canvas.isConnected) {
          local._image = img;
          drawPreviewCard(canvas, local, scale);
        }
      });
    }

    item.addEventListener('dblclick', e => {
      if (e.target.closest('button')) return;
      editDbCard(card);
    });
    item.addEventListener('mouseenter', () => onDeckRowHover(card.id, card.image_path || ''));
    item.addEventListener('mousemove', e => {
      const r  = item.getBoundingClientRect();
      const rx = ((e.clientY - r.top)  / r.height - 0.5) * -14;
      const ry = ((e.clientX - r.left) / r.width  - 0.5) *  14;
      canvas.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) scale(1.05)`;
    });
    item.addEventListener('mouseleave', () => { canvas.style.transform = ''; });
  });
}

// 行ダブルクリックで編集（ステッパーや除外ボタンの連打では発火させない）
function rowDblClickDeck(e, cardId) {
  if (e.target.closest('button, select, input')) return;
  const item = (deckItemsByDeck[selectedDeckId] || []).find(i => i.card?.id === cardId);
  if (item?.card) editDbCard(item.card);
}

// ─── ホバー時プレビュー ───────────────────────
function onDeckRowHover(cardId, imagePath) {
  if (hoveredDeckCardId === cardId) return;
  hoveredDeckCardId = cardId;

  let cardData = null;
  for (const items of Object.values(deckItemsByDeck)) {
    const found = items.find(i => i.card?.id === cardId);
    if (found) { cardData = found.card; break; }
  }
  if (!cardData) return;

  const canvas = document.getElementById('deck-preview-canvas');
  if (!canvas) return;

  const PREV_W = PREVIEW_WIDTH;
  const PREV_H = Math.round(PREV_W * CH / CW);
  canvas.width  = PREV_W;
  canvas.height = PREV_H;
  canvas.style.display = 'block';
  document.getElementById('deck-preview-hint').style.display = 'none';

  const card  = dbCardToLocal(cardData);
  const scale = PREV_W / CW;

  if (imagePath && deckPreviewImgCache[imagePath]) {
    card._image = deckPreviewImgCache[imagePath];
  }
  drawPreviewCard(canvas, card, scale);

  if (imagePath && !deckPreviewImgCache[imagePath]) {
    loadCardImageFromStorage(imagePath).then(img => {
      if (!img) return;
      deckPreviewImgCache[imagePath] = img;
      if (hoveredDeckCardId === cardId) {
        card._image = img;
        drawPreviewCard(canvas, card, scale);
      }
    });
  }
}

function hideDeckPreview() {
  const canvas = document.getElementById('deck-preview-canvas');
  if (canvas) canvas.style.display = 'none';
  const hint = document.getElementById('deck-preview-hint');
  if (hint) hint.style.display = 'block';
}

// ─── デッキへ追加ダイアログを開く ─────────────
async function openAddToDeckDialog(cardId, copies = 1) {
  pendingDeckCardId   = cardId;
  pendingDeckCopies   = copies;
  document.getElementById('deck-dialog').style.display = 'flex';
  document.getElementById('deck-new-name').value = '';
  document.getElementById('deck-select').innerHTML =
    '<option value="">読み込み中...</option>';
  const label = document.getElementById('deck-dialog-copies');
  if (label) label.textContent = `${copies}枚を追加`;

  const user = currentUser;
  if (!user) { closeDeckDialog(); return; }

  const { data: decks } = await sb
    .from(DECK_TABLE)
    .select('id, name')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  deckList = decks || [];
  document.getElementById('deck-select').innerHTML =
    '<option value="">-- 既存のデッキを選択 --</option>' +
    deckList.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
}

// ─── ダイアログを閉じる ───────────────────────
function closeDeckDialog() {
  document.getElementById('deck-dialog').style.display = 'none';
  pendingDeckCardId = null;
}

function handleDeckDialogOverlayClick(e) {
  if (e.target === document.getElementById('deck-dialog')) closeDeckDialog();
}

// ─── デッキへ追加を実行 ───────────────────────
async function submitAddToDeck() {
  const newName    = document.getElementById('deck-new-name').value.trim();
  const selectedId = document.getElementById('deck-select').value;

  if (!newName && !selectedId) {
    alert('デッキを選択するか、新しいデッキ名を入力してください');
    return;
  }

  const user = currentUser;
  if (!user) return;

  let deckId   = selectedId;
  let deckName = deckList.find(d => d.id === deckId)?.name || newName;

  if (newName) {
    const { data, error } = await sb
      .from(DECK_TABLE)
      .insert({ user_id: user.id, name: newName })
      .select('id')
      .single();
    if (error) { alert(`デッキ作成失敗: ${error.message}`); return; }
    deckId   = data.id;
    deckName = newName;
  }

  const { error } = await sb
    .from(DECK_CARD_TABLE)
    .upsert(
      { deck_id: deckId, card_id: pendingDeckCardId, copies: pendingDeckCopies },
      { onConflict: 'deck_id,card_id' }
    );

  if (error) { alert(`追加失敗: ${error.message}`); return; }

  closeDeckDialog();
  showSaveToast(`デッキ「${deckName}」にカードを追加しました`);
}

// ─── デッキ PNG 出力 ──────────────────────────
async function exportDeckPNG() {
  if (!selectedDeckId) return;

  const items = deckItemsByDeck[selectedDeckId] || [];
  if (items.length === 0) { alert('デッキにカードがありません'); return; }

  const btn = document.getElementById('btn-deck-export');
  if (btn) { btn.disabled = true; btn.textContent = '出力中...'; }

  try {
    // 枚数分展開
    const expanded = items.flatMap(({ card, copies }) => Array(copies ?? 1).fill(card));

    // 画像を一括ロード（キャッシュ優先）
    const paths = [...new Set(expanded.map(c => c.image_path).filter(Boolean))];
    await Promise.all(paths.map(async path => {
      if (!deckPreviewImgCache[path]) {
        const img = await loadCardImageFromStorage(path);
        if (img) deckPreviewImgCache[path] = img;
      }
    }));

    // ローカルカード形式に変換 + 画像セット
    const localCards = expanded.map(dbCard => {
      const card = dbCardToLocal(dbCard);
      if (dbCard.image_path && deckPreviewImgCache[dbCard.image_path]) {
        card._image = deckPreviewImgCache[dbCard.image_path];
      }
      return card;
    });

    // 複数ページ対応
    const EX   = EXPORT_SCALE;
    const eW   = A4W * EX, eH   = A4H * EX;
    const eCW  = CW  * EX, eCH  = CH  * EX;
    const eMAR = MAR * EX, eGAP = GAP * EX;

    const canvas    = document.getElementById('render-canvas');
    canvas.width    = eW;
    canvas.height   = eH;
    // ファイル名に使えない文字を除去
    const deckName  = (deckList.find(d => d.id === selectedDeckId)?.name || 'deck')
      .replace(/[\\/:*?"<>|]/g, '_');
    const pageCount = Math.ceil(localCards.length / MAX);
    const ts        = Date.now();

    for (let page = 0; page < pageCount; page++) {
      const pageCards = localCards.slice(page * MAX, (page + 1) * MAX);
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, eW, eH);

      ctx.strokeStyle = '#cccccc';
      ctx.lineWidth   = 0.8;
      ctx.setLineDash([4, 10]);
      drawGuideLines(ctx, pageCards.length, eW, eH, eMAR, eCW, eCH, eGAP);
      ctx.setLineDash([]);

      pageCards.forEach((card, i) => {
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

      const pageLabel = pageCount > 1 ? ` (${page + 1}/${pageCount})` : '';
      ctx.fillStyle    = '#aaaaaa';
      ctx.font         = '20px sans-serif';
      ctx.textAlign    = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`オラカ作成ツール — ${localCards.length}枚 / 63×88mm / 300dpi${pageLabel}`, eMAR, eH - 6);

      const suffix = pageCount > 1 ? `-p${page + 1}` : '';
      await downloadCanvasPNG(canvas, `oraka-deck-${deckName}${suffix}-${ts}.png`);

      // ブラウザのダウンロード制限を避けるため少し待機
      if (page < pageCount - 1) await new Promise(r => setTimeout(r, 300));
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'PNG出力'; }
  }
}

// ─── デッキ内カードの枚数を増減 ───────────────
const MAX_DECK_COPIES = 3;

function changeDeckCardCopies(deckCardId, delta) {
  const items = deckItemsByDeck[selectedDeckId] || [];
  const item  = items.find(i => i.deckCardId === deckCardId);
  if (!item) return;

  const newCopies = Math.min(MAX_DECK_COPIES, Math.max(1, (item.copies ?? 1) + delta));
  if (newCopies === item.copies) return;

  // DBへは即送信せず保留。パネルを閉じる/デッキ切替時にまとめて反映する
  item.copies = newCopies;
  pendingCopyChanges.set(deckCardId, newCopies);
  renderDeckPanel();
}

// ─── デッキ名を変更 ───────────────────────────
async function renameDeck() {
  if (!selectedDeckId) { alert('デッキを選択してください'); return; }
  const deck = deckList.find(d => d.id === selectedDeckId);
  if (!deck) return;

  const input = prompt('新しいデッキ名を入力してください', deck.name);
  if (input === null) return;
  const newName = input.trim();
  if (!newName || newName === deck.name) return;

  const { error } = await sb.rpc('rename_deck', {
    p_deck_id:  selectedDeckId,
    p_new_name: newName,
  });
  if (error) { alert(`変更失敗: ${error.message}`); return; }

  deck.name = newName;
  renderDeckSelector();
  showSaveToast(`デッキ名を「${newName}」に変更しました`);
}

// ─── デッキを複製 ─────────────────────────────
async function duplicateDeck() {
  if (!selectedDeckId) { alert('デッキを選択してください'); return; }
  const deck = deckList.find(d => d.id === selectedDeckId);
  if (!deck) return;

  // 保留中の除外・枚数変更を確定してから、いま見えている内容で複製する
  const ok = await flushPendingDeckChanges();
  if (!ok) return;

  const input = prompt('複製後のデッキ名を入力してください', `${deck.name}のコピー`);
  if (input === null) return;
  const newName = input.trim();
  if (!newName) return;

  const { data: newDeckId, error } = await sb.rpc('duplicate_deck', {
    p_deck_id:  selectedDeckId,
    p_new_name: newName,
  });
  if (error) { alert(`複製失敗: ${error.message}`); return; }

  if (newDeckId) selectedDeckId = newDeckId; // 複製先を選択した状態で開き直す
  showSaveToast(`デッキ「${newName}」を作成しました`);
  await openDeckPanel();
}

// ─── カードをデッキから除外 ───────────────────
// DBへは即送信せず保留。パネルを閉じる/デッキ切替時にまとめて反映する
function removeCardFromDeck(deckCardId) {
  pendingCopyChanges.delete(deckCardId);
  pendingRemovals.add(deckCardId);

  const items = deckItemsByDeck[selectedDeckId];
  if (items) {
    const idx = items.findIndex(i => i.deckCardId === deckCardId);
    if (idx !== -1) items.splice(idx, 1);
  }
  renderDeckPanel();
}

// ─── デッキを削除 ─────────────────────────────
async function deleteDeck(deckId) {
  const deck     = deckList.find(d => d.id === deckId);
  const deckName = deckLabel(deck);
  if (!confirm(`デッキ「${deckName}」を削除しますか？\nカード本体はDBから削除されません。`)) return;
  const { error } = await sb.rpc('delete_deck', { p_deck_id: deckId });
  if (error) { alert(`削除失敗: ${error.message}`); return; }
  // カスケード削除されるため、このデッキに対する保留分は破棄する
  if (deckId === selectedDeckId) {
    pendingRemovals.clear();
    pendingCopyChanges.clear();
  }
  // 削除後は先頭デッキに切り替え
  selectedDeckId = null;
  showSaveToast(`デッキ「${deckName}」を削除しました`);
  await openDeckPanel();
}

/* =============================================
   デッキ分析
   ============================================= */
let analysisTab = 'cost';

// 選択中デッキのカードを枚数分展開して返す
function getAnalysisCards() {
  const items = deckItemsByDeck[selectedDeckId] || [];
  return items.flatMap(({ card, copies }) =>
    card ? Array(copies ?? 1).fill(card) : []);
}

function openDeckAnalysis() {
  if (!selectedDeckId) return;
  const cards = getAnalysisCards();
  if (cards.length === 0) { alert('デッキにカードがありません'); return; }

  const deckName = deckLabel(deckList.find(d => d.id === selectedDeckId));
  const nameEl = document.getElementById('analysis-deck-name');
  if (nameEl) nameEl.textContent = `${deckName}（${cards.length}枚）`;

  analysisTab = 'cost';
  document.querySelectorAll('.analysis-tab').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === 'cost'));
  document.getElementById('analysis-panel').style.display = 'flex';
  renderAnalysis();
}

function closeAnalysisPanel() {
  document.getElementById('analysis-panel').style.display = 'none';
}

function handleAnalysisOverlayClick(e) {
  if (e.target === document.getElementById('analysis-panel')) closeAnalysisPanel();
}

function setAnalysisTab(tab, btn) {
  analysisTab = tab;
  document.querySelectorAll('.analysis-tab').forEach(b =>
    b.classList.toggle('active', b === btn));
  renderAnalysis();
}

function renderAnalysis() {
  const body = document.getElementById('analysis-body');
  if (!body) return;
  const cards = getAnalysisCards();

  switch (analysisTab) {
    case 'cost': {
      const costs = cards.map(c => c.cost ?? 0);
      const maxCost = Math.max(...costs);
      const buckets = Array.from({ length: maxCost + 1 }, (_, cost) => ({
        label: String(cost),
        count: costs.filter(v => v === cost).length,
      }));
      body.innerHTML = renderColumnChart(buckets, 'コスト');
      break;
    }
    case 'power': {
      const monsters = cards.filter(c => c.class === 0);
      if (monsters.length === 0) {
        body.innerHTML = '<div class="deck-loading">モンスターがいません</div>';
        break;
      }
      // パワーは値が飛び飛びになりやすいので、実在する値ごとに集計
      const counts = {};
      monsters.forEach(c => { const v = c.atk ?? 0; counts[v] = (counts[v] || 0) + 1; });
      const buckets = Object.keys(counts)
        .map(Number).sort((a, b) => a - b)
        .map(v => ({ label: String(v), count: counts[v] }));
      body.innerHTML = renderColumnChart(buckets, 'パワー');
      break;
    }
    case 'type': {
      const monster = cards.filter(c => c.class === 0).length;
      const magic   = cards.length - monster;
      const pct = n => Math.round(n / cards.length * 100);
      body.innerHTML = `
        <div class="ratio-wrap">
          <div class="ratio-bar">
            ${monster > 0 ? `<div class="ratio-seg ratio-seg-monster" style="flex:${monster}"></div>` : ''}
            ${magic   > 0 ? `<div class="ratio-seg ratio-seg-magic"   style="flex:${magic}; animation-delay:120ms"></div>` : ''}
          </div>
          <div class="ratio-legend">
            <div class="ratio-legend-row" style="animation-delay:250ms">
              <span class="ratio-swatch ratio-seg-monster"></span>
              <span class="ratio-label">モンスター</span>
              <span class="ratio-value">${monster}枚（${pct(monster)}%）</span>
            </div>
            <div class="ratio-legend-row" style="animation-delay:340ms">
              <span class="ratio-swatch ratio-seg-magic"></span>
              <span class="ratio-label">魔法</span>
              <span class="ratio-value">${magic}枚（${pct(magic)}%）</span>
            </div>
          </div>
        </div>`;
      break;
    }
    case 'theme': {
      const counts = {};
      cards.forEach(c => {
        const theme = (c.theme || '').trim() || '（テーマなし）';
        counts[theme] = (counts[theme] || 0) + 1;
      });
      const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      const max  = rows[0][1];
      body.innerHTML = `
        <div class="theme-list">
          ${rows.map(([theme, count], i) => `
            <div class="theme-row" style="animation-delay:${i * 55}ms">
              <span class="theme-name" title="${escapeHtml(theme)}">${escapeHtml(theme)}</span>
              <div class="theme-bar-track">
                <div class="theme-bar"
                     style="width:${count / max * 100}%; animation-delay:${i * 55 + 80}ms"></div>
              </div>
              <span class="theme-count" style="animation-delay:${i * 55 + 320}ms">${count}枚</span>
            </div>`).join('')}
        </div>`;
      break;
    }
  }
}

// ─── 縦棒グラフ（コスト分布・パワー分布共通） ─
function renderColumnChart(buckets, axisLabel) {
  const max = Math.max(...buckets.map(b => b.count), 1);
  return `
    <div class="col-chart">
      <div class="col-chart-plot">
        ${buckets.map((b, i) => `
          <div class="col-chart-col" title="${axisLabel} ${b.label}: ${b.count}枚">
            <div class="col-chart-track">
              <div class="col-chart-bar"
                   style="height:${b.count / max * 100}%; animation-delay:${i * 45}ms">
                ${b.count > 0
                  ? `<span class="col-chart-count" style="animation-delay:${i * 45 + 280}ms">${b.count}</span>`
                  : ''}
              </div>
            </div>
            <span class="col-chart-label">${b.label}</span>
          </div>`).join('')}
      </div>
      <div class="col-chart-axis">${axisLabel} →</div>
    </div>`;
}

/* =============================================
   デッキシミュレート
   ============================================= */
const SIM_HAND_CARD_WIDTH  = 150;   // 手札カードの描画幅（px）
const SIM_OPEN_DELAY_MS    = 500;   // パネル表示→デッキ展開までの間
const SIM_BACK_STAGGER_MS  = 25;    // 裏面カード1枚ごとの表示遅延
const SIM_BACK_ANIM_MS     = 300;   // 裏面カードの出現アニメーション時間

let simFullDeck  = [];   // 選択中デッキのカード（神獣を除く・枚数分展開済み）
let simRemaining = [];   // ドロー後の山札の残り（追加ドロー用）
let simTimers    = [];

function clearSimTimers() {
  simTimers.forEach(t => clearTimeout(t));
  simTimers = [];
}

// デッキが並び終わるまでの時間（最後の1枚のアニメ完了まで）
function simDeckLineupMs(count) {
  return count * SIM_BACK_STAGGER_MS + SIM_BACK_ANIM_MS;
}

// ─── シミュレートパネルを開く ─────────────────
function openDeckSimulator() {
  if (!selectedDeckId) return;
  const items = deckItemsByDeck[selectedDeckId] || [];
  const expanded = items.flatMap(({ card, copies }) =>
    card ? Array(copies ?? 1).fill(card) : []);
  if (expanded.length === 0) { alert('デッキにカードがありません'); return; }

  // 神獣はランダムドローの対象外。右側に最初から表示する
  simRemaining     = [];
  simFullDeck      = expanded.filter(c => !c.anima_flg);
  const animaCards = expanded.filter(c =>  c.anima_flg);

  const deckName = deckLabel(deckList.find(d => d.id === selectedDeckId));
  const nameEl = document.getElementById('sim-deck-name');
  if (nameEl) nameEl.textContent = `${deckName}（${simFullDeck.length}枚 + 神獣${animaCards.length}枚）`;

  const countEl = document.getElementById('sim-draw-count');
  if (countEl) countEl.value = '5';
  document.getElementById('sim-deck-row').innerHTML = '';
  document.getElementById('sim-hand').innerHTML = '';

  const animaPane = document.getElementById('sim-anima-pane');
  if (animaPane) animaPane.style.display = animaCards.length > 0 ? 'flex' : 'none';
  renderSimCards(document.getElementById('sim-anima'), animaCards);

  document.getElementById('sim-panel').style.display = 'flex';

  clearSimTimers();
  // 表示 0.5 秒後にデッキがずらっと並ぶ → 並び終わったら 5 枚ドロー
  simTimers.push(setTimeout(() => {
    renderSimDeckRow(simFullDeck.length);
    simTimers.push(setTimeout(() => simDraw(5), simDeckLineupMs(simFullDeck.length)));
  }, SIM_OPEN_DELAY_MS));
}

function closeSimPanel() {
  clearSimTimers();
  document.getElementById('sim-panel').style.display = 'none';
}

function handleSimOverlayClick(e) {
  if (e.target === document.getElementById('sim-panel')) closeSimPanel();
}

// ─── 伏せたデッキをずらっと並べる ─────────────
function renderSimDeckRow(count) {
  const row = document.getElementById('sim-deck-row');
  if (!row) return;
  row.innerHTML = Array.from({ length: count }, (_, i) =>
    `<div class="sim-card-back" style="animation-delay:${i * 25}ms"></div>`
  ).join('');
}

// ─── 引き直す（表示中のカードはデッキに戻す） ─
function simRedraw() {
  const raw = (document.getElementById('sim-draw-count')?.value || '').trim();
  const n = parseInt(raw, 10);
  if (!raw || !Number.isInteger(n) || n < 1) {
    alert('枚数は1以上の整数で指定してください');
    return;
  }
  if (n > simFullDeck.length) {
    alert(`デッキは${simFullDeck.length}枚（神獣を除く）です。それ以下の枚数を指定してください`);
    return;
  }
  clearSimTimers();
  // いったん手札をデッキに戻し、並び終わったタイミングでドロー
  simRemaining = [];
  document.getElementById('sim-hand').innerHTML = '';
  renderSimDeckRow(simFullDeck.length);
  simTimers.push(setTimeout(() => simDraw(n), simDeckLineupMs(simFullDeck.length)));
}

// ─── デッキから n 枚引いて表示 ────────────────
function simDraw(n) {
  n = Math.min(n, simFullDeck.length);
  // Fisher–Yates シャッフルして先頭 n 枚をドロー
  const deck = [...simFullDeck];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  simRemaining = deck.slice(n);
  renderSimDeckRow(simRemaining.length);
  renderSimCards(document.getElementById('sim-hand'), deck.slice(0, n));
}

// ─── 山札から1枚追加ドロー ────────────────────
function simDrawOne() {
  if (simRemaining.length === 0) { alert('山札が残っていません'); return; }
  const card = simRemaining.shift();
  // 山札の一番上を1枚抜く（並べ直さず端から取る）
  document.getElementById('sim-deck-row')?.lastElementChild?.remove();
  appendSimCard(document.getElementById('sim-hand'), card, 0);
}

// ─── カードを表向きで並べて描画（手札・神獣共通） ─
function renderSimCards(wrap, cards) {
  if (!wrap) return;
  wrap.innerHTML = '';
  cards.forEach((dbCard, idx) => appendSimCard(wrap, dbCard, idx));
}

function appendSimCard(wrap, dbCard, idx) {
  if (!wrap) return;
  const W = SIM_HAND_CARD_WIDTH;
  const H = Math.round(W * CH / CW);
  const scale = W / CW;

  // 裏面から表面へめくれるフリップ構造
  const flip = document.createElement('div');
  flip.className = 'sim-flip';
  flip.style.width  = W + 'px';
  flip.style.height = H + 'px';

  const inner = document.createElement('div');
  inner.className = 'sim-flip-inner';
  inner.style.animationDelay = `${idx * 90}ms`;

  const back = document.createElement('div');
  back.className = 'sim-flip-face sim-flip-back';

  const front = document.createElement('div');
  front.className = 'sim-flip-face sim-flip-front';

  const canvas  = document.createElement('canvas');
  canvas.width  = W;
  canvas.height = H;
  canvas.className = 'sim-hand-card';

  front.appendChild(canvas);
  inner.appendChild(back);
  inner.appendChild(front);
  flip.appendChild(inner);
  wrap.appendChild(flip);

  const card = dbCardToLocal(dbCard);
  if (dbCard.image_path && deckPreviewImgCache[dbCard.image_path]) {
    card._image = deckPreviewImgCache[dbCard.image_path];
  }
  drawPreviewCard(canvas, card, scale);

  // 画像未キャッシュなら非同期ロード後に再描画
  if (dbCard.image_path && !deckPreviewImgCache[dbCard.image_path]) {
    loadCardImageFromStorage(dbCard.image_path).then(img => {
      if (!img) return;
      deckPreviewImgCache[dbCard.image_path] = img;
      if (canvas.isConnected) {
        card._image = img;
        drawPreviewCard(canvas, card, scale);
      }
    });
  }
}

// ─── Esc で閉じる ─────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const analysis = document.getElementById('analysis-panel');
  if (analysis?.style.display !== 'none') { closeAnalysisPanel(); return; }
  const sim = document.getElementById('sim-panel');
  if (sim?.style.display !== 'none') { closeSimPanel(); return; }
  const dialog = document.getElementById('deck-dialog');
  if (dialog?.style.display !== 'none') { closeDeckDialog(); return; }
  const panel = document.getElementById('deck-panel');
  if (panel?.style.display !== 'none') closeDeckPanel();
});
