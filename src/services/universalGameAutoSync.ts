import type {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  GameSecretGuide,
} from '../types';

export interface MultiLangText {
  ar: string;
  en: string;
  es?: string;
  fr?: string;
  ru?: string;
  tr?: string;
}

export type AutoSecretCategory =
  | 'secret'
  | 'treasure'
  | 'vehicle'
  | 'weapon'
  | 'easter_egg'
  | 'mystery'
  | 'rare_vehicle'
  | 'container_poi';

export interface AutoSecretItem {
  id: string;
  category: AutoSecretCategory | string;
  x: number;
  y: number;
  title: MultiLangText;
  description: MultiLangText;
  accessGuide?: MultiLangText;
}

export function mapAutoSecretCategoryToCommunity(category: string): CommunityMarkerCategory {
  const norm = (category || '').trim().toLowerCase();
  if (norm === 'vehicle' || norm === 'rare_vehicle') return 'rare_vehicle';
  if (norm === 'treasure') return 'treasure';
  if (norm === 'easter_egg' || norm === 'mystery') return 'mystery';
  if (norm === 'weapon') return 'weapon';
  if (norm === 'container_poi') return 'container_poi';
  return 'secret';
}

export function mapCommunityCategoryToAutoSecret(category: CommunityMarkerCategory): AutoSecretCategory {
  switch (category) {
    case 'rare_vehicle':
      return 'vehicle';
    case 'treasure':
      return 'treasure';
    case 'mystery':
      return 'easter_egg';
    case 'weapon':
      return 'weapon';
    case 'container_poi':
      return 'container_poi';
    case 'secret':
    default:
      return 'secret';
  }
}

export function communityMarkerToAutoSecret(marker: CommunityMarkerRecord): AutoSecretItem {
  const titleAr = marker.localizedTitle?.ar || marker.title;
  const titleEn = marker.localizedTitle?.en || marker.title;
  const descAr = marker.localizedDescription?.ar || marker.description;
  const descEn = marker.localizedDescription?.en || marker.description;
  return {
    id: marker.id,
    category: mapCommunityCategoryToAutoSecret(marker.category),
    x: marker.x,
    y: marker.z,
    title: {
      ar: titleAr,
      en: titleEn,
      ...(marker.localizedTitle?.es ? { es: marker.localizedTitle.es } : {}),
      ...(marker.localizedTitle?.fr ? { fr: marker.localizedTitle.fr } : {}),
      ...(marker.localizedTitle?.ru ? { ru: marker.localizedTitle.ru } : {}),
      ...(marker.localizedTitle?.tr ? { tr: marker.localizedTitle.tr } : {}),
    },
    description: {
      ar: descAr,
      en: descEn,
      ...(marker.localizedDescription?.es ? { es: marker.localizedDescription.es } : {}),
      ...(marker.localizedDescription?.fr ? { fr: marker.localizedDescription.fr } : {}),
      ...(marker.localizedDescription?.ru ? { ru: marker.localizedDescription.ru } : {}),
      ...(marker.localizedDescription?.tr ? { tr: marker.localizedDescription.tr } : {}),
    },
    ...(marker.accessGuide
      ? { accessGuide: { ar: marker.accessGuide, en: marker.accessGuide } }
      : {}),
  };
}

export function secretGuideToAutoSecret(guide: GameSecretGuide): AutoSecretItem {
  return {
    id: guide.id,
    category: mapCommunityCategoryToAutoSecret(guide.category),
    x: guide.x,
    y: guide.z,
    title: {
      ar: guide.titleAr || guide.title,
      en: guide.title || guide.titleAr,
    },
    description: {
      ar: guide.descriptionAr || guide.description,
      en: guide.description || guide.descriptionAr,
    },
    ...(guide.unlockSteps || guide.unlockStepsAr
      ? {
          accessGuide: {
            ar: guide.unlockStepsAr || guide.unlockSteps,
            en: guide.unlockSteps || guide.unlockStepsAr,
          },
        }
      : {}),
  };
}

export function normalizeSecretCoord(
  value: number,
  axisMax: number,
): number {
  if (!Number.isFinite(value)) return Math.round(axisMax / 2);
  // Support both [-500, 500] normalized space and [0, axisMax] world space
  if (value < 0 && value >= -500 && axisMax > 600) {
    return Math.round(((value + 500) / 1000) * axisMax);
  }
  if (value >= 0 && value <= 500 && axisMax >= 2000 && Math.abs(value) <= 500) {
    // Keep small positive coordinates intact unless clearly [-500,500] centered
    return Math.round(Math.max(0, Math.min(axisMax, value)));
  }
  return Math.round(Math.max(0, Math.min(axisMax, value)));
}

export type ExternalCoordFormat =
  | 'auto'
  | 'percentage'
  | 'latlng'
  | 'centered_4000'
  | 'centered_500'
  | 'world';

/**
 * Normalizes external community map coordinates across [-4000..4000], Lat/Lng ([-90..90] / [-180..180]),
 * percentage [0..100], [-500..500], and native [0..axisMax] world spaces into [0..axisMax].
 */
export function normalizeExternalSourceCoord(
  value: number,
  axisMax: number,
  formatHint: ExternalCoordFormat = 'auto',
  axis: 'x' | 'y' = 'x',
): number {
  if (!Number.isFinite(value) || !Number.isFinite(axisMax) || axisMax <= 0) {
    return Math.round((axisMax || 1000) / 2);
  }

  if (formatHint === 'percentage') {
    const pct = Math.max(0, Math.min(100, value));
    return Math.round((pct / 100) * axisMax);
  }

  if (formatHint === 'latlng') {
    if (axis === 'y') {
      const clampedLat = Math.max(-90, Math.min(90, value));
      // North (+90) -> top (0), South (-90) -> bottom (axisMax)
      return Math.round(((90 - clampedLat) / 180) * axisMax);
    }
    const clampedLng = Math.max(-180, Math.min(180, value));
    return Math.round(((clampedLng + 180) / 360) * axisMax);
  }

  if (formatHint === 'centered_4000') {
    const clamped = Math.max(-4000, Math.min(4000, value));
    return Math.round(((clamped + 4000) / 8000) * axisMax);
  }

  if (formatHint === 'centered_500') {
    const clamped = Math.max(-500, Math.min(500, value));
    return Math.round(((clamped + 500) / 1000) * axisMax);
  }

  if (formatHint === 'world') {
    return Math.round(Math.max(0, Math.min(axisMax, value)));
  }

  // Auto-detect centered [-4000, 4000] negative space
  if (value < -500 && value >= -4000) {
    return Math.round(((value + 4000) / 8000) * axisMax);
  }
  if (value < 0 && value >= -500) {
    return Math.round(((value + 500) / 1000) * axisMax);
  }
  return Math.round(Math.max(0, Math.min(axisMax, value)));
}
