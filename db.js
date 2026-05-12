/* =============================================
   Supabase DB / Storage 操作モジュール
   ============================================= */

const BUCKET = 'card_images';
const TABLE  = 'r_card';

// hex[] → ビットマスク整数
function colorsToInt(colorArray) {
  return (colorArray || []).reduce((bits, hex) => {
    const idx = CARD_COLORS.findIndex(c => c.hex === hex);
    return idx >= 0 ? bits | (1 << idx) : bits;
  }, 0);
}

// ビットマスク整数 → hex[]（panel.js でも使用）
function intToColorHexes(colorInt) {
  return CARD_COLORS
    .filter((_, i) => (colorInt || 0) & (1 << i))
    .map(c => c.hex);
}

// ─── カードサイズにリサイズして JPEG 変換 ────
function compressToJpeg(dataURL) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width  = CW;
      canvas.height = CH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, CW, CH);

      // object-fit:cover 相当（中央クロップ）
      const ir = img.width / img.height;
      const cr = CW / CH;
      let sx, sy, sw, sh;
      if (ir > cr) {
        sh = img.height; sw = sh * cr;
        sy = 0;          sx = (img.width - sw) / 2;
      } else {
        sw = img.width;  sh = sw / cr;
        sx = 0;          sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, CW, CH);
      canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('変換失敗')),
        'image/jpeg', 0.85
      );
    };
    img.onerror = () => reject(new Error('画像読み込み失敗'));
    img.src = dataURL;
  });
}

// ─── 画像アップロード（共通） ─────────────────
async function uploadImage(userId, imageData) {
  const blob = await compressToJpeg(imageData);
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await sb.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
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
    anima_flg:  card.animaFlg ?? false,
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
    if (card._imagePath) {
      await sb.storage.from(BUCKET).remove([card._imagePath]);
    }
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
