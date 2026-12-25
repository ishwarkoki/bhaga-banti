import { useCallback, useEffect } from 'react';
import { setPref, usePref } from '@/lib/prefs';
import { dictionaries, type Locale, type MessageKey } from './dict';

export type { Locale, MessageKey } from './dict';
export { LOCALES } from './dict';

const KEY = 'bb-lang';

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>) {
  const template = dictionaries[locale][key] ?? dictionaries.en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/** Current language (persisted) and a typed `t()`; keeps <html lang> in sync. */
export function useI18n() {
  const locale = usePref<Locale>(KEY, 'en');
  useEffect(() => {
    document.documentElement.lang = locale === 'or' ? 'or' : 'en-IN';
  }, [locale]);
  const t = useCallback<Translate>((key, vars) => translate(locale, key, vars), [locale]);
  return { locale, t, setLocale: (next: Locale) => setPref(KEY, next) };
}

export function useT(): Translate {
  return useI18n().t;
}
