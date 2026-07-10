/* =============================================
   DB参照パネル
   ============================================= */

let dbCards          = [];
let panelSort        = { col: 'created_at', dir: 'desc' };
let panelFilter      = { name: '', type: 'all', anima: false };
let hoveredDbCardId  = null;
const previewImgCache = {};

// 一覧の表示形式（'table' | 'gallery'）。前回の選択を復元する
let panelView = 'table';
try { panelView = localStorage.getItem('oraka-panel-view') || 'table'; } catch {}

function setPanelView(view, btn) {
  panelView = view;
  try { localStorage.setItem('oraka-panel-view', view); } catch {}
  syncPanelViewButtons();
  renderDBPanel();
}

function syncPanelViewButtons() {
  document.querySelectorAll('.view-toggle-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.view === panelView)
  );
}

// ─── パネルを開く ─────────────────────────────
async function openDBPanel() {
  const panel = document.getElementById('db-panel');
  panel.style.display = 'flex';
  hoveredDbCardId = null;

  // フィルターをリセット
  panelFilter = { name: '', type: 'all', anima: false };
  const nameEl  = document.getElementById('db-filter-name');
  const animaEl = document.getElementById('db-filter-anima');
  if (nameEl)  nameEl.value   = '';
  if (animaEl) animaEl.checked = false;
  document.querySelectorAll('.db-filter-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.type === 'all')
  );
  const canvas = document.getElementById('db-preview-canvas');
  if (canvas) canvas.style.display = 'none';
  const hint = document.getElementById('db-preview-hint');
  if (hint) hint.style.display = 'block';
  const loadingCols = window.isAdmin ? 10 : 9;
  document.getElementById('db-list-body').innerHTML =
    `<tr><td colspan="${loadingCols}" class="db-loading">読み込み中...</td></tr>`;

  const { data, error } = await sb.from(TABLE).select('*');
  if (error) {
    document.getElementById('db-list-body').innerHTML =
      `<tr><td colspan="${loadingCols}" class="db-loading" style="color:#c0392b">取得失敗: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }
  dbCards = data || [];
  renderDBPanel();
}

// ─── パネルを閉じる ───────────────────────────
function closeDBPanel() {
  document.getElementById('db-panel').style.display = 'none';
}

// ─── カード一覧 ⇄ デッキ一覧のタブ切り替え ────
async function switchPanelTab(target) {
  if (target === 'deck') {
    closeDBPanel();
    openDeckPanel();
  } else {
    const closed = await closeDeckPanel();
    if (!closed) return; // 保存失敗時はデッキタブに留まる
    openDBPanel();
  }
}

// ─── ソート列を切り替え ───────────────────────
function sortDBBy(col) {
  if (panelSort.col === col) {
    panelSort.dir = panelSort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    panelSort.col = col;
    panelSort.dir = col === 'created_at' ? 'desc' : 'asc';
  }
  renderDBPanel();
}

// ─── ソート済み配列を返す ─────────────────────
function getSortedDBCards() {
  const { col, dir } = panelSort;
  return [...dbCards].sort((a, b) => {
    let va = a[col] ?? null, vb = b[col] ?? null;
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    let cmp;
    if (typeof va === 'string' && typeof vb === 'string') {
      cmp = va.localeCompare(vb, 'ja');
    } else {
      cmp = va < vb ? -1 : va > vb ? 1 : 0;
    }
    return dir === 'asc' ? cmp : -cmp;
  });
}

// ─── フィルター適用 ───────────────────────────
function getFilteredCards() {
  const { name, type, anima } = panelFilter;
  return getSortedDBCards().filter(card => {
    if (type === 'monster' && card.class !== 0) return false;
    if (type === 'magic'   && card.class !== 1) return false;
    if (anima && !card.anima_flg)               return false;
    if (name  && !(card.name || '').toLowerCase().includes(name)) return false;
    return true;
  });
}

function applyPanelFilter() {
  panelFilter.name  = (document.getElementById('db-filter-name')?.value  || '').trim().toLowerCase();
  panelFilter.anima =  document.getElementById('db-filter-anima')?.checked ?? false;
  renderDBPanel();
}

function setPanelTypeFilter(type, btn) {
  panelFilter.type = type;
  document.querySelectorAll('.db-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderDBPanel();
}

// ─── パネルを描画 ─────────────────────────────
function renderDBPanel() {
  const sorted = getFilteredCards();
  document.getElementById('db-panel-count').textContent = `${sorted.length}枚`;
  syncPanelViewButtons();

  // 表示形式に応じてテーブル / ギャラリーを切り替え
  const tableEl   = document.getElementById('db-list-head')?.closest('table');
  const galleryEl = document.getElementById('db-gallery');
  if (panelView === 'gallery') {
    if (tableEl)   tableEl.style.display   = 'none';
    if (galleryEl) galleryEl.style.display = 'grid';
    renderDBGallery(sorted, galleryEl);
    return;
  }
  if (tableEl)   tableEl.style.display   = '';
  if (galleryEl) galleryEl.style.display = 'none';

  const colDefs = [
    { key: 'class',      label: '種別',   width: '44px'  },
    { key: 'name',       label: 'カード名'               },
    { key: 'cost',       label: 'コスト', width: '52px'  },
    { key: 'race',       label: 'テーマ', width: '72px'  },
    { key: 'atk',        label: 'パワー', width: '52px'  },
    { key: 'atk_front',  label: '攻撃方向', width: '68px', noSort: true },
    { key: 'anima_flg',  label: '神獣',   width: '48px', noSort: true },
    { key: 'created_at', label: '登録日', width: '68px'  },
  ];
  if (window.isAdmin) {
    colDefs.push({ key: 'user_email', label: '登録者', width: '130px', noSort: true });
  }
  const totalCols = colDefs.length + 1; // +1 for 操作列

  // ヘッダー
  document.getElementById('db-list-head').innerHTML = `
    <tr>
      ${colDefs.map(c => `
        <th class="db-th${c.noSort ? '' : ' sortable'}"
            ${c.width ? `style="width:${c.width}"` : ''}
            ${c.noSort ? '' : `onclick="sortDBBy('${c.key}')"`}>
          ${c.label}${c.noSort ? '' : sortIndicator(c.key)}
        </th>`).join('')}
      <th class="db-th">操作</th>
    </tr>`;

  // ボディ
  if (sorted.length === 0) {
    document.getElementById('db-list-body').innerHTML =
      `<tr><td colspan="${totalCols}" class="db-loading">登録済みカードがありません</td></tr>`;
    return;
  }

  document.getElementById('db-list-body').innerHTML = sorted.map((card, i) => {
    const isMonster  = card.class === 0;
    const typeLabel  = isMonster ? 'M' : 'S';
    const typeClass  = isMonster ? 'monster' : 'magic';
    const dash       = '<span style="color:var(--text-muted)">—</span>';
    const atkCell    = isMonster ? (card.atk ?? '0') : dash;
    const dirCell    = isMonster
      ? ['左','前','右'].map((label, i) => {
          const on = [card.atk_left, card.atk_front, card.atk_right][i];
          return `<span style="color:${on ? '#2563eb' : 'var(--text-muted)'}">${label}</span>`;
        }).join('')
      : dash;
    const dateStr    = card.created_at
      ? new Date(card.created_at).toLocaleDateString('ja-JP', { month:'2-digit', day:'2-digit' })
      : '—';

    return `
      <tr class="db-row" style="animation-delay:${Math.min(i, 15) * 22}ms"
          onmouseenter="onRowHover('${card.id}')">
        <td class="db-td db-td-center">
          <span class="chip-type ${typeClass}">${typeLabel}</span>
        </td>
        <td class="db-td db-td-name">${escapeHtml(card.name || '名称未設定')}</td>
        <td class="db-td db-td-center">${card.cost ?? '—'}</td>
        <td class="db-td">${escapeHtml(card.race || '—')}</td>
        <td class="db-td db-td-center">${atkCell}</td>
        <td class="db-td db-td-center">${dirCell}</td>
        <td class="db-td db-td-center">
          <input type="checkbox" class="anima-checkbox-panel" ${card.anima_flg ? 'checked' : ''} disabled>
        </td>
        <td class="db-td db-td-center">${dateStr}</td>
        ${window.isAdmin ? `<td class="db-td db-td-owner" title="${escapeHtml(card.user_email || card.user_id || '')}">
          ${escapeHtml((card.user_email || card.user_id || '').split('@')[0])}
        </td>` : ''}
        <td class="db-td db-td-op">
          <div class="db-op-wrap">
            <select id="copies-${card.id}" class="db-copies-select">
              <option value="1">1枚</option>
              <option value="2">2枚</option>
              <option value="3">3枚</option>
            </select>
            <button class="btn-db-copy"   onclick="copyCardToSheet('${card.id}')">追加</button>
            <button class="btn-deck-add"  onclick="openAddToDeckDialog('${card.id}', parseInt(document.getElementById('copies-${card.id}').value)||1)">デッキへ</button>
            <button class="btn-db-delete" onclick="deleteCardFromDB('${card.id}')">削除</button>
          </div>
        </td>
      </tr>`;
  }).join('');

  // 列幅リサイズを適用
  const table = document.getElementById('db-list-head')?.closest('table');
  makeTableResizable(table, 'oraka-col-widths-db');
}

// ─── ギャラリー表示（カード画像のグリッド + 3Dチルト） ──
const GALLERY_CARD_W = 170;

function renderDBGallery(cards, wrap) {
  if (!wrap) return;
  wrap.innerHTML = '';

  if (cards.length === 0) {
    wrap.innerHTML = '<div class="db-loading" style="grid-column:1/-1">登録済みカードがありません</div>';
    return;
  }

  const W = GALLERY_CARD_W;
  const H = Math.round(W * CH / CW);
  const scale = W / CW;

  cards.forEach((dbCard, idx) => {
    const item = document.createElement('div');
    item.className = 'gallery-card';
    item.style.animationDelay = `${Math.min(idx, 20) * 25}ms`;

    const canvas  = document.createElement('canvas');
    canvas.width  = W;
    canvas.height = H;
    item.appendChild(canvas);

    const bar = document.createElement('div');
    bar.className = 'gallery-actions';
    bar.innerHTML = `
      <button class="btn-db-copy"  onclick="copyCardToSheet('${dbCard.id}')">追加</button>
      <button class="btn-deck-add" onclick="openAddToDeckDialog('${dbCard.id}', 1)">デッキへ</button>`;
    item.appendChild(bar);
    wrap.appendChild(item);

    const card = dbCardToLocal(dbCard);
    if (dbCard.image_path && previewImgCache[dbCard.image_path]) {
      card._image = previewImgCache[dbCard.image_path];
    }
    drawPreviewCard(canvas, card, scale);

    if (dbCard.image_path && !previewImgCache[dbCard.image_path]) {
      loadCardImageFromStorage(dbCard.image_path).then(img => {
        if (!img) return;
        previewImgCache[dbCard.image_path] = img;
        if (canvas.isConnected) {
          card._image = img;
          drawPreviewCard(canvas, card, scale);
        }
      });
    }

    // ホバーで右側の大プレビューを更新 + マウス位置に追従して傾ける
    item.addEventListener('mouseenter', () => onRowHover(dbCard.id));
    item.addEventListener('mousemove', e => {
      const r  = item.getBoundingClientRect();
      const rx = ((e.clientY - r.top)  / r.height - 0.5) * -14;
      const ry = ((e.clientX - r.left) / r.width  - 0.5) *  14;
      canvas.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) scale(1.05)`;
    });
    item.addEventListener('mouseleave', () => { canvas.style.transform = ''; });
  });
}

// ─── 列幅リサイズ（DB・デッキパネル共通） ─────
function makeTableResizable(tableEl, storageKey) {
  if (!tableEl) return;
  const headers = Array.from(tableEl.querySelectorAll('thead th'));
  if (headers.length === 0) return;

  // 保存済み幅を復元 or 現在の幅を確定（壊れたデータは無視）
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch {}
  if (!Array.isArray(saved) || saved.length !== headers.length) saved = null;

  // 列幅は JS 側の配列で一元管理する（Excel方式）。
  // DOM の offsetWidth を読み戻すと、テーブル幅確定前の
  // 再配分された値を拾って他列が連動してしまうため。
  const widths = headers.map((th, i) => {
    const w = saved?.[i];
    return (typeof w === 'number' && w >= 36) ? w : th.offsetWidth;
  });

  const applyWidths = () => {
    headers.forEach((th, i) => { th.style.width = widths[i] + 'px'; });
    // テーブル幅 = 列幅の合計。1列を広げてもテーブル全体が
    // 伸びるだけで、他列の幅は固定されたまま動かない。
    tableEl.style.width = widths.reduce((s, w) => s + w, 0) + 'px';
  };
  tableEl.style.tableLayout = 'fixed';
  tableEl.style.minWidth    = '0';
  applyWidths();

  headers.forEach((th, i) => {
    // 既存ハンドルを除去して再追加
    th.querySelector('.col-resize-handle')?.remove();
    const handle = document.createElement('div');
    handle.className = 'col-resize-handle';
    th.appendChild(handle);

    let startX, startW;
    handle.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      startX = e.pageX;
      startW = widths[i];
      handle.classList.add('dragging');
      document.body.style.cursor    = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = e => {
        widths[i] = Math.max(36, startW + e.pageX - startX);
        applyWidths();
      };
      const onUp = () => {
        handle.classList.remove('dragging');
        document.body.style.cursor    = '';
        document.body.style.userSelect = '';
        try {
          localStorage.setItem(storageKey, JSON.stringify(widths));
        } catch {}
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup',   onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup',   onUp);
    });
  });
}

// ─── ソートインジケーター ─────────────────────
function sortIndicator(col) {
  if (panelSort.col !== col) return '<span class="sort-icon">⇅</span>';
  return panelSort.dir === 'asc'
    ? '<span class="sort-icon active">▲</span>'
    : '<span class="sort-icon active">▼</span>';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

// ─── ホバー時のプレビュー描画 ─────────────────
function onRowHover(dbCardId) {
  if (hoveredDbCardId === dbCardId) return;
  hoveredDbCardId = dbCardId;
  renderPreview(dbCardId);
}

function dbCardToLocal(dbCard) {
  return {
    type:    dbCard.class === 0 ? 'monster' : 'magic',
    name:    dbCard.name   || '名称未設定',
    cost:    dbCard.cost   ?? 0,
    effect:  dbCard.skill1 || '',
    effect2: dbCard.skill2 || '',
    flavor:  dbCard.flavor || '',
    race:    dbCard.race   || '',
    atk:      dbCard.atk       ?? 0,
    atkDirs:  [dbCard.atk_left ?? false, dbCard.atk_front ?? false, dbCard.atk_right ?? false],
    animaFlg: dbCard.anima_flg ?? false,
    _image:   null,
  };
}

async function renderPreview(dbCardId) {
  const canvas = document.getElementById('db-preview-canvas');
  if (!canvas) return;

  const dbCard = dbCards.find(c => c.id === dbCardId);
  if (!dbCard) return;

  const PREV_W = PREVIEW_WIDTH;
  const PREV_H = Math.round(PREV_W * CH / CW);
  canvas.width  = PREV_W;
  canvas.height = PREV_H;
  canvas.style.display = 'block';
  document.getElementById('db-preview-hint').style.display = 'none';

  const card  = dbCardToLocal(dbCard);
  const scale = PREV_W / CW;

  // キャッシュ済み画像があればすぐ描画
  if (dbCard.image_path && previewImgCache[dbCard.image_path]) {
    card._image = previewImgCache[dbCard.image_path];
  }
  drawPreviewCard(canvas, card, scale);

  // 画像未キャッシュなら非同期で読み込んで再描画
  if (dbCard.image_path && !previewImgCache[dbCard.image_path]) {
    const img = await loadCardImageFromStorage(dbCard.image_path);
    if (img) {
      previewImgCache[dbCard.image_path] = img;
      if (hoveredDbCardId === dbCardId) {
        card._image = img;
        drawPreviewCard(canvas, card, scale);
      }
    }
  }
}

function drawPreviewCard(canvas, card, scale) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(scale, scale);
  if (card.type === 'monster') {
    drawMonsterCard(ctx, card, 0, 0);
  } else {
    drawMagicCard(ctx, card, 0, 0);
  }
  ctx.restore();
}

// ─── DBカードをシートにコピー ─────────────────
async function copyCardToSheet(dbCardId) {
  const dbCard = dbCards.find(c => c.id === dbCardId);
  if (!dbCard) return;

  const copiesInput = document.getElementById(`copies-${dbCardId}`);
  const copies = Math.min(3, Math.max(1, parseInt(copiesInput?.value) || 1));

  const total   = cards.reduce((s, c) => s + c.copies, 0);
  const allowed = Math.min(copies, MAX - total);
  if (allowed <= 0) {
    alert(`シートが満杯です（最大 ${MAX} 枚）`);
    return;
  }

  const card = {
    type:       dbCard.class === 0 ? 'monster' : 'magic',
    name:       dbCard.name   || '名称未設定',
    cost:       dbCard.cost   ?? 0,
    effect:     dbCard.skill1 || '',
    effect2:    dbCard.skill2 || '',
    flavor:     dbCard.flavor || '',
    race:       dbCard.race      || '',
    atk:        dbCard.atk       ?? 0,
    atkDirs:    [dbCard.atk_left ?? false, dbCard.atk_front ?? false, dbCard.atk_right ?? false],
    animaFlg:   dbCard.anima_flg ?? false,
    copies:     allowed,
    imageData:  null,
    _image:     null,
    _dbId:      dbCard.id,
    _imagePath: dbCard.image_path || null,
    _saved:     true,
  };

  cards.push(card);
  updateChips();
  renderSheet();
  closeDBPanel();
  showSaveToast(`「${card.name}」を${allowed}枚シートに追加しました`);

  // 画像を非同期で読み込んでから再描画
  if (dbCard.image_path) {
    const img = await loadCardImageFromStorage(dbCard.image_path);
    if (img) {
      card._image = img;
      renderSheet();
    }
  }
}

// ─── Storageから画像を読み込む ────────────────
async function loadCardImageFromStorage(imagePath) {
  try {
    const { data, error } = await sb.storage
      .from(BUCKET)
      .createSignedUrl(imagePath, 3600);
    if (error || !data) return null;
    return new Promise(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload  = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = data.signedUrl;
    });
  } catch {
    return null;
  }
}

// ─── DBレコードを削除（画像も含む） ──────────
async function deleteCardFromDB(dbCardId) {
  const dbCard = dbCards.find(c => c.id === dbCardId);
  if (!dbCard) return;

  if (!confirm(`「${dbCard.name || '名称未設定'}」を削除しますか？\nこの操作は取り消せません。`)) return;

  const { error } = await sb.from(TABLE).delete().eq('id', dbCardId);
  if (error) {
    alert(`削除失敗: ${error.message}`);
    return;
  }

  // DBレコード削除後、他レコードが同じ画像パスを参照していなければストレージも削除
  if (dbCard.image_path) {
    const { data: refs } = await sb
      .from(TABLE)
      .select('id')
      .eq('image_path', dbCard.image_path);
    if (!refs || refs.length === 0) {
      await sb.storage.from(BUCKET).remove([dbCard.image_path]);
    }
  }

  dbCards = dbCards.filter(c => c.id !== dbCardId);
  delete previewImgCache[dbCard.image_path];
  renderDBPanel();
  showSaveToast(`「${dbCard.name || '名称未設定'}」を削除しました`);
}

// ─── オーバーレイ背景クリックで閉じる ────────
function handlePanelOverlayClick(e) {
  if (e.target === document.getElementById('db-panel')) closeDBPanel();
}

// ─── Escキーでパネルを閉じる ──────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const panel = document.getElementById('db-panel');
    if (panel?.style.display !== 'none') closeDBPanel();
  }
});
