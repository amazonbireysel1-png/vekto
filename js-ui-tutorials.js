import { t } from './js-i18n-index.js';

// Kısa öğretici metinleri. Her mekanik ilk kez zorunlu olduğu bölümde bir kez anlatılır.

export const TUTORIALS = {
  basics: { title: t('Oka dokun'), body: t('Ok, başının gösterdiği yöne kendi yolunu izleyerek kayar ve tahtadan çıkar. Hepsini temizle.') },
  order: { title: t('Önce yolu aç'), body: t('Başının önünde başka bir ok varsa ok çıkamaz. Önü açık olanlarla başla.') },
  plan: { title: t('Sırayı düşün'), body: t('Bazen tek bir doğru başlangıç vardır. Hangi okun hangisini kilitlediğine bak.') },
  zoom: { title: t('Yakınlaştır'), body: t('İki parmakla yakınlaştırıp kaydırabilirsin.') },
  rocks: { title: t('Taşlar'), body: t('Gri taşlar sabittir. Hiçbir ok onların içinden geçemez.') },
  chain: { title: t('Numaralı oklar'), body: t('Numaralı oklar sırayla çıkar: önce 1, sonra 2. Yeşil rozet sırası gelen oktur.') },
  lock: { title: t('Kilitli ok'), body: t('Kilitli okun sayısı, açılması için kaç parça daha çıkman gerektiğini gösterir.') },
  group: { title: t('Eş oklar'), body: t('Aynı renkteki oklar birlikte hareket eder. Hepsinin yolu açık olmalı.') },
  moves: { title: t('Hamle sınırı'), body: t('Bu bölümde hamle sayın sınırlı. Takılan dokunuşlar da hamle sayılır.') },
  boss: { title: t('Usta bölüm'), body: t('Her 25 bölümde bir daha büyük ve derin bir bulmaca. Ödülü de büyük.') },
  daily: { title: t('Günlük bulmaca'), body: t('Her gün yeni bir tahta. Seri yaptıkça ödül büyür.') },
};
