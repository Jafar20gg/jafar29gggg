import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizePinCategory } from '../components/TacticalIcons';
import {
  formatSecretPinsLabel,
  formatShortPinsLabel,
  getInitialLocale,
  getLocaleDescriptor,
  listLocales,
  persistLocale,
  registerLocale,
} from '../i18n';
import {
  earthSourcesToGeoJson,
  parseAndValidateMapSource,
} from '../services/earthStudioParser';
import {
  classifyKindToBucket,
  getAutoDetectedCategorySummaries,
  getBucketDescriptor,
  getGta6GroupLabel,
  getGta6KindLabel,
  loadOpenGta6DiscoveredIds,
  mergeOwnerPinsIntoGta6Items,
  type OpenGta6Item,
  toggleOpenGta6DiscoveredId,
  translateTermToAr,
} from '../services/openGta6Service';
import {
  clearAllLocalAndResetToStarter,
  loadDiscoveredPinIds,
  loadLocalArticles,
  loadLocalPins,
  normalizePinShape,
  saveLocalArticles,
  saveLocalPins,
  toggleDiscoveredPinId,
} from '../services/persistenceService';
import { parsePmtilesHeader, zxyToTileId } from '../services/pmtilesProtocol';

describe('Extensible JSON i18n Engine (AR RTL default + EN LTR)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to Arabic RTL on first visit', () => {
    const code = getInitialLocale();
    expect(code).toBe('ar');
    const desc = getLocaleDescriptor(code);
    expect(desc.dir).toBe('rtl');
    expect(desc.messages.nav.home).toBe('الرئيسية');
  });

  it('switches immediately to English LTR and persists preference', () => {
    persistLocale('en');
    expect(getInitialLocale()).toBe('en');
    const desc = getLocaleDescriptor('en');
    expect(desc.dir).toBe('ltr');
    expect(desc.messages.nav.home).toBe('Home');
  });

  it('supports adding extra locale dictionaries cleanly', () => {
    const baseEn = getLocaleDescriptor('en').messages;
    registerLocale({
      code: 'fr',
      label: 'French',
      nativeLabel: 'Français',
      dir: 'ltr',
      messages: { ...baseEn, nav: { ...baseEn.nav, home: 'Accueil' } },
    });
    expect(listLocales().some((l) => l.code === 'fr')).toBe(true);
    expect(getLocaleDescriptor('fr').messages.nav.home).toBe('Accueil');
  });

  it('formats Arabic pin counts with accurate singular, dual, 3-10 plural, and 11+ grammar', () => {
    expect(formatSecretPinsLabel(1, 'ar')).toBe('1 موقع سري موثق');
    expect(formatSecretPinsLabel(2, 'ar')).toBe('موقعان سريان موثقان');
    expect(formatSecretPinsLabel(4, 'ar')).toBe('4 مواقع سرية موثقة');
    expect(formatSecretPinsLabel(238, 'ar')).toBe('238 موقعاً سرياً موثقاً');
    expect(formatShortPinsLabel(2, 'ar')).toBe('موقعان');
    expect(formatShortPinsLabel(5, 'ar')).toBe('5 مواقع');
    expect(formatShortPinsLabel(238, 'ar')).toBe('238 موقعاً');
    expect(formatSecretPinsLabel(238, 'en')).toBe('238 secret markers');
  });

  it('reads and syncs ?lang= query param cleanly without breaking persistence', () => {
    const win = window as unknown as {
      location?: { href: string; pathname: string; search: string; hash: string };
      history?: { replaceState: (_data: unknown, _title: string, url: string) => void };
    };
    const prevLocation = win.location;
    const prevHistory = win.history;
    const mockLocation = {
      href: 'https://atlas.example/?lang=en',
      pathname: '/',
      search: '?lang=en',
      hash: '',
    };
    win.location = mockLocation;
    win.history = {
      replaceState: (_data: unknown, _title: string, nextUrl: string) => {
        const parsed = new URL(nextUrl, 'https://atlas.example');
        mockLocation.href = parsed.href;
        mockLocation.pathname = parsed.pathname;
        mockLocation.search = parsed.search;
        mockLocation.hash = parsed.hash;
      },
    };
    try {
      expect(getInitialLocale()).toBe('en');
      persistLocale('ar');
      expect(new URLSearchParams(mockLocation.search).get('lang')).toBe('ar');
      expect(getInitialLocale()).toBe('ar');
    } finally {
      win.location = prevLocation;
      win.history = prevHistory;
    }
  });
});

describe('6 Bespoke Categories, Ropke JSON Import & Earth Studio Parser', () => {
  it('normalizes legacy and external categories into the 6 Atlas categories', () => {
    expect(normalizePinCategory('vehicle')).toBe('car');
    expect(normalizePinCategory('chest')).toBe('treasure');
    expect(normalizePinCategory('bullion')).toBe('gold');
    expect(normalizePinCategory('vault')).toBe('bank');
    expect(normalizePinCategory('zone')).toBe('bank');
    expect(normalizePinCategory('hunting')).toBe('wildlife');
    expect(normalizePinCategory('tactical')).toBe('landmark');
  });

  it('imports and normalizes Ropke-style JSON marker catalogs into CRS.Simple Game Grid TacticalPins', () => {
    const ropkeJson = JSON.stringify({
      markers: [
        {
          id: 'ropke_1',
          name: 'Vice Port Vault',
          category: 'bank',
          lat: 412,
          lng: 694,
          timing: 'Night 22:00-04:00',
          description: 'Breach through east service door.',
        },
        {
          id: 'ropke_2',
          name: 'Grassrivers Panther',
          category: 'wildlife',
          lat: 560,
          lng: 215,
        },
      ],
    });
    const res = parseAndValidateMapSource(ropkeJson, 'gta6_leonida', 'ropke.json');
    expect(res.ok).toBe(true);
    expect(res.importedPins?.length).toBe(2);
    expect(res.importedPins?.[0].category).toBe('bank');
    expect(res.importedPins?.[0].lat).toBe(412);
    expect(res.importedPins?.[0].lng).toBe(694);
    expect(res.importedPins?.[1].category).toBe('wildlife');
    expect(res.source?.featureCount).toBe(2);
  });

  it('parses valid KML Placemarks and projects Earth-range coordinates into [160..840] CRS.Simple grid', () => {
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
      <kml><Document>
        <Placemark><name>Bastion Pin</name><Point><coordinates>-80.1937,25.7743,0</coordinates></Point></Placemark>
        <Placemark><name>Ridge Path</name><LineString><coordinates>-80.20,25.77 -80.18,25.78</coordinates></LineString></Placemark>
      </Document></kml>`;
    const res = parseAndValidateMapSource(kml, 'aetheria_chronicles', 'bastion.kml');
    expect(res.ok).toBe(true);
    expect(res.source?.format).toBe('kml');
    expect(res.source?.featureCount).toBe(2);

    const gj = earthSourcesToGeoJson([res.source!]);
    expect(gj.features.length).toBe(2);
    expect(gj.features[0].geometry.type).toBe('Point');
    const ptCoords = (gj.features[0].geometry as { coordinates: [number, number] }).coordinates;
    expect(ptCoords[0]).toBeGreaterThanOrEqual(160);
    expect(ptCoords[0]).toBeLessThanOrEqual(840);
    expect(ptCoords[1]).toBeGreaterThanOrEqual(160);
    expect(ptCoords[1]).toBeLessThanOrEqual(840);
  });

  it('parses Google Earth Studio (.esp JSON) camera tracks and projects waypoints onto CRS.Simple', () => {
    const esp = JSON.stringify({
      cameraTrack: [
        { coordinate: { latitude: 25.7617, longitude: -80.1304, altitude: 450 }, tilt: 48, heading: 15 },
        { coordinate: { latitude: 25.7718, longitude: -80.1252, altitude: 320 }, tilt: 54, heading: 35 },
      ],
      waypoints: [{ name: 'Harbor Gold Cache', lat: 25.7695, lng: -80.1258, category: 'gold' }],
    });
    const res = parseAndValidateMapSource(esp, 'gta6_leonida', 'tour.esp');
    expect(res.ok).toBe(true);
    expect(res.source?.format).toBe('earth-studio');
    expect(res.source?.cameraTrack.length).toBe(2);
    expect(res.source?.featureCount).toBe(2);
    expect(res.importedPins?.[0].lat).toBeGreaterThanOrEqual(160);
    expect(res.importedPins?.[0].lat).toBeLessThanOrEqual(840);
  });

  it('rejects malformed or empty sources gracefully', () => {
    expect(parseAndValidateMapSource('', 'gta6_leonida').ok).toBe(false);
    expect(parseAndValidateMapSource('{bad json', 'gta6_leonida').ok).toBe(false);
  });
});

describe('PMTiles Protocol Helpers & Local-First Pin Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('maps z/x/y coordinates to Hilbert PMTiles v3 tile IDs and validates headers', () => {
    expect(zxyToTileId(0, 0, 0)).toBe(0);
    expect(zxyToTileId(1, 0, 0)).toBe(1);
    expect(zxyToTileId(2, 1, 2)).toBeGreaterThan(4);

    const buf = new ArrayBuffer(127);
    const bytes = new Uint8Array(buf);
    'PMTiles'.split('').forEach((ch, idx) => {
      bytes[idx] = ch.charCodeAt(0);
    });
    bytes[7] = 3;
    const view = new DataView(buf);
    view.setBigUint64(8, 127n, true);
    view.setBigUint64(16, 64n, true);
    view.setUint8(100, 0);
    view.setUint8(101, 14);

    const hdr = parsePmtilesHeader(buf);
    expect(hdr.rootOffset).toBe(127);
    expect(hdr.rootLength).toBe(64);
    expect(hdr.minZoom).toBe(0);
    expect(hdr.maxZoom).toBe(14);
  });

  it('seeds GTA 6 Leonida CRS.Simple starter markers across all 6 categories and upgrades legacy pins safely', () => {
    const reset = clearAllLocalAndResetToStarter();
    expect(reset.articles.length).toBeGreaterThanOrEqual(4);

    const gtaPins = reset.pins.filter((p) => p.gameId === 'gta6_leonida');
    expect(gtaPins.length).toBeGreaterThanOrEqual(12);
    const categoriesPresent = new Set(gtaPins.map((p) => p.category));
    expect(categoriesPresent.size).toBe(6);
    for (const pin of gtaPins) {
      expect(pin.lat).toBeGreaterThanOrEqual(0);
      expect(pin.lat).toBeLessThanOrEqual(1000);
      expect(pin.lng).toBeGreaterThanOrEqual(0);
      expect(pin.lng).toBeLessThanOrEqual(1000);
    }

    const gtaGame = reset.games.find((g) => g.id === 'gta6_leonida');
    expect(gtaGame?.defaultMap.sectors?.length).toBeGreaterThanOrEqual(6);
    expect(gtaGame?.communityPulse.mappedPins).toBe(238);
    expect(gtaGame?.communityPulse.totalLocations).toBe(10324);
    expect(gtaGame?.overview.en).not.toContain('CRS.Simple');
    expect(gtaGame?.overview.ar).not.toContain('CRS.Simple');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain("import { Footer } from './components/Footer'");
    expect(appSource).toContain('lazy(() =>');
    expect(appSource).toContain('<Suspense');

    const upgraded = normalizePinShape({
      id: 'legacy_pin_1',
      gameId: 'leonida_protocol',
      title: { ar: 'نقطة قديمة', en: 'Legacy Node' },
      category: 'tactical' as never,
      lat: 25.77,
      lng: -80.19,
    });
    expect(upgraded.gameId).toBe('gta6_leonida');
    expect(upgraded.category).toBe('landmark');
    expect(upgraded.lat).toBe(500);
    expect(upgraded.lng).toBe(500);
    expect(upgraded.previewImage).toContain('./assets/');
    expect(upgraded.spawnTiming.timingLabel.ar.length).toBeGreaterThan(0);
    expect(upgraded.guide.accessRoute.en.length).toBeGreaterThan(0);

    const afterToggle = toggleDiscoveredPinId('pin_gta6_car_01');
    expect(afterToggle).toContain('pin_gta6_car_01');
    expect(loadDiscoveredPinIds()).toContain('pin_gta6_car_01');

    const nextArticles = [
      {
        ...reset.articles[0],
        id: 'art_manual_test',
        title: { ar: 'مقال يدوي جديد', en: 'Manual Test Dispatch' },
        status: 'published' as const,
      },
      ...loadLocalArticles(),
    ];
    saveLocalArticles(nextArticles);
    expect(loadLocalArticles().some((a) => a.id === 'art_manual_test')).toBe(true);

    saveLocalPins([upgraded, ...loadLocalPins()]);
    expect(loadLocalPins().some((p) => p.id === 'legacy_pin_1')).toBe(true);
  });
});

describe('Open GTA 6 Map Local Dataset & Localization', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('provides complete local categories, locations, places, and labels JSON files for L.CRS.Simple', () => {
    const dataDir = path.resolve(process.cwd(), 'public/data/gta6');
    const categories = JSON.parse(fs.readFileSync(path.join(dataDir, 'categories.json'), 'utf8'));
    const locations = JSON.parse(fs.readFileSync(path.join(dataDir, 'locations.json'), 'utf8'));
    const places = JSON.parse(fs.readFileSync(path.join(dataDir, 'places.json'), 'utf8'));
    const labels = JSON.parse(fs.readFileSync(path.join(dataDir, 'labels.json'), 'utf8'));

    expect(categories.groups.length).toBeGreaterThanOrEqual(5);
    expect(categories.kinds.length).toBeGreaterThanOrEqual(50);
    expect(locations.length).toBeGreaterThan(5000);
    expect(places.length).toBeGreaterThan(500);
    expect(labels.length).toBe(10);

    const sampleLoc = locations[0];
    expect(typeof sampleLoc.x).toBe('number');
    expect(typeof sampleLoc.y).toBe('number');
    expect(-sampleLoc.y).toBeLessThanOrEqual(0);
    expect(-sampleLoc.y).toBeGreaterThanOrEqual(-1024);
  });

  it('translates Open GTA 6 groups and kinds to Arabic RTL and persists discovered toggles', () => {
    expect(getGta6GroupLabel('Collectibles', 'ar')).toBe('الكنوز والمقتنيات');
    expect(getGta6GroupLabel('Crime', 'en')).toBe('Crime');
    expect(getGta6KindLabel('bank', 'Banks', 'ar')).toBe('بنوك وخزائن');
    expect(getBucketDescriptor('treasures', 'ar').label).toBe('الكنوز والمقتنيات');
    expect(getBucketDescriptor('vehicles', 'ar').label).toBe('السيارات والمركبات');
    expect(getBucketDescriptor('gold', 'ar').label).toBe('الذهب والمجوهرات');
    expect(getBucketDescriptor('banks', 'ar').label).toBe('البنوك والخزائن');
    expect(getBucketDescriptor('wildlife', 'ar').label).toBe('الحيوانات النادرة');
    expect(getBucketDescriptor('activities', 'ar').label).toBe('الأنشطة والمهام');
    expect(getBucketDescriptor('services', 'ar').label).toBe('الخدمات والمتاجر');
    expect(getBucketDescriptor('landmarks', 'ar').label).toBe('المعالم والمناطق');
    expect(translateTermToAr('Vice Beach')).toBe('شاطئ فايس');

    expect(loadOpenGta6DiscoveredIds()).toEqual([]);
    const added = toggleOpenGta6DiscoveredId('loc_gta6_1');
    expect(added).toEqual(['loc_gta6_1']);
    expect(loadOpenGta6DiscoveredIds()).toEqual(['loc_gta6_1']);
    const removed = toggleOpenGta6DiscoveredId('loc_gta6_1');
    expect(removed).toEqual([]);
  });

  it('auto-detects categories, real counts, owner-added pins, and custom categories dynamically', () => {
    const sampleItems: OpenGta6Item[] = [
      {
        id: '1',
        kind: 'treasure',
        bucket: classifyKindToBucket('treasure'),
        x: 200,
        y: 300,
        lat: -300,
        lng: 200,
        name: 'Gold Chest',
        nameAr: 'صندوق ذهب',
        type: 'Treasure',
        typeAr: 'كنز',
        description: '',
        descriptionAr: '',
        area: 'Vice Beach',
        areaAr: 'شاطئ فايس',
        timingAr: 'نهاري / ليلي',
        timingEn: 'Day / Night',
        group: 'Collectibles',
        colour: '#D4AF37',
        icon: '💰',
        kindLabel: 'Treasures',
        isPlace: false,
      },
      {
        id: '2',
        kind: 'vehicle',
        bucket: classifyKindToBucket('vehicle'),
        x: 400,
        y: 400,
        lat: -400,
        lng: 400,
        name: 'Cheetah Classic',
        nameAr: 'شيتا كلاسيك',
        type: 'Vehicle',
        typeAr: 'مركبة',
        description: '',
        descriptionAr: '',
        area: 'Vice City',
        areaAr: 'فايس سيتي',
        timingAr: 'نهاري / ليلي',
        timingEn: 'Day / Night',
        group: 'Collectibles',
        colour: '#f72585',
        icon: '🚗',
        kindLabel: 'Vehicles',
        isPlace: false,
      },
      {
        id: '3',
        kind: 'alien_relic',
        bucket: classifyKindToBucket('alien_relic'),
        x: 600,
        y: 600,
        lat: -600,
        lng: 600,
        name: 'Meteor Shard',
        nameAr: 'شظية فضائية',
        type: 'alien_relic',
        typeAr: 'alien_relic',
        description: '',
        descriptionAr: '',
        area: 'Leonida',
        areaAr: 'ليونيدا',
        timingAr: 'ليلي',
        timingEn: 'Night',
        group: 'Custom',
        colour: '#D4AF37',
        icon: '📌',
        kindLabel: 'Alien Relic',
        isPlace: false,
      },
    ];

    const ownerAddedPin = normalizePinShape({
      id: 'owner_custom_pin_1',
      gameId: 'gta6_leonida',
      title: { ar: 'سيارة المالك', en: 'Owner Exotic Car' },
      category: 'car',
      lat: 350,
      lng: 450,
      status: 'published',
    });

    const merged = mergeOwnerPinsIntoGta6Items(sampleItems, [ownerAddedPin]);
    expect(merged.length).toBe(4);

    const summaries = getAutoDetectedCategorySummaries(merged, new Set(['1']));
    const treasures = summaries.find((s) => s.key === 'treasures');
    const vehicles = summaries.find((s) => s.key === 'vehicles');
    const custom = summaries.find((s) => s.key === 'custom:alien_relic');

    expect(treasures?.totalCount).toBe(1);
    expect(treasures?.foundCount).toBe(1);
    expect(vehicles?.totalCount).toBe(2);
    expect(custom?.totalCount).toBe(1);
    expect(custom?.isCustom).toBe(true);

    const dataDir = path.resolve(process.cwd(), 'public/data/gta6');
    const locations = JSON.parse(fs.readFileSync(path.join(dataDir, 'locations.json'), 'utf8'));
    const withShot = locations.find((l: { screenshot?: string }) => Boolean(l.screenshot));
    expect(withShot?.screenshot).toBeTruthy();
    const resolved = withShot.screenshot.startsWith('http')
      ? withShot.screenshot
      : `https://gta6.fbritoferreira.com/${withShot.screenshot.replace(/^\/+/, '')}`;
    expect(resolved).toMatch(/^https:\/\/gta6\.fbritoferreira\.com\//);
  });
});

describe('Architecture Parity: Frame Isolation, Lazy ErrorBoundary, Article 3-Col & Mobile Defaults', () => {
  it('enforces fixed 64px z-50 header, anchored footer, and pt-16 main wrapper offset', () => {
    const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Header.tsx'), 'utf8');
    const footerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Footer.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');

    expect(headerSrc).toContain('fixed top-0 inset-x-0 z-50 h-16');
    expect(headerSrc).not.toContain('t.nav.admin');
    expect(footerSrc).toContain('shrink-0 relative z-10');
    expect(appSrc).toContain('pt-16');
    expect(appSrc).toContain('articles={articles}');
  });

  it('uses 3-column desktop ArticleReaderView with no drop-cap on Arabic RTL', () => {
    const readerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ArticleReaderView.tsx'),
      'utf8',
    );
    expect(readerSrc).toContain('lg:grid-cols-12');
    expect(readerSrc).toContain('مقالات ذات صلة');
    expect(readerSrc).toContain('آخر الأخبار');
    expect(readerSrc).toContain('!renderedFirstParagraph && !isAr');
  });

  it('uses Arabic موقع/مواقع instead of نقاط/نقطة across public views and i18n', () => {
    const arJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/locales/ar.json'), 'utf8'),
    );
    const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HomePage.tsx'), 'utf8');
    const wsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/TacticalMapWorkspace.tsx'),
      'utf8',
    );
    expect(arJson.games.totalLocations).toBe('إجمالي المواقع');
    expect(homeSrc).not.toContain("? 'نقطة'");
    expect(wsSrc).not.toContain('إجمالي النقاط');
  });

  it('wraps each lazy map engine in an independent inline ErrorBoundary with Retry and layout containment', () => {
    const wsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/TacticalMapWorkspace.tsx'),
      'utf8',
    );
    const ebSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ErrorBoundary.tsx'),
      'utf8',
    );
    expect(wsSrc).toContain('const ArmaReforgerWorkspace = lazy(');
    expect(wsSrc).toContain('const OpenGta6MapCanvas = lazy(');
    expect(wsSrc).toContain('const TacticalMapCanvas = lazy(');
    expect(wsSrc).toContain('setArmaRetryKey');
    expect(wsSrc).toContain('setGta6RetryKey');
    expect(wsSrc).toContain('setTacticalRetryKey');
    expect(wsSrc).toContain("contain: 'layout style'");
    expect(ebSrc).toContain('Atlas GameNews');
    expect(ebSrc).toContain('data-testid="map-error-retry-btn"');
  });

  it('keeps Arma Reforger mobile Filter & Tools collapsed by default, 65dvh height, and Charge Rings OFF', () => {
    const armaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ArmaReforgerWorkspace.tsx'),
      'utf8',
    );
    expect(armaSrc).toContain('const [mobileToolsOpen, setMobileToolsOpen] = useState(false);');
    expect(armaSrc).toContain('const [chargeRingsEnabled, setChargeRingsEnabled] = useState<boolean>(false);');
    expect(armaSrc).toContain('data-testid="arma-mobile-tools-btn"');
    expect(armaSrc).toContain('h-[65dvh] min-h-[420px] lg:h-[600px]');
    expect(armaSrc).toContain('data-testid="arma-fullscreen-live-badge"');
    expect(armaSrc).not.toContain('نسخ نداء الهاون للراديو');
  });
});


