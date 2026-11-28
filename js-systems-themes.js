import { t } from './js-i18n-index.js';

// Ok renk temaları. "Desen" her bölümün kendi renkli paletini kullanır; diğerleri
// tek renkli klasik görünümdür. Oynanışı etkilemez; kilometre taşlarıyla açılır.

export const THEMES = [
  { id: 'pattern', name: t('Desen'), unlock: null, mono: null },
  { id: 'graphite', name: t('Füme'), unlock: { type: 'level', value: 25 }, mono: '#2B2E33' },
  { id: 'ink', name: t('Mürekkep'), unlock: { type: 'level', value: 50 }, mono: '#2D3B73' },
  { id: 'pastel', name: t('Pastel'), unlock: { type: 'achievement', value: 'daily_7' }, mono: null, pastel: true },
  { id: 'forest', name: t('Orman'), unlock: { type: 'level', value: 100 }, mono: '#2F6B55' },
  { id: 'plum', name: t('Erik'), unlock: { type: 'level', value: 150 }, mono: '#6A3B7C' },
  { id: 'copper', name: t('Bakır'), unlock: { type: 'level', value: 250 }, mono: '#A0583A' },
  { id: 'onyx', name: t('Oniks'), unlock: { type: 'level', value: 400 }, mono: '#111214' },
];

export const BASE_PALETTE = {
  board: '#FFFFFF',
  dot: '#C4C7CE',
  dotWin: '#9FD9BE',
  hint: '#3E86E0',
  hintNext: '#8E6FE0',
  blocked: '#E25B4B',
  queued: '#101014',
  particles: ['#F2706B', '#F2C14E', '#4FC27A', '#3E9BEA', '#9C7BEB'],
};

const DAY_PALETTE = { dot: BASE_PALETTE.dot, dotWin: BASE_PALETTE.dotWin, queued: BASE_PALETTE.queued };
const NIGHT_PALETTE = { dot: '#3C4049', dotWin: '#3F7A62', queued: '#ECEDEF' };
/** Gece modu: tahtadaki nokta ve sıradaki ok renkleri */
export function setNightPalette(on) { Object.assign(BASE_PALETTE, on ? NIGHT_PALETTE : DAY_PALETTE); }

/** Koyu zeminde görünsün diye koyu ok renklerini açar (yalnızca gece modunda) */
export function nightMono(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.42) return hex;
  const k = 0.62, f = (c) => Math.round(c + (255 - c) * k).toString(16).padStart(2, '0');
  return '#' + f(r) + f(g) + f(b);
}

export function themeById(id) { return THEMES.find((t) => t.id === id) || THEMES[0]; }
