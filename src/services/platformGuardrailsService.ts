import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { isOwnerAdminEmail } from '../config/backendConfig';
import type { GuardrailRuleItem, OwnerPlatformGuardrails } from '../types';
import { handleFirestoreError, OperationType } from './communityMarkersService';

export const GUARDRAILS_STORAGE_KEY = 'owner_platform_guardrails_v1';
export const GUARDRAILS_UPDATED_EVENT = 'atlas:guardrails-updated';
const COLLECTION_NAME = 'platform_config';
const DOC_ID = 'guardrails';

export const DEFAULT_PLATFORM_GUARDRAILS: OwnerPlatformGuardrails = {
  platformNameAr: 'أطلس الخرائط والأسرار التفاعلي',
  platformNameEn: 'Atlas Interactive Maps & Secrets',
  platformMissionAr:
    'منصة خرائط وأسرار الألعاب التفاعلية مع عزل كامل وصارم لأنظمة Arma Reforger التكتيكية.',
  platformMissionEn:
    'Interactive multi-game maps & secrets platform with strict tactical isolation for Arma Reforger.',
  protectedDomains: ['arma_reforger'],
  rules: [
    {
      id: 'no_touch_arma_reforger',
      title: 'حظر المساس بلعبة Arma Reforger',
      description:
        'يُمنع منعاً باتاً تعديل أو حذف أو استبدال بيانات وتضاريس وحاسبة المدفعية الخاصة بلعبة arma-reforger / arma_reforger.',
      enabled: true,
      locked: true,
    },
    {
      id: 'no_google_redirect_urls',
      title: 'منع روابط التحويل الخارجية',
      description:
        'يُحظر إدخال أو نشر أي روابط تحويل مثل google.com/url داخل الأخبار أو الأماكن السرية.',
      enabled: true,
      locked: true,
    },
    {
      id: 'brief_news_one_line',
      title: 'أخبار مختصرة في سطر واحد',
      description:
        'يجب صياغة عناوين الأخبار التلقائية كسطر واحد مختصر داخل الموقع دون مقالات مطولة.',
      enabled: true,
      locked: false,
    },
    {
      id: 'no_duplicate_maps_or_pins',
      title: 'منع تكرار الخرائط والنقاط',
      description:
        'يُمنع إنشاء خرائط مكررة لنفس اللعبة (مثل توحيد GTA 6 تحت خريطة Leonida) أو استيراد دبابيس مكررة.',
      enabled: true,
      locked: false,
    },
    {
      id: 'mask_secrets_last4',
      title: 'تشفير وتقنيع المفاتيح',
      description:
        'تُعرض جميع مفاتيح API والتوكنات مقنّعة بآخر 4 أحرف فقط ويُمنع تسريبها في الردود أو السجلات.',
      enabled: true,
      locked: true,
    },
  ],
  updatedAtMs: 0,
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function normalizeGuardrails(
  raw: Partial<OwnerPlatformGuardrails> | null | undefined,
): OwnerPlatformGuardrails {
  const src = raw && typeof raw === 'object' ? raw : {};
  const defaultById = new Map(DEFAULT_PLATFORM_GUARDRAILS.rules.map((r) => [r.id, r]));
  const incomingRules = Array.isArray(src.rules) ? src.rules : [];

  const mergedMap = new Map<string, GuardrailRuleItem>();
  DEFAULT_PLATFORM_GUARDRAILS.rules.forEach((defRule) => {
    mergedMap.set(defRule.id, { ...defRule });
  });

  incomingRules.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rawId =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)
        : `custom_rule_${idx + 1}`;
    const def = defaultById.get(rawId);
    const title = String(item.title || def?.title || '').trim().slice(0, 120);
    const description = String(item.description || def?.description || '').trim().slice(0, 400);
    if (!title || !description) return;
    mergedMap.set(rawId, {
      id: rawId,
      title,
      description,
      enabled: def?.locked === true ? true : typeof item.enabled === 'boolean' ? item.enabled : true,
      locked: def?.locked === true ? true : Boolean(item.locked),
    });
  });

  const protectedRaw = Array.isArray(src.protectedDomains)
    ? src.protectedDomains.map((d) => String(d || '').trim().slice(0, 60)).filter(Boolean)
    : [];
  const protectedDomains = Array.from(new Set(['arma_reforger', ...protectedRaw])).slice(0, 20);

  return {
    platformNameAr:
      String(src.platformNameAr || DEFAULT_PLATFORM_GUARDRAILS.platformNameAr)
        .trim()
        .slice(0, 120) || DEFAULT_PLATFORM_GUARDRAILS.platformNameAr,
    platformNameEn:
      String(src.platformNameEn || DEFAULT_PLATFORM_GUARDRAILS.platformNameEn)
        .trim()
        .slice(0, 120) || DEFAULT_PLATFORM_GUARDRAILS.platformNameEn,
    platformMissionAr:
      String(src.platformMissionAr || DEFAULT_PLATFORM_GUARDRAILS.platformMissionAr)
        .trim()
        .slice(0, 320) || DEFAULT_PLATFORM_GUARDRAILS.platformMissionAr,
    platformMissionEn:
      String(src.platformMissionEn || DEFAULT_PLATFORM_GUARDRAILS.platformMissionEn)
        .trim()
        .slice(0, 320) || DEFAULT_PLATFORM_GUARDRAILS.platformMissionEn,
    protectedDomains,
    rules: Array.from(mergedMap.values()).slice(0, 30),
    updatedAtMs:
      typeof src.updatedAtMs === 'number' && Number.isFinite(src.updatedAtMs) && src.updatedAtMs >= 0
        ? Math.floor(src.updatedAtMs)
        : Date.now(),
  };
}

export function loadPlatformGuardrails(): OwnerPlatformGuardrails {
  try {
    const raw = getSafeStorage()?.getItem(GUARDRAILS_STORAGE_KEY);
    if (!raw) return normalizeGuardrails(DEFAULT_PLATFORM_GUARDRAILS);
    const parsed = JSON.parse(raw) as Partial<OwnerPlatformGuardrails>;
    return normalizeGuardrails(parsed);
  } catch {
    return normalizeGuardrails(DEFAULT_PLATFORM_GUARDRAILS);
  }
}

export function savePlatformGuardrails(
  next: Partial<OwnerPlatformGuardrails>,
): OwnerPlatformGuardrails {
  const current = loadPlatformGuardrails();
  const normalized = normalizeGuardrails({
    ...current,
    ...next,
    updatedAtMs: Date.now(),
  });
  try {
    getSafeStorage()?.setItem(GUARDRAILS_STORAGE_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(GUARDRAILS_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export async function syncGuardrailsWithFirestore(
  guardrails: OwnerPlatformGuardrails,
  user: User | null | undefined,
): Promise<boolean> {
  if (!isFirestoreCloudEnabled() || !user || !user.emailVerified || !isOwnerAdminEmail(user.email)) {
    return false;
  }
  const clean = normalizeGuardrails(guardrails);
  const path = `${COLLECTION_NAME}/${DOC_ID}`;
  try {
    await setDoc(doc(db, COLLECTION_NAME, DOC_ID), {
      platformNameAr: clean.platformNameAr,
      platformNameEn: clean.platformNameEn,
      platformMissionAr: clean.platformMissionAr,
      platformMissionEn: clean.platformMissionEn,
      protectedDomains: clean.protectedDomains,
      rules: clean.rules.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        enabled: Boolean(r.enabled),
        locked: Boolean(r.locked),
      })),
      updatedAtMs: clean.updatedAtMs,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchGuardrailsFromFirestore(): Promise<OwnerPlatformGuardrails> {
  const local = loadPlatformGuardrails();
  if (!isFirestoreCloudEnabled()) return local;
  const path = `${COLLECTION_NAME}/${DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_NAME, DOC_ID));
    if (!snap.exists()) return local;
    const data = snap.data() as Partial<OwnerPlatformGuardrails>;
    const cloud = normalizeGuardrails(data);
    if (cloud.updatedAtMs >= local.updatedAtMs) {
      return savePlatformGuardrails(cloud);
    }
    return local;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function buildGuardrailsSystemPromptBlock(): string {
  const cfg = loadPlatformGuardrails();
  const activeRules = cfg.rules.filter((r) => r.enabled);
  const rulesText = activeRules
    .map((r, i) => `${i + 1}. [${r.title}]: ${r.description}`)
    .join('\n');
  return [
    `هوية المنصة: ${cfg.platformNameAr} (${cfg.platformNameEn})`,
    `الرسالة: ${cfg.platformMissionAr}`,
    `النطاقات المحمية من التعديل: ${cfg.protectedDomains.join(', ')}`,
    `القواعد الدستورية الخمس الملزمة لجميع الوكلاء:`,
    `1) الصدق المطلق (Zero Mock Data): ممنوع اختراع نتائج فحص إيجابية أو أرقام وهمية؛ بلّغ بالحالة الحقيقية ورمز الخطأ الدقيق (403/404/503/Timeout/CORS).`,
    `2) عزل arma-reforger التام (Everon, Arland, Kolguyev, Tactical Artillery FCS): يُمنع أي حذف أو تعديل أو دمج فيها، ويُسمح فقط لـ health_guard بفحص القراءة فقط (Read-Only Probe).`,
    `3) حماية المفاتيح والأمان: يُمنع إظهار أي مفتاح API كامل (تظهر آخر 4 أحرف فقط مثل ••••qGPA) ويُمنع كشف لوحة المالك في الواجهة العامة.`,
    `4) منع الروابط المحظورة: يُمنع وضع روابط google.com/url في الأخبار أو الخرائط، ويُمنع فتح مواقع محظورة (مثل MapGenie) داخل iframe.`,
    `5) التبديل الصامت متعدد المزودين: احترام أولوية المفاتيح والانتقال الصامت دون تجميد عند أخطاء 429/503/Quota.`,
    activeRules.length > 0 ? `قواعد ومحظورات التشغيل الإضافية:\n${rulesText}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
