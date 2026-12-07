'use strict';
/* ---------- Style essences (essence-inspired) ---------- */
// The Style tab's Essence pages. Essence: a questionnaire (data/essence-quiz.json) about the impression you give suggests a
// blend from data/essences.json, a primary essence and, when another comes close, a secondary, saved when chosen.
// Essence recipes: guidance and outfit templates for any essence, blended with any other to try, never saved.
// Only the ids are saved, as settings.essence and settings.essence2; answers live in ES while the page is open and
// nothing leaves the device. All guidance text is original to this app. Figures and templates reuse the Kibbe pages'
// stFigure() and stOutfits() (picks keyed with 'e:').
// browse: the essence Essence recipes shows; blend: the essence tried with it ('' none, null = your own when browsing yours)
const ES = { answers: {}, browse: '', blend: null };
const ES_ENERGY = { yang: 'Yang: bold and angular', balanced: 'Balanced: the even middle', yin: 'Yin: soft and gentle' };
const ES_GUIDE = 'A guide, not a box. Essences describe the impression you give, the mood people read in your face and presence, not your size, gender or worth. Most people are a blend of two or three; take the result as a starting point and keep what feels like you.';
const ES_ABOUT = 'Essence-inspired: built on the idea of style essences, seven kinds of presence that most people wear in a blend. The idea is often credited to image consultant John Kitchener and is an influence here only. Not affiliated with or endorsed by him or anyone else; every description, question and template here is written for this app.';
const esGet = id => K.byId.essences.get(id);
const esMine = () => { const p = esGet(doc.settings.essence), s = p && esGet(doc.settings.essence2); return { p, s: s && s.id !== p.id ? s : null }; };
const esLabel = (p, s) => p ? (s ? `${p.name} with ${s.name}` : p.name) : '';
// Points for each essence over the answered questions
function esScores(answers = ES.answers) {
  const v = Object.fromEntries(K.essences.map(e => [e.id, 0])); let n = 0;
  K.essenceQuiz.forEach(q => { const o = q.options.find(x => x.id === answers[q.id]); if (!o) return; n++; Object.entries(o.scores).forEach(([k, x]) => { if (k in v) v[k] += x; }); });
  return { n, v };
}
// The blend: the top essence, a secondary when it scores at least half as much (and something), a hint of a close third
function esBlend(sc) {
  const r = K.essences.map(e => ({ e, v: sc.v[e.id] })).sort((a, b) => b.v - a.v), [a, b, c] = r;
  const s = a.v > 0 && b.v >= Math.max(1.5, a.v * 0.5) ? b : null, h = s && c.v >= Math.max(1.5, b.v * 0.8) ? c : null;
  return { r, p: a.v > 0 ? a.e : null, s: s && s.e, hint: h && h.e };
}
function esResult() {
  const sc = esScores();
  if (sc.n < 4) return `<p class="small muted">Answer at least four questions to see a suggestion.${sc.n ? ` ${sc.n} answered so far.` : ''}</p>`;
  const bl = esBlend(sc), mine = esMine(), max = Math.max(1, bl.r[0].v);
  if (!bl.p) return '<p class="small muted">Your answers don’t point anywhere yet. Try a few more.</p>';
  const key = bl.p.id + (bl.s ? '+' + bl.s.id : ''), mineKey = mine.p ? mine.p.id + (mine.s ? '+' + mine.s.id : '') : '';
  const btn = (k, label, primary) => k === mineKey ? '<span class="small muted">Your essence</span>' : `<button type="button" class="btn sm${primary ? ' primary' : ''}" data-es-use="${esc(k)}">${label}</button>`;
  return `<h3>Suggestion</h3><p>Your answers point to <b>${esc(esLabel(bl.p, bl.s))}</b>${bl.hint ? `, with a hint of ${esc(bl.hint.name)}` : ''}.</p>
    <ul class="es-bars">${bl.r.map(({ e, v }) => `<li${e === bl.p || e === bl.s ? ' class="on"' : ''}><span>${esc(e.name)}</span><i style="--w:${Math.max(0, v) / max * 100}%"></i><span class="small muted">${e === bl.p ? 'Primary' : e === bl.s ? 'Secondary' : ''}</span></li>`).join('')}</ul>
    <div class="row">${btn(key, bl.s ? 'Use this blend' : 'Use this', true)}${bl.s ? btn(bl.p.id, `Use ${esc(bl.p.name)} alone`) : ''}</div>
    <p class="small muted">${ES_GUIDE}</p>`;
}
function esQuiz() {
  return `<p class="small muted">Answer from how others see you, not how you'd like to be seen; a friend's view helps. Skip anything you aren't sure of. Your answers aren't saved; only the essences you choose are.</p>
    ${K.essenceQuiz.map(q => `<fieldset><legend>${esc(q.question)}</legend>${q.help ? `<p class="small muted">${esc(q.help)}</p>` : ''}
      <div class="chips">${q.options.map(o => `<label class="cs-opt"><input type="radio" name="es-${esc(q.id)}" value="${esc(o.id)}" data-es-q="${esc(q.id)}"${ES.answers[q.id] === o.id ? ' checked' : ''}>${esc(o.label)}</label>`).join('')}</div></fieldset>`).join('')}
    <div class="row"><button type="button" class="btn ghost sm" data-es-act="reset">Clear answers</button></div>
    <div id="esResult" class="stack" aria-live="polite">${esResult()}</div>`;
}
// The seven essences as figures. On Essence a tap makes it your primary (pick); on Essence recipes it shows that one (show).
function esGrid(mode, sel) {
  const { p, s } = esMine();
  return `<ul class="es-gallery">${K.essences.map(e => `<li><button type="button" class="st-card${p && e.id === p.id ? ' mine' : ''}" data-es-${mode}="${esc(e.id)}" aria-pressed="${e.id === sel}">${stFigure(e)}${stFigure(e, 'one', 0)}<b>${esc(e.name)}</b><span>${esc(e.essence)}</span>${p && e.id === p.id ? '<i class="st-yours">Yours</i>' : s && e.id === s.id ? '<i class="st-yours es-second">2nd</i>' : ''}</button></li>`).join('')}</ul>`;
}
// Chips for a second essence: none, or any but the primary. attr is data-es-second (saved) or data-es-blend (tried)
const esSecondChips = (p, cur, attr, label) => `<div class="chips" role="group" aria-label="${esc(label)}"><button type="button" class="chip" ${attr}="" aria-pressed="${!cur}">None</button>${K.essences.filter(e => e.id !== p.id).map(e => `<button type="button" class="chip" ${attr}="${esc(e.id)}" aria-pressed="${cur === e.id}">${esc(e.name)}</button>`).join('')}</div>`;
function esPicker(p, s) {
  return `<section class="panel stack"><div class="row"><h3>Pick your essence yourself</h3><span class="grow"></span>${p ? '<button type="button" class="btn ghost sm" data-es-act="clear">Clear my essence</button>' : ''}</div>
    <p class="small muted">Already know it, or feel another fits better? Tap a figure to make it your main essence; it replaces any suggestion. Each is drawn in your skin and hair colours.</p>${esGrid('pick', p && p.id)}
    ${p ? `<h3>Second essence</h3><p class="small muted">Optional: the one that shows up next in you, mixed into ${esc(p.name)}.</p>${esSecondChips(p, s && s.id, 'data-es-second', 'Second essence')}` : ''}</section>`;
}
const esBlendNote = (s, p) => `<div class="stack es-blend"><h3>Blending in ${esc(s.name)}</h3><p class="small">${esc(s.essence)} Into ${esc(p.name)}, it brings:</p>${stList(s.blend)}</div>`;
// Essence: the quiz and the saved blend
function esView() {
  const { p, s } = esMine();
  if (!p) return `<section class="panel stack"><h2>Find your style essence</h2>
      <p>This looks at the impression you give: the mood in your face, your expression and the way you move. It suggests a blend of the seven essence-inspired types, a main one and often a second; <i>Essence recipes</i> then shows the shapes, fabrics, patterns and outfits that bring it out.</p>
      <p class="small muted">${ES_GUIDE}</p></section>
    <section class="panel stack"><h3>Questions</h3>${esQuiz()}</section>
    ${esPicker(null, null)}`;
  return `<section class="panel st-hero">${stFigure(p, 'lg')}<div class="stack"><div class="row"><h2>${esc(esLabel(p, s))}</h2><span class="small muted">Your essence · ${esc(ES_ENERGY[p.energy])} · essence-inspired</span></div>
      <p class="st-essence">${esc(p.essence)}</p><p>${esc(p.summary)}</p><p class="small muted">${p.keywords.map(esc).join(' · ')}</p>
      ${s ? esBlendNote(s, p) : ''}
      <div class="row"><button type="button" class="btn primary sm" data-es-try="${esc(p.id)}">See its recipes</button></div>
      <p class="small muted">${ES_GUIDE}</p></div></section>
    <details class="panel more"${Object.keys(ES.answers).length ? ' open' : ''}><summary>Take the quiz again</summary><div class="stack" style="margin-top:12px">${esQuiz()}</div></details>
    ${esPicker(p, s)}`;
}
// Essence recipes: guidance for ES.browse (starts as your primary), blended with ES.blend; neither is saved
function esRecipesView() {
  const mine = esMine(), cur = esGet(ES.browse) || mine.p;
  const back = mine.p && cur && cur.id !== mine.p.id ? `<p class="small muted">Trying ${esc(cur.name)}. Your essence is still ${esc(esLabel(mine.p, mine.s))}. <button type="button" class="linkish" data-es-show="${esc(mine.p.id)}">Back to ${esc(mine.p.name)}</button></p>`
    : `<p class="small muted">${mine.p ? 'Tap any other essence to try its recipes; yours stays as it is.' : 'Tap any essence to see its recipes. To find yours, take the quiz under <i>Essence</i>.'}</p>`;
  const sel = `<section class="panel stack"><h3>Recipes for</h3>${esGrid('show', cur && cur.id)}${back}</section>`;
  if (!cur) return sel;
  const blendId = ES.blend !== null ? ES.blend : mine.p && cur.id === mine.p.id && mine.s ? mine.s.id : '', bl = blendId !== cur.id && esGet(blendId);
  const pt = cur.patterns, season = K.byId.colourSeasons.get(doc.settings.colourSeason);
  return `${sel}
    <section class="panel st-hero">${stFigure(cur, 'lg')}<div class="stack"><div class="row"><h2>${esc(cur.name)}</h2><span class="small muted">${esc(ES_ENERGY[cur.energy])} · essence-inspired</span></div>
      <p class="st-essence">${esc(cur.essence)}</p><p>${esc(cur.summary)}</p><p class="small muted">${cur.keywords.map(esc).join(' · ')}</p>
      <p class="small muted">Left to right: ${cur.outfits.map(o => `<i>${esc(o.name)}</i>`).join(', ')}, the three outfits below.</p></div></section>
    <section class="panel stack"><h3>Blend with</h3><p class="small muted">Most people are a mix. Pick a second essence to see what it adds${mine.s && mine.p && cur.id === mine.p.id ? ' (yours is picked to start with)' : ''}; this only tries it, it saves nothing.</p>
      ${esSecondChips(cur, bl ? bl.id : '', 'data-es-blend', 'Blend with')}${bl ? esBlendNote(bl, cur) : ''}</section>
    <section class="panel stack"><div class="st-cols"><div><h3>Lines that work</h3>${stList(cur.lines)}</div><div><h3>Fabrics</h3>${stList(cur.fabrics)}</div>
      <div><h3>Details</h3>${stList(cur.details)}</div><div><h3>Harder to wear</h3>${stList(cur.harder)}</div></div></section>
    <section class="panel stack"><div class="row"><h2>Patterns</h2><span class="grow"></span>${stScale(pt.scale)}</div>
      <p>${esc(pt.summary)}</p>
      <div class="st-cols"><div><h3>Try</h3>${stList(pt.try)}</div><div><h3>Go easy on</h3>${stList(pt.skip)}</div></div>
      ${bl ? `<p class="small muted">From ${esc(bl.name)}, you could also try ${esc(bl.patterns.try[0].charAt(0).toLowerCase() + bl.patterns.try[0].slice(1))}, kept to one piece.</p>` : ''}
      ${season ? '' : '<p class="small muted">Pick a colour season on the Colour tab to bring your palette into the outfits below.</p>'}</section>
    <section class="panel stack"><h2>Outfit templates</h2>
      <p class="small muted">Recipes, not rules. Each piece shows what you already own of that kind${season ? `, with pieces in your ${esc(season.name)} colours first (outlined)` : ''}. Tap one item per row (the first is picked for you), then start an outfit with them and adjust it in the outfit panel.${bl ? ` For the ${esc(bl.name)} side, swap in one piece from its list above.` : ''}</p>
      ${stOutfits(cur, 'e:')}</section>`;
}
// Save the blend (p, s ids; s may be ''). stay: a selector to keep where it is on screen
function esUse(p, s, stay) {
  const go = () => { doc.settings = { ...doc.settings, essence: p, essence2: p && s && s !== p ? s : '', updatedAt: now() }; save(); ES.browse = ''; ES.blend = null; render(); };
  if (stay) stKeep(stay === true ? '' : stay, go); else { go(); scrollTo({ top: 0 }); }
  const m = esMine(); toast(m.p ? `${esLabel(m.p, m.s)} is your essence` : 'Essence cleared');
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.esQ) { ES.answers[t.dataset.esQ] = t.value; const r = $('#esResult'); if (r) r.innerHTML = esResult(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-es-act],[data-es-use],[data-es-pick],[data-es-second],[data-es-show],[data-es-blend],[data-es-try]'); if (!t) return;
  const d = t.dataset, mine = esMine();
  if (d.esUse) { const [p, s] = d.esUse.split('+'); return esUse(p, s || ''); }
  if (d.esPick) return esUse(d.esPick, mine.s && mine.s.id !== d.esPick ? mine.s.id : '', `[data-es-pick="${d.esPick}"]`);
  if (d.esSecond !== undefined) return mine.p && esUse(mine.p.id, d.esSecond, `[data-es-second="${d.esSecond}"]`);
  if (d.esShow) return stKeep(`[data-es-show="${d.esShow}"]`, () => { ES.browse = d.esShow; ES.blend = null; render(); });
  if (d.esBlend !== undefined) return stKeep(`[data-es-blend="${d.esBlend}"]`, () => { ES.blend = d.esBlend; render(); });
  if (d.esTry) { ES.browse = d.esTry; ES.blend = null; ST.view = 'erecipes'; lsSet('wardrobe.kibbeView', ST.view); render(); return scrollTo({ top: 0 }); }
  if (d.esAct === 'clear') return esUse('', '', '.es-gallery');
  if (d.esAct === 'reset') { ES.answers = {}; return render(); }
});
