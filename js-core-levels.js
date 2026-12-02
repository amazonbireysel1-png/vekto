// Bölüm kataloğu: 700 seviye, 7'lik dalgalar halinde.
// Her dalga: 2 Kolay → 3 Orta → 1 Zor → 1 Ultra zor, sonra yeniden Kolay.
// Dalgalar ilerledikçe aynı etiketteki seviyeler de büyür ve zorlaşır.
// Zor ve Ultra zor tahtalar ekrandan uzundur: oyuncu tahtayı aşağı yukarı kaydırarak oynar.

import { hashString, createRng } from './js-core-rng.js';
import { t } from './js-i18n-index.js';
import { compileLevel, createState } from './js-core-rules.js';
import { generateWoven as generate } from './js-core-generator.js';
import { shapeMask, shapeLabel, shapeAspect, EASY_POOL, MEDIUM_POOL, TALL_POOL } from './js-core-shapes.js';
import { HANDCRAFTED, parseHandcrafted } from './js-core-handcrafted.js';
import { measure } from './js-core-solver.js';

export const MAX_LEVEL = 700;
export const WAVE = 7;
export const CHAPTER_SIZE = 25;

export const LABELS = {
  easy: { name: t('Kolay'), tone: 'mint', key: 'easy' },
  medium: { name: t('Orta'), tone: 'blue', key: 'medium' },
  hard: { name: t('Zor'), tone: 'sand', key: 'hard' },
  ultra: { name: t('Ultra zor'), tone: 'rose', key: 'ultra' },
  mega: { name: t('Mega'), tone: 'lav', key: 'mega' },
};
const WAVE_KINDS = ['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'ultra'];
// Dalga içeriği ilerledikçe sertleşir: kolaylar azalır, zor ve ultra zor artar
const WAVE_KINDS_B = ['easy', 'medium', 'medium', 'medium', 'hard', 'hard', 'ultra'];   // dalga başı 51-150
const WAVE_KINDS_C = ['easy', 'medium', 'medium', 'hard', 'hard', 'ultra', 'ultra'];    // dalga başı 151+
const KIND_D = { easy: 0.12, medium: 0.4, hard: 0.72, ultra: 0.95, mega: 0.98 };

// Zorluk çizelgesi:
//   1-8    Kolay
//   9-24   Orta (her 5. bölüm Kolay, nefes payı)
//   25-30  Kolay / Orta / Zor karışık (2 Zor)
//   31-60  7'lik dalga; her ikinci dalgada Ultra zor yerine Zor (Ultra zor seyrek)
//   dalga başı 51-150: 1 Kolay, 3 Orta, 2 Zor, 1 Ultra zor
//   dalga başı 151+:   1 Kolay, 2 Orta, 2 Zor, 2 Ultra zor
const MIX_25_30 = ['medium', 'easy', 'hard', 'medium', 'hard', 'easy'];
function buildKinds() {
  const ks = [null], base = [null], tiers = [null];
  for (let n = 1; n <= MAX_LEVEL; n++) {
    let k;
    if (n <= 8) k = 'easy';
    else if (n < 25) k = n % 5 === 0 ? 'easy' : 'medium';
    else if (n <= 30) k = MIX_25_30[n - 25];
    else {
      const wave = Math.floor((n - 31) / WAVE);
      const wStart = 31 + wave * WAVE;
      const kinds = wStart <= 50 ? WAVE_KINDS : wStart <= 150 ? WAVE_KINDS_B : WAVE_KINDS_C;
      const pos = (n - 31) % WAVE;
      k = kinds[pos];
      if (kinds === WAVE_KINDS && k === 'ultra' && n <= 60 && wave % 2 === 1) k = 'hard';
      // Mega: 59. bölümlük dalgadan itibaren her 3 dalgada bir. Kendi zorluğundaki bir bölümün yerine geçer:
      // Mega Orta = dalganın 2. Orta'sı, Mega Zor = dalganın 2. Zor'u, Mega Ultra zor = dalganın son Ultra zor'u (oklar kayar)
      if (wave >= 4 && (wave - 4) % 3 === 0) {
        const mi = (wave - 4) / 3, tr = mi < 10 ? 'orta' : mi < 21 ? 'zor' : 'ultra';
        const at = tr === 'orta' ? 2 : tr === 'zor' ? (kinds === WAVE_KINDS_B ? 5 : 4) : WAVE - 1;
        if (pos === at) { base.push(k); k = 'mega'; tiers.push(tr); ks.push(k); continue; }
      }
    }
    base.push(k); tiers.push(null);
    ks.push(k);
  }
  return { ks, base, tiers };
}
const BUILT = buildKinds();
const KINDS = BUILT.ks, BASE_KINDS = BUILT.base, MEGA_TIERS = BUILT.tiers;
// Her türün kendi sırası: şekil havuzunda ve boyut artışında kullanılır
const KIND_IDX = (() => {
  const c = { easy: 0, medium: 0, tall: 0 }, out = [0];
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const g = BASE_KINDS[n] === 'hard' || BASE_KINDS[n] === 'ultra' ? 'tall' : BASE_KINDS[n];
    out.push(n <= 3 ? 0 : c[g]++);
  }
  return out;
})();
export const kindOf = (n) => KINDS[n];
const cycleT = (n) => Math.min(1, n / MAX_LEVEL);

/** 0 (kolay) … 1 (ultra zor). Dalga içindeki yer + dalganın ilerleyişi. */
export function difficultyOf(n) {
  if (n <= 2) return 0.04 * n;
  return Math.min(1, KIND_D[kindOf(n)] + cycleT(n) * 0.05);
}

export const DIFFICULTY_LABELS = [
  { max: 0.25, ...LABELS.easy },
  { max: 0.6, ...LABELS.medium },
  { max: 0.85, ...LABELS.hard },
  { max: 2, ...LABELS.ultra },
];
export function difficultyLabel(d) { return DIFFICULTY_LABELS.find((l) => d <= l.max); }
/** Mega kademesi: 65'ten başlayarak Mega Orta → Mega Zor → Mega Ultra zor (21 bölümde bir gelmeye devam eder). */
export function megaTier(n) { return MEGA_TIERS[n] || null; }
const MEGA_LABELS = {
  orta: { name: t('Mega Orta'), tone: 'lav', key: 'mega' },
  zor: { name: t('Mega Zor'), tone: 'lav', key: 'mega' },
  ultra: { name: t('Mega Ultra zor'), tone: 'lav', key: 'mega' },
};
export function levelLabel(n) { const mt = megaTier(n); return mt ? MEGA_LABELS[mt] : LABELS[kindOf(n)]; }

/** Ultra zor seviyeler "usta" sayılır (başarımlar, istatistik). */
export function isBoss(n) { return kindOf(n) === 'ultra' || kindOf(n) === 'mega'; }
export function isMega(n) { return kindOf(n) === 'mega'; }
export function isScrollLevel(n) { const k = kindOf(n); return k === 'hard' || k === 'ultra' || k === 'mega'; }

// Renk paletleri: her bölüm bir palet ve bir desen yönü seçer → tahta renkli bir desene dönüşür
// Tam doygun gökkuşağı renkleri (kırmızı, pembe, turuncu, sarı, yeşil, mor, mavi).
// Her bölüm aynı canlı seti farklı sırada ve desende kullanır.
const VIVID = ['#FF0000', '#F505B4', '#FF9A00', '#F2E600', '#00F21A', '#7300FF', '#0000FF'];
const rotate = (k) => VIVID.slice(k).concat(VIVID.slice(0, k));
export const PALETTES = VIVID.map((_, k) => ({ name: `Canlı ${k + 1}`, colors: rotate(k) }));
export const PATTERNS = ['vertical', 'horizontal', 'radial', 'diagonal', 'angular'];

const PER_WAVE = { easy: 2, medium: 3 };
const permMemo = new Map();
/** Havuzun deterministik karışık sırası; iki tur arasında art arda tekrar olmaz. */
function permutation(name, pool, p) {
  const key = `${name}-${p}`;
  if (permMemo.has(key)) return permMemo.get(key);
  const rng = createRng(hashString(`shape-perm-${name}-${p}`));
  let arr = pool.slice();
  const prev = p > 0 ? permutation(name, pool, p - 1) : null;
  const K = Math.floor(pool.length / 4);
  for (let tries = 0; tries < 200; tries++) {
    arr = pool.slice();
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    // Önceki turun son K şekli, bu turun ilk K şeklinde yer almasın
    if (!prev || !arr.slice(0, K).some((x) => prev.slice(-K).includes(x))) break;
  }
  permMemo.set(key, arr);
  return arr;
}
function pick(name, pool, idx) { return permutation(name, pool, Math.floor(idx / pool.length))[idx % pool.length]; }

/** Seviye şekli: her tür kendi havuzunda dolaşır; havuz bitmeden aynı şekil tekrar etmez. */
function shapeFor(n) {
  if (n <= 3) return 'square';
  const k = KINDS[n], i = KIND_IDX[n];
  if (k === 'easy') return pick('easy', EASY_POOL, i);
  if (k === 'medium') return pick('medium', MEDIUM_POOL, i);
  if (k === 'mega' && megaTier(n) === 'orta') {
    // Komşu bölümlerle (n-1, n+1) aynı şekle denk gelirse havuzda bir sonrakine geç
    const nb = [shapeFor(n - 1), shapeFor(n + 1)];
    for (let j = 0; j < MEDIUM_POOL.length; j++) {
      const s = pick('megaorta', MEDIUM_POOL, i + j);
      if (!nb.includes(s)) return s;
    }
    return pick('megaorta', MEDIUM_POOL, i);
  }
  return pick('tall', TALL_POOL, i);
}

export function paramsFor(n) {
  const kind = kindOf(n), t = cycleT(n);
  const pos = kind === 'easy' ? (n <= 8 ? Math.round((n - 4) / 2) : 1 + (KIND_IDX[n] % 2)) : 2 + (KIND_IDX[n] % 3);
  const shape = shapeFor(n);
  let w, h, density, blockBias, maxLen, straight, hardness, deepen = 0;
  // Mega kademesi: Orta = Orta bölüm ölçüsü, Zor = Zor bölüm ölçüsü, Ultra zor = Ultra zor ölçüsü (üstüne oklar kayar)
  const mt = megaTier(n), pk = mt ? (mt === 'orta' ? 'medium' : mt === 'zor' ? 'hard' : 'ultra') : kind;
  if (pk === 'easy') {
    w = 8 + Math.round(t * 4) + pos; h = Math.round(w * shapeAspect(shape));
    density = 0.78; blockBias = 0.4 + t * 0.25; maxLen = 6 + Math.round(t * 4); straight = 0.6; hardness = -1;
  } else if (pk === 'medium') {
    w = 13 + Math.round(t * 4) + (pos - 2); h = Math.min(27, Math.round(w * shapeAspect(shape)));
    density = 0.88; blockBias = 0.7 + t * 0.25; maxLen = 10 + Math.round(t * 8); straight = 0.45; hardness = 0.5; deepen = 1500;
  } else if (pk === 'hard') {
    // Ekrana ne enine ne boyuna sığar: sağa sola ve aşağı yukarı kaydırılır
    w = 30 + Math.round(t * 5); h = Math.round(w * (1.75 + t * 0.2));
    density = 0.93; blockBias = 0.9 + t * 0.1; maxLen = 16 + Math.round(t * 9); straight = 0.36; hardness = 0.9; deepen = 5500;
  } else {
    w = 37 + Math.round(t * 6); h = Math.min(90, Math.round(w * (1.9 + t * 0.2)));
    density = 0.96; blockBias = 1; maxLen = 22 + Math.round(t * 9); straight = 0.3; hardness = 1; deepen = 8000;
  }
  const r2 = createRng(hashString(`params-${n}`));
  return {
    shape, kind,
    params: {
      w, h, mask: shapeMask(shape, w, h), density, blockBias,
      minLen: pk === 'easy' ? 3 : pk === 'medium' ? 4 : pk === 'hard' ? 6 : 8, maxLen, straight, hardness, deepen, longBias: pk === 'hard' ? 1.4 : pk === 'easy' || pk === 'medium' ? 1 : 3, attempts: kind === 'ultra' || kind === 'mega' ? 3 : 4,
    },
    palette: Math.floor(r2.next() * PALETTES.length),
    pattern: PATTERNS[Math.floor(r2.next() * PATTERNS.length)],
  };
}

const cache = new Map();
function remember(key, level) {
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, level);
  return level;
}

function safeGenerate(params, seed) {
  let p = params;
  for (let i = 0; i < 6; i++) {
    const res = generate(p, (seed + i * 104729) >>> 0);
    if (res && res.level.n >= 3) return res;
    p = { ...p, density: p.density * 0.92, mask: i >= 3 ? null : p.mask };
  }
  throw new Error('Bölüm üretilemedi');
}

/** Bantlı renk: bazı Orta/Zor/Ultra zor bölümlerde şekil üstten alta 3-4 net renk bandına bölünür. */
function bandsFor(n) {
  if (n < 9 || kindOf(n) === 'easy') return 0;
  const h = hashString(`bands-${n}`);
  if (h % 6 !== 0) return 0;
  return 3 + ((h >>> 8) % 2);
}

/** Seviye n (1…700). Deterministik: her cihazda aynı seviye. */
export function getLevel(n) {
  n = Math.max(1, Math.min(MAX_LEVEL, n | 0));
  if (cache.has(n)) return cache.get(n);
  const d = difficultyOf(n);
  const hand = HANDCRAFTED[n];
  let level, shape = 'square', palette, pattern;
  if (hand) {
    level = compileLevel(parseHandcrafted(hand));
    palette = (n - 1) % PALETTES.length; pattern = 'diagonal';
  } else {
    const cfg = paramsFor(n);
    const res = safeGenerate(cfg.params, hashString(`vekto2-level-${n}`));
    level = res.level; shape = cfg.shape; palette = cfg.palette; pattern = cfg.pattern;
  }
  level.meta = {
    n, kind: 'level', shape, shapeName: shapeLabel(shape), boss: isBoss(n), difficulty: d,
    label: levelLabel(n), scroll: isScrollLevel(n), mega: isMega(n), megaTier: megaTier(n), palette, pattern, bands: hand ? 0 : bandsFor(n), tutorial: hand?.tutorial || null,
    metrics: measure(level, createState(level)),
  };
  return remember(n, level);
}

/** Günlük bulmaca: tarih anahtarından (YYYY-MM-DD) deterministik. */
export function getDaily(dateKey) {
  const ck = `daily-${dateKey}`;
  if (cache.has(ck)) return cache.get(ck);
  const seed = hashString(`vekto2-daily-${dateKey}`);
  const rng = createRng(seed);
  const shape = rng.pick(['heart', 'star', 'flower', 'butterfly', 'cat', 'apple', 'clover', 'moon', 'pine']);
  const d = 0.55;
  const w = 18, h = Math.min(30, Math.round(w * shapeAspect(shape)));
  const res = safeGenerate({
    w, h, mask: shapeMask(shape, w, h), density: 0.82, blockBias: 0.9, minLen: 2, maxLen: 8, straight: 0.55, attempts: 3,
  }, seed);
  const level = res.level;
  level.meta = {
    n: 0, kind: 'daily', dateKey, shape, shapeName: shapeLabel(shape), boss: false, difficulty: d,
    label: difficultyLabel(d), palette: Math.floor(rng.next() * PALETTES.length), pattern: rng.pick(PATTERNS),
    tutorial: 'daily', metrics: res.metrics,
  };
  return remember(ck, level);
}

export function chapterOf(n) { return Math.floor((n - 1) / CHAPTER_SIZE); }
export const CHAPTER_NAMES = [
  'İlk adımlar', 'Kıvrımlar', 'Desenler', 'Düğümler', 'Labirent', 'Akıntı', 'Örgü', 'Yaprak', 'Yıldız tozu', 'Kum saati',
  'Mozaik', 'Rüzgâr', 'Dalga', 'Kristal', 'Gece yarısı', 'Kehribar', 'Zirve', 'Pusula', 'Usta işi', 'Fırtına',
  'Çağlayan', 'Kutup', 'Vadi', 'Yanardağ', 'Takımada', 'Galaksi', 'Efsane', 'Son çizgi',
];
export function chapterName(n) { return t(CHAPTER_NAMES[chapterOf(n)] || ''); }
