'use client';

import { create } from 'zustand';
import { Locale, TranslationKey, translate } from '@/lib/i18n';

const STORAGE_KEY = 'blindgame:locale';

interface LanguageState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  hydrateLocale: () => void;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  locale: 'fr',
  setLocale: (locale) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, locale);
      } catch {
        // Ignore storage errors (private mode, etc.)
      }
      document.documentElement.lang = locale;
    }
    set({ locale });
  },
  hydrateLocale: () => {
    if (typeof window === 'undefined') return;
    let initial: Locale = 'fr';
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'fr' || saved === 'en') {
        initial = saved;
      } else if (navigator.language?.toLowerCase().startsWith('en')) {
        initial = 'en';
      }
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = initial;
    set({ locale: initial });
  },
}));

export function useI18n() {
  const locale = useLanguageStore((s) => s.locale);
  const setLocale = useLanguageStore((s) => s.setLocale);
  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const tr = (fr: string, en: string) => (locale === 'en' ? en : fr);
  return { locale, setLocale, t, tr };
}
