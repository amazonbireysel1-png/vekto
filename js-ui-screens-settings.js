import { el, onTap } from './js-ui-dom.js';
import { icon } from './js-ui-icons.js';
import { APP } from './js-config.js';
import { t, LANGS, LANG, savedChoice, setLanguage } from './js-i18n-index.js';

export function settingsScreen(app) {
  return () => {
    const s = app.save.data.settings;
    const row = (key, ic, label, sub) => `
      <button class="set-row" data-key="${key}" role="switch" aria-checked="${!!s[key]}">
        ${ic.replace('<svg', '<svg class="ic"')}
        <span class="txt">${label}${sub ? `<small>${sub}</small>` : ''}</span>
        <span class="switch ${s[key] ? 'on' : ''}"></span>
      </button>`;
    const node = el(`
      <section class="screen" aria-label="${t('Ayarlar')}">
        <header class="topbar">
          <button class="icon-btn" data-act="back" aria-label="${t('Geri')}">${icon.back}</button>
          <div class="title">${t('Ayarlar')}</div>
          <div style="width:44px"></div>
        </header>
        <div class="scroll">
          <div class="section-title">${t('Ses ve his')}</div>
          <div class="set-list">
            ${row('sound', icon.sound, t('Ses efektleri'))}
            ${row('music', icon.music, t('Arka plan müziği'), t('Sakin, dikkat dağıtmayan akorlar'))}
            ${row('haptics', icon.vibrate, t('Titreşim'))}
            ${row('reducedMotion', icon.motion, t('Azaltılmış hareket'), t('Animasyonları kısaltır'))}
          </div>
          <div class="section-title">${t('Görünüm')}</div>
          <div class="set-list">
            ${row('night', icon.moon, t('Gece modu'), t('Karanlıkta gözü yormayan koyu görünüm'))}
            ${row('blackArrows', icon.arrowUp, s.night ? t('Beyaz oklar') : t('Siyah oklar'), s.night ? t('Tüm oklar beyaz olur. İlerleme ve puanlar aynı, ayrı oyun değil') : t('Tüm oklar siyah olur. İlerleme ve puanlar aynı, ayrı oyun değil'))}
          </div>
          <div class="section-title">${t('Dil')}</div>
          <div class="set-list">
            <button class="set-row" data-act="lang">
              ${icon.globe.replace('<svg', '<svg class="ic"')}
              <span class="txt">${t('Dil')}<small>${savedChoice() === 'auto' ? `${t('Telefon dili')} · ` : ''}${LANGS.find((l) => l.code === LANG).name}</small></span>
              <span class="chev">${icon.chevron}</span>
            </button>
          </div>
          <p class="about">Vekto ${APP.version}<br>${t('Oynamak için internet gerekir. İlerleme bu cihazda saklanır; lig için yalnızca takma adın ve puanın sunucuya gönderilir.')}<br>${t('Yazı tipi: Inter (SIL Open Font License).')}</p>
        </div>
      </section>`);
    onTap(node.querySelector('[data-act="back"]'), () => app.router.back(), { app, sound: 'back' });
    onTap(node.querySelector('[data-act="lang"]'), () => {
      const cur = savedChoice();
      const opts = [{ code: 'auto', name: t('Telefon dili') }, ...LANGS];
      const c = el(`<div class="lang-pick"><h2>${t('Dil')}</h2><div class="lang-list">${opts.map((o) => `<button class="set-row lang-opt${o.code === cur ? ' on' : ''}" data-code="${o.code}"><span class="txt">${o.name}</span><span class="lang-check">${o.code === cur ? icon.check : ''}</span></button>`).join('')}</div></div>`);
      const layer = app.layers.show(c, { center: true });
      c.querySelectorAll('[data-code]').forEach((b) => onTap(b, () => {
        const code = b.dataset.code;
        app.layers.close(layer);
        if (code === cur) return;
        setLanguage(code);
        app.save.flush();
        setTimeout(() => location.reload(), 160);
      }, { app }));
    }, { app });
    node.querySelectorAll('[data-key]').forEach((b) => onTap(b, () => {
      const k = b.dataset.key;
      s[k] = !s[k];
      b.setAttribute('aria-checked', s[k]);
      b.querySelector('.switch').classList.toggle('on', s[k]);
      app.applySettings();
      app.save.touch();
    }, { app }));
    return { node };
  };
}
