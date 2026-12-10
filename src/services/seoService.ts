import type { GameDefinition, GameNewsItem, GitHubSyncSettings, PlatformLocale } from '../types';
import { canonicalizeGameId } from './gameIsolation';

export const DEFAULT_PRODUCTION_SITE_URL = 'https://jafar20gg.github.io/jafar29gggg';
const OWNER_SEO_SITE_URL_STORAGE = 'owner_seo_site_url_v1';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function normalizeSiteOriginUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const pathname = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${pathname === '/' ? '' : pathname}`;
  } catch {
    return '';
  }
}

export function loadOwnerSeoSiteUrl(): string {
  try {
    return normalizeSiteOriginUrl(getSafeStorage()?.getItem(OWNER_SEO_SITE_URL_STORAGE));
  } catch {
    return '';
  }
}

export function saveOwnerSeoSiteUrl(rawUrl: string): string {
  const normalized = normalizeSiteOriginUrl(rawUrl);
  try {
    const storage = getSafeStorage();
    if (!storage) return normalized;
    if (!normalized) {
      storage.removeItem(OWNER_SEO_SITE_URL_STORAGE);
    } else {
      storage.setItem(OWNER_SEO_SITE_URL_STORAGE, normalized);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

function isLocalOrEphemeralHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    (h.startsWith('ais-') && h.endsWith('.run.app'))
  );
}

export function resolveEffectiveSiteUrl(opts?: {
  customUrl?: string;
  githubCfg?: Pick<GitHubSyncSettings, 'owner' | 'repo'>;
}): string {
  const explicit = normalizeSiteOriginUrl(opts?.customUrl) || loadOwnerSeoSiteUrl();
  if (explicit) return explicit;

  try {
    const envSite = normalizeSiteOriginUrl(
      (import.meta as unknown as { env?: Record<string, string | undefined> })?.env?.VITE_SITE_URL,
    );
    if (envSite) return envSite;
  } catch {
    // ignore
  }

  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const { origin, pathname, hostname } = window.location;
      if (!isLocalOrEphemeralHost(hostname) && !origin.startsWith('file:')) {
        if (hostname.endsWith('.github.io')) {
          const firstSeg = pathname.split('/').filter(Boolean)[0] || '';
          return firstSeg ? `${origin}/${firstSeg}` : origin;
        }
        return origin;
      }
    }
  } catch {
    // ignore
  }

  const ghOwner = opts?.githubCfg?.owner?.trim();
  const ghRepo = opts?.githubCfg?.repo?.trim();
  if (ghOwner && ghRepo) {
    return `https://${ghOwner.toLowerCase()}.github.io/${ghRepo}`;
  }

  return DEFAULT_PRODUCTION_SITE_URL;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRobotsTxtContent(siteUrl: string): string {
  const base = normalizeSiteOriginUrl(siteUrl) || DEFAULT_PRODUCTION_SITE_URL;
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /owner-panel-99',
    'Disallow: /owner-gate-99',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXmlContent(params: {
  siteUrl: string;
  games: Array<Pick<GameDefinition, 'id' | 'name' | 'nameAr' | 'mode'>>;
  newsItems?: Array<Pick<GameNewsItem, 'publishedAt'>>;
  lastmod?: string;
}): string {
  const base = normalizeSiteOriginUrl(params.siteUrl) || DEFAULT_PRODUCTION_SITE_URL;
  const fallbackDate = new Date().toISOString().slice(0, 10);
  const latestNewsDate = (params.newsItems || [])
    .map((n) => (typeof n.publishedAt === 'string' ? n.publishedAt.slice(0, 10) : ''))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .pop();
  const lastmod = params.lastmod || latestNewsDate || fallbackDate;

  const seenGameIds = new Set<string>();
  const uniqueGames: Array<Pick<GameDefinition, 'id' | 'mode'>> = [];
  for (const g of params.games || []) {
    if (!g?.id) continue;
    const canonId =
      g.mode === 'tactical_fcs' || g.id === 'arma_reforger'
        ? 'arma_reforger'
        : canonicalizeGameId(g.id);
    if (!canonId || seenGameIds.has(canonId)) continue;
    seenGameIds.add(canonId);
    uniqueGames.push({ id: canonId, mode: g.mode });
  }

  const urlBlocks: string[] = [];

  const pushUrlEntry = (loc: string, priority: string, changefreq: string, alternates?: Array<{ hreflang: string; href: string }>) => {
    const altXml = (alternates || [])
      .map(
        (alt) =>
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.href)}" />`,
      )
      .join('\n');
    urlBlocks.push(
      [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        ...(altXml ? [altXml] : []),
        `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
        `    <changefreq>${escapeXml(changefreq)}</changefreq>`,
        `    <priority>${escapeXml(priority)}</priority>`,
        '  </url>',
      ].join('\n'),
    );
  };

  pushUrlEntry(`${base}/`, '1.0', 'daily', [
    { hreflang: 'ar', href: `${base}/?lang=ar` },
    { hreflang: 'en', href: `${base}/?lang=en` },
    { hreflang: 'x-default', href: `${base}/` },
  ]);
  pushUrlEntry(`${base}/?lang=ar`, '0.9', 'daily');
  pushUrlEntry(`${base}/?lang=en`, '0.9', 'daily');

  for (const g of uniqueGames) {
    const encodedId = encodeURIComponent(g.id);
    const arUrl = `${base}/?game=${encodedId}&lang=ar`;
    const enUrl = `${base}/?game=${encodedId}&lang=en`;
    const priority = g.id === 'gta6' || g.id === 'arma_reforger' ? '0.9' : '0.8';
    pushUrlEntry(arUrl, priority, 'weekly', [
      { hreflang: 'ar', href: arUrl },
      { hreflang: 'en', href: enUrl },
      { hreflang: 'x-default', href: arUrl },
    ]);
    pushUrlEntry(enUrl, '0.75', 'weekly', [
      { hreflang: 'ar', href: arUrl },
      { hreflang: 'en', href: enUrl },
      { hreflang: 'x-default', href: arUrl },
    ]);
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined' || !document.head) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string, extraAttrs?: Record<string, string>): void {
  if (typeof document === 'undefined' || !document.head) return;
  const selectorParts = [`link[rel="${rel}"]`];
  if (extraAttrs) {
    Object.entries(extraAttrs).forEach(([k, v]) => {
      selectorParts.push(`[${k}="${v}"]`);
    });
  }
  let el = document.head.querySelector(selectorParts.join('')) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (extraAttrs) {
      Object.entries(extraAttrs).forEach(([k, v]) => el!.setAttribute(k, v));
    }
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLdScript(payload: Record<string, unknown>): void {
  if (typeof document === 'undefined' || !document.head) return;
  const id = 'atlas-seo-jsonld';
  let script = document.getElementById(id) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function buildDocumentSeoSnapshot(params: {
  lang: PlatformLocale;
  activeGame?: GameDefinition | null;
  showLanding: boolean;
  brandTitle: string;
  brandDescription: string;
  siteUrl?: string;
}) {
  const { lang, activeGame, showLanding, brandTitle, brandDescription } = params;
  const isAr = lang === 'ar';
  const base = normalizeSiteOriginUrl(params.siteUrl || resolveEffectiveSiteUrl()) || DEFAULT_PRODUCTION_SITE_URL;

  const hasSelectedGame = !showLanding && Boolean(activeGame?.id);
  const gameTitle = activeGame
    ? isAr
      ? activeGame.nameAr || activeGame.name
      : activeGame.name || activeGame.nameAr
    : '';
  const gameDesc = activeGame
    ? (isAr ? activeGame.descriptionAr || activeGame.description : activeGame.description || activeGame.descriptionAr) ||
      brandDescription
    : brandDescription;

  const pageTitle = hasSelectedGame && gameTitle ? `${gameTitle} — ${brandTitle}` : brandTitle;
  const pageDescription = (hasSelectedGame ? gameDesc : brandDescription).slice(0, 160);

  const canonicalUrl = hasSelectedGame && activeGame
    ? `${base}/?game=${encodeURIComponent(activeGame.id)}&lang=${encodeURIComponent(lang)}`
    : `${base}/?lang=${encodeURIComponent(lang)}`;

  const arAltUrl = hasSelectedGame && activeGame
    ? `${base}/?game=${encodeURIComponent(activeGame.id)}&lang=ar`
    : `${base}/?lang=ar`;
  const enAltUrl = hasSelectedGame && activeGame
    ? `${base}/?game=${encodeURIComponent(activeGame.id)}&lang=en`
    : `${base}/?lang=en`;
  const defaultAltUrl = hasSelectedGame && activeGame
    ? `${base}/?game=${encodeURIComponent(activeGame.id)}&lang=ar`
    : `${base}/`;

  const ogImageUrl = `${base}/pwa-512x512.png`;

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: brandTitle,
        url: `${base}/`,
        inLanguage: lang,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${base}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebApplication',
        name: pageTitle,
        url: canonicalUrl,
        inLanguage: lang,
        applicationCategory: 'GameApplication',
        operatingSystem: 'All',
        description: pageDescription,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        ...(hasSelectedGame && activeGame
          ? {
              about: {
                '@type': 'VideoGame',
                name: gameTitle,
                description: gameDesc,
              },
            }
          : {}),
      },
    ],
  };

  return {
    isAr,
    pageTitle,
    pageDescription,
    canonicalUrl,
    arAltUrl,
    enAltUrl,
    defaultAltUrl,
    ogImageUrl,
    jsonLd,
  };
}

export function syncDocumentSeoTags(params: {
  lang: PlatformLocale;
  activeGame?: GameDefinition | null;
  showLanding: boolean;
  brandTitle: string;
  brandDescription: string;
  siteUrl?: string;
}): void {
  if (typeof document === 'undefined' || !document.head) return;
  const snap = buildDocumentSeoSnapshot(params);

  document.title = snap.pageTitle;
  upsertMetaTag('name', 'description', snap.pageDescription);
  upsertMetaTag('name', 'robots', 'index, follow');
  upsertMetaTag('property', 'og:title', snap.pageTitle);
  upsertMetaTag('property', 'og:description', snap.pageDescription);
  upsertMetaTag('property', 'og:url', snap.canonicalUrl);
  upsertMetaTag('property', 'og:image', snap.ogImageUrl);
  upsertMetaTag('property', 'og:locale', snap.isAr ? 'ar_AR' : 'en_US');
  upsertMetaTag('name', 'twitter:title', snap.pageTitle);
  upsertMetaTag('name', 'twitter:description', snap.pageDescription);
  upsertMetaTag('name', 'twitter:image', snap.ogImageUrl);

  upsertLinkTag('canonical', snap.canonicalUrl);
  upsertLinkTag('alternate', snap.arAltUrl, { hreflang: 'ar' });
  upsertLinkTag('alternate', snap.enAltUrl, { hreflang: 'en' });
  upsertLinkTag('alternate', snap.defaultAltUrl, { hreflang: 'x-default' });

  upsertJsonLdScript(snap.jsonLd);
}
