'use strict';
/* ---------- Looks ---------- */
// A look is a face palette: one colour per zone of data/face-zones.json (lips, cheeks, eyelid…), saved in doc.looks
// {id, u, name, season, vibe, zones: {<zone id>: {cos, shade, hex} | {hex, name, find: true}}, notes, words}. A zone holds a
// shade of your make-up (its hex is kept too, so the look still shows if the product goes), or a colour from the
// season's palette to look for. Suggestions rank your shades by how close they are to the season's palette (the same
// rule as the closet on the Colour tab: within CS_MATCH of a palette colour and nearer it than any colour to avoid).
let lookEd = null; // { look, zone } while the look editor is open
const lookById = id => doc.looks.find(l => l.id === id);
const lchOf = hex => { const [L, a, b] = labOf(hex); return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 }; };
const inHue = (h, [a, b]) => a <= b ? h >= a && h <= b : h >= a || h <= b;
const zoneTypeOk = (z, c) => !c.ownType && !(z.not || []).includes(c.type) && (z.types.includes(c.type) || z.types.includes((K.byId.cosmeticTypes.get(c.type) || {}).parent));
// How far a colour is from what a zone asks for (0: it fits its lightness, chroma and hue ranges)
const zoneMiss = (z, hex) => { const { L, C, h } = lchOf(hex); return (z.lightness ? Math.max(0, z.lightness[0] - L, L - z.lightness[1]) : 0) + (z.minChroma ? Math.max(0, z.minChroma - C) : 0) + (z.maxChroma ? Math.max(0, C - z.maxChroma) : 0) + (z.hue && C > 12 && !inHue(h, z.hue) ? 30 : 0); };
// The parts of a face a shade suits (its product's type fits the part, and its colour the part's ranges): a combined
// face palette's pans sort themselves into contour, bronzer, highlight and blush this way
const shadeUses = (c, s) => c && okHex(s.hex) ? K.faceZones.filter(z => zoneTypeOk(z, c) && zoneMiss(z, s.hex) <= 6).map(z => z.name) : [];
// The season's colours for a zone, best first; when the zone's ranges leave none, the nearest of the rest
function zoneTargets(z, s, strict) {
  if (!s) return [];
  const src = z.from === 'neutrals' ? s.neutrals : z.from === 'colours' ? s.colours : [...s.colours, ...s.neutrals];
  const ranked = src.map(c => ({ c, m: zoneMiss(z, c.hex) })).sort((a, b) => a.m - b.m);
  const ok = ranked.filter(x => !x.m);
  return (ok.length || strict ? ok : ranked.slice(0, 4)).map(x => x.c);
}
// Your shades that fit a zone, those in the season's palette first, then by how close they are to it
function zoneShades(z, s) {
  const good = s ? [...s.colours, ...s.neutrals].map(c => labOf(c.hex)) : [], bad = s ? s.avoid.map(c => labOf(c.hex)) : [];
  return doc.cosmetics.filter(c => zoneTypeOk(z, c)).flatMap(c => (c.shades || []).filter(x => okHex(x.hex)).map(x => {
    const l = labOf(x.hex), g = good.length ? Math.min(...good.map(t => dE(l, t))) : 0, b = Math.min(Infinity, ...bad.map(t => dE(l, t)));
    return { c, x, d: g, fits: !!s && g <= CS_MATCH && g < b, suits: zoneMiss(z, x.hex) <= 6 };
  })).sort((a, b) => (b.fits - a.fits) || a.d - b.d);
}
/* Vibes (data/vibes.json): a mood on top of the season. A vibe prefers the lightest, middle or deepest (and softest or
   brightest) of the colours on offer for a part of the face, so each season reads it its own way: dramatic on a Light
   season is depth within its light palette, not black. Hue ranges and finishes count too. */
const vibeOf = l => l && l.vibe ? K.byId.vibes.get(l.vibe) || null : null;
// The vibes a season offers (a vibe with seasons suits only those; with no season, every vibe). keep: a vibe the look already has
const vibesFor = (season, keep) => K.vibes.filter(v => !v.seasons || !season || v.seasons.includes(season) || v.id === keep);
const vibeRule = (vb, z) => !vb ? null : vb.zones && vb.zones[z.id] ? { finishes: vb.finishes, ...vb.zones[z.id] } : vb;
// The spread of lightness and chroma among the colours on offer for a zone: the season's and your shades that suit it
function vibeRange(z, s) {
  const ls = [...zoneTargets(z, s).map(c => c.hex), ...zoneShades(z, s).filter(m => m.suits).map(m => m.x.hex)].map(lchOf);
  if (!ls.length) return null;
  const L = ls.map(x => x.L), C = ls.map(x => x.C);
  return { L: [Math.min(...L), Math.max(...L)], C: [Math.min(...C), Math.max(...C)] };
}
const vibeLevel = (v, [a, b], want, lo, hi) => { const t = b - a < 1 ? .5 : (v - a) / (b - a); return want === hi ? t : want === lo ? 1 - t : 1 - Math.abs(t - .5) * 2; };
const hueGap = (h, rg) => inHue(h, rg) ? 0 : Math.min(...rg.map(x => { const d = Math.abs(h - x) % 360; return Math.min(d, 360 - d); }));
// 0 to 1: how well a colour (and a shade's finish; undefined for a season colour) fits a vibe for a zone
function vibeScore(vb, z, hex, rg, finish) {
  const ru = vibeRule(vb, z); if (!ru) return 1;
  const { L, C, h } = lchOf(hex), parts = [];
  if (ru.lightness && rg) parts.push(vibeLevel(L, rg.L, ru.lightness, 'deep', 'light'));
  if (ru.chroma && rg) parts.push(vibeLevel(C, rg.C, ru.chroma, 'low', 'high'));
  if (ru.hue) parts.push(C < 8 ? .5 : Math.max(0, 1 - hueGap(h, ru.hue) / 90));
  if (ru.finishes && ru.finishes.length && finish !== undefined) parts.push(ru.finishes.includes(finish) ? 1 : 0);
  return parts.length ? parts.reduce((a, b) => a + b) / parts.length : 1;
}
const VIBE_FIT = .6; // a score this high counts as fitting the vibe
// in: in the season's palette (the ✓ rule); avoid: nearer a colour the season avoids; out: neither
function seasonFit(s, hex) {
  const l = labOf(hex), g = Math.min(...[...s.colours, ...s.neutrals].map(c => dE(l, labOf(c.hex)))), b = Math.min(Infinity, ...s.avoid.map(c => dE(l, labOf(c.hex))));
  return g <= CS_MATCH && g < b ? 'in' : b < g && b <= CS_MATCH ? 'avoid' : 'out';
}
const zoneFinish = v => { if (!v || v.find) return undefined; const c = cosById(v.cos), x = c && (c.shades || []).find(y => y.id === v.shade); return (x && x.finish) || ''; };
// Information only: does this part's colour sit in the season, and fit the vibe? Never stops anything.
function zoneFit(z, s, vb, v) {
  const sk = zoneSkip(z, s, vb), kp = sk ? `<span class="pill${zoneHex(v) ? ' warn' : ''}" title="${esc(sk[1])}">${sk[0] === 'You' ? 'You leave this out' : esc(sk[0]) + ' skips this'}</span>` : '';
  const h = zoneHex(v); if (!h) return kp ? `<span class="lz-fit">${kp}</span>` : '';
  const sf = s ? seasonFit(s, h) : null, sc = vb ? vibeScore(vb, z, h, vibeRange(z, s), zoneFinish(v)) : null;
  const sp = !sf ? '' : `<span class="pill${sf === 'in' ? ' ok' : sf === 'avoid' ? ' warn' : ''}" title="${esc(s.name)}: ${sf === 'in' ? 'in its palette' : sf === 'avoid' ? 'nearer a colour it avoids' : 'not in its palette'}">${sf === 'in' ? '✓ ' + esc(s.name) : sf === 'avoid' ? esc(s.name) + ' avoids' : 'Outside ' + esc(s.name)}</span>`;
  const vp = sc === null ? '' : `<span class="pill${sc >= VIBE_FIT ? ' ok' : ''}" title="How well it fits ${esc(vb.name)}">${sc >= VIBE_FIT ? '✓ ' + esc(vb.name) : 'Less ' + esc(vb.name.toLowerCase())}</span>`;
  return `<span class="lz-fit">${kp}${sp}${vp}</span>`;
}
// What you never want suggested (Looks view, Leave out): parts of the face, finishes and make-up types
const lookOut = () => ({ zones: [], finishes: [], types: [], ...(doc.settings.lookOut || {}) });
const outShade = (c, x, o = lookOut()) => o.types.includes(c.type) || o.types.includes((K.byId.cosmeticTypes.get(c.type) || {}).parent) || (x.finish && o.finishes.includes(x.finish));
// Parts you, the season or the vibe usually leave out (a cool season and bronzer): [who, why] or null. Advice only
function zoneSkip(z, s, vb) {
  if (s && s.skip && s.skip[z.id]) return [s.name, s.skip[z.id]];
  if (vb && vb.skip && vb.skip[z.id]) return [vb.name, vb.skip[z.id]];
  return null;
}
const zoneHex = v => v && okHex(v.hex) ? v.hex : null;
// What a look is like to wear and where it's strongest: its vibe's mood and places, then notes from what sets this one
// apart (its key colour and where it sits, a smoky lid, a wing, how deep or light the lip is, shine). Worked out here,
// from the look itself, so a saved look shows the same notes
const zoneShade = v => { const c = v && cosById(v.cos); return c && (c.shades || []).find(s => s.id === v.shade) || null; };
function lookNotes(l) {
  const vb = vibeOf(l), z = l.zones || {}, out = [], lip = zoneHex(z.lips);
  const an = l.anchor, nm = an && an.name;
  const lo = nm && nm[0].toLowerCase() + nm.slice(1), art = lo && (/^[aeiou]/.test(lo) ? 'an' : 'a');
  if (an && an.zone === 'lips') out.push(`Built around ${art} ${lo} lip: the mouth leads, so it carries across a room and in photos.${l.lidStyle === 'smoky' ? '' : ' Keep the eyes calm beside it.'}`);
  if (an && an.zone === 'lid') out.push(`${nm} on the eyelids puts the colour on the eyes: it shows best up close, across a table or a desk, more than across a room.`);
  if (an && an.zone === 'cheeks') out.push(`${nm} on the cheeks reads as a healthy flush: easy for daytime, outdoors and long days.`);
  if (an && an.zone === 'nails') out.push(`${nm} nails are a detail people notice close to: holding a glass, at a desk, a handshake.`);
  if (l.lidStyle === 'smoky') out.push('The smoky lid deepens in low light: strongest for evenings, dinners and nights out. Under bright office light it can read heavy.');
  if (l.linerStyle === 'wing') out.push('The wing lifts the eye and holds up in photos: good for parties, dates and anywhere a camera comes out.');
  if (l.waterline) out.push('Lining the waterline draws the eyes forward from a distance: concerts, stages, dim bars.');
  if (lip && !(an && an.zone === 'lips')) {
    const L = labOf(lip)[0];
    if (L < 38) out.push('A deep lip holds its own in evening light and with dark clothes; by day it makes a statement.');
    else if (L > 68) out.push('A light lip is forgiving in daylight and close conversation, and easy to top up.');
  }
  const shiny = ['lips', 'lid', 'cheeks'].filter(k => { const x = zoneShade(z[k]); return x && ['gloss', 'shimmer', 'metallic', 'glitter', 'duochrome'].includes(x.finish); });
  if (shiny.length) out.push(`The shine on the ${shiny.map(k => kname('faceZones', k).toLowerCase()).join(' and ')} catches light: lovely by candlelight and with flash; in strong sun or on video calls it can look busy.`);
  return { mood: vb && vb.mood, where: vb && vb.where, notes: out.slice(0, 3) };
}
const lookNotesHtml = l => { const n = lookNotes(l); if (!n.mood && !n.where && !n.notes.length) return '';
  return `<div class="look-notes small">${n.mood ? `<p><b>Mood:</b> ${esc(n.mood)}</p>` : ''}${n.where ? `<p><b>Where it shines:</b> ${esc(n.where)}</p>` : ''}${n.notes.map(x => `<p>${esc(x)}</p>`).join('')}</div>`; };
function zoneText(v) {
  if (!v) return 'Not chosen';
  if (v.none) return 'Left out';
  if (v.find) return `${v.name || v.hex} · season colour to look for`;
  const c = cosById(v.cos), x = c && (c.shades || []).find(s => s.id === v.shade);
  return c ? [x && x.name, c.brand, c.name || cosTypeName(c)].filter(Boolean).join(' · ') || cosTypeName(c) : 'No longer in your make-up';
}
// A face chart drawn in the look's colours; empty zones are dashed outlines. data-zone lets the big one pick a zone.
// The face chart's skin, eyes and hair: your own picks (settings.avatar) or typical of the look's season (else yours)
function avatarColours(l) {
  const s = K.byId.colourSeasons.get(l.season) || K.byId.colourSeasons.get(doc.settings.colourSeason), own = doc.settings.avatar || {};
  const pick = (k, def) => okHex(own[k]) ? own[k] : s && s[k] && okHex(s[k].hex) ? s[k].hex : def;
  return { skin: pick('skin', '#f1dccb'), eyes: pick('eyes', '#6b5a48'), lips: pick('lips', '#c98f88'), hair: pick('hair', '#8a7663') };
}
// Now and then the big chart opens its eyes for a moment, follows the pointer, and closes them again, so the
// eyeshadow shows most of the time. Never with reduced motion
let faceTimer = null;
const EYES = { blink: 'Eyes: blinking', open: 'Eyes: open', closed: 'Eyes: closed' }, eyesMode = () => EYES[doc.settings.eyes] ? doc.settings.eyes : 'blink';
const eyesBtn = () => `<button type="button" class="btn ghost sm eyes-btn" data-eyes title="Switch between eyes blinking now and then, open, or closed">${EYES[eyesMode()]}</button>`;
function eyesApply() {
  const m = eyesMode();
  $$('svg.face-lg').forEach(f => { if (m !== 'blink') f.classList.toggle('awake', m === 'open'); });
  $$('[data-eyes]').forEach(b => { b.textContent = EYES[m]; });
  if (m === 'blink') faceWake();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-eyes]'); if (!b) return;
  e.stopImmediatePropagation();
  const order = ['blink', 'open', 'closed'], m = order[(order.indexOf(eyesMode()) + 1) % 3];
  setSetting('eyes', m === 'blink' ? undefined : m); eyesApply();
}, true);
function faceWake() {
  if (eyesMode() !== 'blink') { $$('svg.face-lg').forEach(f => f.classList.toggle('awake', eyesMode() === 'open')); return; }
  if (faceTimer || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const later = ms => { faceTimer = setTimeout(tick, ms); };
  const tick = () => {
    const fs = $$('svg.face-lg'); if (!fs.length || eyesMode() !== 'blink') { faceTimer = null; return; }
    fs.forEach(f => f.classList.add('awake')); faceTimer = setTimeout(() => { $$('svg.face-lg').forEach(g => g.classList.remove('awake')); later(lookEd ? 1500 + Math.random() * 2500 : 4500 + Math.random() * 7000); }, 1500 + Math.random() * 1500);
  };
  later(2000 + Math.random() * 3000);
}
document.addEventListener('pointermove', e => {
  $$('svg.face-lg.awake .iris').forEach(el => {
    const m = el.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), dx = p.x - +el.dataset.cx, dy = p.y - 130, dist = Math.hypot(dx, dy) || 1, k = Math.min(1, dist / 60);
    el.setAttribute('transform', `translate(${(dx / dist * 6 * k).toFixed(1)} ${(dy / dist * 3 * k).toFixed(1)})`);
  });
});
// The face chart's outline follows your face shape (settings.faceShape), oval when unset. Every look uses it
function faceOutline() {
  const sh = K.byId.faceShapes.get(doc.settings.faceShape) || K.byId.faceShapes.get('oval'), o = sh.outline;
  const side = k => { const x = d => 120 + k * d, jy = o.angular ? 226 : 222;
    return [`C${x(o.fw * .68)} 34 ${x(o.fw)} 64 ${x(o.cw)} 122`,
      o.angular ? `C${x(o.cw)} 168 ${x(o.jw + 4)} 200 ${x(o.jw)} ${jy}` : `C${x(o.cw)} 160 ${x(o.jw + 21)} 194 ${x(o.jw)} ${jy}`,
      `C${x(o.jw * (o.angular ? .85 : .7))} ${o.chin - (o.angular ? 6 : 13)} ${x(o.point)} ${o.chin} 120 ${o.chin}`]; };
  const r = side(1), l = side(-1);
  // the left side runs the other way: chin, jaw, cheek, forehead
  const rev = k => { const x = d => 120 + k * d, jy = o.angular ? 226 : 222;
    return [`C${x(o.point)} ${o.chin} ${x(o.jw * (o.angular ? .85 : .7))} ${o.chin - (o.angular ? 6 : 13)} ${x(o.jw)} ${jy}`,
      o.angular ? `C${x(o.jw + 4)} 200 ${x(o.cw)} 168 ${x(o.cw)} 122` : `C${x(o.jw + 21)} 194 ${x(o.cw)} 160 ${x(o.cw)} 122`,
      `C${x(o.fw)} 64 ${x(o.fw * .68)} 34 120 34`]; };
  return { sx: o.sx, d: `M120 34 ${r.join(' ')} ${rev(-1).join(' ')}Z` };
}
// Spring blossom, summer sea and sun, autumn leaves, winter snow: line art in the corners, clear of the face and hand.
// The sky takes the season's tone from its traits: warm seasons a golden sky, cool ones a blue one; light seasons pale,
// deep ones dusky; clear seasons saturated, soft ones hazy. Each season's gradient has its own id
const SEASON_FAMILIES = ['spring', 'summer', 'autumn', 'winter'];
function seasonSky(s) {
  const { warmth: w = 0, depth: d = 0, clarity: c = 0 } = s.traits || {}, warm = w >= 0, cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const sat = cl(22 + 40 * Math.abs(w) + 22 * c, 6, 85), top = cl(88 - 13 * d, 70, 95);
  return [`hsl(${warm ? 30 : 212} ${sat}% ${top}%)`, `hsl(${warm ? 44 : 250} ${cl(sat - 8, 5, 80)}% ${cl(top + 5, 74, 97)}%)`];
}
function seasonScene(s) {
  if (!s || !SEASON_FAMILIES.includes(s.family)) return '';
  const pal = s.colours.filter(c => okHex(c.hex)), hue = (a, b, k = 0) => { const m = pal.filter(c => { const { C, h } = lchOf(c.hex); return C > 15 && inHue(h, [a, b]); }); return (m.length ? m : pal)[k % (m.length || pal.length)].hex; };
  const [s0, s1] = seasonSky(s), sky = `<defs><linearGradient id="sky-${esc(s.id)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s0}"/><stop offset="1" stop-color="${s1}"/></linearGradient></defs><rect width="300" height="290" fill="url(#sky-${esc(s.id)})" opacity=".85"/>`;
  const ln = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  let art = '';
  if (s.family === 'spring') {
    const flower = (x, y, rr, c) => [0, 72, 144, 216, 288].map(a => `<ellipse cx="${x}" cy="${y - rr}" rx="${rr * .55}" ry="${rr}" transform="rotate(${a} ${x} ${y})" fill="${esc(c)}" opacity=".8"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${rr * .35}" fill="#f6d36b"/>`;
    art = `<path d="M302 8 C272 22 250 34 226 62 M262 28 C262 14 270 6 276 2 M244 46 C232 44 222 48 214 40" ${ln} stroke="#8a6a55" stroke-width="2.2" opacity=".7"/>
      ${[[226, 62, 7, 0], [262, 26, 6, 1], [214, 40, 6, 2], [246, 46, 5, 3], [282, 16, 5, 1]].map(([x, y, rr, k]) => flower(x, y, rr, hue(330, 40, k))).join('')}
      ${[[238, 104, 0], [262, 132, 40], [14, 176, -30], [24, 236, 20], [276, 92, 60]].map(([x, y, a], i) => `<ellipse cx="${x}" cy="${y}" rx="2.6" ry="4.2" transform="rotate(${a} ${x} ${y})" fill="${esc(hue(330, 40, i))}" opacity=".7"/>`).join('')}`;
  } else if (s.family === 'summer') {
    const sea = hue(190, 260), sea2 = hue(190, 260, 1);
    art = `<circle cx="262" cy="46" r="20" fill="#f6e7b2" opacity=".85"/><circle cx="262" cy="46" r="28" fill="none" stroke="#f6e7b2" stroke-width="2" opacity=".5"/>
      <path d="M228 98 q5 -5 10 0 q5 -5 10 0 M262 116 q4 -4 8 0 q4 -4 8 0" ${ln} stroke="#6d7a86" stroke-width="1.5" opacity=".6"/>
      ${[236, 250, 264, 278].map((y, i) => `<path d="M0 ${y} ${[...Array(10)].map((_, j) => `q15 ${j % 2 ? 6 : -6} 30 0`).join(' ')}" ${ln} stroke="${esc(i % 2 ? sea2 : sea)}" stroke-width="2" opacity="${.5 + i * .1}"/>`).join('')}`;
  } else if (s.family === 'autumn') {
    const leaf = (x, y, a, c, k = 1) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})"><path d="M0 -11 C7 -6 7 5 0 11 C-7 5 -7 -6 0 -11Z" fill="${esc(c)}" opacity=".85"/><path d="M0 -9 L0 13" stroke="#6b4a32" stroke-width="1" opacity=".6"/></g>`;
    art = `<path d="M302 18 C280 26 260 30 238 46 M270 26 C266 16 268 8 272 2" ${ln} stroke="#6b4a32" stroke-width="2.2" opacity=".7"/>
      ${[[238, 52, 30, 0, 1.1], [270, 32, -20, 1, 1], [252, 92, 70, 2, .9], [282, 128, -40, 3, 1], [236, 148, 120, 4, .8], [14, 150, -60, 1, .9], [20, 220, 40, 2, 1], [286, 80, 10, 0, .8]].map(([x, y, a, k, z]) => leaf(x, y, a, hue(20, 95, k), z)).join('')}
      <path d="M0 276 C60 266 120 280 180 270 C230 262 270 272 300 266 L300 290 L0 290Z" fill="${esc(hue(20, 95, 1))}" opacity=".25"/>`;
  } else {
    const flake = (x, y, rr, c) => `<g transform="translate(${x} ${y})" stroke="${esc(c)}" stroke-width="1.4" stroke-linecap="round" opacity=".8">${[0, 60, 120].map(a => `<path d="M${-rr} 0 H${rr}" transform="rotate(${a})"/>`).join('')}${[0, 60, 120, 180, 240, 300].map(a => `<path d="M${rr * .55} 0 l${rr * .25} ${-rr * .22} M${rr * .55} 0 l${rr * .25} ${rr * .22}" transform="rotate(${a})"/>`).join('')}</g>`;
    art = `${[[240, 34, 9], [276, 66, 7], [226, 104, 6], [284, 128, 8], [252, 150, 5], [16, 160, 6], [22, 220, 7], [270, 18, 5]].map(([x, y, rr], i) => flake(x, y, rr, i % 2 ? '#a9bdd6' : '#8fa6c4')).join('')}
      ${[[236, 70], [260, 100], [290, 40], [214, 140], [12, 196], [30, 260]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#9fb4cf" opacity=".8"/>`).join('')}
      <path d="M0 270 C70 256 150 276 210 262 C250 254 280 262 300 258 L300 290 L0 290Z" fill="#ffffff" opacity=".85"/><path d="M0 270 C70 256 150 276 210 262 C250 254 280 262 300 258" ${ln} stroke="#b9c8da" stroke-width="1.2"/>`;
  }
  return `<g class="scene" aria-hidden="true">${sky}${art}</g>`;
}
function lookFace(l, big, shown, clean) {
  const z = id => shown && !shown.has(id) ? null : zoneHex((l.zones || {})[id]), f = (id, extra = '') => { const h = z(id); return h ? `fill="${esc(h)}" ${extra}` : shown || clean ? 'fill="none"' : 'fill="none" stroke="var(--faint)" stroke-dasharray="3 3"'; };
  const st = (id, w) => { const h = z(id); return h ? `stroke="${esc(h)}" stroke-width="${w}"` : shown || clean ? 'stroke="none"' : `stroke="var(--faint)" stroke-width="1.5" stroke-dasharray="3 3"`; };
  const g = (id, inner) => `<g data-zone="${id}"${big && !shown && !clean ? ` class="fz${lookEd && lookEd.zone === id ? ' on' : ''}" role="button" tabindex="0" aria-label="${esc(kname('faceZones', id))}"` : ''}>${inner}</g>`;
  const ink = 'stroke="var(--muted)" stroke-linecap="round" fill="none"';
  // Mascara has no part of its own: once How to apply shows its step, the lashes come out darker and fuller
  const lashOn = !shown || shown.has('mascara'), lash = op => lashOn ? `stroke="${esc(MASCARA_HEX())}" stroke-linecap="round" fill="none" stroke-width="1.8" opacity=".9"` : `stroke="${esc(avatarColours(l).hair)}" stroke-linecap="round" fill="none" stroke-width="1.2" opacity="${op}"`;
  // Eyes closed, as on a make-up artist's face chart: the whole lid shows, the lash line carries the liner
  // Liner sits under the open eye and over the lid when closed. d is -1 for the eye on the left, 1 on the right: the outer corner is cx + d*21
  const linerG = (cx, d) => `${g('liner', `<path d="M${cx - d * 21} 131 Q${cx} 141 ${cx + d * 21} 131 ${l.linerStyle === 'wing' ? (z('liner') ? '' : `Q${cx + d * 31} 129 ${cx + d * 38} 121`) : `L${cx + d * 27} 127`}" fill="none" ${st('liner', 2.5)} stroke-linecap="round" stroke-linejoin="round"/>${l.linerStyle === 'wing' && z('liner') ? wing(cx + d * 19.5, d) : ''}`)}`;
  // The wing: a tapered flick from the outer corner, curving up and out (x0 is the corner)
  const wing = (x0, d) => `<path d="M${x0 - d * 2} 129.4 Q${x0 + d * 10} 128.6 ${x0 + d * 19} 120.5 Q${x0 + d * 12} 131.6 ${x0 - d * 1} 133.2Z" fill="${esc(z('liner'))}" stroke="${esc(z('liner'))}" stroke-width=".6" stroke-linejoin="round"/>`;
  // The lid is a wash, densest at the lash line and fading up; the crease a blended shadow (never flat paint, even in black)
  const smoky = l.lidStyle === 'smoky' || l.linerStyle === 'smoky', lidId = cx => `lidH${smoky ? 's' : ''}${(z('lid') || '').slice(1)}${cx}`;
  const lidPath = (cx, d) => smoky ? `M${cx - d * 21} 131 Q${cx - d * 3} 106 ${cx + d * 26} 122 Q${cx + d * 24} 132 ${cx + d * 19} 134 Q${cx} 141 ${cx - d * 21} 131Z` : `M${cx - 21} 131 Q${cx} 112 ${cx + 21} 131 Q${cx} 141 ${cx - 21} 131Z`;
  const eye = (cx, d) => `${g('browbone', `<ellipse cx="${cx + d * 5}" cy="113" rx="17" ry="4.5" transform="rotate(${d * 6} ${cx + d * 5} 113)" ${z('browbone') ? `fill="${esc(z('browbone'))}" opacity=".55" filter="url(#fzLid)"` : big ? f('browbone') : 'fill="none"'}/>`)}
    ${g('lid', `<path d="${lidPath(cx, d)}" ${z('lid') ? `fill="url(#${lidId(cx)})" mask="url(#lidFade${smoky ? 'S' : ''})" filter="url(#${smoky ? 'fzSoft' : 'fzLid'})"` : f('lid')}/>${z('lid') && smoky ? `<path d="M${cx - d * 2} 136 Q${cx + d * 11} 141 ${cx + d * 22} 132" fill="none" stroke="${esc(z('lid'))}" stroke-width="3.2" stroke-linecap="round" opacity=".5" filter="url(#fzLid)"/>` : ''}`)}
    ${g('crease', `<path d="M${cx - 23} 128 Q${cx} 104 ${cx + 23} 128" fill="none" ${st('crease', 5)} stroke-linecap="round" opacity="${z('crease') ? '.5' : '.75'}"${z('crease') ? ' filter="url(#fzLid)"' : ''}/>`)}
    ${linerG(cx, d)}
    <g class="shut"><path d="M${cx - 21} 131 Q${cx} 141 ${cx + 21} 131" ${ink} stroke-width="1.6" opacity=".8"/>
    ${[-12, -4, 4, 12].map(x => `<path d="M${cx + x} ${139 - Math.abs(x) / 3} l${x / 6 + d * 1.5} ${lashOn ? 6 : 5}" ${lash('.6')}/>`).join('')}</g>
    ${big ? `<g class="eye-open"><clipPath id="eyeClip${cx}"><path d="M${cx - 19} 131 Q${cx} 118 ${cx + 19} 131 Q${cx} 141 ${cx - 19} 131Z"/></clipPath>
      <path d="M${cx - 19} 131 Q${cx} 118 ${cx + 19} 131 Q${cx} 141 ${cx - 19} 131Z" fill="#fbfaf8"/>
      <g clip-path="url(#eyeClip${cx})"><g class="iris" data-cx="${cx}"><circle cx="${cx}" cy="130" r="7" fill="${esc(av.eyes)}"/><circle cx="${cx}" cy="130" r="3" fill="#1a1a1a"/><circle cx="${cx + 2}" cy="128" r="1.3" fill="#fff"/></g></g>
      <path d="M${cx - 19} 131 Q${cx} 118 ${cx + 19} 131" ${ink} stroke-width="1.8"/>${z('liner') ? `<path d="M${cx - d * 19} 131 Q${cx} 118 ${cx + d * 19} 131 ${l.linerStyle === 'wing' ? '' : `L${cx + d * 25} 127`}" fill="none" stroke="${esc(z('liner'))}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>${l.linerStyle === 'wing' ? wing(cx + d * 19.5, d) : ''}${l.waterline ? `<path d="M${cx - 16} 133 Q${cx} 139.5 ${cx + 16} 133" fill="none" stroke="${esc(z('liner'))}" stroke-width="1.8" stroke-linecap="round"/>` : ''}` : ''}
      ${[-12, -4, 4, 12].map(x => `<path d="M${cx + x} ${124.5 + Math.abs(x) / 4} l${x / 5 + d * 1.5} ${lashOn ? -6 : -5}" ${lash('.7')}/>`).join('')}
      <path d="M${cx - 19} 131 Q${cx} 141 ${cx + 19} 131" ${ink} stroke-width="1" opacity=".5"/></g>` : ''}
    ${g('inner', `<circle cx="${cx - d * 21}" cy="131.5" r="3.4" ${z('inner') ? `fill="${esc(z('inner'))}" opacity=".8" filter="url(#fzLid)"` : big ? f('inner') : 'fill="none"'}/>`)}`;

  // Soft edges (blur) on powders once they have a colour; an empty part is a dashed outline. Powders are drawn as the
  // sheer wash they are on skin, not the pan colour; the vibe sets how strong (Barely there faint, Dramatic strong)
  const vbi = vibeOf(l), ki = vbi && vbi.intensity ? vbi.intensity : 1, sheer = op => Math.min(.5, op * ki).toFixed(2);
  const pw = (id, op) => z(id) ? `fill="${esc(z(id))}" opacity="${sheer(op)}" filter="url(#fzBlend)"` : f(id);
  const ps = (id, w, op) => z(id) ? `fill="none" stroke="${esc(z(id))}" stroke-width="${w}" stroke-linecap="round" opacity="${sheer(op)}" filter="url(#fzBlend)"` : st(id, 1.5) + ' fill="none"';
  // A clean jaw-length bob in a hair colour typical of the look's season, else your own season's, else a soft brown
  const av = avatarColours(l), hair = `fill="${esc(av.hair)}" stroke="var(--muted)" stroke-width="1.4" stroke-opacity=".5"`;
  const fo = faceOutline();
  // A backdrop of the season out in the world (the look's season, else yours), tinted with its palette
  const bg = seasonScene(K.byId.colourSeasons.get(l.season) || K.byId.colourSeasons.get(doc.settings.colourSeason));
  return `<svg class="face${big ? ' face-lg' : ''}${big && eyesMode() === 'open' ? ' awake' : ''}" viewBox="0 0 300 290" aria-hidden="${big ? 'false' : 'true'}" role="img" aria-label="Face chart">
    <defs><filter id="fzSoft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/></filter><filter id="fzLid" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter>${z('lid') ? [[86, -1], [154, 1]].map(([cx, d]) => `<linearGradient id="${lidId(cx)}" gradientUnits="userSpaceOnUse" x1="${cx - d * 21}" y1="0" x2="${cx + d * (smoky ? 26 : 21)}" y2="0"><stop offset="0" stop-color="${esc(z('lid'))}" stop-opacity="${smoky ? '.5' : '.22'}"/><stop offset=".45" stop-color="${esc(z('lid'))}" stop-opacity="${smoky ? '.85' : '.62'}"/><stop offset="1" stop-color="${esc(z('lid'))}" stop-opacity="${smoky ? '.95' : '.88'}"/></linearGradient>`).join('') : ''}<linearGradient id="lidV" gradientUnits="userSpaceOnUse" x1="0" y1="138" x2="0" y2="110"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".35"/></linearGradient><mask id="lidFade" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="290"><rect x="0" y="95" width="300" height="50" fill="url(#lidV)"/></mask><linearGradient id="lidVS" gradientUnits="userSpaceOnUse" x1="0" y1="138" x2="0" y2="104"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient><mask id="lidFadeS" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="290"><rect x="0" y="95" width="300" height="50" fill="url(#lidVS)"/></mask>}<filter id="fzBlend" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="9"/></filter>}</defs>
    ${bg}
    <g class="face-art" transform="translate(120 0) scale(${fo.sx} 1) translate(-120 0)">
    <path d="M120 16 C60 16 27 58 27 122 C27 160 25 190 22 212 Q22 220 32 219 L208 219 Q218 220 218 212 C215 190 213 160 213 122 C213 58 180 16 120 16Z" ${hair}/>
    <path d="M101 226 C101 250 99 268 94 292 L146 292 C141 268 139 250 139 226Z" fill="${esc(av.skin)}"/><path d="M101 236 C101 254 99 270 94 292 M139 236 C139 254 141 270 146 292" ${ink} stroke-width="1.6" opacity=".55"/>
    <path d="${fo.d}" fill="${esc(av.skin)}" stroke="var(--muted)" stroke-width="1.6" stroke-opacity=".7"/>
    <path d="M44 100 C44 56 76 26 124 26 C170 26 200 58 197 102 C188 80 172 66 152 60 C132 74 100 84 72 82 C60 84 50 90 44 100Z" ${hair}/>
    <path d="M152 60 C140 50 118 40 96 40" fill="none" stroke="var(--surface)" stroke-width="1.2" stroke-linecap="round" opacity=".35"/>
    ${g('contour', `<path d="M50 168 Q66 182 92 190" ${ps('contour', 13, .2)}/><path d="M190 168 Q174 182 148 190" ${ps('contour', 13, .2)}/>`)}
    ${g('bronze', `<ellipse cx="60" cy="112" rx="9" ry="22" transform="rotate(12 60 112)" ${pw('bronze', .2)}/><ellipse cx="180" cy="112" rx="9" ry="22" transform="rotate(-12 180 112)" ${pw('bronze', .2)}/>`)}
    <path d="M64 108 Q84 97 106 104 M134 104 Q156 97 176 108" stroke="${esc(av.hair)}" stroke-linecap="round" fill="none" stroke-width="2.8" opacity=".85"/>
    ${eye(86, -1)}${eye(154, 1)}
    <path d="M117 150 Q114 176 111 185 Q116 190 121 188" ${ink} stroke-width="1.4" opacity=".45"/>
    ${g('cheeks', `<ellipse cx="80" cy="176" rx="22" ry="15" transform="rotate(-12 80 176)" ${pw('cheeks', .26)}/><ellipse cx="160" cy="176" rx="22" ry="15" transform="rotate(12 160 176)" ${pw('cheeks', .26)}/>`)}
    ${g('highlight', `<ellipse cx="74" cy="158" rx="13" ry="4" transform="rotate(-12 74 158)" ${pw('highlight', .32)}/><ellipse cx="166" cy="158" rx="13" ry="4" transform="rotate(12 166 158)" ${pw('highlight', .32)}/><ellipse cx="120" cy="164" rx="2.5" ry="9" ${pw('highlight', .26)}/>`)}
    <path d="M100 212 Q110 204 120 208 Q130 204 140 212 Q120 217 100 212Z M100 212 Q120 230 140 212 Q120 217 100 212Z" fill="${esc(av.lips)}"/>
    ${g('lips', `<path d="M100 212 Q110 204 120 208 Q130 204 140 212 Q120 217 100 212Z" ${f('lips')}/><path d="M100 212 Q120 230 140 212 Q120 217 100 212Z" ${f('lips')}/>`)}
    ${z('lipliner') || (big && !shown && !clean) ? g('lipliner', `<path d="M100 212 Q110 204 120 208 Q130 204 140 212 Q120 230 100 212Z" fill="none" ${z('lipliner') ? `stroke="${esc(z('lipliner'))}" stroke-width="1.4"` : 'stroke="var(--faint)" stroke-width="1" stroke-dasharray="2 2"'} stroke-linejoin="round"/>`) : ''}
    </g>
    ${g('nails', `<g transform="translate(508 0) scale(-1 1)"><g transform="rotate(6 262 240) translate(262 286) scale(.84 1.1) translate(-262 -286)">
      <path d="M236 286 L236 274 C228 268 219 257 217.5 245 Q216.5 231 221.5 220 Q225.5 212 230.5 214.5 Q234.5 217 233.5 225 Q233.5 232 236 238 L236 198 Q236 190 242 190 Q248 190 248 198 L248 226 L250 226 L250 188 Q250 180 256 180 Q262 180 262 188 L262 226 L264 226 L264 192 Q264 184 270 184 Q276 184 276 192 L276 228 L278 228 L278 205 Q278 197 283 197 Q288 197 288 205 L288 262 Q288 276 283 286" fill="${esc(av.skin)}" ${ink} stroke-width="1.6"/>
      ${[[238.5, 192, 7, 10], [252.5, 182, 7, 10], [266.5, 186, 7, 10], [280, 199, 6, 9]].map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.5" ${f('nails')}/>`).join('')}
      <ellipse cx="226.6" cy="219.5" rx="3.2" ry="4.6" transform="rotate(24 226.6 219.5)" ${f('nails')}/>
    </g></g>`)}
  </svg>`;
}
function avatarSettings() {
  const own = doc.settings.avatar || {}, row = (k, name) => `<div class="row"><label for="av-${k}" style="min-width:4.5em">${name}</label><input type="color" id="av-${k}" data-avatar="${k}" value="${okHex(own[k]) ? own[k] : avatarColours({})[k]}">
    <span class="small muted">${okHex(own[k]) ? 'Your own' : 'Typical of the season'}</span>${okHex(own[k]) ? `<button type="button" class="btn ghost sm" data-avatar-reset="${k}">Use season typical</button>` : ''}</div>`;
  const shape = K.byId.faceShapes.get(doc.settings.faceShape);
  const shapeRow = applySt.quiz ? `<div class="stack shape-quiz">${shapeQuiz()}</div>` : `<div class="row"><label for="faceShape" style="min-width:4.5em">Face shape</label><select id="faceShape"><option value="">Not set</option>${K.faceShapes.map(x => `<option value="${esc(x.id)}"${shape && shape.id === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn sm" data-shape-quiz="start">${shape ? 'Retake the quiz' : 'Not sure? Take the quiz'}</button></div>
    <p class="small muted" style="margin:0">${shape ? esc(shape.tell) + ' ' : ''}How to apply places contour, bronzer, blush and highlight for your shape, and every face chart takes it.</p>`;
  return `<section class="panel stack"><h3>Make-up face</h3>
    ${shapeRow}
    <p class="small muted">The face your looks are drawn on. Each colour is typical of the look's season until you pick your own. Lips are your natural colour, shown under any lipstick.</p>
    ${row('skin', 'Skin')}${row('eyes', 'Eyes')}${row('lips', 'Lips')}${row('hair', 'Hair')}</section>`;
}
function lookOutPanel() {
  const o = lookOut(), chip = (k, id, name) => `<button type="button" class="chip" data-look-out="${k}|${esc(id)}" aria-pressed="${o[k].includes(id)}">${esc(name)}</button>`;
  openDrawer(`<h2>Leave out of suggestions</h2>
  <p class="small muted">Starting points, Shuffle and vibe changes never use what you turn on here. You can still pick it yourself.</p>
  <h3>Parts of the face</h3><div class="chips">${K.faceZones.map(z => chip('zones', z.id, z.name)).join('')}</div>
  <h3>Finishes</h3><div class="chips">${K.finishes.map(f => chip('finishes', f.id, f.name)).join('')}</div>
  <h3>Make-up types</h3><div class="chips">${K.cosmeticTypes.filter(t => t.parent && t.parent !== 'tools').map(t => chip('types', t.id, t.name)).join('')}</div>`);
}
function renderLooks() {
  const s = K.byId.colourSeasons.get(doc.settings.colourSeason);
  return `<div class="bar"><button type="button" class="btn primary" data-look-act="new">New look</button>
    <span class="small muted">${s ? `Suggestions follow your season, <b>${esc(s.name)}</b>.` : 'Pick your colour season on the Colour tab to get suggestions.'}</span>
    ${s ? '' : '<button type="button" class="btn sm" data-tab="colour">Find my season</button>'}<span class="grow"></span><button type="button" class="btn sm" data-look-act="out">Leave out${(o => { const n = o.zones.length + o.finishes.length + o.types.length; return n ? ` (${n})` : ''; })(lookOut())}</button></div>
  ${doc.looks.length ? `<ul class="grid look-grid">${[...doc.looks].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(l => {
      const find = Object.values(l.zones || {}).filter(v => v && v.find).length, ls = K.byId.colourSeasons.get(l.season);
      return `<li class="look-li"><button type="button" class="btn sm look-rev-btn" data-look-review="${esc(l.id)}" title="A one-screen summary of this look">Review</button><button type="button" class="card" data-look="${esc(l.id)}"><span class="ph look-ph">${lookFace(l)}</span><span class="cap"><b>${esc(l.name || 'Look')}</b><span>${esc([ls && ls.name, vibeOf(l) && vibeOf(l).name, find ? `${find} to look for` : ''].filter(Boolean).join(' · '))}</span></span></button></li>`;
    }).join('')}</ul>`
    : '<div class="empty">No looks yet. A look is a face palette, a colour each for lips, cheeks, eyes and nails, picked from your make-up or suggested from your colour season. Tap <i>New look</i> and pick a starting point.</div>'}`;
}

/* Review: a look on one screen, read-only. The face, one line per part (colour, what it is, the brush you'd use),
   the styles, the notes, and what's left to look for. lookRev holds the look (a saved one, or the editor's unsaved draft) */
let lookRev = null;
function lookReview(l) {
  l = lookMatch(l); lookRev = { look: l, saved: !!lookById(l.id) };
  const z = l.zones || {}, s = K.byId.colourSeasons.get(l.season), vb = vibeOf(l);
  const style = id => id === 'liner' ? [l.linerStyle === 'wing' ? 'winged' : '', l.waterline ? 'waterline' : ''].filter(Boolean).join(', ') : id === 'lid' && l.lidStyle === 'smoky' ? 'smoky' : '';
  const rows = K.faceZones.map(fz => {
    const v = z[fz.id], h = zoneHex(v); if (!h) return null;
    const c = v.cos && cosById(v.cos), x = c && (c.shades || []).find(y => y.id === v.shade);
    const what = v.find ? v.name || h : c ? [x && x.name, [c.brand, c.name || cosTypeName(c)].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : 'No longer in your make-up';
    return `<li><i class="lz-sw" style="background:${esc(h)}"></i><span class="rev-part"><b>${esc(fz.name)}${style(fz.id) ? ` <span class="muted">(${esc(style(fz.id))})</span>` : ''}</b><span>${esc(what)}${v.find ? ' <span class="pill find">to look for</span>' : ''}${v.match ? ' <span class="muted">· matched</span>' : ''}</span></span></li>`;
  }).filter(Boolean);
  const left = K.faceZones.filter(fz => z[fz.id] && z[fz.id].none).map(fz => fz.name.toLowerCase());
  const find = Object.values(z).filter(v => v && v.find).length;
  openDrawer(`<div class="look-review">
    <div class="rev-head"><span class="rev-face">${lookFace(l, true, null, true)}<span class="row"><span class="grow"></span>${eyesBtn()}</span></span><div><h2>${esc(l.name || 'This look')}</h2>
      <p class="small muted">${esc([s && s.name, vb && vb.name].filter(Boolean).join(' · ') || 'No season or vibe')}${lookRev.saved ? '' : ' · not saved'}</p>
      ${find ? `<p class="small">${find} colour${find > 1 ? 's' : ''} to look for</p>` : ''}</div></div>
    ${rows.length ? `<ul class="rev-list">${rows.join('')}</ul>` : '<p class="small muted">No colours chosen yet.</p>'}
    ${left.length ? `<p class="small muted">Left out: ${esc(left.join(', '))}.</p>` : ''}
    ${lookNotesHtml(l)}
    ${l.notes ? `<p class="small rev-own"><b>Your notes:</b> ${esc(l.notes)}</p>` : ''}
    <div class="row op-actions"><button type="button" class="btn primary" data-rev-edit>Edit</button><button type="button" class="btn" data-rev-apply>How to apply</button></div>
  </div>`, 'review-panel');
  faceWake();
}

/* The look editor: the face chart on one side, the zones on the other (like an outfit) */
function lookRead() {
  const l = lookEd.look, nm = $('#lkName'), notes = $('#lkNotes'), form = $('#lookForm');
  return { ...l, name: nm ? nm.value.trim() : l.name, notes: notes ? notes.value.trim() || undefined : l.notes, words: form ? formWords(new FormData(form), l) : l.words };
}
function lookForm(l, zone) {
  if (l.linerStyle === 'smoky') { l = { ...l, lidStyle: 'smoky' }; delete l.linerStyle; }
  l = lookMatch(l);
  if (!lookEd || lookEd.look.id !== l.id) lookEd = { look: l, zone: zone || null }; else { lookEd.look = l; if (zone !== undefined) lookEd.zone = zone; }
  const keep = $('#layer .op-side') ? $('#layer .op-side').scrollTop : 0, same = !!$(`#layer [data-look-ed="${CSS.escape(l.id)}"]`);
  const s = K.byId.colourSeasons.get(l.season), vb = vibeOf(l), saved = !!lookById(l.id), zid = lookEd.zone;
  const zoneRow = z => {
    const v = (l.zones || {})[z.id], h = zoneHex(v), open = zid === z.id;
    return `<div class="lz${open ? ' open' : ''}"><button type="button" class="lz-head" data-look-zone="${z.id}" aria-expanded="${open}"><i class="lz-sw" style="${h ? `background:${esc(h)}` : ''}"></i><b>${esc(z.name)}</b><span class="small muted">${esc(zoneText(v))}</span>${v && v.own ? '<span class="pill own" title="Shuffle and vibe changes keep it">Your pick</span>' : ''}${zoneFit(z, s, vb, v)}</button>${open ? zonePicker(z, s, v, vb) : ''}</div>`;
  };
  openDrawer(`<div class="op-fig" data-look-ed="${esc(l.id)}">${lookFace(l, true)}<p class="small muted fig-hint row"><span class="grow">Tap a part of the face to choose its colour.</span>${eyesBtn()}</p></div>
  <div class="op-side">
    <label class="sr-only" for="lkName">Look name</label><input type="text" id="lkName" class="title-edit" value="${esc(l.name || '')}" placeholder="Name this look" autocomplete="off" enterkeyhint="done">
    <div class="row"><label class="small muted" for="lkSeason">Season</label><select id="lkSeason"><option value="">None</option>${Object.entries(CS_FAMILY).map(([f, name]) => `<optgroup label="${name}">${K.colourSeasons.filter(x => x.family === f).map(x => `<option value="${esc(x.id)}"${l.season === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      <span class="grow"></span><button type="button" class="btn sm" data-look-act="shuffle" title="Pick again for every part you haven't chosen yourself">Shuffle</button></div>
    <div class="chips lk-vibes" role="group" aria-label="Vibe"><span class="small muted">Vibe</span>${[{ id: '', name: 'Any' }, ...vibesFor(l.season, l.vibe)].map(x => `<button type="button" class="chip" data-look-vibe="${esc(x.id)}" aria-pressed="${(l.vibe || '') === x.id}"${x.blurb ? ` title="${esc(x.blurb)}"` : ''}>${esc(x.name)}</button>`).join('')}</div>
    ${vb ? `<p class="small muted" style="margin:0">${esc(vb.blurb)} Parts you haven't picked yourself follow it; your picks stay.</p>` : ''}
    ${lookNotesHtml(l)}
    ${s ? '' : '<p class="small muted" style="margin:0">With a season, suggestions come from its palette and your shades in it are marked ✓.</p>'}
    <div class="stack lz-list">${K.faceZones.map(zoneRow).join('')}</div>
    <form class="form" id="lookForm">
      <label class="field">Notes<textarea id="lkNotes" rows="2" placeholder="When to wear it, what it goes with…">${esc(l.notes || '')}</textarea></label>
      ${wordsField(l)}
      <div class="row op-actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-look-apply>How to apply</button><button type="button" class="btn" data-look-review>Review</button>${saved ? `<span style="flex:1"></span><button type="button" class="btn danger" data-look-del="${esc(l.id)}">Delete</button>` : ''}</div>
    </form>
  </div>`, 'outfit-panel');
  faceWake();
  if (same && $('#layer .op-side')) $('#layer .op-side').scrollTop = keep;
  $('#layer .x').focus();
}
function zonePicker(z, s, v, vb) {
  const rg = vb ? vibeRange(z, s) : null, sc = (hex, fin) => vb ? vibeScore(vb, z, hex, rg, fin) : 1;
  const mine = zoneShades(z, s).map(m => ({ ...m, sc: sc(m.x.hex, m.x.finish || '') }));
  if (vb) mine.sort((a, b) => (b.fits - a.fits) || b.sc - a.sc);
  let all = s ? zoneTargets(z, s) : [];
  // with a vibe, the season's colours that fit it (always the best three)
  if (vb) all = all.map(t => ({ t, sc: sc(t.hex) })).sort((a, b) => b.sc - a.sc).filter((x, i) => i < 3 || x.sc >= VIBE_FIT || (v && v.find && v.hex === x.t.hex)).map(x => x.t);
  const left = s ? zoneMissing(z, s) : [];
  const targets = all.filter(t => left.some(m => m.hex === t.hex) || (v && v.find && v.hex === t.hex)); // the chosen one stays even if you have it now
  const cur = x => v && !v.find && v.shade === x.id;
  const lv = lookEd ? lookEd.look : {};
  return `<div class="lz-pick stack">
    ${z.match ? `<div class="row"><button type="button" class="chip" data-look-unpin aria-pressed="${!!(v && v.match)}" title="Your liner closest to the lip colour, the same or a touch deeper; it changes with the lips">Match my ${esc(kname('faceZones', z.match).toLowerCase() === 'lips' ? 'lipstick' : kname('faceZones', z.match).toLowerCase())}</button><span class="small muted">${v && v.match ? 'On: it follows the lips. Pick a liner below to choose your own.' : 'Off: you chose this one.'}</span></div>` : ''}
    ${!v || !v.none ? `<div class="row"><button type="button" class="btn ghost sm" data-look-clear>Leave this part out</button>${v && v.own && !z.match ? '<button type="button" class="btn ghost sm" data-look-unpin>Let Shuffle choose</button>' : ''}</div>` : '<p class="small muted" style="margin:0">Left out of this look. Pick a colour below to add it back.</p>'}
    ${(sk => sk ? `<p class="small lz-skip"><b>${sk[0] === 'You' ? 'Left out of your suggestions.' : `Often skipped for ${esc(sk[0])}.`}</b> ${esc(sk[1])} Still yours to choose.</p>` : '')(zoneSkip(z, s, vb))}
    ${z.id === 'lid' ? `<div class="row liner-opts"><div class="chips" role="group" aria-label="Eyelid style">${[['soft', 'Soft'], ['smoky', 'Smoky']].map(([k, n]) => `<button type="button" class="chip" data-lid-style="${k}" aria-pressed="${(lv.lidStyle === 'smoky' || lv.linerStyle === 'smoky' ? 'smoky' : 'soft') === k}">${n}</button>`).join('')}</div><span class="small muted">Smoky: deepest on the outer lid, blended up and out, smudged under the lower lashes.</span></div>` : ''}
    ${z.id === 'liner' ? `<div class="row liner-opts"><div class="chips" role="group" aria-label="Liner style">${[['line', 'Line'], ['wing', 'Wing']].map(([k, n]) => `<button type="button" class="chip" data-liner-style="${k}" aria-pressed="${(lv.linerStyle === 'wing' ? 'wing' : 'line') === k}">${n}</button>`).join('')}</div><label class="row small"><input type="checkbox" id="lkWaterline"${lv.waterline ? ' checked' : ''}> Waterline too</label></div>` : ''}
    ${mine.length ? `<div><p class="small muted lz-sub">From your make-up${vb ? ` <span class="vibe-key">· <b>fits ${esc(vb.name.toLowerCase())}</b> marked, the rest faded</span>` : ''}</p><ul class="lz-shades">${mine.map(({ c, x, fits, sc: vs }) => `<li><button type="button" class="shade-chip${cur(x) ? ' on' : ''}${vb ? (vs >= VIBE_FIT ? ' vibe' : ' off-vibe') : ''}" data-look-shade="${esc(c.id)}|${esc(x.id)}" aria-pressed="${cur(x)}" title="${esc([x.name, c.brand, c.name].filter(Boolean).join(' · '))}"><i style="background:${esc(shadeBg(x))};color:${inkOn(x.hex)}">${fits ? '✓' : ''}</i><span>${esc(x.name || c.name || cosTypeName(c))}</span><span class="muted">${esc(c.brand || '')}</span></button></li>`).join('')}</ul>${s && !mine.some(m => m.fits) ? '<p class="small muted" style="margin:4px 0 0">None of these is in your season’s palette; a season colour below is something to look for.</p>' : ''}</div>`
      : `<p class="small muted" style="margin:0">No ${esc(z.name.toLowerCase())} make-up with a colour yet.</p>`}
    ${s && all.length && !targets.length ? `<p class="small muted" style="margin:0">Your ✓ shades already cover every ${esc(s.name)} colour for this.</p>` : ''}
    ${targets.length ? `<div><p class="small muted lz-sub">${esc(s.name)} colours to look for${vb ? ` · ${esc(vb.name.toLowerCase())}` : ''}</p><div class="chips">${targets.map(c => `<button type="button" class="chip${vb ? (sc(c.hex) >= VIBE_FIT ? ' vibe' : ' off-vibe') : ''}" data-look-find="${esc(c.hex)}|${esc(c.name)}" aria-pressed="${!!(v && v.find && v.hex === c.hex)}"><i class="swatch" style="background:${esc(c.hex)}"></i>${esc(c.name)}</button>`).join('')}</div></div>` : ''}
  </div>`;
}
// Fills every part you haven't picked yourself (own: true, or left out with none: true); everything else, including
// parts of looks saved before picks were marked, is picked again.
// Your own shades in the palette come first; a season colour to look for only where you have none. No shade is used
// twice. Shuffle (rand) picks at random among the closest few; a vibe or season change takes the best.
const ownZones = l => Object.fromEntries(Object.entries(l.zones || {}).filter(([, v]) => v && (v.own || v.none)));
// wide (Start a look's variations only): a part may take a season colour to look for even where you own a fitting shade
// Parts that follow another (Lip liner follows the lips): your shade of that part's types closest to it, the same or a
// touch deeper (a liner a little deeper than the lipstick keeps the edge neat; a lighter one shows as a ring), else the
// season's colour for it nearest that, else the lip colour a touch deeper, to look for. A part you pick yourself (own)
// or leave out stays; an older look gets its match the first time it opens.
const MATCH_MAX = 22;
function matchFor(z, l) {
  const t = zoneHex((l.zones || {})[z.match]); if (!t) return null;
  const tl = labOf(t), cost = hex => { const x = labOf(hex), dL = x[0] - tl[0]; return dE(x, tl) + (dL > 2 ? (dL - 2) * 1.5 : 0) + (dL < -12 ? -12 - dL : 0); };
  const out = lookOut(), mine = doc.cosmetics.filter(c => zoneTypeOk(z, c)).flatMap(c => (c.shades || []).filter(x => okHex(x.hex) && !outShade(c, x, out)).map(x => ({ c, x, k: cost(x.hex) }))).sort((a, b) => a.k - b.k)[0];
  if (mine && mine.k <= MATCH_MAX) return { cos: mine.c.id, shade: mine.x.id, hex: mine.x.hex, auto: true, match: true };
  const s = K.byId.colourSeasons.get(l.season), c = s && zoneTargets(z, s).map(c => ({ c, k: cost(c.hex) })).sort((a, b) => a.k - b.k)[0];
  if (c && c.k <= MATCH_MAX) return { hex: c.c.hex, name: c.c.name, find: true, auto: true, match: true };
  const dk = rgbHex(hexRgb(t).map(v => v * .86));
  return { hex: dk, name: 'A liner a touch deeper than the lips', find: true, auto: true, match: true };
}
function lookMatch(l) {
  const zones = { ...(l.zones || {}) };
  for (const z of K.faceZones) if (z.match && !(zones[z.id] && (zones[z.id].own || zones[z.id].none)) && !lookOut().zones.includes(z.id)) { const v = matchFor(z, { ...l, zones }); if (v) zones[z.id] = v; else delete zones[z.id]; }
  return { ...l, zones };
}
function lookSuggest(l, rand, wide) {
  const s = K.byId.colourSeasons.get(l.season), zones = ownZones(l), used = new Set(Object.values(zones).map(v => v && v.shade).filter(Boolean));
  const pick = a => rand ? a[Math.floor(Math.random() * Math.min(3, a.length))] : a[0], vb = vibeOf(l);
  // a vibe may move a part's lightness range (Goth: a deep lid), so it can reach colours the part usually doesn't take
  for (const z0 of K.faceZones) {
    const vr = vb && vb.zones && vb.zones[z0.id], z = vr && vr.range ? { ...z0, lightness: vr.range } : z0;
    if (z.optional && !(vb && vb.zones && vb.zones[z.id])) continue; // brow bone, inner corner: only when the vibe asks for them
    if (z.match) continue; // lip liner: follows the lips, below
    if (zones[z.id] || zoneSkip(z, s, vb) || lookOut().zones.includes(z.id)) continue;
    const rg = vb ? vibeRange(z, s) : null, sc = (hex, fin) => vb ? vibeScore(vb, z, hex, rg, fin) : 1;
    // only shades that suit the part (a blue eyeshadow is no highlighter), even when they are in the palette
    // Parts marked ownFirst (contour, bronzer, highlight) take the pan of yours that suits them best, in the palette or not
    const out = lookOut(), mine = zoneShades(z, s).filter(m => !used.has(m.x.id) && m.suits && !outShade(m.c, m.x, out));
    // With a vibe, only your shades that fit it (a season colour to look for where none does), best first; the palette counts as a lift
    if (vb) { mine.forEach(m => { m.sc = sc(m.x.hex, m.x.finish || ''); }); mine.sort((a, b) => (b.sc + (b.fits ? .3 : 0)) - (a.sc + (a.fits ? .3 : 0))); if (!z.ownFirst) mine.splice(0, mine.length, ...mine.filter(m => m.sc >= VIBE_FIT)); }
    const fit = mine.filter(m => m.fits), pr = m => z.prefer && !z.prefer.includes(m.c.type) ? 1 : 0; // highlight: a highlighter before an eyeshadow
    if (wide) {
      const own = (z.ownFirst ? [...mine].sort((a, b) => pr(a) - pr(b)) : fit.length ? fit : mine).slice(0, 3), t = zoneTargets(z, s); if (vb) t.sort((a, b) => sc(b.hex) - sc(a.hex));
      const pool = [...own.map(m => ({ m })), ...t.slice(0, 4).map(c => ({ c }))];
      if (pool.length) { const p = pool[Math.floor(Math.random() * pool.length)]; if (p.m) { zones[z.id] = { cos: p.m.c.id, shade: p.m.x.id, hex: p.m.x.hex, auto: true }; used.add(p.m.x.id); } else zones[z.id] = { hex: p.c.hex, name: p.c.name, find: true, auto: true }; continue; }
    }
    if (z.ownFirst) mine.sort((a, b) => pr(a) - pr(b) || zoneMiss(z, a.x.hex) - zoneMiss(z, b.x.hex) || (b.fits - a.fits) || (vb ? b.sc - a.sc : a.d - b.d));
    if (fit.length || ((!s || z.ownFirst) && mine.length)) { const m = pick(z.ownFirst ? mine : fit.length ? fit : mine); zones[z.id] = { cos: m.c.id, shade: m.x.id, hex: m.x.hex, auto: true }; used.add(m.x.id); continue; }
    const t = zoneTargets(z, s); if (vb) t.sort((a, b) => sc(b.hex) - sc(a.hex)); if (t.length) { const c = pick(t); zones[z.id] = { hex: c.hex, name: c.name, find: true, auto: true }; }
  }
  // a new look takes the vibe's liner and eyelid styles (Goth: a smoky lid); after that the style is yours
  const fresh = !Object.keys(l.zones || {}).length;
  return { ...lookMatch({ ...l, zones }), ...(vb && vb.linerStyle && !l.linerStyle && fresh ? { linerStyle: vb.linerStyle } : {}), ...(vb && vb.lidStyle && !l.lidStyle && fresh ? { lidStyle: vb.lidStyle } : {}) };
}
let lookStarts = [], startSel = 0, startVar = 0, startWide = false, startStep = 1;
let startSeason = null; // the season picked on Start a look (yours until you change it)
const START_VARS = 10;
// Up to ten clearly different takes on one starting point: the best one first (the default), then Shuffle-style picks
// with a different set of colours. Only made when the mode is picked, and kept until the season or the wide tick changes
// The variations: the first is the closest match. Then one built around each of the season's key colours (its
// palette, in order, the vibe's favourites first): the colour goes on the part it suits best (lips, eyelid, cheeks or
// nails; the least used part when several suit it), as a shade you own that matches it (or the colour itself to look
// for, with the wide tick), and the rest is suggested around it. Where the vibe allows, some try a wing or a smoky lid.
// Random takes fill the rest
const ANCHOR_ZONES = ['lips', 'lid', 'cheeks', 'nails'];
function startAnchor(c, s, vb, count) {
  const out = lookOut(), zs = K.faceZones.filter(z => ANCHOR_ZONES.includes(z.id) && !zoneSkip(z, s, vb) && !out.zones.includes(z.id) && zoneMiss(z, c.hex) <= 6);
  zs.sort((x, y) => (count[x.id] || 0) - (count[y.id] || 0) || zoneMiss(x, c.hex) - zoneMiss(y, c.hex));
  const lc = labOf(c.hex);
  for (const z of zs) {
    const m = zoneShades(z, s).filter(m => m.suits && !outShade(m.c, m.x, out)).map(m => ({ m, d: dE(labOf(m.x.hex), lc) })).filter(x => x.d <= CS_MATCH).sort((p, q) => p.d - q.d)[0];
    if (m) return { z, v: { cos: m.m.c.id, shade: m.m.x.id, hex: m.m.x.hex } };
    if (startWide) return { z, v: { hex: c.hex, name: c.name, find: true } };
  }
  return null;
}
function startVars(st, season) {
  if (st.vars) return st.vars;
  const s = K.byId.colourSeasons.get(season), vb = st.vb, styles = (vb && vb.styles) || [];
  const sig = l => K.faceZones.map(z => zoneHex(l.zones[z.id]) || '').join() + (l.linerStyle || '') + (l.lidStyle || ''), out = [st.look], seen = new Set([sig(st.look)]);
  const base = { id: '', season, vibe: vb ? vb.id : undefined };
  const style = (v, k) => { // every other one tries a style the vibe allows (a wing needs a liner)
    const tries = styles.filter(t => t === 'smoky' ? v.zones.lid && !v.lidStyle : v.zones.liner && !v.linerStyle);
    if (!tries.length || k % 2) return v;
    const t = tries[Math.floor(k / 2) % tries.length];
    return t === 'smoky' ? { ...v, lidStyle: 'smoky' } : { ...v, linerStyle: 'wing' };
  };
  const add = v => { const g = sig(v); if (seen.has(g)) return false; seen.add(g); out.push(v); return true; };
  if (s) {
    const cs = [...s.colours]; if (vb) { const sc = c => Math.max(0, ...K.faceZones.filter(z => ANCHOR_ZONES.includes(z.id)).map(z => vibeScore(vb, z, c.hex, vibeRange(z, s), ''))); cs.sort((x, y) => sc(y) - sc(x)); }
    const count = {};
    for (const c of cs) {
      if (out.length >= START_VARS) break;
      const an = startAnchor(c, s, vb, count); if (!an) continue;
      const v = lookSuggest({ ...base, zones: { [an.z.id]: { ...an.v, own: true } } }, true, startWide);
      v.zones[an.z.id] = { ...an.v, auto: true };
      if (add(style({ ...v, anchor: { name: c.name, zone: an.z.id } }, out.length))) count[an.z.id] = (count[an.z.id] || 0) + 1;
    }
  }
  for (let k = 0; k < 120 && out.length < START_VARS; k++) add(style(lookSuggest({ ...base, zones: {} }, true, startWide), out.length));
  return (st.vars = out);
}
// Start a look, in two steps. 1: pick a vibe (the modes on the right, the picked one large on the left).
// 2: pick one of its variations, larger, with Back to the vibes. Start configuring (bottom right) opens the editor
function lookStart(season = startSeason !== null ? startSeason : doc.settings.colourSeason || '') {
  if (season !== startSeason || !lookStarts.length) {
    startSeason = season; startSel = 0; startVar = 0; startStep = 1;
    lookStarts = [null, ...vibesFor(season)].map(vb => ({ vb, look: lookSuggest({ id: '', season, vibe: vb ? vb.id : undefined, zones: {} }) }));
  }
  const s = K.byId.colourSeasons.get(season), all = new Set(K.faceZones.map(z => z.id));
  if (startStep === 0) return startPanel(startSeasonGrid(season), 0);
  const st = startSel === 'blank' ? null : lookStarts[startSel] || lookStarts[0];
  const vars = st ? startVars(st, season) : [], step = vars.length > 1 || (st && s) ? startStep : 1;
  const cur = step === 2 ? vars[startVar] || vars[0] : st ? st.look : { season, zones: {} };
  const name = st ? (st.vb ? st.vb.name : 'Season best') : 'Blank', blurb = st ? (st.vb ? st.vb.blurb : 'The closest matches, with no particular mood.') : 'Start empty and choose every part yourself.';
  const sw = look => `<span class="start-sw">${K.faceZones.map(z => zoneHex(look.zones[z.id])).filter(Boolean).map(h => `<i class="swatch" style="background:${esc(h)}"></i>`).join('')}</span>`;
  // note: what it's like to wear, on the card itself, so every vibe and variation can be read without picking it
  const card = (attr, i, on, look, nm, cls = '', note = '') => `<li><button type="button" class="card${cls}" ${attr}="${i}" aria-pressed="${on}"><span class="ph look-ph">${lookFace(look)}</span><span class="cap">${sw(look)}<b>${esc(nm)}</b>${note ? `<span class="card-note">${note}</span>` : ''}</span></button></li>`;
  const vibeNote = vb => vb ? [vb.mood && `<em>${esc(vb.mood)}</em>`, vb.where && esc(vb.where)].filter(Boolean).join(' ') : esc('The closest matches, with no particular mood.');
  const varNote = v => lookNotes(v).notes.map(esc).join(' ');
  const varName = (v, j) => [v.anchor ? `${v.anchor.name} ${kname('faceZones', v.anchor.zone).toLowerCase()}` : `Variation ${j + 1}`, v.lidStyle === 'smoky' && 'smoky', v.linerStyle === 'wing' && 'wing'].filter(Boolean).join(', ');
  const left = `<div class="start-pick stack"><div class="start-big">${lookFace(cur, true, all)}</div><div class="row"><span class="grow"></span>${eyesBtn()}</div>
      <div><h3 style="margin:0">${esc(name)}${step === 2 ? ` · ${(vars[startVar] ? startVar : 0) ? esc(varName(cur, startVar)) : 'closest match'}` : ''}</h3><p class="small muted" style="margin:2px 0 0">${esc(blurb)}</p>${st ? lookNotesHtml(cur) : ''}</div></div>`;
  const right = step === 1 ? `<div class="stack">
      <p class="small muted" style="margin:0"><b>Step 1 of 2: pick a vibe.</b> ${s ? `From your make-up and ${esc(s.name)}’s palette, one for each vibe.` : 'From your make-up, one for each vibe. Pick your colour season on the Colour tab for palette suggestions too.'}</p>
      <ul class="grid look-grid start-grid">${lookStarts.map(({ vb, look }, i) => card('data-look-start', i, startSel === i, look, vb ? vb.name : 'Season best', '', vibeNote(vb))).join('')}${card('data-look-start', 'blank', startSel === 'blank', { season, zones: {} }, 'Blank', ' start-blank')}</ul></div>`
    : `<div class="stack">
      <p class="small muted" style="margin:0"><b>Step 2 of 2: pick a variation.</b> ${vars.length > 1 ? `${vars.length} clearly different takes on ${esc(name.toLowerCase())}; the first is the closest match.` : `Only one take on ${esc(name.toLowerCase())} from what you have${s && !startWide ? '; tick below to try colours you don’t own yet' : ''}.`}</p>
      ${st && st.vb && (st.vb.mood || st.vb.where) ? `<p class="small start-vibe-note">${vibeNote(st.vb)}</p>` : ''}
      ${s ? `<label class="row small"><input type="checkbox" id="startWide"${startWide ? ' checked' : ''}> Use ${esc(s.name)} colours I don’t own yet, to cover more ground</label>` : ''}
      <ul class="grid look-grid start-grid start-var-grid">${vars.map((v, j) => card('data-start-var', j, j === (vars[startVar] ? startVar : 0), v, j ? varName(v, j) : 'Closest match', '', varNote(v))).join('')}</ul></div>`;
  const foot = `<div class="start-foot">${step === 2 ? '<button type="button" class="btn ghost" data-start-step="1">← Back to vibes</button>' : '<span class="small muted">You can change every part after.</span>'}<span class="grow"></span>
    ${step === 1 && st ? '<button type="button" class="btn" data-start-step="2">Variations →</button>' : ''}<button type="button" class="btn primary" data-start-go>Start configuring</button></div>`;
  const html = `<h2>Start a look</h2>
  ${step === 1 ? `<div class="row"><span class="small muted">Season</span><b>${s ? esc(s.name) : 'None (your shades only)'}${s && s.id === doc.settings.colourSeason ? ' <span class="small muted">(yours)</span>' : ''}</b><button type="button" class="btn ghost sm" data-start-step="0">Change season</button></div>` : ''}
  <div class="start-layout start-step-${step}">${left}${right}</div>${foot}`;
  startPanel(html, step);
}
// Already open: swap the contents only, so picking doesn't replay the drawer's slide-in or lose the scroll
function startPanel(html, step) {
  const open = $('#layer .drawer.start-panel');
  if (open) { const y = open.dataset.step === String(step) ? open.scrollTop : 0; open.innerHTML = `<button type="button" class="x" data-close aria-label="Close">×</button>${html}`; open.scrollTop = y; open.dataset.step = step; }
  else { openDrawer(html, 'start-panel'); const d = $('#layer .drawer.start-panel'); if (d) d.dataset.step = step; }
  faceWake();
}
// Change season: every season's face, in its own scene and typical colouring, wearing its best look, by family
function startSeasonGrid(season) {
  const card = (id, nm, sub) => { const look = lookSuggest({ id: '', season: id, zones: {} });
    return `<li><button type="button" class="card" data-start-season="${esc(id)}" aria-pressed="${season === id}"><span class="ph look-ph">${lookFace(look)}</span><span class="cap"><b>${esc(nm)}</b><span>${esc(sub)}</span></span></button></li>`; };
  return `<h2>Start a look</h2>
  <p class="small muted" style="margin:0"><b>Pick a season.</b> Each face wears that season’s closest look from your make-up and its palette.</p>
  ${Object.entries(CS_FAMILY).map(([fam, nm]) => `<h3 class="start-fam">${esc(nm)}</h3><ul class="grid look-grid start-grid start-season-grid">${K.colourSeasons.filter(x => x.family === fam).map(x => card(x.id, x.name, x.id === doc.settings.colourSeason ? 'Yours' : '')).join('')}</ul>`).join('')}
  <h3 class="start-fam">Other</h3><ul class="grid look-grid start-grid start-season-grid">${card('', 'None', 'Your shades only')}</ul>
  <div class="start-foot"><button type="button" class="btn ghost" data-start-step="1">← Back</button><span class="grow"></span></div>`;
}
// How to apply (Make-up tab, its own view): a big face and the checklist for one look. Ticking a step shows that part
// on the face, put on with a brush that moves the way the step says; untick to take it off again. Only in memory
let applySt = { id: null, draft: null, shown: new Set(), quiz: null };
const lookList = () => [...doc.looks].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
function applyLook() {
  if (applySt.draft && applySt.draft.id === applySt.id) return applySt.draft;
  return lookById(applySt.id) || lookList()[0] || null;
}
function renderApply() {
  const l = applyLook();
  if (!l) return '<div class="empty">No looks yet. Make one on the <i>Looks</i> tab, then come back here to see how to put it on, step by step.</div>';
  const unsaved = applySt.draft && applySt.draft.id === l.id && !lookById(l.id);
  return `<div class="apply-view">
    <div class="apply-fig">${lookFace(l, true, applySt.shown)}
      <div class="row"><button type="button" class="btn ghost sm" data-apply-all="hide">Start bare</button><span class="grow"></span>${eyesBtn()}<button type="button" class="btn sm" data-apply-all="show">Show the whole look</button></div></div>
    <div class="apply-side stack">
      <div class="row"><label class="small muted" for="applyLook">Look</label><select id="applyLook">${unsaved ? `<option value="${esc(l.id)}" selected>${esc(l.name || 'This look')} (not saved)</option>` : ''}${lookList().map(x => `<option value="${esc(x.id)}"${x.id === l.id ? ' selected' : ''}>${esc(x.name || 'Look')}</option>`).join('')}</select>
        <button type="button" class="btn sm" data-apply-edit>Edit colours</button></div>
      ${applyPane(l)}</div></div>`;
}
// Brush strokes for the animation, in face chart units, both sides of the face (pats on the lid, wiper strokes in the
// crease, a line along the lashes, a sweep under the cheekbone, a '3' for bronzer, circles on the cheeks, taps of light)
const BRUSH = {
  lid: 'M68 129 L74 123 L80 127 L86 121 L92 126 L100 122 L104 128 M136 128 L140 122 L148 126 L154 121 L160 127 L166 123 L172 129',
  crease: 'M104 118 Q92 108 70 120 Q90 112 102 120 Q90 108 72 118 M136 118 Q148 108 170 120 Q150 112 138 120 Q150 108 168 118',
  liner: 'M65 131 Q86 141 107 131 M175 131 Q154 141 133 131',
  browbone: 'M74 114 Q88 109 102 113 M138 113 Q152 109 166 114',
  inner: 'M108 130 l-2 3 l3 0 M132 130 l2 3 l-3 0',
  // (the wing reuses the line's path; the fade-in shows the shape)
  contour: 'M52 166 Q66 180 92 190 Q70 180 56 172 Q68 184 90 188 M188 166 Q174 180 148 190 Q170 180 184 172 Q172 184 150 188',
  bronze: 'M58 92 Q74 102 60 112 Q74 122 58 134 M182 92 Q166 102 180 112 Q166 122 182 134',
  cheeks: 'M66 176 a14 9 -12 1 0 28 0 a14 9 -12 1 0 -28 0 a10 6 -12 1 0 20 0 M146 176 a14 9 12 1 0 28 0 a14 9 12 1 0 -28 0 a10 6 12 1 0 20 0',
  highlight: 'M64 160 L72 157 L80 155 M120 156 L120 172 M160 155 L168 157 L176 160',
  lips: 'M102 212 Q110 205 120 209 Q130 205 138 212 Q120 226 102 212',
  lipliner: 'M120 208 Q110 204 100 212 M120 208 Q130 204 140 212 M120 222 Q108 222 100 212 M120 222 Q132 222 140 212',
};
// Where each powder goes, shown as a dashed area while Show me plays (the same places the chart draws them)
const AREA = {
  contour: 'M48 162 Q66 176 94 184 L92 197 Q63 189 47 175Z M192 162 Q174 176 146 184 L148 197 Q177 189 193 175Z',
  browbone: 'M70 113 Q86 104 104 111 L104 117 Q86 112 70 119Z M136 111 Q154 104 170 113 L170 119 Q154 112 136 117Z',
  inner: 'M102 131.5 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0Z M128 131.5 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0Z',
  bronze: 'M49 112 a11 24 0 1 0 22 0 a11 24 0 1 0 -22 0Z M169 112 a11 24 0 1 0 22 0 a11 24 0 1 0 -22 0Z',
  cheeks: 'M56 176 a24 17 0 1 0 48 0 a24 17 0 1 0 -48 0Z M136 176 a24 17 0 1 0 48 0 a24 17 0 1 0 -48 0Z',
  highlight: 'M59 158 a15 6 0 1 0 30 0 a15 6 0 1 0 -30 0Z M151 158 a15 6 0 1 0 30 0 a15 6 0 1 0 -30 0Z M116 164 a4 11 0 1 0 8 0 a4 11 0 1 0 -8 0Z',
  set: 'M86 86 Q120 74 154 86 L152 104 Q120 96 88 104Z M112 104 L128 104 L126 188 L114 188Z M70 141 Q86 151 102 141 Q86 157 70 141Z M138 141 Q154 151 170 141 Q154 157 138 141Z M106 224 Q120 231 134 224 L132 238 Q120 244 108 238Z',
};
BRUSH.set = 'M92 92 L148 92 M120 106 L120 184 M74 146 Q86 152 100 146 M140 146 Q154 152 166 146 M110 232 L130 232';
const SET_HEX = '#efe3d6'; // setting powder: a translucent veil, not a colour
// Mascara: the colour of a mascara you own (its first shade), else black-brown
const MASCARA_HEX = () => { const c = doc.cosmetics.find(x => x.type === 'mascara' && (x.shades || []).some(s => okHex(s.hex))); return c ? c.shades.find(s => okHex(s.hex)).hex : '#1d1717'; };
// The wand: wiggled at the roots, then pulled out along each lash, outer lashes last
BRUSH.mascara = 'M76 136 l-1 4 l2 0 l-3 6 M82 137 l0 4 l2 0 l-2 6 M88 138 l0 4 l2 0 l0 6 M95 137 l0 4 l2 0 l1 6 M145 137 l0 4 l-2 0 l-1 6 M152 138 l0 4 l-2 0 l0 6 M158 137 l0 4 l-2 0 l2 6 M164 136 l1 4 l-2 0 l3 6';
// Nails, as drawn on the hand: [x, y, w, h] for the fingers (base is the bottom edge), then the thumb
const NAILS = [[238.5, 192, 7, 10], [252.5, 182, 7, 10], [266.5, 186, 7, 10], [280, 199, 6, 9]];
// Show me (loop) plays until you stop it or pick another step; ticking a step plays it once
function applyPlay(id, loop) {
  const svg = $('#main svg.face-lg'); if (!svg) return;
  const g = svg.querySelector(`[data-zone="${id}"]`);
  if (g) { g.classList.remove('applying'); void g.getBoundingClientRect(); g.classList.add('applying'); }
  const l = applyLook(), hex = id === 'set' ? SET_HEX : id === 'mascara' ? MASCARA_HEX() : l && zoneHex((l.zones || {})[id]), art = svg.querySelector('.face-art');
  if (!hex || !art || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (id === 'nails') return g && paintNails(g, hex, loop);
  if (!BRUSH[id]) return;
  if (loop && AREA[id]) art.insertAdjacentHTML('beforeend', `<g class="apply-area"><path d="${AREA[id]}" fill="#ffffff" fill-opacity=".16" stroke="#ffffff" stroke-opacity=".75" stroke-width="2.6"/><path d="${AREA[id]}" fill="none" stroke="#2b2b2b" stroke-opacity=".8" stroke-width="1.3" stroke-dasharray="4 3"/></g>`);
  art.insertAdjacentHTML('beforeend', `<g class="brush">${id === 'mascara' ? `<ellipse rx="2.6" ry="6" fill="${esc(hex)}" stroke="var(--ink)" stroke-width="1"/>` : `<circle r="6" fill="${esc(hex)}" stroke="var(--ink)" stroke-width="1.2"/>`}<path d="M3 -3 L16 -16" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/><animateMotion dur="2.4s" fill="freeze" begin="indefinite"${loop ? ' repeatCount="indefinite"' : ''} path="${BRUSH[id]}"/></g>`);
  const b = art.lastElementChild; b.querySelector('animateMotion').beginElement(); if (!loop) setTimeout(() => b.remove(), 2500);
}
// One nail at a time, colour flowing from the base of the nail to its tip; looped, the hand starts bare again each round
function paintNails(g, hex, loop) {
  const hand = (g.querySelector('rect') || {}).parentNode; if (!hand) return; // the group the nails sit in (it carries the hand's tilt)
  hand.querySelectorAll('rect, ellipse').forEach(el => { el.style.opacity = '0'; });
  const n = NAILS.length + 1, per = 0.55, dur = n * per + 1.2, kt = (k, a, b) => `0;${(k * per / dur).toFixed(3)};${((k * per + per * .85) / dur).toFixed(3)};1`;
  const nail = (k, x, y, w, h, tf = '') => `<rect class="nail-paint" x="${x}" y="${y + h}" width="${w}" height="0" rx="${w / 2}" fill="${esc(hex)}"${tf}>
      <animate attributeName="height" values="0;0;${h};${h}" keyTimes="${kt(k)}" dur="${dur}s" begin="indefinite" fill="freeze"${loop ? ' repeatCount="indefinite"' : ''}/>
      <animate attributeName="y" values="${y + h};${y + h};${y};${y}" keyTimes="${kt(k)}" dur="${dur}s" begin="indefinite" fill="freeze"${loop ? ' repeatCount="indefinite"' : ''}/></rect>`;
  hand.insertAdjacentHTML('beforeend', `<g class="nail-paints">${NAILS.map(([x, y, w, h], k) => nail(k, x, y, w, h)).join('')}${nail(NAILS.length, 223.4, 214.9, 6.4, 9.2, ' transform="rotate(24 226.6 219.5)"')}</g>`);
  hand.querySelectorAll('.nail-paints animate').forEach(an => an.beginElement());
  if (!loop) setTimeout(() => { hand.querySelectorAll('rect:not(.nail-paint), ellipse').forEach(el => { el.style.opacity = ''; }); const p = hand.querySelector('.nail-paints'); if (p) p.remove(); }, dur * 1000 + 100);
}
// After a re-render of How to apply, keep a looping Show me going
function applyResume() { if (applySt.playing && applySt.shown.has(applySt.playing)) applyPlay(applySt.playing, true); else applySt.playing = null; }
// Your brushes for a step: those of the kinds it names (settings.brushes holds your default per step, by step id)
const brushesFor = st => st.tools.filter(t => t !== 'fingers').flatMap(t => doc.cosmetics.filter(c => c.type === t));
const brushDefault = st => { const id = (doc.settings.brushes || {})[st.id]; return id ? doc.cosmetics.find(c => c.id === id) || null : null; };
// settings.brushKinds: your default brush of each kind (cosmetic type id), set on the Brushes view; a step's own default wins
const brushKind = (st, mine = brushesFor(st)) => { const k = doc.settings.brushKinds || {}; for (const t of st.tools) { const c = k[t] && mine.find(x => x.id === k[t]); if (c) return c; } return null; };
const brushPick = (st, mine = brushesFor(st)) => { const d = brushDefault(st); return d && mine.includes(d) ? d : brushKind(st, mine) || mine[0] || null; };
// The checklist for a look, in order, placed for your face shape, with tool options (yours first)
function applyPane(l) {
  const shape = K.byId.faceShapes.get(doc.settings.faceShape), out = lookOut();
  const owned = t => doc.cosmetics.filter(c => c.type === t);
  const steps = K.application.map(st => {
    if (st.zone) {
      const v = (l.zones || {})[st.zone], h = zoneHex(v); if (!h) return null;
      const lidSmoky = l.lidStyle === 'smoky' || l.linerStyle === 'smoky', extra = st.variants ? [st.zone === 'lid' && lidSmoky && 'smoky', st.zone === 'liner' && l.linerStyle === 'wing' && 'wing', st.zone === 'liner' && l.waterline && 'waterline'].filter(k => k && st.variants[k]).map(k => st.variants[k]) : [];
      return { st, name: kname('faceZones', st.zone) + (st.zone === 'liner' ? [l.linerStyle === 'wing' ? ', winged' : '', l.waterline ? ' + waterline' : ''].join('') : st.zone === 'lid' && lidSmoky ? ', smoky' : ''), what: zoneText(v), hex: h, extra };
    }
    const have = st.types.filter(t => !out.types.includes(t)).flatMap(owned); if (!have.length) return null;
    return { st, name: st.name, what: have.map(c => c.name || cosTypeName(c)).join(', ') };
  }).filter(Boolean);
  const tools = st => {
    const kinds = st.tools.map(t => `<span class="chip static">${t === 'fingers' ? 'Fingers' : esc(kname('cosmeticTypes', t))}</span>`).join('');
    const mine = brushesFor(st), pick = brushPick(st, mine);
    return kinds + (mine.length ? `<span class="small muted apply-yours">Yours:</span>${mine.map(c => { const p = cosCover(c);
      return `<button type="button" class="chip brush-pick" data-brush-pick="${esc(st.id)}" data-brush="${esc(c.id)}" aria-pressed="${pick === c}" title="${pick === c ? (brushDefault(st) === c ? 'Your default for this step' : brushKind(st, mine) === c ? `Your default ${cosTypeName(c).toLowerCase()}` : 'Suggested: tap to make it your default for this step') : 'Make this your default for this step'}">${p ? `<img alt="" data-photo="${esc(p.id)}">` : ''}${brushKind(st, mine) === c ? '★ ' : ''}${esc([c.brand, c.name || cosTypeName(c)].filter(Boolean).join(' '))}</button>`; }).join('')}` : '');
  };
  return `<div class="row"><span class="small muted">${shape ? `Placed for your <b>${esc(shape.name.toLowerCase())}</b> face.` : 'No face shape set yet: contour, bronzer, blush and highlight are placed for it once you pick one or take the quiz.'}</span><button type="button" class="btn ghost sm" data-tab="settings">${shape ? 'Change in Settings' : 'Set it in Settings'}</button></div>
    ${steps.length ? `<ol class="apply-list">${steps.map(({ st, name, what, hex, extra = [] }) => { const on = applySt.shown.has(st.id); return `<li class="${on ? 'on' : ''}">
      <div class="apply-head"><label><input type="checkbox" data-apply-step="${esc(st.id)}"${on ? ' checked' : ''}>${hex ? `<i class="lz-sw" style="background:${esc(hex)}"></i>` : ''}<b>${esc(name)}</b></label><span class="small muted">${esc(what)}</span>${BRUSH[st.zone || st.id] || st.zone === 'nails' ? `<button type="button" class="btn ghost sm" data-apply-play="${esc(st.zone || st.id)}" aria-pressed="${applySt.playing === (st.zone || st.id)}" title="Show how and where it goes on">${applySt.playing === (st.zone || st.id) ? '■ Stop' : '▶ Show me'}</button>` : ''}</div>
      <p class="small"><b>${esc(st.area)}.</b> ${esc(st.technique)}</p>
      ${extra.map(x => `<p class="small">${esc(x)}</p>`).join('')}
      ${shape && st.shapes && st.shapes[shape.id] ? `<p class="small apply-shape"><b>For ${esc(shape.name.toLowerCase())} faces:</b> ${esc(st.shapes[shape.id])}</p>` : ''}
      ${st.tools.length ? `<div class="chips apply-tools"><span class="small muted">With</span>${tools(st)}</div>` : ''}
    </li>`; }).join('')}</ol>
    <p class="small muted" style="margin:0">Tick a step to put it on the face (untick to take it off). Each step names the kind of brush; your brushes (the <i>Brushes</i> view) are offered under it, one picked for you: your default for that step, else your default brush of that kind (★), else the first. Tap one to make it your default for that step.</p>`
    : '<p class="small muted">Choose some colours first; the steps follow the parts of this look.</p>'}`;
}
// Face shape quiz: three looks in the mirror, hair pulled back. The shape matching most answers wins (the first on a tie)
const SHAPE_QUIZ = [
  ['length', 'Looking straight on, how long is your face compared with its width?', [['equal', 'About as long as wide'], ['little', 'A little longer than wide'], ['clearly', 'Clearly longer than wide']]],
  ['widest', 'Which is the widest part of your face?', [['forehead', 'Forehead'], ['cheeks', 'Cheekbones'], ['jaw', 'Jaw'], ['same', 'All about the same']]],
  ['jaw', 'How does your jaw meet your chin?', [['soft', 'Soft and rounded'], ['angular', 'Square and angular'], ['pointed', 'Narrow, to a pointed chin']]],
];
function shapeQuiz() {
  const a = applySt.quiz, q = SHAPE_QUIZ.find(([k]) => !a[k]);
  if (q) return `<p class="small muted" style="margin:0">Pull your hair back and look straight into a mirror. Question ${SHAPE_QUIZ.indexOf(q) + 1} of ${SHAPE_QUIZ.length}.</p>
    <h3 style="margin:0">${esc(q[1])}</h3><div class="stack">${q[2].map(([v, n]) => `<button type="button" class="btn" data-shape-quiz="${q[0]}|${v}">${esc(n)}</button>`).join('')}</div>
    <div><button type="button" class="btn ghost sm" data-shape-quiz="cancel">Cancel</button></div>`;
  const best = K.faceShapes.map(x => ({ x, n: SHAPE_QUIZ.filter(([k]) => x.quiz[k].includes(a[k])).length })).sort((p, q) => q.n - p.n)[0].x;
  return `<h3 style="margin:0">You look to have a ${esc(best.name.toLowerCase())} face</h3><p class="small muted" style="margin:0">${esc(best.tell)} If that doesn't sound like you, pick another below.</p>
    <div class="chips">${K.faceShapes.map(x => `<button type="button" class="chip" data-shape-pick="${esc(x.id)}" aria-pressed="${x.id === best.id}">${esc(x.name)}</button>`).join('')}</div>
    <div class="row"><button type="button" class="btn primary" data-shape-pick="${esc(best.id)}">Use ${esc(best.name.toLowerCase())}</button><button type="button" class="btn ghost sm" data-shape-quiz="cancel">Cancel</button></div>`;
}
// Start a look has its own listener: its cards hold small face charts whose parts carry data-zone
document.addEventListener('click', e => {
  const t = e.target.closest('#layer [data-look-start], #layer [data-start-var], #layer [data-start-go], #layer [data-start-step], #layer [data-start-season]'); if (!t) return;
  e.stopImmediatePropagation(); const d = t.dataset;
  if (d.startSeason !== undefined) { startStep = 1; return lookStart(d.startSeason); }
  if (d.startStep) { startStep = +d.startStep; return lookStart(startSeason); }
  if (d.lookStart !== undefined) { startSel = d.lookStart === 'blank' ? 'blank' : +d.lookStart; startVar = 0; return lookStart(startSeason); }
  if (d.startVar !== undefined) { startVar = +d.startVar; return lookStart(startSeason); }
  lookEd = null; const st = startSel === 'blank' ? null : lookStarts[startSel];
  if (!st) return lookForm({ id: uid(), name: '', season: startSeason || '', zones: {} }, 'lips');
  const v = (st.vars || [st.look])[startVar] || st.look;
  const { anchor, ...lv } = v;
  return lookForm({ ...lv, id: uid(), name: st.vb ? st.vb.name : '' });
}, true);
const setZone = (id, v) => { const l = lookRead(); const zones = { ...(l.zones || {}) }; if (v) zones[id] = v; else delete zones[id]; lookForm(lookMatch({ ...l, zones })); };
document.addEventListener('click', e => {
  const t = e.target.closest('button,[data-zone]'); if (!t) return;
  const d = t.dataset;
  if (d.look && !t.closest('#layer')) { lookEd = null; return lookForm(structuredClone(lookById(d.look))); }
  if (d.avatarReset) { const a = { ...(doc.settings.avatar || {}) }; delete a[d.avatarReset]; setSetting('avatar', a); return render(); }
  if (d.lookReview !== undefined) { const l = d.lookReview ? lookById(d.lookReview) : lookEd && lookRead(); lookEd = null; return l && lookReview(structuredClone(l)); }
  if (d.revEdit !== undefined && lookRev) { const l = lookRev.look; lookRev = null; lookEd = null; return lookForm(structuredClone(l)); }
  if (d.revApply !== undefined && lookRev) { const { look } = lookRev; lookRev = null; applySt = { id: look.id, draft: look, shown: new Set(), quiz: null }; closeDrawer(); return setCosF('view', 'apply'); }
  if (d.lookApply !== undefined && lookEd) { applySt = { id: lookEd.look.id, draft: lookRead(), shown: new Set(), quiz: null }; lookEd = null; closeDrawer(); return setCosF('view', 'apply'); }
  if (d.applyEdit !== undefined) { const l = applyLook(); lookEd = null; return l && lookForm(structuredClone(l)); }
  if (d.applyAll) { const l = applyLook(); applySt.shown = d.applyAll === 'show' && l ? new Set(K.application.map(x => x.id)) : new Set(); return render(); }
  if (d.brushPick) { setSetting('brushes', { ...(doc.settings.brushes || {}), [d.brushPick]: d.brush }); return render(); }
  if (d.applyPlay) { applySt.playing = applySt.playing === d.applyPlay ? null : d.applyPlay; if (applySt.playing) applySt.shown.add(d.applyPlay); return render(); }
  if (d.shapeQuiz) { const [k, v] = d.shapeQuiz.split('|'); applySt.quiz = k === 'cancel' ? null : k === 'start' ? {} : { ...applySt.quiz, [k]: v }; return render(); }
  if (d.shapePick) { applySt.quiz = null; setSetting('faceShape', d.shapePick); return render(); }
  if (d.lookAct === 'out') return lookOutPanel();
  if (d.lookOut) { const [k, id] = d.lookOut.split('|'), o = lookOut(); o[k] = o[k].includes(id) ? o[k].filter(x => x !== id) : [...o[k], id]; setSetting('lookOut', o); lookOutPanel(); return render(); }
  if (d.lookAct === 'new') { lookEd = null; startSeason = null; lookStarts = []; startStep = 1; return lookStart(); }
  if (!lookEd || !t.closest('#layer')) return;
  if (d.zone || d.lookZone) { const id = d.zone || d.lookZone; return lookForm(lookRead(), lookEd.zone === id && d.lookZone ? null : id); }
  if (d.lookAct === 'shuffle') {
    const l = lookSuggest(lookRead(), true); lookForm(l);
    if (!l.season) toast('Without a season, these are just your own shades. Pick a season for palette suggestions.', 5000);
    return;
  }
  if (d.lookShade) { const [cid, sid] = d.lookShade.split('|'), c = cosById(cid), x = c && (c.shades || []).find(s => s.id === sid); return x && setZone(lookEd.zone, { cos: cid, shade: sid, hex: x.hex, own: true }); }
  if (d.lookFind) { const i = d.lookFind.indexOf('|'); return setZone(lookEd.zone, { hex: d.lookFind.slice(0, i), name: d.lookFind.slice(i + 1), find: true, own: true }); }
  if (d.linerStyle) { const l = lookRead(); return lookForm({ ...l, linerStyle: d.linerStyle === 'line' ? undefined : d.linerStyle }); }
  if (d.lidStyle) { const l = lookRead(); return lookForm({ ...l, lidStyle: d.lidStyle === 'smoky' ? 'smoky' : undefined, linerStyle: l.linerStyle === 'smoky' ? undefined : l.linerStyle }); }
  if (d.lookUnpin !== undefined) { const l = lookRead(), zones = { ...l.zones }; delete zones[lookEd.zone]; return lookForm(K.byId.faceZones.get(lookEd.zone).match ? lookMatch({ ...l, zones }) : lookSuggest({ ...l, zones })); }
  if (d.lookClear !== undefined) return setZone(lookEd.zone, { none: true }); // left out on purpose: Shuffle and vibe changes keep it empty
  if (d.lookVibe !== undefined) return lookForm(lookSuggest({ ...lookRead(), vibe: d.lookVibe || undefined }));
  if (d.lookDel) { if (!confirm('Delete this look? Your make-up stays.')) return; remove('looks', d.lookDel); lookEd = null; closeDrawer(); render(); return toast('Look deleted'); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.zone && lookEd) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } if (e.key === 'Enter' && e.target.id === 'lkName') { e.preventDefault(); e.target.blur(); } });
document.addEventListener('change', e => {
  if (e.target.dataset && e.target.dataset.avatar) { setSetting('avatar', { ...(doc.settings.avatar || {}), [e.target.dataset.avatar]: e.target.value }); return render(); }
  if (e.target.id === 'lkWaterline' && lookEd) return lookForm({ ...lookRead(), waterline: e.target.checked || undefined });
  if (e.target.id === 'faceShape') { setSetting('faceShape', e.target.value || undefined); return render(); }
  if (e.target.id === 'applyLook') { applySt = { ...applySt, id: e.target.value, draft: applySt.draft && applySt.draft.id === e.target.value ? applySt.draft : null, shown: new Set() }; return render(); }
  if (e.target.dataset && e.target.dataset.applyStep) { const k = e.target.dataset.applyStep; applySt.shown[e.target.checked ? 'add' : 'delete'](k); render(); if (e.target.checked && applySt.playing !== k) applyPlay(k); return; }
  if (e.target.id === 'startSeason') return lookStart(e.target.value);
  if (e.target.id === 'startWide') { startWide = e.target.checked; lookStarts.forEach(x => { if (x) delete x.vars; }); startVar = 0; return lookStart(startSeason); } if (e.target.id === 'lkSeason' && lookEd) lookForm(lookSuggest({ ...lookRead(), season: e.target.value })); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'lookForm' || !lookEd) return;
  e.preventDefault(); const l = lookRead(); if (!l.name) l.name = 'Look';
  put('looks', l); if (applySt.id === l.id) applySt.draft = null; lookEd = null; closeDrawer(); render(); toast('Look saved');
});
// The Shades view's gaps: for each part of the face, the season's colours for it that none of your shades for that part
// comes near (within CS_MATCH), so you know what to look for when you shop
// Season gaps for the Shades view: for each part of the face, the season's colours (strict list) that no shade you own
// for that part comes near. { s: null } without a season.
// The colours of your make-up for a zone that count as having a season colour: only those in the season's palette (the
// ✓ rule: within CS_MATCH of a palette colour and nearer it than any colour to avoid), and every colour of a multicolour shade
function zoneHave(z, s) {
  const good = [...s.colours, ...s.neutrals].map(c => labOf(c.hex)), bad = s.avoid.map(c => labOf(c.hex));
  return doc.cosmetics.filter(c => zoneTypeOk(z, c)).flatMap(c => (c.shades || []).filter(x => okHex(x.hex))
    .flatMap(x => [x.hex, ...(x.multi ? (x.parts || []).map(p => p.hex).filter(okHex) : [])])).map(labOf)
    .filter(l => { const g = Math.min(...good.map(t => dE(l, t))), b = Math.min(Infinity, ...bad.map(t => dE(l, t))); return g <= CS_MATCH && g < b; });
}
// The season's colours for a zone that none of those comes near
const zoneMissing = (z, s, strict) => { const have = zoneHave(z, s); return zoneTargets(z, s, strict).filter(t => { const l = labOf(t.hex); return !have.some(m => dE(m, l) <= CS_MATCH); }); };
function gapRows() {
  const s = K.byId.colourSeasons.get(doc.settings.colourSeason);
  if (!s) return { s: null, rows: [] };
  return { s, rows: K.faceZones.map(z => {
    return { z, miss: zoneMissing(z, s, true).slice(0, 8) };
  }).filter(r => r.miss.length) };
}
const gapRow = (r, s) => `<div class="gap-row" title="${esc(s.name)} colours for ${esc(r.z.name.toLowerCase())} that none of your shades comes near: a guide for shopping, not a rule"><span class="small muted">${esc(s.name)} ideas for <b>${esc(r.z.name.toLowerCase())}</b></span><div class="chips">${r.miss.map(c => `<span class="chip gap-chip"><i class="swatch" style="background:${esc(c.hex)}"></i>${esc(c.name)}</span>`).join('')}</div></div>`;
const gapHint = () => '<section class="panel row gaps"><span class="small muted">Pick your colour season to see, under each kind of make-up, which of its colours you don’t have yet.</span><button type="button" class="btn sm" data-tab="colour">Find my season</button></section>';
