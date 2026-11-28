// Çok dilli metin sistemi. Kaynak dil Türkçe: t('Türkçe metin') çeviri sözlüğünde karşılığı
// varsa onu, yoksa Türkçesini döndürür. Değişkenler {ad} biçimindedir: t('Seviye {n}', { n: 5 }).
// Dil, modül yüklenirken bir kez belirlenir (kayıtlı seçim → telefon dili → İngilizce).
// Dil değişince sayfa yeniden yüklenir, böylece her metin yeni dilde kurulur.

import { EN } from './js-i18n-en.js';
import { ES } from './js-i18n-es.js';
import { PT } from './js-i18n-pt.js';
import { DE } from './js-i18n-de.js';
import { FR } from './js-i18n-fr.js';
import { RU } from './js-i18n-ru.js';
import { AR } from './js-i18n-ar.js';
import { ID } from './js-i18n-id.js';

export const LANGS = [
  { code: 'tr', name: 'Türkçe', locale: 'tr-TR' },
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'pt', name: 'Português', locale: 'pt-BR' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'ru', name: 'Русский', locale: 'ru-RU' },
  { code: 'ar', name: 'العربية', locale: 'ar-EG-u-nu-latn' },
  { code: 'id', name: 'Bahasa Indonesia', locale: 'id-ID' },
];
const DICTS = { en: EN, es: ES, pt: PT, de: DE, fr: FR, ru: RU, ar: AR, id: ID };
const KEY = 'vekto.lang';

function stored() { try { const v = localStorage.getItem(KEY); return LANGS.some((l) => l.code === v) ? v : null; } catch { return null; } }
function detect() {
  // Tarayıcısız ortamda (testler) kaynak dil kullanılır
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return 'tr';
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
  for (const l of list) {
    const c = String(l).toLowerCase().split('-')[0];
    if (LANGS.some((x) => x.code === c)) return c;
    if (c === 'in') return 'id'; // eski Android dil kodu
  }
  return 'en';
}

export const LANG = stored() || detect();
export const LOCALE = LANGS.find((l) => l.code === LANG).locale;
export const RTL = LANG === 'ar';
const dict = DICTS[LANG] || null;

if (typeof document !== 'undefined') {
  document.documentElement.lang = LANG;
  document.documentElement.dir = RTL ? 'rtl' : 'ltr';
}

let rules = null;
function pluralOf(n) {
  try { rules = rules || new Intl.PluralRules(LOCALE); return rules.select(Number(n)); } catch { return 'other'; }
}

export function t(text, vars) {
  let s = (dict && dict[text]) || text;
  if (s && typeof s === 'object') s = s[pluralOf(vars && vars.n)] || s.other;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

/** Kayıtlı dil seçimi: 'auto' = telefon dili. Değişince sayfa yeniden yüklenir. */
export function savedChoice() { return stored() || 'auto'; }
export function setLanguage(code) {
  try { if (code === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, code); } catch { /* yok say */ }
}

export const fmtNum = (n) => Number(n || 0).toLocaleString(LOCALE);
const months = () => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(LOCALE, { month: 'long' }).format(new Date(2021, i, 15)));
/** "24 Kasım" biçimi (dile göre sıra ve ek). */
export const dayMonth = (d) => new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' }).format(d);
/** "Kasım 2026" biçimi. */
export const monthYear = (d) => cap(new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(d));
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
export const monthNames = () => months().map(cap);
/** Pazar'dan başlayan kısa gün adları (0 = Pazar). */
export const dayShort = () => Array.from({ length: 7 }, (_, i) => cap(new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(new Date(2021, 7, 1 + i))));
/** Pazartesi'den başlayan çok kısa gün adları. */
export const dayNarrowMon = () => Array.from({ length: 7 }, (_, i) => cap(new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(new Date(2021, 7, 2 + i))));
