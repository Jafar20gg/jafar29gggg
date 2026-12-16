import { beforeEach, describe, expect, it } from 'vitest';
import {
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
  clearAllLocalAndResetToStarter,
  loadLocalArticles,
  loadLocalPins,
  saveLocalArticles,
  saveLocalPins,
} from '../services/persistenceService';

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
});

describe('Earth Studio, KML & GeoJSON Auto-Merge Parser', () => {
  it('parses valid KML Placemarks into normalized EarthStudioSource and MapLibre GeoJSON', () => {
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
  });

  it('parses Google Earth Studio (.esp JSON) camera tracks and waypoints cleanly', () => {
    const esp = JSON.stringify({
      cameraTrack: [
        { coordinate: { latitude: 25.7617, longitude: -80.1304, altitude: 450 }, tilt: 48, heading: 15 },
        { coordinate: { latitude: 25.7718, longitude: -80.1252, altitude: 320 }, tilt: 54, heading: 35 },
      ],
      waypoints: [{ name: 'Harbor Gold Cache', lat: 25.7695, lng: -80.1258, category: 'gold' }],
    });
    const res = parseAndValidateMapSource(esp, 'leonida_protocol', 'tour.esp');
    expect(res.ok).toBe(true);
    expect(res.source?.format).toBe('earth-studio');
    expect(res.source?.cameraTrack.length).toBe(2);
    expect(res.source?.featureCount).toBe(2);
  });

  it('rejects malformed or empty sources gracefully', () => {
    expect(parseAndValidateMapSource('', 'leonida_protocol').ok).toBe(false);
    expect(parseAndValidateMapSource('{bad json', 'leonida_protocol').ok).toBe(false);
  });
});

describe('Local Persistence & Manual Publishing Workflow', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('seeds fresh starter articles & tactical pins and saves manual updates immediately', () => {
    const reset = clearAllLocalAndResetToStarter();
    expect(reset.articles.length).toBeGreaterThanOrEqual(6);
    expect(reset.pins.length).toBeGreaterThanOrEqual(8);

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

    const nextPins = [
      {
        ...reset.pins[0],
        id: 'pin_manual_test',
        category: 'gold' as const,
        lat: 25.765,
        lng: -80.132,
      },
      ...loadLocalPins(),
    ];
    saveLocalPins(nextPins);
    expect(loadLocalPins().some((p) => p.id === 'pin_manual_test')).toBe(true);
  });
});
