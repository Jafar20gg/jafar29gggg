import type React from 'react';
import {
  ExploreQuickUiSettings,
  GameDefinition,
  GameThemePreset,
  GameThemeTokens,
} from '../types';
import { loadScopedJson, saveScopedJson } from './gameIsolation';

export type { GameThemeTokens };

export const GAME_THEME_PRESET_OPTIONS: Array<{
  id: GameThemePreset;
  labelEn: string;
  labelAr: string;
  previewAccent: string;
  previewSurface: string;
  previewRadius: string;
}> = [
  {
    id: 'auto',
    labelEn: 'Auto (from Accent Color)',
    labelAr: 'تلقائي من لون اللعبة',
    previewAccent: '#fbbf24',
    previewSurface: '#090d14',
    previewRadius: '8px',
  },
  {
    id: 'arma_tactical',
    labelEn: 'Arma Ops (4px Grid)',
    labelAr: 'عمليات Arma (زوايا حادة 4px)',
    previewAccent: '#38bdf8',
    previewSurface: '#070b11',
    previewRadius: '4px',
  },
  {
    id: 'gta_vice',
    labelEn: 'GTA Vice (10px Sunset)',
    labelAr: 'GTA ليونيدا (عنبري × غروب)',
    previewAccent: '#fbbf24',
    previewSurface: '#0b1018',
    previewRadius: '10px',
  },
  {
    id: 'rdr_frontier',
    labelEn: 'RDR Frontier (Double Rule)',
    labelAr: 'RDR2 الغرب المتوحش (إطار مزدوج)',
    previewAccent: '#ef4444',
    previewSurface: '#100909',
    previewRadius: '6px',
  },
  {
    id: 'elden_gold',
    labelEn: 'Elden Gold (Obsidian 6px)',
    labelAr: 'Elden Ring (ذهبي عتيق 6px)',
    previewAccent: '#eab308',
    previewSurface: '#09090b',
    previewRadius: '6px',
  },
  {
    id: 'witcher_steel',
    labelEn: 'Witcher / Fantasy Steel',
    labelAr: 'فولاذي ملحمي (Witcher / Skyrim)',
    previewAccent: '#f97316',
    previewSurface: '#0c0b0e',
    previewRadius: '6px',
  },
  {
    id: 'cyberpunk_amber',
    labelEn: 'Urban Chrome & Amber',
    labelAr: 'أطلس حضري متقدم',
    previewAccent: '#06b6d4',
    previewSurface: '#080e17',
    previewRadius: '8px',
  },
  {
    id: 'skyrim_nordic',
    labelEn: 'Nordic Slate Silver',
    labelAr: 'أردوازي شمالي (Skyrim)',
    previewAccent: '#94a3b8',
    previewSurface: '#090d13',
    previewRadius: '6px',
  },
  {
    id: 'zelda_zonai',
    labelEn: 'Zonai Emerald & Gold',
    labelAr: 'زمردي زوناي (Zelda)',
    previewAccent: '#10b981',
    previewSurface: '#07100d',
    previewRadius: '8px',
  },
  {
    id: 'survival_tactical',
    labelEn: 'Survival Olive & Rust',
    labelAr: 'بقاء تكتيكي (DayZ / Rust)',
    previewAccent: '#84cc16',
    previewSurface: '#090d08',
    previewRadius: '4px',
  },
];

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{8}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function rgba(hex: string, alpha: number, fallbackRgba: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallbackRgba;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function getContrastOnHex(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#070b11';
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum >= 0.54 ? '#070b11' : '#ffffff';
}

function shiftAccentSecondary(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#f43f5e';
  const r = Math.max(20, Math.min(245, Math.round(rgb.r * 0.84 + 28)));
  const g = Math.max(20, Math.min(245, Math.round(rgb.g * 0.72 + 12)));
  const b = Math.max(20, Math.min(245, Math.round(rgb.b * 0.92 + 18)));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export function resolveGameThemePreset(
  game?: Pick<GameDefinition, 'id' | 'mode' | 'themePreset'> | null,
): GameThemePreset {
  if (game?.themePreset && game.themePreset !== 'auto') {
    return game.themePreset;
  }
  if (game?.id === 'arma_reforger' || game?.mode === 'tactical_fcs') {
    return 'arma_tactical';
  }
  if (game?.id === 'gta6' || game?.id === 'gtav' || game?.id === 'gta_sa') return 'gta_vice';
  if (game?.id === 'rdr2') return 'rdr_frontier';
  if (game?.id === 'elden_ring' || game?.id === 'assassins_creed') return 'elden_gold';
  if (game?.id === 'witcher3' || game?.id === 'ghost_of_tsushima') return 'witcher_steel';
  if (game?.id === 'cyberpunk2077' || game?.id === 'starfield') return 'cyberpunk_amber';
  if (game?.id === 'skyrim') return 'skyrim_nordic';
  if (game?.id === 'zelda_totk') return 'zelda_zonai';
  if (game?.id === 'dayz' || game?.id === 'rust' || game?.id === 'minecraft') return 'survival_tactical';
  return 'auto';
}

export function resolveGameTheme(
  game?: Pick<GameDefinition, 'id' | 'mode' | 'accentColor' | 'themePreset'> | null,
): GameThemeTokens {
  const preset = resolveGameThemePreset(game);
  const customOrFallback = (fallbackHex: string) =>
    game?.accentColor && parseHexRgb(game.accentColor) ? game.accentColor : fallbackHex;

  if (preset === 'arma_tactical') {
    const accent = customOrFallback('#38bdf8');
    return {
      preset,
      accent,
      accentSecondary: '#0284c7',
      accentContrast: getContrastOnHex(accent),
      surface: '#070b11',
      surfaceElevated: '#0d1522',
      surfaceTint: rgba(accent, 0.1, 'rgba(56, 189, 248, 0.10)'),
      border: rgba(accent, 0.3, 'rgba(56, 189, 248, 0.30)'),
      borderSubtle: rgba(accent, 0.14, 'rgba(56, 189, 248, 0.14)'),
      isDoubleFrame: false,
      isTacticalGrid: true,
      radiusCard: '4px',
      radiusControl: '4px',
      radiusDrawer: '6px',
      cardShadow: '0 0 0 1px rgba(56, 189, 248, 0.08), 0 12px 32px rgba(0, 0, 0, 0.55)',
    };
  }

  if (preset === 'gta_vice') {
    const accent = customOrFallback('#fbbf24');
    return {
      preset,
      accent,
      accentSecondary: '#f43f5e',
      accentContrast: getContrastOnHex(accent),
      surface: '#0b1018',
      surfaceElevated: '#131926',
      surfaceTint: rgba(accent, 0.1, 'rgba(251, 191, 36, 0.10)'),
      border: rgba(accent, 0.28, 'rgba(251, 191, 36, 0.28)'),
      borderSubtle: 'rgba(244, 63, 94, 0.20)',
      isDoubleFrame: false,
      isTacticalGrid: false,
      radiusCard: '10px',
      radiusControl: '8px',
      radiusDrawer: '14px',
      cardShadow: '0 14px 36px -12px rgba(244, 63, 94, 0.16), 0 10px 28px rgba(0, 0, 0, 0.52)',
    };
  }

  if (preset === 'rdr_frontier') {
    const accent = customOrFallback('#ef4444');
    return {
      preset,
      accent,
      accentSecondary: '#d97706',
      accentContrast: '#ffffff',
      surface: '#100909',
      surfaceElevated: '#190f0f',
      surfaceTint: rgba(accent, 0.11, 'rgba(239, 68, 68, 0.11)'),
      border: 'rgba(217, 119, 6, 0.38)',
      borderSubtle: 'rgba(239, 68, 68, 0.22)',
      isDoubleFrame: true,
      isTacticalGrid: false,
      radiusCard: '6px',
      radiusControl: '6px',
      radiusDrawer: '10px',
      cardShadow: 'inset 0 0 0 1px rgba(217, 119, 6, 0.20), 0 14px 32px rgba(0, 0, 0, 0.58)',
    };
  }

  if (preset === 'elden_gold') {
    const accent = customOrFallback('#eab308');
    return {
      preset,
      accent,
      accentSecondary: '#a16207',
      accentContrast: getContrastOnHex(accent),
      surface: '#09090b',
      surfaceElevated: '#12110e',
      surfaceTint: rgba(accent, 0.09, 'rgba(234, 179, 8, 0.09)'),
      border: 'rgba(234, 179, 8, 0.30)',
      borderSubtle: 'rgba(234, 179, 8, 0.14)',
      isDoubleFrame: false,
      isTacticalGrid: false,
      radiusCard: '6px',
      radiusControl: '6px',
      radiusDrawer: '10px',
      cardShadow: '0 14px 36px rgba(0, 0, 0, 0.62)',
    };
  }

  if (preset === 'witcher_steel') {
    const accent = customOrFallback('#f97316');
    return {
      preset,
      accent,
      accentSecondary: '#b91c1c',
      accentContrast: getContrastOnHex(accent),
      surface: '#0c0b0e',
      surfaceElevated: '#161318',
      surfaceTint: rgba(accent, 0.1, 'rgba(249, 115, 22, 0.10)'),
      border: rgba(accent, 0.3, 'rgba(249, 115, 22, 0.30)'),
      borderSubtle: 'rgba(255, 255, 255, 0.09)',
      isDoubleFrame: true,
      isTacticalGrid: false,
      radiusCard: '6px',
      radiusControl: '6px',
      radiusDrawer: '10px',
      cardShadow: '0 14px 34px rgba(0, 0, 0, 0.58)',
    };
  }

  if (preset === 'cyberpunk_amber') {
    const accent = customOrFallback('#06b6d4');
    return {
      preset,
      accent,
      accentSecondary: '#facc15',
      accentContrast: getContrastOnHex(accent),
      surface: '#080e17',
      surfaceElevated: '#101928',
      surfaceTint: rgba(accent, 0.1, 'rgba(6, 182, 212, 0.10)'),
      border: rgba(accent, 0.32, 'rgba(6, 182, 212, 0.32)'),
      borderSubtle: 'rgba(250, 204, 21, 0.18)',
      isDoubleFrame: false,
      isTacticalGrid: true,
      radiusCard: '8px',
      radiusControl: '6px',
      radiusDrawer: '10px',
      cardShadow: '0 14px 36px rgba(0, 0, 0, 0.58)',
    };
  }

  if (preset === 'skyrim_nordic') {
    const accent = customOrFallback('#94a3b8');
    return {
      preset,
      accent,
      accentSecondary: '#64748b',
      accentContrast: '#070b11',
      surface: '#090d13',
      surfaceElevated: '#111822',
      surfaceTint: rgba(accent, 0.11, 'rgba(148, 163, 184, 0.11)'),
      border: 'rgba(148, 163, 184, 0.30)',
      borderSubtle: 'rgba(148, 163, 184, 0.14)',
      isDoubleFrame: false,
      isTacticalGrid: false,
      radiusCard: '6px',
      radiusControl: '6px',
      radiusDrawer: '10px',
      cardShadow: '0 14px 34px rgba(0, 0, 0, 0.56)',
    };
  }

  if (preset === 'zelda_zonai') {
    const accent = customOrFallback('#10b981');
    return {
      preset,
      accent,
      accentSecondary: '#eab308',
      accentContrast: getContrastOnHex(accent),
      surface: '#07100d',
      surfaceElevated: '#0f1c17',
      surfaceTint: rgba(accent, 0.1, 'rgba(16, 185, 129, 0.10)'),
      border: 'rgba(16, 185, 129, 0.32)',
      borderSubtle: 'rgba(234, 179, 8, 0.18)',
      isDoubleFrame: false,
      isTacticalGrid: false,
      radiusCard: '10px',
      radiusControl: '8px',
      radiusDrawer: '12px',
      cardShadow: '0 14px 34px rgba(0, 0, 0, 0.55)',
    };
  }

  if (preset === 'survival_tactical') {
    const accent = customOrFallback('#84cc16');
    return {
      preset,
      accent,
      accentSecondary: '#ea580c',
      accentContrast: '#070b11',
      surface: '#090d08',
      surfaceElevated: '#121810',
      surfaceTint: rgba(accent, 0.1, 'rgba(132, 204, 22, 0.10)'),
      border: 'rgba(132, 204, 22, 0.30)',
      borderSubtle: 'rgba(234, 88, 12, 0.18)',
      isDoubleFrame: false,
      isTacticalGrid: true,
      radiusCard: '4px',
      radiusControl: '4px',
      radiusDrawer: '6px',
      cardShadow: '0 12px 30px rgba(0, 0, 0, 0.56)',
    };
  }

  const customAccent = customOrFallback('#fbbf24');
  const customSecondary = shiftAccentSecondary(customAccent);
  return {
    preset: 'auto',
    accent: customAccent,
    accentSecondary: customSecondary,
    accentContrast: getContrastOnHex(customAccent),
    surface: '#090d14',
    surfaceElevated: '#101723',
    surfaceTint: rgba(customAccent, 0.1, 'rgba(251, 191, 36, 0.10)'),
    border: rgba(customAccent, 0.3, 'rgba(251, 191, 36, 0.30)'),
    borderSubtle: rgba(customAccent, 0.14, 'rgba(251, 191, 36, 0.14)'),
    isDoubleFrame: false,
    isTacticalGrid: false,
    radiusCard: '8px',
    radiusControl: '8px',
    radiusDrawer: '12px',
    cardShadow: '0 12px 30px rgba(0, 0, 0, 0.50)',
  };
}

export function getThemeCssVariables(tokens: GameThemeTokens): React.CSSProperties {
  return {
    '--game-accent': tokens.accent,
    '--game-accent-2': tokens.accentSecondary,
    '--game-accent-contrast': tokens.accentContrast,
    '--game-surface': tokens.surface,
    '--game-surface-elevated': tokens.surfaceElevated,
    '--game-surface-tint': tokens.surfaceTint,
    '--game-border': tokens.border,
    '--game-border-subtle': tokens.borderSubtle,
    '--game-radius-card': tokens.radiusCard,
    '--game-radius-control': tokens.radiusControl,
    '--game-radius-drawer': tokens.radiusDrawer,
    '--game-shadow': tokens.cardShadow,
  } as React.CSSProperties;
}

export const DEFAULT_EXPLORE_QUICK_UI: ExploreQuickUiSettings = {
  showTopBar: true,
  showFilterBar: true,
  showZoomControls: true,
  showRoutesBar: true,
  showBottomControls: true,
  showCompanionDrawer: false,
  menuButtonPosition: 'top-right',
  menuButtonSize: 'md',
};

export function loadExploreQuickUi(gameId: string): ExploreQuickUiSettings {
  const saved = loadScopedJson<Partial<ExploreQuickUiSettings>>(
    gameId,
    'shell',
    'quick_ui',
    DEFAULT_EXPLORE_QUICK_UI,
  );
  return {
    ...DEFAULT_EXPLORE_QUICK_UI,
    ...(saved && typeof saved === 'object' ? saved : {}),
  };
}

export function saveExploreQuickUi(
  gameId: string,
  next: ExploreQuickUiSettings,
): ExploreQuickUiSettings {
  saveScopedJson(gameId, 'shell', 'quick_ui', next);
  return next;
}

export function resetExploreQuickUi(gameId: string): ExploreQuickUiSettings {
  return saveExploreQuickUi(gameId, { ...DEFAULT_EXPLORE_QUICK_UI });
}
