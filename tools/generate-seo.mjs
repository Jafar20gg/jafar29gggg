import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const GAMES_JSON_PATH = path.join(PUBLIC_DIR, 'data', 'games.json');
const NEWS_JSON_PATH = path.join(PUBLIC_DIR, 'data', 'news.json');

const DEFAULT_SITE_URL = 'https://jafar20gg.github.io/jafar29gggg';

function normalizeBaseUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const withProto = /^https?:\/\//i.test(val) ? val : `https://${val}`;
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const pathname = u.pathname.replace(/\/+$/, '');
    return `${u.origin}${pathname === '/' ? '' : pathname}`;
  } catch {
    return '';
  }
}

function isEphemeralHost(urlStr) {
  if (!urlStr) return false;
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      (h.startsWith('ais-') && h.endsWith('.run.app'))
    );
  } catch {
    return false;
  }
}

function resolveBuildSiteUrl() {
  const candidates = [
    process.env.SITE_URL,
    process.env.VITE_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.CF_PAGES_URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.URL,
  ];
  for (const raw of candidates) {
    const normalized = normalizeBaseUrl(raw);
    if (normalized && !isEphemeralHost(normalized)) {
      return normalized;
    }
  }

  const ghRepo = String(process.env.GITHUB_REPOSITORY || '').trim();
  if (ghRepo.includes('/')) {
    const [owner, repo] = ghRepo.split('/');
    if (owner && repo) {
      return `https://${owner.toLowerCase()}.github.io/${repo}`;
    }
  }

  return DEFAULT_SITE_URL;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function buildUrlEntry(loc, lastmod, priority, changefreq, alternates = []) {
  const altLines = alternates.map(
    (alt) => `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.href)}" />`,
  );
  return [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    ...altLines,
    `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
    `    <changefreq>${escapeXml(changefreq)}</changefreq>`,
    `    <priority>${escapeXml(priority)}</priority>`,
    '  </url>',
  ].join('\n');
}

function run() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  }

  const siteUrl = resolveBuildSiteUrl();
  const gamesData = readJsonSafe(GAMES_JSON_PATH);
  const newsData = readJsonSafe(NEWS_JSON_PATH);

  const newsItems = Array.isArray(newsData?.items) ? newsData.items : [];
  const latestNewsDate = newsItems
    .map((n) => (typeof n?.publishedAt === 'string' ? n.publishedAt.slice(0, 10) : ''))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .pop();
  const lastmod = latestNewsDate || new Date().toISOString().slice(0, 10);

  const rawGames = Array.isArray(gamesData?.games) ? gamesData.games : [];
  const seenIds = new Set();
  const gameEntries = [];

  for (const g of rawGames) {
    const rawId = String(g?.id || '').trim();
    if (!rawId) continue;
    const lower = rawId.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const canonId =
      lower === 'gta_6' || lower === 'gta6' || lower === 'gtavi' || lower === 'grand_theft_auto_6'
        ? 'gta6'
        : lower === 'arma_reforger'
          ? 'arma_reforger'
          : rawId;
    if (seenIds.has(canonId)) continue;
    seenIds.add(canonId);
    gameEntries.push(canonId);
  }

  const robotsTxt = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /owner-panel-99',
    'Disallow: /owner-gate-99',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');

  const urlBlocks = [
    buildUrlEntry(`${siteUrl}/`, lastmod, '1.0', 'daily', [
      { hreflang: 'ar', href: `${siteUrl}/?lang=ar` },
      { hreflang: 'en', href: `${siteUrl}/?lang=en` },
      { hreflang: 'x-default', href: `${siteUrl}/` },
    ]),
    buildUrlEntry(`${siteUrl}/?lang=ar`, lastmod, '0.9', 'daily'),
    buildUrlEntry(`${siteUrl}/?lang=en`, lastmod, '0.9', 'daily'),
    buildUrlEntry(`${siteUrl}/privacy.html`, lastmod, '0.4', 'monthly'),
    buildUrlEntry(`${siteUrl}/terms.html`, lastmod, '0.4', 'monthly'),
  ];

  for (const gid of gameEntries) {
    const encoded = encodeURIComponent(gid);
    const arUrl = `${siteUrl}/?game=${encoded}&lang=ar`;
    const enUrl = `${siteUrl}/?game=${encoded}&lang=en`;
    const prio = gid === 'gta6' || gid === 'arma_reforger' ? '0.9' : '0.8';
    urlBlocks.push(
      buildUrlEntry(arUrl, lastmod, prio, 'weekly', [
        { hreflang: 'ar', href: arUrl },
        { hreflang: 'en', href: enUrl },
        { hreflang: 'x-default', href: arUrl },
      ]),
    );
    urlBlocks.push(
      buildUrlEntry(enUrl, lastmod, '0.75', 'weekly', [
        { hreflang: 'ar', href: arUrl },
        { hreflang: 'en', href: enUrl },
        { hreflang: 'x-default', href: arUrl },
      ]),
    );
  }

  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');

  fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt, 'utf8');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  console.log(`[generate-seo] Generated public/robots.txt and public/sitemap.xml (${gameEntries.length} games, base=${siteUrl})`);
}

run();
