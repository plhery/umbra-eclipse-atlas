import { en, type Lang } from './en';
import { LANGS, type Code } from './list';

export type { High, What } from './en';
export { CALLED, CHOICE, LANGS } from './list';
export type { Code } from './list';

/** The words in use, the language they are in, and how that language is written where the visitor lives. */
export let L: Lang = en;
export let code: Code = 'en';
export let locale = 'en-GB';
export let rtl = false;

/** Spanish has three words for them. */
const lentes = /-(CL|UY|PY|BO|PE|VE|MX|GT|HN|SV|NI|CR|PA|DO|US|419)\b/;
const PACKS: Record<Exclude<Code, 'en'>, () => Promise<Lang>> = {
  es: async () => {
    const { es, spanish } = await import('./es');
    return /-AR\b/.test(locale)
      ? spanish('anteojos', 'o')
      : lentes.test(locale)
        ? spanish('lentes', 'o')
        : es;
  },
  pt: async () => (await import('./pt')).pt,
  fr: async () => (await import('./fr')).fr,
  de: async () => (await import('./de')).de,
  it: async () => (await import('./it')).it,
  // Its letters are not in our own font.
  ar: async () => (await Promise.all([import('./ar'), import('./arabic.css')]))[0].ar,
};

/** Learns a language. Everything drawn afterwards is in it. */
export async function speak(to: Code, wanted: readonly string[] = []) {
  if (to === 'en') [L, locale] = [en, 'en-GB'];
  else {
    const tag = LANGS.find((l) => l.code === to)!.tag;
    // Months and commas change from country to country. The numerals are the ones on the clock.
    const own = to === 'pt' ? tag : (wanted.find((w) => w.split('-')[0] === to) ?? tag);
    locale = to === 'ar' ? `${own.split('-u-')[0]}-u-ca-gregory-nu-latn` : own;
    L = await PACKS[to]();
  }
  code = to;
  rtl = to === 'ar';
}

/** The folder above all languages: what is not words lives there. */
export const root = (path = '') =>
  new URL((document.documentElement.dataset.root ?? '') + path || './', document.baseURI);
