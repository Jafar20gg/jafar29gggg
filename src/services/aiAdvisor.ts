import type { AiSettings } from '../types';
import type { DistanceBreakdown } from './distance';

/**
 * OPTIONAL second opinion from an AI model. The numbers shown by the app always come from exact maths;
 * the AI only re-computes them independently and flags disagreements or problems.
 * It runs only when the user turns it on and enters their own API key (kept in this browser only).
 */
export interface AdvisorResult {
  distance_m: number | null;
  azimuth_mils: number | null;
  notes: string[];
}

export interface AdvisorInput {
  weaponName: string;
  milsPerCircle: number;
  gun: { x: number; z: number; alt: number };
  target: { x: number; z: number; alt: number };
  math: DistanceBreakdown;
  ring: number;
  elevationMils: number | null;
  inRange: boolean;
  minRange: number;
  maxRange: number;
  lang: 'en' | 'ar';
}

const SYSTEM =
  'You verify the arithmetic of an Arma Reforger mortar fire-control calculator. Coordinates are game metres: x = East, z = North, alt = height. ' +
  'Compute independently: horizontal distance = sqrt(dx^2 + dz^2); azimuth = atan2(dx, dz) in degrees clockwise from north, converted to mils with the given mil circle. ' +
  'Then list at most 4 short practical notes (out of range, big height difference, near min/max range, suspicious input). ' +
  'Reply with ONLY a JSON object: {"distance_m": number, "azimuth_mils": number, "notes": string[]}.';

export function parseAdvisorJson(text: string): AdvisorResult | null {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(text.slice(a, b + 1));
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    return {
      distance_m: n(j.distance_m),
      azimuth_mils: n(j.azimuth_mils),
      notes: Array.isArray(j.notes) ? j.notes.filter((x: unknown) => typeof x === 'string').slice(0, 4) : [],
    };
  } catch {
    return null;
  }
}

function userPayload(input: AdvisorInput): string {
  return JSON.stringify({
    weapon: input.weaponName,
    mil_circle: input.milsPerCircle,
    gun: input.gun,
    target: input.target,
    ring: input.ring,
    ring_range_m: [input.minRange, input.maxRange],
    app_result: { in_range: input.inRange, elevation_mils: input.elevationMils },
  });
}

export async function askAdvisor(ai: AiSettings, input: AdvisorInput): Promise<AdvisorResult> {
  const userApiKey = ai.apiKey.trim();
  if (ai.provider === 'anthropic' && !userApiKey) throw new Error('NO_KEY');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  const system = SYSTEM + (input.lang === 'ar' ? ' Write the notes in Arabic.' : ' Write the notes in English.');
  try {
    let text = '';
    if (ai.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': userApiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: ai.model || 'claude-sonnet-5-5',
          max_tokens: 700,
          system,
          messages: [{ role: 'user', content: userPayload(input) }],
        }),
      });
      if (res.status === 401) throw new Error('BAD_KEY');
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        let detail = '';
        try { detail = (JSON.parse(body)?.error?.message as string) || ''; } catch { detail = body.slice(0, 160); }
        throw new Error(`HTTP_${res.status}: ${detail}`.slice(0, 220));
      }
      const data = await res.json();
      text = (data.content || []).map((c: { text?: string }) => c.text || '').join('');
    } else {
      const requestedModel = ai.model && !/^gemini-(3\.|2\.0|1\.5)/.test(ai.model) ? ai.model : 'gemini-2.5-flash';
      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(userApiKey ? { apiKey: userApiKey } : {}),
          model: requestedModel,
          systemInstruction: system,
          prompt: userPayload(input),
          temperature: 0,
          maxOutputTokens: 4096,
          jsonOutput: true,
          lang: input.lang,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson ? ((await res.json().catch(() => ({}))) as { text?: string; error?: string; code?: string }) : {};
      if (!res.ok || !isJson) {
        if (payload.code === 'MISSING_SERVER_KEY' && !userApiKey) {
          throw new Error('NO_KEY');
        }
        if (res.status === 401 || res.status === 403 || payload.code === 'BAD_KEY') {
          throw new Error('BAD_KEY');
        }
        const detail = payload.error || (await res.text().catch(() => '')).slice(0, 160);
        if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(detail)) {
          throw new Error('BAD_KEY');
        }
        throw new Error(`HTTP_${res.status || 503}: ${detail}`.slice(0, 220));
      }
      text = payload.text || '';
    }
    const parsed = parseAdvisorJson(text);
    if (!parsed) throw new Error('BAD_REPLY');
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}
