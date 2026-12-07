'use strict';
/* ---------- Kibbe-inspired style type ---------- */
// The Style tab's Kibbe pages (the essence pages are js/essence.js). Type: a questionnaire (data/style-quiz.json) about body and face lines suggests a type from
// data/style-types.json, saved when chosen. Recipes: for your type or any other you pick to try, its lines, fabrics, details, pattern
// guidance and outfit templates filled from the closet.
// Like the Colour tab, only the type id is saved, as settings.styleType; answers live in ST while the page is open and
// nothing leaves the device. All guidance text is original to this app.
// view: the Type or Recipes page (remembered on this device); browse: the type Recipes shows, never saved
// The Style tab's four pages: type and recipes (Kibbe), essence and erecipes (style essences, js/essence.js)
const ST_VIEWS = [['type', 'Kibbe'], ['recipes', 'Kibbe recipes'], ['essence', 'Essence'], ['erecipes', 'Essence recipes']];
const ST = { answers: {}, view: ST_VIEWS.some(v => v[0] === lsGet('wardrobe.kibbeView')) ? lsGet('wardrobe.kibbeView') : 'type', browse: '', picks: {} };
// A template's owner from the key in its picks: an essence id carries 'e:' in front
const stOwner = k => k.startsWith('e:') ? K.byId.essences.get(k.slice(2)) : K.byId.styleTypes.get(k);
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
// Picks for "Start an outfit": ST.picks['type/outfit'][piece] (pre is 'e:' for an essence) is an item id, or null for none; unset means the default,
// the first fitting item not already picked for an earlier piece. Kept only while the page is open.
function stChosen(t, o, pal, pre = '') {
  const mine = ST.picks[`${pre}${t.id}/${o.id}`] || [], used = new Set();
  return o.pieces.map((p, i) => {
    if (mine[i] !== undefined) { if (mine[i]) used.add(mine[i]); return mine[i]; }
    const it = stFits(p, pal).find(x => !used.has(x.id)); if (it) used.add(it.id); return it ? it.id : null;
  });
}
function stThumb(it, inPal, pick, on) {
  const p = coverPhoto(it), t = esc(itemLabel(it)) + (inPal ? ' (in your colours)' : ''), a = `data-st-pick="${esc(pick)}" aria-pressed="${on}" title="${t}"`;
  return p ? `<button type="button" class="wthumb${inPal ? ' st-pal' : ''}" ${a} aria-label="${on ? 'Picked: ' : 'Pick '}${t}"><img alt="" data-photo="${esc(p.id)}"></button>`
    : `<button type="button" class="btn sm ghost st-noph${inPal ? ' st-pal' : ''}" ${a}>${esc(itemLabel(it))}</button>`;
}
function stOutfits(t, pre = '') {
  const pal = stPalette(), any = doc.items.some(visible);
  return t.outfits.map(o => {
    const rows = o.pieces.map(p => ({ p, xs: stFits(p, pal) })), have = rows.filter(r => r.xs.length).length, chosen = stChosen(t, o, pal, pre), n = new Set(chosen.filter(Boolean)).size;
    return `<article class="st-tpl"><div class="row"><h3>${esc(o.name)}</h3><span class="small muted">${esc(o.when)}</span><span class="grow"></span>
      ${any ? `<span class="small muted">${have} of ${rows.length} in your closet</span>` : ''}</div>
      <ul class="st-pieces">${rows.map(({ p, xs }, i) => `<li><span>${esc(p.label)}</span>${any ? `<span class="wthumbs st-row${chosen[i] ? ' has-pick' : ''}">${xs.length ? xs.map(it => stThumb(it, pal && pal.has(it.id), `${pre}${t.id}/${o.id}/${i}/${it.id}`, chosen[i] === it.id)).join('') : '<span class="small muted">Nothing yet</span>'}</span>` : ''}</li>`).join('')}</ul>
      ${o.tip ? `<p class="small muted">${esc(o.tip)}</p>` : ''}
      ${have ? `<div class="row"><button type="button" class="btn sm${n ? ' primary' : ''}" data-st-outfit="${esc(`${pre}${t.id}/${o.id}`)}"${n ? '' : ' disabled'}>Start an outfit with ${n === 1 ? 'this piece' : `these ${n}`}</button><span class="small muted">Tap an item to pick it for its row, again to leave the row out.</span></div>` : ''}</article>`;
  }).join('');
}
const stList = xs => `<ul class="st-list">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const ST_SCALE = { small: 'Small', medium: 'Medium', large: 'Large' };
// Three dots of growing size, the type's scale filled in
const stScale = s => `<span class="st-scale" role="img" aria-label="Pattern scale: ${ST_SCALE[s].toLowerCase()}">${Object.keys(ST_SCALE).map((k, i) => `<i class="${k === s ? 'on' : ''}" style="--d:${8 + i * 6}px"></i>`).join('')}<b>${ST_SCALE[s]}</b></span>`;
// The ten types as figures, five family columns with each pair stacked. On Type a tap makes it your type (pick);
// on Recipes it shows that type's recipes (show) without changing your type. Neither changes the page.
function stGrid(mode, sel) {
  const mine = doc.settings.styleType;
  return `<ul class="st-gallery">${K.styleTypes.map(s => `<li><button type="button" class="st-card${s.id === mine ? ' mine' : ''}" data-st-${mode}="${esc(s.id)}" aria-pressed="${s.id === sel}">${stFigure(s)}${stFigure(s, 'one', 0)}<b>${esc(s.name)}</b><span>${esc(s.essence)}</span>${mode === 'show' && s.id === mine ? '<i class="st-yours">Yours</i>' : ''}</button></li>`).join('')}</ul>`;
}
const stPicker = cur => `<section class="panel stack"><div class="row"><h3>Pick your type yourself</h3><span class="grow"></span>${cur ? '<button type="button" class="btn ghost sm" data-st-act="clear">Clear my type</button>' : ''}</div>
  <p class="small muted">Already know it, or feel another one fits better? Tap its figure; it replaces any suggestion. Each is drawn in your skin and hair colours.</p>${stGrid('pick', cur && cur.id)}</section>`;
// Type: the quiz and the saved type (settings.styleType)
function stTypeView() {
  const cur = K.byId.styleTypes.get(doc.settings.styleType);
  if (!cur) return `<section class="panel stack"><h2>Find your style type</h2>
      <p>This looks at the lines of your body and face: long or compact, sharp or rounded, narrow or broad. It suggests one of ten Kibbe-inspired types; <i>Kibbe recipes</i> then shows the shapes, fabrics, patterns and outfits that tend to work with those lines.</p>
      <p class="small muted">${ST_GUIDE}</p></section>
    <section class="panel stack"><h3>Questions</h3>${stQuiz()}</section>
    ${stPicker(null)}`;
  return `<section class="panel st-hero">${stFigure(cur, 'lg')}<div class="stack"><div class="row"><h2>${esc(cur.name)}</h2><span class="small muted">Your type · ${ST_FAMILY[cur.family]} family · Kibbe-inspired</span></div>
      <p class="st-essence">${esc(cur.essence)}</p><p>${esc(cur.summary)}</p>
      <div class="row"><button type="button" class="btn primary sm" data-st-try="${esc(cur.id)}">See its recipes</button></div>
      <p class="small muted">${ST_GUIDE}</p></div></section>
    <details class="panel more"${Object.keys(ST.answers).length ? ' open' : ''}><summary>Take the quiz again</summary><div class="stack" style="margin-top:12px">${stQuiz()}</div></details>
    ${stPicker(cur)}`;
}
// Recipes: guidance for any type. The one shown is ST.browse (starts as your type), kept only while the page is open.
function stRecipesView() {
  const mine = K.byId.styleTypes.get(doc.settings.styleType), cur = K.byId.styleTypes.get(ST.browse) || mine;
  const sel = `<section class="panel stack"><h3>Recipes for</h3>${stGrid('show', cur && cur.id)}
    ${!mine ? '<p class="small muted">Tap any type to see its recipes. To find yours, take the quiz under <i>Kibbe</i>.</p>' : cur && cur.id !== mine.id ? `<p class="small muted">Trying ${esc(cur.name)}. Your type is still ${esc(mine.name)}. <button type="button" class="linkish" data-st-show="${esc(mine.id)}">Back to ${esc(mine.name)}</button></p>` : '<p class="small muted">Tap any other type to try its recipes; your type stays as it is.</p>'}</section>`;
  if (!cur) return sel;
  const pt = cur.patterns, season = K.byId.colourSeasons.get(doc.settings.colourSeason);
  return `${sel}
    <section class="panel st-hero">${stFigure(cur, 'lg')}<div class="stack"><div class="row"><h2>${esc(cur.name)}</h2><span class="small muted">${ST_FAMILY[cur.family]} family · Kibbe-inspired</span></div>
      <p class="st-essence">${esc(cur.essence)}</p><p class="small muted">Left to right: ${cur.outfits.map(o => `<i>${esc(o.name)}</i>`).join(', ')}, the three outfits below.</p></div></section>
    <section class="panel stack"><div class="st-cols"><div><h3>Lines that work</h3>${stList(cur.lines)}</div><div><h3>Fabrics</h3>${stList(cur.fabrics)}</div>
      <div><h3>Details</h3>${stList(cur.details)}</div><div><h3>Harder to wear</h3>${stList(cur.harder)}</div></div></section>
    <section class="panel stack"><div class="row"><h2>Patterns</h2><span class="grow"></span>${stScale(pt.scale)}</div>
      <p>${esc(pt.summary)}</p>
      <div class="st-cols"><div><h3>Try</h3>${stList(pt.try)}</div><div><h3>Go easy on</h3>${stList(pt.skip)}</div></div>
      <p class="small muted">Scale is about the size of the motif and the space between them, measured against your own features. Contrast matters too: a print that's much louder or quieter than your colouring tends to wear you.${season ? '' : ' Pick a colour season on the Colour tab to bring your palette in.'}</p></section>
    <section class="panel stack"><h2>Outfit templates</h2>
      <p class="small muted">Recipes, not rules. Each piece shows what you already own of that kind${season ? `, with pieces in your ${esc(season.name)} colours first (outlined)` : ''}. Tap one item per row (the first is picked for you), then start an outfit with them and adjust it in the outfit panel.</p>
      ${stOutfits(cur)}</section>`;
}
function renderStyle() {
  const views = `<nav class="tabs subtabs st-views" role="tablist" aria-label="Style">${ST_VIEWS.map(([k, n]) => `<button type="button" role="tab" data-st-view="${k}" aria-selected="${ST.view === k}">${n}</button>`).join('')}</nav>`;
  $('#main').innerHTML = `${views}<div class="stack">${ST.view === 'essence' ? esView() : ST.view === 'erecipes' ? esRecipesView() : ST.view === 'recipes' ? stRecipesView() : stTypeView()}<p class="small muted st-about">${ST.view === 'essence' || ST.view === 'erecipes' ? ES_ABOUT : ST_ABOUT}</p></div>`;
}
// Re-render keeping el's replacement (same selector) where el was on screen, so a tap never moves the page
function stKeep(sel, fn) {
  const el = sel && document.querySelector(sel), top = el ? el.getBoundingClientRect().top : 0, y = scrollY; fn();
  const now = sel && document.querySelector(sel); scrollTo({ top: now ? scrollY + now.getBoundingClientRect().top - top : y });
}
function stUse(id, stay) { if (stay) stKeep(stay === true ? '' : stay, () => { setSetting('styleType', id); ST.browse = ''; render(); }); else { setSetting('styleType', id); ST.browse = ''; render(); scrollTo({ top: 0 }); } toast(id ? `${kname('styleTypes', id)} is your type` : 'Type cleared'); }
// The picked item of each piece (stChosen), each item once; key is 'owner/outfit'
function stStartOutfit(key) {
  const [tid, oid] = key.split('/'), t = stOwner(tid), o = t && t.outfits.find(x => x.id === oid); if (!o) return;
  const pre = tid.startsWith('e:') ? 'e:' : '', ids = [...new Set(stChosen(t, o, stPalette(), pre).filter(Boolean))];
  if (ids.length) outfitForm({ id: uid(), name: o.name, items: ids });
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.stQ) { ST.answers[t.dataset.stQ] = t.value; const r = $('#stResult'); if (r) r.innerHTML = stResult(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-st-act],[data-st-use],[data-st-outfit],[data-st-view],[data-st-try],[data-st-pick],[data-st-show]'); if (!t) return;
  const d = t.dataset;
  if (d.stUse) return stUse(d.stUse);
  if (d.stPick && !d.stPick.includes('/')) return stUse(d.stPick, `[data-st-pick="${d.stPick}"]`);
  if (d.stShow) return stKeep(`[data-st-show="${d.stShow}"]`, () => { ST.browse = d.stShow; render(); });
  if (d.stView) { ST.view = d.stView; lsSet('wardrobe.kibbeView', ST.view); return render(); }
  if (d.stTry) { ST.browse = d.stTry; ST.view = 'recipes'; lsSet('wardrobe.kibbeView', ST.view); render(); return scrollTo({ top: 0 }); }
  if (d.stOutfit) return stStartOutfit(d.stOutfit);
  if (d.stPick) {
    const [tid, oid, i, id] = d.stPick.split('/'), t = stOwner(tid), o = t && t.outfits.find(x => x.id === oid); if (!o) return;
    const cur = stChosen(t, o, stPalette(), tid.startsWith('e:') ? 'e:' : ''), key = `${tid}/${oid}`;
    ST.picks[key] = cur; ST.picks[key][+i] = cur[+i] === id ? null : id; // picking fixes the other rows' defaults too
    const y = scrollY; render(); return scrollTo({ top: y });
  }
  if (d.stAct === 'clear') return stUse('', '.st-gallery');
  if (d.stAct === 'reset') { ST.answers = {}; return render(); }
});
