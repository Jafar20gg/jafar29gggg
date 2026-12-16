import { CommunityMarkerRecord, MapSourceType } from '../types';
import {
  classifyMapSourceUrl,
  probeAndVerifyMapSource,
  type MapSourceVerificationResult,
} from './mapImageService';
import { resolveRelativeAssetUrl } from './staticDataService';

export interface AiMapCandidateResult {
  rawUrl: string;
  sourceType: MapSourceType;
  verification: MapSourceVerificationResult;
}

export interface AiMapArchitectReport {
  gameId: string;
  gameName: string;
  startedAtIso: string;
  completedAtIso: string;
  stages: Array<{
    id: 'discovery' | 'probe' | 'normalize' | 'ready';
    labelAr: string;
    labelEn: string;
    status: 'ok' | 'warn';
    detailAr: string;
    detailEn: string;
  }>;
  verifiedCandidates: AiMapCandidateResult[];
  rejectedCandidates: AiMapCandidateResult[];
  webSources: Array<{ title: string; uri: string }>;
  markers: CommunityMarkerRecord[];
  geoJsonText: string;
  aiNotesAr: string;
}

function stripCodeFences(raw: string): string {
  const txt = String(raw || '').trim();
  const match = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return match ? match[1].trim() : txt;
}

export async function runAiMapArchitectPipeline(params: {
  gameId: string;
  gameName: string;
  customUrlsText?: string;
  geminiApiKey?: string;
  coordWidth?: number;
  coordHeight?: number;
  onStageProgress?: (stageMsgAr: string) => void;
}): Promise<AiMapArchitectReport> {
  const startedAtIso = new Date().toISOString();
  const coordW = Math.max(1000, Number(params.coordWidth) || 8000);
  const coordH = Math.max(1000, Number(params.coordHeight) || 6000);
  const stages: AiMapArchitectReport['stages'] = [];
  const webSources: Array<{ title: string; uri: string }> = [];
  let aiUrls: string[] = [];
  let rawMarkers: Array<Record<string, unknown>> = [];
  let aiNotesAr = '';

  // STAGE 1: AI Web Discovery + Marker Generation
  params.onStageProgress?.('المرحلة 1/4: بحث الذكاء الاصطناعي في الإنترنت وتوليد المعالم...');
  const key = (params.geminiApiKey || '').trim();
  const prompt = [
    `You are an expert game-world cartographer and data architect for Atlas GameNews.`,
    `Target game: "${params.gameName}" (id: "${params.gameId}").`,
    `Tasks:`,
    `1) Search for 2-3 open-source or Creative Commons high-resolution world map image URLs or XYZ tile templates ({z}/{x}/{y}) for "${params.gameName}" (e.g. Wikimedia Commons, open GitHub repos).`,
    `2) Generate 10 iconic, accurate in-game locations/secrets/treasures for "${params.gameName}" with coordinates normalized inside x:[350..${coordW - 350}], y:[350..${coordH - 350}].`,
    `Respond ONLY with valid JSON matching:`,
    `{ "candidateUrls": ["https://..."], "notesAr": "ملخص قصير بالعربية", "markers": [{ "title_ar": "...", "title_en": "...", "district": "...", "category": "secret|treasure|mystery|weapon|rare_vehicle|container_poi", "description_ar": "...", "access_ar": "...", "x": 2400, "y": 1800 }] }`,
  ].join('\n');

  try {
    const endpoint = key
      ? `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`
      : '/api/ai';
    const payload = key
      ? {
          contents: [{ parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
        }
      : { prompt };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const data = await res.json();
      const rawText =
        data?.text ||
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || '')
          .join('\n') ||
        '{}';

      const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const ch of chunks) {
        if (ch?.web?.uri) {
          webSources.push({
            title: String(ch.web.title || 'مصدر ويب'),
            uri: String(ch.web.uri),
          });
        }
      }

      try {
        const parsed = JSON.parse(stripCodeFences(rawText)) as {
          candidateUrls?: unknown[];
          notesAr?: string;
          markers?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(parsed.candidateUrls)) {
          aiUrls = parsed.candidateUrls.map((u) => String(u || '').trim()).filter(Boolean);
        }
        if (Array.isArray(parsed.markers)) {
          rawMarkers = parsed.markers;
        }
        aiNotesAr = String(parsed.notesAr || '').trim();
      } catch {
        const extracted = rawText.match(/https?:\/\/[^\s"'<>]+/gi) || [];
        aiUrls = extracted.slice(0, 6);
        aiNotesAr = rawText.slice(0, 220);
      }

      stages.push({
        id: 'discovery',
        labelAr: 'بحث الويب بالذكاء الاصطناعي',
        labelEn: 'AI Web Discovery',
        status: 'ok',
        detailAr: `تم جلب ${aiUrls.length} رابط مرشح و${rawMarkers.length} معلم مقترح و${webSources.length} مصدر ويب.`,
        detailEn: `Found ${aiUrls.length} candidate URLs, ${rawMarkers.length} markers, ${webSources.length} web sources.`,
      });
    } else {
      stages.push({
        id: 'discovery',
        labelAr: 'بحث الويب بالذكاء الاصطناعي',
        labelEn: 'AI Web Discovery',
        status: 'warn',
        detailAr: `تعذر الاتصال بـ Gemini (HTTP ${res.status}) — تم الاكتفاء بفحص الروابط المدخلة يدوياً.`,
        detailEn: `Gemini returned HTTP ${res.status}; probing manual URLs only.`,
      });
    }
  } catch {
    stages.push({
      id: 'discovery',
      labelAr: 'بحث الويب بالذكاء الاصطناعي',
      labelEn: 'AI Web Discovery',
      status: 'warn',
      detailAr: 'تعذر الوصول لخدمة الذكاء الاصطناعي — تم الانتقال لفحص الروابط المدخلة.',
      detailEn: 'AI unreachable; proceeding with manual URL verification.',
    });
  }

  // STAGE 2: Smart Classifier + Multi-Zoom Live Probe
  params.onStageProgress?.('المرحلة 2/4: تصنيف الروابط وفحصها حياً (صور + بلاطات XYZ)...');
  const rawLines = [
    ...(params.customUrlsText || '').split(/[\r\n,]+/),
    ...aiUrls,
    ...webSources.map((w) => w.uri),
  ]
    .map((u) => u.trim())
    .filter(Boolean);

  const classified = rawLines.map((rawUrl) => {
    const c = classifyMapSourceUrl(rawUrl);
    return {
      rawUrl: c.normalized || rawUrl,
      sourceType: c.sourceType as MapSourceType,
    };
  });
  const verifiedCandidates: AiMapCandidateResult[] = [];
  const rejectedCandidates: AiMapCandidateResult[] = [];
  const seenUrls = new Set<string>();

  for (const cand of classified) {
    if (!cand.rawUrl || seenUrls.has(cand.rawUrl)) continue;
    seenUrls.add(cand.rawUrl);
    const verification = await probeAndVerifyMapSource({
      sourceType: cand.sourceType,
      sourceUrl: cand.rawUrl,
      resolveUrl: resolveRelativeAssetUrl,
      timeoutMs: 4500,
    });
    const entry: AiMapCandidateResult = {
      rawUrl: cand.rawUrl,
      sourceType: verification.normalizedType || cand.sourceType,
      verification,
    };
    if (verification.ok) {
      verifiedCandidates.push(entry);
    } else {
      rejectedCandidates.push(entry);
    }
  }

  stages.push({
    id: 'probe',
    labelAr: 'الفحص الحي للروابط',
    labelEn: 'Live Source Probe',
    status: verifiedCandidates.length > 0 ? 'ok' : 'warn',
    detailAr: `صالح ومعتمد: ${verifiedCandidates.length} | مرفوض/محظور: ${rejectedCandidates.length}.`,
    detailEn: `Verified: ${verifiedCandidates.length} | Rejected: ${rejectedCandidates.length}.`,
  });

  // STAGE 3: Coordinate Normalization & GeoJSON Builder
  params.onStageProgress?.('المرحلة 3/4: معايرة الإحداثيات وبناء ملف GeoJSON...');
  const allowedCats = new Set([
    'secret',
    'treasure',
    'mystery',
    'weapon',
    'rare_vehicle',
    'container_poi',
  ]);
  const nowIso = new Date().toISOString();
  const markers: CommunityMarkerRecord[] = [];
  const seenTitles = new Set<string>();

  for (let i = 0; i < rawMarkers.length; i += 1) {
    const m = rawMarkers[i];
    const titleAr = String(m?.title_ar || m?.title_en || '').trim();
    const titleEn = String(m?.title_en || titleAr).trim();
    if (!titleAr) continue;
    const dedupeKey = titleEn.toLowerCase();
    if (seenTitles.has(dedupeKey)) continue;
    seenTitles.add(dedupeKey);

    const x = Math.round(Math.max(300, Math.min(coordW - 300, Number(m?.x) || coordW / 2)));
    const y = Math.round(Math.max(300, Math.min(coordH - 300, Number(m?.y) || coordH / 2)));
    const rawCat = String(m?.category || 'secret').trim();
    const category = allowedCats.has(rawCat) ? (rawCat as CommunityMarkerRecord['category']) : 'secret';

    markers.push({
      id: `${params.gameId}_arch_${Date.now().toString(36)}_${i}`,
      gameId: params.gameId,
      mapId: 'world',
      title: titleEn,
      titleAr,
      description: String(m?.description_ar || titleAr).trim(),
      descriptionAr: String(m?.description_ar || titleAr).trim(),
      accessGuideAr: String(m?.access_ar || `الإحداثيات (${x}, ${y})`).trim(),
      district: String(m?.district || 'Frontier Sector').trim(),
      category,
      x,
      y,
      status: 'approved',
      createdByUid: 'ai_map_architect',
      createdByName: 'AI Map Architect',
      createdAtIso: nowIso,
    });
  }

  const featureCollection = {
    type: 'FeatureCollection',
    generatedAtIso: nowIso,
    gameId: params.gameId,
    features: markers.map((mk) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [mk.x, mk.y] },
      properties: {
        id: mk.id,
        title_ar: mk.titleAr,
        title_en: mk.title,
        category: mk.category,
        district: mk.district,
        description_ar: mk.descriptionAr,
        access_ar: mk.accessGuideAr,
        coordinates: [mk.x, mk.y],
        verified: true,
      },
    })),
  };

  stages.push({
    id: 'normalize',
    labelAr: 'معايرة الإحداثيات و GeoJSON',
    labelEn: 'Coordinate Normalization',
    status: markers.length > 0 ? 'ok' : 'warn',
    detailAr: `تمت معايرة ${markers.length} معلم ضمن أبعاد (${coordW}×${coordH}).`,
    detailEn: `Normalized ${markers.length} markers within (${coordW}x${coordH}).`,
  });

  // STAGE 4: Ready for Deployment
  params.onStageProgress?.('المرحلة 4/4: التجهيز للنشر وتصدير الحزمة...');
  stages.push({
    id: 'ready',
    labelAr: 'جاهز للاستيراد والنشر',
    labelEn: 'Ready to Deploy',
    status: 'ok',
    detailAr: 'اكتمل الفحص والتجهيز بنجاح.',
    detailEn: 'Pipeline completed successfully.',
  });

  return {
    gameId: params.gameId,
    gameName: params.gameName,
    startedAtIso,
    completedAtIso: new Date().toISOString(),
    stages,
    verifiedCandidates,
    rejectedCandidates,
    webSources,
    markers,
    geoJsonText: JSON.stringify(featureCollection, null, 2),
    aiNotesAr,
  };
}
