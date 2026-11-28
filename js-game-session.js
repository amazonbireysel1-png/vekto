// Oyun oturumu: bir bölümün oynanış durumunu yönetir (hamleler, hatalar, geri alma,
// ipucu, kazanma/kaybetme). Görselden bağımsızdır; arayüz sonuç nesnelerine göre animasyon yapar.

import { createState, cloneState, evaluate, applyUnit, scanPath, REASON } from './js-core-rules.js';
import { findHint, solve } from './js-core-solver.js';
import { planShift, applyShift } from './js-core-mega.js';

export const UNDO_PER_LEVEL = 3;
export const LIVES = 3;

export class Session {
  constructor(level) {
    this.level = level;
    this.state = createState(level);
    this.history = [];
    this.moves = 0;      // toplam dokunuş (hamle sınırı için)
    this.cleared = 0;    // başarılı hamle
    this.mistakes = 0;   // engellenen dokunuş
    this.lives = LIVES;  // her takılmada 1 can gider; biterse seviye baştan başlar
    this.hintsUsed = 0;
    this.undosLeft = UNDO_PER_LEVEL;
    this.queued = new Set(); // takılan, yolu açılınca kendiliğinden çıkacak oklar
    this.hintStage = 0;  // aynı durumda 1: ok göster, 2: sonraki adımı açıkla
    this.hintKey = '';
    this.startedAt = Date.now();
    this.finished = false;
    this.result = null;  // 'win' | 'out_of_lives'
  }

  get movesLeft() {
    return this.level.moveLimit ? Math.max(0, this.level.moveLimit - this.moves) : Infinity;
  }

  /** Oka dokunma. Dönüş: { type: 'move'|'blocked'|'locked'|'chain'|'ignored', ... } */
  tap(i) {
    if (this.finished || i < 0 || i >= this.level.n || !this.state.alive[i]) return { type: 'ignored' };
    // Sırada bekleyen ok yeniden denenebilir: yolu hâlâ kapalıysa can gider, açıksa çıkar
    const ev = evaluate(this.level, this.state, i);
    this.moves++;
    if (!ev.ok) {
      this.mistakes++;
      this.lives = Math.max(0, this.lives - 1);
      this.queued.add(i);
      const out = { type: ev.reason, unit: ev.unit, culprit: ev.culprit, path: ev.path, lives: this.lives };
      if (this.lives === 0) { this.finished = true; this.result = 'out_of_lives'; out.outOfLives = true; }
      return out;
    }
    const entry = { state: cloneState(this.state), moves: this.moves - 1, cleared: this.cleared, auto: [] };
    this.history.push(entry);
    applyUnit(this.level, this.state, ev.unit);
    this.cleared++;
    this.hintStage = 0;
    // Yolu açılan sıradaki oklar kendiliğinden çıkar (zincirleme)
    const auto = [];
    for (let again = true; again;) {
      again = false;
      for (const q of [...this.queued]) {
        if (!this.state.alive[q]) { this.queued.delete(q); continue; }
        const p = scanPath(this.level, this.state, q);
        if (p.blocked) continue;
        applyUnit(this.level, this.state, [q]);
        this.queued.delete(q);
        this.cleared++;
        auto.push({ unit: [q], paths: [p] });
        entry.auto.push(q);
        again = true;
      }
    }
    const out = { type: 'move', unit: ev.unit, paths: ev.paths, auto, remaining: this.state.aliveCount };
    if (this.state.aliveCount === 0) {
      this.finished = true;
      this.result = 'win';
      out.win = true;
    }
    return out;
  }

  canUndo() { return !this.level.meta.mega && this.history.length > 0 && this.undosLeft > 0 && this.result !== 'win'; }

  /** Son başarılı hamleyi geri alır. Hamle sayacı da o ana döner; hata sayısı korunur. */
  undo() {
    if (!this.canUndo()) return null;
    const h = this.history.pop();
    const before = this.state;
    this.state = h.state;
    this.moves = h.moves;
    this.cleared = h.cleared;
    this.undosLeft--;
    this.finished = false;
    this.result = null;
    this.hintStage = 0;
    const restored = [];
    for (let i = 0; i < this.level.n; i++) if (this.state.alive[i] && !before.alive[i]) restored.push(i);
    // Kendiliğinden çıkmış oklar geri gelince yine sırada beklesin
    for (const q of h.auto) this.queued.add(q);
    for (const q of [...this.queued]) if (!this.state.alive[q] || !scanPath(this.level, this.state, q).blocked) this.queued.delete(q);
    return { restored };
  }

  /**
   * İpucu ister. İlk istek doğru bir oku işaret eder; aynı durumda ikinci istek
   * bir sonraki adımı da açıklar. Çözümü tamamen vermez.
   */
  hint() {
    if (this.finished) return null;
    const key = this.state.alive.join('');
    if (key !== this.hintKey) { this.hintKey = key; this.hintStage = 0; }
    const h = findHint(this.level, this.state);
    if (!h) return null;
    this.hintStage = Math.min(2, this.hintStage + 1);
    this.hintsUsed++;
    return { stage: this.hintStage, unit: h.unit, next: this.hintStage >= 2 ? h.next : null, gain: h.gain };
  }

  /** Alevli ok: seçilen ok, önünde ne olursa olsun çıkar. Can gitmez, geri alınamaz. */
  flameUse(i) {
    if (this.finished || i < 0 || i >= this.level.n || !this.state.alive[i]) return { type: 'ignored' };
    const path = scanPath(this.level, this.state, i);
    applyUnit(this.level, this.state, [i]);
    this.queued.delete(i);
    this.cleared++;
    this.hintStage = 0;
    this.history.length = 0; // alevli okla çıkan ok geri alınamasın
    const auto = [];
    for (let again = true; again;) {
      again = false;
      for (const q of [...this.queued]) {
        if (!this.state.alive[q]) { this.queued.delete(q); continue; }
        const p = scanPath(this.level, this.state, q);
        if (p.blocked) continue;
        applyUnit(this.level, this.state, [q]);
        this.queued.delete(q); this.cleared++;
        auto.push({ unit: [q], paths: [p] });
        again = true;
      }
    }
    const out = { type: 'move', unit: [i], paths: [path], auto, remaining: this.state.aliveCount, flame: true };
    if (this.state.aliveCount === 0) { this.finished = true; this.result = 'win'; out.win = true; }
    return out;
  }

  /** Mega: sürünebilecek bir ok önerir (uygulamaz). */
  megaPlan(rnd = Math.random) {
    if (this.finished) return null;
    // Oklar azaldıkça hareket azalır: yarıdan fazla ok varken 3, yarıdan sonra 2, %25'ten sonra 1, son 6 okta hareket yok
    const left = this.state.aliveCount, total = this.level.n;
    if (this.level.meta.megaTier === 'orta') {
      // Mega Orta: yarıdan fazla ok varken 2 ok, yarıdan sonra 1 ok yer değiştirir; son 3 okta hareket biter
      if (left <= 3) return null;
      return planShift(this.level, this.state, rnd, left <= total * 0.5 ? 1 : 2);
    }
    if (left <= 6) return null;
    const count = left <= total * 0.25 ? 1 : left <= total * 0.5 ? 2 : 3;
    return planShift(this.level, this.state, rnd, count);
  }

  /** Mega: öneriyi uygular. Dönüş: { ok, auto } — kuyruktaki oklardan yolu açılanlar kendiliğinden çıkar. */
  megaApply(plan) {
    if (this.finished) return { ok: false, auto: [], moved: [] };
    const moved = [];
    for (const p of plan) {
      const old = Int32Array.from(this.level.cells[p.i]), od = this.level.pd[p.i];
      if (applyShift(this.level, this.state, p)) moved.push({ i: p.i, old, od, nd: this.level.pd[p.i] });
    }
    if (!moved.length) return { ok: false, auto: [], moved };
    this.hintStage = 0;
    const auto = [];
    for (let again = true; again;) {
      again = false;
      for (const q of [...this.queued]) {
        if (!this.state.alive[q]) { this.queued.delete(q); continue; }
        const p = scanPath(this.level, this.state, q);
        if (p.blocked) continue;
        applyUnit(this.level, this.state, [q]);
        this.queued.delete(q); this.cleared++;
        auto.push({ unit: [q], paths: [p] });
        again = true;
      }
    }
    return { ok: true, auto, moved };
  }

  /** Mevcut durumun hâlâ çözülebilir olup olmadığı (testler ve güvenlik için). */
  solvable() { return solve(this.level, this.state).solvable; }

  stars() {
    // Hiç takılmadan 3, bir can kaybıyla 2, iki can kaybıyla 1 yıldız
    let s = 3 - Math.min(2, this.mistakes);
    if (this.hintsUsed > 0) s = Math.min(s, 2);
    return Math.max(1, s);
  }

  elapsed() { return Date.now() - this.startedAt; }
}

export { REASON };
