import { de } from './de';
import { en, type StringKey } from './en';

export type { StringKey };
export type Locale = 'en' | 'de';

const tables: Record<Locale, Record<StringKey, string>> = { en, de };
let current: Locale = 'en';

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/** True if `key` is a known string key (for keys that come from config). */
export function isStringKey(key: string): key is StringKey {
  return Object.hasOwn(tables.en, key);
}

/** Looks up a UI string. `{name}` placeholders are filled from `vars`. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const text = tables[current][key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
