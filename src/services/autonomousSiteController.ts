import { Type } from './geminiSchemaTypes';
import type { User } from 'firebase/auth';
import type {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  GameNewsItem,
  GameSecretGuide,
  MapBackupSource,
} from '../types';
import {
  shortHeadlinesToGameNewsItems,
  ShortNewsHeadline,
  validateAndNormalizeGitHubPat,
} from './aiCuratorAndSync';
import { GAMES_REGISTRY } from '../data/games';
import {
  buildPlatformPublishFiles,
  publishRepoFilesAtomically,
  RepoFilePayload,
} from './githubSyncService';
import { canonicalizeGameId, canonicalizeMapId } from './gameIsolation';
import {
  getDefaultSameGameMapAsset,
  isBlockedExternalEmbedSite,
  isCrossGameLeakageUrl,
  probeAndVerifyMapSource,
  sanitizeBackupSources,
  sanitizeInternalOrDirectUrl,
  unwrapGoogleRedirectUrl,
} from './mapImageService';
import {
  saveCustomGameCloud,
  saveCustomMapCloud,
  saveNewsFeedToCloud,
} from './platformCatalogService';
import {
  GameMapPackage,
  MapSource,
  SecretMarker,
  secretMarkerToCommunityMarker,
  secretMarkerToSecretGuide,
} from './silentMapImporter';
import {
  isValidCommunityMarker,
  isValidGameSecretGuide,
  loadLocalCustomGames,
  loadLocalCustomMaps,
  loadLocalGameSecrets,
  loadLocalNewsItems,
  loadOwnerGitHubConfig,
  loadOwnerGitHubToken,
  loadVisitorMarkers,
  mergeGameSecretGuides,
  pruneBrokenExploreMapsAndSecrets,
  resolveRelativeAssetUrl,
  sanitizeExploreMapConfig,
  saveLocalCustomGame,
  saveLocalCustomMap,
  saveLocalGameSecrets,
  saveLocalNewsItems,
  saveOwnerGitHubSyncStatus,
  saveVisitorMarkers,
  deleteLocalCustomGame,
} from './staticDataService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';
import { supervisorInspectAndDispatch } from './supervisorAgent';
import {
  fetchExtractedContentViaProxy,
  type ProxyExtractResult,
} from './autoMapSecretsInjector';
import {
  deleteCustomUnifiedNextGame,
  saveCustomUnifiedNextGame,
  setActiveDataProfile,
  type UnifiedNextGameConfig,
  type UnifiedNextMarkerFeature,
  type UnifiedNextMarkersGeoJson,
} from './dataProfileService';
import { getNewsCategoryLabel } from '../i18n/platformI18n';

export interface AutoImportGameResult {
  game: GameDefinition;
  mapConfig: ExploreMapConfig;
  packageData: GameMapPackage;
  markersAdded: number;
  usedAccount: string;
  syncedToGitHub: boolean;
  commitSha?: string;
}

export interface ExecuteAdminCommandResult {
  summary: string;
  usedAccount: string;
  importedGames: string[];
  removedGames: string[];
  addedMarkersCount: number;
  addedNewsCount: number;
  syncedToGitHub: boolean;
  commitSha?: string;
}

function slugifyGameId(raw: string): string {
  const canon = canonicalizeGameId(raw);
  if (!canon || canon === 'default' || canon === 'arma_reforger') {
    return `game_${Date.now().toString(36)}`;
  }
  return canon;
}

function mergeUniqueMarkers(
  existing: SecretMarker[],
  incoming: SecretMarker[],
): SecretMarker[] {
  const result = [...existing];
  for (const item of incoming) {
    const exists = result.some(
      (m) =>
        m.id === item.id ||
        (m.category === item.category && Math.hypot(m.x - item.x, m.y - item.y) < 20),
    );
    if (!exists) result.push(item);
  }
  return result;
}

function mergeUniqueSources(existing: MapSource[], incoming: MapSource[]): MapSource[] {
  const seen = new Set(existing.map((s) => s.url));
  const merged = [...existing];
  for (const src of incoming) {
    if (src.url && !seen.has(src.url)) {
      seen.add(src.url);
      merged.push(src);
    }
  }
  return merged;
}

function sanitizePackageSources(
  rawSources: Array<Partial<MapSource>>,
  fallbackGenre: GameDefinition['genre'],
  gameId = '',
): MapSource[] {
  const candidateUrls: MapBackupSource[] = (Array.isArray(rawSources) ? rawSources : [])
    .filter((s) => {
      const url = typeof s?.url === 'string' ? s.url.trim() : '';
      if (!url || isBlockedExternalEmbedSite(url)) return false;
      if (/\.html?(\?|#|$)/i.test(url) || /#[^/]*,[^/]*,/.test(url)) return false;
      return true;
    })
    .map((s, idx) => ({
      sourceType: s.type === 'xyz_tiles' ? 'xyz_tiles' : 'image_url',
      sourceUrl: typeof s.url === 'string' ? s.url : '',
      label: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 40) : `src_${idx + 1}`,
    }));

  const sanitized = sanitizeBackupSources(candidateUrls, gameId).filter(
    (b) => !isBlockedExternalEmbedSite(b.sourceUrl) && !isCrossGameLeakageUrl(gameId, b.sourceUrl),
  );
  const localFallbackUrl = getDefaultSameGameMapAsset(gameId, undefined, fallbackGenre);

  if (sanitized.length === 0) {
    return [
      {
        id: 'local-hd-fallback',
        type: 'image_overlay',
        url: localFallbackUrl,
        bounds: [
          [0, 0],
          [8192, 8192],
        ],
      },
    ];
  }

  const out: MapSource[] = sanitized.map((b, idx) => ({
    id: b.label || `src_${idx + 1}`,
    type: b.sourceType === 'xyz_tiles' ? 'xyz_tiles' : 'image_overlay',
    url: b.sourceUrl,
    bounds: [
      [0, 0],
      [8192, 8192],
    ],
  }));

  if (!out.some((s) => s.url.startsWith('./assets/'))) {
    out.push({
      id: 'local-safe-mirror',
      type: 'image_overlay',
      url: localFallbackUrl,
      bounds: [
        [0, 0],
        [8192, 8192],
      ],
    });
  }

  return out.slice(0, 5);
}

export async function pushCatalogBundleAndPackagesToGitHub(params: {
  games: GameDefinition[];
  catalogOrder: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems?: GameNewsItem[];
  changedMaps?: Array<{ mapConfig: ExploreMapConfig; markers: CommunityMarkerRecord[] }>;
  extraPackages?: GameMapPackage[];
  commitMessage: string;
}): Promise<{ ok: boolean; commitSha?: string; commitUrl?: string; error?: string }> {
  const githubCfg = loadOwnerGitHubConfig();
  const patCheck = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
  if (!patCheck.valid || !patCheck.normalized || !githubCfg.owner || !githubCfg.repo) {
    return { ok: false, error: patCheck.error || 'GitHub settings or PAT not configured.' };
  }

  const gamesWithSecrets = params.games.map((g) => {
    if (g.mode === 'tactical_fcs') return g;
    const localSec = loadLocalGameSecrets(g.id);
    const mergedGame =
      localSec.length > 0 ? { ...g, secrets: mergeGameSecretGuides(g.secrets, localSec) } : g;
    return pruneBrokenExploreMapsAndSecrets(mergedGame);
  });

  const cleanChangedMaps = (params.changedMaps || [])
    .map((entry) => {
      const cleanCfg = sanitizeExploreMapConfig(entry.mapConfig);
      if (!cleanCfg) return null;
      return {
        mapConfig: cleanCfg,
        markers: (entry.markers || []).filter((m) =>
          isValidCommunityMarker(m, cleanCfg.coordWidth || 10000, cleanCfg.coordHeight || 10000),
        ),
      };
    })
    .filter((x): x is { mapConfig: ExploreMapConfig; markers: CommunityMarkerRecord[] } => Boolean(x));

  const baseFiles: RepoFilePayload[] = buildPlatformPublishFiles({
    settings: githubCfg,
    games: gamesWithSecrets,
    catalogOrder: params.catalogOrder,
    adSlots: params.adSlots,
    adsConfig: params.adsConfig,
    newsItems: params.newsItems,
    changedMaps: cleanChangedMaps,
  });

  const seenPaths = new Set(baseFiles.map((f) => f.path));
  for (const pkg of params.extraPackages || []) {
    if (!pkg || pkg.gameId === 'arma_reforger' || pkg.gameId === 'arma-reforger') continue;
    const pkgPath = `public/data/games/${pkg.gameId.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.json`;
    if (seenPaths.has(pkgPath)) continue;
    seenPaths.add(pkgPath);
    baseFiles.push({
      path: pkgPath,
      content: JSON.stringify(pkg, null, 2),
    });
  }

  const pushRes = await publishRepoFilesAtomically(
    githubCfg,
    patCheck.normalized,
    baseFiles,
    params.commitMessage,
  );

  if (pushRes.ok) {
    saveOwnerGitHubSyncStatus({
      status: 'success',
      triggerMode: 'auto',
      timestampMs: Date.now(),
      commitSha: pushRes.commitSha,
      commitUrl: pushRes.commitUrl,
      filesCount: pushRes.filesCount,
      repoFullName: `${githubCfg.owner}/${githubCfg.repo}`,
      branch: githubCfg.branch,
    });
  } else {
    saveOwnerGitHubSyncStatus({
      status: 'error',
      triggerMode: 'auto',
      timestampMs: Date.now(),
      repoFullName: `${githubCfg.owner}/${githubCfg.repo}`,
      branch: githubCfg.branch,
      error: pushRes.error || 'Auto-push failed.',
    });
    void supervisorInspectAndDispatch({
      domain: 'github_sync',
      sourceChannelOrKey: 'github_atomic_commit',
      errorMessage: pushRes.error || 'Auto-push to GitHub failed.',
      contextDetails: `Commit "${params.commitMessage}" failed on ${githubCfg.owner}/${githubCfg.repo}@${githubCfg.branch}`,
      autoTriggerFix: false,
    });
  }

  return pushRes;
}

/**
 * Fully autonomous game package importer using the isolated `data_secrets` channel:
 * generates bilingual metadata, theme colors, multi-source fallback map URLs,
 * and 12-18 verified secrets/treasures/rare vehicles, merges without duplicates,
 * saves locally (+ optional Firestore), and pushes atomically to GitHub.
 */
export async function autoImportCompleteGame(params: {
  gameTitle: string;
  currentGames?: GameDefinition[];
  catalogOrder?: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems?: GameNewsItem[];
  user?: User | null;
  skipGitHubPush?: boolean;
  apiKeyOverride?: string;
  extractedSource?: ProxyExtractResult | null;
}): Promise<AutoImportGameResult> {
  const title = params.gameTitle.trim();
  if (title.length < 2) {
    throw new Error('يرجى إدخال اسم اللعبة أولاً.');
  }
  if (/arma\s*reforger/i.test(title)) {
    throw new Error('Arma Reforger معزولة بالكامل ومحمية من الاستيراد أو التعديل الآلي.');
  }

  const ext = params.extractedSource;
  const extractedBlock =
    ext && ext.ok
      ? [
          `\nمحتوى حقيقي مستخرج عبر خادم الموقع من الرابط (${ext.finalUrl}):`,
          ext.title ? `عنوان الصفحة: ${ext.title}` : '',
          ext.description ? `وصف الصفحة: ${ext.description}` : '',
          ext.extractedCoords.length > 0
            ? `إحداثيات مستخرجة: ${JSON.stringify(ext.extractedCoords.slice(0, 20))}`
            : '',
          ext.textExcerpt ? `مقتطف المحتوى النظيف:\n${ext.textExcerpt.slice(0, 4500)}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const prompt = [
    `أنت وكيل إدارة واستيراد بيانات خرائط ألعاب بصلاحية كاملة.`,
    `المطلوب: إنشاء حزمة خريطة متكاملة للعبة "${title}" تتضمن:`,
    `1. معرف اللعبة gameId بالإنجليزية بحروف صغيرة (a-z, 0-9, _).`,
    `2. عنوان اللعبة بالعربية (ar) والإنجليزية (en) ووصف مختصر لكل لغة.`,
    `3. لون الثيم (accent hex) وتصنيف genre (open_world أو action_rpg أو survival_classic).`,
    `4. مصفوفة mapSources من 2 إلى 3 مصادر صور مباشرة (png/jpg/webp) أو بلاطات XYZ مخصصة للعبة نفسها — يُمنع تماماً إرجاع روابط مواقع تضمين مثل mapgenie.io أو ign.com أو map.gtadb.org أو صفحات HTML أو مسارات مصغرات المعاينة.`,
    `5. مصفوفة markers تضم 12 إلى 16 نقطة دقيقة تغطي الأماكن السرية (secret_location)، الكنوز (treasure)، والمركبات/العتاد النادر (rare_vehicle) بإحداثيات x و y بين 250 و 7800 مع عنوان وشرح واضح بالعربية والإنجليزية وتصنيف specialty (بدون روابط في العناوين).`,
    extractedBlock,
  ]
    .filter(Boolean)
    .join('\n');

  let rawResult: { result: string; accountUsed: string };
  try {
    rawResult = await runChannelWithServerFallback('data_secrets', prompt, {
      jsonOutput: true,
      apiKeyOverride: params.apiKeyOverride,
      allowLegacyFallback: true,
      allowServerFallback: true,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          gameId: { type: Type.STRING },
          title: {
            type: Type.OBJECT,
            properties: { ar: { type: Type.STRING }, en: { type: Type.STRING } },
            required: ['ar', 'en'],
          },
          description: {
            type: Type.OBJECT,
            properties: { ar: { type: Type.STRING }, en: { type: Type.STRING } },
            required: ['ar', 'en'],
          },
          genre: {
            type: Type.STRING,
            enum: ['open_world', 'action_rpg', 'survival_classic'],
          },
          theme: {
            type: Type.OBJECT,
            properties: {
              accent: { type: Type.STRING },
              surface: { type: Type.STRING },
              cardRadius: { type: Type.STRING },
            },
            required: ['accent'],
          },
          mapSources: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: { type: Type.STRING, enum: ['image_overlay', 'xyz_tiles'] },
                url: { type: Type.STRING },
              },
              required: ['id', 'type', 'url'],
            },
          },
          markers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['secret_location', 'treasure', 'rare_vehicle', 'easter_egg', 'boss'],
                },
                specialty: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                title: {
                  type: Type.OBJECT,
                  properties: { ar: { type: Type.STRING }, en: { type: Type.STRING } },
                  required: ['ar', 'en'],
                },
                description: {
                  type: Type.OBJECT,
                  properties: { ar: { type: Type.STRING }, en: { type: Type.STRING } },
                  required: ['ar', 'en'],
                },
              },
              required: ['id', 'category', 'specialty', 'x', 'y', 'title', 'description'],
            },
          },
        },
        required: ['gameId', 'title', 'genre', 'theme', 'markers'],
      },
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    void supervisorInspectAndDispatch({
      domain: 'secrets_maps',
      sourceChannelOrKey: 'data_secrets',
      errorMessage: errMsg,
      contextDetails: `Auto-import failed for game "${title}"`,
    });
    throw err;
  }

  const parsed = JSON.parse(stripJsonCodeFence(rawResult.result)) as {
    gameId?: string;
    title?: { ar?: string; en?: string };
    description?: { ar?: string; en?: string };
    genre?: GameDefinition['genre'];
    theme?: { accent?: string; surface?: string; cardRadius?: string };
    mapSources?: Array<Partial<MapSource>>;
    markers?: Array<Partial<SecretMarker>>;
  };

  const requestedSlug = canonicalizeGameId(title);
  const gameId =
    requestedSlug === 'gta6'
      ? 'gta6'
      : slugifyGameId(parsed.gameId || title);
  const existingPool = [...GAMES_REGISTRY, ...(params.currentGames || []), ...loadLocalCustomGames()];
  const existingGame = existingPool.find((g) => canonicalizeGameId(g.id) === gameId);
  const mapId = canonicalizeMapId(
    gameId,
    existingGame?.maps?.[0]?.mapId || (gameId === 'gta6' ? 'open_gta6' : `${gameId}_world`),
  );
  const genre: GameDefinition['genre'] =
    existingGame?.genre ||
    (parsed.genre === 'action_rpg' || parsed.genre === 'survival_classic'
      ? parsed.genre
      : 'open_world');

  const safeAccent =
    typeof parsed.theme?.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.theme.accent)
      ? parsed.theme.accent
      : '#fbbf24';

  const sanitizedSources = sanitizePackageSources(parsed.mapSources || [], genre, gameId);
  const verifiedRemoteSources: MapSource[] = [];
  for (const src of sanitizedSources) {
    if (src.url.startsWith('./assets/')) {
      verifiedRemoteSources.push(src);
      continue;
    }
    const probeRes = await probeAndVerifyMapSource({
      sourceType: src.type === 'xyz_tiles' ? 'xyz_tiles' : 'image_url',
      sourceUrl: src.url,
      resolveUrl: resolveRelativeAssetUrl,
      timeoutMs: 2500,
    });
    if (probeRes.ok) {
      verifiedRemoteSources.push({
        ...src,
        url: probeRes.normalizedUrl || src.url,
      });
    }
  }
  const effectiveSanitizedSources =
    verifiedRemoteSources.length > 0
      ? verifiedRemoteSources
      : sanitizePackageSources([], genre, gameId);

  const existingMap = loadLocalCustomMaps().find((m) => m.gameId === gameId && m.mapId === mapId);
  const prevBackupAsPkg: MapSource[] = (existingMap?.backupSources || [])
    .filter((b) => !isBlockedExternalEmbedSite(b.sourceUrl))
    .map((b, idx) => ({
      id: b.label || `prev_${idx}`,
      type: b.sourceType === 'xyz_tiles' ? 'xyz_tiles' : 'image_overlay',
      url: b.sourceUrl,
      bounds: [
        [0, 0],
        [8192, 8192],
      ],
    }));
  const mergedSources = mergeUniqueSources(prevBackupAsPkg, effectiveSanitizedSources);

  const normalizedMarkers: SecretMarker[] = (Array.isArray(parsed.markers) ? parsed.markers : [])
    .slice(0, 24)
    .map((m, idx): SecretMarker | null => {
      const rawTitleAr = typeof m.title?.ar === 'string' ? m.title.ar.trim() : '';
      const rawTitleEn = typeof m.title?.en === 'string' ? m.title.en.trim() : '';
      const combinedTitle = rawTitleAr || rawTitleEn;
      if (
        combinedTitle.length < 2 ||
        /https?:\/\/|<script|javascript:/i.test(combinedTitle)
      ) {
        return null;
      }
      const rawX = Number(m.x);
      const rawY = Number(m.y);
      if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
        return null;
      }
      const cat: SecretMarker['category'] =
        m.category === 'treasure' ||
        m.category === 'rare_vehicle' ||
        m.category === 'easter_egg' ||
        m.category === 'boss'
          ? m.category
          : 'secret_location';
      const x = Math.round(Math.max(100, Math.min(7900, rawX)));
      const y = Math.round(Math.max(100, Math.min(7900, rawY)));
      return {
        id:
          typeof m.id === 'string' && m.id.trim()
            ? m.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)
            : `${gameId}_m_${idx + 1}`,
        category: cat,
        specialty: typeof m.specialty === 'string' ? m.specialty.slice(0, 80) : 'سر مخفي',
        x,
        y,
        title: {
          ar: rawTitleAr || rawTitleEn,
          en: rawTitleEn || rawTitleAr,
        },
        description: {
          ar: m.description?.ar?.trim() || m.description?.en?.trim() || '',
          en: m.description?.en?.trim() || m.description?.ar?.trim() || '',
        },
        imageUrl: '',
        verified: true,
      };
    })
    .filter((item): item is SecretMarker => Boolean(item));

  const existingLocalMarkers = loadVisitorMarkers(gameId, mapId).filter((cm) =>
    isValidCommunityMarker(cm),
  );
  const existingAsSecret: SecretMarker[] = existingLocalMarkers.map((cm) => ({
    id: cm.id,
    category:
      cm.category === 'treasure'
        ? 'treasure'
        : cm.category === 'rare_vehicle'
        ? 'rare_vehicle'
        : cm.category === 'mystery'
        ? 'easter_egg'
        : cm.category === 'container_poi'
        ? 'boss'
        : 'secret_location',
    specialty: cm.accessGuide || '',
    x: cm.x,
    y: cm.z,
    title: { en: cm.title, ar: cm.localizedTitle?.ar || cm.title },
    description: { en: cm.description, ar: cm.localizedDescription?.ar || cm.description },
    verified: cm.moderationStatus === 'verified',
  }));
  const mergedPackageMarkers = mergeUniqueMarkers(existingAsSecret, normalizedMarkers);

  const packageData: GameMapPackage = {
    gameId,
    title: {
      ar: parsed.title?.ar?.trim() || title,
      en: parsed.title?.en?.trim() || title,
    },
    theme: {
      accent: safeAccent,
      surface: parsed.theme?.surface || '#0b1018',
      cardRadius: parsed.theme?.cardRadius || '10px',
    },
    mapSources: mergedSources,
    secretDataFeeds: [],
    markers: mergedPackageMarkers,
  };

  // Convert into platform local structures
  const primarySrc = mergedSources[0];
  const backupSrcs: MapBackupSource[] = mergedSources.slice(1).map((s) => ({
    sourceType: s.type === 'xyz_tiles' ? 'xyz_tiles' : 'image_url',
    sourceUrl: s.url,
    label: s.id,
  }));

  const rawMapConfig: ExploreMapConfig = {
    gameId,
    mapId,
    name: `${packageData.title.en} World Map`,
    nameAr: `خريطة ${packageData.title.ar}`,
    description: parsed.description?.en?.trim() || `Interactive exploration map for ${packageData.title.en}.`,
    descriptionAr:
      parsed.description?.ar?.trim() || `خريطة استكشاف تفاعلية شاملة للعبة ${packageData.title.ar}.`,
    sourceType: primarySrc?.type === 'xyz_tiles' ? 'xyz_tiles' : 'image_url',
    sourceUrl: primarySrc?.url || getDefaultSameGameMapAsset(gameId, mapId, genre),
    imageUrl: primarySrc?.url || getDefaultSameGameMapAsset(gameId, mapId, genre),
    ...(backupSrcs.length > 0 ? { backupSources: backupSrcs } : {}),
    coordWidth: 8192,
    coordHeight: 8192,
    minZoom: -3,
    maxNativeZoom: 4,
    maxZoom: 6,
    tileSize: 256,
    isCustom: true,
    updatedAtMs: Date.now(),
  };
  const mapConfig: ExploreMapConfig = sanitizeExploreMapConfig(rawMapConfig) || rawMapConfig;

  const secretGuides: GameSecretGuide[] = mergedPackageMarkers
    .map((m) => secretMarkerToSecretGuide(m, mapId))
    .filter((g) => isValidGameSecretGuide(g));
  const existingSecrets = loadLocalGameSecrets(gameId).filter((g) => isValidGameSecretGuide(g));
  const mergedSecrets = mergeGameSecretGuides(existingSecrets, secretGuides);
  saveLocalGameSecrets(gameId, mergedSecrets);

  const communityMarkers: CommunityMarkerRecord[] = mergedPackageMarkers
    .map((m, idx) => secretMarkerToCommunityMarker(m, gameId, mapId, idx))
    .filter((cm) => isValidCommunityMarker(cm, mapConfig.coordWidth, mapConfig.coordHeight));
  saveVisitorMarkers(gameId, mapId, communityMarkers);
  saveLocalCustomMap(mapConfig);

  const gameDef: GameDefinition = {
    id: gameId,
    name: packageData.title.en,
    nameAr: packageData.title.ar,
    shortName: packageData.title.en.slice(0, 24),
    badgeText: 'AI Atlas',
    description: mapConfig.description,
    descriptionAr: mapConfig.descriptionAr,
    accentColor: safeAccent,
    themePreset: 'auto',
    genre,
    mode: 'community_explore',
    storageNamespace: `game_${gameId}`,
    maps: [mapConfig],
    secrets: mergedSecrets,
    isBuiltIn: false,
    sortOrder: 40,
  };
  saveLocalCustomGame(gameDef);

  // Best-effort Firestore cloud sync when Owner is signed in
  if (params.user) {
    void saveCustomGameCloud(
      {
        gameId: gameDef.id,
        name: gameDef.name,
        nameAr: gameDef.nameAr,
        shortName: gameDef.shortName,
        badgeText: gameDef.badgeText,
        description: gameDef.description || '',
        descriptionAr: gameDef.descriptionAr || '',
        accentColor: gameDef.accentColor || '#fbbf24',
        themePreset: gameDef.themePreset,
        genre: gameDef.genre,
      },
      params.user,
    ).catch(() => {});
    void saveCustomMapCloud(
      {
        gameId,
        mapId,
        name: mapConfig.name,
        nameAr: mapConfig.nameAr,
        description: mapConfig.description,
        descriptionAr: mapConfig.descriptionAr,
        sourceType: mapConfig.sourceType,
        sourceUrl: mapConfig.sourceUrl || '',
        backupSources: mapConfig.backupSources,
        coordWidth: mapConfig.coordWidth,
        coordHeight: mapConfig.coordHeight,
      },
      params.user,
    ).catch(() => {});
  }

  let syncedToGitHub = false;
  let commitSha: string | undefined;

  if (!params.skipGitHubPush) {
    const allGames = new Map<string, GameDefinition>();
    (params.currentGames || []).forEach((g) => allGames.set(g.id, g));
    loadLocalCustomGames().forEach((g) => allGames.set(g.id, g));
    allGames.set(gameDef.id, gameDef);

    const pushRes = await pushCatalogBundleAndPackagesToGitHub({
      games: Array.from(allGames.values()),
      catalogOrder: params.catalogOrder || [],
      adSlots: params.adSlots,
      adsConfig: params.adsConfig,
      newsItems: params.newsItems || loadLocalNewsItems(),
      changedMaps: [{ mapConfig, markers: communityMarkers }],
      extraPackages: [packageData],
      commitMessage: `Auto-import game & secrets: ${gameId}`,
    });
    syncedToGitHub = pushRes.ok;
    commitSha = pushRes.commitSha;
  }

  return {
    game: gameDef,
    mapConfig,
    packageData,
    markersAdded: mergedPackageMarkers.length - existingAsSecret.length,
    usedAccount: rawResult.accountUsed,
    syncedToGitHub,
    ...(commitSha ? { commitSha } : {}),
  };
}

/**
 * Safely unwraps (e.g. google.com/url?q=...) and validates an external map/guide URL,
 * infers the target game cleanly (canonicalizing GTA 6 -> gta6 / open_gta6 and blocking Arma Reforger),
 * and imports its map + secrets bundle via the isolated `data_secrets` channel.
 */
export async function autoImportGameFromUrl(params: {
  url: string;
  currentGames?: GameDefinition[];
  catalogOrder?: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems?: GameNewsItem[];
  user?: User | null;
  skipGitHubPush?: boolean;
  apiKeyOverride?: string;
}): Promise<AutoImportGameResult & { resolvedUrl: string }> {
  const unwrapped = unwrapGoogleRedirectUrl(params.url || '');
  const checked = sanitizeInternalOrDirectUrl(unwrapped.url || params.url || '', {
    allowHttp: false,
    allowRelative: false,
  });
  if (!checked.valid || !checked.normalized) {
    throw new Error(
      checked.error || 'الرابط غير صالح أو غير آمن (يجب أن يكون HTTPS عاماً بدون روابط داخلية).',
    );
  }

  const resolvedUrl = checked.normalized;
  if (/arma[-_\s]*reforger/i.test(resolvedUrl)) {
    throw new Error('Arma Reforger معزولة بالكامل ومحمية من الاستيراد أو التعديل الآلي.');
  }

  if (isBlockedExternalEmbedSite(resolvedUrl)) {
    throw new Error(
      'تم رفض هذا الرابط لأنه موقع خرائط خارجي يمنع التضمين المباشر ولا يعمل كخريطة داخل الموقع (استخدم رابط صورة مباشر أو قالب XYZ).',
    );
  }

  const isXyzCandidate =
    resolvedUrl.includes('{z}') && resolvedUrl.includes('{x}') && resolvedUrl.includes('{y}');
  const isImageCandidate = /\.(png|jpe?g|webp|avif|gif|svg)(\?|$)/i.test(resolvedUrl);

  let verifiedDirectSource: MapBackupSource | null = null;
  if (isXyzCandidate || isImageCandidate) {
    const candidateType = isXyzCandidate ? 'xyz_tiles' : 'image_url';
    const probeRes = await probeAndVerifyMapSource({
      sourceType: candidateType,
      sourceUrl: resolvedUrl,
      resolveUrl: resolveRelativeAssetUrl,
    });
    if (!probeRes.ok) {
      throw new Error(probeRes.reasonAr || probeRes.reasonEn);
    }
    verifiedDirectSource = {
      sourceType: candidateType,
      sourceUrl: probeRes.normalizedUrl || resolvedUrl,
      label: 'Verified Imported Source',
    };
  }

  let extractedSource: ProxyExtractResult | null = null;
  if (!isXyzCandidate && !isImageCandidate) {
    const ext = await fetchExtractedContentViaProxy(resolvedUrl);
    if (ext.ok) {
      extractedSource = ext;
    }
  }

  let inferredTitle = '';
  if (extractedSource?.title) {
    const cleanPageTitle = extractedSource.title
      .split(/[|\-–—:]+/)[0]
      .replace(/\b(interactive map|map|wiki|guide|secrets?)\b/gi, '')
      .trim();
    if (cleanPageTitle.length >= 2) {
      inferredTitle = cleanPageTitle.slice(0, 60);
    }
  }
  if (!inferredTitle) {
    try {
      const u = new URL(resolvedUrl);
      const segments = u.pathname
        .split('/')
        .map((s) => decodeURIComponent(s).replace(/\.[a-z0-9]{2,5}$/i, '').trim())
        .filter((s) => s.length >= 2 && !/^(map|maps|guide|wiki|games|en|ar|world|index)$/i.test(s));
      const rawCandidate = segments[0] || u.hostname.replace(/^www\./, '').split('.')[0] || 'Imported Game';
      inferredTitle = rawCandidate.replace(/[-_]+/g, ' ').trim();
    } catch {
      inferredTitle = 'Imported Game';
    }
  }

  if (canonicalizeGameId(inferredTitle) === 'gta6' || /gta[-_\s]*(6|vi)|leonida/i.test(resolvedUrl)) {
    inferredTitle = 'GTA 6';
  }

  const imported = await autoImportCompleteGame({
    gameTitle: inferredTitle,
    currentGames: params.currentGames,
    catalogOrder: params.catalogOrder,
    adSlots: params.adSlots,
    adsConfig: params.adsConfig,
    newsItems: params.newsItems,
    user: params.user,
    skipGitHubPush: params.skipGitHubPush,
    apiKeyOverride: params.apiKeyOverride,
    extractedSource,
  });

  // Only attach a live-verified direct image or XYZ source (never unverified HTML iframe links)
  if (verifiedDirectSource) {
    const existingBackups = imported.mapConfig.backupSources || [];
    if (!existingBackups.some((b) => b.sourceUrl === verifiedDirectSource.sourceUrl)) {
      const updatedMap: ExploreMapConfig = {
        ...imported.mapConfig,
        backupSources: [verifiedDirectSource, ...existingBackups].slice(0, 6),
        updatedAtMs: Date.now(),
      };
      saveLocalCustomMap(updatedMap);
      imported.mapConfig = updatedMap;
    }
  }

  return {
    ...imported,
    resolvedUrl,
  };
}

/**
 * Full Autonomous Admin Command Executor using the isolated `auto_coding` channel:
 * interprets free-form Arabic/English Admin commands (add games, add secrets/vehicles,
 * remove games safely while protecting Arma Reforger, publish 1-line news briefs)
 * and commits all changes atomically to GitHub immediately.
 */
export async function executeAutonomousAdminCommand(params: {
  adminCommand: string;
  currentGames: GameDefinition[];
  catalogOrder: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems: GameNewsItem[];
  user?: User | null;
  apiKeyOverride?: string;
}): Promise<ExecuteAdminCommandResult> {
  const cmd = params.adminCommand.trim();
  if (cmd.length < 3) {
    throw new Error('يرجى كتابة أمر إداري واضح ليقوم الوكيل بتنفيذه.');
  }

  const snapshot = params.currentGames.map((g) => ({
    gameId: g.id,
    name: g.name,
    nameAr: g.nameAr,
    mode: g.mode,
    mapsCount: g.maps?.length || 0,
    secretsCount: g.secrets?.length || 0,
  }));

  const prompt = [
    `أنت مدير الموقع الآلي وتملك صلاحية تحكم كاملة في البيانات والخرائط والأخبار.`,
    `حالة الموقع الحالية (Arma Reforger محمية ومعزولة ويُمنع تعديلها أو حذفها):`,
    JSON.stringify(snapshot),
    `أمر المسؤول: "${cmd}"`,
    `نفّذ المطلوب وأعد كائن JSON منسقاً يحتوي على:`,
    `- summary: ملخص قصير بالعربية لما تم تنفيذه`,
    `- gamesToImport: أسماء ألعاب جديدة لإضافتها تلقائياً مع خرائطها وأسرارها (إن طُلب)`,
    `- gamesToRemove: معرفات gameId للحذف (إن طُلب، باستثناء arma_reforger)`,
    `- extraMarkers: علامات سرية أو سيارات إضافية لألعاب موجودة`,
    `- shortNews: عناوين أخبار مختصرة سطر واحد بالعربية والإنجليزية (بدون روابط خارجية)`,
  ].join('\n');

  let rawResult: { result: string; accountUsed: string };
  try {
    rawResult = await runChannelWithServerFallback('auto_coding', prompt, {
      jsonOutput: true,
      apiKeyOverride: params.apiKeyOverride,
      allowLegacyFallback: true,
      allowServerFallback: true,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          gamesToImport: { type: Type.ARRAY, items: { type: Type.STRING } },
          gamesToRemove: { type: Type.ARRAY, items: { type: Type.STRING } },
          extraMarkers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                gameId: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['secret_location', 'treasure', 'rare_vehicle', 'easter_egg', 'boss'],
                },
                specialty: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                titleAr: { type: Type.STRING },
                titleEn: { type: Type.STRING },
                descAr: { type: Type.STRING },
                descEn: { type: Type.STRING },
              },
              required: ['gameId', 'category', 'titleAr', 'titleEn', 'x', 'y'],
            },
          },
          shortNews: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                gameId: { type: Type.STRING },
                ar: { type: Type.STRING },
                en: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['update', 'secret_found', 'vehicle_drop', 'patch'],
                },
              },
              required: ['gameId', 'ar', 'en'],
            },
          },
        },
        required: ['summary'],
      },
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    void supervisorInspectAndDispatch({
      domain: 'coding_bug',
      sourceChannelOrKey: 'auto_coding',
      errorMessage: errMsg,
      contextDetails: `Autonomous admin command failed: "${cmd.slice(0, 120)}"`,
    });
    throw err;
  }

  const plan = JSON.parse(stripJsonCodeFence(rawResult.result)) as {
    summary?: string;
    gamesToImport?: string[];
    gamesToRemove?: string[];
    extraMarkers?: Array<{
      gameId: string;
      category?: SecretMarker['category'];
      specialty?: string;
      x?: number;
      y?: number;
      titleAr?: string;
      titleEn?: string;
      descAr?: string;
      descEn?: string;
    }>;
    shortNews?: Array<{
      gameId: string;
      ar: string;
      en: string;
      category?: ShortNewsHeadline['category'];
    }>;
  };

  const importedGames: string[] = [];
  const removedGames: string[] = [];
  const extraPackages: GameMapPackage[] = [];
  const changedMaps: Array<{ mapConfig: ExploreMapConfig; markers: CommunityMarkerRecord[] }> = [];
  let addedMarkersCount = 0;
  let addedNewsCount = 0;

  let workingGames = [...params.currentGames];

  // 1. Safe removal of non-Arma games if explicitly requested
  if (Array.isArray(plan.gamesToRemove)) {
    for (const targetId of plan.gamesToRemove) {
      if (!targetId || targetId === 'arma_reforger' || targetId === 'arma-reforger') continue;
      const found = workingGames.find((g) => g.id === targetId);
      if (found && found.mode !== 'tactical_fcs' && !found.isBuiltIn) {
        deleteLocalCustomGame(targetId);
        workingGames = workingGames.filter((g) => g.id !== targetId);
        removedGames.push(targetId);
      }
    }
  }

  // 2. Append extra markers/secrets to existing non-Arma games
  if (Array.isArray(plan.extraMarkers)) {
    for (let i = 0; i < plan.extraMarkers.length; i += 1) {
      const entry = plan.extraMarkers[i];
      if (!entry || !entry.gameId || entry.gameId === 'arma_reforger') continue;
      const targetGame = workingGames.find((g) => g.id === entry.gameId);
      if (!targetGame || targetGame.mode === 'tactical_fcs') continue;
      const targetMap = targetGame.maps?.[0];
      const mapId = targetMap?.mapId || `${targetGame.id}_world`;
      const secretMarker: SecretMarker = {
        id: `${targetGame.id}_cmd_${Date.now().toString(36)}_${i}`,
        category: entry.category || 'secret_location',
        specialty: entry.specialty || 'سر إضافي',
        x: Math.round(Math.max(100, Math.min(7900, Number(entry.x) || 3500))),
        y: Math.round(Math.max(100, Math.min(7900, Number(entry.y) || 3500))),
        title: { ar: entry.titleAr || entry.titleEn || 'موقع سري', en: entry.titleEn || entry.titleAr || 'Secret Spot' },
        description: { ar: entry.descAr || entry.descEn || '', en: entry.descEn || entry.descAr || '' },
        verified: true,
      };
      const guide = secretMarkerToSecretGuide(secretMarker, mapId);
      const prevSecrets = loadLocalGameSecrets(targetGame.id);
      saveLocalGameSecrets(targetGame.id, mergeGameSecretGuides(prevSecrets, [guide]));

      const cm = secretMarkerToCommunityMarker(secretMarker, targetGame.id, mapId, i);
      const prevMarkers = loadVisitorMarkers(targetGame.id, mapId);
      const exists = prevMarkers.some(
        (m) => m.id === cm.id || Math.hypot(m.x - cm.x, m.z - cm.z) < 25,
      );
      if (!exists) {
        const nextMarkers = [cm, ...prevMarkers];
        saveVisitorMarkers(targetGame.id, mapId, nextMarkers);
        addedMarkersCount += 1;
        if (targetMap) {
          changedMaps.push({ mapConfig: targetMap, markers: nextMarkers });
        }
      }
    }
  }

  // 3. Import new requested games completely
  if (Array.isArray(plan.gamesToImport)) {
    for (const gameName of plan.gamesToImport.slice(0, 3)) {
      if (!gameName || /arma\s*reforger/i.test(gameName)) continue;
      const imported = await autoImportCompleteGame({
        gameTitle: gameName,
        currentGames: workingGames,
        user: params.user,
        skipGitHubPush: true,
        apiKeyOverride: params.apiKeyOverride,
      });
      importedGames.push(imported.game.id);
      extraPackages.push(imported.packageData);
      changedMaps.push({
        mapConfig: imported.mapConfig,
        markers: loadVisitorMarkers(imported.game.id, imported.mapConfig.mapId),
      });
      workingGames = [...workingGames.filter((g) => g.id !== imported.game.id), imported.game];
    }
  }

  // 4. Add short 1-line news items if requested
  let workingNews = [...params.newsItems];
  if (Array.isArray(plan.shortNews) && plan.shortNews.length > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const headlines: ShortNewsHeadline[] = plan.shortNews
      .filter((n) => n && n.gameId !== 'arma_reforger' && (n.ar || n.en))
      .slice(0, 6)
      .map((n, idx) => ({
        id: `cmd_news_${Date.now().toString(36)}_${idx}`,
        gameId: n.gameId || workingGames[0]?.id || 'gta6',
        headlineAr: (n.ar || n.en).slice(0, 95),
        headlineEn: (n.en || n.ar).slice(0, 95),
        publishedAt: today,
        category: n.category || 'update',
      }));
    const converted = shortHeadlinesToGameNewsItems(headlines);
    if (converted.length > 0) {
      addedNewsCount = converted.length;
      workingNews = [...converted, ...workingNews].slice(0, 40);
      saveLocalNewsItems(workingNews);
      if (params.user) {
        void saveNewsFeedToCloud(workingNews, params.user).catch(() => {});
      }
    }
  }

  const summaryText = plan.summary?.trim() || 'تم تنفيذ الأمر الإداري الآلي بنجاح.';

  // 5. Commit all changes atomically to GitHub immediately
  const pushRes = await pushCatalogBundleAndPackagesToGitHub({
    games: workingGames,
    catalogOrder: params.catalogOrder,
    adSlots: params.adSlots,
    adsConfig: params.adsConfig,
    newsItems: workingNews,
    changedMaps,
    extraPackages,
    commitMessage: `Autonomous admin: ${summaryText.slice(0, 72)}`,
  });

  return {
    summary: summaryText,
    usedAccount: rawResult.accountUsed,
    importedGames,
    removedGames,
    addedMarkersCount,
    addedNewsCount,
    syncedToGitHub: pushRes.ok,
    ...(pushRes.commitSha ? { commitSha: pushRes.commitSha } : {}),
  };
}

export interface AutomationLogRecord {
  id: string;
  timestamp: string;
  agent: 'news_hunter' | 'secrets_finder' | 'health_guard' | 'translator_5lang' | 'game_generator' | string;
  agentLabelAr: string;
  agentLabelEn: string;
  actionAr: string;
  actionEn: string;
  target: string;
  gameId?: string;
  status: 'published_next' | 'verified' | 'reverted' | 'warning';
  latencyMs: number;
  itemsAdded: number;
}

const LOCAL_AUTOMATION_LOGS_KEY = 'atlas_automation_run_logs_v1';

export function loadLocalAutomationRunLogs(): AutomationLogRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_AUTOMATION_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AutomationLogRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendLocalAutomationLogRecord(entry: AutomationLogRecord): AutomationLogRecord[] {
  const existing = loadLocalAutomationRunLogs().filter((item) => item.id !== entry.id);
  const next = [entry, ...existing].slice(0, 60);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_AUTOMATION_LOGS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function loadAutomationRunLogs(): Promise<AutomationLogRecord[]> {
  const local = loadLocalAutomationRunLogs();
  let remote: AutomationLogRecord[] = [];
  if (typeof fetch === 'function') {
    try {
      const res = await fetch(resolveRelativeAssetUrl('./data/next/automation-log.json'), {
        cache: 'no-cache',
      });
      if (res.ok) {
        const parsed = await res.json();
        if (Array.isArray(parsed)) {
          remote = parsed as AutomationLogRecord[];
        }
      }
    } catch {
      // static fallback if offline or not yet generated
    }
  }
  const byId = new Map<string, AutomationLogRecord>();
  [...local, ...remote].forEach((item) => {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  });
  return Array.from(byId.values()).sort((a, b) =>
    String(b.timestamp || '').localeCompare(String(a.timestamp || '')),
  );
}

export function revertAutonomousAction(entryId: string): {
  ok: boolean;
  revertedGameId?: string;
  logs: AutomationLogRecord[];
} {
  const current = loadLocalAutomationRunLogs();
  let revertedGameId: string | undefined;
  const updated = current.map((item) => {
    if (item.id !== entryId) return item;
    if (item.gameId && item.gameId !== 'arma_reforger') {
      deleteCustomUnifiedNextGame(item.gameId);
      revertedGameId = item.gameId;
    }
    return {
      ...item,
      status: 'reverted' as const,
      actionAr: `${item.actionAr} (تم التراجع)`,
      actionEn: `${item.actionEn} (Reverted)`,
    };
  });

  if (!updated.some((item) => item.id === entryId)) {
    updated.unshift({
      id: entryId,
      timestamp: new Date().toISOString(),
      agent: 'health_guard',
      agentLabelAr: 'عزل النسخ Safe Rollback',
      agentLabelEn: 'Safe Rollback Guard',
      actionAr: 'تم التراجع وعزل التحديث من مسار Next',
      actionEn: 'Reverted action from Next profile cleanly',
      target: 'next',
      status: 'reverted',
      latencyMs: 12,
      itemsAdded: 0,
    });
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_AUTOMATION_LOGS_KEY, JSON.stringify(updated.slice(0, 60)));
    }
  } catch {
    // ignore storage errors
  }

  return { ok: true, revertedGameId, logs: updated };
}

export interface GenerateCompleteUnifiedGameResult {
  gameId: string;
  config: UnifiedNextGameConfig;
  markers: UnifiedNextMarkersGeoJson;
  translations: {
    ar: string;
    en: string;
    fr: string;
    es: string;
    tr: string;
  };
  markersCount: number;
  usedAccount: string;
  syncedToGitHub: boolean;
  commitSha?: string;
}

/**
 * Single-Input AI Game Generator:
 * Accepts just a game name (plus optional notes), generates 5-language metadata + GeoJSON secrets,
 * saves into the isolated `next` profile (NEVER touching `stable` or `arma_reforger`),
 * switches to `next` if requested, and logs the run in 24/7 Automation Logs.
 */
export async function generateAndSaveCompleteUnifiedGame(params: {
  rawGameName: string;
  extraNotes?: string;
  activateNextProfile?: boolean;
  user?: User | null;
  currentGames?: GameDefinition[];
  catalogOrder?: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems?: GameNewsItem[];
  skipGitHubPush?: boolean;
}): Promise<GenerateCompleteUnifiedGameResult> {
  const title = params.rawGameName.trim();
  if (title.length < 2) {
    throw new Error('يرجى إدخال اسم اللعبة الجديدة أولاً.');
  }
  if (/arma[-_\s]*reforger/i.test(title)) {
    throw new Error('Arma Reforger محمية ومعزولة تماماً ولا يمكن تعديلها أو إعادة توليدها.');
  }

  const startedAt = Date.now();
  const prompt = [
    `Generate a complete Atlas Unified Next interactive map configuration and curated secrets bundle for the video game: "${title}".`,
    params.extraNotes?.trim() ? `Owner notes: ${params.extraNotes.trim()}` : '',
    `Provide natural, idiomatic titles in all 5 languages (ar, en, fr, es, tr), authentic open-world/dungeon/secret districts, Arabic guide steps, and 8-12 coordinates within [400..7600, 400..5600].`,
    `Use categories strictly from: secret, treasure, mystery, rare_vehicle, weapon, container_poi.`,
    `Do NOT emit placeholder URLs or copyrighted third-party map embeds.`,
  ]
    .filter(Boolean)
    .join('\n');

  const rawResult = await runChannelWithServerFallback('data_secrets', prompt, {
    jsonOutput: true,
    allowLegacyFallback: true,
    allowServerFallback: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING },
        translations: {
          type: Type.OBJECT,
          properties: {
            ar: { type: Type.STRING },
            en: { type: Type.STRING },
            fr: { type: Type.STRING },
            es: { type: Type.STRING },
            tr: { type: Type.STRING },
          },
          required: ['ar', 'en', 'fr', 'es', 'tr'],
        },
        description_ar: { type: Type.STRING },
        description_en: { type: Type.STRING },
        genre: { type: Type.STRING, enum: ['open_world', 'action_rpg', 'survival_classic'] },
        accentColor: { type: Type.STRING },
        features: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title_ar: { type: Type.STRING },
              title_en: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['secret', 'treasure', 'mystery', 'rare_vehicle', 'weapon', 'container_poi'],
              },
              district: { type: Type.STRING },
              description_ar: { type: Type.STRING },
              access_ar: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
            },
            required: ['title_ar', 'title_en', 'category', 'district', 'description_ar', 'access_ar', 'x', 'y'],
          },
        },
      },
      required: ['id', 'translations', 'description_ar', 'description_en', 'genre', 'features'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(rawResult.result)) as {
    id?: string;
    translations?: Partial<Record<'ar' | 'en' | 'fr' | 'es' | 'tr', string>>;
    description_ar?: string;
    description_en?: string;
    genre?: GameDefinition['genre'];
    accentColor?: string;
    features?: Array<{
      id?: string;
      title_ar?: string;
      title_en?: string;
      category?: string;
      district?: string;
      description_ar?: string;
      access_ar?: string;
      x?: number;
      y?: number;
    }>;
  };

  const gameId = slugifyGameId(parsed.id || title);
  const tr = {
    ar: parsed.translations?.ar?.trim() || title,
    en: parsed.translations?.en?.trim() || title,
    fr: parsed.translations?.fr?.trim() || parsed.translations?.en?.trim() || title,
    es: parsed.translations?.es?.trim() || parsed.translations?.en?.trim() || title,
    tr: parsed.translations?.tr?.trim() || parsed.translations?.en?.trim() || title,
  };
  const genre: GameDefinition['genre'] =
    parsed.genre === 'action_rpg' || parsed.genre === 'survival_classic'
      ? parsed.genre
      : 'open_world';
  const safeAccent =
    typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
      ? parsed.accentColor
      : '#fbbf24';
  const defaultMapAsset = getDefaultSameGameMapAsset(gameId, 'world', genre);

  const config: UnifiedNextGameConfig = {
    schemaVersion: 1,
    profile: 'next',
    id: gameId,
    name_ar: tr.ar,
    name_en: tr.en,
    mode: 'community_explore',
    defaultMapId: 'world',
    center: [4000, 3000],
    zoom: { min: -3, default: 0, max: 3 },
    coordWidth: 8000,
    coordHeight: 6000,
    styles: [
      {
        id: 'primary',
        label_ar: 'الخريطة الأساسية',
        label_en: 'Primary Map',
        imageUrl: defaultMapAsset,
      },
      {
        id: 'tactical',
        label_ar: 'الخريطة الليلية',
        label_en: 'Tactical Night',
        imageUrl: defaultMapAsset,
      },
    ],
    attribution: 'Atlas Games Explorer · Autonomous AI Atlas',
    sourceType: 'image_url',
    hasDemElevation: false,
    description_ar:
      parsed.description_ar?.trim() || `أطلس ${tr.ar} التفاعلي والأسرار المولّد بالذكاء الاصطناعي.`,
    description_en:
      parsed.description_en?.trim() || `AI-generated interactive world atlas and secrets for ${tr.en}.`,
    accentColor: safeAccent,
    genre,
    verifiedSources: [],
  };

  const allowedCats = new Set([
    'secret',
    'treasure',
    'mystery',
    'rare_vehicle',
    'weapon',
    'container_poi',
  ]);
  const features: UnifiedNextMarkerFeature[] = (Array.isArray(parsed.features) ? parsed.features : [])
    .slice(0, 16)
    .map((f, idx): UnifiedNextMarkerFeature => {
      const x = Math.round(Math.max(250, Math.min(7750, Number(f.x) || 1200 + idx * 450)));
      const y = Math.round(Math.max(250, Math.min(5750, Number(f.y) || 1100 + ((idx * 530) % 4200))));
      const cat = allowedCats.has(String(f.category || '')) ? String(f.category) : 'secret';
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [x, y] },
        properties: {
          id:
            typeof f.id === 'string' && f.id.trim()
              ? f.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)
              : `${gameId}_spot_${idx + 1}`,
          title_ar: f.title_ar?.trim() || f.title_en?.trim() || `موقع سري ${idx + 1}`,
          title_en: f.title_en?.trim() || f.title_ar?.trim() || `Secret Spot ${idx + 1}`,
          category: cat,
          district: f.district?.trim() || 'القطاع المركزي',
          description_ar:
            f.description_ar?.trim() || `نقطة استكشافية متقدمة في ${tr.ar}.`,
          access_ar:
            f.access_ar?.trim() || `1. توجه للإحداثيات (${x}, ${y}) 2. افحص المعلم القريب 3. اجمع الغنيمة.`,
          coordinates: [x, y],
          mapId: 'world',
          verified: true,
        },
      };
    });

  const markers: UnifiedNextMarkersGeoJson = {
    type: 'FeatureCollection',
    gameId,
    profile: 'next',
    generatedAtIso: new Date().toISOString(),
    features,
  };

  const saved = saveCustomUnifiedNextGame({ config, markers });
  if (params.activateNextProfile !== false) {
    setActiveDataProfile('next');
  }

  // Publish standalone automation log entry
  const latencyMs = Math.max(40, Date.now() - startedAt);
  appendLocalAutomationLogRecord({
    id: `gen_${gameId}_${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    agent: 'game_generator',
    agentLabelAr: 'مولّد الألعاب بالذكاء الاصطناعي',
    agentLabelEn: 'AI Game Generator',
    actionAr: `توليد أطلس ${tr.ar} (5 لغات · ${features.length} موقع سري)`,
    actionEn: `Generated ${tr.en} atlas (5 langs · ${features.length} spots)`,
    target: `next/${gameId}`,
    gameId,
    status: 'published_next',
    latencyMs,
    itemsAdded: features.length,
  });

  // Best-effort GitHub atomic push when Owner PAT is configured
  let syncedToGitHub = false;
  let commitSha: string | undefined;
  const patCheck = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
  const githubCfg = loadOwnerGitHubConfig();
  if (!params.skipGitHubPush && patCheck.valid && patCheck.normalized && githubCfg.owner && githubCfg.repo) {
    const pushRes = await publishRepoFilesAtomically(
      githubCfg,
      patCheck.normalized,
      [
        {
          path: `public/data/next/${gameId}/config.json`,
          content: JSON.stringify(saved.config, null, 2),
        },
        {
          path: `public/data/next/${gameId}/markers.geojson`,
          content: JSON.stringify(saved.markers, null, 2),
        },
        {
          path: 'public/data/next/automation-log.json',
          content: JSON.stringify(loadLocalAutomationRunLogs(), null, 2),
        },
      ],
      `AI Generate Unified Next Game: ${gameId} (5 langs, ${features.length} secrets)`,
    );
    syncedToGitHub = pushRes.ok;
    commitSha = pushRes.commitSha;
  }

  // Ensure label helper stays referenced cleanly if news category formatting is used
  void getNewsCategoryLabel;

  return {
    gameId,
    config: saved.config,
    markers: saved.markers,
    translations: tr,
    markersCount: features.length,
    usedAccount: rawResult.accountUsed,
    syncedToGitHub,
    ...(commitSha ? { commitSha } : {}),
  };
}



