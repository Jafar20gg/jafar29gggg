import type { EarthStudioSource, GameEntry, NewsArticle, TacticalPin } from '../types';

export const ASSET_IMAGES = {
  heroCitadel: './assets/images/hero_obsidian_citadel_1797421986533.jpg',
  aetheriumKnight: './assets/images/game_aetherium_knight_1797421985029.jpg',
  rdr2Frontier: './assets/images/rdr2_frontier_vista_1797587614673.jpg',
  aetheriaCitadel: './assets/images/aetheria_basalt_citadel_1797587614076.jpg',
  chronosFleet: './assets/images/game_chronos_fleet_1797421986763.jpg',
  leonidaCoast: './assets/images/game_leonida_coast_1797421988556.jpg',
  tournamentArena: './assets/images/news_tournament_arena_1797421986713.jpg',
  relicVault: './assets/images/news_relic_vault_1797421987505.jpg',
  gta6Map: './assets/maps/gta6_leonida_map.jpg',
  gta6Topo: './assets/maps/gta6_leonida_topo.svg',
  rdr2Map: './assets/maps/rdr2_frontier_map.jpg',
  rdr2Topo: './assets/maps/rdr2_world_topo.svg',
  citadelMap: './assets/maps/citadel_bastion_map.jpg',
  citadelTopo: './assets/maps/ac_world_topo.svg',
  losSantosMap: './assets/maps/gtav_los_santos.svg',
  nightCityMap: './assets/maps/cyberpunk_night_city.svg',
  starfieldMap: './assets/maps/starfield_systems.svg',
} as const;

export function getCategoryPreviewImage(category: string): string {
  switch (category) {
    case 'car':
      return './assets/items/item_rare_vehicle.jpg';
    case 'treasure':
      return './assets/items/item_treasure_vault.jpg';
    case 'gold':
      return ASSET_IMAGES.relicVault;
    case 'bank':
      return './assets/items/item_secret_bunker.jpg';
    case 'wildlife':
      return './assets/items/item_frontier_mount.jpg';
    case 'landmark':
    default:
      return ASSET_IMAGES.leonidaCoast;
  }
}

export const STARTER_GAMES: GameEntry[] = [
  {
    id: 'gta6_leonida',
    title: {
      ar: 'GTA 6 — ولاية ليونيدا وفايس سيتي',
      en: 'GTA VI — Leonida & Vice City',
    },
    subtitle: {
      ar: 'خريطة تفاعلية كاملة: فايس سيتي، الميناء، الجزر، المطار، والمستنقعات',
      en: 'Custom Leonida Open-World Atlas: Vice City, Port, Keys & Airport',
    },
    genre: 'open_world',
    genreLabel: { ar: 'عالم مفتوح', en: 'Open World' },
    heroImage: ASSET_IMAGES.leonidaCoast,
    gallery: [
      ASSET_IMAGES.leonidaCoast,
      ASSET_IMAGES.gta6Map,
      ASSET_IMAGES.relicVault,
    ],
    overview: {
      ar: 'خريطة عالم تفاعلية مخصصة بالكامل لولاية ليونيدا وفايس سيتي. استكشف السيارات النادرة، خزائن البنوك، سبائك الميناء، كنوز جزر المفاتيح، وحيوانات غراس ريفرز الأسطورية عبر 238 من أبرز المواقع و10,324 موقعاً مصنفاً.',
      en: 'Dedicated interactive world atlas for Leonida and Vice City. Track rare supercars, Port Vice bullion, Leonida Keys sunken relics, Vice Airport vaults, and legendary Grassrivers wildlife across 238 highlighted secrets and 10,324 total locations.',
    },
    keyFeatures: {
      ar: [
        'شبكة إحداثيات عالم ليونيدا التفاعلية (X / Y) لفايس سيتي والجزر والمستنقعات',
        '238 من أبرز المواقع السرية و10,324 نقطة مصنفة في الخريطة الحية مع الوضع الليلي والنهاري',
        'دعم استيراد ملفات JSON و PMTiles ورفع صور خرائط مخصصة',
        'توقيت الظهور، مسار الوصول المخفي، وحفظ التقدم محلياً',
      ],
      en: [
        'Dedicated Leonida & Vice City game-world coordinate grid (X / Y)',
        '238 highlighted secrets & 10,324 live map locations with Day/Night modes',
        'Supports custom game map images, XYZ tiles, JSON & PMTiles',
        'Full spawn windows, hidden entry routes, and local progress tracking',
      ],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Intel Core i5-12400 / Ryzen 5 5600X',
        ram: '16 GB',
        gpu: 'RTX 3060 12GB / RX 6700 XT',
        storage: '150 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Intel Core i7-14700K / Ryzen 7 7800X3D',
        ram: '32 GB',
        gpu: 'RTX 4080 / RX 7900 XTX',
        storage: '150 GB NVMe SSD',
      },
    },
    communityPulse: {
      activeExplorers: '48,920',
      mappedPins: 238,
      totalLocations: 10324,
      latestPatch: '1.0.4',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'ولاية ليونيدا — فايس سيتي', en: 'State of Leonida — Vice City' },
      satelliteImage: ASSET_IMAGES.gta6Map,
      topoImage: ASSET_IMAGES.gta6Topo,
      sectors: [
        { label: { ar: 'فايس سيتي — أوشن درايف', en: 'Vice City — Ocean Drive' }, lat: 605, lng: 830, radius: 135, kind: 'district' },
        { label: { ar: 'الميناء التجاري (Port Vice)', en: 'Port Vice Seaport' }, lat: 405, lng: 605, radius: 95, kind: 'district' },
        { label: { ar: 'المطار الشمالي والمدرج', en: 'Vice Intl Airport' }, lat: 300, lng: 345, radius: 105, kind: 'district' },
        { label: { ar: 'الجزر الجنوبية (Leonida Keys)', en: 'Southern Leonida Keys' }, lat: 135, lng: 635, radius: 140, kind: 'island' },
        { label: { ar: 'المستنقعات الغربية (Grassrivers)', en: 'Western Grassrivers Swamps' }, lat: 625, lng: 195, radius: 145, kind: 'district' },
        { label: { ar: 'بحيرة ليونيدا الشمالية', en: 'Lake Leonida North' }, lat: 845, lng: 540, radius: 115, kind: 'district' },
        { label: { ar: 'طريق ليونيدا السريع (Route I-97)', en: 'Leonida Coastal Expressway' }, lat: 465, lng: 745, kind: 'highway' },
        { label: { ar: 'جسر الجزر السبعة البحري', en: 'Seven-Mile Keys Causeway' }, lat: 165, lng: 750, kind: 'highway' },
      ],
    },
    featured: true,
  },
  {
    id: 'rdr2_frontier',
    title: {
      ar: 'Red Dead 2 — أطلس الحدود الغربية',
      en: 'Red Dead Redemption 2 — Frontier Atlas',
    },
    subtitle: {
      ar: 'خريطة البراري والجبال، كنوز السكك الحديدية، والحيوانات الأسطورية',
      en: 'Wilderness Contours, Gold Trains, Riverboat Vaults & Legendary Fauna',
    },
    genre: 'rpg',
    genreLabel: { ar: 'مغامرات وعالم مفتوح', en: 'Frontier RPG' },
    heroImage: ASSET_IMAGES.rdr2Frontier,
    gallery: [
      ASSET_IMAGES.rdr2Frontier,
      ASSET_IMAGES.rdr2Map,
      ASSET_IMAGES.relicVault,
    ],
    overview: {
      ar: 'أطلس تفاعلي للحدود الغربية يعرض مسارات السكك الحديدية، سبائك الذهب المدفونة في المناجم، ومواطن الخيول والحيوانات الأسطورية في القمم الثلجية.',
      en: 'Interactive western frontier cartography charting railway loops, buried mine bullion, riverboat bank vaults, and legendary snow-peak wildlife.',
    },
    keyFeatures: {
      ar: [
        'خريطة حدود غربية كلاسيكية بنظام إحداثيات الخريطة التفاعلية',
        'توثيق كامل لمواطن الصيد النادر والكنوز الأثرية',
        'مؤشرات نهارية وليلية مع شروحات الوصول المفصلة',
        'توافق تام مع الحاسوب والهاتف المحمول',
      ],
      en: [
        'Hand-inked frontier cartography on a custom interactive grid',
        'Verified legendary hunting grounds and treasure maps',
        'Day/Night spawn schedules with step-by-step access routes',
        'Desktop tactical dossiers & mobile bottom sheet inspection',
      ],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Intel Core i5-8600K / Ryzen 5 2600',
        ram: '12 GB',
        gpu: 'GTX 1060 6GB / RX 580',
        storage: '120 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Intel Core i7-10700K / Ryzen 7 3700X',
        ram: '16 GB',
        gpu: 'RTX 3070 / RX 6800',
        storage: '120 GB NVMe SSD',
      },
    },
    communityPulse: {
      activeExplorers: '31,450',
      mappedPins: 168,
      latestPatch: '1.32',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'وادي الحدود والمرفأ الشرقي', en: 'Frontier Basin & River Harbor' },
      satelliteImage: ASSET_IMAGES.rdr2Map,
      topoImage: ASSET_IMAGES.rdr2Topo,
      sectors: [
        { label: { ar: 'القمم الثلجية الشمالية', en: 'Northern Grizzlies Peaks' }, lat: 850, lng: 495 },
        { label: { ar: 'منجم وحلقة السكة', en: 'Quarry & Rail Loop' }, lat: 535, lng: 420 },
        { label: { ar: 'مرفأ البواخر النهري', en: 'Blackwater Harbor' }, lat: 230, lng: 810 },
        { label: { ar: 'مضيق النهر الغربي', en: 'West Canyon Gorge' }, lat: 610, lng: 185 },
      ],
    },
    featured: true,
  },
  {
    id: 'aetheria_chronicles',
    title: {
      ar: 'حصن إيثيريا — أرخبيل البازلت',
      en: 'Aetheria Chronicles — Obsidian Citadel',
    },
    subtitle: {
      ar: 'ملحمة استكشاف الحصون السرية وخزائن الذهب الملكية',
      en: 'Basalt Fortress Isles, Submerged Vaults & Ancient Relics',
    },
    genre: 'survival',
    genreLabel: { ar: 'تقمص أدوار وبقاء', en: 'Citadel RPG' },
    heroImage: ASSET_IMAGES.aetheriaCitadel,
    gallery: [
      ASSET_IMAGES.aetheriaCitadel,
      ASSET_IMAGES.citadelMap,
      ASSET_IMAGES.relicVault,
    ],
    overview: {
      ar: 'جزيرة بركانية محصنة تضم قلعة أوبسيديان المركزية وموانئ التجارة والجسور الحجرية مع عشرات الخزائن المخفية.',
      en: 'Fortified volcanic archipelago featuring the Obsidian Keep, harbor docks, twin stone bridges, and hidden treasury vaults.',
    },
    keyFeatures: {
      ar: [
        'خريطة جزيرة الحصن والجسور الأثرية الكاملة',
        'تتبع الصناديق الأثرية وسبائك الذهب المخفية',
        'وضع التخطيط التكتيكي وتحديد المسارات',
        'تحديثات مستمرة من استوديو المالك',
      ],
      en: [
        'Complete volcanic citadel island & coastal reef cartography',
        'Tracked relic chests, mint vaults, and gold reserves',
        'Route plotting with direct on-map callout labels',
        'Continuously curated inside Owner Studio',
      ],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Intel Core i5-10400 / Ryzen 5 3600',
        ram: '16 GB',
        gpu: 'RTX 2060 / RX 5600 XT',
        storage: '65 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Intel Core i7-12700K / Ryzen 7 5800X',
        ram: '32 GB',
        gpu: 'RTX 3080 / RX 6800 XT',
        storage: '65 GB NVMe SSD',
      },
    },
    communityPulse: {
      activeExplorers: '14,820',
      mappedPins: 128,
      latestPatch: '2.4.1',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'جزيرة الحصن المركزي', en: 'Obsidian Bastion Island' },
      satelliteImage: ASSET_IMAGES.citadelMap,
      topoImage: ASSET_IMAGES.citadelTopo,
      sectors: [
        { label: { ar: 'القلعة المركزية', en: 'Central Obsidian Keep' }, lat: 520, lng: 475 },
        { label: { ar: 'الحافة البركانية', en: 'Volcanic Ridge' }, lat: 745, lng: 495 },
        { label: { ar: 'أرصفة الميناء الشرقي', en: 'Harbor Docks' }, lat: 375, lng: 660 },
        { label: { ar: 'قلعة غريمهولد', en: 'Grimhold Outpost' }, lat: 300, lng: 845 },
      ],
    },
    featured: true,
  },
  {
    id: 'chronos_horizon',
    title: {
      ar: 'أفق كرونوس — قطاع النجوم',
      en: 'Chronos Horizon — Orbital Sector',
    },
    subtitle: {
      ar: 'استراتيجية أساطيل مدارية ومسارات الموارد النادرة',
      en: 'Orbital Fleet Grand Strategy & Resource Beacons',
    },
    genre: 'strategy',
    genreLabel: { ar: 'استراتيجية', en: 'Strategy' },
    heroImage: ASSET_IMAGES.chronosFleet,
    gallery: [
      ASSET_IMAGES.chronosFleet,
      ASSET_IMAGES.starfieldMap,
      ASSET_IMAGES.tournamentArena,
    ],
    overview: {
      ar: 'خريطة فضائية لقطاعات الأساطيل، محطات الإمداد الذهبية، وممرات القفز المداري بين الكويكبات.',
      en: 'Tactical deep-space grid charting orbital dreadnought routes, bullion convoys, and relay beacons.',
    },
    keyFeatures: {
      ar: ['شبكة قطاعات مدارية مخصصة', 'تتبع شحنات الذهب والمركبات الثقيلة', 'قراءة إحداثيات X/Y دقيقة'],
      en: ['Custom orbital sector grid', 'Gold cargo & rover spawn tracking', 'Precision X/Y telemetry'],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Core i5-9600K',
        ram: '16 GB',
        gpu: 'GTX 1660 Ti',
        storage: '48 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Core i7-13700K',
        ram: '32 GB',
        gpu: 'RTX 4070',
        storage: '48 GB NVMe',
      },
    },
    communityPulse: {
      activeExplorers: '9,410',
      mappedPins: 86,
      latestPatch: '1.9.0',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'القطاع المداري ألفا', en: 'Orbital Sector Alpha' },
      satelliteImage: ASSET_IMAGES.starfieldMap,
      topoImage: ASSET_IMAGES.citadelTopo,
    },
    featured: false,
  },
  {
    id: 'eclipse_vanguard',
    title: {
      ar: 'طليعة الكسوف — المدينة الليلية',
      en: 'Eclipse Vanguard — Cyber District',
    },
    subtitle: {
      ar: 'خرائط المواجهات التكتيكية والمناطق المحصنة',
      en: 'Tactical Shooter & Urban Cyber Arena',
    },
    genre: 'shooter',
    genreLabel: { ar: 'تصويب تكتيكي', en: 'Tactical Shooter' },
    heroImage: ASSET_IMAGES.tournamentArena,
    gallery: [ASSET_IMAGES.tournamentArena, ASSET_IMAGES.nightCityMap],
    overview: {
      ar: 'تحليل أحياء القتال الحضري، خزائن الشركات، ومركبات الهروب السريع في ساحات البطولات.',
      en: 'Competitive urban arena atlas mapping corporate vaults, rooftop sightlines, and getaway vehicles.',
    },
    keyFeatures: {
      ar: ['خرائط منافسات معتمدة', 'نقاط تمركز دقيقة', 'تحديثات توازن أسبوعية'],
      en: ['Tournament-verified callouts', 'Precision sightline grid', 'Manual patch archives'],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Core i5-9400',
        ram: '8 GB',
        gpu: 'GTX 1650',
        storage: '40 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Core i7-12700',
        ram: '16 GB',
        gpu: 'RTX 3070',
        storage: '40 GB NVMe',
      },
    },
    communityPulse: {
      activeExplorers: '11,200',
      mappedPins: 64,
      latestPatch: '4.0.5',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'الحي التكتيكي المركزي', en: 'Central Cyber District' },
      satelliteImage: ASSET_IMAGES.nightCityMap,
      topoImage: ASSET_IMAGES.gta6Topo,
    },
    featured: false,
  },
  {
    id: 'valkyrie_drift',
    title: {
      ar: 'لوس سانتوس — مسارات النخبة',
      en: 'Los Santos & Vinewood — Drift Atlas',
    },
    subtitle: {
      ar: 'محاكاة الطرق السريعة ومواقع السيارات النادرة',
      en: 'Supercar Highway Loops & Hidden Garages',
    },
    genre: 'simulation',
    genreLabel: { ar: 'محاكاة وسباقات', en: 'Simulation' },
    heroImage: ASSET_IMAGES.losSantosMap,
    gallery: [ASSET_IMAGES.leonidaCoast, ASSET_IMAGES.losSantosMap],
    overview: {
      ar: 'مسارات سريعة للسيارات الخارقة ومخابئ التعديل السرية في التلال والموانئ.',
      en: 'High-speed highway reconnaissance mapping rare exotic car spawns and hidden hillside garages.',
    },
    keyFeatures: {
      ar: ['نمط مخطط للطرق الجبلية', 'مرائب سيارات مخفية', 'استيراد JSON للمسارات'],
      en: ['Contour highway blueprint', 'Hidden garage coordinates', 'JSON loop overlays'],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Core i5-10400',
        ram: '16 GB',
        gpu: 'RTX 2060',
        storage: '70 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Core i7-12700',
        ram: '32 GB',
        gpu: 'RTX 4070',
        storage: '70 GB NVMe',
      },
    },
    communityPulse: {
      activeExplorers: '6,890',
      mappedPins: 54,
      latestPatch: '2.0.1',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'حلبة التلال الساحلية', en: 'Vinewood & Harbor Loop' },
      satelliteImage: ASSET_IMAGES.losSantosMap,
      topoImage: ASSET_IMAGES.gta6Topo,
    },
    featured: false,
  },
  {
    id: 'arma_reforger',
    title: {
      ar: 'Arma Reforger — خرائط وحاسبة الهاون (Everon · Arland · Kolguyev)',
      en: 'Arma Reforger — Official Maps & Mortar Calculator',
    },
    subtitle: {
      ar: 'الخرائط الرسمية الثلاثة (Everon · Arland · Kolguyev 1.6) مع حاسبة هاون موحدة وتصحيح الرياح و ΔH',
      en: 'Everon, Arland & Kolguyev 1.6 calibrated maps with unified M252/2B14 mortar solver, wind & ΔH',
    },
    genre: 'shooter',
    genreLabel: { ar: 'تكتيك ومحاكاة عسكرية', en: 'Tactical Mil-Sim' },
    heroImage: './assets/previews/hero_maps.jpg',
    gallery: ['./assets/previews/hero_maps.jpg', ASSET_IMAGES.citadelTopo],
    overview: {
      ar: 'نظام خرائط وحاسبة هاون تكتيكية دقيقة لثلاث خرائط رسمية فقط: Everon و Arland و Kolguyev (تحديث 1.6)، مع قياس ارتفاع التضاريس ASL وحساب ΔH والرياح وتصحيحات الراصد بالدرجات المبسطة.',
      en: 'Dedicated ballistic mortar suite covering the 3 official Arma Reforger maps (Everon, Arland, Kolguyev 1.6) with terrain ASL sampling, ΔH elevation physics, wind compass, and Forward Observer fire corrections.',
    },
    keyFeatures: {
      ar: [
        'الخرائط الرسمية الثلاثة فقط: Everon (51 كم²) و Arland (10 كم²) و Kolguyev 1.6 (50 كم²)',
        'محرك موحد لمدفعي M252 (81 ملم) و 2B14 (82 ملم) مع توحيد الشحنات 0–4 بدون حظر مدى',
        'قراءة الرفع والسمت بالدرجات المبسطة فقط وحساب ΔH وتصحيح الرياح بالمعادلة الكاملة',
        'محدد القذيفة بالوزن (2.8 / 4.2 / 5.6 كغ ومود مخصص) ولوحة تصحيح الراصد الأمامي',
      ],
      en: [
        'Calibrated 3 official maps only: Everon (51 km²), Arland (10 km²), Kolguyev 1.6 (50 km²)',
        'Unified US M252 (81mm) & RU 2B14 (82mm) engine with Charge 0–4 parity and zero range locks',
        'Simple degree elevation/azimuth readouts, ΔH terrain math, and interactive wind compass',
        '4-card shell weight selector (Flare/HE/Smoke/Custom) and Forward Observer Left/Right/Add/Drop shift panel',
      ],
    },
    requirements: {
      minimum: {
        os: 'Windows 10 64-bit',
        cpu: 'Intel Core i5-4460 / AMD FX-8350',
        ram: '8 GB',
        gpu: 'GTX 1650 / RX 570',
        storage: '20 GB SSD',
      },
      recommended: {
        os: 'Windows 11 64-bit',
        cpu: 'Intel Core i7-9700K / Ryzen 5 5600X',
        ram: '16 GB',
        gpu: 'RTX 3060 / RX 6600 XT',
        storage: '25 GB NVMe SSD',
      },
    },
    communityPulse: {
      activeExplorers: '26,400',
      mappedPins: 34,
      latestPatch: '1.6.0',
    },
    defaultMap: {
      lat: 500,
      lng: 500,
      zoom: 0,
      pitch: 0,
      regionName: { ar: 'إيفرون · أرلاند · كولغوييف', en: 'Everon · Arland · Kolguyev' },
      satelliteImage: ASSET_IMAGES.citadelTopo,
      topoImage: ASSET_IMAGES.citadelTopo,
    },
    featured: true,
  },
];

export const STARTER_ARTICLES: NewsArticle[] = [
  {
    id: 'art_gta6_leonida_atlas',
    gameId: 'gta6_leonida',
    category: 'Developer Logs',
    languageMode: 'both',
    title: {
      ar: 'خريطة GTA 6 الكاملة: توزيع السيارات النادرة وكنوز جزر ليونيدا',
      en: 'GTA VI Leonida Map Dispatch: Rare Cars, Port Gold & Keys Relics',
    },
    author: 'Jafar Al-Mansoor',
    readTimeMin: 5,
    coverImage: ASSET_IMAGES.leonidaCoast,
    excerpt: {
      ar: 'إطلاق محرك خريطة الألعاب التفاعلية لولاية ليونيدا وفايس سيتي مع 238 من أبرز المواقع السرية و10,324 موقعاً مصنفاً.',
      en: 'Launching the interactive Leonida & Vice City game map engine with 238 highlighted secrets and 10,324 total locations across every category.',
    },
    body: {
      ar: 'تم تطوير محرك خريطة تفاعلية مخصص بالكامل يعمل بإحداثيات عالم ليونيدا (X / Y) لعرض شريط فايس سيتي، ميناء الشحن، المطار الدولي، جزر ليونيدا كيز، ومستنقعات غراس ريفرز.\n\n## أبرز العلامات المضافة فوراً\nتم توزيع علامات السيارات النادرة، سبائك الذهب في الميناء، خزينة بنك ليونيدا، وكنوز الجزر مع عرض العناوين مباشرة فوق كل أيقونة.\n\n> اختر وضع الليل من الشريط العلوي لإبراز الأهداف التي تظهر حصراً بين الساعة 22:00 و 04:00 فجراً.',
      en: 'Every external real-world street tile has been permanently replaced with a dedicated interactive video game map engine built specifically for Leonida and Vice City.\n\n## Highlighted Leonida Secrets\nVerified tactical markers span Ocean Drive, Port Vice Cargo Pier, Vice International Airport, the Leonida Keys reefs, and Grassrivers wetlands—each featuring direct callouts and bilingual entry guides.\n\n> Toggle Night Mode on the map bar to spotlight nocturnal rare vehicle and bank vault spawns.',
    },
    featured: true,
    status: 'published',
    publishedAt: '2026-12-16',
    updatedAt: 1797400000000,
  },
  {
    id: 'art_rdr2_frontier_gold',
    gameId: 'rdr2_frontier',
    category: 'Events',
    languageMode: 'both',
    title: {
      ar: 'دليل كنوز الحدود الغربية ومطاردة الفحل العربي الأبيض في Red Dead 2',
      en: 'Red Dead 2 Frontier Guide: Gold Rail Vaults & White Arabian Peaks',
    },
    author: 'Editorial Cartography Desk',
    readTimeMin: 6,
    coverImage: ASSET_IMAGES.rdr2Frontier,
    excerpt: {
      ar: 'أفضل مسار للوصول إلى القمم الثلجية الشمالية واستخراج سبائك المنجم القديم دون إثارة الدوريات.',
      en: 'Optimal northern ridge approach for taming rare mounts and extracting buried bullion from the old quarry loop.',
    },
    body: {
      ar: 'على طول الممرات الثلجية في الشمال وعلى ضفاف مرفأ البواخر، توثق الخريطة المخصصة أوقات ظهور الحيوانات الأسطورية وسبائك الذهب المخفية.\n\n## تتبع الاكتشاف الفوري\nاضغط على زر "تم الاكتشاف" داخل بطاقة أي موقع لحفظ تقدمك محلياً وتصفية المواقع المتبقية.',
      en: 'Across the northern Grizzlies snow ridges and down to the southern riverboat harbor, our custom frontier atlas logs exact respawn windows and silent approach routes.\n\n## Local Progress Saving\nClick Mark as Found inside any marker dossier to track your 100% completion locally.',
    },
    featured: false,
    status: 'published',
    publishedAt: '2026-12-12',
    updatedAt: 1797000000000,
  },
  {
    id: 'art_citadel_241_patch',
    gameId: 'aetheria_chronicles',
    category: 'Patch Notes',
    languageMode: 'both',
    title: {
      ar: 'حصن إيثيريا 2.4.1: خزائن البركان والميناء الشرقي',
      en: 'Obsidian Citadel 2.4.1: Volcanic Ridge Vaults & Harbor Docks',
    },
    author: 'Platform Owner',
    readTimeMin: 4,
    coverImage: ASSET_IMAGES.relicVault,
    excerpt: {
      ar: 'تحديث طبقة التضاريس لجزيرة الحصن وإضافة خزائن الذهب على الحافة البركانية وقلعة غريمهولد.',
      en: 'Calibrating the volcanic bastion island map with new gold reserves along the eastern bridge.',
    },
    body: {
      ar: 'تم ربط خريطة جزيرة الحصن بنظام المخططات التكتيكية عالية التباين لإبراز الجسور والممرات السرية تحت الماء.',
      en: 'The volcanic bastion atlas now supports high-contrast blueprint grid mode to highlight underwater reefs and twin keep bridges.',
    },
    featured: false,
    status: 'published',
    publishedAt: '2026-12-08',
    updatedAt: 1796500000000,
  },
  {
    id: 'art_pmtiles_custom_maps',
    gameId: 'gta6_leonida',
    category: 'Announcements',
    languageMode: 'both',
    title: {
      ar: 'دعم رفع صور خرائط الألعاب وملفات PMTiles وكتالوج JSON محلياً',
      en: 'Custom Game Map Image, PMTiles Archive & JSON Importer Now Live',
    },
    author: 'Platform Owner',
    readTimeMin: 3,
    coverImage: ASSET_IMAGES.tournamentArena,
    excerpt: {
      ar: 'أصبح بإمكان المالك استيراد بيانات العلامات أو رفع صورة خريطة لعبة مخصصة مباشرة من الاستوديو.',
      en: 'Owners can now bind custom game map artwork, XYZ tiles, or local .pmtiles archives directly inside Owner Studio.',
    },
    body: {
      ar: 'يوفر استوديو المالك السري أداة متكاملة لدمج بيانات المواقع (JSON/GeoJSON) وربط خرائط الألعاب الخاصة مع الحفظ التلقائي الفوري في المتصفح.',
      en: 'Owner Studio supports local-first JSON/GeoJSON marker merging alongside direct custom map image and PMTiles binding.',
    },
    featured: false,
    status: 'published',
    publishedAt: '2026-12-05',
    updatedAt: 1796200000000,
  },
];

export const STARTER_EARTH_SOURCES: EarthStudioSource[] = [
  {
    id: 'es_gta6_vice_expressway',
    gameId: 'gta6_leonida',
    name: 'Leonida Vice-Keys Coastal Loop (Game Route)',
    format: 'geojson',
    visible: true,
    featureCount: 2,
    bounds: {
      minLng: 300,
      minLat: 110,
      maxLng: 900,
      maxLat: 780,
    },
    features: [
      {
        id: 'es_feat_vice_strip_route',
        title: 'Vice Harbor -> Keys Bridge Escape Route',
        category: 'route',
        kind: 'line',
        coords: [
          { lng: 878, lat: 545 },
          { lng: 840, lat: 360 },
          { lng: 605, lat: 398 },
          { lng: 335, lat: 300 },
        ],
      },
      {
        id: 'es_feat_port_zone',
        title: 'Port Vice High-Security Dock Zone',
        category: 'zone',
        kind: 'polygon',
        coords: [
          { lng: 540, lat: 355 },
          { lng: 660, lat: 355 },
          { lng: 660, lat: 445 },
          { lng: 540, lat: 445 },
          { lng: 540, lat: 355 },
        ],
      },
    ],
    cameraTrack: [],
    importedAt: 1797400000000,
  },
  {
    id: 'es_rdr2_rail_loop',
    gameId: 'rdr2_frontier',
    name: 'Frontier Gold Train Rail Loop',
    format: 'geojson',
    visible: true,
    featureCount: 1,
    bounds: {
      minLng: 250,
      minLat: 220,
      maxLng: 820,
      maxLat: 620,
    },
    features: [
      {
        id: 'es_feat_rdr2_rail',
        title: 'Central Mining Rail Track',
        category: 'route',
        kind: 'line',
        coords: [
          { lng: 270, lat: 530 },
          { lng: 420, lat: 600 },
          { lng: 560, lat: 495 },
          { lng: 805, lat: 245 },
        ],
      },
    ],
    cameraTrack: [],
    importedAt: 1797400000000,
  },
];

export const STARTER_PINS: TacticalPin[] = [
  // ================= GTA 6: LEONIDA & VICE CITY (12 PRE-LOADED SECRETS) =================
  {
    id: 'pin_gta6_car_01',
    gameId: 'gta6_leonida',
    title: { ar: 'سيارة تشيتاه كلاسيك المعدلة', en: 'Cheetah Classic Neon Custom' },
    category: 'car',
    lat: 545,
    lng: 878,
    sectorLabel: 'Ocean Drive Strip E-6',
    description: {
      ar: 'سيارة رياضية نادرة معدلة بألوان النيون تقف خلف فندق أوشن درايف في فايس سيتي عند منتصف الليل.',
      en: 'Rare neon-tuned classic grand tourer parked behind the Ocean Drive Art Deco hotel after nightfall.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'يظهر ليلاً فقط (22:00–04:00)', en: 'Night Spawn Only (22:00–04:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 45 دقيقة', en: 'Respawn: Every 45 min' },
      weatherCondition: { ar: 'ليلة صافية أو أمطار خفيفة', en: 'Clear Night or Light Rain' },
    },
    guide: {
      accessRoute: {
        ar: 'ادخل من الممر الخلفي شرق شارع أوشن درايف وتجاوز بوابة خدمة الفندق للوصول إلى المرآب المكشوف.',
        en: 'Cut through the rear service alley east of Ocean Drive and slip past the hotel valet gate.',
      },
      hazards: {
        ar: 'حراس النادي الليلي وكاميرات أمنية على المدخل الأمامي.',
        en: 'Nightclub security patrols and front-gate surveillance cameras.',
      },
      expectedReward: {
        ar: 'مركبة فئة S+ بمحرك مزدوج التوربو ولوحة ليونيدا الحصرية.',
        en: 'S+ Class twin-turbo custom coupe with exclusive Vice plate.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_car_02',
    gameId: 'gta6_leonida',
    title: { ar: 'بانشي GTS المدرعة النادرة', en: 'Banshee GTS Pursuit Edition' },
    category: 'car',
    lat: 318,
    lng: 315,
    sectorLabel: 'Vice Intl Airport Hangar 4',
    description: {
      ar: 'مركبة مطاردة خارقة مخبأة داخل حظيرة الشحن الخاصة رقم 4 جنوب مدرج مطار فايس الدولي.',
      en: 'Reinforced pursuit supercar concealed inside Private Cargo Hangar 4 along the southern airport tarmac.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'إعادة الظهور: كل 30 دقيقة', en: 'Respawn: Every 30 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'اقفز من السياج الغربي قرب برج الرادار ثم تسلل بين شاحنات الوقود إلى باب الحظيرة الجانبي.',
        en: 'Ramp over the western perimeter fence near the radar tower and weave past fuel tankers into Hangar 4.',
      },
      hazards: {
        ar: 'مستوى مطاردة 3 نجوم عند كسر الحاجز الرئيسي وأمن المطار المسلح.',
        en: 'Instant 3-star wanted alert if breaching the main runway gate.',
      },
      expectedReward: {
        ar: 'أسرع سيارة هروب مدرعة في قطاع المطار.',
        en: 'Highest top-speed armored getaway supercar in Leonida South.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_gold_01',
    gameId: 'gta6_leonida',
    title: { ar: 'حاوية سبائك ميناء فايس', en: 'Port Vice Gold Bullion Container' },
    category: 'gold',
    lat: 398,
    lng: 605,
    sectorLabel: 'Port Vice Pier 3',
    description: {
      ar: 'حاوية شحن فولاذية زرقاء محملة بسبائك الذهب المختومة تحت رافعات الميناء الصناعي.',
      en: 'Sealed steel cargo container holding stamped gold bullion beneath the Pier 3 gantry cranes.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'إعادة الظهور: كل 60 دقيقة', en: 'Respawn: Every 60 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'تسلق سلم الرافعة الغربية وانزل فوق الحاوية رقم 308 لكسر القفل الحراري من الخلف.',
        en: 'Climb the western crane ladder, drop onto Container 308, and torch the rear thermal lock.',
      },
      hazards: {
        ar: 'دوريات حراسة مسلحة وزوارق خفر السواحل في الرصيف المجاور.',
        en: 'Armed dockside mercenaries and harbor patrol boats.',
      },
      expectedReward: {
        ar: '8 سبائك ذهب خالصة + بطاقة عبور الميناء السرية.',
        en: '8 pure gold bullion bars + encrypted Port Vice dock keycard.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_gold_02',
    gameId: 'gta6_leonida',
    title: { ar: 'شحنة السبائك المدرعة', en: 'Downtown Convoy Gold Stash' },
    category: 'gold',
    lat: 615,
    lng: 695,
    sectorLabel: 'Vice Financial Loop C-4',
    description: {
      ar: 'نقطة تفريغ سرية لشاحنات نقل الذهب داخل النفق السفلي لوسط مدينة فايس سيتي.',
      en: 'Underground armored transport loading bay beneath the Downtown Vice overpass.',
    },
    spawnTiming: {
      availability: 'day',
      timingLabel: { ar: 'يظهر نهاراً فقط (08:00–18:00)', en: 'Daylight Only (08:00–18:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 50 دقيقة', en: 'Respawn: Every 50 min' },
      weatherCondition: { ar: 'طقس نهاري صافي', en: 'Clear Daylight' },
    },
    guide: {
      accessRoute: {
        ar: 'ادخل نفق المترو المغمور من الجهة الشمالية واتجه نحو باب التحميل الفولاذي.',
        en: 'Enter the northern service underpass tunnel and breach the reinforced loading shutters.',
      },
      hazards: {
        ar: 'حراس مصفحون وطوارئ شرطة سريعة الاستجابة.',
        en: 'Armored security escorts and rapid downtown police response.',
      },
      expectedReward: {
        ar: 'حقيبتا سبائك ذهب + 240,000$ نقداً.',
        en: '2 gold bullion satchels + $240,000 cash reserve.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_treasure_01',
    gameId: 'gta6_leonida',
    title: { ar: 'صندوق كنز جزر ليونيدا الغارق', en: 'Leonida Keys Sunken Relic Chest' },
    category: 'treasure',
    lat: 112,
    lng: 515,
    sectorLabel: 'Leonida Keys Reef K-2',
    description: {
      ar: 'حطام سفينة إسبانية قديمة تحت الشعاب المرجانية بين جزر ليونيدا كيز الجنوبية.',
      en: 'Sunken colonial galleon wreck resting inside the southern Leonida Keys coral trench.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'مرة واحدة كل دورة', en: 'Once per session cycle' },
      weatherCondition: { ar: 'مياه هادئة أو غائمة', en: 'Calm Sea Any Time' },
    },
    guide: {
      accessRoute: {
        ar: 'استأجر قارباً من رصيف كيز واغص بعمق 16 متراً أسفل القوس الصخري المضاء بضوء أزرق.',
        en: 'Boat south from the Keys Marina and dive 16 meters beside the split coral rock arch.',
      },
      hazards: {
        ar: 'أسماك قرش المطرقة ونقص الأوكسجين بدون بدلة غوص.',
        en: 'Hammerhead sharks and deep-water oxygen drain without scuba gear.',
      },
      expectedReward: {
        ar: 'تاج قراصنة ذهبي + مسدس أثري نادر.',
        en: 'Antique gilded crown + rare engraved flintlock relic.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_treasure_02',
    gameId: 'gta6_leonida',
    title: { ar: 'مخبأ القراصنة الساحلي في كيز', en: 'Gator Key Cove Secret Cache' },
    category: 'treasure',
    lat: 195,
    lng: 818,
    sectorLabel: 'East Keys Lighthouse K-7',
    description: {
      ar: 'صندوق مخفي داخل كهف مهجور تحت المنارة الشرقية على جزر ليونيدا كيز.',
      en: 'Hidden smuggler locker tucked inside the sea cave beneath East Keys Lighthouse.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'إعادة الظهور: كل 40 دقيقة', en: 'Respawn: Every 40 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'اتبع الممر الخشبي أسفل جسر الجزيرة الشرقية ثم اسبح 10 أمتار إلى فتحة الكهف.',
        en: 'Follow the wooden dock below East Keys Bridge and swim 10m into the tide cave mouth.',
      },
      hazards: {
        ar: 'مهربو زوارق مسلحون يراقبون المنارة ليلاً.',
        en: 'Smuggler skiff patrols circling the lighthouse cove.',
      },
      expectedReward: {
        ar: 'صندوق مجوهرات قديم + خريطة مواقع مخفية.',
        en: 'Smuggler jewel chest + bonus stash blueprint.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_bank_01',
    gameId: 'gta6_leonida',
    title: { ar: 'خزينة بنك ليونيدا المركزي', en: 'Leonida Central Bank Vault' },
    category: 'bank',
    lat: 575,
    lng: 745,
    sectorLabel: 'Vice Financial Plaza',
    description: {
      ar: 'الخزينة الرئيسية لبنك ليونيدا في قلب فايس سيتي مع مدخل تهوية خلفي سري.',
      en: 'Flagship underground vault beneath Vice Financial Plaza featuring a covert rooftop vent shaft.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'نافذة التسلل الليلية (23:00–03:30)', en: 'Night Infiltration (23:00–03:30)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 90 دقيقة', en: 'Respawn: Every 90 min' },
      weatherCondition: { ar: 'أي طقس (يفضل الليل أو المطر)', en: 'Any (Night Rain Recommended)' },
    },
    guide: {
      accessRoute: {
        ar: 'اصعد سطح المبنى المقابل، اعبر الكابل، وعطّل لوحة الكهرباء في البهو الشمالي قبل فتح الخزينة.',
        en: 'Zipline from the adjacent plaza roof, disable the north breaker box, and drill the steel vault door.',
      },
      hazards: {
        ar: 'إنذار صامت يستدعي فرقة التدخل الخاصة SWAT خلال 60 ثانية.',
        en: 'Silent perimeter tripwire alerts SWAT tactical squads in 60 seconds.',
      },
      expectedReward: {
        ar: 'سندات مالية بقيمة 1.2 مليون $ + سبائك ذهبية.',
        en: '$1.2M bearer bonds + stamped gold reserve bars.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_bank_02',
    gameId: 'gta6_leonida',
    title: { ar: 'خزنة جمارك مطار فايس', en: 'Vice Airport Customs Vault' },
    category: 'bank',
    lat: 285,
    lng: 392,
    sectorLabel: 'VIA Customs Annex',
    description: {
      ar: 'قبو المصادرات المالية الثمينة داخل مبنى الجمارك في مطار فايس الدولي.',
      en: 'High-security seized currency and bullion depository inside the Airport Customs Annex.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'ليلاً فقط (22:00–04:00)', en: 'Night Shift Only (22:00–04:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 75 دقيقة', en: 'Respawn: Every 75 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'تسلل عبر نفق صيانة الأمتعة أسفل صالة الشحن رقم 2 مستخدماً بطاقة الأمن.',
        en: 'Infiltrate via the baggage service tunnel under Cargo Terminal 2 using a stolen keycard.',
      },
      hazards: {
        ar: 'حواجز ليزرية ومروحية مراقبة تحلق فوق المدرج.',
        en: 'Laser corridor grids and overhead security chopper sweeps.',
      },
      expectedReward: {
        ar: 'حقائب عملات أجنبية + سبائك بلاتين.',
        en: 'Seized currency cases + platinum reserve ingots.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_wildlife_01',
    gameId: 'gta6_leonida',
    title: { ar: 'تمساح غراس ريفرز الأبيض الأسطوري', en: 'Legendary White Grassrivers Gator' },
    category: 'wildlife',
    lat: 590,
    lng: 175,
    sectorLabel: 'Grassrivers Marsh G-3',
    description: {
      ar: 'مفترس أسطوري عملاق يظهر وسط مستنقعات غراس ريفرز المليئة بالضباب عند الفجر.',
      en: 'Massive legendary albino alligator stalking the misty reed channels of western Grassrivers.',
    },
    spawnTiming: {
      availability: 'conditional',
      timingLabel: { ar: 'الفجر والضباب (04:30–07:30)', en: 'Dawn & Fog (04:30–07:30)' },
      respawnTimer: { ar: 'إعادة الظهور: كل ساعتين', en: 'Respawn: Every 2 hours' },
      weatherCondition: { ar: 'ضباب كثيف أو بعد العاصفة', en: 'Heavy Mist or Post-Storm' },
    },
    guide: {
      accessRoute: {
        ar: 'استخدم قارباً هوائياً صامتاً من المرفأ الغربي واتبع آثار الجسد قرب الكوخ الخشبي الغارق.',
        en: 'Pilot an airboat from the western marsh shack and track drag marks around the sunken cabin.',
      },
      hazards: {
        ar: 'هجوم فتاك من تحت الماء؛ قف على الجذوع المرتفعة.',
        en: 'Sudden underwater lunge; remain on elevated cypress logs.',
      },
      expectedReward: {
        ar: 'جلد التمساح الأسطوري + 45,000$ مكافأة صيد.',
        en: 'Legendary Albino Gator trophy + $45,000 hunter bounty.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_wildlife_02',
    gameId: 'gta6_leonida',
    title: { ar: 'نمر ليونيدا الأسود النادر', en: 'Rare Leonida Swamp Panther' },
    category: 'wildlife',
    lat: 790,
    lng: 215,
    sectorLabel: 'North Grassrivers Woods',
    description: {
      ar: 'نمر مستنقعات نادر شديد السرعة يصطاد ليلاً بين أشجار المانغروف الشمالية.',
      en: 'Elusive black swamp panther prowling the northern Leonida mangrove forest after dusk.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'ليلاً فقط (21:00–05:00)', en: 'Night Stalking (21:00–05:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 90 دقيقة', en: 'Respawn: Every 90 min' },
      weatherCondition: { ar: 'رطوبة عالية أو مطر خفيف', en: 'Humid Night or Drizzle' },
    },
    guide: {
      accessRoute: {
        ar: 'اقترب بوضع التسلل شرق الطريق الترابي الشمالي واستخدم منظار الرؤية الحرارية.',
        en: 'Crouch-track east from the north dirt trail with thermal optics activated.',
      },
      hazards: {
        ar: 'قفزة صامتة قاتلة من فوق الأغصان.',
        en: 'High-speed silent ambush from canopy branches.',
      },
      expectedReward: {
        ar: 'فراء النمر النادر + شارة صياد ليونيدا.',
        en: 'Rare Panther pelt + Leonida Master Tracker badge.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_landmark_01',
    gameId: 'gta6_leonida',
    title: { ar: 'برج البث والمراقبة — فايس بوينت', en: 'Vice Point Signal Spire' },
    category: 'landmark',
    lat: 765,
    lng: 845,
    sectorLabel: 'Vice Point North V-1',
    description: {
      ar: 'أعلى برج اتصالات في شمال فايس سيتي يفتح نقاط الكشف السريعة ومهام القفز بالمظلة.',
      en: 'Tallest coastal broadcast spire in northern Vice City unlocking parachute challenges and roof caches.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'معلم دائم', en: 'Permanent Landmark' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'استخدم مصعد الصيانة الخارجي من الساحة الخلفية للصعود إلى منصة الهوائي.',
        en: 'Ride the exterior maintenance lift from the back courtyard straight to the antenna deck.',
      },
      hazards: {
        ar: 'رياح جانبية عالية وسقوط حر عند القمة.',
        en: 'High crosswinds; pack a reserve parachute before stepping onto the spire rail.',
      },
      expectedReward: {
        ar: 'كشف 5 أسرار قريبة + مظلة ذهبية حصرية.',
        en: 'Reveals 5 nearby city pins + golden wing-suit skin.',
      },
    },
    discovered: true,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_gta6_landmark_02',
    gameId: 'gta6_leonida',
    title: { ar: 'نقطة جسر الجزر السبعة', en: 'Seven-Mile Keys Bridge Outpost' },
    category: 'landmark',
    lat: 145,
    lng: 685,
    sectorLabel: 'Keys Causeway K-4',
    description: {
      ar: 'نقطة استطلاع ومهمة اعتراض قوافل فوق الجسر الطويل الرابط بين جزر ليونيدا كيز.',
      en: 'Iconic causeway bridge checkpoint linking the southern Leonida Keys archipelago.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'معلم دائم', en: 'Permanent Landmark' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'قد دراجة سريعة عبر الجسر المكسور الموازي للوصول إلى منصة الصيانة السفلية.',
        en: 'Stunt-jump onto the parallel broken bridge deck to reach the lower maintenance catwalk.',
      },
      hazards: {
        ar: 'كمين قافلة مسلحة وحركة مرور سريعة.',
        en: 'Armored convoy ambushes and narrow highway lanes.',
      },
      expectedReward: {
        ar: 'تفعيل مهمة السباق الساحلي + قاذف خطاف.',
        en: 'Unlocks Keys Coastal Time Trial + grappling hook.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },

  // ================= RDR2: FRONTIER ATLAS (4 MARKERS) =================
  {
    id: 'pin_rdr2_wildlife_01',
    gameId: 'rdr2_frontier',
    title: { ar: 'الفحل العربي الأبيض الأسطوري', en: 'Elite White Arabian Stallion' },
    category: 'wildlife',
    lat: 825,
    lng: 485,
    sectorLabel: 'Northern Grizzlies Snow Ridge',
    description: {
      ar: 'أندر جواد بري أبيض في القمم الثلجية الشمالية يتميز بأعلى سرعة وقدرة تحمل.',
      en: 'Rare wild white Arabian horse roaming the western snow banks of the northern mountain basin.',
    },
    spawnTiming: {
      availability: 'day',
      timingLabel: { ar: 'نهاراً فقط (06:00–17:30)', en: 'Daylight Only (06:00–17:30)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 3 أيام باللعبة', en: 'Respawn: 3 in-game days' },
      weatherCondition: { ar: 'ثلوج خفيفة أو سماء صافية', en: 'Light Snow or Clear' },
    },
    guide: {
      accessRoute: {
        ar: 'سر ببطء على الضفة الغربية للبحيرة المتجمدة واهدئ الفحل قبل ركوبه.',
        en: 'Walk slowly along the frozen western lake bank and calm the stallion repeatedly before mounting.',
      },
      hazards: {
        ar: 'عواصف ثلجية باردة وذئاب جبلية.',
        en: 'Freezing mountain blizzards and timber wolf packs.',
      },
      expectedReward: {
        ar: 'أفضل حصان عربي أبيض مجاني في اللعبة.',
        en: 'Top-tier Elite White Arabian mount.',
      },
    },
    discovered: true,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_rdr2_gold_01',
    gameId: 'rdr2_frontier',
    title: { ar: 'سبائك منجم القطار القديم', en: 'Derailed Mine Train Gold Bars' },
    category: 'gold',
    lat: 535,
    lng: 415,
    sectorLabel: 'Granite Rail Loop',
    description: {
      ar: 'عربة قطار منقلبة داخل حلقة السكة الحديدية تحوي ثلاث سبائك ذهب خالصة.',
      en: 'Overturned armored train car inside the central mining rail loop holding gold bullion.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'مرة واحدة بالحفظ', en: 'Unique One-Time Stash' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'تسلق الصخور فوق منحدر القطار واقفز داخل العربة العمودية المكسورة.',
        en: 'Climb the rock ledge above the rail bend and drop into the vertical wrecked boxcar.',
      },
      hazards: {
        ar: 'سقوط حاد من الجرف الحجري.',
        en: 'Steep granite cliff fall hazard.',
      },
      expectedReward: {
        ar: '3 سبائك ذهب بقيمة 1,500$.',
        en: '3 solid gold bars ($1,500 value).',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_rdr2_bank_01',
    gameId: 'rdr2_frontier',
    title: { ar: 'خزينة مرفأ البواخر النهري', en: 'Harbor Riverboat Bank Vault' },
    category: 'bank',
    lat: 235,
    lng: 815,
    sectorLabel: 'South River Harbor',
    description: {
      ar: 'خزينة ضخمة في مبنى البنك المطل على رصيف السفن البخارية.',
      en: 'Fortified frontier bank treasury overlooking the southern steamboat harbor.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'ليلاً فقط (23:00–04:00)', en: 'Night Raid Only (23:00–04:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 60 دقيقة', en: 'Respawn: Every 60 min' },
      weatherCondition: { ar: 'ضباب نهري خفيف', en: 'River Mist' },
    },
    guide: {
      accessRoute: {
        ar: 'اقترب عبر الزوارق الخلفية عند الرصيف واقتحم الباب الخلفي بالديناميت الصامت.',
        en: 'Approach from the riverboat pier rear alley and crack the back safe.',
      },
      hazards: {
        ar: 'دوريات حراسة مسلحة وصيادو جوائز.',
        en: 'Town marshals and riverfront bounty patrols.',
      },
      expectedReward: {
        ar: 'سندات قطارات ذهبية + 950$.',
        en: 'Railway bonds + $950 vault loot.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_rdr2_treasure_01',
    gameId: 'rdr2_frontier',
    title: { ar: 'كنز مضيق النهر الغربي', en: 'West Canyon Bandit Treasure' },
    category: 'treasure',
    lat: 615,
    lng: 195,
    sectorLabel: 'Western Canyon Gorge',
    description: {
      ar: 'صندوق كنز مخفي في كهف خلف شلال المضيق الغربي.',
      en: 'Hidden outlaw treasure box tucked behind the rocky waterfall along the west gorge.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'مرة واحدة كل فصل', en: 'Once per Chapter' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'امشِ خلف تيار الماء على الحافة الصخرية الضيقة شرق النهر.',
        en: 'Step carefully onto the narrow stone shelf behind the canyon cascade.',
      },
      hazards: {
        ar: 'دببة أشيب تحرس مدخل الوادي.',
        en: 'Grizzly bears patrolling the lower canyon shore.',
      },
      expectedReward: {
        ar: 'خريطة كنز جاك هول + خواتم ذهبية.',
        en: 'Jack Hall map fragment + gold rings.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },

  // ================= AETHERIA CITADEL (4 MARKERS) =================
  {
    id: 'pin_aetheria_treasure_01',
    gameId: 'aetheria_chronicles',
    title: { ar: 'كنز قلعة أوبسيديان المركزي', en: 'Aethelgard Sovereign Chest' },
    category: 'treasure',
    lat: 520,
    lng: 475,
    sectorLabel: 'Central Keep 01',
    description: {
      ar: 'صندوق التاج الملكي في قلب قلعة أوبسيديان المحصنة.',
      en: 'Central sovereign relic chest guarded inside the inner keep courtyard.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'إعادة الظهور: كل 40 دقيقة', en: 'Respawn: Every 40 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'تسلق السور الغربي عبر الجسر المكسور وتجنب بوابة الفناء الرئيسية.',
        en: 'Scale the western bastion wall via the ruined bridge arch.',
      },
      hazards: {
        ar: 'حراس النخبة وفخاخ الحجارة.',
        en: 'Obsidian Keep wardens and pressure plates.',
      },
      expectedReward: {
        ar: 'درع الطليعة المذهب + 3 سبائك.',
        en: 'Gilded Vanguard armor + 3 ingots.',
      },
    },
    discovered: true,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_aetheria_gold_01',
    gameId: 'aetheria_chronicles',
    title: { ar: 'عروق الذهب البركانية', en: 'Volcanic Ridge Gold Vein' },
    category: 'gold',
    lat: 745,
    lng: 495,
    sectorLabel: 'Volcanic Ridge 07',
    description: {
      ar: 'تجمع غني من سبائك الذهب المصهور في الفوهة الشمالية.',
      en: 'Rich vein of refined volcanic gold ingots along the northern caldera rim.',
    },
    spawnTiming: {
      availability: 'day',
      timingLabel: { ar: 'نهاراً فقط (06:00–18:00)', en: 'Daylight Only (06:00–18:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 50 دقيقة', en: 'Respawn: Every 50 min' },
      weatherCondition: { ar: 'طقس صافي', en: 'Clear Skies' },
    },
    guide: {
      accessRoute: {
        ar: 'اصعد المسار المتعرج شمال القلعة فوق السلاسل الجبلية.',
        en: 'Ascend the switchback cliff path north of the inner keep.',
      },
      hazards: {
        ar: 'شقوق حمم بركانية ساخنة.',
        en: 'Superheated basalt vents along the ridge.',
      },
      expectedReward: {
        ar: '8 سبائك ذهب ملكي.',
        en: '8 royal stamped gold bars.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_aetheria_bank_01',
    gameId: 'aetheria_chronicles',
    title: { ar: 'خزينة أرصفة الميناء', en: 'Harbor Docks Treasury' },
    category: 'bank',
    lat: 375,
    lng: 660,
    sectorLabel: 'Harbor Docks 03',
    description: {
      ar: 'خزنة تجارة البحر في رصيف الميناء المحصن شرقي الجزيرة.',
      en: 'Maritime treasury vault fortified behind the eastern harbor drydocks.',
    },
    spawnTiming: {
      availability: 'night',
      timingLabel: { ar: 'ليلاً فقط (22:00–04:00)', en: 'Night Guard Shift (22:00–04:00)' },
      respawnTimer: { ar: 'إعادة الظهور: كل 75 دقيقة', en: 'Respawn: Every 75 min' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'تسلل من قاع الرصيف المائي تحت الرافعة الخشبية.',
        en: 'Slip under the timber dock crane into the sea-level vault door.',
      },
      hazards: {
        ar: 'حراس الميناء والقناصة.',
        en: 'Harbor crossbows and patrol watch.',
      },
      expectedReward: {
        ar: 'عملات ذهبية قديمة + مفتاح غريمهولد.',
        en: 'Mint coin coffers + Grimhold bridge key.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
  {
    id: 'pin_aetheria_landmark_01',
    gameId: 'aetheria_chronicles',
    title: { ar: 'جسر وحصن غريمهولد', en: 'Grimhold Sea Bridge Outpost' },
    category: 'landmark',
    lat: 300,
    lng: 845,
    sectorLabel: 'Grimhold Isle 09',
    description: {
      ar: 'حصن بحري منعزل يرتبط بالجزيرة الرئيسية عبر جسرين حجريين مزدوجين.',
      en: 'Isolated coastal fortress linked to the main island by twin stone causeways.',
    },
    spawnTiming: {
      availability: 'always',
      timingLabel: { ar: 'متاح دائماً 24/7', en: 'Always Available 24/7' },
      respawnTimer: { ar: 'معلم دائم', en: 'Permanent Landmark' },
      weatherCondition: { ar: 'جميع الأحوال الجوية', en: 'All Weather Conditions' },
    },
    guide: {
      accessRoute: {
        ar: 'اعبر الجسر الشرقي المنخفض ليلاً لتفادي نيران البرج.',
        en: 'Cross the lower eastern causeway under cover of darkness.',
      },
      hazards: {
        ar: 'رماة على جسر الحصن.',
        en: 'Twin bridge watchtower archers.',
      },
      expectedReward: {
        ar: 'نقطة انتقال سريعة للميناء.',
        en: 'Unlocks fast travel harbor anchor.',
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: 1797400000000,
  },
];
