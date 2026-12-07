#!/usr/bin/env node
// Checks what the JSON Schemas can't: unique ids, and references between datasets that point at real entries.
// The schemas themselves are checked by ajv-cli in .github/workflows/check-data.yml. Run: node scripts/check-data.js
'use strict';
const fs = require('fs'), path = require('path');
const DATA = path.join(__dirname, '..', 'data');
const SETS = ['types', 'colours', 'materials', 'seasons', 'occasions', 'care', 'size-systems', 'gender-tags', 'colour-seasons', 'colour-quiz', 'cosmetic-types', 'finishes', 'face-zones', 'vibes', 'face-shapes', 'application', 'skincare-steps', 'skincare-ingredients', 'skin-goals', 'skin-types', 'style-types', 'style-quiz', 'essences', 'essence-quiz'];
const errors = [];
const load = set => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, `${set}.json`), 'utf8')); }
  catch (e) { errors.push(`${set}.json: ${e.message}`); return []; }
};
const data = Object.fromEntries(SETS.map(s => [s, load(s)]));

for (const [set, rows] of Object.entries(data)) {
  const seen = new Set();
  rows.forEach((r, i) => {
    if (seen.has(r.id)) errors.push(`${set}.json[${i}]: id "${r.id}" is used twice`);
    seen.add(r.id);
  });
}

const types = new Map(data.types.map(t => [t.id, t]));
data.types.forEach(t => {
  if (!t.parent) return;
  const p = types.get(t.parent);
  if (!p) errors.push(`types.json: "${t.id}" has parent "${t.parent}", which isn't a type`);
  else if (p.parent) errors.push(`types.json: "${t.id}" has parent "${t.parent}", which is itself inside a group (only two levels)`);
  if (data.types.indexOf(p) > data.types.indexOf(t)) errors.push(`types.json: "${t.id}" comes before its group "${t.parent}"`);
});
// Make-up types: two levels, each type after its group
const ctypes = new Map(data['cosmetic-types'].map(t => [t.id, t]));
data['cosmetic-types'].forEach((t, i) => {
  if (!t.parent) return;
  const p = ctypes.get(t.parent);
  if (!p) errors.push(`cosmetic-types.json: "${t.id}" has parent "${t.parent}", which isn't a type`);
  else if (p.parent) errors.push(`cosmetic-types.json: "${t.id}" has parent "${t.parent}", which is itself inside a group (only two levels)`);
  else if (data['cosmetic-types'].indexOf(p) > i) errors.push(`cosmetic-types.json: "${t.id}" comes before its group "${t.parent}"`);
});

// Face zones name make-up types that exist
data['face-zones'].forEach(z => z.types.filter(t => !ctypes.has(t)).forEach(t => errors.push(`face-zones.json: "${z.id}" lists type "${t}", which isn't in cosmetic-types.json`)));

// Every type needs a region and size systems, its own or its group's
data.types.forEach(t => {
  const g = t.parent ? types.get(t.parent) || {} : {};
  if (!t.region && !g.region) errors.push(`types.json: "${t.id}" has no region, and neither has its group`);
  if (!t.sizeSystems && !g.sizeSystems) errors.push(`types.json: "${t.id}" has no sizeSystems, and neither has its group`);
});

// Aliases: each may point at only one entry in a dataset (otherwise an import can't tell where an item goes)
for (const set of ['types', 'colours', 'materials', 'occasions', 'finishes']) {
  const owner = new Map(data[set].map(r => [r.id, r.id]));
  data[set].forEach(r => (r.aliases || []).forEach(w => {
    if (owner.has(w) && owner.get(w) !== r.id) errors.push(`${set}.json: "${r.id}" lists alias "${w}", which already belongs to "${owner.get(w)}"`);
    owner.set(w, r.id);
  }));
}

// Vibes: finishes and zones they name exist
const finIds = new Set(data.finishes.map(f => f.id)), zoneIds = new Set(data['face-zones'].map(z => z.id));
data.vibes.forEach(v => {
  (v.seasons || []).filter(x => !data['colour-seasons'].some(c => c.id === x)).forEach(x => errors.push(`vibes.json: "${v.id}" lists season "${x}", which colour-seasons.json doesn't have`));
  (v.finishes || []).filter(f => !finIds.has(f)).forEach(f => errors.push(`vibes.json: "${v.id}" lists finish "${f}", which finishes.json doesn't have`));
  Object.keys(v.skip || {}).filter(z => !zoneIds.has(z)).forEach(z => errors.push(`vibes.json: "${v.id}" skips zone "${z}", which face-zones.json doesn't have`));
  Object.keys(v.zones || {}).filter(z => !zoneIds.has(z)).forEach(z => errors.push(`vibes.json: "${v.id}" has zone "${z}", which face-zones.json doesn't have`));
});

// Colour quiz: option ids unique within a question; the photo code relies on the undertone and contrast option ids
data['colour-quiz'].forEach(q => {
  const ids = q.options.map(o => o.id);
  if (new Set(ids).size !== ids.length) errors.push(`colour-quiz.json: "${q.id}" has an option id used twice`);
  const need = { undertone: ['pink', 'neutral', 'golden'], contrast: ['high', 'medium', 'low'] }[q.photo] || [];
  need.filter(id => !ids.includes(id)).forEach(id => errors.push(`colour-quiz.json: "${q.id}" is used for photo ${q.photo} but has no option "${id}"`));
  if (['skin', 'hair', 'eyes'].includes(q.photo)) q.options.filter(o => !o.hex).forEach(o => errors.push(`colour-quiz.json: "${q.id}" option "${o.id}" needs a hex so a photo sample can be matched to it`));
});
const photoUses = data['colour-quiz'].map(q => q.photo).filter(Boolean);
if (new Set(photoUses).size !== photoUses.length) errors.push('colour-quiz.json: each photo kind may be used by only one question');

data['colour-seasons'].forEach(s => Object.keys(s.skip || {}).filter(z => !zoneIds.has(z)).forEach(z => errors.push(`colour-seasons.json: "${s.id}" skips zone "${z}", which face-zones.json doesn't have`)));
// How to apply: zones, types, tools and face shapes must exist
const shapeIds = new Set(data['face-shapes'].map(x => x.id)), toolIds = new Set(data['cosmetic-types'].filter(t => t.parent === 'tools').map(t => t.id).concat('fingers'));
data.application.forEach(st => {
  if (!st.zone === !st.types) errors.push(`application.json: "${st.id}" needs either a zone or types`);
  if (st.zone && !zoneIds.has(st.zone)) errors.push(`application.json: "${st.id}" has zone "${st.zone}", which face-zones.json doesn't have`);
  (st.types || []).filter(t => !ctypes.has(t)).forEach(t => errors.push(`application.json: "${st.id}" has type "${t}", which cosmetic-types.json doesn't have`));
  st.tools.filter(t => !toolIds.has(t)).forEach(t => errors.push(`application.json: "${st.id}" has tool "${t}", which isn't in the tools group`));
  Object.keys(st.shapes || {}).filter(x => !shapeIds.has(x)).forEach(x => errors.push(`application.json: "${st.id}" has shape "${x}", which face-shapes.json doesn't have`));
});

// Skincare: ingredient kinds, goals and clashes point at real entries, and clashes go both ways
const stepIds = new Set(data['skincare-steps'].map(x => x.id)), ingIds = new Map(data['skincare-ingredients'].map(x => [x.id, x])), goalIds = new Set(data['skin-goals'].map(x => x.id));
data['skincare-ingredients'].forEach(i => {
  if (!stepIds.has(i.kind)) errors.push(`skincare-ingredients.json: "${i.id}" has kind "${i.kind}", which skincare-steps.json doesn't have`);
  i.goals.filter(g => !goalIds.has(g)).forEach(g => errors.push(`skincare-ingredients.json: "${i.id}" has goal "${g}", which skin-goals.json doesn't have`));
  (i.clashes || []).forEach(c => { const o = ingIds.get(c); if (!o) errors.push(`skincare-ingredients.json: "${i.id}" clashes with "${c}", which isn't an ingredient`); else if (!(o.clashes || []).includes(i.id)) errors.push(`skincare-ingredients.json: "${i.id}" clashes with "${c}" but not the other way round`); });
});
// Style types (Kibbe tab): outfit ids unique within a type, and every piece names real clothing types
data['style-types'].forEach(st => {
  const ids = st.outfits.map(o => o.id);
  if (new Set(ids).size !== ids.length) errors.push(`style-types.json: "${st.id}" has an outfit id used twice`);
  const looks = st.figure.looks.map(l => l.outfit).join();
  if (looks !== ids.join()) errors.push(`style-types.json: "${st.id}" figure looks must draw its outfits in order (${ids.join(', ')})`);
  st.outfits.forEach(o => o.pieces.forEach(p => p.types.filter(t => !types.has(t)).forEach(t => errors.push(`style-types.json: "${st.id}" outfit "${o.id}" names type "${t}", which types.json doesn't have`))));
});
data['style-quiz'].forEach(q => {
  const ids = q.options.map(o => o.id);
  if (new Set(ids).size !== ids.length) errors.push(`style-quiz.json: "${q.id}" has an option id used twice`);
});
// Style essences: the same outfit and figure rules as the style types, and quiz scores name real essences
const essIds = new Set(data.essences.map(x => x.id));
data.essences.forEach(st => {
  const ids = st.outfits.map(o => o.id);
  if (new Set(ids).size !== ids.length) errors.push(`essences.json: "${st.id}" has an outfit id used twice`);
  if (st.figure.looks.map(l => l.outfit).join() !== ids.join()) errors.push(`essences.json: "${st.id}" figure looks must draw its outfits in order (${ids.join(', ')})`);
  st.outfits.forEach(o => o.pieces.forEach(p => p.types.filter(t => !types.has(t)).forEach(t => errors.push(`essences.json: "${st.id}" outfit "${o.id}" names type "${t}", which types.json doesn't have`))));
});
data['essence-quiz'].forEach(q => {
  const ids = q.options.map(o => o.id);
  if (new Set(ids).size !== ids.length) errors.push(`essence-quiz.json: "${q.id}" has an option id used twice`);
  q.options.forEach(o => Object.keys(o.scores).filter(k => !essIds.has(k)).forEach(k => errors.push(`essence-quiz.json: "${q.id}/${o.id}" scores "${k}", which essences.json doesn't have`)));
});

if (errors.length) { console.error(errors.map(e => '✗ ' + e).join('\n')); process.exit(1); }
console.log(`✓ ${SETS.length} datasets, ${Object.values(data).reduce((n, r) => n + r.length, 0)} entries`);

