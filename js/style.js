'use strict';
/* ---------- Kibbe-inspired style type ---------- */
// The Kibbe tab. Type: a questionnaire (data/style-quiz.json) about body and face lines suggests a type from
// data/style-types.json, saved when chosen. Recipes: for your type or any other you pick to try, its lines, fabrics, details, pattern
// guidance and outfit templates filled from the closet.
// Like the Colour tab, only the type id is saved, as settings.styleType; answers live in ST while the page is open and
// nothing leaves the device. All guidance text is original to this app.
// view: the Type or Recipes page (remembered on this device); browse: the type Recipes shows, never saved
const ST = { answers: {}, view: lsGet('wardrobe.kibbeView') === 'recipes' ? 'recipes' : 'type', browse: '' };
const ST_AXES = ['length', 'breadth', 'sharp', 'soft'];
const ST_FAMILY = { dramatic: 'Dramatic', natural: 'Natural', classic: 'Classic', gamine: 'Gamine', romantic: 'Romantic' };
const ST_GUIDE = 'A guide, not a box. These types describe the lines of a body and face, not gender, size or personality, and many people sit between two. Try the suggestions on, trust the mirror, and wear what makes you feel like yourself.';
const ST_ABOUT = 'Kibbe-inspired: built on the idea of balancing sharp and soft, long and compact lines, popularised by stylist David Kibbe. Not affiliated with or endorsed by him; every description, question and template here is written for this app.';
// Each axis is the average of the answers that say something about it
function stScores(answers = ST.answers) {
  const sum = {}, cnt = {}; ST_AXES.forEach(a => { sum[a] = 0; cnt[a] = 0; });
  let n = 0;
  K.styleQuiz.forEach(q => { const o = q.options.find(x => x.id === answers[q.id]); if (!o) return; n++; ST_AXES.forEach(a => { if (typeof o[a] === 'number') { sum[a] += o[a]; cnt[a]++; } }); });
  const out = { n }; ST_AXES.forEach(a => { out[a] = cnt[a] ? sum[a] / cnt[a] : 0; });
  return out;
}
const stRank = sc => K.styleTypes.map(s => ({ s, d: Math.hypot(...ST_AXES.map(a => s.traits[a] - sc[a])) })).sort((a, b) => a.d - b.d);
const stLean = sc => [sc.length > 0.3 ? 'long' : sc.length < -0.3 ? 'compact' : 'medium length', sc.breadth > 0.3 ? 'broad' : sc.breadth < -0.3 ? 'narrow' : '',
  sc.sharp > 0.3 ? 'sharp' : sc.sharp < -0.3 ? 'unangular' : '', sc.soft > 0.3 ? 'curved' : sc.soft < -0.3 ? 'straight' : ''].filter(Boolean);
function stResult() {
  const sc = stScores();
  if (sc.n < 4) return `<p class="small muted">Answer at least four questions to see a suggestion.${sc.n ? ` ${sc.n} answered so far.` : ''}</p>`;
  const top = stRank(sc).slice(0, 3), cur = doc.settings.styleType;
  return `<h3>Suggestion</h3><p>Your answers lean <b>${esc(stLean(sc).join(', '))}</b>.</p>
    <div class="stack cs-picks">${top.map((x, i) => `<div class="row cs-pick"><b>${esc(x.s.name)}</b><span class="small muted">${i === 0 ? 'Closest' : x.d - top[0].d < 0.15 ? 'Also close' : 'Next closest'} · ${esc(x.s.essence)}</span><span class="grow"></span>
      ${cur === x.s.id ? '<span class="small muted">Your type</span>' : `<button type="button" class="btn sm${i === 0 ? ' primary' : ''}" data-st-use="${esc(x.s.id)}">Use this</button>`}</div>`).join('')}</div>
    <p class="small muted">${ST_GUIDE}</p>`;
}
function stQuiz() {
  return `<p class="small muted">Answer from how you look and how clothes behave on you, not how you'd like them to. Skip anything you aren't sure of. Your answers aren't saved; only the type you choose is.</p>
    ${K.styleQuiz.map(q => `<fieldset><legend>${esc(q.question)}</legend>${q.help ? `<p class="small muted">${esc(q.help)}</p>` : ''}
      <div class="chips">${q.options.map(o => `<label class="cs-opt"><input type="radio" name="st-${esc(q.id)}" value="${esc(o.id)}" data-st-q="${esc(q.id)}"${ST.answers[q.id] === o.id ? ' checked' : ''}>${esc(o.label)}</label>`).join('')}</div></fieldset>`).join('')}
    <div class="row"><button type="button" class="btn ghost sm" data-st-act="reset">Clear answers</button></div>
    <div id="stResult" class="stack" aria-live="polite">${stResult()}</div>`;
}
// Closet items that can fill a template piece: its types, or anything in a category it names. With a colour season,
// items in the palette come first.
function stFits(piece, palette) {
  const ok = it => piece.types.includes(it.type) || piece.types.includes(typeGroup(it.type));
  const xs = doc.items.filter(it => visible(it) && ok(it));
  return palette ? [...xs.filter(it => palette.has(it.id)), ...xs.filter(it => !palette.has(it.id))] : xs;
}
const stPalette = () => { const s = K.byId.colourSeasons.get(doc.settings.colourSeason); return s ? new Set(csCloset(s).in.map(it => it.id)) : null; };
const ST_THUMBS = 6;
function stThumb(it, inPal) {
  const p = coverPhoto(it), t = esc(itemLabel(it)) + (inPal ? ' (in your colours)' : '');
  return p ? `<button type="button" class="wthumb${inPal ? ' st-pal' : ''}" data-zoom="${esc(p.id)}" data-zoom-item="${esc(it.id)}" title="${t}" aria-label="Look closer at ${t}"><img alt="" data-photo="${esc(p.id)}"></button>`
    : `<button type="button" class="btn sm ghost st-noph${inPal ? ' st-pal' : ''}" data-item="${esc(it.id)}" title="${t}">${esc(itemLabel(it))}</button>`;
}
function stOutfits(t) {
  const pal = stPalette(), any = doc.items.some(visible);
  return t.outfits.map(o => {
    const rows = o.pieces.map(p => { const xs = stFits(p, pal); return { p, xs }; }), have = rows.filter(r => r.xs.length).length;
    return `<article class="st-tpl"><div class="row"><h3>${esc(o.name)}</h3><span class="small muted">${esc(o.when)}</span><span class="grow"></span>
      ${any ? `<span class="small muted">${have} of ${rows.length} in your closet</span>` : ''}</div>
      <ul class="st-pieces">${rows.map(({ p, xs }) => `<li><span>${esc(p.label)}</span>${any ? `<span class="wthumbs">${xs.length ? xs.slice(0, ST_THUMBS).map(it => stThumb(it, pal && pal.has(it.id))).join('') + (xs.length > ST_THUMBS ? `<span class="more-n">+${xs.length - ST_THUMBS}</span>` : '') : '<span class="small muted">Nothing yet</span>'}</span>` : ''}</li>`).join('')}</ul>
      ${o.tip ? `<p class="small muted">${esc(o.tip)}</p>` : ''}
      ${have ? `<div class="row"><button type="button" class="btn sm" data-st-outfit="${esc(o.id)}">Start an outfit from this</button></div>` : ''}</article>`;
  }).join('');
}
const stList = xs => `<ul class="st-list">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const ST_SCALE = { small: 'Small', medium: 'Medium', large: 'Large' };
// Three dots of growing size, the type's scale filled in
const stScale = s => `<span class="st-scale" role="img" aria-label="Pattern scale: ${ST_SCALE[s].toLowerCase()}">${Object.keys(ST_SCALE).map((k, i) => `<i class="${k === s ? 'on' : ''}" style="--d:${8 + i * 6}px"></i>`).join('')}<b>${ST_SCALE[s]}</b></span>`;
function stPicker(cur) {
  return `<section class="panel stack"><h3>Pick your type yourself</h3>
    <p class="small muted">Already know it, or feel another one fits better? Choose it here; it replaces any suggestion.</p>
    <label class="sr-only" for="stPick">Style type</label><select id="stPick"><option value="">Not chosen</option>${Object.entries(ST_FAMILY).map(([f, name]) => `<optgroup label="${name}">${K.styleTypes.filter(s => s.family === f).map(s => `<option value="${esc(s.id)}"${cur && cur.id === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('')}</select></section>`;
}
// All ten in one list: each opens its recipes to try, without changing the saved type
const stBrowse = () => `<details class="panel more"><summary>All ten types at a glance</summary><ul class="st-glance">${K.styleTypes.map(s => `<li><button type="button" class="linkish" data-st-try="${esc(s.id)}"><b>${esc(s.name)}</b></button> <span class="small muted">${esc(s.essence)}</span></li>`).join('')}</ul><p class="small muted">Opens its recipes to try; your type stays as it is.</p></details>`;
// Type: the quiz and the saved type (settings.styleType)
function stTypeView() {
  const cur = K.byId.styleTypes.get(doc.settings.styleType);
  if (!cur) return `<section class="panel stack"><h2>Find your style type</h2>
      <p>This looks at the lines of your body and face: long or compact, sharp or rounded, narrow or broad. It suggests one of ten Kibbe-inspired types; <i>Recipes</i> then shows the shapes, fabrics, patterns and outfits that tend to work with those lines.</p>
      <p class="small muted">${ST_GUIDE}</p></section>
    <section class="panel stack"><h3>Questions</h3>${stQuiz()}</section>
    ${stPicker(null)}${stBrowse()}`;
  return `<section class="panel stack"><div class="row"><h2>${esc(cur.name)}</h2><span class="small muted">Your type · ${ST_FAMILY[cur.family]} family · Kibbe-inspired</span></div>
      <p class="st-essence">${esc(cur.essence)}</p><p>${esc(cur.summary)}</p>
      <div class="row"><button type="button" class="btn primary sm" data-st-try="${esc(cur.id)}">See its recipes</button></div>
      <p class="small muted">${ST_GUIDE}</p></section>
    <details class="panel more"${Object.keys(ST.answers).length ? ' open' : ''}><summary>Take the quiz again</summary><div class="stack" style="margin-top:12px">${stQuiz()}</div></details>
    ${stPicker(cur)}${stBrowse()}`;
}
// Recipes: guidance for any type. The one shown is ST.browse (starts as your type), kept only while the page is open.
function stRecipesView() {
  const mine = K.byId.styleTypes.get(doc.settings.styleType), cur = K.byId.styleTypes.get(ST.browse) || mine;
  const sel = `<section class="panel stack"><label class="field">Recipes for<select id="stBrowse">${cur ? '' : '<option value="">Choose a type</option>'}${Object.entries(ST_FAMILY).map(([f, name]) => `<optgroup label="${name}">${K.styleTypes.filter(s => s.family === f).map(s => `<option value="${esc(s.id)}"${cur && cur.id === s.id ? ' selected' : ''}>${esc(s.name)}${mine && mine.id === s.id ? ' (your type)' : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>
    ${!mine ? '<p class="small muted">Try any type here. To find yours, take the quiz under <i>Type</i>.</p>' : cur && cur.id !== mine.id ? `<p class="small muted">Trying ${esc(cur.name)}. Your type is still ${esc(mine.name)}. <button type="button" class="linkish" data-st-try="${esc(mine.id)}">Back to ${esc(mine.name)}</button></p>` : '<p class="small muted">Pick any other type to try its recipes; your type stays as it is.</p>'}</section>`;
  if (!cur) return sel;
  const pt = cur.patterns, season = K.byId.colourSeasons.get(doc.settings.colourSeason);
  return `${sel}
    <section class="panel stack"><div class="row"><h2>${esc(cur.name)}</h2><span class="small muted">${ST_FAMILY[cur.family]} family · Kibbe-inspired</span></div>
      <p class="st-essence">${esc(cur.essence)}</p>
      <div class="st-cols"><div><h3>Lines that work</h3>${stList(cur.lines)}</div><div><h3>Fabrics</h3>${stList(cur.fabrics)}</div>
      <div><h3>Details</h3>${stList(cur.details)}</div><div><h3>Harder to wear</h3>${stList(cur.harder)}</div></div></section>
    <section class="panel stack"><div class="row"><h2>Patterns</h2><span class="grow"></span>${stScale(pt.scale)}</div>
      <p>${esc(pt.summary)}</p>
      <div class="st-cols"><div><h3>Try</h3>${stList(pt.try)}</div><div><h3>Go easy on</h3>${stList(pt.skip)}</div></div>
      <p class="small muted">Scale is about the size of the motif and the space between them, measured against your own features. Contrast matters too: a print that's much louder or quieter than your colouring tends to wear you.${season ? '' : ' Pick a colour season on the Colour tab to bring your palette in.'}</p></section>
    <section class="panel stack"><h2>Outfit templates</h2>
      <p class="small muted">Recipes, not rules. Each piece shows what you already own of that kind${season ? `, with pieces in your ${esc(season.name)} colours first (outlined)` : ''}. <i>Start an outfit</i> picks one of each so you can swap things in the outfit panel.</p>
      ${stOutfits(cur)}</section>`;
}
function renderStyle() {
  const views = `<nav class="tabs subtabs" role="tablist" aria-label="Kibbe">${[['type', 'Type'], ['recipes', 'Recipes']].map(([k, n]) => `<button type="button" role="tab" data-st-view="${k}" aria-selected="${ST.view === k}">${n}</button>`).join('')}</nav>`;
  $('#main').innerHTML = `${views}<div class="stack">${ST.view === 'recipes' ? stRecipesView() : stTypeView()}<p class="small muted st-about">${ST_ABOUT}</p></div>`;
}
function stUse(id) { setSetting('styleType', id); ST.browse = ''; render(); scrollTo({ top: 0 }); toast(id ? `${kname('styleTypes', id)} is your type` : 'Type cleared'); }
// One closet item for each piece that has any, never the same item twice; palette items first
function stStartOutfit(oid) {
  const t = K.byId.styleTypes.get(ST.browse) || K.byId.styleTypes.get(doc.settings.styleType), o = t && t.outfits.find(x => x.id === oid); if (!o) return;
  const pal = stPalette(), used = new Set();
  o.pieces.forEach(p => { const it = stFits(p, pal).find(x => !used.has(x.id)); if (it) used.add(it.id); });
  outfitForm({ id: uid(), name: o.name, items: [...used] });
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.stQ) { ST.answers[t.dataset.stQ] = t.value; const r = $('#stResult'); if (r) r.innerHTML = stResult(); }
  else if (t.id === 'stPick') stUse(t.value);
  else if (t.id === 'stBrowse') { ST.browse = t.value; render(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-st-act],[data-st-use],[data-st-outfit],[data-st-view],[data-st-try]'); if (!t) return;
  const d = t.dataset;
  if (d.stUse) return stUse(d.stUse);
  if (d.stView) { ST.view = d.stView; lsSet('wardrobe.kibbeView', ST.view); return render(); }
  if (d.stTry) { ST.browse = d.stTry; ST.view = 'recipes'; lsSet('wardrobe.kibbeView', ST.view); render(); return scrollTo({ top: 0 }); }
  if (d.stOutfit) return stStartOutfit(d.stOutfit);
  if (d.stAct === 'reset') { ST.answers = {}; return render(); }
});
