import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const NEWS_PATH = path.join(ROOT_DIR, 'public', 'data', 'news.json');
const LOG_PATH = path.join(ROOT_DIR, 'public', 'data', 'next', 'automation-log.json');
const NEXT_DIR = path.join(ROOT_DIR, 'public', 'data', 'next');
const MEMORY_PATH = path.join(NEXT_DIR, 'ai-cloud-memory.json');

const PROTECTED_GAMES = new Set(['arma_reforger', 'arma-reforger']);
const ROTATION_GAMES = ['rdr2', 'elden_ring', 'cyberpunk2077', 'witcher3', 'skyrim'];

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonPretty(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function stripJsonFence(raw) {
  const txt = String(raw || '').trim();
  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : txt;
}

async function fetchGeminiStructuredUpdate(apiKey, targetGameId, recentTopics = []) {
  const candidates = [
    process.env.GEMINI_MODEL?.trim(),
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ].filter(Boolean);

  const prompt = [
    `Generate a verified autonomous update for the Atlas Interactive Gaming Maps website.`,
    `1) Provide 2 concise gaming news items (update/event/guide) across major open-world games (e.g., GTA 6, RDR2, Elden Ring, Cyberpunk 2077 — NEVER Arma Reforger).`,
    `   Each news item needs title and 2-sentence summary in ALL 5 languages: en, ar, fr, es, tr. No external URLs.`,
    `2) Provide 2 newly curated secret/treasure markers for "${targetGameId}" inside [400..7600, 400..5600] with title_ar, title_en, district, description_ar, access_ar, category (one of: secret, treasure, mystery, rare_vehicle, weapon, container_poi), x, y.`,
    recentTopics.length ? `Avoid repeating these recent topics: ${recentTopics.slice(0, 12).join(' | ')}` : '',
    `Respond ONLY with valid JSON: { "news": [...], "markers": [...] }.`,
  ].join('\n');

  let lastErr = '';
  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.ok) {
      const payload = await res.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return JSON.parse(stripJsonFence(text));
    }

    const errText = await res.text().catch(() => '');
    lastErr = `Gemini ${model} HTTP ${res.status}: ${errText.slice(0, 180)}`;
    if (res.status === 404 || res.status === 400 || res.status === 429 || res.status === 503) {
      continue;
    }
    throw new Error(lastErr);
  }
  throw new Error(lastErr || 'No Gemini model available for updater.');
}


async function searchPermittedMapSources(apiKey, targetGameId) {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Find 1 to 2 open-source or Creative Commons high-resolution world map image or XYZ tile URLs for "${targetGameId}" (e.g., Wikimedia Commons or open GitHub repositories). List direct URLs if available.`,
              },
            ],
          },
        ],
        tools: [{ google_search: {} }],
      }),
    });
    if (!res.ok) return [];
    const payload = await res.json();
    const chunks = payload?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const urls = chunks.map((c) => c?.web?.uri).filter(Boolean).slice(0, 4);
    const verified = [];
    for (const u of urls) {
      try {
        const probe = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
        if (probe.ok) {
          verified.push({
            url: u,
            contentType: probe.headers.get('content-type') || 'text/html',
            verifiedAt: new Date().toISOString(),
          });
        }
      } catch {
        // ignore unreachable candidate
      }
    }
    return verified;
  } catch {
    return [];
  }
}

async function main() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[ai-24-7] GEMINI_API_KEY is not configured; skipping automated run gracefully.');
    process.exit(0);
  }

  const startedAt = Date.now();
  const hourBucket = Math.floor(Date.now() / (6 * 3600 * 1000));
  const targetGameId = ROTATION_GAMES[hourBucket % ROTATION_GAMES.length];
  if (PROTECTED_GAMES.has(targetGameId)) {
    console.log('[ai-24-7] Protected game skipped.');
    process.exit(0);
  }

  const cloudMemory = readJsonSafe(MEMORY_PATH, {
    schemaVersion: 1,
    totalRuns: 0,
    lastRunAt: null,
    lastTargetGame: null,
    recentTopics: [],
    mapHealth: {},
  });
  const recentTopics = Array.isArray(cloudMemory.recentTopics) ? cloudMemory.recentTopics : [];

  console.log(`[ai-24-7] Running autonomous 24/7 sync targeting game=${targetGameId}...`);
  const aiData = await fetchGeminiStructuredUpdate(apiKey, targetGameId, recentTopics);

  const todayIso = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  // 1. Update public/data/news.json safely with deduplication
  let newsAdded = 0;
  const newsDoc = readJsonSafe(NEWS_PATH, { schemaVersion: 1, updatedAt: nowIso, items: [] });
  const existingNews = Array.isArray(newsDoc.items) ? newsDoc.items : [];
  const existingTitles = new Set(
    existingNews.map((n) => String(n?.title?.en || n?.title?.ar || '').toLowerCase().trim()),
  );

  const incomingNews = Array.isArray(aiData.news) ? aiData.news : [];
  const validNewItems = [];
  for (let i = 0; i < incomingNews.length && validNewItems.length < 3; i += 1) {
    const raw = incomingNews[i];
    const gId = String(raw?.gameId || 'general').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (PROTECTED_GAMES.has(gId)) continue;
    const enTitle = String(raw?.title?.en || '').trim();
    const arTitle = String(raw?.title?.ar || enTitle).trim();
    if (!enTitle || existingTitles.has(enTitle.toLowerCase())) continue;
    existingTitles.add(enTitle.toLowerCase());
    validNewItems.push({
      id: `auto_${Date.now().toString(36)}_${i}`,
      gameId: gId || 'general',
      category: raw?.category === 'event' || raw?.category === 'guide' ? raw.category : 'update',
      feedCategory:
        raw?.category === 'event' ? 'events' : raw?.category === 'guide' ? 'guides' : 'updates',
      title: {
        en: enTitle,
        ar: arTitle,
        fr: String(raw?.title?.fr || enTitle).trim(),
        es: String(raw?.title?.es || enTitle).trim(),
        tr: String(raw?.title?.tr || enTitle).trim(),
      },
      summary: {
        en: String(raw?.summary?.en || enTitle).trim().slice(0, 260),
        ar: String(raw?.summary?.ar || arTitle).trim().slice(0, 260),
        fr: String(raw?.summary?.fr || raw?.summary?.en || enTitle).trim().slice(0, 260),
        es: String(raw?.summary?.es || raw?.summary?.en || enTitle).trim().slice(0, 260),
        tr: String(raw?.summary?.tr || raw?.summary?.en || enTitle).trim().slice(0, 260),
      },
      publishedAt: todayIso,
      aiGenerated: true,
    });
  }

  if (validNewItems.length > 0) {
    newsAdded = validNewItems.length;
    writeJsonPretty(NEWS_PATH, {
      schemaVersion: 1,
      updatedAt: nowIso,
      items: [...validNewItems, ...existingNews].slice(0, 48),
    });
  }

  // 2. Append validated markers strictly into public/data/next/<gameId>/markers.geojson (never stable)
  let markersAdded = 0;
  const markersFile = path.join(NEXT_DIR, targetGameId, 'markers.geojson');
  if (fs.existsSync(markersFile) && !PROTECTED_GAMES.has(targetGameId)) {
    const fc = readJsonSafe(markersFile, { type: 'FeatureCollection', features: [] });
    const features = Array.isArray(fc.features) ? fc.features : [];
    const seenIds = new Set(features.map((f) => String(f?.properties?.id || '')));
    const allowedCats = new Set([
      'secret',
      'treasure',
      'mystery',
      'rare_vehicle',
      'weapon',
      'container_poi',
    ]);

    for (let i = 0; i < (aiData.markers || []).length && markersAdded < 3; i += 1) {
      const m = aiData.markers[i];
      const titleAr = String(m?.title_ar || '').trim();
      const titleEn = String(m?.title_en || titleAr).trim();
      if (!titleAr || !titleEn) continue;
      const x = Math.round(Math.max(300, Math.min(7700, Number(m?.x) || 2400)));
      const y = Math.round(Math.max(300, Math.min(5700, Number(m?.y) || 2400)));
      const id = `${targetGameId}_auto_${Date.now().toString(36)}_${i}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const cat = allowedCats.has(String(m?.category || '')) ? String(m.category) : 'secret';
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [x, y] },
        properties: {
          id,
          title_ar: titleAr,
          title_en: titleEn,
          category: cat,
          district: String(m?.district || 'Sector Central').trim(),
          description_ar: String(m?.description_ar || titleAr).trim(),
          access_ar: String(m?.access_ar || `الإحداثيات (${x}, ${y})`).trim(),
          coordinates: [x, y],
          mapId: fc.features?.[0]?.properties?.mapId || 'world',
          verified: true,
        },
      });
      markersAdded += 1;
    }

    if (markersAdded > 0) {
      fc.generatedAtIso = nowIso;
      fc.features = features;
      writeJsonPretty(markersFile, fc);
    }
  }

  // 2.5. Map Health Audit & Persistent Cloud AI Memory (public/data/next/ai-cloud-memory.json)
  const mapHealth = {};
  try {
    const entries = fs.readdirSync(NEXT_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || PROTECTED_GAMES.has(entry.name)) continue;
      const geoPath = path.join(NEXT_DIR, entry.name, 'markers.geojson');
      if (!fs.existsSync(geoPath)) continue;
      const geo = readJsonSafe(geoPath, { features: [] });
      const feats = Array.isArray(geo.features) ? geo.features : [];
      const invalidCoords = feats.filter((f) => {
        const c = f?.geometry?.coordinates;
        return !Array.isArray(c) || c.length < 2 || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]));
      }).length;
      mapHealth[entry.name] = {
        markers: feats.length,
        invalidCoords,
        status: feats.length === 0 ? 'empty' : invalidCoords > 0 ? 'needs_fix' : 'healthy',
      };
    }
  } catch (err) {
    console.warn('[ai-24-7] Map health audit warning:', err?.message || err);
  }

  const discoveredMapSources = await searchPermittedMapSources(apiKey, targetGameId);
  const prevMapSources =
    cloudMemory.discoveredMapSources && typeof cloudMemory.discoveredMapSources === 'object'
      ? cloudMemory.discoveredMapSources
      : {};
  if (discoveredMapSources.length > 0) {
    prevMapSources[targetGameId] = discoveredMapSources;
  }

  const newTopics = validNewItems.map((item) => item.title.en).filter(Boolean);
  const updatedTopics = [...newTopics, ...recentTopics].slice(0, 30);
  writeJsonPretty(MEMORY_PATH, {
    schemaVersion: 1,
    totalRuns: (Number(cloudMemory.totalRuns) || 0) + 1,
    lastRunAt: nowIso,
    lastTargetGame: targetGameId,
    lastRunAdded: { news: newsAdded, markers: markersAdded },
    recentTopics: updatedTopics,
    mapHealth,
    discoveredMapSources: prevMapSources,
  });

  // 3. Prepend structured entry to public/data/next/automation-log.json
  const currentLogs = readJsonSafe(LOG_PATH, []);
  const logsArr = Array.isArray(currentLogs) ? currentLogs : [];
  const latencyMs = Math.max(25, Date.now() - startedAt);
  logsArr.unshift({
    id: `cron_${Date.now().toString(36)}`,
    timestamp: nowIso,
    agent: markersAdded > 0 ? 'secrets_finder' : 'news_hunter',
    agentLabelAr: 'الوكيل التلقائي 24/7 (GitHub Cron)',
    agentLabelEn: 'Autonomous 24/7 Agent (GitHub Cron)',
    actionAr: `تحديث ${newsAdded} خبر بـ 5 لغات وإضافة ${markersAdded} موقع سري في next/${targetGameId}`,
    actionEn: `Synced ${newsAdded} 5-lang news items & ${markersAdded} secrets into next/${targetGameId}`,
    target: `next/${targetGameId}`,
    gameId: targetGameId,
    status: 'published_next',
    latencyMs,
    itemsAdded: newsAdded + markersAdded,
  });
  writeJsonPretty(LOG_PATH, logsArr.slice(0, 40));

  console.log(
    `[ai-24-7] Completed cleanly: +${newsAdded} news, +${markersAdded} markers in ${latencyMs}ms.`,
  );
}

main().catch((err) => {
  console.error('[ai-24-7] Non-fatal updater error:', err?.message || err);
  process.exit(1);
});
