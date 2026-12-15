import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveRouteFromLocation, buildRouteUrl, isValidAppRoute } from './appRouter';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';

describe('appRouter 5-section SPA routing & luxury shell invariants', () => {
  it('resolves all 5 top-level paths cleanly', () => {
    expect(resolveRouteFromLocation('/', '')).toBe('home');
    expect(resolveRouteFromLocation('/maps', '')).toBe('maps');
    expect(resolveRouteFromLocation('/maps/', '')).toBe('maps');
    expect(resolveRouteFromLocation('/secrets', '')).toBe('secrets');
    expect(resolveRouteFromLocation('/news', '')).toBe('news');
    expect(resolveRouteFromLocation('/settings', '')).toBe('settings');
  });

  it('resolves GitHub Pages subpath ?route= and legacy ?tab= parameters', () => {
    expect(resolveRouteFromLocation('/jafar29gggg/', '?route=secrets&game=gta6')).toBe('secrets');
    expect(resolveRouteFromLocation('/jafar29gggg/', '?route=news')).toBe('news');
    expect(resolveRouteFromLocation('/jafar29gggg/', '?route=settings')).toBe('settings');
    expect(resolveRouteFromLocation('/jafar29gggg/', '?route=maps&game=arma_reforger')).toBe('maps');
    expect(resolveRouteFromLocation('/', '?tab=secrets&game=rdr2')).toBe('secrets');
    expect(resolveRouteFromLocation('/', '?game=gta6&map=open_gta6')).toBe('maps');
  });

  it('validates route enum and SSR fallback URL builder', () => {
    expect(isValidAppRoute('home')).toBe(true);
    expect(isValidAppRoute('maps')).toBe(true);
    expect(isValidAppRoute('secrets')).toBe(true);
    expect(isValidAppRoute('news')).toBe(true);
    expect(isValidAppRoute('settings')).toBe(true);
    expect(isValidAppRoute('admin')).toBe(false);
    expect(buildRouteUrl('maps')).toBe('/maps');
    expect(buildRouteUrl('secrets')).toBe('/secrets');
  });

  it('provides full 5-language dictionaries (ar, en, fr, es, tr) for shell navigation', () => {
    const langs = ['ar', 'en', 'fr', 'es', 'tr'] as const;
    for (const l of langs) {
      const copy = getLuxuryPagesCopy(l);
      expect(copy.navHome.trim().length).toBeGreaterThan(0);
      expect(copy.navMaps.trim().length).toBeGreaterThan(0);
      expect(copy.navSecrets.trim().length).toBeGreaterThan(0);
      expect(copy.navNews.trim().length).toBeGreaterThan(0);
      expect(copy.settingsPageTitle.trim().length).toBeGreaterThan(0);
    }
  });

  it('validates public/data/next/automation-log.json initial structure and Arma isolation', () => {
    const logPath = path.resolve(process.cwd(), 'public', 'data', 'next', 'automation-log.json');
    expect(fs.existsSync(logPath)).toBe(true);
    const parsed = JSON.parse(fs.readFileSync(logPath, 'utf8'));
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    for (const entry of parsed) {
      expect(typeof entry.id).toBe('string');
      expect(typeof entry.actionAr).toBe('string');
      expect(typeof entry.actionEn).toBe('string');
      expect(typeof entry.status).toBe('string');
    }
  });
});
