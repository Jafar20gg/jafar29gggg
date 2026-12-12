import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  extractSanitizedContentPayload,
  handleMapProxyRequest,
  unwrapGoogleRedirectFromProxy,
  validateMapProxyTargetUrl,
} from '../../functions/api/map-proxy';
import { GAMES_REGISTRY } from '../data/games';
import { runAutonomousSiteProbe } from './siteProbeService';
import {
  appendLiveAgentChatMessage,
  clearLocalLiveAgentChat,
  loadLocalLiveAgentChat,
} from './liveAgentChatService';

describe('Map Proxy Extraction Mode, SSRF Protection, Real Probe & Live Agent Chat', () => {
  beforeEach(() => {
    localStorage.clear();
    clearLocalLiveAgentChat();
    vi.restoreAllMocks();
  });

  it('unwraps Google redirect wrappers and blocks private/loopback SSRF targets', () => {
    const wrapped =
      'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fmaps%2Fleonida.json&sa=D';
    expect(unwrapGoogleRedirectFromProxy(wrapped)).toBe(
      'https://example.com/maps/leonida.json',
    );

    const valid = validateMapProxyTargetUrl(wrapped);
    expect(valid.valid).toBe(true);
    expect(valid.url?.hostname).toBe('example.com');

    for (const blocked of [
      'http://localhost:3000/secret',
      'http://127.0.0.1/admin',
      'http://192.168.1.10/router',
      'http://10.0.0.5/internal',
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'ftp://example.com/map.png',
      'https://user:pass@example.com/map.png',
    ]) {
      const check = validateMapProxyTargetUrl(blocked);
      expect(check.valid, `Expected ${blocked} to be blocked`).toBe(false);
    }
  });

  it('sanitizes HTML and extracts titles, coords JSON, and safe links in extraction mode', () => {
    const htmlPayload = extractSanitizedContentPayload({
      rawBody: `<!doctype html>
        <html>
          <head>
            <title>Leonida Secret Vaults &amp; Map</title>
            <meta name="description" content="Explore hidden bunker coords across Vice City." />
            <script>alert('xss')</script>
            <style>body{display:none}</style>
          </head>
          <body>
            <h1>Leonida Secrets</h1>
            <iframe src="https://evil.example/embed"></iframe>
            <a href="https://example.com/vault-guide">Vault Guide</a>
            <a href="https://www.google.com/url?q=https%3A%2F%2Fexample.org%2Ftreasure">Wrapped</a>
            <script type="application/ld+json">
              {"title":"Vice Secret Bunker","x":1420,"z":2890,"category":"secret"}
            </script>
          </body>
        </html>`,
      contentType: 'text/html; charset=utf-8',
      finalUrl: 'https://example.com/leonida',
      truncated: false,
    });

    expect(htmlPayload.kind).toBe('html');
    expect(htmlPayload.title).toBe('Leonida Secret Vaults & Map');
    expect(htmlPayload.description).toBe(
      'Explore hidden bunker coords across Vice City.',
    );
    expect(htmlPayload.textExcerpt).toContain('Leonida Secrets');
    expect(htmlPayload.textExcerpt).not.toContain('alert(');
    expect(htmlPayload.textExcerpt).not.toContain('<script');
    expect(htmlPayload.links).toContain('https://example.com/vault-guide');
    expect(htmlPayload.links).toContain('https://example.org/treasure');
    expect(
      htmlPayload.links.some((l) => l.includes('google.com/url')),
    ).toBe(false);
  });

  it('handles Mode 2 ?mode=extract&url=... requests and rejects binary/private responses', async () => {
    const optionsRes = await handleMapProxyRequest(
      new Request('https://atlas.example/api/map-proxy', { method: 'OPTIONS' }),
    );
    expect(optionsRes.status).toBe(204);

    const badParam = await handleMapProxyRequest(
      new Request('https://atlas.example/api/map-proxy?mode=extract'),
    );
    expect(badParam.status).toBe(400);

    const ssrfRes = await handleMapProxyRequest(
      new Request(
        'https://atlas.example/api/map-proxy?mode=extract&url=' +
          encodeURIComponent('http://127.0.0.1:8080/internal'),
      ),
    );
    expect(ssrfRes.status).toBe(400);

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('PNGDATA', {
          status: 200,
          headers: { 'content-type': 'image/png' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            title: 'Elden Ring Caelid Map',
            markers: [{ title: 'Redmane Cache', x: 512, y: 640, category: 'treasure' }],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );

    const binaryReject = await handleMapProxyRequest(
      new Request(
        'https://atlas.example/api/map-proxy?mode=extract&url=' +
          encodeURIComponent('https://cdn.example.com/map.png'),
      ),
      mockFetch,
    );
    expect(binaryReject.status).toBe(415);

    const jsonOk = await handleMapProxyRequest(
      new Request(
        'https://atlas.example/api/map-proxy?mode=extract&url=' +
          encodeURIComponent('https://cdn.example.com/caelid.json'),
      ),
      mockFetch,
    );
    expect(jsonOk.status).toBe(200);
    const body = (await jsonOk.json()) as {
      ok: boolean;
      kind: string;
      extractedCoords: Array<{ title: string; x: number; y: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.kind).toBe('json');
    expect(body.extractedCoords[0]).toMatchObject({
      title: 'Redmane Cache',
      x: 512,
      y: 640,
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('runs autonomous site probe with read-only arma_reforger protection', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.includes('tiles/')) {
        return new Response('', { status: 200 });
      }
      return new Response('', { status: 200, headers: { 'content-type': 'image/jpeg' } });
    });

    const subsetGames = GAMES_REGISTRY.filter(
      (g) => g.id === 'arma_reforger' || g.id === 'gta6',
    );
    const report = await runAutonomousSiteProbe({
      games: subsetGames,
      newsItems: [],
    });

    expect(report.armaReadOnlyStatus.protected).toBe(true);
    expect(report.armaReadOnlyStatus.ballisticsOk).toBe(true);
    expect(report.armaReadOnlyStatus.terrainsChecked.length).toBeGreaterThanOrEqual(3);
    expect(report.totalChecks).toBeGreaterThan(0);
    // Ensure Arma Reforger is never audited inside community explore gameReports
    expect(report.gameReports.some((g) => g.gameId === 'arma_reforger')).toBe(false);
    expect(report.gameReports.some((g) => g.gameId === 'gta6')).toBe(true);
  });

  it('persists and clamps live agent chat messages locally', async () => {
    const longContent = 'A'.repeat(4500);
    const longPatch = 'B'.repeat(7500);
    const saved = await appendLiveAgentChatMessage({
      roundId: 'round_test_1',
      sender: 'auto_coding',
      roleTitle: 'Auto-Coding Agent',
      messageType: 'fix_patch',
      content: longContent,
      codePatch: longPatch,
    });

    expect(saved.content.length).toBe(3000);
    expect(saved.codePatch?.length).toBe(6000);

    const history = loadLocalLiveAgentChat();
    expect(history).toHaveLength(1);
    expect(history[0].sender).toBe('auto_coding');
  });

  it('uses probe TTL cache, audits homepage/SEO endpoints, and preserves real HTTP errors', async () => {
    const { clearProbeCache } = await import('./siteProbeService');
    clearProbeCache();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.includes('robots.txt') || url.includes('sitemap.xml')) {
        return new Response('User-agent: *', { status: 200 });
      }
      if (url.includes('gta6') || url.includes('leonida') || url.includes('tiles/')) {
        return new Response('Forbidden', { status: 403 });
      }
      return new Response('', { status: 200, headers: { 'content-type': 'image/jpeg' } });
    });

    const subsetGames = GAMES_REGISTRY.filter(
      (g) => g.id === 'arma_reforger' || g.id === 'gta6',
    );

    const first = await runAutonomousSiteProbe({
      games: subsetGames,
      newsItems: [],
      forceRefresh: true,
    });
    expect(first.fromCache).toBe(false);
    expect(first.homepageAudit?.robotsTxtOk).toBe(true);
    expect(first.homepageAudit?.sitemapXmlOk).toBe(true);
    expect(first.homepageAudit?.publicAdminGateHidden).toBe(true);

    const gtaReport = first.gameReports.find((g) => g.gameId === 'gta6');
    expect(gtaReport).toBeDefined();
    expect(
      gtaReport?.issues.some(
        (iss) => iss.statusCode === 403 || iss.detailAr.includes('403'),
      ),
    ).toBe(true);

    const callsAfterFirst = fetchSpy.mock.calls.length;
    const second = await runAutonomousSiteProbe({
      games: subsetGames,
      newsItems: [],
    });
    expect(second.fromCache).toBe(true);
    expect(fetchSpy.mock.calls.length).toBe(callsAfterFirst);
  });

  it('enforces supervisor awaiting_approval lock until owner approval or health_guard verification', async () => {
    const {
      saveSupervisorIssues,
      loadSupervisorIssues,
      approveAndCloseSupervisorIssue,
      verifyAndCloseIssuesFromProbe,
    } = await import('./supervisorAgent');

    saveSupervisorIssues([
      {
        id: 'iss_lock_1',
        createdAt: new Date().toISOString(),
        domain: 'secrets_maps',
        severity: 'high',
        sourceChannelOrKey: 'gta6:leonida',
        errorMessage: 'Primary source returned HTTP 403',
        assignedTargetChannel: 'data_secrets',
        dispatchInstruction: 'Verify fallback source for Leonida map',
        status: 'awaiting_approval',
        verifiedBySupervisor: true,
      },
      {
        id: 'iss_lock_2',
        createdAt: new Date().toISOString(),
        domain: 'coding_bug',
        severity: 'medium',
        sourceChannelOrKey: 'platform:sw_shell',
        errorMessage: 'Stale SW cache detected',
        assignedTargetChannel: 'auto_coding',
        dispatchInstruction: 'Enforce NetworkFirst and no-store cache headers',
        status: 'awaiting_approval',
        verifiedBySupervisor: true,
      },
    ]);

    const afterApprove = approveAndCloseSupervisorIssue('iss_lock_1', 'Owner verified Leonida map fix');
    const approvedItem = afterApprove.find((i) => i.id === 'iss_lock_1');
    expect(approvedItem?.status).toBe('resolved');
    expect(approvedItem?.resolvedBy).toBe('owner');

    const afterProbe = verifyAndCloseIssuesFromProbe({
      openIssueAreas: new Set<string>(),
      probeId: 'probe_verify_1',
    });
    expect(afterProbe.find((i) => i.id === 'iss_lock_2')?.status).toBe('resolved');

    const allIssues = loadSupervisorIssues();
    expect(allIssues.find((i) => i.id === 'iss_lock_2')?.resolvedBy).toBe('health_guard');
  });

  it('deduplicates proximity < 1.5 with multi-lang enrichment, normalizes -4000/LatLng/%, and clamps 6-11 word news', async () => {
    const { dedupeAutoSecretItems, bumpGameImportanceScore } = await import('./autoMapSecretsInjector');
    const { normalizeExternalSourceCoord } = await import('./universalGameAutoSync');
    const { autoRankExploreGames } = await import('./aiAutopilotService');
    const { shortHeadlinesToGameNewsItems } = await import('./aiCuratorAndSync');

    expect(normalizeExternalSourceCoord(-4000, 8000, 'centered_4000')).toBe(0);
    expect(normalizeExternalSourceCoord(4000, 8000, 'centered_4000')).toBe(8000);
    expect(normalizeExternalSourceCoord(50, 1000, 'percentage')).toBe(500);
    expect(normalizeExternalSourceCoord(0, 1000, 'latlng', 'x')).toBe(500);

    const deduped = dedupeAutoSecretItems([
      {
        id: 's1',
        category: 'secret',
        x: 100,
        y: 200,
        title: { ar: 'قبو سري', en: 'Secret Vault' },
        description: { ar: 'مخبأ تحت الجسر', en: 'Under bridge' },
      },
      {
        id: 's2',
        category: 'secret',
        x: 100.8,
        y: 200.5,
        title: {
          ar: 'قبو سري',
          en: 'Secret Vault',
          es: 'Bóveda Secreta',
          fr: 'Coffre Secret',
          ru: 'Секретный бункер',
        },
        description: {
          ar: 'مخبأ تحت الجسر الشرقي يحتوي على خزنة نقود نادرة',
          en: 'Under the east bridge holding a rare cash vault',
          ru: 'Под восточным мостом',
        },
      },
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].title.ru).toBe('Секретный бункер');
    expect(deduped[0].description.es).toBeUndefined();
    expect(deduped[0].description.ru).toBe('Под восточным мостом');

    bumpGameImportanceScore('rdr2', 120);
    const ranked = autoRankExploreGames(
      GAMES_REGISTRY,
      [],
      GAMES_REGISTRY.map((g) => g.id),
    );
    expect(ranked.orderedIds[0]).toBe('arma_reforger');
    expect(ranked.orderedIds[1]).toBe('rdr2');

    const news = shortHeadlinesToGameNewsItems([
      {
        id: 'n1',
        gameId: 'gta6',
        headlineAr: 'تحديث جديد يضيف تفاصيل بصرية ومهام إضافية رائعة في ليونيدا لجميع اللاعبين اليوم',
        headlineEn: 'Major new visual patch adds fresh Leonida missions across console and PC today now',
        summaryAr: 'ملخص داخلي من سطرين يوضح تفاصيل التحديث الجديد داخل الخريطة بدون روابط خارجية.',
        summaryEn: 'Two-line in-site summary explaining new visual upgrades and missions without external links.',
        publishedAt: '2026-12-12',
        category: 'updates',
      },
    ]);
    expect(news).toHaveLength(1);
    expect(news[0].title.en.split(/\s+/).length).toBeLessThanOrEqual(11);
    expect(news[0].summary.en).toContain('Two-line in-site summary');
    expect(news[0].summary.en).not.toBe(news[0].title.en);
  });
});

