export interface PlayerBugAiTriage {
  severity: 'low' | 'medium' | 'high';
  summary: string;
  suspectedArea: string;
  suggestedFix: string;
}

export interface PlayerBugReport {
  id: string;
  createdAtIso: string;
  route: string;
  gameId: string;
  mapId: string;
  message: string;
  userAgent: string;
  status: 'open' | 'resolved';
  aiTriage: PlayerBugAiTriage;
}

const BUG_REPORTS_STORAGE_KEY = 'atlas_player_bug_reports_v1';

function buildHeuristicTriage(message: string, gameId: string, route: string): PlayerBugAiTriage {
  const lower = message.toLowerCase();
  const isMapIssue =
    lower.includes('خريطة') ||
    lower.includes('map') ||
    lower.includes('صورة') ||
    lower.includes('tiles') ||
    lower.includes('تحميل');
  const isButtonIssue =
    lower.includes('زر') ||
    lower.includes('دقمة') ||
    lower.includes('button') ||
    lower.includes('يفتح') ||
    lower.includes('خطأ');

  const severity: 'low' | 'medium' | 'high' =
    lower.includes('لا يفتح') || lower.includes('تعطل') || lower.includes('crash') || lower.includes('خطأ')
      ? 'high'
      : isMapIssue || isButtonIssue
        ? 'medium'
        : 'low';

  return {
    severity,
    summary: `بلاغ من صفحة (${route}) بخصوص (${gameId}): ${message.slice(0, 120)}`,
    suspectedArea: isMapIssue
      ? `عارض الخرائط (${gameId})`
      : isButtonIssue
        ? `واجهة الأزرار والتنقل (${route})`
        : `الصفحة العامة (${route})`,
    suggestedFix: isMapIssue
      ? 'افحص رابط مصدر الخريطة في «إدارة الألعاب والخرائط» أو شغّل «المفتش الذكي».'
      : isButtonIssue
        ? 'راجع سجل الأخطاء في «المفتش الذكي & السجلات» وتحقق من استجابة العنصر.'
        : 'راجع تفاصيل البلاغ وحدّث البيانات من لوحة التحكم.',
  };
}

export function loadPlayerBugReports(): PlayerBugReport[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(BUG_REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlayerBugReport[]) : [];
  } catch {
    return [];
  }
}

export function savePlayerBugReports(items: PlayerBugReport[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(BUG_REPORTS_STORAGE_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

export function resolvePlayerBugReport(reportId: string): PlayerBugReport[] {
  const next = loadPlayerBugReports().map((r) =>
    r.id === reportId ? { ...r, status: 'resolved' as const } : r,
  );
  savePlayerBugReports(next);
  return next;
}

export function deletePlayerBugReport(reportId: string): PlayerBugReport[] {
  const next = loadPlayerBugReports().filter((r) => r.id !== reportId);
  savePlayerBugReports(next);
  return next;
}

export async function submitPlayerBugReport(input: {
  route: string;
  gameId: string;
  mapId: string;
  message: string;
}): Promise<PlayerBugReport> {
  const cleanMsg = input.message.trim().slice(0, 600);
  let triage = buildHeuristicTriage(cleanMsg, input.gameId, input.route);

  // Try real-time AI triage via Cloudflare /api/ai if configured
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: [
          'أنت وكيل المشرف التقني لموقع Atlas GameNews.',
          `حلل بلاغ اللاعب التالي وأجب بصيغة JSON فقط بدون أي نص إضافي:`,
          `{ "severity": "low|medium|high", "summary": "...", "suspectedArea": "...", "suggestedFix": "..." }`,
          `المسار: ${input.route} | اللعبة: ${input.gameId} | الخريطة: ${input.mapId}`,
          `رسالة اللاعب: ${cleanMsg}`,
        ].join('\n'),
        responseMimeType: 'application/json',
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { text?: string };
      if (data?.text) {
        const cleaned = data.text.replace(/```(?:json)?|```/gi, '').trim();
        const parsed = JSON.parse(cleaned) as Partial<PlayerBugAiTriage>;
        if (parsed.summary && parsed.suggestedFix) {
          triage = {
            severity:
              parsed.severity === 'high' || parsed.severity === 'medium' || parsed.severity === 'low'
                ? parsed.severity
                : triage.severity,
            summary: String(parsed.summary).slice(0, 200),
            suspectedArea: String(parsed.suspectedArea || triage.suspectedArea).slice(0, 120),
            suggestedFix: String(parsed.suggestedFix).slice(0, 240),
          };
        }
      }
    }
  } catch {
    // Fallback gracefully to heuristic triage
  }

  const report: PlayerBugReport = {
    id: `bug_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAtIso: new Date().toISOString(),
    route: input.route,
    gameId: input.gameId,
    mapId: input.mapId,
    message: cleanMsg,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : 'unknown',
    status: 'open',
    aiTriage: triage,
  };

  const existing = loadPlayerBugReports();
  savePlayerBugReports([report, ...existing]);
  return report;
}
