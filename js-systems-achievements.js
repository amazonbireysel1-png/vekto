import { t } from './js-i18n-index.js';

// Başarımlar. Her biri kayıt üzerinden kontrol edilir; açılınca küçük bir ödül verir.

export const ACHIEVEMENTS = [
  { id: 'first', name: t('İlk adım'), desc: t('İlk bölümü tamamla'), reward: 20, check: (s) => s.stats.cleared >= 1 },
  { id: 'lv10', name: t('Isınma turu'), desc: t('10 bölüm tamamla'), reward: 30, check: (s) => s.stats.cleared >= 10 },
  { id: 'lv50', name: t('Yön bulucu'), desc: t('50 bölüm tamamla'), reward: 60, check: (s) => s.stats.cleared >= 50 },
  { id: 'lv100', name: t('Pusula'), desc: t('100 bölüm tamamla'), reward: 100, check: (s) => s.stats.cleared >= 100 },
  { id: 'lv200', name: t('Kartograf'), desc: t('200 bölüm tamamla'), reward: 150, check: (s) => s.stats.cleared >= 200 },
  { id: 'lv300', name: t('Usta yolcu'), desc: t('300 bölüm tamamla'), reward: 250, check: (s) => s.stats.cleared >= 300 },
  { id: 'lv500', name: t('Son çizgi'), desc: t('Tüm seviyeleri bitir'), reward: 500, check: (s) => s.stats.cleared >= 700 },
  { id: 'perfect10', name: t('Temiz iş'), desc: t('10 bölümü hatasız bitir'), reward: 40, check: (s) => s.stats.perfect >= 10 },
  { id: 'perfect50', name: t('Kusursuz'), desc: t('50 bölümü hatasız bitir'), reward: 100, check: (s) => s.stats.perfect >= 50 },
  { id: 'stars100', name: t('Yıldız toplayıcı'), desc: t('100 yıldız kazan'), reward: 60, check: (s) => s.stats.stars >= 100 },
  { id: 'nohint20', name: t('Kendi başına'), desc: t('İpucusuz art arda 20 bölüm'), reward: 60, check: (s) => s.stats.bestNoHintRun >= 20 },
  { id: 'boss1', name: t('Ultra zor'), desc: t('İlk ultra zor bölümü geç'), reward: 50, check: (s) => s.stats.bossCleared >= 1 },
  { id: 'boss5', name: t('Zirve'), desc: t('5 ultra zor bölümü geç'), reward: 120, check: (s) => s.stats.bossCleared >= 5 },
  { id: 'daily_1', name: t('Günün bulmacası'), desc: t('İlk günlük bulmacayı çöz'), reward: 25, check: (s) => s.stats.dailyDone >= 1 },
  { id: 'daily_7', name: t('Haftalık ritim'), desc: t('7 gün üst üste günlük bulmaca'), reward: 120, check: (s) => s.daily.best >= 7 },
  { id: 'player10', name: t('Deneyimli'), desc: t('Oyuncu seviyesi 10'), reward: 80, check: (s, ctx) => ctx.playerLevel >= 10 },
];

/** Yeni açılan başarımları işaretler ve döndürür. */
export function evaluateAchievements(save, ctx) {
  const out = [];
  for (const a of ACHIEVEMENTS) {
    if (save.achievements[a.id]) continue;
    if (a.check(save, ctx)) {
      save.achievements[a.id] = Date.now();
      out.push(a);
    }
  }
  return out;
}
