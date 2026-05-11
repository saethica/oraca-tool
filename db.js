/* =============================================
   Supabase DB / Storage 操作モジュール
   ============================================= */

const BUCKET = 'card_images';
const TABLE  = 'r_card';

// 色の hex → ビットマスク値
const COLOR_BITS = {
  '#aa4f37': 1,   // 赤
  '#5a79ba': 2,   // 青
  '#839b5c': 4,   // 緑
  '#ebd842': 8,   // 黄
  '#e9e4d4': 16,  // 白
  '#5a5359': 32,  // 黒
};

function colorsToInt(colorArray) {
  return (colorArray || []).reduce((bits, hex) => bits | (COLOR_BITS[hex] || 0), 0);
}

// ビットマスク → hex 配列（panel.js でも使用）
function intToColorHexes(colorInt) {
  return Object.entries(COLOR_BITS)
    .filter(([hex, bit]) => (colorInt || 0) & bit)
    .map(([hex]) => hex);
}

function dataURLToBlob(dataURL) {
  const [header, base64] = dataURL.split(',');
  const mime = header.match(/:(.*?);/)[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ─── 画像アップロード（共通） ─────────────────
async function uploadImage(userId, imageData) {
  const blob = dataURLToBlob(imageData);
  const ext  = blob.type.split('/')[1] || 'png';
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await sb.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: blob.type, upsert: false });
  if (error) throw error;
  return path;
}

// ─── DB行オブジェクトを生成（共通） ──────────
function buildRow(card, imagePath) {
  return {
    class:      card.type === 'monster' ? 0 : 1,
    name:       card.name    || null,
    cost:       card.cost    ?? null,
    color:      colorsToInt(card.colors),
    race:       card.race    || null,
    skill1:     card.effect  || null,
    skill2:     card.effect2 || null,
    flavor:     card.flavor  || null,
    atk:        card.type === 'monster' ? (card.atk ?? null) : null,
    def:        card.type === 'monster' ? (card.def ?? null) : null,
    image_path: imagePath,
  };
}

// ─── 1枚のカードを INSERT ────────────────────
async function saveCardToDB(card) {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: new Error('ログインが必要です') };

  let imagePath = card._imagePath || null;
  if (card.imageData) {
    try { imagePath = await uploadImage(user.id, card.imageData); }
    catch (e) { return { error: e }; }
  }

  const row = { user_id: user.id, ...buildRow(card, imagePath) };
  const { data, error } = await sb.from(TABLE).insert(row).select('id').single();
  return { data, error, imagePath };
}

// ─── 既存レコードを UPDATE ───────────────────
async function updateCardInDB(card) {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: new Error('ログインが必要です') };

  let imagePath = card._imagePath || null;
  if (card.imageData) {
    try { imagePath = await uploadImage(user.id, card.imageData); }
    catch (e) { return { error: e }; }
  }

  const { data, error } = await sb
    .from(TABLE)
    .update(buildRow(card, imagePath))
    .eq('id', card._dbId)
    .eq('user_id', user.id)
    .select('id')
    .single();
  return { data, error, imagePath };
}

// ─── シート上の全カードを一括保存 ──────────────
async function saveAllCards() {
  const btn = document.getElementById('btn-save-all');
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = '保存中...';

  let savedCount = 0;
  let errorCount = 0;

  for (const card of cards) {
    if (card._saved) continue;

    const isUpdate = !!card._dbId;
    const { data, error, imagePath } = isUpdate
      ? await updateCardInDB(card)
      : await saveCardToDB(card);

    if (error) {
      console.error(`カード「${card.name}」の保存失敗:`, error.message);
      errorCount++;
    } else {
      card._saved     = true;
      card._dbId      = data.id;
      card._imagePath = imagePath ?? card._imagePath;
      savedCount++;
    }
  }

  updateChips();
  btn.disabled = false;
  btn.textContent = 'DBに保存';

  if (errorCount === 0) {
    showSaveToast(`${savedCount}枚のカードを保存しました`);
  } else {
    showSaveToast(`${savedCount}枚保存、${errorCount}枚失敗`, true);
  }
}

// ─── トースト通知 ──────────────────────────────
function showSaveToast(message, isError = false) {
  let toast = document.getElementById('save-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'save-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className   = 'save-toast' + (isError ? ' error' : '');
  toast.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('show'), 3000);
}
