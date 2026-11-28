// Mega bölüm: oklar tahtada yer değiştirir (bazen dönerek). Her yer değişimi, bölümün
// çözülebilirliğini bozmayacak ve okun ucunu açık bırakmayacak şekilde seçilir.

import { scanPath, DX, DY } from './js-core-rules.js';
import { solve } from './js-core-solver.js';

const rot = (x, y, r) => (r === 0 ? [x, y] : r === 1 ? [-y, x] : r === 2 ? [-x, -y] : [y, -x]);

/** Okun başı (nx,ny)'ye gelecek, r×90° saat yönünde dönecek şekilde yeni hücreler. Tahta dışına taşarsa null. */
function buildCells(level, i, nx, ny, r) {
  const { w, h } = level;
  const cells = level.cells[i];
  const hc = cells[cells.length - 1], hx = hc % w, hy = (hc / w) | 0;
  const out = new Int32Array(cells.length);
  for (let k = 0; k < cells.length; k++) {
    const [rx, ry] = rot((cells[k] % w) - hx, ((cells[k] / w) | 0) - hy, r);
    const x = nx + rx, y = ny + ry;
    if (x < 0 || y < 0 || x >= w || y >= h) return null;
    out[k] = y * w + x;
  }
  return out;
}

/** Yeni şekil: baştan geriye doğru rastgele kıvrılan, aynı uzunlukta bir yol (son parça baş yönüyle aynı). */
function buildReshape(level, state, i, nx, ny, d, rnd) {
  const { w, h } = level;
  const len = level.cells[i].length;
  const free = (x, y) => x >= 0 && y >= 0 && x < w && y < h && (state.occ[y * w + x] === 0 || state.occ[y * w + x] === i + 1);
  if (!free(nx, ny)) return null;
  const used = new Set([ny * w + nx]);
  const out = [ny * w + nx];
  let x = nx, y = ny, bx = -DX[d], by = -DY[d];
  for (let k = 1; k < len; k++) {
    const opts = [];
    if (k === 1) opts.push([bx, by]);
    else {
      const straight = [bx, by], t1 = [-by, bx], t2 = [by, -bx];
      if (rnd() < 0.45) opts.push(straight, rnd() < 0.5 ? t1 : t2, rnd() < 0.5 ? t2 : t1); else opts.push(rnd() < 0.5 ? t1 : t2, straight, rnd() < 0.5 ? t2 : t1);
    }
    let moved = false;
    for (const [ddx, ddy] of opts) {
      const px = x + ddx, py = y + ddy;
      if (free(px, py) && !used.has(py * w + px)) { x = px; y = py; bx = ddx; by = ddy; used.add(y * w + x); out.push(y * w + x); moved = true; break; }
    }
    if (!moved) return null;
  }
  return Int32Array.from(out.reverse());
}

function fits(state, i, cells) {
  for (const c of cells) { const o = state.occ[c]; if (o !== 0 && o !== i + 1) return false; }
  return true;
}

function put(level, state, i, cells, d) {
  const { w } = level;
  for (const c of level.cells[i]) state.occ[c] = 0;
  level.cells[i] = cells; level.pd[i] = d;
  for (const c of cells) state.occ[c] = i + 1;
  const hc = cells[cells.length - 1];
  level.px[i] = hc % w; level.py[i] = (hc / w) | 0;
}

/**
 * Yer değiştirebilecek bir ok ve yeni yeri önerir (UYGULAMAZ). Dönüş: { i, cells, d } | null.
 * Kurallar: en az 5 hücre uzağa gider ya da döner; yeni yerinde ucu açık olmaz; bölüm çözülebilir kalır.
 */
function planOne(level, state, rnd, skip) {
  const { w, h } = level;
  const alive = [];
  for (let i = 0; i < level.n; i++) if (state.alive[i] && !skip.has(i)) alive.push(i);
  for (let k = alive.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [alive[k], alive[j]] = [alive[j], alive[k]]; }
  let solves = 0, best = null;
  // Birkaç geçerli aday topla, bölümü EN ZOR yapanı (en derin çözüm, en az serbest ok) seç
  for (const i of alive.slice(0, 40)) {
    const old = level.cells[i], od = level.pd[i], opx = level.px[i], opy = level.py[i];
    for (let s = 0; s < 70; s++) {
      let nx, ny;
      if (rnd() < 0.5) { // kenara yakın yerler
        if (rnd() < 0.5) { nx = rnd() < 0.5 ? (rnd() * 4) | 0 : w - 1 - ((rnd() * 4) | 0); ny = (rnd() * h) | 0; }
        else { ny = rnd() < 0.5 ? (rnd() * 4) | 0 : h - 1 - ((rnd() * 4) | 0); nx = (rnd() * w) | 0; }
      } else { nx = (rnd() * w) | 0; ny = (rnd() * h) | 0; }
      let cells, d;
      if (rnd() < 0.6) { // yeni yön ve yeni şekil
        d = (rnd() * 4) | 0;
        cells = buildReshape(level, state, i, nx, ny, d, rnd);
      } else { // aynı şekil, döndürülmüş olabilir
        const r = (rnd() * 4) | 0;
        if (r === 0 && Math.abs(nx - opx) + Math.abs(ny - opy) < 5) continue;
        cells = buildCells(level, i, nx, ny, r); d = (od + r) & 3;
      }
      if (!cells || !fits(state, i, cells)) continue;
      put(level, state, i, cells, d);
      let sc = null;
      if (scanPath(level, state, i).blocked) {
        solves++;
        const res = solve(level, state);
        if (res.solvable) sc = res.rounds * 3 - (res.freePerRound[0] || 0);
      }
      put(level, state, i, old, od);
      if (sc !== null && (!best || sc > best.sc)) best = { i, cells, d, sc };
      if (solves >= 30) return best && { i: best.i, cells: best.cells, d: best.d };
    }
  }
  return best && { i: best.i, cells: best.cells, d: best.d };
}

/** Aynı anda 2-3 ok için yer değiştirme planı (UYGULAMAZ): her biri bir öncekinden sonraki durumda çözülebilir kalır. */
export function planShift(level, state, rnd, count = 2 + (rnd() < 0.5 ? 1 : 0)) {
  const plans = [], undo = [], skip = new Set();
  for (let c = 0; c < count; c++) {
    const p = planOne(level, state, rnd, skip);
    if (!p) break;
    plans.push(p); skip.add(p.i);
    undo.push({ i: p.i, cells: level.cells[p.i], d: level.pd[p.i] });
    put(level, state, p.i, p.cells, p.d);
  }
  for (let k = undo.length - 1; k >= 0; k--) put(level, state, undo[k].i, undo[k].cells, undo[k].d);
  return plans.length ? plans : null;
}

/** Öneriyi uygular; durum değiştiyse yeniden doğrular. Başarısızsa false. */
export function applyShift(level, state, { i, cells, d }) {
  if (!state.alive[i] || !fits(state, i, cells)) return false;
  const old = level.cells[i], od = level.pd[i];
  put(level, state, i, cells, d);
  if (scanPath(level, state, i).blocked && solve(level, state).solvable) return true;
  put(level, state, i, old, od);
  return false;
}
