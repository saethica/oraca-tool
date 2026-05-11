/* =============================================
   DB参照パネル
   ============================================= */

let dbCards    = [];
let panelSort  = { col: 'created_at', dir: 'desc' };

// ─── パネルを開く ─────────────────────────────
async function openDBPanel() {
  const panel = document.getElementById('db-panel');
  panel.style.display = 'flex';
  document.getElementById('db-list-body').innerHTML =
    '<tr><td colspan="10" class="db-loading">読み込み中...</td></tr>';

  const { data, error } = await sb.from(TABLE).select('*');
  if (error) {
    document.getElementById('db-list-body').innerHTML =
      `<tr><td colspan="9" class="db-loading" style="color:#c0392b">取得失敗: ${error.message}</td></tr>`;
    return;
  }
  dbCards = data || [];
  renderDBPanel();
}

// ─── パネルを閉じる ───────────────────────────
function closeDBPanel() {
  document.getElementById('db-panel').style.display = 'none';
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
    let va = a[col], vb = b[col];
    if (va == null) va = col === 'created_at' ? '' : -Infinity;
    if (vb == null) vb = col === 'created_at' ? '' : -Infinity;
    if (va < vb) return dir === 'asc' ? -1 : 1;
    if (va > vb) return dir === 'asc' ?  1 : -1;
    return 0;
  });
}

// ─── パネルを描画 ─────────────────────────────
function renderDBPanel() {
  const sorted = getSortedDBCards();
  document.getElementById('db-panel-count').textContent = `${sorted.length}枚`;

  const colDefs = [
    { key: 'class',      label: '種別' },
    { key: 'name',       label: 'カード名' },
    { key: 'cost',       label: 'コスト' },
    { key: 'color',      label: '色' },
    { key: 'race',       label: '種族' },
    { key: 'atk',        label: 'ATK' },
    { key: 'def',        label: 'DEF' },
    { key: 'created_at', label: '登録日' },
  ];

  // ヘッダー
  document.getElementById('db-list-head').innerHTML = `
    <tr>
      ${colDefs.map(c => `
        <th class="db-th${c.noSort ? '' : ' sortable'}"
            ${c.noSort ? '' : `onclick="sortDBBy('${c.key}')"`}>
          ${c.label}${sortIndicator(c.key)}
        </th>`).join('')}
      <th class="db-th">操作</th>
    </tr>`;

  // ボディ
  if (sorted.length === 0) {
    document.getElementById('db-list-body').innerHTML =
      '<tr><td colspan="10" class="db-loading">登録済みカードがありません</td></tr>';
    return;
  }

  document.getElementById('db-list-body').innerHTML = sorted.map(card => {
    const isMonster  = card.class === 0;
    const typeLabel  = isMonster ? 'M' : 'S';
    const typeClass  = isMonster ? 'monster' : 'magic';
    const colorDots  = renderColorDots(card.color || 0);
    const dash       = '<span style="color:var(--text-muted)">—</span>';
    const atkCell    = isMonster ? (card.atk ?? '0') : dash;
    const defCell    = isMonster ? (card.def ?? '0') : dash;
    const dateStr    = card.created_at
      ? new Date(card.created_at).toLocaleDateString('ja-JP', { month:'2-digit', day:'2-digit' })
      : '—';

    return `
      <tr class="db-row">
        <td class="db-td db-td-center">
          <span class="chip-type ${typeClass}">${typeLabel}</span>
        </td>
        <td class="db-td db-td-name">${escapeHtml(card.name || '名称未設定')}</td>
        <td class="db-td db-td-center">${card.cost ?? '—'}</td>
        <td class="db-td db-td-center">${colorDots}</td>
        <td class="db-td">${escapeHtml(card.race || '—')}</td>
        <td class="db-td db-td-center">${atkCell}</td>
        <td class="db-td db-td-center">${defCell}</td>
        <td class="db-td db-td-center">${dateStr}</td>
        <td class="db-td db-td-op">
          <div class="db-op-wrap">
            <label class="db-copies-label">
              <input type="number" id="copies-${card.id}" value="1" min="1" max="3"
                class="db-copies-input">枚
            </label>
            <button class="btn-db-copy" onclick="copyCardToSheet('${card.id}')">追加</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ─── ソートインジケーター ─────────────────────
function sortIndicator(col) {
  if (panelSort.col !== col) return '<span class="sort-icon">⇅</span>';
  return panelSort.dir === 'asc'
    ? '<span class="sort-icon active">▲</span>'
    : '<span class="sort-icon active">▼</span>';
}

// ─── 色ドット HTML ────────────────────────────
function renderColorDots(colorInt) {
  return Object.entries(COLOR_BITS)
    .filter(([, bit]) => (colorInt & bit))
    .map(([hex]) =>
      `<span class="color-dot" style="background:${hex}" title="${hex}"></span>`)
    .join('');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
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
    race:       dbCard.race   || '',
    atk:        dbCard.atk    ?? 0,
    def:        dbCard.def    ?? 0,
    copies:     allowed,
    colors:     intToColorHexes(dbCard.color || 0),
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
