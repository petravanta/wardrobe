'use strict';
/* ---------- Kibbe tab figures ---------- */
// A flat fashion figure for each style type, drawn like the make-up face: flat fills, a soft muted outline, your own
// skin and hair colours (avatarColours()). The body's proportions come from the type's traits (length sets the height
// while the head keeps its size, so compact types are fewer heads tall; breadth widens the shoulders, softness curves waist and hips, sharpness squares the shoulders), and it wears the
// type's `figure` from data/style-types.json: garments from the vocabulary below, in the figure's three colours.
const ST_FIG_W = 120, ST_FIG_H = 260;
function stBody(tr) {
  const { length: L, breadth: B, sharp: S, soft: So } = tr, k = 0.9 + 0.1 * L, gy = 250;
  const y = v => +(gy - (gy - v) * k).toFixed(1); // stretch upwards from the ground
  const sw = 19 + 3.5 * B + 1.5 * S - 0.5 * So, drop = So > 0 ? 2.5 * So : 0;
  return {
    y, k, sw, drop,
    head: { cy: y(41) - 14, rx: 10.5, ry: 13.5 }, chin: y(41), neck: y(48), sh: y(53) + drop, arm: y(64),
    bust: y(74), waist: y(97), hip: y(117), crotch: y(126), thigh: y(140), knee: y(180), calf: y(200), ankle: y(236), ground: gy,
    bw: 15.5 + 1.5 * B + 2.5 * Math.max(0, So), ww: 12.5 + 2.2 * B - 0.8 * So + (So < 0 ? -1.5 * So : 0), hw: 16.5 + 2.4 * B + 4 * Math.max(0, So) + 1.2 * Math.min(0, So),
    legW: 8 + 1.6 * Math.max(0, So) + 0.8 * B
  };
}
const stPath = pts => 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L') + 'Z';
const stMirror = (pts, cx = ST_FIG_W / 2) => [...pts, ...pts.slice().reverse().map(([x, y]) => [2 * cx - x, y])];
// Right-hand outline of the torso, from the shoulder to y, with ease e (how far the garment stands off the body)
function stTorso(b, toY, e = 0) {
  const c = ST_FIG_W / 2, pts = [[c + 6 + e * 0.3, b.neck + 2], [c + b.sw + e, b.sh], [c + b.bw + 1 + e, b.arm], [c + b.bw + e, b.bust], [c + b.ww + e, b.waist], [c + b.hw + e, b.hip]];
  const out = []; for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]; if (y <= toY) { out.push([x, y]); continue; }
    if (!i) return [[x, toY]];
    const [px, py] = pts[i - 1]; out.push([px + (x - px) * (toY - py) / (y - py || 1), toY]); return out;
  }
  if (toY > b.hip) out.push([c + b.hw + e + (toY - b.hip) * 0.05, toY]);
  return out;
}
const stLegX = b => b.hw * 0.48;
// One leg (right side, mirrored by the caller), from the crotch down to y; w widens it (trousers), flare at the hem
function stLeg(b, side, toY = b.ankle, w = 0, flare = 0) {
  const c = ST_FIG_W / 2, s = side, lx = c + s * stLegX(b), at = y => y <= b.knee ? b.legW + (b.legW * 0.7 - b.legW) * (y - b.thigh) / (b.knee - b.thigh) : b.legW * 0.7 + (b.legW * 0.5 - b.legW * 0.7) * (y - b.knee) / (b.ankle - b.knee);
  const hw = y => Math.max(at(Math.max(y, b.thigh)) / 2 + w, 1.5) + (y > b.knee ? flare * (y - b.knee) / (b.ankle - b.knee) : 0);
  const outer = [[c + s * b.hw * 1.0, b.hip], [lx + s * hw(b.thigh), b.thigh], [lx + s * hw(b.knee), b.knee], [lx + s * hw(toY), toY]];
  const inner = [[lx - s * hw(toY), toY], [lx - s * hw(b.knee), b.knee], [c + s * 0.5, b.crotch]];
  return [...outer, ...inner, [c + s * 0.5, b.hip]];
}
// One arm hanging a little away from the body; w is the sleeve's extra width, to y (a sleeve's length)
function stArm(b, side, w = 0, toY) {
  const c = ST_FIG_W / 2, s = side, end = toY || b.hip + 6;
  const sx = c + s * (b.sw - 1), ex = c + s * (b.ww + 7 + b.drop * 0.3), wx = c + s * (b.hw + 4.5), aw = 3 + w;
  const pts = [[sx + s * (aw + 0.5), b.sh], [ex + s * aw, b.waist - 6], [wx + s * (aw - 0.8), end], [wx - s * (aw - 0.8), end], [ex - s * aw, b.waist - 4], [sx - s * aw, b.sh + 9]];
  if (end < b.waist - 6) { const f = (end - b.sh) / (b.waist - 6 - b.sh); return [[sx + s * (aw + 0.5), b.sh], [sx + s * (aw + 0.5) + (ex - sx) * f, end], [sx - s * aw + (ex - sx) * f, end + 2], [sx - s * aw, b.sh + 9]]; }
  return pts;
}
const ST_INK = 'stroke="var(--muted)" stroke-opacity=".55" stroke-width="1" stroke-linejoin="round"';
const stShape = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${ST_INK}${extra}/>`;
// The garment vocabulary. Each returns SVG for one piece in colour col; o holds the piece's options from the data.
const ST_G = {
  top(b, col, o) { // fitted top or shirt; len: crop, waist, hip; sleeve: none, short, long; neck: v, scoop, high, collar
    const end = { crop: b.waist - 8, waist: b.waist + 2, hip: b.hip + 4, tunic: b.crotch + 6 }[o.len || 'hip'], e = o.ease || 0.8;
    let s = stShape(stPath(stMirror(stTorso(b, end, e))), col);
    if (o.sleeve && o.sleeve !== 'none') { const to = o.sleeve === 'short' ? b.arm + 6 : undefined; s += [-1, 1].map(side => stShape(stPath(stArm(b, side, o.sleeveW || 0.8, to)), col)).join(''); }
    const c = ST_FIG_W / 2;
    if (o.neck === 'v') s += `<path d="M${c - 6} ${b.neck + 2} L${c} ${b.bust - 4} L${c + 6} ${b.neck + 2}" fill="var(--fig-skin)" ${ST_INK}/>`;
    if (o.neck === 'scoop') s += `<path d="M${c - 7} ${b.neck + 3} Q${c} ${b.bust - 2} ${c + 7} ${b.neck + 3}Z" fill="var(--fig-skin)" ${ST_INK}/>`;
    if (o.neck === 'collar') s += `<path d="M${c - 6} ${b.neck + 1} L${c - 1} ${b.neck + 10} L${c - 9} ${b.neck + 7}Z M${c + 6} ${b.neck + 1} L${c + 1} ${b.neck + 10} L${c + 9} ${b.neck + 7}Z" fill="${o.collar || '#fff'}" ${ST_INK}/>`;
    if (o.stripes) for (let y = b.sh + 8; y < end - 2; y += 6) { const w = stTorso(b, y, e).pop()[0] - c; s += `<path d="M${c - w + 1} ${y} H${c + w - 1}" stroke="${o.stripes}" stroke-width="2"/>`; }
    if (o.wrap) s += `<path d="M${c + 6} ${b.neck + 3} L${c - b.ww + 2} ${b.waist}" fill="none" ${ST_INK}/>`;
    if (o.peplum) s += stShape(stPath(stMirror([[c + b.ww + 1, b.waist], [c + b.hw + 5, b.hip - 4]])), col);
    return s;
  },
  trousers(b, col, o) { // cut: straight, wide, slim; len: ankle, crop
    const to = o.len === 'crop' ? b.ankle - 14 : b.ankle + 2, w = { wide: 4.5, straight: 2, slim: 0.6 }[o.cut || 'straight'], fl = o.cut === 'wide' ? 4 : 0;
    const c = ST_FIG_W / 2, band = [[c - b.ww - 1, b.waist], [c + b.ww + 1, b.waist]];
    return [-1, 1].map(s => stShape(stPath([[c, b.waist], [c + s * (b.ww + 1), b.waist], ...stLeg(b, s, to, w, fl).map(([x, y]) => [x + s * (y < b.thigh ? 1 : 0), y])]), col)).join('') + `<path d="M${band[0][0]} ${b.waist} H${band[1][0]}" ${ST_INK}/>`;
  },
  skirt(b, col, o) { // len: mini, knee, midi, maxi; flare 0 (pencil) .. 1 (full); wrap adds a diagonal edge
    const c = ST_FIG_W / 2, to = { mini: b.thigh + 8, knee: b.knee + 4, midi: b.calf + 8, maxi: b.ankle + 6 }[o.len || 'knee'];
    const fl = (o.flare || 0) * (to - b.hip) * 0.35, hemW = b.hw + 1 + fl - (o.flare ? 0 : (to - b.hip) * 0.03);
    let s = stShape(stPath(stMirror([[c + b.ww + 0.5, b.waist - 1], [c + b.hw + 1.2, b.hip], [c + hemW, to]])), col);
    if (o.wrap) s += `<path d="M${c + b.ww - 2} ${b.waist} Q${c + 4} ${b.hip + 10} ${c + hemW * 0.35} ${to}" fill="none" ${ST_INK}/>`;
    if (o.slit) s += `<path d="M${c + 5} ${to} L${c + 3} ${to - (to - b.hip) * 0.4}" fill="none" ${ST_INK}/>`;
    return s;
  },
  coat(b, col, o) { // a long or cropped open layer over everything; len: crop, hip, knee, ankle; open shows what's under
    const c = ST_FIG_W / 2, to = { crop: b.waist - 2, waist: b.waist + 4, hip: b.hip + 6, thigh: b.thigh + 6, knee: b.knee + 4, ankle: b.ankle - 6 }[o.len || 'knee'], e = o.ease == null ? 2.5 : o.ease;
    const sideAt = y => { const t = stTorso(b, Math.min(y, b.hip), e).pop()[0] - c; return y > b.hip ? t + (y - b.hip) * (o.flare || 0.08) : t; };
    const gap = o.open ? 5 : 0.5;
    const panel = s => [[c + s * 6, b.neck + 1], [c + s * (b.sw + e + (o.sharp ? 1.5 : 0)), b.sh - (o.sharp ? 1 : 0)], [c + s * sideAt(b.arm), b.arm], [c + s * sideAt(b.waist), b.waist], [c + s * sideAt(b.hip), b.hip], [c + s * sideAt(to), to], [c + s * gap, to], [c + s * gap, b.bust], [c + s * 3, b.neck + 6]];
    const belted = o.belt ? `<path d="M${c - sideAt(b.waist)} ${b.waist} H${c + sideAt(b.waist)}" stroke="${o.belt}" stroke-width="3"/>` : '';
    const lapel = s => `<path d="M${c + s * 5} ${b.neck + 2} L${c + s * 11} ${b.bust - 2} L${c + s * gap} ${b.bust + 8}" fill="none" ${ST_INK}/>`;
    return [-1, 1].map(s => stShape(stPath(panel(s)), col)).join('') + [-1, 1].map(s => stShape(stPath(stArm(b, s, o.sleeveW == null ? 1.6 : o.sleeveW, o.len === 'crop' || o.len === 'waist' ? b.hip + 4 : undefined)), col)).join('') + (o.lapels === false ? '' : lapel(-1) + lapel(1)) + belted;
  },
  dress(b, col, o) { // a top and skirt in one colour, with the waist marked unless it's a column
    const top = ST_G.top(b, col, { len: 'waist', sleeve: o.sleeve || 'none', neck: o.neck, wrap: o.wrap, ease: o.ease == null ? 0.5 : o.ease });
    return ST_G.skirt(b, col, o) + top + (o.column ? stShape(stPath(stMirror([[ST_FIG_W / 2 + b.ww + 0.5, b.waist - 3], [ST_FIG_W / 2 + b.hw + 1.2, b.hip]])), col, ' stroke-opacity="0"') : '');
  },
  belt(b, col) { const c = ST_FIG_W / 2; return `<rect x="${c - b.ww - 1.5}" y="${b.waist - 2}" width="${2 * b.ww + 3}" height="4" rx="1" fill="${col}" ${ST_INK}/>`; },
  tights(b, col) { return [-1, 1].map(s => stShape(stPath(stLeg(b, s, b.ankle, 0.1)), col)).join(''); },
  shoes(b, col, o) { // kind: boots, heels, flats, sneakers. Drawn for the right foot (toe pointing out) and mirrored
    const c = ST_FIG_W / 2, g = b.ground, w = b.legW * 0.5 / 2 + 0.6, toe = o.kind === 'sneakers' ? 6 : 5;
    const foot = o.kind === 'boots' ? [[-w - 0.6, b.calf + 6], [w + 0.6, b.calf + 6], [w + 1, g - 4], [toe + w + (o.pointed ? 3 : 1), g - 1], [toe, g], [-w - 1, g]]
      : o.kind === 'heels' ? [[-w, b.ankle + 3], [w, b.ankle + 3], [toe + 3, g - 1], [toe, g], [-w, g - 1], [-w - 0.5, g + 0.5], [-w - 1.5, g + 0.5]]
      : [[-w - 0.5, b.ankle + 4], [w + 0.5, b.ankle + 4], [toe + 2, g - 1.5], [toe + 1, g], [-w - 1, g]];
    return [-1, 1].map(s => { const x = c + s * stLegX(b); return stShape(stPath(foot.map(([dx, y]) => [x + s * dx, y])), col); }).join('');
  },
  necklace(b, col, o) { const c = ST_FIG_W / 2; return o.long ? `<path d="M${c - 6} ${b.neck + 2} L${c} ${b.bust + 6} L${c + 6} ${b.neck + 2}" fill="none" stroke="${col}" stroke-width="1.4"/><circle cx="${c}" cy="${b.bust + 7}" r="2" fill="${col}"/>` : `<path d="M${c - 6.5} ${b.neck + 3} Q${c} ${b.neck + 10} ${c + 6.5} ${b.neck + 3}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="${o.pearls ? '0.1 2.6' : 'none'}" stroke-linecap="round"/>`; },
  earrings(b, col, o) { const c = ST_FIG_W / 2; return [-1, 1].map(s => o.long ? `<path d="M${c + s * 10} ${b.head.cy + 2} v${o.len || 9}" stroke="${col}" stroke-width="1.6" stroke-linecap="round"/>` : `<circle cx="${c + s * 10.3}" cy="${b.head.cy + 4}" r="${o.r || 1.8}" fill="${col}"/>`).join(''); }
};
// Hair: a bob by default, or long (falls behind the shoulders) or short (cropped close), in your hair colour
function stHair(b, style, back) {
  const c = ST_FIG_W / 2, h = b.head, top = h.cy - h.ry - 2, hair = 'fill="var(--fig-hair)" stroke="var(--muted)" stroke-opacity=".45" stroke-width="1"';
  if (back) return style === 'long' ? `<path d="M${c - 13} ${h.cy - 4} Q${c - 16} ${b.bust} ${c - 15} ${b.bust + 6} L${c + 15} ${b.bust + 6} Q${c + 16} ${b.bust} ${c + 13} ${h.cy - 4}Z" ${hair}/>` : style === 'short' ? '' : `<path d="M${c - 13} ${h.cy - 6} Q${c - 14.5} ${b.chin} ${c - 13} ${b.neck + 1} L${c + 13} ${b.neck + 1} Q${c + 14.5} ${b.chin} ${c + 13} ${h.cy - 6}Z" ${hair}/>`;
  // Over the head: a crown down to the temples with a side-swept fringe, like the make-up face's
  // A cubic with both handles at height ctl peaks at a quarter of the way from t to ctl's 3/4: put that at top
  const t = h.cy + (style === 'short' ? -2 : 3), fr = h.cy - h.ry * 0.3, ctl = (top - 0.25 * t) / 0.75;
  return `<path d="M${c - h.rx - 1.6} ${t} C${c - h.rx - 2.5} ${ctl} ${c + h.rx + 2.5} ${ctl} ${c + h.rx + 1.6} ${t} C${c + h.rx - 1} ${fr - 1} ${c + 4} ${fr - 3} ${c - 3} ${fr + 1} C${c - 6} ${fr + 3} ${c - h.rx + 1} ${h.cy - 2} ${c - h.rx - 1.6} ${t}Z" ${hair}/>`;
}
// One figure in look i (an entry of the type's figure.looks), as SVG content shifted right by dx
function stDraw(t, i, dx = 0) {
  const f = t.figure, look = f.looks[i] || f.looks[0], b = stBody(t.traits), col = k => /^#/.test(k) ? k : f.colours[{ a: 0, b: 1, c: 2 }[k] || 0];
  const c = ST_FIG_W / 2, skin = 'fill="var(--fig-skin)" stroke="var(--muted)" stroke-opacity=".55" stroke-width="1"';
  const body = [...[-1, 1].map(s => `<path d="${stPath(stLeg(b, s))}" ${skin}/>`), ...[-1, 1].map(s => `<path d="${stPath(stArm(b, s))}" ${skin}/>`),
    `<path d="${stPath(stMirror(stTorso(b, b.hip + 2)))}" ${skin}/>`, `<path d="M${c - 4} ${b.chin - 3} L${c - 4.5} ${b.neck + 3} L${c + 4.5} ${b.neck + 3} L${c + 4} ${b.chin - 3}Z" ${skin}/>`,
    `<ellipse cx="${c}" cy="${b.head.cy}" rx="${b.head.rx}" ry="${b.head.ry}" ${skin}/>`].join('');
  const clothes = look.pieces.map(p => (ST_G[p.g] || (() => ''))(b, col(p.c || 'a'), p)).join('');
  return `<g${dx ? ` transform="translate(${dx} 0)"` : ''}><ellipse cx="${c}" cy="${b.ground + 2}" rx="${b.hw + 10}" ry="3" fill="var(--line)" opacity=".7"/>${stHair(b, f.hair, true)}${body}${clothes}${stHair(b, f.hair, false)}</g>`;
}
const ST_TRIO_STEP = 74; // the three looks overlap a little, like a line-up
// The type's figure. size is the CSS width class (sm in the gallery, lg beside the guide). By default all three looks
// side by side (wider); one = a look's index draws just that one (the gallery on a phone).
function stFigure(t, size = 'sm', one) {
  const av = avatarColours({}), looks = t.figure.looks, idx = one == null ? looks.map((_, i) => i) : [one];
  const w = ST_FIG_W + ST_TRIO_STEP * (idx.length - 1), alt = idx.map(i => looks[i].alt).join('; ');
  return `<svg class="st-fig st-fig-${size}${idx.length > 1 ? ' st-trio' : ''}" viewBox="0 0 ${w} ${ST_FIG_H}" role="img" aria-label="${esc(t.name)}: ${esc(alt)}" style="--fig-skin:${esc(av.skin)};--fig-hair:${esc(av.hair)}">
    ${idx.map((i, n) => stDraw(t, i, n * ST_TRIO_STEP)).join('')}</svg>`;
}
