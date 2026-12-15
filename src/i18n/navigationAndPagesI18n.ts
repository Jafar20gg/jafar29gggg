import type { PlatformLocale } from '../types';

export interface LuxuryPagesUiCopy {
  brandName: string;
  navHome: string;
  navMaps: string;
  navSecrets: string;
  navNews: string;
  navSettings: string;
  navOwner: string;
  navQuickSearch: string;
  homeViewAllNews: string;
  homeFeaturedBadge: string;
  homeExploreNow: string;
  homeGamesTitle: string;
  homeGamesSubtitle: string;
  homeLatestNewsTitle: string;
  homePrivacy: string;
  homeTerms: string;
  mapFiltersBtn: string;
  mapLayersBtn: string;
  mapBackBtn: string;
  mapStyleTitle: string;
  mapStyleNormal: string;
  mapStyleNight: string;
  mapStyleSatellite: string;
  mapApplyFilters: string;
  mapResetFilters: string;
  mapRegionsLabel: string;
  mapCategoriesLabel: string;
  mapAllRegions: string;
  mapViewDetailsBtn: string;
  mapMarkFoundBtn: string;
  mapMarkedFoundBtn: string;
  mapStepsTitle: string;
  secretsWhatIsPlace: string;
  secretsWhatInside: string;
  secretsAccessSteps: string;
  secretsAllGames: string;
  secretsAllRegions: string;
  secretsCopyLink: string;
  secretsViewMap: string;
  newsBackToFeed: string;
  newsReadFull: string;
  newsCommentsTitle: string;
  newsCommentsPlaceholder: string;
  newsCommentsSend: string;
  newsCommentsEmpty: string;
  settingsPageTitle: string;
  settingsPageSubtitle: string;
  settingsLanguageLabel: string;
  settingsDefaultStyleLabel: string;
  settingsProgressLabel: string;
  settingsProgressDesc: string;
  settingsResetProgressBtn: string;
  settingsCacheLabel: string;
  settingsCacheDesc: string;
  settingsClearCacheBtn: string;
  settingsCacheCleared: string;
  settingsAlertsLabel: string;
  settingsAlertsDesc: string;
  settingsLegalTitle: string;
}

const DICTIONARY: Record<PlatformLocale, LuxuryPagesUiCopy> = {
  ar: {
    brandName: 'أطلس الألعاب',
    navHome: 'الرئيسية',
    navMaps: 'الخرائط',
    navSecrets: 'الأسرار',
    navNews: 'الأخبار',
    navSettings: 'الإعدادات',
    navOwner: 'غرفة المالك',
    navQuickSearch: 'بحث سريع',
    homeViewAllNews: 'عرض الكل',
    homeFeaturedBadge: 'لعبة مميزة',
    homeExploreNow: 'افتح الخريطة التفاعلية',
    homeGamesTitle: 'موسوعة الخرائط التفاعلية',
    homeGamesSubtitle: 'اختر لعبتك للدخول الفوري إلى الخريطة، الأسرار، أو حاسبة المدفعية المعزولة',
    homeLatestNewsTitle: 'أحدث الأخبار والتحديثات',
    homePrivacy: 'سياسة الخصوصية',
    homeTerms: 'الشروط العامة',
    mapFiltersBtn: 'الفلاتر',
    mapLayersBtn: 'الطبقات',
    mapBackBtn: 'رجوع',
    mapStyleTitle: 'نمط عرض الخريطة',
    mapStyleNormal: 'طبيعي',
    mapStyleNight: 'تكتيكي ليلي',
    mapStyleSatellite: 'قمر صناعي 3D',
    mapApplyFilters: 'تطبيق وعرض النتائج',
    mapResetFilters: 'إعادة ضبط',
    mapRegionsLabel: 'المناطق والأحياء',
    mapCategoriesLabel: 'الفئات والعناصر',
    mapAllRegions: 'كل المناطق',
    mapViewDetailsBtn: 'عرض التفاصيل',
    mapMarkFoundBtn: 'تم العثور عليه',
    mapMarkedFoundBtn: 'تم الاكتشاف ✓',
    mapStepsTitle: 'خطوات الوصول',
    secretsWhatIsPlace: 'ما هذا المكان؟',
    secretsWhatInside: 'ماذا ستجد فيه؟',
    secretsAccessSteps: 'خطوات الوصول المرقّمة',
    secretsAllGames: 'كل الألعاب',
    secretsAllRegions: 'كل المناطق',
    secretsCopyLink: 'نسخ رابط الموقع',
    secretsViewMap: 'عرض على الخريطة',
    newsBackToFeed: 'العودة إلى مجلة الأخبار',
    newsReadFull: 'قراءة المقال والتعليقات',
    newsCommentsTitle: 'تعليقات المجتمع',
    newsCommentsPlaceholder: 'أضف تعليقك أو تجربتك حول هذا التحديث...',
    newsCommentsSend: 'نشر التعليق',
    newsCommentsEmpty: 'لا توجد تعليقات بعد. كن أول من يشارك رأيه.',
    settingsPageTitle: 'إعدادات الزائر والتفضيلات',
    settingsPageSubtitle: 'تحكّم في اللغة، نمط الخريطة الافتراضي، التقدم المحفوظ، والذاكرة المؤقتة',
    settingsLanguageLabel: 'لغة الواجهة والدليل',
    settingsDefaultStyleLabel: 'النمط الافتراضي للخرائط',
    settingsProgressLabel: 'تقدمك المحفوظ في الاستكشاف',
    settingsProgressDesc: 'المواقع والأسرار التي قمت بتحديدها كمكتشفة على هذا الجهاز',
    settingsResetProgressBtn: 'تصفير سجل المكتشفات',
    settingsCacheLabel: 'ذاكرة الخرائط المؤقتة',
    settingsCacheDesc: 'امسح الملفات المخزنة مؤقتاً لتحديث البيانات فوراً بدون التأثير على أرما ريفورجر',
    settingsClearCacheBtn: 'مسح الذاكرة المؤقتة',
    settingsCacheCleared: 'تم مسح الذاكرة المؤقتة بنجاح.',
    settingsAlertsLabel: 'تنبيهات التحديثات والأخبار',
    settingsAlertsDesc: 'إظهار إشعارات خفيفة عند إضافة أسرار أو أخبار جديدة للألعاب',
    settingsLegalTitle: 'الوثائق القانونية والخصوصية',
  },
  en: {
    brandName: 'Atlas Maps',
    navHome: 'Home',
    navMaps: 'Maps',
    navSecrets: 'Secrets',
    navNews: 'News',
    navSettings: 'Settings',
    navOwner: 'Owner Room',
    navQuickSearch: 'Quick Search',
    homeViewAllNews: 'View All',
    homeFeaturedBadge: 'Featured Game',
    homeExploreNow: 'Open Interactive Map',
    homeGamesTitle: 'Interactive Game Atlases',
    homeGamesSubtitle: 'Select any title to jump directly to its map, secrets directory, or isolated artillery FCS',
    homeLatestNewsTitle: 'Latest News & Updates',
    homePrivacy: 'Privacy Policy',
    homeTerms: 'Terms of Service',
    mapFiltersBtn: 'Filters',
    mapLayersBtn: 'Layers',
    mapBackBtn: 'Back',
    mapStyleTitle: 'Map Rendering Style',
    mapStyleNormal: 'Standard',
    mapStyleNight: 'Tactical Night',
    mapStyleSatellite: '3D Satellite',
    mapApplyFilters: 'Apply Filters',
    mapResetFilters: 'Reset',
    mapRegionsLabel: 'Districts & Regions',
    mapCategoriesLabel: 'Categories',
    mapAllRegions: 'All Regions',
    mapViewDetailsBtn: 'View Details',
    mapMarkFoundBtn: 'Mark Found',
    mapMarkedFoundBtn: 'Discovered ✓',
    mapStepsTitle: 'Access Steps',
    secretsWhatIsPlace: 'What is this location?',
    secretsWhatInside: 'What will you find here?',
    secretsAccessSteps: 'Numbered Access Steps',
    secretsAllGames: 'All Games',
    secretsAllRegions: 'All Regions',
    secretsCopyLink: 'Copy Location Link',
    secretsViewMap: 'View on Map',
    newsBackToFeed: 'Back to News Magazine',
    newsReadFull: 'Read Full Article',
    newsCommentsTitle: 'Community Comments',
    newsCommentsPlaceholder: 'Share your tip or feedback on this update...',
    newsCommentsSend: 'Post Comment',
    newsCommentsEmpty: 'No comments yet. Be the first to share!',
    settingsPageTitle: 'Visitor Preferences',
    settingsPageSubtitle: 'Customize interface language, default map mode, saved progress, and browser cache',
    settingsLanguageLabel: 'Interface Language',
    settingsDefaultStyleLabel: 'Default Map Style',
    settingsProgressLabel: 'Saved Discovery Progress',
    settingsProgressDesc: 'Secrets and landmarks marked as discovered on this device',
    settingsResetProgressBtn: 'Reset Progress',
    settingsCacheLabel: 'Map Cache Storage',
    settingsCacheDesc: 'Clear cached map tiles and metadata without affecting Arma Reforger FCS storage',
    settingsClearCacheBtn: 'Clear Map Cache',
    settingsCacheCleared: 'Map cache cleared successfully.',
    settingsAlertsLabel: 'Game Update Alerts',
    settingsAlertsDesc: 'Show subtle notifications when fresh secrets or game patches arrive',
    settingsLegalTitle: 'Legal & Privacy',
  },
  fr: {
    brandName: 'Atlas Jeux',
    navHome: 'Accueil',
    navMaps: 'Cartes',
    navSecrets: 'Secrets',
    navNews: 'Actualités',
    navSettings: 'Paramètres',
    navOwner: 'Espace Propriétaire',
    navQuickSearch: 'Recherche',
    homeViewAllNews: 'Tout voir',
    homeFeaturedBadge: 'À la une',
    homeExploreNow: 'Ouvrir la carte',
    homeGamesTitle: 'Atlas Interactifs',
    homeGamesSubtitle: 'Choisissez un jeu pour explorer la carte, les secrets ou le système Arma FCS',
    homeLatestNewsTitle: 'Dernières Actualités',
    homePrivacy: 'Confidentialité',
    homeTerms: 'Conditions',
    mapFiltersBtn: 'Filtres',
    mapLayersBtn: 'Couches',
    mapBackBtn: 'Retour',
    mapStyleTitle: 'Style de carte',
    mapStyleNormal: 'Standard',
    mapStyleNight: 'Tactique Nuit',
    mapStyleSatellite: 'Satellite 3D',
    mapApplyFilters: 'Appliquer',
    mapResetFilters: 'Réinitialiser',
    mapRegionsLabel: 'Régions & Quartiers',
    mapCategoriesLabel: 'Catégories',
    mapAllRegions: 'Toutes les régions',
    mapViewDetailsBtn: 'Voir les détails',
    mapMarkFoundBtn: 'Marquer trouvé',
    mapMarkedFoundBtn: 'Découvert ✓',
    mapStepsTitle: 'Étapes d’accès',
    secretsWhatIsPlace: 'Quel est cet endroit ?',
    secretsWhatInside: 'Qu’y trouverez-vous ?',
    secretsAccessSteps: 'Étapes numérotées',
    secretsAllGames: 'Tous les jeux',
    secretsAllRegions: 'Toutes régions',
    secretsCopyLink: 'Copier le lien',
    secretsViewMap: 'Voir sur la carte',
    newsBackToFeed: 'Retour aux actualités',
    newsReadFull: 'Lire l’article',
    newsCommentsTitle: 'Commentaires',
    newsCommentsPlaceholder: 'Ajoutez votre commentaire...',
    newsCommentsSend: 'Publier',
    newsCommentsEmpty: 'Aucun commentaire pour le moment.',
    settingsPageTitle: 'Paramètres Visiteur',
    settingsPageSubtitle: 'Langue, style de carte par défaut, progression et mémoire cache',
    settingsLanguageLabel: 'Langue',
    settingsDefaultStyleLabel: 'Style par défaut',
    settingsProgressLabel: 'Progression enregistrée',
    settingsProgressDesc: 'Lieux et secrets marqués comme découverts sur cet appareil',
    settingsResetProgressBtn: 'Réinitialiser',
    settingsCacheLabel: 'Cache des cartes',
    settingsCacheDesc: 'Vider les données temporaires sans toucher au stockage Arma FCS',
    settingsClearCacheBtn: 'Vider le cache',
    settingsCacheCleared: 'Cache vidé avec succès.',
    settingsAlertsLabel: 'Alertes de mise à jour',
    settingsAlertsDesc: 'Afficher les notifications pour les nouveaux secrets et correctifs',
    settingsLegalTitle: 'Mentions légales',
  },
  es: {
    brandName: 'Atlas Juegos',
    navHome: 'Inicio',
    navMaps: 'Mapas',
    navSecrets: 'Secretos',
    navNews: 'Noticias',
    navSettings: 'Ajustes',
    navOwner: 'Panel Propietario',
    navQuickSearch: 'Buscar',
    homeViewAllNews: 'Ver todo',
    homeFeaturedBadge: 'Destacado',
    homeExploreNow: 'Abrir mapa interactivo',
    homeGamesTitle: 'Atlas Interactivos',
    homeGamesSubtitle: 'Elige un juego para abrir su mapa, guía de secretos o calculadora Arma FCS',
    homeLatestNewsTitle: 'Últimas Noticias',
    homePrivacy: 'Privacidad',
    homeTerms: 'Términos',
    mapFiltersBtn: 'Filtros',
    mapLayersBtn: 'Capas',
    mapBackBtn: 'Volver',
    mapStyleTitle: 'Estilo del mapa',
    mapStyleNormal: 'Estándar',
    mapStyleNight: 'Táctico Nocturno',
    mapStyleSatellite: 'Satélite 3D',
    mapApplyFilters: 'Aplicar filtros',
    mapResetFilters: 'Restablecer',
    mapRegionsLabel: 'Regiones y Zonas',
    mapCategoriesLabel: 'Categorías',
    mapAllRegions: 'Todas las regiones',
    mapViewDetailsBtn: 'Ver detalles',
    mapMarkFoundBtn: 'Marcar hallado',
    mapMarkedFoundBtn: 'Descubierto ✓',
    mapStepsTitle: 'Pasos de acceso',
    secretsWhatIsPlace: '¿Qué es este lugar?',
    secretsWhatInside: '¿Qué encontrarás aquí?',
    secretsAccessSteps: 'Pasos numerados',
    secretsAllGames: 'Todos los juegos',
    secretsAllRegions: 'Todas las zonas',
    secretsCopyLink: 'Copiar enlace',
    secretsViewMap: 'Ver en mapa',
    newsBackToFeed: 'Volver a noticias',
    newsReadFull: 'Leer artículo completo',
    newsCommentsTitle: 'Comentarios de la comunidad',
    newsCommentsPlaceholder: 'Escribe tu comentario...',
    newsCommentsSend: 'Publicar',
    newsCommentsEmpty: 'Aún no hay comentarios.',
    settingsPageTitle: 'Preferencias del Visitante',
    settingsPageSubtitle: 'Idioma, estilo de mapa predeterminado, progreso y caché',
    settingsLanguageLabel: 'Idioma',
    settingsDefaultStyleLabel: 'Estilo predeterminado',
    settingsProgressLabel: 'Progreso guardado',
    settingsProgressDesc: 'Secretos y ubicaciones descubiertas en este dispositivo',
    settingsResetProgressBtn: 'Reiniciar progreso',
    settingsCacheLabel: 'Memoria caché',
    settingsCacheDesc: 'Limpiar datos temporales sin afectar el almacenamiento de Arma FCS',
    settingsClearCacheBtn: 'Limpiar caché',
    settingsCacheCleared: 'Caché limpiada correctamente.',
    settingsAlertsLabel: 'Alertas de novedades',
    settingsAlertsDesc: 'Avisos sutiles cuando haya nuevos secretos o parches',
    settingsLegalTitle: 'Legal y Privacidad',
  },
  tr: {
    brandName: 'Atlas Harita',
    navHome: 'Ana Sayfa',
    navMaps: 'Haritalar',
    navSecrets: 'Sırlar',
    navNews: 'Haberler',
    navSettings: 'Ayarlar',
    navOwner: 'Yönetici Odası',
    navQuickSearch: 'Hızlı Ara',
    homeViewAllNews: 'Tümünü Gör',
    homeFeaturedBadge: 'Öne Çıkan',
    homeExploreNow: 'Haritayı Aç',
    homeGamesTitle: 'Etkileşimli Oyun Atlası',
    homeGamesSubtitle: 'Harita, gizli konum rehberi veya izole Arma FCS için bir oyun seçin',
    homeLatestNewsTitle: 'Son Haberler ve Güncellemeler',
    homePrivacy: 'Gizlilik',
    homeTerms: 'Şartlar',
    mapFiltersBtn: 'Filtreler',
    mapLayersBtn: 'Katmanlar',
    mapBackBtn: 'Geri',
    mapStyleTitle: 'Harita Stili',
    mapStyleNormal: 'Standart',
    mapStyleNight: 'Taktik Gece',
    mapStyleSatellite: '3D Uydu',
    mapApplyFilters: 'Filtreleri Uygula',
    mapResetFilters: 'Sıfırla',
    mapRegionsLabel: 'Bölgeler',
    mapCategoriesLabel: 'Kategoriler',
    mapAllRegions: 'Tüm Bölgeler',
    mapViewDetailsBtn: 'Detayları Gör',
    mapMarkFoundBtn: 'Bulundu İşaretle',
    mapMarkedFoundBtn: 'Bulundu ✓',
    mapStepsTitle: 'Erişim Adımları',
    secretsWhatIsPlace: 'Burası neresi?',
    secretsWhatInside: 'İçeride ne bulacaksınız?',
    secretsAccessSteps: 'Numaralı Erişim Adımları',
    secretsAllGames: 'Tüm Oyunlar',
    secretsAllRegions: 'Tüm Bölgeler',
    secretsCopyLink: 'Konum Bağlantısını Kopyala',
    secretsViewMap: 'Haritada Gör',
    newsBackToFeed: 'Haberlere Dön',
    newsReadFull: 'Makaleyi Oku',
    newsCommentsTitle: 'Topluluk Yorumları',
    newsCommentsPlaceholder: 'Bu güncelleme hakkında yorumunuzu yazın...',
    newsCommentsSend: 'Yorum Gönder',
    newsCommentsEmpty: 'Henüz yorum yok.',
    settingsPageTitle: 'Ziyaretçi Ayarları',
    settingsPageSubtitle: 'Dil, varsayılan harita stili, kayıtlı ilerleme ve önbellek yönetimi',
    settingsLanguageLabel: 'Arayüz Dili',
    settingsDefaultStyleLabel: 'Varsayılan Harita Stili',
    settingsProgressLabel: 'Kayıtlı Keşif İlerlemesi',
    settingsProgressDesc: 'Bu cihazda keşfedildi olarak işaretlenen gizli noktalar',
    settingsResetProgressBtn: 'İlerlemeyi Sıfırla',
    settingsCacheLabel: 'Harita Önbelleği',
    settingsCacheDesc: 'Arma Reforger FCS verilerine dokunmadan geçici önbelleği temizle',
    settingsClearCacheBtn: 'Önbelleği Temizle',
    settingsCacheCleared: 'Önbellek başarıyla temizlendi.',
    settingsAlertsLabel: 'Oyun Güncelleme Bildirimleri',
    settingsAlertsDesc: 'Yeni sırlar veya güncellemeler eklendiğinde hafif bildirim göster',
    settingsLegalTitle: 'Gizlilik ve Kurallar',
  },
};

export function getLuxuryPagesCopy(locale: PlatformLocale): LuxuryPagesUiCopy {
  return DICTIONARY[locale] || DICTIONARY.ar;
}
