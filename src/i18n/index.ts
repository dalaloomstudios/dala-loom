import copy from './copy.json';

/** In the order the language picker lists them. */
export const locales = ['kk', 'ru', 'en'] as const;
export type Locale = (typeof locales)[number];

/** English is the reference shape: the type check fails if another language misses a key. */
export type Copy = typeof copy.en;
export const dictionary: Record<Locale, Copy> = copy;
export const policyLockedNote = copy.ru.nav.locked;

export const ogLocale: Record<Locale, string> = { en: 'en_US', ru: 'ru_RU', kk: 'kk_KZ' };

/** Pages that exist in every language, named by their English path. */
export type Route = '/' | '/apps/' | '/apps/qrda/';

export const localePath = (locale: Locale, route: Route) => (locale === 'en' ? route : `/${locale}${route}`);

/** The policy is published in Russian only, at this one address. */
export const POLICY_PATH = '/apps/qrda/privacy/';

export type Page =
  | { kind: 'translated'; locale: Locale; route: Route }
  | { kind: 'russianOnly'; path: typeof POLICY_PATH }
  | { kind: 'lost' };

export const pageLocale = (page: Page): Locale => {
  switch (page.kind) {
    case 'translated':
      return page.locale;
    case 'russianOnly':
      return 'ru';
    case 'lost':
      return 'en';
  }
};

/** getStaticPaths for the pages under [...lang]. English has no prefix. */
export const localeStaticPaths = () =>
  locales.map((locale) => ({ params: { lang: locale === 'en' ? undefined : locale }, props: { locale } }));
