import React from 'react';
import type { PinCategory } from '../types';

export const ALL_PIN_CATEGORIES: PinCategory[] = [
  'car',
  'treasure',
  'gold',
  'bank',
  'wildlife',
  'landmark',
];

export function normalizePinCategory(raw?: string): PinCategory {
  const v = (raw || '').toLowerCase().trim();
  if (v === 'car' || v === 'vehicle' || v === 'vehicles' || v === 'cars') return 'car';
  if (v === 'treasure' || v === 'chest' || v === 'cache' || v === 'collectible') return 'treasure';
  if (v === 'gold' || v === 'bullion' || v === 'money' || v === 'valuables') return 'gold';
  if (v === 'bank' || v === 'vault' || v === 'zone' || v === 'heist') return 'bank';
  if (v === 'wildlife' || v === 'animal' || v === 'hunting' || v === 'beast') return 'wildlife';
  return 'landmark';
}

interface TacticalCategoryIconProps {
  category: PinCategory;
  className?: string;
}

export const TacticalCategoryIcon: React.FC<TacticalCategoryIconProps> = ({
  category,
  className = 'w-4 h-4',
}) => {
  switch (category) {
    case 'car':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3.5 14.5L5.2 9.2A2 2 0 0 1 7.1 7.8h9.8a2 2 0 0 1 1.9 1.4l1.7 5.3" />
          <rect x="2.5" y="13.5" width="19" height="4.2" rx="1.2" />
          <circle cx="6.8" cy="18.2" r="1.6" />
          <circle cx="17.2" cy="18.2" r="1.6" />
          <path d="M8.5 11.2h7" />
        </svg>
      );
    case 'treasure':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 9.5A4.5 4.5 0 0 1 8.5 5h7A4.5 4.5 0 0 1 20 9.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V9.5Z" />
          <path d="M4 11h16" />
          <path d="M8.5 5v14.5" />
          <path d="M15.5 5v14.5" />
          <circle cx="12" cy="12.5" r="1.3" fill="currentColor" />
        </svg>
      );
    case 'gold':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M7 9.5L8.6 5.5h6.8L17 9.5H7Z" />
          <path d="M3.5 14.5L5.1 10.5h6.3l1.6 4H3.5Z" />
          <path d="M11 14.5l1.6-4h6.3l1.6 4H11Z" />
          <path d="M6.5 19.5l1.6-4h7.8l1.6 4H6.5Z" />
        </svg>
      );
    case 'bank':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 8.5L12 3.5l9 5H3Z" />
          <path d="M5.5 10.5v7.5" />
          <path d="M9.5 10.5v7.5" />
          <path d="M14.5 10.5v7.5" />
          <path d="M18.5 10.5v7.5" />
          <rect x="3" y="18.5" width="18" height="2.2" rx="0.6" />
          <circle cx="12" cy="6.6" r="0.8" fill="currentColor" />
        </svg>
      );
    case 'wildlife':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 20c-3 0-5-2.2-5-5.2 0-2.4 1.6-4.8 5-5.8 3.4 1 5 3.4 5 5.8 0 3-2 5.2-5 5.2Z" />
          <path d="M8.5 9.8C6.5 8.5 5 6.5 5 4" />
          <path d="M5 6.5L7.5 6" />
          <path d="M15.5 9.8c2-1.3 3.5-3.3 3.5-5.8" />
          <path d="M19 6.5L16.5 6" />
          <circle cx="10.2" cy="13.8" r="0.7" fill="currentColor" />
          <circle cx="13.8" cy="13.8" r="0.7" fill="currentColor" />
        </svg>
      );
    case 'landmark':
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <polygon points="12,5.8 14.3,12 12,18.2 9.7,12" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
  }
};

export function getCategoryIconSvgString(category: PinCategory): string {
  switch (category) {
    case 'car':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14.5L5.2 9.2A2 2 0 0 1 7.1 7.8h9.8a2 2 0 0 1 1.9 1.4l1.7 5.3"/><rect x="2.5" y="13.5" width="19" height="4.2" rx="1.2"/><circle cx="6.8" cy="18.2" r="1.6"/><circle cx="17.2" cy="18.2" r="1.6"/><path d="M8.5 11.2h7"/></svg>`;
    case 'treasure':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5A4.5 4.5 0 0 1 8.5 5h7A4.5 4.5 0 0 1 20 9.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V9.5Z"/><path d="M4 11h16"/><path d="M8.5 5v14.5"/><path d="M15.5 5v14.5"/><circle cx="12" cy="12.5" r="1.3" fill="currentColor"/></svg>`;
    case 'gold':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9.5L8.6 5.5h6.8L17 9.5H7Z"/><path d="M3.5 14.5L5.1 10.5h6.3l1.6 4H3.5Z"/><path d="M11 14.5l1.6-4h6.3l1.6 4H11Z"/><path d="M6.5 19.5l1.6-4h7.8l1.6 4H6.5Z"/></svg>`;
    case 'bank':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5L12 3.5l9 5H3Z"/><path d="M5.5 10.5v7.5"/><path d="M9.5 10.5v7.5"/><path d="M14.5 10.5v7.5"/><path d="M18.5 10.5v7.5"/><rect x="3" y="18.5" width="18" height="2.2" rx="0.6"/><circle cx="12" cy="6.6" r="0.8" fill="currentColor"/></svg>`;
    case 'wildlife':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20c-3 0-5-2.2-5-5.2 0-2.4 1.6-4.8 5-5.8 3.4 1 5 3.4 5 5.8 0 3-2 5.2-5 5.2Z"/><path d="M8.5 9.8C6.5 8.5 5 6.5 5 4"/><path d="M5 6.5L7.5 6"/><path d="M15.5 9.8c2-1.3 3.5-3.3 3.5-5.8"/><path d="M19 6.5L16.5 6"/><circle cx="10.2" cy="13.8" r="0.7" fill="currentColor"/><circle cx="13.8" cy="13.8" r="0.7" fill="currentColor"/></svg>`;
    case 'landmark':
    default:
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><polygon points="12,5.8 14.3,12 12,18.2 9.7,12"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>`;
  }
}
