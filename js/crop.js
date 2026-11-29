'use strict';
/* ---------- Crop a photo ----------
   On any photo strip (an item, make-up, a brush, skincare), ✂ opens the photo with a frame to drag and resize. Saving
   makes a new photo of just that part, put in front of the one it came from so it becomes the one you see; the
   original stays until you remove it. A crop remembers where it came from (cropOf, cropBox in the original's pixels),
   so cropping it again starts from the original while that is still there. Crops are ordinary photos: they go to
   Google Photos like any other (not role 'crop', which is What I wore's outfit crops). */
const cropBtn = id => `<button type="button" class="crop" data-crop="${esc(id)}" aria-label="Crop this photo" title="Crop to just the part you want">✂</button>`;
let cropping = null;
// Which open form holds the photo, and how to read it, write it back and redraw it
function cropOwner(pid) {
  const has = o => o && (o.photos || []).some(p => p.id === pid);
  if (typeof skEditing !== 'undefined' && has(skEditing)) return { list: 'skincare', get: () => skRead(), show: o => skForm(o) };
  if (typeof cosEditing !== 'undefined' && has(cosEditing)) return { list: 'cosmetics', get: () => cosRead(cosEditing), show: o => cosForm(o) };
  if (has(editing)) return { list: 'items', get: () => editing, show: o => { editing.photos = o.photos; refreshThumbs(o.id); } };
  return null;
}
async function cropOpen(pid) {
  const own = cropOwner(pid); if (!own || cropping) return;
  const o = own.get(), p = o.photos.find(x => x.id === pid);
  // Crop a crop again from its original, when the original is still on this product
  const srcId = p.cropOf && o.photos.some(x => x.id === p.cropOf) ? p.cropOf : pid;
  const blob = await Photos.full(srcId);
  if (!blob) return toast('This photo isn’t on this device yet, so it can’t be cropped here');
  const url = URL.createObjectURL(blob);
  cropping = { pid, srcId, own, url, recrop: srcId !== pid };
  const wrap = document.createElement('div'); wrap.id = 'cropper'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', 'Crop photo');
  wrap.innerHTML = `<div class="crop-stage"><img alt="" id="cropImg" src="${url}"><div class="crop-box" id="cropBox"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
    <div class="row crop-bar"><span class="small">Drag the frame, or its corners, around the part you want.</span><span class="grow"></span><button type="button" class="btn" data-crop-act="cancel">Cancel</button><button type="button" class="btn primary" data-crop-act="save">Save crop</button></div>`;
  document.body.append(wrap);
  const img = $('#cropImg');
  await (img.decode ? img.decode().catch(() => {}) : null);
  const W = img.naturalWidth, H = img.naturalHeight;
  const b = cropping.recrop && p.cropBox ? p.cropBox : [W * .1, H * .1, W * .8, H * .8];
  cropping.box = b.slice(); cropping.W = W; cropping.H = H;
  cropDraw();
}
function cropDraw() {
  const c = cropping, img = $('#cropImg'), bx = $('#cropBox'); if (!c || !img || !bx) return;
  const k = img.clientWidth / c.W, [x, y, w, h] = c.box;
  Object.assign(bx.style, { left: `${img.offsetLeft + x * k}px`, top: `${img.offsetTop + y * k}px`, width: `${w * k}px`, height: `${h * k}px` });
}
function cropClose() {
  const c = cropping; cropping = null; const w = $('#cropper'); if (w) w.remove();
  if (c) URL.revokeObjectURL(c.url);
}
async function cropSave() {
  const c = cropping; if (!c) return;
  const [x, y, w, h] = c.box.map(Math.round);
  const bmp = await createImageBitmap(await Photos.full(c.srcId));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, w); cv.height = Math.max(1, h);
  cv.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, w, h); bmp.close && bmp.close();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)); if (!blob) { cropClose(); return toast('Couldn’t crop the photo'); }
  const id = await Photos.add(new File([blob], 'crop.jpg', { type: 'image/jpeg' }));
  const o = c.own.get(), src = o.photos.find(p => p.id === c.srcId), rec = { id, role: src.role, cropOf: c.srcId, cropBox: [x, y, w, h] };
  let photos = o.photos.slice();
  if (c.recrop) { // the earlier crop is replaced
    const old = photos.find(p => p.id === c.pid); photos = photos.map(p => p.id === c.pid ? rec : p);
    if (old) { GPhotos.unlink([old]); Photos.drop(old.id); }
  } else photos.splice(photos.findIndex(p => p.id === c.srcId), 0, rec);
  const next = { ...o, photos };
  const saved = doc[c.own.list].find(r => r.id === o.id); if (saved) put(c.own.list, { ...saved, photos });
  cropClose(); c.own.show(next); render();
  toast('Cropped. The original is kept after it; remove it with × if you don’t need it.', 5000);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-crop],[data-crop-act]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.crop) return cropOpen(b.dataset.crop);
  if (b.dataset.cropAct === 'cancel') return cropClose();
  if (b.dataset.cropAct === 'save') return cropSave();
}, true);
// Dragging: inside the frame moves it, a corner resizes it, anywhere else draws a new one
document.addEventListener('pointerdown', e => {
  const c = cropping; if (!c || !e.target.closest('.crop-stage')) return;
  const img = $('#cropImg'), k = img.clientWidth / c.W, r = img.getBoundingClientRect();
  const at = ev => [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k];
  const h = e.target.dataset.h, inBox = e.target.closest('#cropBox'), [sx, sy] = at(e), b0 = c.box.slice();
  e.preventDefault(); e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), min = 12 / k;
  const move = ev => {
    const [px, py] = at(ev); let [x, y, w, hh] = b0;
    if (h) {
      let x1 = x, y1 = y, x2 = x + w, y2 = y + hh;
      if (h.includes('w')) x1 = clamp(px, 0, x2 - min); if (h.includes('e')) x2 = clamp(px, x1 + min, c.W);
      if (h.includes('n')) y1 = clamp(py, 0, y2 - min); if (h.includes('s')) y2 = clamp(py, y1 + min, c.H);
      c.box = [x1, y1, x2 - x1, y2 - y1];
    } else if (inBox) c.box = [clamp(x + px - sx, 0, c.W - w), clamp(y + py - sy, 0, c.H - hh), w, hh];
    else { const x1 = clamp(Math.min(sx, px), 0, c.W), y1 = clamp(Math.min(sy, py), 0, c.H); c.box = [x1, y1, Math.max(min, clamp(Math.max(sx, px), 0, c.W) - x1), Math.max(min, clamp(Math.max(sy, py), 0, c.H) - y1)]; }
    cropDraw();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
addEventListener('resize', () => cropping && cropDraw());
addEventListener('keydown', e => { if (cropping && e.key === 'Escape') { e.stopImmediatePropagation(); cropClose(); } }, true);
