// Tahta çizici (Canvas 2D): kıvrımlı renkli oklar, şekil silüeti, yakınlaştırma/kaydırma.
// Çizim yalnızca animasyon veya etkileşim varken yapılır; boşta CPU/pil tüketmez.

import { Animator, ease } from './js-render-anim.js';
import { DX, DY } from './js-core-rules.js';
import { PALETTES } from './js-core-levels.js';
import { BASE_PALETTE as P } from './js-systems-themes.js';

const TAU = Math.PI * 2;
export const MAX_ZOOM = 6;

export class BoardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.anim = new Animator((now) => this.draw(now));
    this.level = null; this.state = null; this.theme = null;
    this.particles = [];
    this.glides = new Map();
    this.flameSet = new Set();
    this.hint = null;
    this.lastNow = performance.now();
    this.dpr = 1; this.cs = 20; this.z = 1; this.ox = 0; this.oy = 0;
    this.onViewChange = null;
    this.ro = new ResizeObserver(() => this.resize(true));
    this.ro.observe(canvas.parentElement);
  }

  destroy() { this.ro.disconnect(); this.anim.clear(); }

  /** Sıradaki (hatalı dokunulmuş) ok rengi: siyah modda açık gri, böylece normal siyah oklardan ayrılır. */
  get queuedColor() { return this.theme?.black ? '#5F656F' : P.queued; }
  setTheme(theme) { this.theme = theme; if (this.level) this.computeColors(); this.anim.wake(); }

  setLevel(level, state) {
    this.level = level; this.state = state;
    const n = level.n;
    this.v = {
      s: new Float32Array(n),            // yol üzerindeki ilerleme (hücre)
      a: new Float32Array(n).fill(1),    // saydamlık
      press: new Float32Array(n), flash: new Float32Array(n), hit: new Float32Array(n),
      flying: new Uint8Array(n), queued: new Uint8Array(n), warn: new Float32Array(n), crawl: new Uint8Array(n),
    };
    // Her ok için uzatılmış yol: gövde + başın yönünde tahtanın dışına kadar
    this.paths = [];
    for (let i = 0; i < n; i++) this.paths.push(this.buildPath(i));
    this.computeColors();
    this.hint = null;
    this.particles.length = 0;
    this.winGlow = 0;
    this.resize(false);
    this.fit();
  }

  buildPath(i) {
    const level = this.level;
    const pts = Array.from(level.cells[i], (c) => [c % level.w, (c / level.w) | 0]);
    const d = level.pd[i];
    const [hx, hy] = pts[pts.length - 1];
    const toEdge = d === 0 ? hy + 1 : d === 2 ? level.h - hy : d === 1 ? level.w - hx : hx + 1;
    const ext = toEdge + pts.length + 2;
    for (let k = 1; k <= ext; k++) pts.push([hx + DX[d] * k, hy + DY[d] * k]);
    return { pts, len: level.cells[i].length, toEdge };
  }

  /** Mega: ok kaymadan önce / kaydıktan sonra altın renkte nabız atar. */
  warn(i, dur = 900) {
    this.anim.add({ key: `warn${i}`, dur, ease: ease.linear, update: (t) => { this.v.warn[i] = t; }, done: () => { this.v.warn[i] = 0; } });
  }

  /** Mega: ok yeni yerine (bazen dönerek) diğer okların üstünden akıp gider. Seviye verisi önceden güncellenmiş olmalı. */
  relocated(i, oldCells) {
    const L = this.level;
    this.paths[i] = this.buildPath(i);
    const len = this.paths[i].len;
    const from = Array.from(oldCells, (c) => [c % L.w, (c / L.w) | 0]);
    const to = this.paths[i].pts.slice(0, len);
    // Yılan gibi sürünme: baş eski başından yeni kuyruğa gider, ardından yeni şekli izler; gövde baştaki izi takip eder
    const trail = from.map((p) => p.slice());
    const push = (x, y) => { const l = trail[trail.length - 1]; if (l[0] !== x || l[1] !== y) trail.push([x, y]); };
    let [cx, cy] = from[len - 1];
    const [tx, ty] = to[0];
    while (cx !== tx) { cx += Math.sign(tx - cx); push(cx, cy); }
    while (cy !== ty) { cy += Math.sign(ty - cy); push(cx, cy); }
    for (const q of to) push(q[0], q[1]);
    const steps = Math.max(1, trail.length - len);
    const dur = Math.min(6000, 700 + steps * 85);
    const gl = { i, trail, len, steps, t: 0 };
    this.glides.set(i, gl);
    this.v.crawl[i] = 1;
    this.anim.add({ key: `g${i}`, dur, ease: ease.inOutCubic, update: (t) => { gl.t = t; },
      done: () => { this.glides.delete(i); this.v.s[i] = 0; this.v.a[i] = 1; this.v.crawl[i] = 0; } });
  }

  setState(state) { this.state = state; this.anim.wake(); }

  computeColors() {
    const L = this.level, T = this.theme || {};
    const pal = PALETTES[L.meta.palette ?? 0].colors;
    const pattern = L.meta.pattern || 'diagonal';
    this.colors = [];
    this.pieces = null;
    const bands = !T.mono && L.meta.bands > 0 ? L.meta.bands : 0;
    if (bands) this.computeBands(bands, pal, T);
    for (let i = 0; i < L.n; i++) {
      if (T.mono) { this.colors.push(T.mono); continue; }
      if (bands) { this.colors.push(this.pieces[i][this.pieces[i].length - 1].color); continue; }
      let cx = 0, cy = 0;
      for (const c of L.cells[i]) { cx += c % L.w; cy += (c / L.w) | 0; }
      cx = cx / L.cells[i].length / Math.max(1, L.w - 1); cy = cy / L.cells[i].length / Math.max(1, L.h - 1);
      let t;
      if (pattern === 'vertical') t = cy;
      else if (pattern === 'horizontal') t = cx;
      else if (pattern === 'radial') t = Math.min(1, Math.hypot(cx - 0.5, cy - 0.5) / 0.62);
      else if (pattern === 'angular') t = (Math.atan2(cy - 0.5, cx - 0.5) + Math.PI) / TAU;
      else t = (cx + cy) / 2;
      const jitter = (((i * 2654435761) >>> 0) % 1000) / 1000 * 0.16 - 0.08;
      const k = Math.max(0, Math.min(pal.length - 1, Math.floor((t + jitter) * pal.length)));
      this.colors.push(T.pastel ? mix(pal[k], '#FFFFFF', 0.38) : pal[k]);
    }
  }

  /** Bantlı renk: her ok, geçtiği bantlara göre renk parçalarına ayrılır (sınırda ikiye bölünür). */
  computeBands(count, pal, T) {
    const L = this.level;
    let minY = Infinity, maxY = -Infinity;
    for (const cs of L.cells) for (const c of cs) { const y = (c / L.w) | 0; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const span = maxY - minY + 1;
    // Bant renkleri: paletten, birbirine uzak sıralı 3-4 renk
    const order = [0, 3, 5, 1, 4, 6, 2];
    const base = order.slice(0, count).map((k) => pal[k % pal.length]);
    const bandOf = (y) => Math.max(0, Math.min(count - 1, Math.floor(((y - minY) / span) * count)));
    this.pieces = [];
    for (let i = 0; i < L.n; i++) {
      const tone = (c) => { const t = i % 3; const col = t === 1 ? mix(c, '#FFFFFF', 0.2) : t === 2 ? mix(c, '#000000', 0.14) : c; return T.pastel ? mix(col, '#FFFFFF', 0.38) : col; };
      const cells = L.cells[i];
      const ys = cells.map((c) => bandOf((c / L.w) | 0));
      const out = [];
      let from = 0;
      for (let k = 1; k <= cells.length; k++) {
        if (k === cells.length || ys[k] !== ys[from]) {
          // parça: from…k-1; sınır iki hücrenin ortasında
          out.push({ a: from === 0 ? 0 : from - 0.5, b: k === cells.length ? cells.length - 1 : k - 0.5, color: tone(base[ys[from]]) });
          from = k;
        }
      }
      this.pieces.push(out);
    }
  }

  // ---------- Görünüm: sığdırma, yakınlaştırma, kaydırma ----------

  resize(keepView) {
    const parent = this.canvas.parentElement;
    if (!parent || !this.level) return;
    const W = parent.clientWidth, H = parent.clientHeight;
    if (!W || !H) return;
    const uz = parseFloat(document.getElementById('app')?.style.zoom) || 1;
    this.dpr = uz > 1 ? Math.min(3, (window.devicePixelRatio || 1) * uz) : Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.W = W; this.H = H;
    const pad = 0.6;
    const fitW = W / (this.level.w + pad * 2);
        // Zor/Ultra zor: hücre parmakla rahat dokunulacak boyutta sabit tutulur; tahta ekranın
    // hem eninden hem boyundan taşar (sağa sola ve aşağı yukarı kaydırılır)
    this.cs = this.level.meta?.scroll ? Math.max(24, Math.min(40, W / (this.level.w * 0.72))) : Math.min(fitW, H / (this.level.h + pad * 2), 64);
    if (!keepView) this.fit(); else this.clamp();
    this.anim.wake();
  }

  fit() {
    this.z = 1;
    this.ox = (this.W - this.cs * this.level.w) / 2;
    const bh = this.cs * this.level.h;
    // Uzun tahta: en üstten başlar
    this.oy = bh > this.H ? this.cs * 0.6 : (this.H - bh) / 2;
    this.clamp();
    this.anim.wake();
    this.onViewChange?.(this.z);
  }

  /** Ekrandaki (px, py) noktası sabit kalacak şekilde yakınlaştırır. */
  zoomAt(z, px, py) {
    z = Math.max(this.minZoom, Math.min(MAX_ZOOM, z));
    const k = z / this.z;
    this.ox = px - (px - this.ox) * k;
    this.oy = py - (py - this.oy) * k;
    this.z = z;
    this.clamp();
    this.anim.wake();
    this.onViewChange?.(this.z);
  }

  /** İki parmakla uzaklaşınca tahtanın tamamı (en ve boy) ekrana sığana kadar küçülür. */
  get minZoom() {
    if (!this.level?.meta?.scroll) return 0.6;
    const fitAll = Math.min(this.W / (this.level.w + 1.2), this.H / (this.level.h + 1.2)) / this.cs;
    return Math.min(1, fitAll);
  }

  zoomBy(f) { this.zoomAt(this.z * f, this.W / 2, this.H / 2); }

  panBy(dx, dy) { this.ox += dx; this.oy += dy; this.clamp(); this.anim.wake(); }

  /** Her seviyede ve her yakınlıkta sürükleyerek kaydırılabilir. */
  canPan() {
    return !!this.level; // her yakınlıkta, her yöne serbest
  }

  /** Bir hücreyi ekranın ortasına getirir (ipucu gösterilirken). */
  centerOn(x, y) {
    this.ox = this.W / 2 - (x + 0.5) * this.cell;
    this.oy = this.H / 2 - (y + 0.5) * this.cell;
    this.clamp();
    this.anim.wake();
  }

  clamp() {
    const bw = this.cs * this.level.w * this.z, bh = this.cs * this.level.h * this.z;
    const m = this.cs * this.z * 0.6;
    // Kenarlardan sonra da bir miktar boş alana kaydırılabilir (serbest his)
    const sx = this.W * 0.45, sy = this.H * 0.45;
    // Tahta ekrana sığsa bile (her yakınlıkta) ortadan her yöne kaydırılabilir
    if (bw + m * 2 <= this.W) { const c = (this.W - bw) / 2; this.ox = Math.min(c + sx, Math.max(c - sx, this.ox)); }
    else this.ox = Math.min(m + sx, Math.max(this.W - bw - m - sx, this.ox));
    if (bh + m * 2 <= this.H) { const c = (this.H - bh) / 2; this.oy = Math.min(c + sy, Math.max(c - sy, this.oy)); }
    else this.oy = Math.min(m + sy, Math.max(this.H - bh - m - sy, this.oy));
  }

  get cell() { return this.cs * this.z; }

  toScreen(x, y) { return [this.ox + (x + 0.5) * this.cell, this.oy + (y + 0.5) * this.cell]; }

  /** Ekran koordinatından ok bulur: önce tam hücre, sonra yakın çevre (ince çizgilere kolay dokunma). */
  hitTest(clientX, clientY) {
    if (!this.level) return -1;
    const r = this.canvas.getBoundingClientRect();
    const zf = (this.W && r.width / this.W) || 1; // tablet arayüz büyütmesi (CSS zoom)
    const fx = ((clientX - r.left) / zf - this.ox) / this.cell - 0.5;
    const fy = ((clientY - r.top) / zf - this.oy) / this.cell - 0.5;
    const { w, h } = this.level;
    // Parmak için en az ~22 px yarıçap: küçük hücrelerde komşu hücrelere de bakılır
    const R = Math.max(0.75, 22 / this.cell);
    const reach = Math.ceil(R);
    const rx = Math.round(fx), ry = Math.round(fy);
    let best = -1, bd = R * R;
    for (let y = ry - reach; y <= ry + reach; y++) for (let x = rx - reach; x <= rx + reach; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const o = this.state.occ[y * w + x];
      if (!o) continue;
      const dd = (x - fx) ** 2 + (y - fy) ** 2;
      if (dd < bd) { bd = dd; best = o - 1; }
    }
    return best;
  }

  // ---------- Animasyonlar ----------

  intro(extra = 0) {
    const L = this.level;
    for (let i = 0; i < L.n; i++) {
      const [hx, hy] = [L.px[i], L.py[i]];
      const d = Math.hypot(hx - L.w / 2, hy - L.h / 2);
      this.v.a[i] = 0;
      this.anim.add({ key: `p${i}`, dur: 320, delay: extra + 30 + d * 22, ease: ease.outCubic, update: (t) => { this.v.a[i] = t; } });
    }
  }

  press(i, down) {
    if (i < 0) return;
    const from = this.v.press[i];
    this.anim.add({ key: `press${i}`, dur: down ? 90 : 180, update: (t) => { this.v.press[i] = from + ((down ? 1 : 0) - from) * t; } });
  }

  /** Başarılı hamle: ok kendi yolunu izleyerek tahtadan kayar. */
  /** Alevli ok: ok ateş renginde, gövdesinden alevler taşarak tahtadan çıkar. */
  flameExit(unit) {
    for (const i of unit) { this.flameSet.add(i); this.colors[i] = '#FF4A00'; if (this.pieces) this.pieces[i] = null; }
    this.exit(unit, 0, 1.7);
  }

  pointOnPath(i, q) {
    const pts = this.paths[i].pts;
    const k = Math.min(pts.length - 2, Math.max(0, Math.floor(q))), f = q - k;
    return this.toScreen(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f);
  }

  /** Alevli okun gövdesinden yukarı doğru alev parçacıkları saçar. */
  emitFlames(i, dt) {
    if (this.anim.reducedMotion) return;
    const unit = Math.max(14, this.cell), path = this.paths[i];
    const n = Math.max(1, Math.round(dt / 16.7 * 3));
    const cols = ['#FF3B00', '#FF6A00', '#FF9A12', '#FFC21A', '#FFE066'];
    for (let k = 0; k < n; k++) {
      const [x, y] = this.pointOnPath(i, this.v.s[i] + Math.random() * (path.len - 1));
      this.particles.push({ x: x + (Math.random() - 0.5) * unit * 0.25, y, vx: (Math.random() - 0.5) * unit * 0.05, vy: -unit * (0.03 + Math.random() * 0.05),
        life: 0, max: 380 + Math.random() * 420, r: unit * (0.1 + Math.random() * 0.12), c: cols[(Math.random() * cols.length) | 0], sq: false, fl: true });
    }
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
  }

  exit(unit, delay = 0, slow = 1) {
    for (const i of unit) {
      const path = this.paths[i];
      const dist = path.toEdge + path.len + 0.5;
      this.v.flying[i] = 1; this.v.press[i] = 0; this.v.queued[i] = 0;
      const dur = Math.min(900, 220 + dist * 26) * slow;
      let sparked = false;
      this.anim.add({ key: `p${i}`, dur, delay, ease: (t) => 0.4 * t + 0.6 * t * t,
        update: (t) => {
          const s = t * dist;
          this.v.s[i] = s;
          this.v.a[i] = s < path.toEdge ? 1 : Math.max(0, 1 - (s - path.toEdge) / (path.len + 0.5));
          if (!sparked && s >= path.toEdge - 0.6) {
            sparked = true;
            const d = this.level.pd[i];
            const [hx, hy] = [this.level.px[i] + DX[d] * (path.toEdge - 0.6), this.level.py[i] + DY[d] * (path.toEdge - 0.6)];
            const [sx, sy] = this.toScreen(hx, hy);
            this.burst(sx, sy, 5, d, 0.6, this.colors[i]);
          }
        },
        done: () => { this.v.flying[i] = 0; this.v.a[i] = 0; this.v.queued[i] = 0; } });
    }
    this.hint = null;
  }

  /** Engellenen hamle: ok engele kadar kayar, yaylanarak geri döner; ok ve engel kısa süre vurgulanır. */
  blocked(i, res) {
    const p = res.path;
    const reach = p ? (p.dist === 0 ? 0.22 : p.dist + 0.12) : 0.22;
    const out = Math.min(110 + reach * 45, 320);
    this.anim.add({ key: `p${i}`, dur: out + 300, ease: ease.linear,
      update: (t) => {
        const ms = t * (out + 300);
        this.v.s[i] = Math.max(0, ms < out ? ease.outCubic(ms / out) * reach : reach * (1 - ease.outBack((ms - out) / 300)));
      },
      done: () => { this.v.s[i] = 0; } });
    this.v.queued[i] = 1; this.anim.wake();
    // Siyah ok modunda çarpan ok bir süre kırmızı-siyah kesik çizgili görünür
    this.anim.add({ key: `hit${i}`, dur: out + 700, ease: ease.linear, update: () => { this.v.hit[i] = 1; }, done: () => { this.v.hit[i] = 0; } });
    this.flash(i);
    if (p && p.blocker >= 0) setTimeout(() => this.flash(p.blocker, 0.6), out * 0.8);
  }

  refuse(i) { this.flash(i); }

  /** Sırada bekleyen (siyah) okları oturumla eşitler. */
  syncQueued(set) {
    for (let i = 0; i < this.level.n; i++) this.v.queued[i] = set.has(i) ? 1 : 0;
    this.anim.wake();
  }

  flash(i, amt = 1) {
    this.anim.add({ key: `flash${i}`, dur: 460, ease: ease.linear, update: (t) => { this.v.flash[i] = Math.sin(t * Math.PI) * amt; } });
  }

  restore(indices) {
    for (const i of indices) {
      this.v.flying[i] = 0; this.v.s[i] = 0;
      this.anim.add({ key: `p${i}`, dur: 300, update: (t) => { this.v.a[i] = t; } });
    }
    this.hint = null;
  }

  checkUnlocks() {}

  /** Uzun basışta: okun gideceği yönü tahtanın dışına, ekran kenarına kadar gösterir. */
  setAim(i) { this.aim = i; this.anim.wake(); }
  clearAim() { if (this.aim != null) { this.aim = null; this.anim.wake(); } }
  /** Tüm okların gideceği yönleri (kesişimleri) göster / gizle. */
  setShowAll(on) { this.showAll = !!on; this.anim.wake(); }

  drawAim(g, i, alpha = 0.85, solid = false) {
    const L = this.level, d = L.pd[i];
    const [x0, y0] = this.toScreen(L.px[i] + DX[d] * 0.34, L.py[i] + DY[d] * 0.34);
    const far = Math.hypot(this.W, this.H) + this.cell * 4;
    const x1 = x0 + DX[d] * far, y1 = y0 + DY[d] * far;
    g.save();
    g.strokeStyle = solid ? (document.documentElement.classList.contains('night') ? '#2A2D34' : '#C9CDD4') : this.colors[i]; g.lineCap = 'round'; g.lineJoin = 'round';
    g.globalAlpha = solid ? 1 : alpha;
    g.lineWidth = Math.max(2, this.cell * 0.11);
    if (!solid) g.setLineDash([Math.max(4, this.cell * 0.28), Math.max(5, this.cell * 0.3)]);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.restore();
  }

  showHint(h) { this.hint = { ...h, t0: performance.now() }; this.anim.wake(); }
  clearHint() { this.hint = null; this.anim.wake(); }

  win() {
    this.anim.add({ key: 'win', dur: 900, ease: ease.linear, update: (t) => { this.winGlow = t; }, done: () => { this.winGlow = 0; } });
  }

  burst(x, y, count, dir, power = 1, color) {
    if (this.anim.reducedMotion) return;
    const unit = Math.max(14, this.cell);
    for (let k = 0; k < count; k++) {
      let a = Math.random() * TAU;
      if (dir >= 0) a = Math.atan2(DY[dir], DX[dir]) + (Math.random() - 0.5) * 1.6;
      const sp = (0.9 + Math.random() * 1.6) * unit * 0.055 * power;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (dir < 0 ? unit * 0.03 : 0),
        life: 0, max: 520 + Math.random() * 420, r: unit * (0.04 + Math.random() * 0.05),
        c: color || P.particles[(Math.random() * P.particles.length) | 0], sq: Math.random() < 0.4 });
    }
    if (this.particles.length > 160) this.particles.splice(0, this.particles.length - 160);
    this.anim.hold(1000);
  }

  // ---------- Çizim ----------

  draw(now) {
    const dt = Math.min(48, now - this.lastNow);
    this.lastNow = now;
    const g = this.ctx;
    if (!this.level || !this.W) return false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const L = this.level, S = this.state, v = this.v, c = this.cell;

    // Nokta ızgarası: şeklin her hücresinin ortasında bir nokta. Oyuncu okun yolunu ve
    // çıkış hattını noktaları takip ederek görür; ok çıktıkça şekil noktalarla belli olur.
    const dr = Math.max(1.1, c * 0.055);
    g.fillStyle = this.winGlow > 0 ? P.dotWin : P.dot;
    g.beginPath();
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      if (!L.mask[y * L.w + x]) continue;
      const cx = this.ox + (x + 0.5) * c, cy = this.oy + (y + 0.5) * c;
      if (cx < -c || cy < -c || cx > this.W + c || cy > this.H + c) continue;
      g.moveTo(cx + dr, cy);
      g.arc(cx, cy, dr, 0, TAU);
    }
    g.fill();

    // İpucu: çıkış hattı kılavuzu
    let pulse = 0;
    if (this.hint) {
      pulse = 0.5 + 0.5 * Math.sin((now - this.hint.t0) / 240);
      for (const i of this.hint.unit) if (S.alive[i]) this.drawGuide(g, i, P.hint);
    }

    if (this.showAll) { for (let i = 0; i < L.n; i++) if (S.alive[i]) this.drawAim(g, i, 0.55, true); }
    if (this.aim != null && S.alive[this.aim]) this.drawAim(g, this.aim);

    const lw = Math.max(1.4, c * 0.13);
    g.lineCap = 'butt'; g.lineJoin = 'miter';
    for (let i = 0; i < L.n; i++) {
      if ((!S.alive[i] && !v.flying[i]) || v.a[i] <= 0.01) continue;
      if (this.glides.has(i)) continue; // akan oklar en üstte çizilir
      if (this.flameSet.has(i)) {
        if (v.flying[i]) {
          this.drawSnake(g, i, lw * 3.6, '#FF7A00', 0.22 * v.a[i]);
          this.drawSnake(g, i, lw * 2.1, '#FFC21A', 0.35 * v.a[i]);
          this.emitFlames(i, dt);
        } else if (v.a[i] <= 0.01) this.flameSet.delete(i);
      }
      const hinted = this.hint && (this.hint.unit.includes(i) || (this.hint.next || []).includes(i));
      if (hinted) {
        const isNext = !this.hint.unit.includes(i);
        this.drawSnake(g, i, lw * 3.4, isNext ? P.hintNext : P.hint, (isNext ? 0.25 : 0.32) + pulse * 0.25);
      }
      if (v.warn[i] > 0) this.drawSnake(g, i, lw * 3.8, '#F2A93B', Math.min(1, v.a[i]) * (0.3 + 0.4 * Math.abs(Math.sin(v.warn[i] * Math.PI * 4))));
      if (v.flash[i] > 0) this.drawSnake(g, i, lw * 3, this.queuedColor, v.flash[i] * 0.3);
      const hitMode = (v.queued[i] > 0 || v.hit[i] > 0) && this.theme?.black && !v.flying[i];
      this.drawSnake(g, i, lw * (1 + v.press[i] * 0.35), hitMode ? (P.queued === '#ECEDEF' || document.documentElement.classList.contains('night') ? '#5F656F' : '#15161A') : v.queued[i] ? this.queuedColor : this.colors[i], v.a[i], hitMode);
    }

    for (const gl of this.glides.values()) {
      if (!S.alive[gl.i]) continue;
      const gi = gl.i, saved = this.paths[gi], sv = v.s[gi];
      this.paths[gi] = { pts: gl.trail, len: gl.len, toEdge: 0 }; v.s[gi] = gl.t * gl.steps;
      g.lineCap = 'butt'; g.lineJoin = 'miter';
      this.drawSnake(g, gi, lw * 2.8, 'rgba(0,0,0,0.16)', 1, false, true);
      this.drawSnake(g, gi, lw, this.colors[gi], 1);
      this.paths[gi] = saved; v.s[gi] = sv;
    }

    if (this.particles.length) {
      const ps = this.particles;
      for (let k = ps.length - 1; k >= 0; k--) {
        const p = ps[k];
        p.life += dt;
        if (p.life >= p.max) { ps.splice(k, 1); continue; }
        const f = dt / 16.7;
        p.x += p.vx * f; p.y += p.vy * f; p.vx *= 0.96;
        if (p.fl) p.vy = p.vy * 0.97 - 0.05 * f; else p.vy = p.vy * 0.96 + 0.35 * f;
        g.globalAlpha = 1 - p.life / p.max;
        g.fillStyle = p.c;
        g.beginPath();
        const rr = p.fl ? p.r * (1 - 0.7 * p.life / p.max) : p.r;
        if (p.sq) g.rect(p.x - rr, p.y - rr, rr * 2, rr * 2); else g.arc(p.x, p.y, rr, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    return this.particles.length > 0 || (!!this.hint && now - this.hint.t0 < 10000);
  }

  /** Oku, yolu üzerinde v.s kadar ilerlemiş olarak çizer (gövde + ok başı). */
  drawSnake(g, i, lw, color, alpha, redDash = false) {
    const path = this.paths[i];
    const s = this.v.s[i];
    const pts = path.pts, len = path.len;
    const at = (q) => {
      const k = Math.min(pts.length - 2, Math.max(0, Math.floor(q)));
      const f = q - k;
      return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f];
    };
    const start = s, end = s + len - 1;
    g.globalAlpha = alpha;
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw;
    const stroke = (qa, qb) => {
      g.beginPath();
      const [x, y] = at(qa);
      let [sx, sy] = this.toScreen(x, y);
      g.moveTo(sx, sy);
      for (let k = Math.max(0, Math.floor(qa) + 1); k < qb && k < pts.length; k++) {
        [sx, sy] = this.toScreen(pts[k][0], pts[k][1]);
        g.lineTo(sx, sy);
      }
      const [qx, qy] = at(qb);
      [sx, sy] = this.toScreen(qx, qy);
      g.lineTo(sx, sy);
      g.stroke();
    };
    const pcs = this.pieces && color === this.colors[i] && !redDash ? this.pieces[i] : null;
    if (pcs && pcs.length > 1) {
      g.lineCap = 'butt';
      for (const pc of pcs) { g.strokeStyle = pc.color; stroke(Math.max(start, s + pc.a), s + pc.b); }
      g.strokeStyle = color; g.fillStyle = color;
    } else stroke(start, end);
    const [hx, hy] = at(end);
    const [ex, ey] = this.toScreen(hx, hy);
    if (redDash) {
      // Bir kırmızı, bir siyah: aynı yolu kırmızı kesik çizgiyle yeniden çiz
      g.strokeStyle = '#E5162B'; g.setLineDash([lw * 4.2, lw * 1.8]);
      g.stroke(); g.setLineDash([]); g.strokeStyle = '#E5162B'; g.fillStyle = '#E5162B';
    }
    // Ok başı: başın hareket yönünde üçgen
    const d = this.level.pd[i];
    const dir = len > 1 ? segDir(pts, end) : d;
    const c = this.cell, ux = DX[dir], uy = DY[dir];
    const tipX = ex + ux * c * 0.34, tipY = ey + uy * c * 0.34;
    const bx = ex - ux * c * 0.02, by = ey - uy * c * 0.02;
    const half = Math.max(lw * 1.7, c * 0.22);
    g.beginPath();
    g.moveTo(tipX, tipY);
    g.lineTo(bx - uy * half, by + ux * half);
    g.lineTo(bx + uy * half, by - ux * half);
    g.closePath();
    g.lineWidth = Math.max(1, lw * 0.35);
    g.stroke();
    g.fill();
    g.globalAlpha = 1;
  }

  drawGuide(g, i, color) {
    const L = this.level, d = L.pd[i], path = this.paths[i];
    const [x0, y0] = this.toScreen(L.px[i] + DX[d] * 0.6, L.py[i] + DY[d] * 0.6);
    const [x1, y1] = this.toScreen(L.px[i] + DX[d] * (path.toEdge - 0.5), L.py[i] + DY[d] * (path.toEdge - 0.5));
    g.save();
    g.globalAlpha = 0.7;
    g.strokeStyle = color; g.lineWidth = Math.max(2, this.cell * 0.09); g.lineCap = 'round';
    g.setLineDash([1, Math.max(5, this.cell * 0.32)]);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.restore();
  }
}

function segDir(pts, q) {
  const k = Math.min(pts.length - 2, Math.max(0, Math.ceil(q) - 1));
  const dx = Math.sign(pts[k + 1][0] - pts[k][0]), dy = Math.sign(pts[k + 1][1] - pts[k][1]);
  return dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
