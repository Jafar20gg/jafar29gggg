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

export function persistLocale(code: LocaleCode): void {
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
}

export type TranslationMessages = typeof arMessages;
