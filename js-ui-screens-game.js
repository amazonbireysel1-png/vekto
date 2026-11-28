// Oyun ekranı: tahta, kontroller, öğretici, ipucu, kazanma/kaybetme akışı.

import { el, onTap, esc, starsHtml } from './js-ui-dom.js';
import { icon } from './js-ui-icons.js';
import { addPoints } from './js-systems-league.js';
import { Session, LIVES } from './js-game-session.js';
import { BoardRenderer } from './js-render-renderer.js';
import { getLevel, getDaily, MAX_LEVEL } from './js-core-levels.js';
import { createState, applyUnit, cloneLevel } from './js-core-rules.js';
import { canAffordHint, spendHint, recordLevelWin, recordDailyWin } from './js-systems-progress.js';
import { prettyDay } from './js-systems-calendar.js';
import { launchConfetti } from './js-ui-confetti.js';
import { TUTORIALS } from './js-ui-tutorials.js';
import { t as T, fmtNum } from './js-i18n-index.js';

const FLAME_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.3 1.5c.5 3.4 4.9 5.6 4.9 10.7a5.2 5.2 0 0 1-10.4 0c0-2.3 1.1-3.8 2.3-5.1.2 1.6.9 2.5 2 2.9-.5-3.1-.2-5.8 1.2-8.5z"/><path fill="#fff" d="M12 22.2a2.9 2.9 0 0 1-2.9-2.9c0-1.6 1.2-2.5 2-3.6.4.9 1 1.4 1.5 1.7.9.7 2.3 1.1 2.3 2.8a2.9 2.9 0 0 1-2.9 2z"/></svg>';

export function gameScreen(app) {
  return (params) => {
    const isDaily = params.mode === 'daily';
    const baseLevel = isDaily ? getDaily(params.dateKey) : getLevel(params.n);
    // Mega: oklar kayar, bu yüzden paylaşılan önbellek yerine kendi kopyamızı oynarız
    const isMega = !!baseLevel.meta.mega;
    let level = isMega ? cloneLevel(baseLevel) : baseLevel;
    const key = isDaily ? `d:${params.dateKey}` : `l:${params.n}`;
    let session = new Session(level);
    const save = app.save.data;

    // Yarıda kalan bölümü sürdür
    const res = save.resume;
    if (!isMega && res && res.key === key && Array.isArray(res.dead) && res.dead.length < level.n) {
      const st = createState(level);
      for (const i of res.dead) if (i >= 0 && i < level.n) applyUnit(level, st, [i]);
      session.state = st;
      session.moves = res.moves || 0; session.cleared = res.cleared || 0;
      session.mistakes = res.mistakes || 0; session.hintsUsed = res.hints || 0;
      session.lives = res.lives ?? session.lives;
      session.undosLeft = res.undos ?? session.undosLeft;
      if (!session.solvable()) session = new Session(level); // güvenlik
    }

    const lab = level.meta.label;
    const tag = `<span class="level-tag tone-${lab.tone}">${isDaily ? T('Günlük') : lab.name}</span>`;
    const title = isDaily ? prettyDay(params.dateKey) : T('Seviye {n}', { n: level.meta.n });
    const node = el(`
      <section class="screen game" aria-label="${T('Oyun')}">
        <header class="topbar">
          <button class="icon-btn" data-act="back" aria-label="${T('Ana sayfa')}">${icon.home}</button>
          <button class="icon-btn" data-act="restart" aria-label="${T('Seviyeyi yeniden başlat')}">${icon.restart}</button>
          <div class="title">${esc(title)}${tag}</div>
          <div class="top-right"><button class="icon-btn hint-btn" data-act="hint" aria-label="${T('İpucu')}">${icon.hint}<em class="badge num" data-hint></em></button><button class="icon-btn" data-act="night" aria-pressed="${save.settings.night ? 'true' : 'false'}" aria-label="${T('Gece modu')}">${save.settings.night ? icon.sun : icon.moon}</button></div>
        </header>
        <div class="status-row" data-status></div>
        <div class="board-wrap" data-board><canvas aria-label="${T('Oyun tahtası')}"></canvas>
        </div>
        <nav class="controls">
          <button class="ctrl" data-act="rays" aria-pressed="false" aria-label="${T('Okların yönlerini göster')}">${icon.rays}<span>${T('Yönler')}</span></button>
          <button class="ctrl flame-btn" data-act="flame" aria-label="${T('Alevli ok')}" hidden><span class="fl-ico">${FLAME_ICON}</span><span>${T('Alevli ok')}</span><em class="badge num" data-flame></em></button>
          <button class="ctrl" data-act="mode" aria-label="${T('Ok rengi modu')}"></button>
        </nav>
      </section>`);

    const $ = (s) => node.querySelector(s);
    const wrap = $('[data-board]');
    const renderer = new BoardRenderer($('canvas'));
    renderer.anim.reducedMotion = save.settings.reducedMotion;
    renderer.setTheme(app.theme());

    let hintNote = null;
    let ended = false;
    let showAll = false;

    const persist = () => {
      if (isMega) { save.resume = null; return; } // Mega yarıda kalırsa baştan başlar
      if (session.finished) { save.resume = null; app.save.touch(); return; }
      const dead = [];
      for (let i = 0; i < level.n; i++) if (!session.state.alive[i]) dead.push(i);
      save.resume = { key, dead, moves: session.moves, cleared: session.cleared, mistakes: session.mistakes, lives: session.lives, hints: session.hintsUsed, undos: session.undosLeft };
      app.save.touch();
    };

    const updateHud = () => {
      const st = $('[data-status]');
      const hearts = Array.from({ length: LIVES }, (_, k) => `<i class="heart ${k < session.lives ? 'on' : ''}">${icon.heart}</i>`).join('');
      st.innerHTML = `<span class="lives" aria-label="${T('{n} can', { n: session.lives })}">${hearts}</span><span class="chip num">${T('{n} ok kaldı', { n: session.state.aliveCount })}</span><span class="chip num pts" data-pts>${icon.bolt || ''}${T('{n} puan', { n: fmtNum(app.save.data.points) })}</span>`;
      const hb = $('[data-hint]');
      hb.className = 'badge num' + (save.hints > 0 ? '' : ' empty');
      hb.textContent = save.hints;
    };

    const clearHint = () => { renderer.clearHint(); hintNote?.remove(); hintNote = null; };

    // Bölüm başında zorluk yazısı yavaşça yanıp söner, sonra oklar açılır
    const LABEL_MS = isMega ? 2600 : 1500;
    const showLabel = () => {
      if (isDaily) return;
      wrap.querySelector('.level-flash')?.remove();
      const f = el(isMega
        ? `<div class="level-flash mega-fire" aria-hidden="true"><div class="mf-glow"></div><div class="mf-embers"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><span class="mf-text" style="--n:${Math.max(4, [...lab.name].length)}">${esc(lab.name)}</span><span class="mf-sub">${T('DİKKAT!')}<br>${T('OKLAR HAREKET EDİYOR')}</span></div>`
        : `<div class="level-flash" aria-hidden="true"><span class="lf-text">${esc(lab.name)}</span></div>`);
      wrap.appendChild(f);
      // Yazı hiçbir ekranda taşmasın: gerçek genişliği ölç, sığmıyorsa küçült
      const tx = f.querySelector('.mf-text, .lf-text');
      if (tx) {
        const room = f.clientWidth * 0.9, w = tx.offsetWidth;
        if (w > room && w > 0) tx.style.fontSize = Math.max(12, parseFloat(getComputedStyle(tx).fontSize) * room / w) + 'px';
      }
      setTimeout(() => f.remove(), LABEL_MS + 100);
    };
    const start = (fresh) => {
      // Yeni oyun/tekrar başlarken Yönler kapalı başlar
      if (showAll) { showAll = false; renderer.setShowAll(false); }
      const raysBtn = $('[data-act="rays"]');
      if (raysBtn) { raysBtn.classList.remove('on'); raysBtn.setAttribute('aria-pressed', 'false'); }
      if (fresh) { if (isMega) level = cloneLevel(baseLevel); session = new Session(level); save.resume = null; app.save.touch(); }
      renderer.setLevel(level, session.state);
      renderer.intro(isDaily ? 0 : LABEL_MS);
      showLabel();
      clearHint();
      updateHud();
      if (isMega) startMega();
    };

    // --- Mega: oklar kayar ---
    let megaTimer = null, megaT = 0, megaNext = 0, megaBusy = false;
    // Küçük (Mega Orta) tahtalar kısa sürede bittiği için kayma süreleri tahta boyuyla orantılı kısalır
    const megaK = Math.min(1, Math.max(0.25, level.n / 100));
    const megaWait = (min, spread) => Math.max(5, (min + Math.random() * spread) * megaK);
    const markers = new Map();
    const clearMarkers = () => { markers.forEach((m) => m.remove()); markers.clear(); };
    function startMega() {
      clearInterval(megaTimer); clearMarkers();
      megaT = 0; megaBusy = false; megaNext = megaWait(18, 6);
      setTimeout(() => { if (!ended) app.toasts.show(`${icon.hint}${T('Mega: oklar yer değiştirir, gözünü açık tut')}`); }, LABEL_MS + 400);
      megaTimer = setInterval(() => {
        if (ended || session.finished || app.layers.open || megaBusy || document.hidden) return;
        megaT += 1;
        if (megaT < megaNext) return;
        const plan = session.megaPlan();
        if (!plan) { megaNext = megaT + 4; return; }
        megaBusy = true;
        setTimeout(() => {
          megaBusy = false; megaT = 0;
          // Oklar yarıya düşünce hareket aralığı uzar (30-40 sn), öncesinde 22-30 sn
          megaNext = session.state.aliveCount <= level.n * 0.5 ? megaWait(30, 10) : megaWait(22, 8);
          if (ended || session.finished) return;
          const r = session.megaApply(plan);
          if (!r.ok) { megaNext = 3; return; }
          clearHint();
          renderer.setState(session.state);
          r.moved.forEach((m) => renderer.relocated(m.i, m.old));
          r.auto.forEach((a, k) => { renderer.exit(a.unit, 300 + k * 170); addPoints(app.save.data, a.unit.length); });
          app.audio.play('tap');
          app.platform.haptic('light');
          notifyShift(r.moved);
          updateHud();
          if (session.state.aliveCount === 0) { session.finished = true; session.result = 'win'; setTimeout(onWin, 300 + r.auto.length * 170); }
        }, 0);
      }, 1000);
    }
    // Yer değişince kısa bir uyarı: ekran kenarları kızarır, üstte kısa bir etiket belirir
    function notifyShift(ms) {
      wrap.querySelector('.mega-alert')?.remove();
      const f = el(`<div class="mega-alert" aria-hidden="true"><div class="ma-pill"><span>⚠</span><b>${T('{n} ok kaydı!', { n: ms.length })}</b></div></div>`);
      wrap.appendChild(f);
      setTimeout(() => f.remove(), 2100);
    }

    // --- Dokunma, kaydırma ve iki parmakla yakınlaştırma ---
    const pts = new Map();
    let tap = null, pinch = null;
    const zf = () => (wrap.offsetWidth ? wrap.getBoundingClientRect().width / wrap.offsetWidth : 1) || 1; // tablet büyütmesi
    const local = (e) => { const r = wrap.getBoundingClientRect(), z = zf(); return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; };
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.coach')) return;
      app.audio.unlock();
      renderer.clearAim(); // başka bir yere dokunulunca yön çizgisi kalkar
      try { wrap.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        let idx = (ended || session.finished) ? -1 : renderer.hitTest(e.clientX, e.clientY);
        if (idx >= 0 && renderer.v.crawl[idx]) idx = -1; // sürünen oka o an dokunulmaz
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY, idx, moved: false };
        if (idx >= 0) {
          renderer.press(idx, true);
          // Uzun basış: okun gideceği yönü tahtanın dışına kadar göster
          tap.timer = setTimeout(() => { if (tap && tap.id === e.pointerId && !tap.moved) { tap.long = true; renderer.setAim(idx); app.platform.haptic('light'); } }, 350);
        }
      } else if (pts.size === 2) {
        if (tap?.idx >= 0) renderer.press(tap.idx, false);
        if (tap) { clearTimeout(tap.timer); renderer.clearAim(); }
        tap = null;
        const [a, b] = [...pts.values()];
        const r = wrap.getBoundingClientRect();
        const z = zf();
        pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: renderer.z, mx: ((a.x + b.x) / 2 - r.left) / z, my: ((a.y + b.y) / 2 - r.top) / z };
      }
    });
    wrap.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = (e.clientX - p.x) / zf(), dy = (e.clientY - p.y) / zf();
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const r = wrap.getBoundingClientRect();
        const z = zf(), mx = ((a.x + b.x) / 2 - r.left) / z, my = ((a.y + b.y) / 2 - r.top) / z;
        renderer.panBy(mx - pinch.mx, my - pinch.my);
        pinch.mx = mx; pinch.my = my;
        renderer.zoomAt(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(10, pinch.d0), mx, my);
        return;
      }
      if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) {
        if (tap.idx >= 0) renderer.press(tap.idx, false);
        clearTimeout(tap.timer); if (!tap.long) renderer.clearAim();
        tap.moved = true; tap.idx = -1;
      }
      if (tap?.moved && renderer.canPan()) renderer.panBy(dx, dy);
    });
    const up = (e, cancel) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!tap || tap.id !== e.pointerId) return;
      const t = tap; tap = null;
      clearTimeout(t.timer); // uzun basışta yön çizgisi parmak çekilince de kalır
      if (t.idx >= 0) renderer.press(t.idx, false);
      if (!cancel && !t.moved && !t.long && t.idx >= 0) act(t.idx);
    };
    wrap.addEventListener('contextmenu', (e) => e.preventDefault());
    wrap.addEventListener('pointerup', (e) => up(e, false));
    wrap.addEventListener('pointercancel', (e) => up(e, true));
    // Parmak ekrandan beklenmedik şekilde çıkarsa (WebView) takılı kalmasın
    wrap.addEventListener('lostpointercapture', (e) => up(e, true));
    window.addEventListener('blur', () => { pts.clear(); pinch = null; if (tap) { clearTimeout(tap.timer); renderer.clearAim(); if (tap.idx >= 0) renderer.press(tap.idx, false); tap = null; } });
    wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [x, y] = local(e);
      // Fare tekerleği: uzun tahtada kaydırır; Ctrl ile yakınlaştırır
      if (!e.ctrlKey && renderer.canPan()) renderer.panBy(-e.deltaX, -e.deltaY);
      else renderer.zoomAt(renderer.z * Math.exp(-e.deltaY * 0.0015), x, y);
    }, { passive: false });

    let lostHeart = false;
    function act(i) {
      let r;
      if (flameMode) {
        r = session.flameUse(i);
        if (r.type === 'ignored') return;
        setFlameMode(false);
        save.flame.charges = Math.max(0, save.flame.charges - 1);
        app.save.touch();
        paintFlame();
      } else r = session.tap(i);
      if (r.type === 'ignored') return;
      hideTip();
      if (r.type === 'move') {
        clearHint();
        if (r.flame) renderer.flameExit(r.unit); else renderer.exit(r.unit);
        addPoints(app.save.data, r.unit.length);
        app.league.schedulePush();
        showPoint(r.unit);
        // Yolu açılan siyah oklar kendiliğinden, sırayla çıkar
        (r.auto || []).forEach((a, k) => {
          const delay = 220 + k * 170;
          renderer.exit(a.unit, delay);
          addPoints(app.save.data, a.unit.length);
          setTimeout(() => { showPoint(a.unit); app.audio.play('move'); }, delay);
        });
        app.audio.play('move');
        app.platform.haptic('light');
      } else if (r.type === 'blocked') {
        renderer.blocked(r.culprit, r);
        app.audio.play('blocked');
        app.platform.haptic('warning');
        lostHeart = true;
      }
      updateHud();
      if (lostHeart) { const h = node.querySelectorAll('.heart')[session.lives]; h?.classList.add('lost'); lostHeart = false; }
      persist();
      if (r.win) { const w = (r.auto || []).length; if (w) setTimeout(onWin, 200 + w * 170); else onWin(); }
      else if (r.outOfLives) onOutOfLives();
    }

    function onWin() {
      ended = true;
      save.resume = null;
      const stars = session.stars();
      const ms = session.elapsed();
      const sum = isDaily
        ? recordDailyWin(save, { dateKey: params.dateKey, stars, ms })
        : recordLevelWin(save, { n: level.meta.n, stars, mistakes: session.mistakes, ms, hints: session.hintsUsed, boss: level.meta.boss, mega: level.meta.mega });
      app.save.touch();
      app.save.flush();
      setTimeout(() => {
        renderer.win();
        launchConfetti({ reduced: save.settings.reducedMotion });
        app.audio.play('win'); app.platform.haptic('success');
      }, 380);
      setTimeout(() => showWin(stars, sum), 1050);
    }

    function showWin(stars, sum) {
      const chips = [];
      if (sum.hints) chips.push(`<span class="reward mint">${icon.hint}+${T('{n} ipucu', { n: sum.hints })}${sum.milestone ? `, ${T('{n}. seviye ödülü', { n: sum.milestone.n })}` : ''}</span>`);
      if (sum.levelUp) chips.push(`<span class="reward lav">${T('Seviye {n}', { n: sum.levelUp.to })}</span>`);
      if (sum.flame) chips.push(`<span class="reward fire">${FLAME_ICON}+${sum.flame} ${T('Alevli ok')}</span>`);
      for (const a of sum.achievements) chips.push(`<span class="reward lav">${icon.medal}${esc(a.name)}</span>`);
      for (const th of sum.themes) chips.push(`<span class="reward">${icon.palette}${esc(T('{name} teması', { name: th.name }))}</span>`);
      chips.forEach((c, k) => { chips[k] = c.replace('class="reward', `style="animation-delay:${380 + k * 70}ms" class="reward`); });
      const last = !isDaily && level.meta.n >= MAX_LEVEL;
      const headline = isDaily ? T('Günün bulmacası çözüldü') : last ? T('Tüm seviyeler bitti') : level.meta.mega ? T('Mega geçildi') : level.meta.boss ? T('Ultra zor geçildi') : T('Tamamlandı');
      const sub = isDaily
        ? (sum.first ? T('{n} günlük seri', { n: sum.streak }) : T('Bugünün ödülü zaten alındı'))
        : session.mistakes === 0 ? T('Hatasız') : T('{n} takılma', { n: session.mistakes });
      const content = el(`<div>
        <div class="win-stars">${starsHtml(stars, icon.star)}</div>
        <h2>${headline}</h2>
        <p class="lead">${sub}</p>
        <div class="rewards">${chips.join('')}</div>
        <div class="actions">
          ${isDaily || last ? `<button class="btn primary big" data-a="home">${T('Ana sayfa')}</button>`
            : `<button class="btn primary big" data-a="next">${T('Sonraki seviye')} ${icon.next}</button>`}
          <div class="actions row" style="margin-top:0">
            <button class="btn soft" data-a="replay">${icon.restart}${T('Tekrar')}</button>
            ${isDaily || last ? '' : `<button class="btn soft" data-a="menu">${icon.grid}${T('Ana sayfa')}</button>`}
          </div>
        </div></div>`);
      content.querySelectorAll('.win-stars svg.on').forEach((s, k) => { s.style.animationDelay = `${120 + k * 140}ms`; });
      const layer = app.layers.show(content, { dismissable: false });
      if (sum.achievements.length || sum.milestone) setTimeout(() => app.audio.play('reward'), 520);
      const close = () => app.layers.close(layer);
      const a = (k) => content.querySelector(`[data-a="${k}"]`);
      if (a('next')) onTap(a('next'), () => { close(); app.nextLevel(level.meta.n); }, { app });
      if (a('home')) onTap(a('home'), () => { close(); app.router.home(); }, { app });
      if (a('menu')) onTap(a('menu'), () => { close(); app.router.home(); }, { app });
      onTap(a('replay'), () => { close(); ended = false; start(true); }, { app });
      updateHud();
    }

    /** Canlar bitti: seviye kendiliğinden başlamaz; oyuncu "Tekrar dene" ya da "Ana sayfa" seçer. */
    function onOutOfLives() {
      ended = true;
      save.resume = null;
      app.save.touch();
      app.audio.play('fail');
      app.platform.haptic('warning');
      wrap.classList.add('shake');
      setTimeout(() => wrap.classList.remove('shake'), 500);
      setTimeout(() => {
        const left = session.state.aliveCount;
        const content = el(`<div class="out-of-lives">
          <div class="lost-hearts">${icon.heart}${icon.heart}${icon.heart}</div>
          <h2>${T('Canın bitti')}</h2>
          <p class="lead">${T('{n} ok kaldı. Seviye baştan başlayacak.', { n: left })}</p>
          <div class="actions">
            <button class="btn primary big" data-a="retry">${icon.restart}${T('Tekrar dene')}</button>
            <button class="btn soft" data-a="menu">${icon.grid}${T('Ana sayfa')}</button>
          </div></div>`);
        const layer = app.layers.show(content, { dismissable: false });
        const close = () => app.layers.close(layer);
        onTap(content.querySelector('[data-a="retry"]'), () => { close(); ended = false; start(true); }, { app });
        onTap(content.querySelector('[data-a="menu"]'), () => { close(); app.router.home(); }, { app });
      }, 650);
    }

    /** Çıkan okun başında kısa bir "+1" yükselir. */
    function showPoint(unit) {
      if (save.settings.reducedMotion) return;
      const i = unit[0];
      const [x, y] = renderer.toScreen(level.px[i], level.py[i]);
      const f = document.createElement('div');
      f.className = 'pt-float num';
      f.textContent = `+${unit.length}`;
      f.style.left = `${x}px`; f.style.top = `${y}px`;
      wrap.appendChild(f);
      setTimeout(() => f.remove(), 750);
    }

    function doUndo() {
      const r = session.undo();
      if (!r) return;
      app.save.data.stats.undos++;
      addPoints(app.save.data, -r.restored.length);
      renderer.setState(session.state);
      renderer.restore(r.restored);
      renderer.syncQueued(session.queued);
      app.audio.play('undo');
      clearHint();
      updateHud();
      persist();
    }

    async function doHint() {
      if (session.finished) return;
      if (!canAffordHint(save)) {
        app.toasts.show(`${icon.hint}${T('İpucu hakkın bitti. Yarın girişte yeni ipucu gelecek.')}`);
        return;
      }
      spendHint(save);
      const h = session.hint();
      if (!h) return;
      renderer.showHint(h);
      app.audio.play('hint');
      hintNote?.remove();
      const msg = h.stage === 1
        ? T('Parlayan ok şu an çıkabilir.')
        : h.next ? T('Mavi oku çıkar; ardından mor okun yolu açılır.') : T('Parlayan ok çıkınca tahta rahatlar.');
      // İpucu edilen ok ekranın ortasına getirilir (uzun tahtalarda ve yakınlaştırınca)
      if (renderer.canPan()) renderer.centerOn(level.px[h.unit[0]], level.py[h.unit[0]]);
      hintNote = el(`<div class="hint-note">${msg}</div>`);
      wrap.appendChild(hintNote);
      updateHud();
      persist();
    }

    /** Bilgi kartı yalnızca ilk seviyede, ilk oynayışta bir kez çıkar. */
    let tip = null;
    function showFirstTip() {
      if (isDaily || level.meta.n !== 1 || save.tutorials.t_basics) return;
      save.tutorials.t_basics = 1;
      app.save.touch();
      const t = TUTORIALS.basics;
      tip = el(`<div class="coach" role="note"><p><b>${esc(t.title)}</b>${esc(t.body)}</p><button class="icon-btn" aria-label="${T('Kapat')}">${icon.close}</button></div>`);
      onTap(tip.querySelector('button'), hideTip, { app });
      wrap.appendChild(tip);
    }
    function hideTip() {
      if (!tip) return;
      const c = tip; tip = null;
      c.classList.add('out');
      setTimeout(() => c.remove(), 220);
    }

    onTap($('[data-act="back"]'), () => app.router.home(), { app, sound: 'back' });
    // Yeniden başlat: canlar yenilenir, seviye baştan açılır. İlerleme varsa yanlışlıkla basılmasın diye sorar.
    onTap($('[data-act="restart"]'), () => {
      if (ended) return;
      if (session.cleared === 0 && session.lives === LIVES) { start(true); return; }
      const content = el(`<div><h2>${T('Baştan başlansın mı?')}</h2><p class="lead">${T('Bu seviyedeki ilerlemen sıfırlanır, canların yenilenir.')}</p>
        <div class="actions">
          <button class="btn primary big" data-a="yes">${icon.restart}${T('Baştan başla')}</button>
          <button class="btn soft" data-a="no">${T('Vazgeç')}</button>
        </div></div>`);
      const layer = app.layers.show(content, { dismissable: true });
      const close = () => app.layers.close(layer);
      onTap(content.querySelector('[data-a="yes"]'), () => { close(); ended = false; start(true); }, { app });
      onTap(content.querySelector('[data-a="no"]'), close, { app });
    }, { app });
    const nightBtn = $('[data-act="night"]');
    onTap(nightBtn, () => {
      save.settings.night = !save.settings.night;
      app.applySettings(); app.save.touch();
      renderer.setTheme(app.theme());
      nightBtn.innerHTML = save.settings.night ? icon.sun : icon.moon;
      nightBtn.setAttribute('aria-pressed', String(!!save.settings.night));
      paintMode();
    }, { app });
    onTap($('[data-act="rays"]'), () => {
      if (ended) return;
      showAll = !showAll; renderer.setShowAll(showAll);
      $('[data-act="rays"]').classList.toggle('on', showAll);
      $('[data-act="rays"]').setAttribute('aria-pressed', String(showAll));
    }, { app });
    onTap($('[data-act="hint"]'), doHint, { app });

    // --- Alevli ok: düğmeye bas, sonra istediğin oka dokun ---
    const flameBtn = $('[data-act="flame"]');
    let flameMode = false;
    function setFlameMode(on) {
      flameMode = on;
      flameBtn.classList.toggle('armed', on);
      wrap.classList.toggle('flame-aim', on);
    }
    function paintFlame() {
      const f = save.flame;
      flameBtn.hidden = !f.unlocked;
      flameBtn.querySelector('[data-flame]').textContent = String(f.charges);
      flameBtn.classList.toggle('empty', f.charges <= 0);
      node.querySelector('.controls').classList.toggle('has-flame', !!f.unlocked);
    }
    paintFlame();
    if (save.flame.unlocked && !save.flame.seen) {
      // Alevli ok ilk kez geldi: açılışta küçük bir bilgi kartı çıkar, sonra düğmenin yerine süzülerek girer
      save.flame.seen = true; app.save.touch();
      flameBtn.style.visibility = 'hidden';
      const reveal = () => { flameBtn.style.visibility = ''; flameBtn.classList.add('fresh'); setTimeout(() => flameBtn.classList.remove('fresh'), 1200); };
      setTimeout(() => {
        if (!node.isConnected) return;
        const card = el(`<div class="flame-intro" role="dialog" aria-label="${T('Alevli ok')}"><div class="fi-card"><span class="fi-ico">${FLAME_ICON}</span><b>${T('Alevli ok kazandın!')}</b><p>${T('Düğmeye bas, sonra oka dokun: ok engel olsa da çıkar. Her Mega\'yı geçince +2 hak gelir.')}</p><button class="btn primary" data-a="ok">${T('Tamam')}</button></div></div>`);
        node.appendChild(card);
        const c = card.querySelector('.fi-card');
        let gone = false;
        const fly = () => {
          if (gone) return; gone = true;
          card.style.pointerEvents = 'none'; card.classList.add('leaving');
          const a = c.getBoundingClientRect(), t = flameBtn.getBoundingClientRect();
          const sc = Math.max(0.12, Math.min(t.width / a.width, t.height / a.height));
          c.style.animation = 'none';
          c.style.transition = 'transform 650ms cubic-bezier(.5,0,.75,.4), opacity 650ms ease-in';
          requestAnimationFrame(() => {
            c.style.transform = `translate(${t.left + t.width / 2 - (a.left + a.width / 2)}px, ${t.top + t.height / 2 - (a.top + a.height / 2)}px) scale(${sc})`;
            c.style.opacity = '0.2';
          });
          setTimeout(() => { card.remove(); reveal(); }, 700);
        };
        onTap(card.querySelector('[data-a="ok"]'), fly, { app });
      }, LABEL_MS + 150);
    }
    onTap(flameBtn, () => {
      if (ended || session.finished) return;
      if (flameMode) { setFlameMode(false); return; }
      if (save.flame.charges <= 0) { app.toasts.show(`${icon.hint}${T('Alevli ok hakkın bitti. Her Mega\'yı geçince 2 hak kazanırsın')}`); return; }
      setFlameMode(true);
      app.toasts.show(`${icon.hint}${T('Çıkarmak istediğin oka dokun')}`);
    }, { app });
    const modeBtn = $('[data-act="mode"]');
    const paintMode = () => {
      const black = !!app.save.data.settings.blackArrows;
      const nightNow = !!app.save.data.settings.night; // gece modunda siyah oklar yerine beyaz oklar yazar
      modeBtn.innerHTML = (black ? icon.modeColor : icon.modeBlack) + `<span>${black ? T('Renkli oklar') : nightNow ? T('Beyaz oklar') : T('Siyah oklar')}</span>`;
      modeBtn.setAttribute('aria-label', black ? T('Renkli oklara geç') : nightNow ? T('Beyaz oklara geç') : T('Siyah oklara geç'));
      $('[data-act="rays"]').classList.toggle('rays-color', !black); // renkli oklarda Yönler simgesi iki renkli
      flameBtn.classList.toggle('mono', black); // siyah oklarda Alevli ok da siyah-beyaz
    };
    paintMode();
    onTap(modeBtn, () => {
      const st = app.save.data.settings;
      st.blackArrows = !st.blackArrows;
      app.applySettings(); app.save.touch();
      renderer.setTheme(app.theme());
      paintMode();
    }, { app });

    const off = app.save.onChange(() => updateHud());

    return {
      node,
      mounted: () => {
        requestAnimationFrame(() => { start(false); showFirstTip(); });
      },
      destroy: () => { clearInterval(megaTimer); off(); renderer.destroy(); persist(); },
      setTheme: () => { renderer.setTheme(app.theme()); },
      // Android geri tuşu: oyundan her zaman ana sayfaya
      onBack: () => { app.router.home(); return true; },
      session: () => session,
      renderer,
      debugTap: (i) => act(i),
      undo: () => doUndo(),
    };
  };
}
