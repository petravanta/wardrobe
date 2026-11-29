'use strict';
/* ---------- Crop a photo ----------
   On any photo strip (an item, make-up, a brush, skincare), ✂ opens the photo with a frame to drag and resize. Saving
   makes a new photo of just that part, put in front of the one it came from so it becomes the one you see; the
   original stays until you remove it. A crop remembers where it came from (cropOf, cropBox in the original's pixels),
   so cropping it again starts from the original while that is still there (on this product or another). Crops are
   ordinary photos: they go to Google Photos like any other (not role 'crop', which is What I wore's outfit crops).

   Several from one photo (cutSeveral): one photo of several brushes or products, a frame for each, and each frame
   becomes its own product with just its part as the photo. The photo itself is never stored, like a swatch sheet: each
   crop keeps fromSha and fromLook (the photo's fingerprints) and cropBox (in that photo's pixels).

   The same photo twice: a photo added to make-up or skincare keeps sha (SHA-256 of the file as it came in) and look
   (a 64-bit difference hash of a tiny grey copy). Adding one that matches a photo you already have (or a photo you cut
   products from) doesn't save it again: the cropper opens on the one you have, for this product's part. An exact match
   goes straight there; a lookalike (the same photo at another size, or saved again) asks first. */
const cropBtn = id => `<button type="button" class="crop" data-crop="${esc(id)}" aria-label="Crop this photo" title="Crop to just the part you want">✂</button>`;
let cropping = null;

/* Fingerprints */
const hexOf = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function lookOf(blob) { // dHash: 9×8 grey pixels, each bit says whether a pixel is brighter than its right-hand neighbour
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const cv = document.createElement('canvas'); cv.width = 9; cv.height = 8;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, 9, 8); bmp.close && bmp.close();
  const px = g.getImageData(0, 0, 9, 8).data, grey = i => px[i] * .299 + px[i + 1] * .587 + px[i + 2] * .114;
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += grey((y * 9 + x) * 4) > grey((y * 9 + x + 1) * 4) ? '1' : '0';
  return bits.match(/.{4}/g).map(b => parseInt(b, 2).toString(16)).join('');
}
async function photoSig(file) {
  const [sha, look] = await Promise.all([crypto.subtle.digest('SHA-256', await file.arrayBuffer()).then(hexOf), lookOf(file)]);
  return { sha, look };
}
const lookDist = (a, b) => { let d = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { d += x & 1; x >>= 1; } } return d; };
const LOOK_NEAR = 6; // bits of 64 that may differ for "looks like the same photo"
const lookCache = new Map(); // looks worked out for photos added before fingerprints, from their stored copy
async function lookFor(p) {
  if (p.look) return p.look;
  if (!lookCache.has(p.id)) lookCache.set(p.id, Photos.full(p.id).then(b => b ? lookOf(b) : null).catch(() => null));
  return lookCache.get(p.id);
}
// A photo already on make-up or skincare that matches: {owner, p, exact, stored}. stored: p is the photo itself; else p
// is a crop cut from it with Several from one photo, whose photo was never stored.
async function photoMatch(sig) {
  const seen = new Map();
  [...(typeof cosEditing !== 'undefined' && cosEditing ? [cosEditing] : []), ...(typeof skEditing !== 'undefined' && skEditing ? [skEditing] : []), ...doc.cosmetics, ...(doc.skincare || [])]
    .forEach(o => { if (!seen.has(o.id)) seen.set(o.id, o); });
  let near = null;
  for (const o of seen.values()) for (const p of o.photos || []) {
    if (p.fromSha) {
      if (p.fromSha === sig.sha) return { owner: o, p, exact: true, stored: false };
      if (!near && p.fromLook && lookDist(p.fromLook, sig.look) <= LOOK_NEAR) near = { owner: o, p, exact: false, stored: false };
      continue;
    }
    if (p.cropOf) continue;
    if (p.sha && p.sha === sig.sha) return { owner: o, p, exact: true, stored: true };
    if (!near) { const l = await lookFor(p); if (l && lookDist(l, sig.look) <= LOOK_NEAR) near = { owner: o, p, exact: false, stored: true }; }
  }
  return near;
}
const ownerName = o => [o.brand, o.name].filter(Boolean).join(' ') || (o.step ? skName(o) : cosTypeName(o));

/* Which open form holds the photos, and how to read it, write it back and redraw it */
function cropForms() {
  const out = [];
  if (typeof skEditing !== 'undefined' && skEditing) out.push({ list: 'skincare', role: 'skincare', rec: skEditing, get: () => skRead(), show: o => skForm(o) });
  if (typeof cosEditing !== 'undefined' && cosEditing) out.push({ list: 'cosmetics', role: 'product', rec: cosEditing, get: () => cosRead(cosEditing), show: o => cosForm(o) });
  if (editing) out.push({ list: 'items', role: 'main', rec: editing, get: () => editing, show: o => { editing.photos = o.photos; refreshThumbs(o.id); } });
  return out;
}
const cropOwner = pid => cropForms().find(f => (f.rec.photos || []).some(p => p.id === pid)) || null;
// Write the photos to the open form and to the saved record, if there is one
function cropWrite(own, o, photos) {
  const saved = doc[own.list].find(r => r.id === o.id); if (saved) put(own.list, { ...saved, photos });
  own.show({ ...o, photos }); render();
}

/* Photos coming into make-up or skincare: the ones you already have are cropped from, not saved again */
async function photoIntake(imgs, rec) {
  const add = [], dups = [];
  for (const file of imgs) {
    const sig = await photoSig(file).catch(() => null), m = sig && await photoMatch(sig);
    if (m && m.exact && m.owner.id === rec.id && m.stored) { toast('That photo is already on this product'); continue; }
    (m ? dups : add).push({ file, sig, m });
  }
  return { add, dups };
}
const sigOf = s => s ? { sha: s.sha, look: s.look } : {};
// After the form is open: each photo you already have opens the cropper on it, one after another
async function photoDups(dups) {
  for (const d of dups) {
    const own = cropForms()[0]; if (!own) return;
    const where = d.m.owner.id === own.rec.id ? 'on this product' : `on ${ownerName(d.m.owner)}`;
    if (!d.m.exact && !confirm(`This looks like a photo you already have (${where}).\n\nOK: crop this product’s part from it, without saving the whole photo again.\nCancel: save it as a new photo.`)) { await cropKeep(own, d); continue; }
    const stored = d.m.stored && await Photos.full(d.m.p.id);
    await cropStart({ own, blob: stored || d.file, srcId: stored ? d.m.p.id : null, dup: d, note: `You already have this photo (${where}), so it isn’t saved again. Frame this product’s part.` });
  }
}
async function cropKeep(own, d) { // the whole photo after all, as a new photo
  const o = own.get(), id = await Photos.add(d.file);
  cropWrite(own, o, [...(o.photos || []), { id, role: own.role, ...sigOf(d.sig) }]);
}

/* The cropper: one frame (crop a photo) or several (cutSeveral) */
function cropStart(c) {
  if (cropping) return Promise.resolve();
  return new Promise(async done => {
    const url = URL.createObjectURL(c.blob);
    cropping = { ...c, url, done, boxes: [], act: 0 };
    const multi = !!c.multi, wrap = document.createElement('div');
    wrap.id = 'cropper'; wrap.className = multi ? 'multi' : ''; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', multi ? 'Cut several from one photo' : 'Crop photo');
    wrap.innerHTML = `<div class="crop-stage"><img alt="" id="cropImg" src="${url}"><div id="cropBoxes"></div></div>
      ${multi ? '<div class="cut-side"><h2>Several from one photo</h2><p class="small">Drag a frame around each one; drag a frame to move it, or its corners to resize it. Each frame becomes its own product with just its part as the photo.</p><label class="field">Brand <span class="small muted">(for all of them)</span><input type="text" id="cutBrand" autocomplete="off"></label><div class="stack" id="cutList"></div></div>' : ''}
      <div class="row crop-bar"><span class="small">${esc(c.note || (multi ? 'Drag across the photo to frame each one.' : 'Drag the frame, or its corners, around the part you want.'))}</span><span class="grow"></span>
      <button type="button" class="btn" data-crop-act="cancel">Cancel</button>${c.dup ? '<button type="button" class="btn" data-crop-act="keep" title="Save the whole photo on this product as well">Keep whole photo</button>' : ''}<button type="button" class="btn primary" data-crop-act="save">${multi ? 'Save' : 'Save crop'}</button></div>`;
    document.body.append(wrap);
    const img = $('#cropImg');
    await (img.decode ? img.decode().catch(() => {}) : null);
    const W = img.naturalWidth, H = img.naturalHeight;
    Object.assign(cropping, { W, H });
    if (!multi) cropping.boxes = [c.box ? c.box.slice() : [W * .1, H * .1, W * .8, H * .8]];
    cropDraw(); if (multi) cutList();
  });
}
async function cropOpen(pid) {
  const own = cropOwner(pid); if (!own || cropping) return;
  const o = own.get(), p = o.photos.find(x => x.id === pid);
  // Crop a crop again from its original, while the original is still there (on this product or another)
  let srcId = p.cropOf && photoRec(p.cropOf) ? p.cropOf : pid, blob = await Photos.full(srcId);
  if (!blob && srcId !== pid) { srcId = pid; blob = await Photos.full(pid); }
  if (!blob) return toast('This photo isn’t on this device yet, so it can’t be cropped here');
  cropStart({ own, blob, srcId, pid, recrop: srcId !== pid, box: srcId !== pid && p.cropBox });
}
function cropDraw() {
  const c = cropping, img = $('#cropImg'), host = $('#cropBoxes'); if (!c || !img || !host) return;
  const k = img.clientWidth / c.W;
  while (host.children.length > c.boxes.length) host.lastChild.remove();
  while (host.children.length < c.boxes.length) { const b = document.createElement('div'); b.className = 'crop-box'; b.innerHTML = '<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><b></b>'; host.append(b); }
  c.boxes.forEach(([x, y, w, h], i) => {
    const b = host.children[i]; b.dataset.i = i; b.classList.toggle('on', i === c.act); $('b', b).textContent = c.multi ? i + 1 : '';
    Object.assign(b.style, { left: `${img.offsetLeft + x * k}px`, top: `${img.offsetTop + y * k}px`, width: `${w * k}px`, height: `${h * k}px` });
  });
}
function cropClose() {
  const c = cropping; cropping = null; const w = $('#cropper'); if (w) w.remove();
  if (c) { URL.revokeObjectURL(c.url); c.done(); }
}
// The part of the photo in the box, as a new stored photo
async function cropCut(bmp, [x, y, w, h]) {
  const cv = document.createElement('canvas'); cv.width = Math.max(1, w); cv.height = Math.max(1, h);
  cv.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)); if (!blob) throw new Error('crop');
  return Photos.add(new File([blob], 'crop.jpg', { type: 'image/jpeg' }));
}
async function cropSave() {
  const c = cropping; if (!c) return;
  if (c.multi) return cutSave();
  const box = c.boxes[0].map(Math.round), bmp = await createImageBitmap(c.blob);
  let id; try { id = await cropCut(bmp, box); } catch (e) { cropClose(); return toast('Couldn’t crop the photo'); } finally { bmp.close && bmp.close(); }
  const o = c.own.get(); let photos = (o.photos || []).slice();
  if (c.dup) { // a photo you already have: only this product's part is kept, in front
    const from = c.srcId ? { cropOf: c.srcId } : { fromSha: c.dup.m.stored ? c.dup.sig.sha : c.dup.m.p.fromSha, fromLook: c.dup.m.stored ? c.dup.sig.look : c.dup.m.p.fromLook };
    photos.unshift({ id, role: c.own.role, ...from, cropBox: box });
    cropClose(); cropWrite(c.own, o, photos);
    return toast('Cropped from the photo you already have');
  }
  const was = photos.find(p => p.id === c.pid) || {}, rec = { id, role: was.role || c.own.role, cropOf: c.srcId, cropBox: box };
  if (c.recrop) { // the earlier crop is replaced
    photos = photos.map(p => p.id === c.pid ? rec : p);
    GPhotos.unlink([was]); Photos.drop(was.id);
  } else photos.splice(Math.max(0, photos.findIndex(p => p.id === c.srcId)), 0, rec);
  cropClose(); cropWrite(c.own, o, photos);
  toast('Cropped. The original is kept after it; remove it with × if you don’t need it.', 5000);
}

/* Several from one photo: brushes (kind 'brushes') or make-up */
async function cutSeveral(file, kind) {
  if (!isImage(file)) return toast('Only photos can be used (JPEG, PNG, WebP, HEIC).');
  if (cosEditing || $('#layer').innerHTML) closeDrawer();
  const sig = await photoSig(file).catch(() => null);
  cropStart({ multi: true, kind, blob: file, sig, note: kind === 'brushes' ? 'Drag across the photo to frame each brush.' : 'Drag across the photo to frame each product.' });
}
const cutTypeDefault = kind => kind === 'brushes' ? (K.cosmeticTypes.find(t => t.parent === 'tools') || {}).id : 'lipstick';
function cutList() {
  const c = cropping, l = $('#cutList'); if (!c || !l) return;
  l.innerHTML = c.boxes.length ? c.boxes.map((b, i) => { const m = b.meta || (b.meta = { type: (c.boxes[i - 1] && c.boxes[i - 1].meta.type) || cutTypeDefault(c.kind) }); return `<div class="cut-row${i === c.act ? ' on' : ''}" data-cut-i="${i}"><b>${i + 1}</b>
    <select data-cut-type="${i}" aria-label="Type of ${i + 1}">${cosTypeOptsFor(c.kind, m.type)}</select>
    <input type="text" data-cut-name="${i}" value="${esc(m.name || '')}" placeholder="${c.kind === 'brushes' ? 'Name or number' : 'Name'}" aria-label="Name of ${i + 1}" autocomplete="off">
    <button type="button" class="btn ghost sm" data-cut-rm="${i}" aria-label="Remove frame ${i + 1}">×</button></div>`; }).join('')
    : '<p class="small muted">No frames yet.</p>';
  const s = $('[data-crop-act="save"]'); if (s) s.textContent = c.boxes.length ? `Save ${c.boxes.length} ${c.kind === 'brushes' ? (c.boxes.length > 1 ? 'brushes' : 'brush') : (c.boxes.length > 1 ? 'products' : 'product')}` : 'Save';
}
async function cutSave() {
  const c = cropping; if (!c.boxes.length) return toast('Drag across the photo to frame one first');
  const brand = ($('#cutBrand').value || '').trim() || undefined, bmp = await createImageBitmap(c.blob);
  const from = c.sig ? { fromSha: c.sig.sha, fromLook: c.sig.look } : {};
  try {
    for (const b of c.boxes) {
      const box = b.map(Math.round), id = await cropCut(bmp, box), own = (b.meta.type || '').startsWith('own:') ? b.meta.type.slice(4) : '';
      put('cosmetics', { id: uid(), added: now(), ...(own ? { ownType: own } : { type: b.meta.type }), ...(brand ? { brand } : {}), ...(b.meta.name ? { name: b.meta.name } : {}), shades: [], photos: [{ id, role: 'product', ...from, cropBox: box }] });
    }
  } catch (e) { toast('Couldn’t cut the photo'); } finally { bmp.close && bmp.close(); }
  const n = c.boxes.length; cropClose(); render();
  toast(`${n} ${c.kind === 'brushes' ? (n > 1 ? 'brushes' : 'brush') : (n > 1 ? 'products' : 'product')} saved, each with its own part of the photo`, 5000);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-crop],[data-crop-act],[data-cut-rm]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.crop) return cropOpen(b.dataset.crop);
  if (b.dataset.cutRm) { const c = cropping; c.boxes.splice(+b.dataset.cutRm, 1); c.act = Math.max(0, Math.min(c.act, c.boxes.length - 1)); cropDraw(); return cutList(); }
  if (b.dataset.cropAct === 'cancel') return cropClose();
  if (b.dataset.cropAct === 'save') return cropSave();
  if (b.dataset.cropAct === 'keep') { const c = cropping; cropClose(); return cropKeep(c.own, c.dup); }
}, true);
document.addEventListener('input', e => { const d = e.target.dataset || {}; if (cropping && d.cutName) { const b = cropping.boxes[+d.cutName]; if (b) b.meta.name = e.target.value.trim() || undefined; } });
document.addEventListener('change', e => { const d = e.target.dataset || {}; if (cropping && d.cutType) { const b = cropping.boxes[+d.cutType]; if (b) b.meta.type = e.target.value; } });
// Dragging: inside a frame moves it, a corner resizes it, anywhere else draws a new one (with several, adds one)
document.addEventListener('pointerdown', e => {
  const c = cropping; if (!c || !e.target.closest('.crop-stage')) return;
  const img = $('#cropImg'), k = img.clientWidth / c.W, r = img.getBoundingClientRect();
  const at = ev => [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k];
  const h = e.target.dataset.h, inBox = e.target.closest('.crop-box'), [sx, sy] = at(e);
  let i = inBox ? +inBox.dataset.i : c.multi ? c.boxes.length : 0, made = false;
  if (!inBox && c.multi) { c.boxes.push([sx, sy, 0, 0]); made = true; }
  if (c.act !== i) { c.act = i; cropDraw(); if (c.multi && !made) cutList(); }
  const b0 = (c.boxes[i] || [sx, sy, 0, 0]).slice();
  e.preventDefault(); e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), min = 12 / k;
  const move = ev => {
    const [px, py] = at(ev); let [x, y, w, hh] = b0;
    if (h) {
      let x1 = x, y1 = y, x2 = x + w, y2 = y + hh;
      if (h.includes('w')) x1 = clamp(px, 0, x2 - min); if (h.includes('e')) x2 = clamp(px, x1 + min, c.W);
      if (h.includes('n')) y1 = clamp(py, 0, y2 - min); if (h.includes('s')) y2 = clamp(py, y1 + min, c.H);
      c.boxes[i] = [x1, y1, x2 - x1, y2 - y1];
    } else if (inBox) c.boxes[i] = [clamp(x + px - sx, 0, c.W - w), clamp(y + py - sy, 0, c.H - hh), w, hh];
    else { const x1 = clamp(Math.min(sx, px), 0, c.W), y1 = clamp(Math.min(sy, py), 0, c.H); c.boxes[i] = [x1, y1, Math.max(min, clamp(Math.max(sx, px), 0, c.W) - x1), Math.max(min, clamp(Math.max(sy, py), 0, c.H) - y1)]; }
    cropDraw();
  };
  const up = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (made) { // a tap, not a drag, adds nothing
      const [px, py] = at(ev); if (Math.hypot((px - sx) * k, (py - sy) * k) < 8) { c.boxes.splice(i, 1); c.act = Math.max(0, c.boxes.length - 1); }
      cropDraw(); cutList();
    }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
addEventListener('resize', () => cropping && cropDraw());
addEventListener('keydown', e => { if (cropping && e.key === 'Escape' && !e.target.closest('#cutList,#cutBrand')) { e.stopImmediatePropagation(); cropClose(); } }, true);
