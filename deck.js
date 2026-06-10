/* =============================================
   デッキ管理
   ─────────────────────────────────────────────
   Supabase に以下のテーブルを事前作成してください:

   create table r_deck (
     id         uuid primary key default gen_random_uuid(),
     user_id    text not null,
     name       text not null,
     created_at timestamptz default now()
   );

   create table r_deck_card (
     id       uuid primary key default gen_random_uuid(),
     deck_id  uuid references r_deck(id) on delete cascade,
     card_id  uuid references r_card(id) on delete cascade,
     added_at timestamptz default now(),
     unique(deck_id, card_id)
   );
   ============================================= */

// DECK_TABLE / DECK_CARD_TABLE は config.js で定義

let deckList            = [];
let pendingDeckCardId   = null;
let pendingDeckCopies   = 1;
let selectedDeckId      = null;
let deckSort            = { col: 'name', dir: 'asc' };
let deckFilter          = { name: '', type: 'all' };
let deckItemsByDeck     = {};
let deckPreviewImgCache = {};
let hoveredDeckCardId   = null;

// ─── デッキパネルを開く ───────────────────────
async function openDeckPanel() {
  const panel = document.getElementById('deck-panel');
  panel.style.display = 'flex';
  hoveredDeckCardId = null;

  deckFilter = { name: '', type: 'all' };
  const nameEl = document.getElementById('deck-filter-name');
  if (nameEl) nameEl.value = '';
  document.querySelectorAll('.deck-filter-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.type === 'all')
  );
  hideDeckPreview();

  document.getElementById('deck-panel-body').innerHTML =
    '<div class="deck-loading">読み込み中...</div>';

  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;

  const { data: decks, error: deckErr } = await sb
    .from(DECK_TABLE)
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (deckErr) {
    document.getElementById('deck-panel-body').innerHTML =
      `<div class="deck-loading" style="color:#c0392b">取得失敗: ${deckErr.message}</div>`;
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

  // 全デッキのカード行を一括取得
  const deckIds = deckList.map(d => d.id);
  const { data: deckCardRows } = await sb
    .from(DECK_CARD_TABLE)
    .select('*')
    .in('deck_id', deckIds);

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

// ─── デッキセレクタを更新 ─────────────────────
function renderDeckSelector() {
  const select = document.getElementById('deck-selector');
  if (!select) return;
  select.innerHTML = deckList.length === 0
    ? '<option value="">（デッキなし）</option>'
    : deckList.map(d =>
        `<option value="${d.id}">${escapeHtml(d.name)}</option>`
      ).join('');
  if (selectedDeckId) select.value = selectedDeckId;
}

function onDeckSelectorChange() {
  selectedDeckId = document.getElementById('deck-selector')?.value || null;
  hoveredDeckCardId = null;
  hideDeckPreview();
  renderDeckPanel();
}

// ─── デッキパネルを閉じる ─────────────────────
function closeDeckPanel() {
  document.getElementById('deck-panel').style.display = 'none';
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

// ─── ソート ───────────────────────────────────
function sortDeckBy(col) {
  deckSort.dir = deckSort.col === col && deckSort.dir === 'asc' ? 'desc' : 'asc';
  deckSort.col = col;
  renderDeckPanel();
}

function deckSortIndicator(col) {
  if (deckSort.col !== col) return '<span class="sort-icon">⇅</span>';
  return deckSort.dir === 'asc'
    ? '<span class="sort-icon active">▲</span>'
    : '<span class="sort-icon active">▼</span>';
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

  const { col, dir } = deckSort;
  const allItems = deckItemsByDeck[deck.id] || [];

  // フィルター
  const filtered = allItems.filter(({ card }) => {
    if (!card) return false;
    if (deckFilter.type === 'monster' && card.class !== 0) return false;
    if (deckFilter.type === 'magic'   && card.class !== 1) return false;
    if (deckFilter.name && !(card.name || '').toLowerCase().includes(deckFilter.name)) return false;
    return true;
  });

  // ソート
  const sorted = [...filtered].sort((a, b) => {
    let va = a.card?.[col] ?? null;
    let vb = b.card?.[col] ?? null;
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    const cmp = typeof va === 'string' && typeof vb === 'string'
      ? va.localeCompare(vb, 'ja')
      : (va < vb ? -1 : va > vb ? 1 : 0);
    return dir === 'asc' ? cmp : -cmp;
  });

  const total   = allItems.reduce((s, i) => s + (i.copies ?? 1), 0);
  const shown   = sorted.reduce((s, i) => s + (i.copies ?? 1), 0);
  const countLabel = shown < total ? `${shown} / ${total}枚` : `${total}枚`;
  const nameEsc = escapeHtml(deck.name).replace(/'/g, "\\'");

  const colDefs = [
    { key: 'class', label: '種別',    width: '44px' },
    { key: 'name',  label: 'カード名'                },
    { key: 'cost',  label: 'コスト',  width: '52px' },
    { key: 'race',  label: 'テーマ',  width: '72px' },
    { key: 'atk',   label: 'パワー',  width: '52px' },
    { noSort: true,  label: '攻撃方向', width: '68px' },
    { noSort: true,  label: '神獣',    width: '48px' },
  ];
  const headerHtml = colDefs.map(c => c.noSort
    ? `<th class="db-th" ${c.width ? `style="width:${c.width}"` : ''}>${c.label}</th>`
    : `<th class="db-th sortable" ${c.width ? `style="width:${c.width}"` : ''}
           onclick="sortDeckBy('${c.key}')">
         ${c.label}${deckSortIndicator(c.key)}
       </th>`
  ).join('') +
    '<th class="db-th db-td-center" style="width:48px">枚数</th>' +
    '<th class="db-th" style="width:52px">操作</th>';

  const dash = '<span style="color:var(--text-muted)">—</span>';
  const rows = sorted.map(({ deckCardId, card, copies }) => {
    const isMonster = card.class === 0;
    const dirCell   = isMonster
      ? ['左','前','右'].map((label, i) => {
          const on = [card.atk_left, card.atk_front, card.atk_right][i];
          return `<span style="color:${on ? '#c88050' : 'var(--text-muted)'}">${label}</span>`;
        }).join('')
      : dash;
    return `
      <tr class="db-row" onmouseenter="onDeckRowHover('${card.id}','${card.image_path || ''}')">
        <td class="db-td db-td-center">
          <span class="chip-type ${isMonster ? 'monster' : 'magic'}">${isMonster ? 'M' : 'S'}</span>
        </td>
        <td class="db-td db-td-name">${escapeHtml(card.name || '名称未設定')}</td>
        <td class="db-td db-td-center">${card.cost ?? '—'}</td>
        <td class="db-td">${escapeHtml(card.race || '—')}</td>
        <td class="db-td db-td-center">${isMonster ? (card.atk ?? 0) : dash}</td>
        <td class="db-td db-td-center">${dirCell}</td>
        <td class="db-td db-td-center">
          <input type="checkbox" class="anima-checkbox-panel" ${card.anima_flg ? 'checked' : ''} disabled>
        </td>
        <td class="db-td db-td-center">${copies ?? 1}</td>
        <td class="db-td db-td-op">
          <button class="btn-db-delete" onclick="removeCardFromDeck('${deckCardId}')">除外</button>
        </td>
      </tr>`;
  }).join('');

  body.innerHTML = `
    <div class="deck-section-header">
      <span class="deck-count">${countLabel}</span>
      <button id="btn-deck-export" class="btn-deck-export" onclick="exportDeckPNG()">PNG出力</button>
      <button class="btn-deck-delete" onclick="deleteDeck('${deck.id}','${nameEsc}')">デッキ削除</button>
    </div>
    ${sorted.length > 0
      ? `<table class="db-table">
           <thead><tr>${headerHtml}</tr></thead>
           <tbody>${rows}</tbody>
         </table>`
      : '<div class="deck-loading">該当するカードがありません</div>'}`;

  // 列幅リサイズを適用
  const table = body.querySelector('.db-table');
  makeTableResizable(table, 'oraka-col-widths-deck');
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

  const { data: { user } } = await sb.auth.getUser();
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

  const { data: { user } } = await sb.auth.getUser();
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
    const EX   = 2;
    const eW   = A4W * EX, eH   = A4H * EX;
    const eCW  = CW  * EX, eCH  = CH  * EX;
    const eMAR = MAR * EX, eGAP = GAP * EX;

    const canvas    = document.getElementById('render-canvas');
    canvas.width    = eW;
    canvas.height   = eH;
    const deckName  = deckList.find(d => d.id === selectedDeckId)?.name || 'deck';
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
      const a = document.createElement('a');
      a.download = `oraka-deck-${deckName}${suffix}-${ts}.png`;
      a.href     = canvas.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      // ブラウザのダウンロード制限を避けるため少し待機
      if (page < pageCount - 1) await new Promise(r => setTimeout(r, 300));
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'PNG出力'; }
  }
}

// ─── カードをデッキから除外 ───────────────────
async function removeCardFromDeck(deckCardId) {
  const { error } = await sb.from(DECK_CARD_TABLE).delete().eq('id', deckCardId);
  if (error) { alert(`除外失敗: ${error.message}`); return; }
  await openDeckPanel();
}

// ─── デッキを削除 ─────────────────────────────
async function deleteDeck(deckId, deckName) {
  if (!confirm(`デッキ「${deckName}」を削除しますか？\nカード本体はDBから削除されません。`)) return;
  const { error } = await sb.from(DECK_TABLE).delete().eq('id', deckId);
  if (error) { alert(`削除失敗: ${error.message}`); return; }
  // 削除後は先頭デッキに切り替え
  selectedDeckId = null;
  showSaveToast(`デッキ「${deckName}」を削除しました`);
  await openDeckPanel();
}

// ─── Esc で閉じる ─────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const dialog = document.getElementById('deck-dialog');
  if (dialog?.style.display !== 'none') { closeDeckDialog(); return; }
  const panel = document.getElementById('deck-panel');
  if (panel?.style.display !== 'none') closeDeckPanel();
});
