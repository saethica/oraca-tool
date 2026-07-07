/* =============================================
   Supabase DB / Storage 操作モジュール
   ============================================= */

// BUCKET / TABLE は config.js で定義

// ─── カードサイズにリサイズして JPEG 変換 ────
// 保存解像度: カード寸法の 2 倍（300 DPI 相当）で高画質保存
const SAVE_SCALE = 2;
function compressToJpeg(dataURL, imgPos) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const sw_ = CW * SAVE_SCALE;
      const sh_ = CH * SAVE_SCALE;
      const canvas = document.createElement('canvas');
      canvas.width  = sw_;
      canvas.height = sh_;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, sw_, sh_);

      // object-fit:cover + エディタでのユーザー調整（imgPos）を焼き込む
      const p    = imgPos || { x: 0, y: 0, s: 1 };
      const base = Math.max(sw_ / img.width, sh_ / img.height) * (p.s || 1);
      const w = img.width  * base;
      const h = img.height * base;
      const x = (sw_ - w) / 2 + (p.x || 0) * sw_;
      const y = (sh_ - h) / 2 + (p.y || 0) * sh_;
      ctx.drawImage(img, x, y, w, h);
      canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('変換失敗')),
        'image/jpeg', 0.92
      );
    };
    img.onerror = () => reject(new Error('画像読み込み失敗'));
    img.src = dataURL;
  });
}

// ─── 画像アップロード（共通） ─────────────────
async function uploadImage(userId, imageData, imgPos) {
  const blob = await compressToJpeg(imageData, imgPos);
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
    race:       card.race    || null,
    skill1:     card.effect  || null,
    skill2:     card.effect2 || null,
    flavor:     card.flavor  || null,
    atk:        card.type === 'monster' ? (card.atk ?? null) : null,
    atk_left:   card.type === 'monster' ? (card.atkDirs?.[0] ?? false) : false,
    atk_front:  card.type === 'monster' ? (card.atkDirs?.[1] ?? false) : false,
    atk_right:  card.type === 'monster' ? (card.atkDirs?.[2] ?? false) : false,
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
    try { imagePath = await uploadImage(user.id, card.imageData, card.imgPos); }
    catch (e) { return { error: e }; }
  }

  const row = { user_id: user.id, user_email: user.email, ...buildRow(card, imagePath) };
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
    try { imagePath = await uploadImage(user.id, card.imageData, card.imgPos); }
    catch (e) { return { error: e }; }
  }

  const { data, error } = await sb
    .from(TABLE)
    .update(buildRow(card, imagePath))
    .eq('id', card._dbId)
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
  const updatedDbIds    = new Set();
  const updatedImgPaths = new Map(); // _dbId → UPDATE後の画像パス

  for (const card of cards) {
    if (card._saved) continue;

    // 同一_dbIdが既にこのバッチでUPDATE済みなら新規INSERTとして扱う
    const isUpdate = !!card._dbId && !updatedDbIds.has(card._dbId);
    let result;
    if (isUpdate) {
      result = await updateCardInDB(card);
    } else {
      // UPDATE済みの場合は更新後の画像パスを引き継ぐ（削除済みの古いパスを参照しないよう）
      const inheritedPath = updatedImgPaths.get(card._dbId) ?? card._imagePath;
      result = await saveCardToDB({ ...card, _dbId: null, _imagePath: inheritedPath });
    }

    const { data, error, imagePath } = result;
    if (error) {
      console.error(`カード「${card.name}」の保存失敗:`, error.message);
      errorCount++;
    } else {
      if (isUpdate) {
        updatedDbIds.add(card._dbId);
        updatedImgPaths.set(card._dbId, imagePath);
      }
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
