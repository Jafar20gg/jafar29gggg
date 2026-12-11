import { describe, expect, it } from 'vitest';
import {
  filterGameNews,
  getFeedCategoryLabel,
  getStoredGameNews,
  mapPlatformNewsCategoryToFeed,
  mergeIncomingGameNews,
  platformNewsToFeedItems,
  sanitizeNewsHeadline,
} from './multiGameNewsFeed';
import { shortHeadlinesToGameNewsItems } from './aiCuratorAndSync';
import { normalizeNewsItem } from './staticDataService';

describe('Multi-Game Multi-Category News Engine', () => {
  it('strips google.com/url redirects and raw external URLs from headlines and summaries', () => {
    localStorage.clear();

    const dirty =
      'تحديث GTA 6 الجديد https://www.google.com/url?q=https://example.com/patch&sa=U لإصلاح الأخطاء https://spam.example.org/news www.redirect.test';
    const cleaned = sanitizeNewsHeadline(dirty);

    expect(cleaned).not.toContain('google.com/url');
    expect(cleaned).not.toContain('https://');
    expect(cleaned).not.toContain('www.');
    expect(cleaned).toContain('تحديث GTA 6 الجديد');
    expect(cleaned).toContain('لإصلاح الأخطاء');

    // staticDataService normalizeNewsItem also blocks google.com/url in linkUrl and text
    const normalized = normalizeNewsItem({
      id: 'n_dirty',
      gameId: 'gta6',
      category: 'update',
      feedCategory: 'fixes',
      linkUrl: 'https://www.google.com/url?q=https%3A%2F%2Fexample.com',
      title: {
        en: 'GTA 6 Crash Fix https://www.google.com/url?q=https://evil.test',
        ar: 'إصلاح انهيار GTA 6 https://evil.test',
      },
      summary: {
        en: 'Patch details www.spam.test',
        ar: 'تفاصيل الإصلاح https://example.com',
      },
    });
    expect(normalized).not.toBeNull();
    expect(normalized?.linkUrl).toBeUndefined();
    expect(normalized?.title.en).toBe('GTA 6 Crash Fix');
    expect(normalized?.title.ar).toBe('إصلاح انهيار GTA 6');
    expect(normalized?.feedCategory).toBe('fixes');
  });

  it('supports updates, fixes, events, and general categories with search filtering and deduplication', () => {
    localStorage.clear();

    const initial = getStoredGameNews();
    expect(initial.some((n) => n.category === 'updates')).toBe(true);
    expect(initial.some((n) => n.category === 'fixes')).toBe(true);
    expect(initial.some((n) => n.category === 'events')).toBe(true);
    expect(initial.some((n) => n.category === 'general')).toBe(true);

    const merged = mergeIncomingGameNews([
      {
        id: 'custom_fix_1',
        gameId: 'gta6',
        gameName: 'GTA 6',
        category: 'fixes',
        headline: {
          ar: 'إصلاح مشكلة الهبوط المفاجئ للإطارات في GTA 6',
          en: 'GTA 6 patch fixes sudden frame drops in dense areas',
          ru: 'Патч GTA 6 исправляет резкие просадки кадров',
        },
        updatedAt: '2026-12-11T12:00:00Z',
      },
      {
        id: 'custom_fix_dup_title',
        gameId: 'gta6',
        gameName: 'GTA 6',
        category: 'fixes',
        headline: {
          ar: 'إصلاح مشكلة الهبوط المفاجئ للإطارات في GTA 6',
          en: 'GTA 6 patch fixes sudden frame drops in dense areas',
        },
        updatedAt: '2026-12-11T11:00:00Z',
      },
    ]);

    // Duplicate headline collapsed
    expect(merged.filter((x) => x.headline.en.includes('sudden frame drops'))).toHaveLength(1);

    const fixesOnly = filterGameNews(merged, 'fixes', 'gta');
    expect(fixesOnly.length).toBeGreaterThanOrEqual(1);
    expect(fixesOnly.every((x) => x.category === 'fixes')).toBe(true);

    const generalRuLabel = getFeedCategoryLabel('general', 'ru');
    expect(generalRuLabel).toBe('Общие');
  });

  it('bridges AI short headlines across 4 categories while isolating arma_reforger', () => {
    localStorage.clear();

    const generated = shortHeadlinesToGameNewsItems([
      {
        id: 'hl_fix_1',
        gameId: 'cyberpunk2077',
        gameName: 'Cyberpunk 2077',
        headlineAr: 'إصلاح عطل الذاكرة في Cyberpunk 2077 https://google.com/url?q=x',
        headlineEn: 'Cyberpunk 2077 memory crash fix live',
        headlineRu: 'Исправление сбоя памяти в Cyberpunk 2077',
        publishedAt: '2026-12-11',
        category: 'fixes',
      },
      {
        id: 'hl_arma_blocked',
        gameId: 'arma_reforger',
        headlineAr: 'لا يجب إظهار أخبار آرما هنا',
        headlineEn: 'Should stay isolated',
        publishedAt: '2026-12-11',
        category: 'updates',
      },
    ]);

    expect(generated).toHaveLength(1);
    expect(generated[0].gameId).toBe('cyberpunk2077');
    expect(generated[0].feedCategory).toBe('fixes');
    expect(generated[0].title.ar).not.toContain('google.com/url');
    expect(generated[0].title.ru).toBe('Исправление сбоя памяти в Cyberpunk 2077');

    const bridged = platformNewsToFeedItems(generated, [], 'ar');
    expect(bridged).toHaveLength(1);
    expect(bridged[0].category).toBe('fixes');
    expect(mapPlatformNewsCategoryToFeed('update', 'Hotfix crash patch')).toBe('fixes');
  });
});
