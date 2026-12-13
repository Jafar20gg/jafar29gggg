import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAiGatewayRequest } from '../../functions/api/ai';
import { handleRawgProxyRequest } from '../../functions/api/rawg';
import { handleMediaWikiProxyRequest } from '../../functions/api/mediawiki';
import { handleEdgeAdminAuthRequest } from '../../functions/api/admin-auth/[[path]]';
import { sanitizeServerSecretKey } from '../../server/geminiService';
import { OPENROUTER_FREE_MODELS } from './fallbackProviderService';
import { callSingleKeyByProvider } from './aiProviderRouter';
import {
  evaluateAndApproveProposal,
  loadSupervisorIssues,
  saveSupervisorIssues,
} from './supervisorAgent';
import { getPlatformText } from '../i18n/platformI18n';
import {
  deleteLocalCustomMap,
  loadLocalCustomMaps,
  purgeLocalUploadedMaps,
  runOneTimeUploadedMapPurgeIfNeeded,
  saveLocalCustomMap,
} from './staticDataService';
import {
  loadLastSessionSnapshot,
  purgeDeletedMapsFromSessionAndSpots,
  saveLastSessionSnapshot,
} from './sessionResumeService';
import { saveScopedJson } from './gameIsolation';

describe('Platform Upgrade: AI Gateway, Proxies, Supervisor Auto-Approval & UI Grammar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('/api/ai routes Gemini -> Groq -> OpenRouter with openrouter/free, X-Title Atlas GameNews, and zero key leaks', async () => {
    const statusRes = await handleAiGatewayRequest(
      new Request('https://atlas-gamenews.pages.dev/api/ai', { method: 'GET' }),
      { GEMINI_API_KEY: 'AIzaTestSecret123456', OPENROUTER_API_KEY: 'sk-or-testsecret123456' },
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      ok: boolean;
      serverKeyConfigured: boolean;
      providers: { gemini: boolean; groq: boolean; openrouter: boolean };
    };
    expect(statusJson.ok).toBe(true);
    expect(statusJson.serverKeyConfigured).toBe(true);
    expect(statusJson.providers.gemini).toBe(true);
    expect(statusJson.providers.groq).toBe(false);
    expect(statusJson.providers.openrouter).toBe(true);

    const calls: Array<{ url: string; headers: HeadersInit | undefined; body: Record<string, unknown> }> = [];
    const mockFetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, headers: init?.headers, body: parsedBody });

      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: 'Overloaded' } }), { status: 503 });
      }
      if (url.includes('api.groq.com')) {
        return new Response(JSON.stringify({ error: { message: 'Rate limited' } }), { status: 429 });
      }
      if (url.includes('openrouter.ai/api/v1/chat/completions')) {
        return new Response(
          JSON.stringify({
            model: 'openrouter/free',
            choices: [{ message: { content: 'تم الفحص عبر OpenRouter بنجاح.' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const gwRes = await handleAiGatewayRequest(
      new Request('https://atlas-gamenews.pages.dev/api/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'https://atlas-gamenews.pages.dev',
        },
        body: JSON.stringify({ prompt: 'افحص حالة الخرائط' }),
      }),
      {
        GEMINI_API_KEY: 'AIzaTestSecret123456',
        GROQ_API_KEY: 'gsk_testSecret1234567890',
        OPENROUTER_API_KEY: 'sk-or-testSecret1234567890',
      },
      mockFetcher,
    );

    expect(gwRes.status).toBe(200);
    const gwJson = (await gwRes.json()) as {
      ok: boolean;
      provider: string;
      model: string;
      text: string;
    };
    expect(gwJson.ok).toBe(true);
    expect(gwJson.provider).toBe('openrouter');
    expect(gwJson.model).toBe('openrouter/free');
    expect(gwJson.text).toContain('OpenRouter');

    const orCall = calls.find((c) => c.url.includes('openrouter.ai/api/v1/chat/completions'));
    expect(orCall).toBeDefined();
    expect(orCall?.body.model).toBe('openrouter/free');
    expect(orCall?.body.reasoning).toBeUndefined();
    const hdrs = orCall?.headers as Record<string, string>;
    expect(hdrs['X-Title']).toBe('Atlas GameNews');
    expect(hdrs['HTTP-Referer']).toBe('https://atlas-gamenews.pages.dev');
  });

  it('OpenRouter client router omits deprecated 404 models and sets Atlas GameNews headers', async () => {
    expect(OPENROUTER_FREE_MODELS).toEqual(['openrouter/free']);

    const origFetch = globalThis.fetch;
    let capturedBody: Record<string, unknown> = {};
    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      capturedHeaders = (init?.headers || {}) as Record<string, string>;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'OK from openrouter/free' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    try {
      const res = await callSingleKeyByProvider({
        apiKey: 'sk-or-v1-test1234567890abcdef',
        prompt: 'Status check',
      });
      expect(res.provider).toBe('openrouter');
      expect(res.model).toBe('openrouter/free');
      expect(capturedBody.model).toBe('openrouter/free');
      expect(capturedBody.reasoning).toBeUndefined();
      expect(capturedHeaders['X-Title']).toBe('Atlas GameNews');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('/api/rawg caches responses for 1 hour and protects RAWG_API_KEY, and /api/mediawiki blocks SSRF hosts', async () => {
    const rawgFetcher = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toContain('key=rawg_secret_999');
      return new Response(
        JSON.stringify({
          results: [
            {
              id: 3498,
              slug: 'grand-theft-auto-v',
              name: 'Grand Theft Auto V',
              released: '2013-09-17',
              background_image: 'https://media.rawg.io/media/games/gta5.jpg',
              rating: 4.47,
              metacritic: 96,
              genres: [{ name: 'Action' }],
              platforms: [{ platform: { name: 'PC' } }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const rawgRes = await handleRawgProxyRequest(
      new Request('https://atlas-gamenews.pages.dev/api/rawg?q=gta'),
      { RAWG_API_KEY: 'rawg_secret_999' },
      rawgFetcher,
    );
    expect(rawgRes.status).toBe(200);
    expect(rawgRes.headers.get('Cache-Control')).toBe('public, max-age=3600');
    const rawgBody = await rawgRes.text();
    expect(rawgBody).not.toContain('rawg_secret_999');
    expect(JSON.parse(rawgBody).results[0].name).toBe('Grand Theft Auto V');

    const ssrfRes = await handleMediaWikiProxyRequest(
      new Request('https://atlas-gamenews.pages.dev/api/mediawiki?host=127.0.0.1&q=test'),
    );
    expect(ssrfRes.status).toBe(403);

    const wikiFetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          query: {
            pages: [
              {
                pageid: 42,
                title: 'Leonida',
                extract: 'State featured in GTA VI.',
                canonicalurl: 'https://gta.fandom.com/wiki/Leonida',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const wikiRes = await handleMediaWikiProxyRequest(
      new Request('https://atlas-gamenews.pages.dev/api/mediawiki?host=gta.fandom.com&q=Leonida'),
      wikiFetcher,
    );
    expect(wikiRes.status).toBe(200);
    const wikiJson = (await wikiRes.json()) as { ok: boolean; pages: Array<{ title: string }> };
    expect(wikiJson.ok).toBe(true);
    expect(wikiJson.pages[0].title).toBe('Leonida');
  });

  it('/api/admin-auth edge handler issues and verifies HMAC bearer tokens for ADMIN_PASSCODE', async () => {
    const env = { ADMIN_PASSCODE: 'AtlasSecret!2026' };

    const statusRes = await handleEdgeAdminAuthRequest(
      new Request('https://atlas-gamenews.pages.dev/api/admin-auth/status'),
      env,
    );
    expect((await statusRes.json()) as { mode: string }).toMatchObject({
      available: true,
      mode: 'passcode_ready',
      source: 'env',
    });

    const badLogin = await handleEdgeAdminAuthRequest(
      new Request('https://atlas-gamenews.pages.dev/api/admin-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      }),
      env,
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await handleEdgeAdminAuthRequest(
      new Request('https://atlas-gamenews.pages.dev/api/admin-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'AtlasSecret!2026' }),
      }),
      env,
    );
    expect(goodLogin.status).toBe(200);
    const { token } = (await goodLogin.json()) as { token: string };
    expect(token).toContain('.');

    const sessionRes = await handleEdgeAdminAuthRequest(
      new Request('https://atlas-gamenews.pages.dev/api/admin-auth/session', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(sessionRes.status).toBe(200);
    expect((await sessionRes.json()) as { authenticated: boolean }).toMatchObject({
      authenticated: true,
      role: 'owner',
    });
  });

  it('supervisorAgent auto-approves safe non-Arma proposals and auto-rejects unsafe/Arma ones', () => {
    saveSupervisorIssues([
      {
        id: 'iss_test_1',
        domain: 'coding_bug',
        severity: 'high',
        sourceChannelOrKey: 'auto_coding',
        errorMessage: 'Minor UI overflow',
        verifiedBySupervisor: true,
        assignedTargetChannel: 'auto_coding',
        dispatchInstruction: 'Add overflow-x-hidden',
        status: 'awaiting_approval',
        createdAt: new Date().toISOString(),
      },
    ]);

    const approved = evaluateAndApproveProposal({
      domain: 'code_patch',
      gameId: 'gta6',
      targetFile: 'src/components/LandingPage.tsx',
      summaryAr: 'إصلاح التمرير الأفقي في الصفحة الرئيسية',
      codePatch: 'className="overflow-x-hidden"',
      openAreas: [],
      criticalCount: 0,
    });
    expect(approved.approved).toBe(true);
    expect(approved.decisionStatus).toBe('auto_approved');
    expect(approved.badgeAr).toBe('تمت الموافقة التلقائية والتنفيذ ✓');
    expect(approved.closedIssuesCount).toBe(1);
    expect(loadSupervisorIssues()[0].resolvedBy).toBe('supervisor_auto');

    const rejectedArma = evaluateAndApproveProposal({
      domain: 'code_patch',
      gameId: 'arma_reforger',
      targetFile: 'src/data/ballistics.ts',
      summaryAr: 'Overwrite Arma Reforger ballistics table',
    });
    expect(rejectedArma.approved).toBe(false);
    expect(rejectedArma.decisionStatus).toBe('auto_rejected');
    expect(rejectedArma.badgeAr).toBe('مرفوض من المشرف ✕');

    const rejectedRedirect = evaluateAndApproveProposal({
      domain: 'news',
      summaryAr: 'News item',
      urlToApply: 'https://www.google.com/url?q=https://example.com',
    });
    expect(rejectedRedirect.approved).toBe(false);
    expect(rejectedRedirect.decisionStatus).toBe('auto_rejected');
  });

  it('Arabic platform grammar uses لعبة جاهزة للاستكشاف', () => {
    expect(getPlatformText('ar').gamesReadySuffix).toBe('لعبة جاهزة للاستكشاف');
  });

  it('rejects placeholder AI secrets (__AI..., MY_...) in server and gateway checks', async () => {
    expect(sanitizeServerSecretKey('__AI_STUDIO_PLACEHOLDER_KEY_1234567890')).toBe('');
    expect(sanitizeServerSecretKey('MY_GEMINI_API_KEY')).toBe('');
    expect(sanitizeServerSecretKey('AIzaSyValidTestKey1234567890')).toBe('AIzaSyValidTestKey1234567890');

    const res = await handleAiGatewayRequest(
      new Request('https://atlas-gamenews.pages.dev/api/ai', { method: 'GET' }),
      { GEMINI_API_KEY: '__AI_STUDIO_PLACEHOLDER_KEY_1234567890' },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { serverKeyConfigured: boolean; providers: { gemini: boolean } };
    expect(json.serverKeyConfigured).toBe(false);
    expect(json.providers.gemini).toBe(false);
  });

  it('purges uploaded maps from local memory & session while preserving external URL maps and arma_reforger isolation', () => {
    saveLocalCustomMap({
      mapId: 'uploaded_leonida_poster',
      gameId: 'gta6',
      name: 'Uploaded Poster',
      nameAr: 'ملصق مرفوع',
      description: '',
      descriptionAr: '',
      sourceType: 'uploaded_image',
      sourceUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
      imageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
      coordWidth: 4000,
      coordHeight: 4000,
      minZoom: -3,
      maxNativeZoom: 3,
      maxZoom: 4,
      tileSize: 256,
      isCustom: true,
      authorUid: 'local',
      updatedAtMs: Date.now(),
    });
    saveLocalCustomMap({
      mapId: 'external_vice_hd',
      gameId: 'gta6',
      name: 'External HD',
      nameAr: 'خريطة خارجية',
      description: '',
      descriptionAr: '',
      sourceType: 'image_url',
      sourceUrl: 'https://cdn.example.com/gta6/vice_hd.jpg',
      imageUrl: 'https://cdn.example.com/gta6/vice_hd.jpg',
      coordWidth: 4000,
      coordHeight: 4000,
      minZoom: -3,
      maxNativeZoom: 3,
      maxZoom: 4,
      tileSize: 256,
      isCustom: true,
      authorUid: 'local',
      updatedAtMs: Date.now(),
    });
    saveScopedJson('gta6', 'shell', 'active_map', 'uploaded_leonida_poster');
    saveScopedJson('arma_reforger', 'shell', 'active_map', 'everon');
    saveLastSessionSnapshot({
      mode: 'workspace',
      gameId: 'gta6',
      mapId: 'uploaded_leonida_poster',
      portalTab: 'maps',
    });

    const firstBoot = runOneTimeUploadedMapPurgeIfNeeded();
    expect(firstBoot.ran).toBe(true);
    expect(firstBoot.removedCount).toBe(1);
    expect(firstBoot.removedMapIds).toContain('uploaded_leonida_poster');
    purgeDeletedMapsFromSessionAndSpots(firstBoot.removedMapIds);

    expect(loadLocalCustomMaps().map((m) => m.mapId)).toEqual(['external_vice_hd']);
    expect(loadLastSessionSnapshot()?.mapId).toBe('');
    expect(localStorage.getItem('game_gta6_map_shell_active_map_v1')).toBeNull();
    expect(localStorage.getItem('game_arma_reforger_map_shell_active_map_v1')).toBe(
      JSON.stringify('everon'),
    );

    // One-time boot purge does not delete intentional future uploads on subsequent loads
    saveLocalCustomMap({
      mapId: 'future_uploaded_map',
      gameId: 'gta6',
      name: 'Future Map',
      nameAr: 'خريطة مستقبلية',
      description: '',
      descriptionAr: '',
      sourceType: 'uploaded_image',
      sourceUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
      imageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
      coordWidth: 4000,
      coordHeight: 4000,
      minZoom: -3,
      maxNativeZoom: 3,
      maxZoom: 4,
      tileSize: 256,
      isCustom: true,
      authorUid: 'local',
      updatedAtMs: Date.now(),
    });
    const secondBoot = runOneTimeUploadedMapPurgeIfNeeded();
    expect(secondBoot.ran).toBe(false);
    expect(loadLocalCustomMaps().some((m) => m.mapId === 'future_uploaded_map')).toBe(true);

    // Manual purge removes even newly uploaded maps cleanly, and deleteLocalCustomMap deletes single maps
    const manualPurge = purgeLocalUploadedMaps();
    expect(manualPurge.removedMapIds).toContain('future_uploaded_map');
    expect(loadLocalCustomMaps().map((m) => m.mapId)).toEqual(['external_vice_hd']);

    deleteLocalCustomMap('external_vice_hd', 'gta6');
    expect(loadLocalCustomMaps()).toEqual([]);
  });
});
