import {
  LOCKED_TERRAIN_TRUTH,
  MORTAR_TRUTH_ATTRIBUTION,
} from './mortarTruthConfig';

export type ArmaTerrainId = 'everon' | 'arland' | 'kolguyev';

export interface ArmaTerrainFeature {
  x: number; // meters West -> East
  y: number; // meters South -> North
  amplitude: number; // + peak / - depression in meters
  sigmaX: number; // spread in meters
  sigmaY: number;
  rotationRad?: number;
}

export interface ArmaLandmarkPoi {
  id: string;
  nameEn: string;
  nameAr: string;
  kind: 'town' | 'airfield' | 'peak' | 'base' | 'harbor' | 'valley' | 'resource';
  x: number; // meters
  y: number; // meters
  elevM?: number; // real ASL elevation in meters from terrain catalog
  buildingHeightM?: number; // roof / tower offset if elevated position
}

export interface ArmaRoadPath {
  id: string;
  kind: 'highway' | 'secondary' | 'runway';
  points: Array<[number, number]>; // [xMeters, yMeters]
}

export interface ArmaTerrainSpec {
  id: ArmaTerrainId;
  nameEn: string;
  nameAr: string;
  subtitleEn: string;
  subtitleAr: string;
  versionTag: string;
  worldSizeMeters: number; // Square terrain extent (0..worldSizeMeters)
  landAreaKm2: number;
  metersPerMajorGrid: number; // 1000m (1 km grid squares)
  metersPerMinorGrid: number; // 100m sub-grid
  boundsLabel: {
    north: string;
    south: string;
    east: string;
    west: string;
  };
  defaultMortar: { x: number; y: number };
  defaultTarget: { x: number; y: number };
  maxPeakM: number;
  coastlinePolygons: Array<Array<[number, number]>>; // [xMeters, yMeters] land outlines
  waterBasins: Array<{ x: number; y: number; rx: number; ry: number }>;
  roads: ArmaRoadPath[];
  elevationFeatures: ArmaTerrainFeature[];
  baseLandElevationM: number;
  pois: ArmaLandmarkPoi[];
  optionalTileTemplate?: {
    topo: string;
    sat: string;
    maxZoom: number;
    attribution: string;
  };
}

export const ARMA_REFORGER_MAPS: Record<ArmaTerrainId, ArmaTerrainSpec> = {
  everon: {
    id: 'everon',
    nameEn: 'Everon',
    nameAr: 'إيفرون (Everon)',
    subtitleEn: '51 km² Island · Hills, Forests & Coastline',
    subtitleAr: 'حوالي 51 كم² · تلال وغابات وسواحل (12.8 × 12.8 كم)',
    versionTag: 'Official 1.0–1.6',
    worldSizeMeters: LOCKED_TERRAIN_TRUTH.everon.worldSizeMeters,
    landAreaKm2: LOCKED_TERRAIN_TRUTH.everon.landAreaKm2,
    metersPerMajorGrid: 1000,
    metersPerMinorGrid: 100,
    boundsLabel: {
      north: '12,800m N',
      south: '0m S',
      east: '12,800m E',
      west: '0m W',
    },
    defaultMortar: { x: 4776, y: 7087 }, // Montignac (EnfusionMapMaker)
    defaultTarget: { x: 5761, y: 7062 }, // Entre-Deux (EnfusionMapMaker)
    maxPeakM: 356,
    baseLandElevationM: 28,
    coastlinePolygons: [
      [
        [920, 5600],
        [980, 6220],
        [1350, 7250],
        [2400, 8850],
        [3700, 10200],
        [4150, 12020],
        [4950, 12280],
        [5620, 12120],
        [5850, 11250],
        [6500, 9950],
        [7550, 9100],
        [8100, 7650],
        [9250, 6200],
        [10150, 4600],
        [10650, 2450],
        [9900, 1150],
        [8150, 1300],
        [6800, 1950],
        [5300, 2850],
        [4100, 3550],
        [2650, 4150],
        [1450, 4800],
      ],
    ],
    waterBasins: [
      { x: 6350, y: 4950, rx: 420, ry: 280 }, // Central valley lake depression
      { x: 8900, y: 1900, rx: 350, ry: 240 }, // South-east cove
    ],
    roads: [
      {
        id: 'everon_main_spine',
        kind: 'highway',
        points: [
          [4893, 11801],
          [4501, 10776],
          [4518, 9468],
          [4949, 9076],
          [4776, 7087],
          [5488, 6083],
          [5256, 5341],
          [5137, 4010],
        ],
      },
      {
        id: 'everon_east_coast',
        kind: 'secondary',
        points: [
          [4776, 7087],
          [5761, 7062],
          [7088, 6012],
          [7457, 4737],
          [8826, 2746],
          [9689, 1558],
        ],
      },
      {
        id: 'everon_west_spur',
        kind: 'secondary',
        points: [
          [1281, 5947],
          [2847, 6340],
          [4128, 7792],
          [4776, 7087],
        ],
      },
      {
        id: 'everon_airstrip',
        kind: 'runway',
        points: [
          [4480, 11860],
          [5280, 11740],
        ],
      },
    ],
    elevationFeatures: [
      { x: 4820, y: 7250, amplitude: 324, sigmaX: 1150, sigmaY: 980 }, // Montfort Peak (~352m)
      { x: 5761, y: 7062, amplitude: 158, sigmaX: 900, sigmaY: 850 }, // Entre-Deux plateau
      { x: 5488, y: 6083, amplitude: 144, sigmaX: 850, sigmaY: 900 }, // Provins ridge
      { x: 7457, y: 4737, amplitude: 136, sigmaX: 1050, sigmaY: 950 }, // Levie ridge
      { x: 4949, y: 9076, amplitude: 96, sigmaX: 950, sigmaY: 900 }, // Tyrone heights
      { x: 7088, y: 6012, amplitude: 66, sigmaX: 950, sigmaY: 850 }, // Chotain hills
      { x: 6350, y: 4950, amplitude: -118, sigmaX: 650, sigmaY: 540 }, // Central valley depression
      { x: 9689, y: 1558, amplitude: -12, sigmaX: 800, sigmaY: 700 }, // Saint-Pierre coastal harbor
      { x: 4893, y: 11801, amplitude: -8, sigmaX: 900, sigmaY: 700 }, // Northern Airfield flatland
    ],
    pois: [
      { id: 'ev_montfort', nameEn: 'Montfort Peak (Tower)', nameAr: 'قمة مونتفورت (البرج)', kind: 'peak', x: 4820, y: 7250, elevM: 501, buildingHeightM: 18 },
      { id: 'ev_montignac', nameEn: 'Montignac', nameAr: 'مونتينياك', kind: 'town', x: 4776, y: 7087, elevM: 498, buildingHeightM: 10 },
      { id: 'ev_entredeux', nameEn: 'Entre-Deux', nameAr: 'أونتر دو', kind: 'town', x: 5761, y: 7062, elevM: 513, buildingHeightM: 12 },
      { id: 'ev_saint_pierre', nameEn: 'St Pierre', nameAr: 'ميناء سانت بيير', kind: 'harbor', x: 9689, y: 1558, elevM: 15, buildingHeightM: 9 },
      { id: 'ev_morton', nameEn: 'Morton', nameAr: 'مورتون', kind: 'harbor', x: 5137, y: 4010, elevM: 44, buildingHeightM: 8 },
      { id: 'ev_tyrone', nameEn: 'Tyrone', nameAr: 'تايرون', kind: 'town', x: 4949, y: 9076, elevM: 189, buildingHeightM: 8 },
      { id: 'ev_figari', nameEn: 'Figari', nameAr: 'فيغاري', kind: 'town', x: 5256, y: 5341, elevM: 184 },
      { id: 'ev_provins', nameEn: 'Provins', nameAr: 'بروفان', kind: 'town', x: 5488, y: 6083, elevM: 399 },
      { id: 'ev_lamentin', nameEn: 'Lamentin', nameAr: 'لامانتان', kind: 'harbor', x: 1281, y: 5947, elevM: 35 },
      { id: 'ev_chotain', nameEn: 'Chotain', nameAr: 'شوتان', kind: 'town', x: 7088, y: 6012, elevM: 214 },
      { id: 'ev_levie', nameEn: 'Levie', nameAr: 'ليفي', kind: 'town', x: 7457, y: 4737, elevM: 160, buildingHeightM: 10 },
      { id: 'ev_regina', nameEn: 'Regina', nameAr: 'ريجينا', kind: 'town', x: 7188, y: 2312, elevM: 32 },
      { id: 'ev_durras', nameEn: 'Durras', nameAr: 'دوراس', kind: 'town', x: 8826, y: 2746, elevM: 28 },
      { id: 'ev_gravette', nameEn: 'Gravette', nameAr: 'غرافيت', kind: 'town', x: 4128, y: 7792, elevM: 308 },
      { id: 'ev_villeneuve', nameEn: 'Villeneuve', nameAr: 'فيلنوف', kind: 'town', x: 2847, y: 6340, elevM: 72 },
      { id: 'ev_camurac', nameEn: 'Camurac', nameAr: 'كاموراك', kind: 'town', x: 6594, y: 3117, elevM: 96 },
      { id: 'ev_kermovan', nameEn: 'Kermovan', nameAr: 'كيرموفان', kind: 'town', x: 6359, y: 9669, elevM: 48 },
      { id: 'ev_meaux', nameEn: 'Meaux', nameAr: 'مو (Meaux)', kind: 'town', x: 4518, y: 9468, elevM: 136 },
      { id: 'ev_st_phillipe', nameEn: 'St Phillipe', nameAr: 'سانت فيليب', kind: 'town', x: 4501, y: 10776, elevM: 36 },
      { id: 'ev_powerplant', nameEn: 'Power Plant', nameAr: 'محطة الطاقة', kind: 'base', x: 5827, y: 9787, elevM: 80 },
      { id: 'ev_andres', nameEn: 'Andres Beacon', nameAr: 'منارة أندريس', kind: 'peak', x: 6844, y: 8191, elevM: 115, buildingHeightM: 14 },
      { id: 'ev_quarry', nameEn: 'Quarry', nameAr: 'المقلع الصخري', kind: 'base', x: 8787, y: 3913, elevM: 74 },
      { id: 'ev_airfield', nameEn: 'Airport (North Airfield)', nameAr: 'المطار العسكري الشمالي', kind: 'airfield', x: 4893, y: 11801, elevM: 18, buildingHeightM: 11 },
      { id: 'ev_chotain_base', nameEn: 'Coastal Base Chotain', nameAr: 'قاعدة شوتان الساحلية', kind: 'base', x: 7444, y: 6698, elevM: 145 },
      { id: 'ev_levie_base', nameEn: 'Military Base Levie', nameAr: 'قاعدة ليفي العسكرية', kind: 'base', x: 7477, y: 4302, elevM: 143 },
      { id: 'ev_hospital', nameEn: 'Military Hospital', nameAr: 'المستشفى العسكري', kind: 'base', x: 3905, y: 8450, elevM: 190 },
      { id: 'ev_lamentin_base', nameEn: 'Coastal Base Lamentin', nameAr: 'قاعدة لامانتان الساحلية', kind: 'base', x: 1063, y: 6048, elevM: 26 },
      { id: 'ev_morton_base', nameEn: 'Coastal Base Morton', nameAr: 'قاعدة مورتون الساحلية', kind: 'base', x: 4957, y: 3876, elevM: 38 },
      { id: 'ev_res_farm', nameEn: 'Farm (Resource Depot)', nameAr: 'مستودع المزرعة (موارد)', kind: 'resource', x: 5010, y: 9964, elevM: 58 },
      { id: 'ev_res_gorey', nameEn: 'Gorey (Resource Depot)', nameAr: 'مستودع غوري (موارد)', kind: 'resource', x: 4845, y: 8089, elevM: 212 },
      { id: 'ev_res_sawmill', nameEn: 'Sawmill (Resource Depot)', nameAr: 'مستودع المنشرة (موارد)', kind: 'resource', x: 3114, y: 5222, elevM: 88 },
      { id: 'ev_res_chotain_ind', nameEn: 'Chotain Industrial (Resource Depot)', nameAr: 'مستودع شوتان الصناعي (موارد)', kind: 'resource', x: 6456, y: 6487, elevM: 195 },
      { id: 'ev_res_hillside', nameEn: 'Hillside (Resource Depot)', nameAr: 'مستودع التلة (موارد)', kind: 'resource', x: 6918, y: 4450, elevM: 135 },
      { id: 'ev_valley', nameEn: 'Central Reservoir Basin', nameAr: 'منخفض الوادي المركزي', kind: 'valley', x: 6350, y: 4950, elevM: 49 },
    ],
    optionalTileTemplate: {
      topo: LOCKED_TERRAIN_TRUTH.everon.tileTemplate,
      sat: LOCKED_TERRAIN_TRUTH.everon.tileTemplate,
      maxZoom: LOCKED_TERRAIN_TRUTH.everon.maxZoom,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    },
  },

  arland: {
    id: 'arland',
    nameEn: 'Arland',
    nameAr: 'أرلاند (Arland)',
    subtitleEn: '10 km² Compact Island · Airfield & Fast Fire Zones',
    subtitleAr: 'جزيرة صغيرة ~10 كم² · المطار والمناطق المتقاربة (4.1 × 4.1 كم)',
    versionTag: 'Official Conflict Island',
    worldSizeMeters: LOCKED_TERRAIN_TRUTH.arland.worldSizeMeters,
    landAreaKm2: LOCKED_TERRAIN_TRUTH.arland.landAreaKm2,
    metersPerMajorGrid: 1000,
    metersPerMinorGrid: 100,
    boundsLabel: {
      north: '4,096m N',
      south: '0m S',
      east: '4,096m E',
      west: '0m W',
    },
    defaultMortar: { x: 1413, y: 1858 }, // Military Training Base (inland center of Arland)
    defaultTarget: { x: 2777, y: 1624 }, // Arleville (EnfusionMapMaker)
    maxPeakM: 172,
    baseLandElevationM: 22,
    coastlinePolygons: [
      [
        [520, 1450],
        [680, 2980],
        [1220, 3280],
        [2240, 3420],
        [3380, 3280],
        [3560, 2450],
        [3420, 1420],
        [2780, 940],
        [1840, 820],
        [880, 980],
      ],
    ],
    waterBasins: [{ x: 1920, y: 1460, rx: 220, ry: 150 }],
    roads: [
      {
        id: 'arland_airfield_runway',
        kind: 'runway',
        points: [
          [780, 2910],
          [1480, 2860],
        ],
      },
      {
        id: 'arland_ring_road',
        kind: 'highway',
        points: [
          [920, 1120],
          [1413, 1858],
          [947, 2896],
          [2209, 2909],
          [3169, 2796],
          [2777, 1624],
          [2293, 1224],
          [1413, 1858],
        ],
      },
    ],
    elevationFeatures: [
      { x: 2507, y: 2267, amplitude: 146, sigmaX: 480, sigmaY: 420 }, // Signal Hill (~168m)
      { x: 2209, y: 2909, amplitude: 74, sigmaX: 420, sigmaY: 380 }, // Farm Ridge
      { x: 2777, y: 1624, amplitude: 52, sigmaX: 460, sigmaY: 420 }, // Arleville
      { x: 3169, y: 2796, amplitude: 38, sigmaX: 420, sigmaY: 360 }, // Beauregard
      { x: 947, y: 2896, amplitude: -4, sigmaX: 520, sigmaY: 320 }, // Flat Airfield tarmac
      { x: 2293, y: 1224, amplitude: -18, sigmaX: 280, sigmaY: 220 }, // Moss Hill basin
    ],
    pois: [
      { id: 'ar_airfield', nameEn: 'Airport Base', nameAr: 'قاعدة مطار أرلاند', kind: 'airfield', x: 947, y: 2896, elevM: 18, buildingHeightM: 14 },
      { id: 'ar_arleville', nameEn: 'Arleville', nameAr: 'أرلفيل', kind: 'town', x: 2777, y: 1624, elevM: 109, buildingHeightM: 8 },
      { id: 'ar_beauregard', nameEn: 'Beauregard', nameAr: 'بورغارد', kind: 'town', x: 3169, y: 2796, elevM: 98, buildingHeightM: 8 },
      { id: 'ar_signal_hill', nameEn: 'Signal Hill', nameAr: 'تلة الإشارة', kind: 'peak', x: 2507, y: 2267, elevM: 198, buildingHeightM: 6 },
      { id: 'ar_training', nameEn: 'Military Training Base', nameAr: 'قاعدة التدريب العسكري', kind: 'base', x: 1413, y: 1858, elevM: 33, buildingHeightM: 9 },
      { id: 'ar_farm', nameEn: 'Farm', nameAr: 'المزرعة الشمالية', kind: 'town', x: 2209, y: 2909, elevM: 135 },
      { id: 'ar_moss_hill', nameEn: 'Moss Hill', nameAr: 'تلة موس', kind: 'valley', x: 2293, y: 1224, elevM: 30 },
    ],
    optionalTileTemplate: {
      topo: LOCKED_TERRAIN_TRUTH.arland.tileTemplate,
      sat: LOCKED_TERRAIN_TRUTH.arland.tileTemplate,
      maxZoom: LOCKED_TERRAIN_TRUTH.arland.maxZoom,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    },
  },

  kolguyev: {
    id: 'kolguyev',
    nameEn: 'Kolguyev (Update 1.6)',
    nameAr: 'كولغوييف (تحديث 1.6)',
    subtitleEn: '50 km² Volcanic Alpine Ridge · High-Relief ΔH Terrain',
    subtitleAr: 'تضاريس جبلية وصخرية وبركانية ~50 كم² (تحديث 1.6)',
    versionTag: 'Update 1.6 Terrain',
    worldSizeMeters: LOCKED_TERRAIN_TRUTH.kolguyev.worldSizeMeters,
    landAreaKm2: LOCKED_TERRAIN_TRUTH.kolguyev.landAreaKm2,
    metersPerMajorGrid: 1000,
    metersPerMinorGrid: 100,
    boundsLabel: {
      north: '12,800m N',
      south: '0m S',
      east: '12,800m E',
      west: '0m W',
    },
    defaultMortar: { x: 4950, y: 5120 }, // Black Basalt Pass
    defaultTarget: { x: 6240, y: 6480 }, // Caldera Peak (+ΔH uphill demo)
    maxPeakM: 518,
    baseLandElevationM: 45,
    coastlinePolygons: [
      [
        [1500, 3200],
        [1900, 6100],
        [2850, 8800],
        [4450, 11350],
        [6650, 11400],
        [8750, 9600],
        [10550, 7450],
        [10950, 4800],
        [9450, 2150],
        [7200, 1450],
        [4200, 1750],
        [2350, 2350],
      ],
    ],
    waterBasins: [
      { x: 6520, y: 5940, rx: 460, ry: 340 }, // Volcanic crater depression
      { x: 7940, y: 4420, rx: 520, ry: 360 }, // Thermal rift valley
    ],
    roads: [
      {
        id: 'kol_alpine_highway',
        kind: 'highway',
        points: [
          [5180, 10750],
          [4380, 7420],
          [4950, 5120],
          [3640, 3260],
          [6820, 2380],
        ],
      },
      {
        id: 'kol_east_mining',
        kind: 'secondary',
        points: [
          [4950, 5120],
          [7940, 4420],
          [9420, 6240],
          [5180, 10750],
        ],
      },
      {
        id: 'kol_airstrip',
        kind: 'runway',
        points: [
          [3180, 3260],
          [4120, 3260],
        ],
      },
    ],
    elevationFeatures: [
      { x: 6240, y: 6480, amplitude: 468, sigmaX: 1300, sigmaY: 1180 }, // Volcanic Caldera Summit (~512m)
      { x: 4380, y: 7420, amplitude: 348, sigmaX: 1100, sigmaY: 1000 }, // Nogova Alpine Ridge (~394m)
      { x: 4950, y: 5120, amplitude: 274, sigmaX: 980, sigmaY: 920 }, // Black Basalt Pass
      { x: 9420, y: 6240, amplitude: 184, sigmaX: 1050, sigmaY: 950 }, // East Mining Quarry Heights
      { x: 6820, y: 2380, amplitude: 150, sigmaX: 1150, sigmaY: 950 }, // South Rocky Plateau
      { x: 6520, y: 5940, amplitude: -285, sigmaX: 520, sigmaY: 460 }, // Deep Volcanic Crater Depression
      { x: 7940, y: 4420, amplitude: -92, sigmaX: 820, sigmaY: 640 }, // Thermal Rift Valley
      { x: 5180, y: 10750, amplitude: -30, sigmaX: 900, sigmaY: 700 }, // Port North coast
      { x: 3640, y: 3260, amplitude: -18, sigmaX: 850, sigmaY: 700 }, // Airstrip tarmac
    ],
    pois: [
      { id: 'kl_caldera_peak', nameEn: 'Mount Kolguyev Caldera Peak', nameAr: 'قمة فوهة بركان كولغوييف', kind: 'peak', x: 6240, y: 6480, elevM: 484, buildingHeightM: 15 },
      { id: 'kl_crater_basin', nameEn: 'Volcanic Crater Basin', nameAr: 'حوض الفوهة البركانية المنخفض', kind: 'valley', x: 6520, y: 5940, elevM: 233 },
      { id: 'kl_nogova_ridge', nameEn: 'Nogova Alpine Ridge', nameAr: 'سلسلة مرتفعات نوغوفا', kind: 'peak', x: 4380, y: 7420, elevM: 522, buildingHeightM: 10 },
      { id: 'kl_basalt_pass', nameEn: 'Black Basalt Pass', nameAr: 'ممر البازلت الأسود', kind: 'base', x: 4950, y: 5120, elevM: 485, buildingHeightM: 6 },
      { id: 'kl_port_north', nameEn: 'Port North Naval Pier', nameAr: 'الميناء الشمالي البحري', kind: 'harbor', x: 5180, y: 10750, elevM: 16, buildingHeightM: 12 },
      { id: 'kl_east_mine', nameEn: 'East Basalt Mining Complex', nameAr: 'مجمع التعدين الشرقي', kind: 'base', x: 9420, y: 6240, elevM: 247, buildingHeightM: 18 },
      { id: 'kl_south_plateau', nameEn: 'South Rocky Plateau', nameAr: 'الهضبة الصخرية الجنوبية', kind: 'town', x: 6820, y: 2380, elevM: 196 },
      { id: 'kl_thermal_valley', nameEn: 'Thermal Rift Valley', nameAr: 'وادي الصدع الحراري', kind: 'valley', x: 7940, y: 4420, elevM: 6 },
      { id: 'kl_airstrip', nameEn: 'Kolguyev Forward Airstrip', nameAr: 'مهبط كولغوييف الأمامي', kind: 'airfield', x: 3640, y: 3260, elevM: 50, buildingHeightM: 10 },
    ],
    optionalTileTemplate: {
      topo: LOCKED_TERRAIN_TRUTH.kolguyev.tileTemplate,
      sat: LOCKED_TERRAIN_TRUTH.kolguyev.tileTemplate,
      maxZoom: LOCKED_TERRAIN_TRUTH.kolguyev.maxZoom,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    },
  },
};

export const ARMA_TERRAIN_LIST: ArmaTerrainSpec[] = [
  ARMA_REFORGER_MAPS.everon,
  ARMA_REFORGER_MAPS.arland,
  ARMA_REFORGER_MAPS.kolguyev,
];

function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointOnLand(terrainId: ArmaTerrainId, xMeters: number, yMeters: number): boolean {
  const spec = ARMA_REFORGER_MAPS[terrainId];
  return spec.coastlinePolygons.some((poly) => pointInPolygon(xMeters, yMeters, poly));
}

export function clampGameCoordsToWorld(
  terrainId: ArmaTerrainId,
  xMeters: number,
  yMeters: number,
  worldSizeOverride?: number,
): { x: number; y: number } {
  const spec = ARMA_REFORGER_MAPS[terrainId] || ARMA_REFORGER_MAPS.everon;
  const maxWorld =
    worldSizeOverride && Number.isFinite(worldSizeOverride) && worldSizeOverride > 0
      ? worldSizeOverride
      : spec.worldSizeMeters;
  const safeX = Number.isFinite(xMeters) ? xMeters : spec.defaultMortar.x;
  const safeY = Number.isFinite(yMeters) ? yMeters : spec.defaultMortar.y;
  return {
    x: Math.max(0, Math.min(maxWorld, Math.round(safeX))),
    y: Math.max(0, Math.min(maxWorld, Math.round(safeY))),
  };
}

function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

export interface TerrainElevationSample {
  elevM: number;
  method: 'idw' | 'sea' | 'baseline';
  isEstimatedElevation: boolean;
  nearestPoiNameEn?: string;
  nearestPoiNameAr?: string;
  nearestDistM?: number;
}

function sampleBaselineTopographyM(
  spec: ArmaTerrainSpec,
  clampedX: number,
  clampedY: number,
): number {
  let h = spec.baseLandElevationM;

  // Deterministic multi-feature topographic Gaussians (peaks + craters/valleys)
  for (const feat of spec.elevationFeatures) {
    const dx = clampedX - feat.x;
    const dy = clampedY - feat.y;
    const exponent = -(
      (dx * dx) / (2 * feat.sigmaX * feat.sigmaX) +
      (dy * dy) / (2 * feat.sigmaY * feat.sigmaY)
    );
    h += feat.amplitude * Math.exp(exponent);
  }

  // Gentle long-wavelength terrain undulation without artificial short-range spikes
  const freqScale = Math.max(0.45, spec.worldSizeMeters / 12800);
  const gentleRoll =
    Math.sin(clampedX / (1450 * freqScale)) * Math.cos(clampedY / (1350 * freqScale)) * 1.4;
  h += gentleRoll;

  // Water/depression basins pull elevation closer to basin floor
  for (const basin of spec.waterBasins) {
    const normDistSq =
      ((clampedX - basin.x) / basin.rx) ** 2 + ((clampedY - basin.y) / basin.ry) ** 2;
    if (normDistSq < 1.2) {
      h -= 12 * Math.exp(-normDistSq * 2);
    }
  }

  return Math.max(0, h);
}

/**
 * Samples deterministic Above-Sea-Level (ASL) terrain height in meters at any (xMeters, yMeters)
 * using smooth Inverse Distance Weighting (IDW) over terrain elevation anchors, blended with
 * graded flat airfield runway corridors and the island's topographic ridge/basin model.
 */
export function sampleTerrainElevationDetailed(
  terrainId: ArmaTerrainId,
  xMeters: number,
  yMeters: number,
  referencePois?: ArmaLandmarkPoi[],
): TerrainElevationSample {
  const spec = ARMA_REFORGER_MAPS[terrainId];
  const clampedX = Math.max(0, Math.min(spec.worldSizeMeters, xMeters));
  const clampedY = Math.max(0, Math.min(spec.worldSizeMeters, yMeters));

  const onLand = isPointOnLand(terrainId, clampedX, clampedY);
  if (!onLand) {
    return { elevM: 0, method: 'sea', isEstimatedElevation: false };
  }

  const baselineH = sampleBaselineTopographyM(spec, clampedX, clampedY);
  const candidatePois = (
    referencePois && referencePois.some((p) => typeof p.elevM === 'number' && Number.isFinite(p.elevM))
      ? referencePois
      : spec.pois
  ).filter((p): p is ArmaLandmarkPoi & { elevM: number } => typeof p.elevM === 'number' && Number.isFinite(p.elevM));

  if (candidatePois.length === 0) {
    return {
      elevM: Math.max(0, Math.round(baselineH)),
      method: 'baseline',
      isEstimatedElevation: true,
    };
  }

  // Smooth IDW floor prevents sudden artificial cliffs while preserving valley & peak anchor accuracy
  const smoothR = Math.max(85, spec.worldSizeMeters * 0.007);
  const smoothRSq = smoothR * smoothR;

  let weightedSum = 0;
  let totalWeight = 0;
  let nearestPoi: (ArmaLandmarkPoi & { elevM: number }) | null = null;
  let nearestDist = Infinity;

  for (const poi of candidatePois) {
    const dist = Math.hypot(clampedX - poi.x, clampedY - poi.y);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestPoi = poi;
    }
    const w = 1 / (dist * dist + smoothRSq);
    weightedSum += w * poi.elevM;
    totalWeight += w;
  }

  const idwH = totalWeight > 0 ? weightedSum / totalWeight : baselineH;
  const charRadius = Math.max(950, spec.worldSizeMeters * 0.16);
  const idwConfidence = 1 / (1 + Math.pow(nearestDist / charRadius, 2));
  let blendedH = idwH * idwConfidence + baselineH * (1 - idwConfidence);

  // Grade flat airfield runways and surrounding tarmac aprons smoothly (eliminates 40m->61m cliff jumps)
  const runwayRoads = spec.roads.filter((r) => r.kind === 'runway' && r.points.length >= 2);
  if (runwayRoads.length > 0) {
    let minRunwayDist = Infinity;
    let runwayMidX = clampedX;
    let runwayMidY = clampedY;
    for (const road of runwayRoads) {
      for (let i = 0; i < road.points.length - 1; i += 1) {
        const [ax, ay] = road.points[i];
        const [bx, by] = road.points[i + 1];
        const d = pointToSegmentDistance(clampedX, clampedY, ax, ay, bx, by);
        if (d < minRunwayDist) {
          minRunwayDist = d;
          runwayMidX = (ax + bx) / 2;
          runwayMidY = (ay + by) / 2;
        }
      }
    }

    if (minRunwayDist < 1250) {
      const airfieldPois = candidatePois.filter((p) => p.kind === 'airfield');
      const targetAnchorPool = airfieldPois.length > 0 ? airfieldPois : candidatePois;
      let closestAirfield = targetAnchorPool[0];
      let closestAirfieldDist = Infinity;
      for (const ap of targetAnchorPool) {
        const d = Math.hypot(runwayMidX - ap.x, runwayMidY - ap.y);
        if (d < closestAirfieldDist) {
          closestAirfieldDist = d;
          closestAirfield = ap;
        }
      }
      const corridorHalfWidth = 220;
      const taperSigma = 460;
      const flatAlpha =
        minRunwayDist <= corridorHalfWidth
          ? 1
          : Math.exp(-Math.pow((minRunwayDist - corridorHalfWidth) / taperSigma, 2));
      blendedH = closestAirfield.elevM * flatAlpha + blendedH * (1 - flatAlpha);
    }
  }

  return {
    elevM: Math.max(0, Math.round(blendedH)),
    method: 'idw',
    isEstimatedElevation: true,
    nearestPoiNameEn: nearestPoi?.nameEn,
    nearestPoiNameAr: nearestPoi?.nameAr,
    nearestDistM: Math.round(nearestDist),
  };
}

export function sampleTerrainElevationM(
  terrainId: ArmaTerrainId,
  xMeters: number,
  yMeters: number,
  referencePois?: ArmaLandmarkPoi[],
): number {
  return sampleTerrainElevationDetailed(terrainId, xMeters, yMeters, referencePois).elevM;
}

export function formatArmaGridCoord(xMeters: number, yMeters: number): {
  grid4x4: string;
  easting4: string;
  northing4: string;
  gridKmLabel: string;
} {
  const safeX = Math.max(0, Math.round(xMeters));
  const safeY = Math.max(0, Math.round(yMeters));
  const easting4 = String(Math.floor(safeX / 10)).padStart(4, '0');
  const northing4 = String(Math.floor(safeY / 10)).padStart(4, '0');
  const eastingKm = String(Math.floor(safeX / 100)).padStart(3, '0');
  const northingKm = String(Math.floor(safeY / 100)).padStart(3, '0');
  return {
    grid4x4: `${easting4} / ${northing4}`,
    easting4,
    northing4,
    gridKmLabel: `${eastingKm} ${northingKm}`,
  };
}

