import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMapProxyRequest, validateMapProxyTargetUrl } from './functions/api/map-proxy.ts';
import { handleAiGatewayRequest } from './functions/api/ai.ts';
import { handleRawgProxyRequest } from './functions/api/rawg.ts';
import { handleMediaWikiProxyRequest } from './functions/api/mediawiki.ts';
import {
  GEMINI_OFFICIAL_MODEL_CHAIN,
  GEMINI_RESCUE_MODEL_CHAIN,
  sanitizeServerSecretKey,
  ServerGeminiError,
  type ServerGeminiContentTurn,
  generateServerGeminiContent,
  streamServerGeminiContent,
} from './server/geminiService.ts';
import type { Schema } from './src/services/geminiSchemaTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';
const PRIMARY_MODEL_ID = GEMINI_OFFICIAL_MODEL_CHAIN[0];
const SERVER_BACKUP_MODEL_IDS = [
  ...GEMINI_OFFICIAL_MODEL_CHAIN.slice(1),
  GEMINI_RESCUE_MODEL_CHAIN[0],
] as const;
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface ClaimedAdminCredential {
  saltHex: string;
  hashHex: string;
  claimedAt: number;
}

interface AdminTokenPayload {
  sub: 'owner';
  role: 'owner';
  source: 'env' | 'claimed';
  jti: string;
  iat: number;
  exp: number;
}

let claimedAdminCredential: ClaimedAdminCredential | null = null;
const revokedAdminTokenJtis = new Set<string>();
const adminLoginFailures = new Map<string, { count: number; resetAt: number }>();

function getConfiguredEnvPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || '';
}

function hashPasswordScrypt(password: string): ClaimedAdminCredential {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return { saltHex, hashHex, claimedAt: Date.now() };
}

function verifyPasswordScrypt(password: string, cred: ClaimedAdminCredential): boolean {
  const derived = crypto.scryptSync(password, cred.saltHex, 64);
  const expected = Buffer.from(cred.hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPasscode(candidate: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function signAdminBearerToken(source: 'env' | 'claimed'): {
  token: string;
  expiresAt: number;
} {
  const iat = Date.now();
  const exp = iat + ADMIN_SESSION_TTL_MS;
  const payload: AdminTokenPayload = {
    sub: 'owner',
    role: 'owner',
    source,
    jti: crypto.randomBytes(12).toString('hex'),
    iat,
    exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt: exp };
}

function verifyAdminBearerToken(req: Request): AdminTokenPayload | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const rawToken = authHeader.slice(7).trim();
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = rawToken.slice(0, dotIdx);
  const providedSig = rawToken.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as AdminTokenPayload;
    if (
      !parsed ||
      parsed.sub !== 'owner' ||
      parsed.role !== 'owner' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (revokedAdminTokenJtis.has(parsed.jti)) return null;
    if (Date.now() >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getClientRateKey(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = adminLoginFailures.get(key);
  if (!entry) return false;
  if (now >= entry.resetAt) {
    adminLoginFailures.delete(key);
    return false;
  }
  return entry.count >= 10;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = adminLoginFailures.get(key);
  if (!entry || now >= entry.resetAt) {
    adminLoginFailures.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return;
  }
  entry.count += 1;
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface AgentChatRequestBody {
  agentName?: string;
  roleDescription?: string;
  domainScope?: string;
  message?: string;
  history?: ChatTurn[];
  platformSummary?: string;
  lang?: 'ar' | 'en';
  jsonOutput?: boolean;
  responseSchema?: Schema;
  model?: string;
  apiKey?: string;
}

interface GeminiGenerateRequestBody {
  model?: string;
  prompt?: string;
  contents?: string | ServerGeminiContentTurn[];
  systemInstruction?: string;
  jsonOutput?: boolean;
  responseSchema?: Schema;
  temperature?: number;
  maxOutputTokens?: number;
  apiKey?: string;
  lang?: 'ar' | 'en';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.all('/api/map-proxy', async (req: Request, res: Response) => {
    const webReq = new Request(`http://${HOST}:${PORT}${req.originalUrl}`, {
      method: req.method,
    });
    const webRes = await handleMapProxyRequest(webReq);
    res.status(webRes.status);
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    if (req.method === 'HEAD' || webRes.status === 204 || !webRes.body) {
      res.end();
      return;
    }
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.send(buf);
  });

  async function forwardPagesFunctionHandler(
    req: Request,
    res: Response,
    handler: (webReq: globalThis.Request) => Promise<globalThis.Response>,
  ): Promise<void> {
    const webHeaders = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') webHeaders.set(k, v);
      else if (Array.isArray(v)) webHeaders.set(k, v.join(', '));
    }
    const init: globalThis.RequestInit = {
      method: req.method,
      headers: webHeaders,
    };
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      init.body = JSON.stringify(req.body ?? {});
    }
    const webReq = new globalThis.Request(`http://${HOST}:${PORT}${req.originalUrl}`, init);
    const webRes = await handler(webReq);
    res.status(webRes.status);
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    if (req.method === 'HEAD' || webRes.status === 204 || !webRes.body) {
      res.end();
      return;
    }
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.send(buf);
  }

  app.all('/api/ai', async (req: Request, res: Response) => {
    await forwardPagesFunctionHandler(req, res, (webReq) =>
      handleAiGatewayRequest(webReq, process.env),
    );
  });

  app.all('/api/rawg', async (req: Request, res: Response) => {
    await forwardPagesFunctionHandler(req, res, (webReq) =>
      handleRawgProxyRequest(webReq, process.env),
    );
  });

  app.all('/api/mediawiki', async (req: Request, res: Response) => {
    await forwardPagesFunctionHandler(req, res, (webReq) =>
      handleMediaWikiProxyRequest(webReq),
    );
  });

  app.get('/api/map-probe', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
    const checked = validateMapProxyTargetUrl(rawUrl);
    if (!checked.valid || !checked.url) {
      res.status(400).json({ ok: false, embeddable: false, reason: checked.error || 'Invalid URL' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      let upstream = await fetch(checked.url.toString(), {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'AtlasMapProbe/1.0' },
      });
      if (upstream.status === 405 || upstream.status === 501) {
        upstream = await fetch(checked.url.toString(), {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: { Range: 'bytes=0-1024', 'User-Agent': 'AtlasMapProbe/1.0' },
        });
      }
      const xfo = (upstream.headers.get('x-frame-options') || '').toLowerCase();
      const csp = (upstream.headers.get('content-security-policy') || '').toLowerCase();
      const blocksFrame =
        xfo.includes('deny') ||
        xfo.includes('sameorigin') ||
        /frame-ancestors\s+[^;]*('none'|'self')/i.test(csp);

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        embeddable: upstream.ok && !blocksFrame,
        contentType: upstream.headers.get('content-type') || '',
        reason: blocksFrame
          ? 'Blocked by X-Frame-Options or CSP frame-ancestors.'
          : upstream.ok
            ? 'Reachable and embeddable.'
            : `HTTP ${upstream.status}`,
      });
    } catch (err) {
      res.json({
        ok: false,
        embeddable: false,
        reason: err instanceof Error ? err.message : 'Probe timeout or network error',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/admin-auth/status', (_req: Request, res: Response) => {
    const envPasscode = getConfiguredEnvPasscode();
    const source: 'env' | 'claimed' | 'unclaimed' = envPasscode
      ? 'env'
      : claimedAdminCredential
        ? 'claimed'
        : 'unclaimed';
    res.json({
      available: true,
      mode: source === 'unclaimed' ? 'needs_claim' : 'passcode_ready',
      source,
    });
  });

  app.post('/api/admin-auth/claim', (req: Request, res: Response) => {
    if (getConfiguredEnvPasscode() || claimedAdminCredential) {
      res.status(409).json({
        error: 'Admin passcode is already configured. Please sign in with the existing passcode.',
        code: 'ALREADY_CLAIMED',
      });
      return;
    }
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (rawPassword.length < 6 || rawPassword.length > 128) {
      res.status(400).json({
        error: 'Password must be between 6 and 128 characters.',
        code: 'INVALID_PASSWORD',
      });
      return;
    }
    claimedAdminCredential = hashPasswordScrypt(rawPassword);
    const issued = signAdminBearerToken('claimed');
    res.status(201).json({
      token: issued.token,
      expiresAt: issued.expiresAt,
      role: 'owner',
      source: 'claimed',
    });
  });

  app.post('/api/admin-auth/login', (req: Request, res: Response) => {
    const rateKey = getClientRateKey(req);
    if (isRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes before retrying.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!rawPassword) {
      res.status(400).json({ error: 'Password is required.', code: 'MISSING_PASSWORD' });
      return;
    }

    const envPasscode = getConfiguredEnvPasscode();
    if (envPasscode) {
      if (!verifyEnvPasscode(rawPassword, envPasscode)) {
        recordLoginFailure(rateKey);
        res.status(401).json({ error: 'Invalid admin passcode.', code: 'INVALID_CREDENTIALS' });
        return;
      }
      adminLoginFailures.delete(rateKey);
      const issued = signAdminBearerToken('env');
      res.json({
        token: issued.token,
        expiresAt: issued.expiresAt,
        role: 'owner',
        source: 'env',
      });
      return;
    }

    if (!claimedAdminCredential) {
      res.status(409).json({
        error: 'First-run admin password has not been set yet.',
        code: 'NEEDS_CLAIM',
      });
      return;
    }

    if (!verifyPasswordScrypt(rawPassword, claimedAdminCredential)) {
      recordLoginFailure(rateKey);
      res.status(401).json({ error: 'Invalid admin password.', code: 'INVALID_CREDENTIALS' });
      return;
    }

    adminLoginFailures.delete(rateKey);
    const issued = signAdminBearerToken('claimed');
    res.json({
      token: issued.token,
      expiresAt: issued.expiresAt,
      role: 'owner',
      source: 'claimed',
    });
  });

  app.get('/api/admin-auth/session', (req: Request, res: Response) => {
    const payload = verifyAdminBearerToken(req);
    if (!payload) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      role: payload.role,
      source: payload.source,
      expiresAt: payload.exp,
    });
  });

  app.post('/api/admin-auth/logout', (req: Request, res: Response) => {
    const payload = verifyAdminBearerToken(req);
    if (payload) {
      if (revokedAdminTokenJtis.size > 500) {
        revokedAdminTokenJtis.clear();
      }
      revokedAdminTokenJtis.add(payload.jti);
    }
    res.json({ ok: true });
  });

  app.post('/api/admin-auth/change-password', (req: Request, res: Response) => {
    const payload = verifyAdminBearerToken(req);
    if (!payload) {
      res.status(401).json({ error: 'Valid admin session is required.' });
      return;
    }
    if (getConfiguredEnvPasscode()) {
      res.status(409).json({
        error: 'ADMIN_PASSCODE is managed via server Secrets and overrides claimed passwords.',
        code: 'MANAGED_BY_ENV',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (!claimedAdminCredential || !verifyPasswordScrypt(currentPassword, claimedAdminCredential)) {
      res.status(401).json({ error: 'Current admin password is incorrect.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }
    claimedAdminCredential = hashPasswordScrypt(newPassword);
    res.json({ ok: true });
  });

  app.get('/api/ai-agents/status', (_req: Request, res: Response) => {
    const geminiConfigured = Boolean(sanitizeServerSecretKey(process.env.GEMINI_API_KEY));
    const groqConfigured = Boolean(sanitizeServerSecretKey(process.env.GROQ_API_KEY));
    const openRouterConfigured = Boolean(sanitizeServerSecretKey(process.env.OPENROUTER_API_KEY));
    const configured = geminiConfigured || groqConfigured || openRouterConfigured;
    res.json({
      available: true,
      serverKeyConfigured: configured,
      providers: {
        gemini: geminiConfigured,
        groq: groqConfigured,
        openrouter: openRouterConfigured,
      },
      primaryModel: PRIMARY_MODEL_ID,
      backupModels: SERVER_BACKUP_MODEL_IDS,
    });
  });

  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const body = (req.body ?? {}) as GeminiGenerateRequestBody;
    const lang = body.lang === 'en' ? 'en' : 'ar';

    try {
      const result = await generateServerGeminiContent({
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
        contents: body.contents,
        systemInstruction:
          typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined,
        jsonOutput: Boolean(body.jsonOutput || body.responseSchema),
        responseSchema: body.responseSchema,
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        maxOutputTokens:
          typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : undefined,
        includeDeepRescue: true,
        lang,
      });

      res.json({
        text: result.text,
        model: result.model,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      const geminiErr =
        error instanceof ServerGeminiError
          ? error
          : new ServerGeminiError(
              error instanceof Error ? error.message : String(error),
              500,
              'GEMINI_ERROR',
            );
      res.status(geminiErr.status).json({
        error: geminiErr.message,
        code: geminiErr.code,
        status: geminiErr.status,
        diagnostics: geminiErr.diagnostics,
      });
    }
  });

  app.post('/api/gemini/stream', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as GeminiGenerateRequestBody;
    const lang = body.lang === 'en' ? 'en' : 'ar';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      for await (const chunk of streamServerGeminiContent({
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
        contents: body.contents,
        systemInstruction:
          typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined,
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        maxOutputTokens:
          typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : undefined,
        lang,
      })) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error) {
      const geminiErr =
        error instanceof ServerGeminiError
          ? error
          : new ServerGeminiError(
              error instanceof Error ? error.message : String(error),
              500,
              'GEMINI_ERROR',
            );
      res.write(
        `event: error\ndata: ${JSON.stringify({
          error: geminiErr.message,
          code: geminiErr.code,
          status: geminiErr.status,
        })}\n\n`,
      );
      res.end();
    }
  });

  app.post('/api/ai-agents/chat', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const body = (req.body ?? {}) as AgentChatRequestBody;
    const agentName = typeof body.agentName === 'string' ? body.agentName.trim() : '';
    const roleDescription =
      typeof body.roleDescription === 'string' ? body.roleDescription.trim() : '';
    const domainScope = typeof body.domainScope === 'string' ? body.domainScope.trim() : 'custom';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const platformSummary =
      typeof body.platformSummary === 'string' ? body.platformSummary.trim() : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    if (!agentName || !roleDescription || !message) {
      res.status(400).json({
        error:
          lang === 'ar'
            ? 'البيانات غير مكتملة: اسم الوكيل ووصف المهمة والرسالة مطلوبة.'
            : 'Missing required fields: agentName, roleDescription, and message are required.',
      });
      return;
    }

    const systemInstruction = [
      `You are "${agentName}", a specialized autonomous AI agent inside the site owner's private management workspace.`,
      `Your exact assigned role and job description:\n${roleDescription}`,
      `Operational domain scope: ${domainScope}.`,
      platformSummary ? `Current platform context:\n${platformSummary}` : '',
      'Strict safety guardrail: NEVER alter, overwrite, or interfere with the isolated Arma Reforger Fire Control System (arma_reforger) module unless explicitly asked for read-only analysis.',
      body.jsonOutput || body.responseSchema
        ? 'CRITICAL: Output strictly valid JSON only with no markdown wrappers or extra prose.'
        : lang === 'ar'
          ? 'أجب باللغة العربية بوضوح واحترافية، واذكر الخطوات أو المخرجات العملية التي أنجزتها أو تقترحها ضمن نطاق وظيفتك بدقة.'
          : 'Respond clearly and concisely in English, summarizing concrete actions, findings, or outputs strictly within your assigned role.',
    ]
      .filter(Boolean)
      .join('\n\n');

    const safeHistory = Array.isArray(body.history)
      ? body.history
          .filter(
            (turn): turn is ChatTurn =>
              Boolean(
                turn &&
                  (turn.role === 'user' || turn.role === 'model') &&
                  typeof turn.text === 'string' &&
                  turn.text.trim().length > 0,
              ),
          )
          .slice(-12)
      : [];

    const contents: ServerGeminiContentTurn[] = [
      ...safeHistory.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text.trim().slice(0, 3000) }],
      })),
      {
        role: 'user' as const,
        parts: [{ text: message.slice(0, 4000) }],
      },
    ];

    const hasValidGeminiKey = Boolean(
      sanitizeServerSecretKey(typeof body.apiKey === 'string' ? body.apiKey : undefined) ||
        sanitizeServerSecretKey(process.env.GEMINI_API_KEY),
    );
    const hasBackupGatewayKey = Boolean(
      sanitizeServerSecretKey(process.env.GROQ_API_KEY) ||
        sanitizeServerSecretKey(process.env.OPENROUTER_API_KEY),
    );

    if (!hasValidGeminiKey && !hasBackupGatewayKey) {
      res.status(503).json({
        error:
          lang === 'ar'
            ? 'مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم (Secrets).'
            : 'GEMINI_API_KEY is not configured in server Secrets.',
        code: 'MISSING_SERVER_KEY',
      });
      return;
    }

    const tryBackupGateway = async (): Promise<{ reply: string; model: string } | null> => {
      if (!hasBackupGatewayKey) return null;
      const gwReq = new globalThis.Request(`http://${HOST}:${PORT}/api/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction,
          messages: contents.map((turn) => ({
            role: turn.role === 'model' ? 'assistant' : 'user',
            content: turn.parts.map((p) => p.text).join('\n'),
          })),
          jsonOutput: Boolean(body.jsonOutput || body.responseSchema),
        }),
      });
      const gwRes = await handleAiGatewayRequest(gwReq, process.env);
      if (!gwRes.ok) return null;
      const gwJson = (await gwRes.json().catch(() => null)) as {
        ok?: boolean;
        text?: string;
        reply?: string;
        model?: string;
      } | null;
      const replyText = (gwJson?.text || gwJson?.reply || '').trim();
      if (gwJson?.ok && replyText) {
        return { reply: replyText, model: gwJson.model || 'gateway' };
      }
      return null;
    };

    if (!hasValidGeminiKey && hasBackupGatewayKey) {
      const gwFallback = await tryBackupGateway();
      if (gwFallback) {
        res.json({
          reply: gwFallback.reply,
          model: gwFallback.model,
          durationMs: Date.now() - startedAt,
        });
        return;
      }
    }

    try {
      const result = await generateServerGeminiContent({
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        contents,
        systemInstruction,
        jsonOutput: Boolean(body.jsonOutput || body.responseSchema),
        responseSchema: body.responseSchema,
        delayBetweenModelsMs: 800,
        includeDeepRescue: true,
        lang,
      });

      res.json({
        reply: result.text,
        model: result.model,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      if (!body.apiKey && hasBackupGatewayKey) {
        const gwFallback = await tryBackupGateway();
        if (gwFallback) {
          res.json({
            reply: gwFallback.reply,
            model: gwFallback.model,
            durationMs: Date.now() - startedAt,
          });
          return;
        }
      }
      const geminiErr =
        error instanceof ServerGeminiError
          ? error
          : new ServerGeminiError(
              error instanceof Error ? error.message : String(error),
              500,
              'GEMINI_ERROR',
            );
      res.status(geminiErr.status).json({
        error: geminiErr.message,
        code: geminiErr.code,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

void startServer();
