'use client';

import { useEffect } from 'react';
import { useLanguageStore } from '@/app/store/languageStore';
import type { Locale } from '@/lib/i18n';

const OPTIONS: { code: Locale; label: string }[] = [
  { code: 'fr', label: 'FR' },
  { code: 'en', label: 'EN' },
];

export default function LanguageSwitcher() {
  const locale = useLanguageStore((s) => s.locale);
  const setLocale = useLanguageStore((s) => s.setLocale);
  const hydrateLocale = useLanguageStore((s) => s.hydrateLocale);

  useEffect(() => {
    hydrateLocale();
  }, [hydrateLocale]);

  return (
    <div
      role="group"
      aria-label="Language selector"
      className="fixed top-3 right-3 z-40 inline-flex items-center rounded-full border border-zinc-200 dark:border-zinc-700 bg-white/90 dark:bg-zinc-900/90 p-0.5 shadow-sm backdrop-blur"
    >
      {OPTIONS.map((option) => {
        const active = locale === option.code;
        return (
          <button
            key={option.code}
            type="button"
            onClick={() => setLocale(option.code)}
            aria-pressed={active}
            className={`px-2.5 py-1 text-xs font-bold rounded-full transition-colors cursor-pointer ${
              active
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
