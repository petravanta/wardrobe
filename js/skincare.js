'use strict';
/* ---------- Skincare (Make-up → Skincare) ----------
   The products you use (doc.skincare), your skin type and goals (settings.skinType, settings.skinGoals), suggested
   morning and night routines built from them, gaps worth filling (generic kinds and ingredients, never brands), and
   routines you save and edit (doc.routines). Everything is worked out on this device from data/skincare-steps.json,
   skincare-ingredients.json, skin-goals.json and skin-types.json. */
const skStep = id => K.byId.skincareSteps.get(id) || { id, name: 'Other', order: 65, when: 'both', tell: '' };
const skIng = id => K.byId.skincareIngredients.get(id);
const skProducts = () => doc.skincare.slice().sort((a, b) => skStep(a.step).order - skStep(b.step).order || (a.name || '').localeCompare(b.name || ''));
const skCover = p => (p.photos || [])[0];
const skName = p => [p.brand, p.name].filter(Boolean).join(' ') || skStep(p.step).name;
const skGoals = () => (doc.settings.skinGoals || []).filter(g => K.byId.skinGoals.has(g));
// When a product goes on: its own setting, else night-only or morning-only when an ingredient says so, else its step's
function skWhen(p) {
  if (p.when === 'am' || p.when === 'pm' || p.when === 'both') return p.when;
  const w = (p.ingredients || []).map(i => (skIng(i) || {}).when);
  if (w.includes('pm')) return 'pm';
  if (w.includes('am')) return 'am';
  return skStep(p.step).when;
}
const skFits = (p, when) => { const w = skWhen(p); return w === 'both' || w === when; };
// Ingredient clashes between two products, as [ingredient of a, ingredient of b] pairs
function skClash(a, b) {
  const out = [];
  for (const i of a.ingredients || []) for (const j of b.ingredients || []) if (((skIng(i) || {}).clashes || []).includes(j) || ((skIng(j) || {}).clashes || []).includes(i)) out.push([i, j]);
  return out;
}
// How much a product helps your goals (each goal its ingredients help counts once)
const skScore = (p, goals) => new Set((p.ingredients || []).flatMap(i => ((skIng(i) || {}).goals || []).filter(g => goals.includes(g)))).size;
const skFreq = p => (p.ingredients || []).map(i => (skIng(i) || {}).freq).find(Boolean) || skStep(p.step).freq || '';

// One suggested routine: at most one product per step (two serums), best for your goals first, never two that clash.
// Products left out for a clash come back as notes
function skBuild(when, pool, goals, keepOut = new Set()) {
  const picked = [], notes = [], per = {};
  const cands = pool.filter(p => skFits(p, when) && !keepOut.has(p.id)).sort((a, b) => skScore(b, goals) - skScore(a, goals) || skStep(a.step).order - skStep(b.step).order);
  for (const p of cands) {
    const max = p.step === 'serum' ? 2 : 1; if ((per[p.step] || 0) >= max) continue;
    const c = picked.map(q => [q, skClash(p, q)]).find(([, x]) => x.length);
    if (c) { notes.push({ p, q: c[0], pair: c[1][0] }); continue; }
    picked.push(p); per[p.step] = (per[p.step] || 0) + 1;
  }
  picked.sort((a, b) => skStep(a.step).order - skStep(b.step).order);
  return { steps: picked.map(p => ({ p: p.id, freq: skFreq(p) || undefined })), notes };
}
// The suggestions: Morning and Night, and an Exfoliate night when an exfoliant can't share a night with your retinoid
function skSuggest() {
  const pool = skProducts(), goals = skGoals(), out = [];
  if (!pool.length) return out;
  const am = skBuild('am', pool, goals), pm = skBuild('pm', pool, goals);
  out.push({ name: 'Morning', when: 'am', ...am });
  out.push({ name: 'Night', when: 'pm', ...pm });
  // Make-up off: your removers (eye make-up remover, micellar water, a balm or oil) then a cleanser, the double cleanse
  const rem = pool.filter(p => skStep(p.step).removal);
  if (rem.length) {
    const by = st => pool.filter(p => p.step === st).sort((a, b) => skScore(b, goals) - skScore(a, goals))[0];
    const steps = ['remover-eye', 'micellar', 'cleanser-oil', 'cleanser'].map(by).filter(Boolean);
    out.push({ name: 'Make-up off', when: 'pm', off: true, steps: steps.map(p => ({ p: p.id, freq: skStep(p.step).freq || undefined })), notes: [] });
  }
  // what a clash kept out of Night gets its own night: Night's clashing products out, the left-out ones in
  const left = pm.notes.map(n => n.p);
  if (left.length) {
    const clashers = new Set(pm.notes.map(n => n.q.id));
    const ex = skBuild('pm', pool, goals, clashers);
    if (ex.steps.some(s => left.some(p => p.id === s.p))) out.push({ name: left.some(p => p.step === 'exfoliant') ? 'Exfoliate night' : 'Alternate night', when: 'pm', alt: true, ...ex, notes: [] });
  }
  return out;
}
// What's missing: the basics, then one kind of product for each goal nothing you own helps
const skTool = c => (K.byId.cosmeticTypes.get(c.type) || {}).parent === 'tools';
function skGaps() {
  const pool = skProducts(), goals = skGoals(), has = st => pool.some(p => p.step === st), type = K.byId.skinTypes.get(doc.settings.skinType);
  const out = [];
  if (!has('cleanser') && !has('cleanser-oil')) out.push({ what: 'A gentle cleanser', why: type ? type.tip : 'Morning and night, or just at night with a rinse in the morning.' });
  if (doc.cosmetics.some(c => !skTool(c)) && !pool.some(p => skStep(p.step).removal)) out.push({ what: 'A make-up remover: a cleansing balm or oil, or micellar water', why: 'Make-up and sunscreen come off best with a first cleanse before your usual cleanser; an eye make-up remover helps with mascara.' });
  if (doc.cosmetics.some(c => skTool(c) && c.type !== 'brush-cleaner') && !doc.cosmetics.some(c => c.type === 'brush-cleaner')) out.push({ what: 'A brush cleaner (or a gentle soap)', why: 'Wash brushes and sponges once a week, eye brushes more often; lay them flat to dry. Add it on the Products tab under Brushes and tools.' });
  if (!has('moisturiser')) out.push({ what: 'A moisturiser', why: type ? type.tip : 'Even oily skin does better with a light one.' });
  if (!pool.some(p => p.step === 'sunscreen' || (p.ingredients || []).includes('spf'))) out.push({ what: 'A broad-spectrum sunscreen, SPF 30 or higher', why: 'Every morning, as the last step. It protects whatever else you use, and does the most for lines and dark spots.' });
  for (const g of goals) {
    const goal = K.byId.skinGoals.get(g); if (!goal) continue;
    if (pool.some(p => (p.ingredients || []).some(i => ((skIng(i) || {}).goals || []).includes(g)))) continue;
    const ings = K.skincareIngredients.filter(i => i.goals.includes(g) && i.id !== 'spf');
    // the ingredients for this goal, gentlest kinds first for sensitive skin
    const pickI = (doc.settings.skinType === 'sensitive' ? ings.filter(i => !['retinoid', 'aha', 'benzoyl-peroxide'].includes(i.id)) : ings).slice(0, 3);
    const low = t => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t, kinds = pickI.map(i => { const t = `${low(skIngName(i.id))} ${skStep(i.kind).name.toLowerCase()}`; return `${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${t}`; });
    out.push({ what: `For ${low(goal.name)}: ${kinds.join(', ').replace(/, ([^,]*)$/, ' or $1')}`, why: goal.tip });
  }
  return out;
}
// Clashes inside a saved routine, for its warning line
function skRoutineClashes(r) {
  const ps = r.steps.map(s => skById(s.p)).filter(Boolean), out = [];
  ps.forEach((a, i) => ps.slice(i + 1).forEach(b => skClash(a, b).slice(0, 1).forEach(([x, y]) => out.push(`${skName(a)} (${skIngName(x)}) and ${skName(b)} (${skIngName(y)})`))));
  return out;
}
const skById = id => doc.skincare.find(p => p.id === id);
const skIngName = id => ((skIng(id) || {}).name || id).replace(/ \(.*\)$/, '');
const skWhenName = w => w === 'am' ? 'Morning' : w === 'pm' ? 'Night' : 'Morning and night';

function skRoutineCard(r, i, saved) {
  const rows = r.steps.map((s, k) => { const p = skById(s.p); if (!p) return ''; const st = skStep(p.step);
    return `<li><span class="sk-n">${k + 1}</span>${skCover(p) ? `<img class="sk-ph" alt="" data-photo="${esc(skCover(p).id)}">` : ''}<div><b>${esc(skName(p))}</b> <span class="small muted">${esc(st.name)}${s.freq ? ` · ${esc(s.freq)}` : ''}</span></div></li>`; }).join('');
  const clashes = saved ? skRoutineClashes(r) : [];
  const notes = (r.notes || []).map(n => `${skName(n.p)} isn't used with ${skName(n.q)} (${skIngName(n.pair[0])} and ${skIngName(n.pair[1])} don't mix)${r.when === 'pm' ? ', so it gets a night of its own' : r.when === 'am' ? '; it goes on at night instead' : ''}.`);
  const spfLast = r.when === 'am' && r.steps.length && !r.steps.some(s => { const p = skById(s.p); return p && (p.step === 'sunscreen' || (p.ingredients || []).includes('spf')); });
  return `<article class="card sk-routine${r.alt ? ' alt' : ''}">
    <div class="row"><b class="sk-title">${esc(r.name)}</b>${r.name === skWhenName(r.when) ? '' : `<span class="small muted">${esc(skWhenName(r.when))}</span>`}<span class="grow"></span>
      ${saved ? `<button type="button" class="btn sm" data-sk-edit-r="${esc(r.id)}">Edit</button>` : `<button type="button" class="btn sm" data-sk-save="${i}">Save as my routine</button>`}</div>
    ${rows ? `<ol class="sk-steps">${rows}</ol>` : '<p class="small muted">No steps yet.</p>'}
    ${r.alt ? '<p class="small muted">Swap this in for Night on the nights you exfoliate.</p>' : ''}
    ${r.off ? '<p class="small muted">The start of Night on days you wear make-up: take it off first, then carry on with the rest.</p>' : ''}
    ${[...notes, ...clashes.map(c => `${c} shouldn't share a routine: move one to the other time of day or to alternate nights.`), ...(spfLast ? ['No sunscreen in this morning routine: add one as the last step.'] : [])].map(t => `<p class="small sk-warn">${esc(t)}</p>`).join('')}
  </article>`;
}

function renderSkincare() {
  const ps = skProducts(), goals = skGoals(), type = doc.settings.skinType, sug = skSuggest(), gaps = skGaps(), saved = doc.routines.slice().sort((a, b) => (a.when === 'am' ? 0 : 1) - (b.when === 'am' ? 0 : 1) || (a.name || '').localeCompare(b.name || ''));
  const cautions = [...new Set(ps.flatMap(p => p.ingredients || []))].map(skIng).filter(i => i && i.caution);
  return `<div class="sk-view stack">
  <section class="stack"><h2 style="margin:0">Your skin</h2>
    <div class="row small muted" style="margin:0">Skin type</div>
    <div class="chips" role="group" aria-label="Skin type">${K.skinTypes.map(t => `<button type="button" class="chip" data-sk-type="${esc(t.id)}" aria-pressed="${type === t.id}" title="${esc(t.tell)}">${esc(t.name)}</button>`).join('')}</div>
    <div class="row small muted" style="margin:0">What you'd like help with</div>
    <div class="chips" role="group" aria-label="Goals">${K.skinGoals.map(g => `<button type="button" class="chip" data-sk-goal="${esc(g.id)}" aria-pressed="${goals.includes(g.id)}" title="${esc(g.tell)}">${esc(g.name)}</button>`).join('')}</div>
    ${type ? `<p class="small muted" style="margin:0">${esc(K.byId.skinTypes.get(type).tip)}</p>` : ''}
  </section>
  <section class="stack"><div class="row"><h2 style="margin:0">Your products <span class="count">${ps.length || ''}</span></h2><span class="grow"></span><button type="button" class="btn primary" data-sk-add>Add a product</button></div>
    ${ps.length ? `<ul class="sk-list">${ps.map(p => `<li><button type="button" class="sk-item${skCover(p) ? ' has-ph' : ''}" data-sk-edit="${esc(p.id)}">${skCover(p) ? `<img alt="" data-photo="${esc(skCover(p).id)}">` : ''}<b>${esc(skName(p))}</b><span class="small muted">${esc(skStep(p.step).name)} · ${esc(skWhenName(skWhen(p)))}</span>
      ${(p.ingredients || []).length ? `<span class="sk-pills">${p.ingredients.map(i => `<i>${esc(skIngName(i))}</i>`).join('')}</span>` : ''}</button></li>`).join('')}</ul>`
      : '<p class="small muted">Add the cleansers, serums, creams and sunscreens you use, with their key ingredients, and routines are suggested from them.</p>'}
  </section>
  ${sug.length ? `<section class="stack"><h2 style="margin:0">Suggested routines</h2><p class="small muted" style="margin:0">From your products${goals.length ? ' and goals' : ''}, in the order they go on. A guide, not medical advice: patch-test new products, and see a dermatologist for anything that worries you.</p>
    <div class="sk-grid">${sug.map((r, i) => skRoutineCard(r, i, false)).join('')}</div>
    ${cautions.map(i => `<p class="small sk-warn"><b>${esc(skIngName(i.id))}:</b> ${esc(i.caution)}</p>`).join('')}</section>` : ''}
  ${gaps.length ? `<section class="stack"><h2 style="margin:0">Worth adding</h2><ul class="sk-gaps">${gaps.map(g => `<li><b>${esc(g.what)}</b><span class="small muted">${esc(g.why)}</span></li>`).join('')}</ul></section>` : ''}
  <section class="stack"><div class="row"><h2 style="margin:0">Your routines <span class="count">${saved.length || ''}</span></h2><span class="grow"></span><button type="button" class="btn" data-sk-new-r>New routine</button></div>
    ${saved.length ? `<div class="sk-grid">${saved.map((r, i) => skRoutineCard(r, i, true)).join('')}</div>` : '<p class="small muted">Save a suggestion, or start one yourself: Day, Night, Exfoliate night, whatever you like.</p>'}</section>
</div>`;
}

// A product: what it is, when it goes on, and its key ingredients (typed or picked)
let skEditing = null;
function skForm(p) {
  skEditing = p; const isNew = !skById(p.id);
  const brands = [...new Set(doc.skincare.map(x => x.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  openDrawer(`<h2>${isNew ? 'Add a skincare product' : esc(skName(p))}</h2>
  <div class="thumbs" id="skThumbs">${(p.photos || []).map(ph => `<figure><img alt="" class="zoomable" data-photo="${esc(ph.id)}"><button type="button" class="rm" data-sk-rmphoto="${esc(ph.id)}" aria-label="Remove photo">×</button>${cropBtn(ph.id)}</figure>`).join('')}</div>
  <div class="row"><button type="button" class="btn sm" data-sk-photo>Add photo</button><span class="small muted">A photo helps tell bottles apart. The first one shows in your list.</span></div>
  <form class="form" id="skForm">
    <label class="field">What it is<select name="step">${K.skincareSteps.map(s => `<option value="${esc(s.id)}"${p.step === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <div class="two"><label class="field">Brand<input type="text" name="brand" value="${esc(p.brand || '')}" list="dlSkBrand" autocomplete="off"></label>
    <label class="field">Name<input type="text" name="name" value="${esc(p.name || '')}" autocomplete="off"></label></div>
    <datalist id="dlSkBrand">${brands.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist>
    <fieldset><legend>Key ingredients</legend>
      <div class="chips" id="skIngs">${K.skincareIngredients.map(i => `<label class="chip-check"><input type="checkbox" name="ing" value="${esc(i.id)}"${(p.ingredients || []).includes(i.id) ? ' checked' : ''}> ${esc(skIngName(i.id))}</label>`).join('')}</div>
      <label class="field" style="margin-top:8px">Or paste the ingredient list <span class="small muted">(it ticks the ones it knows)</span><textarea id="skPaste" rows="2" placeholder="Aqua, Glycerin, Niacinamide…"></textarea></label></fieldset>
    <label class="field">When you use it<select name="when"><option value="">${esc(skWhenName(skStep(p.step).when))} (usual)</option>${[['am', 'Morning'], ['pm', 'Night'], ['both', 'Morning and night']].map(([k, n]) => `<option value="${k}"${p.when === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="field">Notes<textarea name="notes" rows="2">${esc(p.notes || '')}</textarea></label>
    <div class="row"><button type="submit" class="btn primary">Save</button>${isNew ? '' : `<span class="grow" style="flex:1"></span><button type="button" class="btn danger" data-sk-del="${esc(p.id)}">Delete</button>`}</div>
  </form>`);
}
// A saved routine: name, morning or night, and its steps in order (move, remove, add, how often)
let skREditing = null;
function skRForm(r) {
  skREditing = r; const isNew = !doc.routines.some(x => x.id === r.id);
  const avail = skProducts().filter(p => !r.steps.some(s => s.p === p.id));
  const clashes = skRoutineClashes(r);
  openDrawer(`<h2>${isNew ? 'New routine' : esc(r.name || 'Routine')}</h2>
  <form class="form" id="skRForm">
    <div class="two"><label class="field">Name<input type="text" name="name" value="${esc(r.name || '')}" placeholder="Day, Night, Exfoliate night…" autocomplete="off"></label>
    <label class="field">When<select name="when">${[['am', 'Morning'], ['pm', 'Night']].map(([k, n]) => `<option value="${k}"${r.when === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <fieldset><legend>Steps</legend><ol class="sk-steps sk-edit">${r.steps.map((s, k) => { const p = skById(s.p); return `<li><span class="sk-n">${k + 1}</span><div class="grow"><b>${esc(p ? skName(p) : 'A product you deleted')}</b>
      <input type="text" class="sk-freq" data-sk-freq="${k}" value="${esc(s.freq || '')}" placeholder="Every time" aria-label="How often"></div>
      <button type="button" class="btn ghost sm" data-sk-move="${k},-1" aria-label="Move up"${k ? '' : ' disabled'}>↑</button><button type="button" class="btn ghost sm" data-sk-move="${k},1" aria-label="Move down"${k < r.steps.length - 1 ? '' : ' disabled'}>↓</button><button type="button" class="btn ghost sm" data-sk-drop="${k}" aria-label="Remove">✕</button></li>`; }).join('')}</ol>
      ${avail.length ? `<div class="row"><select id="skAddStep" aria-label="Add a product"><option value="">Add a product…</option>${avail.map(p => `<option value="${esc(p.id)}">${esc(skName(p))} (${esc(skStep(p.step).name)})</option>`).join('')}</select><button type="button" class="btn sm" data-sk-sort>Put in the usual order</button></div>` : ''}
      ${clashes.map(c => `<p class="small sk-warn">${esc(c)} shouldn't share a routine.</p>`).join('')}</fieldset>
    <div class="row"><button type="submit" class="btn primary">Save</button>${isNew ? '' : `<span class="grow" style="flex:1"></span><button type="button" class="btn danger" data-sk-del-r="${esc(r.id)}">Delete</button>`}</div>
  </form>`);
}
const skRRead = () => { const f = $('#skRForm'); if (!f) return skREditing; const d = new FormData(f); return { ...skREditing, name: String(d.get('name') || '').trim(), when: d.get('when') === 'pm' ? 'pm' : 'am', steps: skREditing.steps.map((s, k) => { const i = $(`[data-sk-freq="${k}"]`); const fq = i ? i.value.trim() : s.freq; return { p: s.p, ...(fq ? { freq: fq } : {}) }; }) }; };

document.addEventListener('click', e => {
  const t = e.target.closest('[data-sk-photo],[data-sk-rmphoto],[data-sk-type],[data-sk-goal],[data-sk-add],[data-sk-edit],[data-sk-del],[data-sk-save],[data-sk-new-r],[data-sk-edit-r],[data-sk-del-r],[data-sk-move],[data-sk-drop],[data-sk-sort]'); if (!t) return;
  const d = t.dataset;
  if (d.skPhoto !== undefined) return $('#skIn').click();
  if (d.skRmphoto && skEditing) return skRmPhoto(d.skRmphoto);
  if (d.skType) { setSetting('skinType', doc.settings.skinType === d.skType ? undefined : d.skType); return render(); }
  if (d.skGoal) { const g = skGoals(); setSetting('skinGoals', g.includes(d.skGoal) ? g.filter(x => x !== d.skGoal) : [...g, d.skGoal]); return render(); }
  if (d.skAdd !== undefined) return skForm({ id: uid(), step: 'cleanser', ingredients: [] });
  if (d.skEdit) { const p = skById(d.skEdit); if (p) skForm({ ...p }); return; }
  if (d.skDel) { if (!confirm('Delete this product and its photos? It also leaves any routine it is in.')) return; const gone = (skById(d.skDel) || {}).photos || []; gone.forEach(x => Photos.drop(x.id)); GPhotos.unlink(gone); remove('skincare', d.skDel); doc.routines.filter(r => r.steps.some(s => s.p === d.skDel)).forEach(r => put('routines', { ...r, steps: r.steps.filter(s => s.p !== d.skDel) })); closeDrawer(); return render(); }
  if (d.skSave !== undefined) { const r = skSuggest()[+d.skSave]; if (!r) return; const name = doc.routines.some(x => x.name === r.name) ? `${r.name} ${doc.routines.filter(x => x.name.startsWith(r.name)).length + 1}` : r.name; put('routines', { id: uid(), name, when: r.when, steps: r.steps }); toast(`Saved as ${name}`); return render(); }
  if (d.skNewR !== undefined) return skRForm({ id: uid(), name: '', when: new Date().getHours() < 15 ? 'am' : 'pm', steps: [] });
  if (d.skEditR) { const r = doc.routines.find(x => x.id === d.skEditR); if (r) skRForm({ ...r, steps: r.steps.map(s => ({ ...s })) }); return; }
  if (d.skDelR) { if (!confirm('Delete this routine?')) return; remove('routines', d.skDelR); closeDrawer(); return render(); }
  if (d.skMove) { const r = skRRead(), [k, dir] = d.skMove.split(',').map(Number), st = [...r.steps]; [st[k], st[k + dir]] = [st[k + dir], st[k]]; return skRForm({ ...r, steps: st }); }
  if (d.skDrop) { const r = skRRead(); return skRForm({ ...r, steps: r.steps.filter((_, k) => k !== +d.skDrop) }); }
  if (d.skSort !== undefined) { const r = skRRead(); return skRForm({ ...r, steps: [...r.steps].sort((a, b) => skStep((skById(a.p) || {}).step).order - skStep((skById(b.p) || {}).step).order) }); }
});
document.addEventListener('change', e => {
  if (e.target.name === 'step' && e.target.closest('#skForm')) { const o = $('#skForm [name="when"] option[value=""]'); if (o) o.textContent = `${skWhenName(skStep(e.target.value).when)} (usual)`; return; }
  if (e.target.id === 'skAddStep' && e.target.value) { const r = skRRead(), p = skById(e.target.value); return skRForm({ ...r, steps: [...r.steps, { p: e.target.value, ...(skFreq(p) ? { freq: skFreq(p) } : {}) }] }); }
});
// Pasting an ingredient list ticks the key ingredients it names
document.addEventListener('input', e => {
  if (e.target.id !== 'skPaste') return;
  const txt = e.target.value.toLowerCase();
  K.skincareIngredients.forEach(i => { if (i.aka.some(a => new RegExp(`(^|[^a-z])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(txt))) { const c = $(`#skIngs input[value="${i.id}"]`); if (c) c.checked = true; } });
});
// What the open product form holds now (its photos live on skEditing)
function skRead() {
  const f = $('#skForm'); if (!f) return skEditing; const d = new FormData(f), w = d.get('when');
  const p = { ...skEditing, step: d.get('step'), brand: String(d.get('brand') || '').trim() || undefined, name: String(d.get('name') || '').trim() || undefined, ingredients: d.getAll('ing'), notes: String(d.get('notes') || '').trim() || undefined };
  if (w) p.when = w; else delete p.when;
  return p;
}
async function skTake(files) {
  const imgs = [...files].filter(isImage); if (!imgs.length) return toast('Only photos can be added (JPEG, PNG, WebP, HEIC).');
  const p = skEditing ? skRead() : { id: uid(), step: 'cleanser', ingredients: [] };
  const { add, dups } = await photoIntake(imgs, p);
  for (const { file, sig } of add) p.photos = [...(p.photos || []), { id: await Photos.add(file), role: 'skincare', ...sigOf(sig) }];
  skForm(p);
  if (dups.length) return photoDups(dups);
}
function skRmPhoto(pid) {
  const p = skRead(), gone = (p.photos || []).filter(x => x.id === pid);
  p.photos = (p.photos || []).filter(x => x.id !== pid);
  gone.forEach(x => Photos.drop(x.id)); GPhotos.unlink(gone);
  const saved = skById(p.id); if (saved) put('skincare', { ...saved, photos: (saved.photos || []).filter(x => x.id !== pid) });
  skForm(p);
}
function skClosed() { // from closeDrawer(): a new product that was never saved takes its photos with it
  const p = skEditing; skEditing = null; skREditing = null;
  if (p && !skById(p.id)) (p.photos || []).forEach(x => Photos.drop(x.id));
}
$('#skIn').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) skTake(f); });
// On the Skincare view, or with a skincare product open, dropped photos go to skincare
const skDropHere = () => skEditing || (tab === 'cosmetics' && cosF().view === 'skin' && !$('#layer').innerHTML);
addEventListener('dragenter', e => { if (isFileDrag(e) && skDropHere()) setTimeout(() => { const p = $('#dropOverlay p'); if (p) p.textContent = skEditing ? 'Drop to add the photos to this product' : 'Drop to add a skincare product with these photos'; }); });
addEventListener('drop', e => {
  if (!isFileDrag(e) || !skDropHere()) return;
  e.preventDefault(); e.stopImmediatePropagation(); dragDepth = 0; const d = $('#dropOverlay'); if (d) d.remove();
  skTake(e.dataTransfer.files);
}, true);
document.addEventListener('submit', e => {
  if (e.target.id === 'skForm') {
    e.preventDefault(); const p = skRead(); skEditing = p;
    if (!skById(p.id)) p.added = now();
    put('skincare', p); skEditing = null; closeDrawer(); render(); toast('Saved');
  } else if (e.target.id === 'skRForm') {
    e.preventDefault(); const r = skRRead(); if (!r.name) r.name = r.when === 'am' ? 'Morning' : 'Night';
    put('routines', r); closeDrawer(); render(); toast('Routine saved');
  }
});
