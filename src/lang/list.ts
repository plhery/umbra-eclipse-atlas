/** The languages of the site, each at an address of its own under the root, by its own name. Used by the pages, the build and the server. */
export const LANGS = [
  { code: 'en', path: '', tag: 'en', name: 'English' },
  { code: 'es', path: 'es/', tag: 'es', name: 'Español' },
  { code: 'pt', path: 'pt-br/', tag: 'pt-BR', name: 'Português' },
  { code: 'fr', path: 'fr/', tag: 'fr', name: 'Français' },
  { code: 'de', path: 'de/', tag: 'de', name: 'Deutsch' },
  { code: 'it', path: 'it/', tag: 'it', name: 'Italiano' },
  { code: 'ar', path: 'ar/', tag: 'ar', name: 'العربية' },
] as const;
export type Code = (typeof LANGS)[number]['code'];
/** Where a choice made by hand is kept, on the device. */
export const CHOICE = 'lang';
/** What people call a country where the standard list has another name for it. */
export const CALLED: Record<string, string> = {
  'es CI': 'Costa de Marfil',
  'de CI': 'Elfenbeinküste',
  'de GB': 'Großbritannien',
  'de US': 'USA',
  'ar SA': 'السعودية',
};
