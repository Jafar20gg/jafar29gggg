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
    worldSizeMeters: 12800,
    landAreaKm2: 51,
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
        [4350, 11880],
        [5250, 12050],
        [5720, 11250],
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
      { id: 'ev_montfort', nameEn: 'Montfort Peak (Tower)', nameAr: 'قمة مونتفورت (البرج)', kind: 'peak', x: 4820, y: 7250, buildingHeightM: 18 },
      { id: 'ev_montignac', nameEn: 'Montignac', nameAr: 'مونتينياك', kind: 'town', x: 4776, y: 7087, buildingHeightM: 10 },
      { id: 'ev_entredeux', nameEn: 'Entre-Deux', nameAr: 'أونتر دو', kind: 'town', x: 5761, y: 7062, buildingHeightM: 12 },
      { id: 'ev_saint_pierre', nameEn: 'St Pierre', nameAr: 'ميناء سانت بيير', kind: 'harbor', x: 9689, y: 1558, buildingHeightM: 9 },
      { id: 'ev_morton', nameEn: 'Morton', nameAr: 'مورتون', kind: 'harbor', x: 5137, y: 4010, buildingHeightM: 8 },
      { id: 'ev_tyrone', nameEn: 'Tyrone', nameAr: 'تايرون', kind: 'town', x: 4949, y: 9076, buildingHeightM: 8 },
      { id: 'ev_figari', nameEn: 'Figari', nameAr: 'فيغاري', kind: 'town', x: 5256, y: 5341 },
      { id: 'ev_provins', nameEn: 'Provins', nameAr: 'بروفان', kind: 'town', x: 5488, y: 6083 },
      { id: 'ev_lamentin', nameEn: 'Lamentin', nameAr: 'لامانتان', kind: 'harbor', x: 1281, y: 5947 },
      { id: 'ev_chotain', nameEn: 'Chotain', nameAr: 'شوتان', kind: 'town', x: 7088, y: 6012 },
      { id: 'ev_levie', nameEn: 'Levie', nameAr: 'ليفي', kind: 'town', x: 7457, y: 4737, buildingHeightM: 10 },
      { id: 'ev_regina', nameEn: 'Regina', nameAr: 'ريجينا', kind: 'town', x: 7188, y: 2312 },
      { id: 'ev_durras', nameEn: 'Durras', nameAr: 'دوراس', kind: 'town', x: 8826, y: 2746 },
      { id: 'ev_gravette', nameEn: 'Gravette', nameAr: 'غرافيت', kind: 'town', x: 4128, y: 7792 },
      { id: 'ev_villeneuve', nameEn: 'Villeneuve', nameAr: 'فيلنوف', kind: 'town', x: 2847, y: 6340 },
      { id: 'ev_camurac', nameEn: 'Camurac', nameAr: 'كاموراك', kind: 'town', x: 6594, y: 3117 },
      { id: 'ev_kermovan', nameEn: 'Kermovan', nameAr: 'كيرموفان', kind: 'town', x: 6359, y: 9669 },
      { id: 'ev_meaux', nameEn: 'Meaux', nameAr: 'مو (Meaux)', kind: 'town', x: 4518, y: 9468 },
      { id: 'ev_st_phillipe', nameEn: 'St Phillipe', nameAr: 'سانت فيليب', kind: 'town', x: 4501, y: 10776 },
      { id: 'ev_powerplant', nameEn: 'Power Plant', nameAr: 'محطة الطاقة', kind: 'base', x: 5827, y: 9787 },
      { id: 'ev_andres', nameEn: 'Andres Beacon', nameAr: 'منارة أندريس', kind: 'peak', x: 6844, y: 8191, buildingHeightM: 14 },
      { id: 'ev_quarry', nameEn: 'Quarry', nameAr: 'المقلع الصخري', kind: 'base', x: 8787, y: 3913 },
      { id: 'ev_airfield', nameEn: 'Airport (North Airfield)', nameAr: 'المطار العسكري الشمالي', kind: 'airfield', x: 4893, y: 11801, buildingHeightM: 11 },
      { id: 'ev_chotain_base', nameEn: 'Coastal Base Chotain', nameAr: 'قاعدة شوتان الساحلية', kind: 'base', x: 7444, y: 6698 },
      { id: 'ev_levie_base', nameEn: 'Military Base Levie', nameAr: 'قاعدة ليفي العسكرية', kind: 'base', x: 7477, y: 4302 },
      { id: 'ev_hospital', nameEn: 'Military Hospital', nameAr: 'المستشفى العسكري', kind: 'base', x: 3905, y: 8450 },
      { id: 'ev_lamentin_base', nameEn: 'Coastal Base Lamentin', nameAr: 'قاعدة لامانتان الساحلية', kind: 'base', x: 1063, y: 6048 },
      { id: 'ev_morton_base', nameEn: 'Coastal Base Morton', nameAr: 'قاعدة مورتون الساحلية', kind: 'base', x: 4957, y: 3876 },
      { id: 'ev_res_farm', nameEn: 'Farm (Resource Depot)', nameAr: 'مستودع المزرعة (موارد)', kind: 'resource', x: 5010, y: 9964 },
      { id: 'ev_res_gorey', nameEn: 'Gorey (Resource Depot)', nameAr: 'مستودع غوري (موارد)', kind: 'resource', x: 4845, y: 8089 },
      { id: 'ev_res_sawmill', nameEn: 'Sawmill (Resource Depot)', nameAr: 'مستودع المنشرة (موارد)', kind: 'resource', x: 3114, y: 5222 },
      { id: 'ev_res_chotain_ind', nameEn: 'Chotain Industrial (Resource Depot)', nameAr: 'مستودع شوتان الصناعي (موارد)', kind: 'resource', x: 6456, y: 6487 },
      { id: 'ev_res_hillside', nameEn: 'Hillside (Resource Depot)', nameAr: 'مستودع التلة (موارد)', kind: 'resource', x: 6918, y: 4450 },
      { id: 'ev_valley', nameEn: 'Central Reservoir Basin', nameAr: 'منخفض الوادي المركزي', kind: 'valley', x: 6350, y: 4950 },
    ],
    optionalTileTemplate: {
      topo: 'https://reforger.recoil.org/map-tiles/everon/{z}/{x}/{y}/tile.jpg',
      sat: 'https://reforger.recoil.org/map-tiles/everon/{z}/{x}/{y}/tile.jpg',
      maxZoom: 5,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
    },
  },

  arland: {
    id: 'arland',
    nameEn: 'Arland',
    nameAr: 'أرلاند (Arland)',
    subtitleEn: '10 km² Compact Island · Airfield & Fast Fire Zones',
    subtitleAr: 'جزيرة صغيرة ~10 كم² · المطار والمناطق المتقاربة (4.1 × 4.1 كم)',
    versionTag: 'Official Conflict Island',
    worldSizeMeters: 4096,
    landAreaKm2: 10,
    metersPerMajorGrid: 1000,
    metersPerMinorGrid: 100,
    boundsLabel: {
      north: '4,096m N',
      south: '0m S',
      east: '4,096m E',
      west: '0m W',
    },
    defaultMortar: { x: 947, y: 2896 }, // Arland Airport Base (EnfusionMapMaker)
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
      { id: 'ar_airfield', nameEn: 'Airport Base', nameAr: 'قاعدة مطار أرلاند', kind: 'airfield', x: 947, y: 2896, buildingHeightM: 14 },
      { id: 'ar_arleville', nameEn: 'Arleville', nameAr: 'أرلفيل', kind: 'town', x: 2777, y: 1624, buildingHeightM: 8 },
      { id: 'ar_beauregard', nameEn: 'Beauregard', nameAr: 'بورغارد', kind: 'town', x: 3169, y: 2796, buildingHeightM: 8 },
      { id: 'ar_signal_hill', nameEn: 'Signal Hill', nameAr: 'تلة الإشارة', kind: 'peak', x: 2507, y: 2267, buildingHeightM: 6 },
      { id: 'ar_training', nameEn: 'Military Training Base', nameAr: 'قاعدة التدريب العسكري', kind: 'base', x: 1413, y: 1858, buildingHeightM: 9 },
      { id: 'ar_farm', nameEn: 'Farm', nameAr: 'المزرعة الشمالية', kind: 'town', x: 2209, y: 2909 },
      { id: 'ar_moss_hill', nameEn: 'Moss Hill', nameAr: 'تلة موس', kind: 'valley', x: 2293, y: 1224 },
    ],
    optionalTileTemplate: {
      topo: 'https://reforger.recoil.org/map-tiles/arland/{z}/{x}/{y}/tile.jpg',
      sat: 'https://reforger.recoil.org/map-tiles/arland/{z}/{x}/{y}/tile.jpg',
      maxZoom: 4,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
    },
  },

  kolguyev: {
    id: 'kolguyev',
    nameEn: 'Kolguyev (Update 1.6)',
    nameAr: 'كولغوييف (تحديث 1.6)',
    subtitleEn: '50 km² Volcanic Alpine Ridge · High-Relief ΔH Terrain',
    subtitleAr: 'تضاريس جبلية وصخرية وبركانية ~50 كم² (تحديث 1.6)',
    versionTag: 'Update 1.6 Terrain',
    worldSizeMeters: 12800,
    landAreaKm2: 50,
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
      { id: 'kl_caldera_peak', nameEn: 'Mount Kolguyev Caldera Peak', nameAr: 'قمة فوهة بركان كولغوييف', kind: 'peak', x: 6240, y: 6480, buildingHeightM: 15 },
      { id: 'kl_crater_basin', nameEn: 'Volcanic Crater Basin', nameAr: 'حوض الفوهة البركانية المنخفض', kind: 'valley', x: 6520, y: 5940 },
      { id: 'kl_nogova_ridge', nameEn: 'Nogova Alpine Ridge', nameAr: 'سلسلة مرتفعات نوغوفا', kind: 'peak', x: 4380, y: 7420, buildingHeightM: 10 },
      { id: 'kl_basalt_pass', nameEn: 'Black Basalt Pass', nameAr: 'ممر البازلت الأسود', kind: 'base', x: 4950, y: 5120, buildingHeightM: 6 },
      { id: 'kl_port_north', nameEn: 'Port North Naval Pier', nameAr: 'الميناء الشمالي البحري', kind: 'harbor', x: 5180, y: 10750, buildingHeightM: 12 },
      { id: 'kl_east_mine', nameEn: 'East Basalt Mining Complex', nameAr: 'مجمع التعدين الشرقي', kind: 'base', x: 9420, y: 6240, buildingHeightM: 18 },
      { id: 'kl_south_plateau', nameEn: 'South Rocky Plateau', nameAr: 'الهضبة الصخرية الجنوبية', kind: 'town', x: 6820, y: 2380 },
      { id: 'kl_thermal_valley', nameEn: 'Thermal Rift Valley', nameAr: 'وادي الصدع الحراري', kind: 'valley', x: 7940, y: 4420 },
      { id: 'kl_airstrip', nameEn: 'Kolguyev Forward Airstrip', nameAr: 'مهبط كولغوييف الأمامي', kind: 'airfield', x: 3640, y: 3260, buildingHeightM: 10 },
    ],
    optionalTileTemplate: {
      topo: 'https://reforger.recoil.org/map-tiles/cain/{z}/{x}/{y}/tile.jpg',
      sat: 'https://reforger.recoil.org/map-tiles/cain/{z}/{x}/{y}/tile.jpg',
      maxZoom: 5,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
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

/**
 * Samples deterministic Above-Sea-Level (ASL) terrain height in meters at any (xMeters, yMeters)
 * for Everon, Arland, or Kolguyev — faithfully capturing mountain peaks, coastal plains,
 * craters, and lakes/valley depressions.
 */
export function sampleTerrainElevationM(
  terrainId: ArmaTerrainId,
  xMeters: number,
  yMeters: number,
): number {
  const spec = ARMA_REFORGER_MAPS[terrainId];
  const clampedX = Math.max(0, Math.min(spec.worldSizeMeters, xMeters));
  const clampedY = Math.max(0, Math.min(spec.worldSizeMeters, yMeters));

  const onLand = isPointOnLand(terrainId, clampedX, clampedY);
  if (!onLand) return 0; // Sea level

  let h = spec.baseLandElevationM;

  // Deterministic multi-feature topographic Gaussians (peaks + craters/valleys)
  for (const feat of spec.elevationFeatures) {
    const dx = clampedX - feat.x;
    const dy = clampedY - feat.y;
    const exponent = -((dx * dx) / (2 * feat.sigmaX * feat.sigmaX) + (dy * dy) / (2 * feat.sigmaY * feat.sigmaY));
    h += feat.amplitude * Math.exp(exponent);
  }

  // Subtle natural terrain micro-undulation seeded by spatial harmonics
  const freqScale = spec.worldSizeMeters / 12800;
  const ripple =
    Math.sin(clampedX / (520 * Math.max(0.45, freqScale))) *
      Math.cos(clampedY / (480 * Math.max(0.45, freqScale))) *
      4.5 +
    Math.sin((clampedX + clampedY) / (940 * Math.max(0.45, freqScale))) * 3.0;
  h += ripple;

  // Water/depression basins pull elevation closer to basin floor
  for (const basin of spec.waterBasins) {
    const normDistSq =
      ((clampedX - basin.x) / basin.rx) ** 2 + ((clampedY - basin.y) / basin.ry) ** 2;
    if (normDistSq < 1.2) {
      h -= 12 * Math.exp(-normDistSq * 2);
    }
  }

  return Math.max(0, Math.round(h));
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
    gridKmLabel: `${eastingKm}-${northingKm}`,
  };
}

