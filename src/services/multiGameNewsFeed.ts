import type {
  GameDefinition,
  GameNewsItem as PlatformGameNewsItem,
  MultiGameFeedCategory,
  NewsCategory,
  PlatformLocale,
} from '../types';

export type GameNewsCategory = MultiGameFeedCategory;

export interface MultiGameHeadlineMap {
  ar: string;
  en: string;
  fr?: string;
  es?: string;
  tr?: string;
  ru?: string;
}

export interface GameNewsItem {
  id: string;
  gameId?: string;
  gameName: string;
  category: GameNewsCategory;
  headline: MultiGameHeadlineMap;
  summary?: MultiGameHeadlineMap;
  updatedAt: string;
  aiGenerated?: boolean;
}

export const MULTI_GAME_NEWS_STORAGE_KEY = 'platform_multi_game_news_v1';
export const MULTI_GAME_NEWS_EVENT = 'platform-multi-game-news-updated';

const FEED_CATEGORY_LABELS: Record<
  GameNewsCategory | 'all',
  Record<'ar' | 'en' | 'fr' | 'es' | 'tr' | 'ru', string>
> = {
  all: {
    ar: 'كل الأخبار',
    en: 'All News',
    fr: 'Toutes les actus',
    es: 'Todas',
    tr: 'Tümü',
    ru: 'Все новости',
  },
  updates: {
    ar: 'تحديثات وباتشات',
    en: 'Updates',
    fr: 'Mises à jour',
    es: 'Actualizaciones',
    tr: 'Güncellemeler',
    ru: 'Обновления',
  },
  fixes: {
    ar: 'إصلاح مشاكل',
    en: 'Bug Fixes',
    fr: 'Correctifs',
    es: 'Correcciones',
    tr: 'Hata Düzeltmeleri',
    ru: 'Исправления',
  },
  events: {
    ar: 'أحداث ومواسم',
    en: 'Events',
    fr: 'Événements',
    es: 'Eventos',
    tr: 'Etkinlikler',
    ru: 'События',
  },
  general: {
    ar: 'أخبار عامة',
    en: 'General',
    fr: 'Général',
    es: 'General',
    tr: 'Genel',
    ru: 'Общие',
  },
};

export function getFeedCategoryLabel(
  category: GameNewsCategory | 'all',
  lang: string = 'ar',
): string {
  const safeLang = (lang === 'ar' || lang === 'en' || lang === 'fr' || lang === 'es' || lang === 'tr' || lang === 'ru'
    ? lang
    : 'en') as 'ar' | 'en' | 'fr' | 'es' | 'tr' | 'ru';
  return FEED_CATEGORY_LABELS[category]?.[safeLang] || FEED_CATEGORY_LABELS[category]?.en || category;
}

/**
 * Strips any Google redirect links (`google.com/url`), raw HTTP/HTTPS URLs, and `www.` links
 * so headlines and summaries remain concise in-site text with zero outbound redirects.
 */
export function sanitizeNewsHeadline(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/https?:\/\/(?:www\.)?google\.com\/url[^\s)"'>]*/gi, '')
    .replace(/https?:\/\/[^\s)"'>]+/gi, '')
    .replace(/\bwww\.[^\s)"'>]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

const DEFAULT_MULTI_GAME_NEWS: GameNewsItem[] = [
  {
    id: 'seed_gta6_update_01',
    gameId: 'gta6',
    gameName: 'GTA 6',
    category: 'updates',
    headline: {
      ar: 'تحديث جديد للعبة GTA 6 يضيف تحسينات للأداء واستقرار الإطارات في ليونيدا',
      en: 'GTA 6 update brings performance tuning & frame-rate stability across Leonida',
      fr: 'Mise à jour GTA 6 : amélioration des performances et fluidité à Leonida',
      es: 'Actualización de GTA 6 mejora rendimiento y estabilidad en Leonida',
      tr: 'GTA 6 güncellemesi Leonida performansı ve kare hızı kararlılığını artırdı',
      ru: 'Обновление GTA 6 улучшает производительность и стабильность кадров в Леониде',
    },
    summary: {
      ar: 'تحسينات تقنية لرفع ثبات الإطارات وتقليل أوقات التحميل في مناطق ليونيدا الرئيسية.',
      en: 'Technical patch boosting frame pacing and reducing load transitions across Leonida.',
      fr: 'Correctif technique optimisant les FPS et réduisant les temps de chargement.',
      es: 'Parche técnico que optimiza los FPS y reduce tiempos de carga en Leonida.',
      tr: 'Leonida genelinde kare hızı dengesini ve yükleme sürelerini iyileştiren yama.',
      ru: 'Технический патч повышает стабильность FPS и ускоряет загрузки по всей Леониде.',
    },
    updatedAt: '2026-12-10T10:00:00Z',
  },
  {
    id: 'seed_fix_network_02',
    gameId: 'cyberpunk2077',
    gameName: 'Cyberpunk 2077',
    category: 'fixes',
    headline: {
      ar: 'إصلاح عاجل يعالج أعطال الانهيار المفاجئ وتعارض حفظ اللعب في Cyberpunk 2077',
      en: 'Hotfix resolves unexpected crash bugs and save-sync conflicts in Cyberpunk 2077',
      fr: 'Correctif urgent pour les crashs et conflits de sauvegarde dans Cyberpunk 2077',
      es: 'Parche urgente soluciona cierres inesperados y errores de guardado en Cyberpunk 2077',
      tr: 'Cyberpunk 2077 için ani çökme ve kayıt eşitleme hatalarını çözen acil yama yayınlandı',
      ru: 'Хотфикс устраняет внезапные вылеты и сбои синхронизации сохранений в Cyberpunk 2077',
    },
    summary: {
      ar: 'معالجة تسرب الذاكرة بعد الجلسات الطويلة وضمان حفظ التقدم بسلاسة.',
      en: 'Fixes long-session memory spikes and ensures reliable cloud/local save persistence.',
      fr: 'Corrige les fuites mémoire après de longues sessions et sécurise les sauvegardes.',
      es: 'Soluciona fugas de memoria en sesiones largas y asegura el guardado del progreso.',
      tr: 'Uzun oturumlardaki bellek sızıntılarını düzeltir ve kayıt bütünlüğünü korur.',
      ru: 'Устраняет утечки памяти в долгих сессиях и стабилизирует сохранение прогресса.',
    },
    updatedAt: '2026-12-10T09:15:00Z',
  },
  {
    id: 'seed_event_season_03',
    gameId: 'rdr2',
    gameName: 'Red Dead Redemption 2',
    category: 'events',
    headline: {
      ar: 'فعالية شتوية جديدة وتحديات أسبوعية في RDR2 بمكافآت مضاعفة للاعبين',
      en: 'New winter event and weekly bounty challenges go live with double rewards in RDR2',
      fr: 'Événement hivernal et défis hebdomadaires avec récompenses doublées dans RDR2',
      es: 'Nuevo evento invernal y desafíos semanales con recompensas dobles en RDR2',
      tr: 'RDR2 kış etkinliği ve haftalık görevlerde çift ödül dönemi başladı',
      ru: 'Новое зимнее событие и еженедельные испытания с двойными наградами в RDR2',
    },
    summary: {
      ar: 'مهام موسمية محدودة الوقت وتحديات صيد جماعية متاحة طوال الأسبوع.',
      en: 'Limited-time seasonal missions and co-op bounty trails available all week.',
      fr: 'Missions saisonnières à durée limitée et chasses à la prime en coopération.',
      es: 'Misiones de temporada por tiempo limitado y recompensas cooperativas toda la semana.',
      tr: 'Sınırlı süreli sezonluk görevler ve ortak ödül avları hafta boyunca aktif.',
      ru: 'Ограниченные по времени сезонные миссии и совместные задания доступны всю неделю.',
    },
    updatedAt: '2026-12-09T18:30:00Z',
  },
  {
    id: 'seed_general_gaming_04',
    gameId: 'general',
    gameName: 'أخبار الألعاب والمنصات',
    category: 'general',
    headline: {
      ar: 'تحديث تعريفات البطاقات الرسومية يرفع أداء الألعاب المفتوحة ودعم تتبع الأشعة',
      en: 'New GPU driver update boosts open-world FPS and ray-tracing efficiency across PC titles',
      fr: 'Nouveaux pilotes GPU : gains de FPS et ray-tracing optimisé sur PC',
      es: 'Nuevos drivers GPU mejoran FPS en mundos abiertos y eficiencia de ray tracing',
      tr: 'Yeni GPU sürücüsü açık dünya oyunlarında FPS ve ışın izleme verimliliğini artırdı',
      ru: 'Новые драйверы GPU повышают FPS в играх с открытым миром и эффективность трассировки лучей',
    },
    summary: {
      ar: 'تحسينات عامة لثبات الإطارات وتقليل زمن الاستجابة في أحدث ألعاب العالم المفتوح.',
      en: 'General frame-pacing gains and lower input latency across modern open-world PC games.',
      fr: 'Améliorations globales de fluidité et latence réduite sur les titres en monde ouvert.',
      es: 'Mejoras generales de fluidez y menor latencia en títulos modernos de mundo abierto.',
      tr: 'Modern açık dünya oyunlarında daha düşük gecikme ve daha akıcı kare hızı desteği.',
      ru: 'Общее улучшение плавности кадров и снижение задержки ввода в современных играх.',
    },
    updatedAt: '2026-12-09T14:00:00Z',
  },
  {
    id: 'seed_elden_fix_05',
    gameId: 'elden_ring',
    gameName: 'Elden Ring',
    category: 'fixes',
    headline: {
      ar: 'تصحيح توازن ومشاكل الاتصال الجماعي وتوافق الإطارات في Elden Ring',
      en: 'Patch resolves co-op summon disconnects and arena balance glitches in Elden Ring',
      fr: 'Correctif d’équilibrage et résolution des déconnexions coop dans Elden Ring',
      es: 'Parche corrige desconexiones cooperativas y ajustes de equilibrio en Elden Ring',
      tr: 'Elden Ring güncellemesi eşli bağlantı kopmalarını ve denge hatalarını düzeltti',
      ru: 'Патч исправляет обрывы кооператива и балансные ошибки в Elden Ring',
    },
    updatedAt: '2026-12-08T20:00:00Z',
  },
];

function sanitizeHeadlineMap(raw: Partial<MultiGameHeadlineMap> | undefined, fallback = ''): MultiGameHeadlineMap {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const en = sanitizeNewsHeadline(typeof obj.en === 'string' ? obj.en : fallback);
  const ar = sanitizeNewsHeadline(typeof obj.ar === 'string' ? obj.ar : en || fallback);
  const out: MultiGameHeadlineMap = {
    ar: ar || en,
    en: en || ar,
  };
  if (typeof obj.fr === 'string' && obj.fr.trim()) out.fr = sanitizeNewsHeadline(obj.fr);
  if (typeof obj.es === 'string' && obj.es.trim()) out.es = sanitizeNewsHeadline(obj.es);
  if (typeof obj.tr === 'string' && obj.tr.trim()) out.tr = sanitizeNewsHeadline(obj.tr);
  if (typeof obj.ru === 'string' && obj.ru.trim()) out.ru = sanitizeNewsHeadline(obj.ru);
  return out;
}

export function normalizeFeedNewsCategory(raw: unknown): GameNewsCategory {
  if (raw === 'updates' || raw === 'fixes' || raw === 'events' || raw === 'general') {
    return raw;
  }
  if (raw === 'patch' || raw === 'fix' || raw === 'bugfix') return 'fixes';
  if (raw === 'event' || raw === 'events' || raw === 'promo' || raw === 'vehicle_drop') return 'events';
  if (raw === 'guide' || raw === 'secret' || raw === 'secret_found' || raw === 'hardware') return 'general';
  return 'updates';
}

export function normalizeMultiGameNewsItem(
  raw: Partial<GameNewsItem>,
  idx = 0,
): GameNewsItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const headline = sanitizeHeadlineMap(raw.headline);
  if (!headline.en && !headline.ar) return null;

  const summary =
    raw.summary && (raw.summary.en || raw.summary.ar)
      ? sanitizeHeadlineMap(raw.summary)
      : undefined;

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 80)
        : `mgn_${Date.now().toString(36)}_${idx}`,
    ...(typeof raw.gameId === 'string' && raw.gameId.trim()
      ? { gameId: raw.gameId.trim().slice(0, 48) }
      : {}),
    gameName: sanitizeNewsHeadline(String(raw.gameName || raw.gameId || 'Gaming News')).slice(0, 80) || 'Gaming News',
    category: normalizeFeedNewsCategory(raw.category),
    headline,
    ...(summary ? { summary } : {}),
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim().slice(0, 40)
        : new Date().toISOString(),
    ...(raw.aiGenerated ? { aiGenerated: true } : {}),
  };
}

export function getStoredGameNews(): GameNewsItem[] {
  try {
    const storage = getStorageSafe();
    if (!storage) return DEFAULT_MULTI_GAME_NEWS;
    const raw = storage.getItem(MULTI_GAME_NEWS_STORAGE_KEY);
    if (!raw) return DEFAULT_MULTI_GAME_NEWS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MULTI_GAME_NEWS;
    const normalized = parsed
      .map((item, idx) => normalizeMultiGameNewsItem(item as Partial<GameNewsItem>, idx))
      .filter((x): x is GameNewsItem => Boolean(x));
    return normalized.length > 0 ? normalized : DEFAULT_MULTI_GAME_NEWS;
  } catch {
    return DEFAULT_MULTI_GAME_NEWS;
  }
}

export function saveGameNews(items: GameNewsItem[]): void {
  const cleaned = items
    .map((item, idx) => normalizeMultiGameNewsItem(item, idx))
    .filter((x): x is GameNewsItem => Boolean(x))
    .slice(0, 80);

  try {
    const storage = getStorageSafe();
    if (storage) {
      storage.setItem(MULTI_GAME_NEWS_STORAGE_KEY, JSON.stringify(cleaned));
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(MULTI_GAME_NEWS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function mergeIncomingGameNews(incoming: GameNewsItem[]): GameNewsItem[] {
  const existing = getStoredGameNews();
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const merged: GameNewsItem[] = [];

  for (const rawItem of [...incoming, ...existing]) {
    const item = normalizeMultiGameNewsItem(rawItem);
    if (!item) continue;
    const enKey = item.headline.en.toLowerCase();
    const arKey = item.headline.ar.toLowerCase();
    if (seenIds.has(item.id) || (enKey && seenTitles.has(enKey)) || (arKey && seenTitles.has(arKey))) {
      continue;
    }
    seenIds.add(item.id);
    if (enKey) seenTitles.add(enKey);
    if (arKey) seenTitles.add(arKey);
    merged.push(item);
  }

  merged.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const capped = merged.slice(0, 80);
  saveGameNews(capped);
  return capped;
}

export function filterGameNews(
  items: GameNewsItem[],
  category: GameNewsCategory | 'all',
  searchGame?: string,
): GameNewsItem[] {
  const query = (searchGame || '').trim().toLowerCase();
  return items.filter((item) => {
    if (item.gameId === 'arma_reforger') return false;
    if (category !== 'all' && item.category !== category) return false;
    if (!query) return true;
    const haystacks = [
      item.gameName,
      item.gameId || '',
      item.headline.ar,
      item.headline.en,
      item.headline.fr || '',
      item.headline.es || '',
      item.headline.tr || '',
      item.headline.ru || '',
    ];
    return haystacks.some((h) => h.toLowerCase().includes(query));
  });
}

const FIX_KEYWORD_RE =
  /\b(fix|fixed|fixes|patch|hotfix|bug|bugs|crash|crashes|glitch|glitches|exploit|stability|fps|performance)\b|إصلاح|عطل|أعطال|ثغرة|أداء|استقرار|تشنج|انهيار/i;

export function mapPlatformNewsCategoryToFeed(
  cat: NewsCategory,
  titleOrSummary = '',
  explicitFeedCategory?: GameNewsCategory,
): GameNewsCategory {
  if (explicitFeedCategory) return normalizeFeedNewsCategory(explicitFeedCategory);
  if (FIX_KEYWORD_RE.test(titleOrSummary)) return 'fixes';
  if (cat === 'event' || cat === 'promo') return 'events';
  if (cat === 'guide' || cat === 'secret') return 'general';
  return 'updates';
}

export function mapFeedCategoryToPlatformNewsCategory(cat: GameNewsCategory): NewsCategory {
  if (cat === 'events') return 'event';
  if (cat === 'general') return 'guide';
  return 'update';
}

export function platformNewsToFeedItems(
  items: PlatformGameNewsItem[],
  games: GameDefinition[] = [],
  locale: PlatformLocale = 'ar',
): GameNewsItem[] {
  const gameById = new Map(games.map((g) => [g.id, g]));
  const isArabic = locale === 'ar';

  return items
    .filter((item) => item && item.gameId !== 'arma_reforger')
    .map((item, idx) => {
      const game = gameById.get(item.gameId);
      const gameName = game
        ? isArabic
          ? game.nameAr || game.name
          : game.shortName || game.name
        : item.gameId === 'general'
          ? isArabic
            ? 'أخبار الألعاب والمنصات'
            : 'General Gaming'
          : item.gameId;

      const combinedText = `${item.title?.en || ''} ${item.title?.ar || ''} ${item.summary?.en || ''}`;
      return normalizeMultiGameNewsItem(
        {
          id: item.id,
          gameId: item.gameId,
          gameName,
          category: mapPlatformNewsCategoryToFeed(item.category, combinedText, item.feedCategory),
          headline: {
            ar: item.title?.ar || item.title?.en || '',
            en: item.title?.en || item.title?.ar || '',
            ...(item.title?.fr ? { fr: item.title.fr } : {}),
            ...(item.title?.es ? { es: item.title.es } : {}),
            ...(item.title?.tr ? { tr: item.title.tr } : {}),
            ...(item.title?.ru ? { ru: item.title.ru } : {}),
          },
          summary: {
            ar: item.summary?.ar || item.summary?.en || '',
            en: item.summary?.en || item.summary?.ar || '',
            ...(item.summary?.fr ? { fr: item.summary.fr } : {}),
            ...(item.summary?.es ? { es: item.summary.es } : {}),
            ...(item.summary?.tr ? { tr: item.summary.tr } : {}),
            ...(item.summary?.ru ? { ru: item.summary.ru } : {}),
          },
          updatedAt: item.publishedAt || new Date().toISOString(),
          aiGenerated: item.aiGenerated,
        },
        idx,
      );
    })
    .filter((x): x is GameNewsItem => Boolean(x));
}
