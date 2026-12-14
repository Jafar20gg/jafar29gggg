import { CommunityMarkerCategory, GameDefinition } from '../types';
import { CURATED_GAME_PORTALS } from './gameCatalogGuides';

function portalExtras(gameId: string) {
  const bundle = CURATED_GAME_PORTALS[gameId];
  return bundle
    ? {
        secrets: bundle.secrets,
        settingsGuide: bundle.settingsGuide,
      }
    : {};
}

export const GAMES_REGISTRY: GameDefinition[] = [
  {
    id: 'arma_reforger',
    name: 'Arma Reforger',
    nameAr: 'Arma Reforger',
    shortName: 'Arma FCS',
    badgeText: 'FCS',
    description:
      'Tactical ballistic fire control, grid coordinates & artillery planner for Everon, Arland, and Kolguyev.',
    descriptionAr:
      'منظومة حسابات الهاون التكتيكية وإحداثيات الشبكة لخرائط Everon و Arland و Kolguyev.',
    accentColor: '#38bdf8',
    themePreset: 'arma_tactical',
    genre: 'survival_classic',
    releaseYear: 2023,
    sortOrder: 0,
    isBuiltIn: true,
    mode: 'tactical_fcs',
    storageNamespace: 'arma_reforger_fcs',
  },
  {
    id: 'gta6',
    name: 'GTA 6',
    nameAr: 'جراند ثفت أوتو 6 · GTA 6',
    shortName: 'GTA 6',
    badgeText: 'Leonida',
    description:
      'Open-world exploration map for all 6 Leonida regions with secrets, treasures, rare vehicles, and community routes.',
    descriptionAr:
      'خريطة استكشاف ولاية ليونيدا بمناطقها الست للأسرار والكنوز والسيارات النادرة ومسارات الاستكشاف.',
    accentColor: '#fbbf24',
    themePreset: 'gta_vice',
    genre: 'open_world',
    releaseYear: 2026,
    sortOrder: 1,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_gta6',
    ...portalExtras('gta6'),
    maps: [
      {
        gameId: 'gta6',
        mapId: 'open_gta6',
        name: 'Open GTA 6 Map (9,640+ Locations)',
        nameAr: 'خريطة Open GTA 6 الحية (+9,640 موقع)',
        sourceType: 'iframe_embed',
        imageUrl: `./assets/leonida_map_web.jpg`,
        sourceUrl: 'https://fbritoferreira.github.io/gta6/?embed=1&view=-0.39/403.8/496.1',
        primaryMapUrl: 'https://fbritoferreira.github.io/gta6/?embed=1&view=-0.39/403.8/496.1',
        fallbackMapUrl: `./assets/leonida_map_web.jpg`,
        backupSources: [
          {
            sourceType: 'image_url',
            sourceUrl: `./assets/leonida_map_web.jpg`,
            label: 'Leonida Interactive Fallback',
          },
          {
            sourceType: 'image_url',
            sourceUrl: `./assets/maps/gta6_leonida.svg`,
            label: 'Layer Mirror B',
          },
          {
            sourceType: 'image_url',
            sourceUrl: `./assets/maps/gta6_leonida_topo.svg`,
            label: 'Layer Mirror C',
          },
        ],
        coordWidth: 1000,
        coordHeight: 1000,
        minZoom: -2,
        maxNativeZoom: 5,
        maxZoom: 6,
        attribution: 'Open GTA 6 Map (fbritoferreira) · CC BY 4.0',
        attributionAr: 'خريطة Open GTA 6 المجتمعية · ترخيص CC BY 4.0',
        description:
          'Live interactive Open GTA 6 community atlas with 9,640+ locations, 238+ secrets, districts, and category search synced directly via CORS JSON.',
        descriptionAr:
          'أطلس Open GTA 6 المجتمعي التفاعلي المباشر يضم أكثر من 9,640 موقعاً و238 سراً ومناطق ليونيدا متزامنة عبر JSON مع البحث والأسرار.',
      },
      {
        gameId: 'gta6',
        mapId: 'leonida',
        name: 'Leonida',
        nameAr: 'ليونيدا',
        dataFile: './data/maps/gta6_leonida.json',
        dataFiles: ['./data/maps/gta6_leonida.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/leonida_map_web.jpg`,
        sourceUrl: `./assets/leonida_map_web.jpg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta6_leonida.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta6_leonida_topo.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta6_leonida_night.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 5775,
        coordHeight: 7900,
        minZoom: -4,
        maxNativeZoom: 2,
        maxZoom: 3,
        description:
          'Interactive exploration map covering Vice City, Leonida Keys, Grassrivers, Port Gellhorn, Ambrosia & Mount Kalaga.',
        descriptionAr:
          'خريطة استكشاف تفاعلية تشمل فايس سيتي، جزر ليونيدا كيز، جراس ريفرز، بورت جيلهورن، أمبروزيا، وجبل كالاغا.',
      },
    ],
  },
  {
    id: 'rdr2',
    name: 'Red Dead Redemption 2',
    nameAr: 'ريد ديد ريدمبشن 2 · RDR2',
    shortName: 'RDR2',
    badgeText: 'Frontier',
    description:
      'Interactive frontier map for gold bars, legendary animals, Easter eggs & stranger encounters.',
    descriptionAr:
      'خريطة الغرب المتوحش التفاعلية للكنوز الذهبية والحيوانات الأسطورية والأسرار ونقاط المجتمع.',
    accentColor: '#ef4444',
    themePreset: 'rdr_frontier',
    genre: 'open_world',
    releaseYear: 2018,
    sortOrder: 2,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_rdr2',
    ...portalExtras('rdr2'),
    maps: [
      {
        gameId: 'rdr2',
        mapId: 'world',
        name: 'World Map',
        nameAr: 'الخريطة الكاملة',
        dataFile: './data/maps/rdr2_world.json',
        dataFiles: ['./data/maps/rdr2_world.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/rdr2_world.jpg`,
        sourceUrl: `./assets/maps/rdr2_world.jpg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rdr2_world_atlas.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rdr2_world_topo.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rdr2_world_night.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        minZoom: -3,
        maxNativeZoom: 2,
        maxZoom: 3,
        description:
          'High-resolution interactive RDR2 frontier map with zero-error local assets and community pins.',
        descriptionAr:
          'خريطة RDR2 الكاملة التفاعلية عالية الدقة مع حماية تلقائية ضد الأعطال ونقاط المجتمع.',
      },
    ],
  },
  {
    id: 'elden_ring',
    name: 'Elden Ring',
    nameAr: 'إيلدن رينغ · Elden Ring',
    shortName: 'Elden Ring',
    badgeText: 'Lands Between',
    description:
      'Explore bosses, illusory walls, Sites of Grace, and Shadow of the Erdtree secrets with community routes.',
    descriptionAr:
      'استكشاف الزعماء والممرات السرية ونقاط النعمة وتوسعة Shadow of the Erdtree مع مسارات اللاعبين.',
    accentColor: '#eab308',
    themePreset: 'elden_gold',
    genre: 'action_rpg',
    releaseYear: 2022,
    sortOrder: 3,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_elden_ring',
    ...portalExtras('elden_ring'),
    maps: [
      {
        gameId: 'elden_ring',
        mapId: 'lands_between',
        name: 'The Lands Between',
        nameAr: 'الأراضي الوسطى',
        dataFile: './data/maps/elden_ring_lands_between.json',
        dataFiles: ['./data/maps/elden_ring_lands_between.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/elden_lands_between.jpg`,
        sourceUrl: `./assets/maps/elden_lands_between.jpg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_lands_between_atlas.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_lands_between_topo.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_lands_between_night.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 8000,
        minZoom: -4,
        maxNativeZoom: 2,
        maxZoom: 3,
        description:
          'Complete interactive map for The Lands Between — bosses, dungeons, talismans & secrets.',
        descriptionAr:
          'خريطة الأراضي الوسطى التفاعلية الكاملة — الزعماء والسراديب والتعاويذ والأسرار.',
      },
      {
        gameId: 'elden_ring',
        mapId: 'shadow_realm',
        name: 'Shadow Realm (DLC)',
        nameAr: 'أرض الظلال (DLC)',
        dataFile: './data/maps/elden_ring_shadow_realm.json',
        dataFiles: ['./data/maps/elden_ring_shadow_realm.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/elden_shadow_realm.jpg`,
        sourceUrl: `./assets/maps/elden_shadow_realm.jpg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_shadow_realm_atlas.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_shadow_realm_topo.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/elden_shadow_realm_night.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 8000,
        minZoom: -4,
        maxNativeZoom: 2,
        maxZoom: 3,
        description:
          'Shadow of the Erdtree Realm of Shadow interactive map with Scadutree Fragments and boss notes.',
        descriptionAr:
          'خريطة توسعة Shadow of the Erdtree لشظايا السكادوتري والزعماء والأسرار.',
      },
    ],
  },
  {
    id: 'gtav',
    name: 'Grand Theft Auto V',
    nameAr: 'GTA V · لوس سانتوس',
    shortName: 'GTA V',
    badgeText: 'Los Santos',
    description:
      'Los Santos & Blaine County map for Chiliad mysteries, Stunt Jumps, heist setups, and hidden weapons.',
    descriptionAr:
      'خريطة لوس سانتوس ومقاطعة بلين لأسرار جبل تشيلياد والأسلحة المخفية وقفزات الاستعراض.',
    accentColor: '#22c55e',
    themePreset: 'gta_vice',
    genre: 'open_world',
    releaseYear: 2013,
    sortOrder: 4,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_gtav',
    ...portalExtras('gtav'),
    maps: [
      {
        gameId: 'gtav',
        mapId: 'los_santos',
        name: 'Los Santos & Blaine County',
        nameAr: 'لوس سانتوس ومقاطعة بلين',
        dataFile: './data/maps/gtav_los_santos.json',
        dataFiles: ['./data/maps/gtav_los_santos.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/gtav_los_santos.svg`,
        sourceUrl: `./assets/maps/gtav_los_santos.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gtav_los_santos_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gtav_los_santos_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gtav_los_santos_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Interactive map for Los Santos mysteries, Slasher clues, and rare vehicles.',
        descriptionAr: 'خريطة تفاعلية لأسرار لوس سانتوس ومركباتها النادرة.',
      },
    ],
  },
  {
    id: 'witcher3',
    name: 'The Witcher 3: Wild Hunt',
    nameAr: 'ذا ويتشر 3: وايلد هانت',
    shortName: 'Witcher 3',
    badgeText: 'Continent',
    description:
      'Places of Power, Witcher Gear diagrams, Gwent cards, and monster contract locations.',
    descriptionAr:
      'مواضع القوة ومخططات دروع الويتشر وبطاقات الغوينت وعقود الوحوش.',
    accentColor: '#f97316',
    themePreset: 'witcher_steel',
    genre: 'action_rpg',
    releaseYear: 2015,
    sortOrder: 5,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_witcher3',
    ...portalExtras('witcher3'),
    maps: [
      {
        gameId: 'witcher3',
        mapId: 'continent',
        name: 'Velen, Novigrad & Toussaint',
        nameAr: 'فيلين ونوفيغراد وتوسان',
        dataFile: './data/maps/witcher3_continent.json',
        dataFiles: ['./data/maps/witcher3_continent.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/witcher3_continent.svg`,
        sourceUrl: `./assets/maps/witcher3_continent.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/witcher3_continent_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/witcher3_continent_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/witcher3_continent_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Northern Realms & Toussaint map for Witcher school gear and hidden contracts.',
        descriptionAr: 'خريطة الممالك الشمالية وتوسان لمعدات المدارس والكنوز.',
      },
    ],
  },
  {
    id: 'cyberpunk2077',
    name: 'Cyberpunk 2077',
    nameAr: 'Cyberpunk 2077 · نايت سيتي',
    shortName: 'Cyberpunk 2077',
    badgeText: 'Night City',
    description:
      'Iconic cyberware, free hypercars, Tarot murals, and Dogtown relic terminals across Night City.',
    descriptionAr:
      'العتاد السيبراني النادر والسيارات المجانية وجداريات التاروت ومحطات دوغتاون في نايت سيتي.',
    accentColor: '#06b6d4',
    themePreset: 'cyberpunk_amber',
    genre: 'open_world',
    releaseYear: 2020,
    sortOrder: 6,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_cyberpunk2077',
    ...portalExtras('cyberpunk2077'),
    maps: [
      {
        gameId: 'cyberpunk2077',
        mapId: 'night_city',
        name: 'Night City & Dogtown',
        nameAr: 'نايت سيتي ودوغتاون',
        dataFile: './data/maps/cyberpunk2077_night_city.json',
        dataFiles: ['./data/maps/cyberpunk2077_night_city.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/cyberpunk_night_city.svg`,
        sourceUrl: `./assets/maps/cyberpunk_night_city.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/cyberpunk_night_city_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/cyberpunk_night_city_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/cyberpunk_night_city_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'High-contrast metro grid map of Night City districts and Badlands tunnels.',
        descriptionAr: 'خريطة مناطق نايت سيتي والضواحي ودوغتاون.',
      },
    ],
  },
  {
    id: 'skyrim',
    name: 'The Elder Scrolls V: Skyrim',
    nameAr: 'Skyrim · سكايرم',
    shortName: 'Skyrim',
    badgeText: 'Tamriel',
    description:
      'Dragon Priest masks, Daedric artifacts, secret merchant chests, and Word Walls.',
    descriptionAr:
      'أقنعة كهنة التنين والقطع الأثرية وجدران الكلمات والصناديق السرية.',
    accentColor: '#94a3b8',
    themePreset: 'skyrim_nordic',
    genre: 'action_rpg',
    releaseYear: 2011,
    sortOrder: 7,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_skyrim',
    ...portalExtras('skyrim'),
    maps: [
      {
        gameId: 'skyrim',
        mapId: 'tamriel_north',
        name: 'Skyrim & Solstheim',
        nameAr: 'سكايرم وسولسثيم',
        dataFile: './data/maps/skyrim_tamriel_north.json',
        dataFiles: ['./data/maps/skyrim_tamriel_north.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/skyrim_tamriel.svg`,
        sourceUrl: `./assets/maps/skyrim_tamriel.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/skyrim_tamriel_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/skyrim_tamriel_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/skyrim_tamriel_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Classic Nordic holds map with dungeon secrets and hidden chests.',
        descriptionAr: 'خريطة مقاطعات سكايرم والكهوف والكنوز المخفية.',
      },
    ],
  },
  {
    id: 'zelda_totk',
    name: 'Zelda: Tears of the Kingdom',
    nameAr: 'زيلدا: دموع المملكة · TOTK',
    shortName: 'Zelda TOTK',
    badgeText: 'Hyrule',
    description:
      'Sky Islands, Hyrule surface shrines, Depths Lightroots, and ancient Zonai schematics.',
    descriptionAr:
      'جزر السماء ومعابد هايرول وجذور النور في الأعماق ومخططات زوناي السرية.',
    accentColor: '#10b981',
    themePreset: 'zelda_zonai',
    genre: 'action_rpg',
    releaseYear: 2023,
    sortOrder: 8,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_zelda_totk',
    ...portalExtras('zelda_totk'),
    maps: [
      {
        gameId: 'zelda_totk',
        mapId: 'hyrule',
        name: 'Hyrule, Sky & Depths',
        nameAr: 'هايرول والسماء والأعماق',
        dataFile: './data/maps/zelda_totk_hyrule.json',
        dataFiles: ['./data/maps/zelda_totk_hyrule.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/zelda_hyrule.svg`,
        sourceUrl: `./assets/maps/zelda_hyrule.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/zelda_hyrule_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/zelda_hyrule_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/zelda_hyrule_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 8000,
        description: 'Multi-layer Hyrule map covering shrines, Korok seeds, and Depths secrets.',
        descriptionAr: 'خريطة هايرول للمعابد ومخططات الأعماق والأسرار.',
      },
    ],
  },
  {
    id: 'starfield',
    name: 'Starfield',
    nameAr: 'Starfield · ستارفيلد',
    shortName: 'Starfield',
    badgeText: 'Settled Systems',
    description:
      'Legendary starship quests, contraband stashes, outpost resources, and Temple anomalies.',
    descriptionAr:
      'مهام السفن الأسطورية ومخازن الموارد والأنظمة النجمية والمزارات الغامضة.',
    accentColor: '#6366f1',
    themePreset: 'cyberpunk_amber',
    genre: 'open_world',
    releaseYear: 2023,
    sortOrder: 9,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_starfield',
    ...portalExtras('starfield'),
    maps: [
      {
        gameId: 'starfield',
        mapId: 'settled_systems',
        name: 'Settled Systems Sector Map',
        nameAr: 'خريطة قطاع الأنظمة المأهولة',
        dataFile: './data/maps/starfield_settled_systems.json',
        dataFiles: ['./data/maps/starfield_settled_systems.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/starfield_systems.svg`,
        sourceUrl: `./assets/maps/starfield_systems.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/starfield_systems_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/starfield_systems_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/starfield_systems_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Sector navigation map for secret ship lairs, temples, and city vendors.',
        descriptionAr: 'خريطة ملاحة قطاع الأنظمة المأهولة ومواقع السفن السرية.',
      },
    ],
  },
  {
    id: 'ghost_of_tsushima',
    name: 'Ghost of Tsushima',
    nameAr: 'Ghost of Tsushima · تسوشيما',
    shortName: 'Tsushima',
    badgeText: 'Iki & Tsushima',
    description:
      'Mythic Tales, Inari Shrines, Bamboo Strikes, and Iki Island crossover armor secrets.',
    descriptionAr:
      'الحكايات الأسطورية وأضرحة الثعالب وتحديات الخيزران وأسرار جزيرة إيكي.',
    accentColor: '#e11d48',
    themePreset: 'witcher_steel',
    genre: 'action_rpg',
    releaseYear: 2020,
    sortOrder: 10,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_ghost_of_tsushima',
    ...portalExtras('ghost_of_tsushima'),
    maps: [
      {
        gameId: 'ghost_of_tsushima',
        mapId: 'tsushima',
        name: 'Tsushima & Iki Island',
        nameAr: 'تسوشيما وجزيرة إيكي',
        dataFile: './data/maps/ghost_of_tsushima_tsushima.json',
        dataFiles: ['./data/maps/ghost_of_tsushima_tsushima.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/tsushima_island.svg`,
        sourceUrl: `./assets/maps/tsushima_island.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/tsushima_island_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/tsushima_island_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/tsushima_island_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Island exploration map for shrines, duels, hot springs, and secret armors.',
        descriptionAr: 'خريطة جزيرة تسوشيما وإيكي للأضرحة والمبارزات والدروع السرية.',
      },
    ],
  },
  {
    id: 'gta_sa',
    name: 'GTA: San Andreas',
    nameAr: 'GTA: San Andreas · سان أندرياس',
    shortName: 'San Andreas',
    badgeText: 'Classic 2004',
    description:
      'Classic 2004 open-world secrets: Area 69 Jetpack, Bigfoot myths, Oysters, and Tags.',
    descriptionAr:
      'أسرار الكلاسيكية الأشهر: النفاثة في المنطقة 69، اللوحات، والمحار، وأساطير الغابات.',
    accentColor: '#f59e0b',
    themePreset: 'gta_vice',
    genre: 'survival_classic',
    releaseYear: 2004,
    sortOrder: 11,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_gta_sa',
    ...portalExtras('gta_sa'),
    maps: [
      {
        gameId: 'gta_sa',
        mapId: 'san_andreas',
        name: 'State of San Andreas',
        nameAr: 'ولاية سان أندرياس',
        dataFile: './data/maps/gta_sa_san_andreas.json',
        dataFiles: ['./data/maps/gta_sa_san_andreas.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/gta_sa_san_andreas.svg`,
        sourceUrl: `./assets/maps/gta_sa_san_andreas.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta_sa_san_andreas_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta_sa_san_andreas_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/gta_sa_san_andreas_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Classic map covering Los Santos, San Fierro, Las Venturas & Area 69.',
        descriptionAr: 'خريطة لوس سانتوس وسان فييرو ولاس فينتوراس والمنطقة 69.',
      },
    ],
  },
  {
    id: 'dayz',
    name: 'DayZ Standalone',
    nameAr: 'DayZ · تشيرناروس وليفونيا',
    shortName: 'DayZ',
    badgeText: 'Chernarus',
    description:
      'Military convoys, Livonia Dambog bunker, helicopter crash routes & NBC loot zones.',
    descriptionAr:
      'القوافل العسكرية وملجأ ليفونيا ومواقع تحطم المروحيات ومناطق الغاز.',
    accentColor: '#84cc16',
    themePreset: 'survival_tactical',
    genre: 'survival_classic',
    releaseYear: 2018,
    sortOrder: 12,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_dayz',
    ...portalExtras('dayz'),
    maps: [
      {
        gameId: 'dayz',
        mapId: 'chernarus',
        name: 'Chernarus & Livonia',
        nameAr: 'تشيرناروس وليفونيا',
        dataFile: './data/maps/dayz_chernarus.json',
        dataFiles: ['./data/maps/dayz_chernarus.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/dayz_chernarus.svg`,
        sourceUrl: `./assets/maps/dayz_chernarus.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/dayz_chernarus_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/dayz_chernarus_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/dayz_chernarus_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Survival loot map for bunkers, medical tents, and vehicle spawns.',
        descriptionAr: 'خريطة البقاء للملاجئ العسكرية والمستشفيات ونقاط المركبات.',
      },
    ],
  },
  {
    id: 'rust',
    name: 'Rust',
    nameAr: 'Rust · جزيرة البقاء',
    shortName: 'Rust',
    badgeText: 'Monuments',
    description:
      'Keycard monument puzzles, Oil Rig strategies, underwater labs & scrap routes.',
    descriptionAr:
      'ألغاز البطاقات في المنشآت ومنصات النفط والمختبرات البحرية ومسارات السكراب.',
    accentColor: '#ea580c',
    themePreset: 'survival_tactical',
    genre: 'survival_classic',
    releaseYear: 2018,
    sortOrder: 13,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_rust',
    ...portalExtras('rust'),
    maps: [
      {
        gameId: 'rust',
        mapId: 'island',
        name: 'Procedural Island & Monuments',
        nameAr: 'الجزيرة والمنشآت العسكرية',
        dataFile: './data/maps/rust_island.json',
        dataFiles: ['./data/maps/rust_island.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/rust_island.svg`,
        sourceUrl: `./assets/maps/rust_island.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rust_island_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rust_island_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/rust_island_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Monument keycard reference & Oil Rig tactical coordinates.',
        descriptionAr: 'خريطة المنشآت العسكرية والبطاقات الملونة ومنصات النفط.',
      },
    ],
  },
  {
    id: 'minecraft',
    name: 'Minecraft',
    nameAr: 'Minecraft · ماينكرافت',
    shortName: 'Minecraft',
    badgeText: 'Overworld',
    description:
      'Ancient Cities, Trial Chambers, Stronghold triangulation, and Nether fortress seeds.',
    descriptionAr:
      'المدن القديمة وغرف التحدي والحصون وبوابات النهاية في عالم ماينكرافت.',
    accentColor: '#22c55e',
    themePreset: 'zelda_zonai',
    genre: 'survival_classic',
    releaseYear: 2011,
    sortOrder: 14,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_minecraft',
    ...portalExtras('minecraft'),
    maps: [
      {
        gameId: 'minecraft',
        mapId: 'overworld',
        name: 'Overworld & Ancient Depths',
        nameAr: 'العالم الرئيسي والأعماق',
        dataFile: './data/maps/minecraft_overworld.json',
        dataFiles: ['./data/maps/minecraft_overworld.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/minecraft_overworld.svg`,
        sourceUrl: `./assets/maps/minecraft_overworld.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/minecraft_overworld_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/minecraft_overworld_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/minecraft_overworld_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Coordinate notebook for Deep Dark cities, Strongholds, and biome secrets.',
        descriptionAr: 'دفتر الإحداثيات للمدن القديمة والحصون والمعالم النادرة.',
      },
    ],
  },
  {
    id: 'assassins_creed',
    name: "Assassin's Creed Series",
    nameAr: "Assassin's Creed · الأسرار والمعابد",
    shortName: "Assassin's Creed",
    badgeText: 'Isu Vaults',
    description:
      'Hidden Isu vaults, Viewpoints, Ancient Tombs, and Codex page coordinates.',
    descriptionAr:
      'معابد الإيسو السرية ونقاط المراقبة والمقابر القديمة وصفحات الكوديكس.',
    accentColor: '#d97706',
    themePreset: 'elden_gold',
    genre: 'action_rpg',
    releaseYear: 2023,
    sortOrder: 15,
    isBuiltIn: true,
    mode: 'community_explore',
    storageNamespace: 'game_assassins_creed',
    ...portalExtras('assassins_creed'),
    maps: [
      {
        gameId: 'assassins_creed',
        mapId: 'world',
        name: 'Isu Vaults & Ancient Tombs',
        nameAr: 'معابد الإيسو والمقابر القديمة',
        dataFile: './data/maps/assassins_creed_world.json',
        dataFiles: ['./data/maps/assassins_creed_world.json'],
        sourceType: 'image_url',
        imageUrl: `./assets/maps/ac_world.svg`,
        sourceUrl: `./assets/maps/ac_world.svg`,
        backupSources: [
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/ac_world_topo.svg`,
                    'label': 'Layer Mirror B'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/ac_world_night.svg`,
                    'label': 'Layer Mirror C'
          },
          {
                    'sourceType': 'image_url',
                    'sourceUrl': `./assets/maps/ac_world_grid.svg`,
                    'label': 'Layer Mirror D'
          }
        ],
        coordWidth: 8000,
        coordHeight: 6000,
        description: 'Interactive map for Isu chambers, viewpoints, and secret armor sets.',
        descriptionAr: 'خريطة غرف الإيسو السرية والدروع والمقابر.',
      },
    ],
  },
];

export const GAMES_BY_ID: Record<string, GameDefinition> = Object.fromEntries(
  GAMES_REGISTRY.map((g) => [g.id, g]),
);

export interface CategoryMeta {
  id: CommunityMarkerCategory;
  labelEn: string;
  labelAr: string;
  color: string;
  glyph: string;
}

export const COMMUNITY_CATEGORIES: CategoryMeta[] = [
  {
    id: 'secret',
    labelEn: 'Secrets',
    labelAr: 'أسرار',
    color: '#a855f7',
    glyph: 'S',
  },
  {
    id: 'treasure',
    labelEn: 'Treasures',
    labelAr: 'كنوز',
    color: '#f59e0b',
    glyph: 'T',
  },
  {
    id: 'mystery',
    labelEn: 'Mysteries',
    labelAr: 'ألغاز',
    color: '#06b6d4',
    glyph: '?',
  },
  {
    id: 'rare_vehicle',
    labelEn: 'Rare Vehicles',
    labelAr: 'سيارات نادرة',
    color: '#ec4899',
    glyph: 'V',
  },
  {
    id: 'weapon',
    labelEn: 'Weapons',
    labelAr: 'أسلحة',
    color: '#ef4444',
    glyph: 'W',
  },
  {
    id: 'container_poi',
    labelEn: 'Containers & POIs',
    labelAr: 'حاويات ومواقع مهمة',
    color: '#10b981',
    glyph: 'C',
  },
];

export const CATEGORY_META_BY_ID: Record<CommunityMarkerCategory, CategoryMeta> =
  Object.fromEntries(COMMUNITY_CATEGORIES.map((c) => [c.id, c])) as Record<
    CommunityMarkerCategory,
    CategoryMeta
  >;
