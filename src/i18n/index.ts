import arMessages from './locales/ar.json';
import enMessages from './locales/en.json';
import type { LocaleCode, TextDir } from '../types';

export interface LocaleDescriptor {
  code: LocaleCode;
  label: string;
  nativeLabel: string;
  dir: TextDir;
  messages: typeof arMessages;
}

const LOCALE_STORAGE_KEY = 'vc_preferred_locale';

const localeRegistry = new Map<LocaleCode, LocaleDescriptor>([
  [
    'ar',
    {
      code: 'ar',
      label: 'Arabic',
      nativeLabel: 'العربية',
      dir: 'rtl',
      messages: arMessages,
    },
  ],
  [
    'en',
    {
      code: 'en',
      label: 'English',
      nativeLabel: 'English',
      dir: 'ltr',
      messages: enMessages as typeof arMessages,
    },
  ],
]);

/**
 * Allows dropping in additional JSON locale dictionaries without editing components.
 */
export function registerLocale(descriptor: LocaleDescriptor): void {
  localeRegistry.set(descriptor.code, descriptor);
}

export function listLocales(): LocaleDescriptor[] {
  return Array.from(localeRegistry.values());
}

export function getLocaleDescriptor(code: LocaleCode): LocaleDescriptor {
  return localeRegistry.get(code) ?? localeRegistry.get('ar')!;
}

export function getInitialLocale(): LocaleCode {
  if (typeof window !== 'undefined') {
    try {
      const urlLang = new URLSearchParams(window.location.search).get('lang')?.trim().toLowerCase();
      if (urlLang && localeRegistry.has(urlLang)) {
        return urlLang;
      }
    } catch {
      // Ignore malformed URL search params
    }
  }
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && localeRegistry.has(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read failures in headless environments
  }
  return 'ar';
}

export function syncLocaleToUrl(code: LocaleCode): void {
  if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) {
    return;
  }
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('lang') === code) return;
    url.searchParams.set('lang', code);
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history replaceState errors in restricted environments
  }
}

export function persistLocale(code: LocaleCode, updateUrl = true): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, code);
  } catch {
    // Ignore storage write failures
  }
  if (typeof document !== 'undefined') {
    const desc = getLocaleDescriptor(code);
    document.documentElement.lang = desc.code;
    document.documentElement.dir = desc.dir;
  }
  if (updateUrl) {
    syncLocaleToUrl(code);
  }
}

/**
 * Formats secret marker counts using grammatically accurate Arabic pluralization
 * (1 singular, 2 dual, 3-10 plural, 11+ singular accusative) or clean English.
 */
export function formatSecretPinsLabel(count: number, locale: LocaleCode): string {
  const n = Math.max(0, Math.round(count));
  if (locale !== 'ar') {
    return n === 1
      ? `${n.toLocaleString('en-US')} secret marker`
      : `${n.toLocaleString('en-US')} secret markers`;
  }
  const mod100 = n % 100;
  if (n === 1) return '1 موقع سري موثق';
  if (n === 2) return 'موقعان سريان موثقان';
  if (mod100 >= 3 && mod100 <= 10) return `${n.toLocaleString('en-US')} مواقع سرية موثقة`;
  if (mod100 >= 11 && mod100 <= 99) return `${n.toLocaleString('en-US')} موقعاً سرياً موثقاً`;
  return `${n.toLocaleString('en-US')} موقع سري موثق`;
}

export function formatShortPinsLabel(count: number, locale: LocaleCode): string {
  const n = Math.max(0, Math.round(count));
  if (locale !== 'ar') {
    return n === 1 ? '1 pin' : `${n.toLocaleString('en-US')} pins`;
  }
  const mod100 = n % 100;
  if (n === 1) return '1 موقع';
  if (n === 2) return 'موقعان';
  if (mod100 >= 3 && mod100 <= 10) return `${n.toLocaleString('en-US')} مواقع`;
  if (mod100 >= 11 && mod100 <= 99) return `${n.toLocaleString('en-US')} موقعاً`;
  return `${n.toLocaleString('en-US')} موقع`;
}

export function formatTotalLocationsBadge(count: number, locale: LocaleCode): string {
  const n = Math.max(0, Math.round(count));
  if (locale !== 'ar') {
    return `${n.toLocaleString('en-US')} ${n === 1 ? 'Location' : 'Locations'}`;
  }
  const mod100 = n % 100;
  if (n === 1) return '1 موقع';
  if (n === 2) return 'موقعان';
  if (mod100 >= 3 && mod100 <= 10) return `${n.toLocaleString('en-US')} مواقع`;
  if (mod100 >= 11 && mod100 <= 99) return `${n.toLocaleString('en-US')} موقعاً`;
  return `${n.toLocaleString('en-US')} موقع`;
}

export type TranslationMessages = typeof arMessages;

