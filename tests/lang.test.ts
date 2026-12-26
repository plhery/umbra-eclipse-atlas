// The other languages: complete, nothing left in English, and never careless about the glasses.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { about, ABOUT } from '../src/about/page';
import { ECLIPSES } from '../src/eclipse';
import { code, L, LANGS, locale, rtl, speak, type Code } from '../src/lang';
import { ar } from '../src/lang/ar';
import { de } from '../src/lang/de';
import { en, type Lang } from '../src/lang/en';
import { es, spanish } from '../src/lang/es';
import { fr } from '../src/lang/fr';
import { it as italian } from '../src/lang/it';
import { pt } from '../src/lang/pt';
import { country, day, distance, lands, lasting, named, near, percent, shortDay, tight } from '../src/words';

const ALL: Record<Exclude<Code, 'en'>, Lang> = { es, pt, fr, de, it: italian, ar };
/** Everything a pack can say, by the way to it. */
function sayings(words: object, way = ''): [string, string][] {
  return Object.entries(words).flatMap(([key, v]): [string, string][] => {
    const at = way ? `${way}.${key}` : key;
    if (typeof v === 'string') return [[at, v]];
    if (typeof v === 'object') return sayings(v, at);
    // Some take a yes or no, some a number, some a name: whatever fits.
    const some: unknown[][] =
      { where: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((w) => ['', 'low', 'high'].map((h) => [w, h])) }[key] ??
      {
        lasting: [
          [4, 5],
          [1, 0],
          [2, 39],
        ],
        during: [
          [4, 5],
          [1, 0],
          [2, 39],
        ],
      }[key] ??
      { sunny: [[20], [19], [2], [1], [0]] }[key] ??
      {
        untold: [
          ['', false],
          ['', true],
          ['20 m', false],
          ['20 m', true],
        ],
      }[key] ??
      {
        main: [
          [false, '4 min', '10:45'],
          [true, '4 min', '10:45'],
        ],
        about: [
          ['8 m', '20 m'],
          ['', '20 m'],
        ],
      }[key] ??
      {
        move: [[''], ['20 m']],
        other: [
          [false, 'X', '2 km'],
          [true, 'X', '2 km'],
        ],
      }[key] ??
      {
        strip: [
          [false, '2 km'],
          [true, '2 km'],
        ],
      }[key] ??
      (['light', 'word', 'gets', 'brief', 'stays'].includes(key) ? [[false], [true]] : [['X', 'Y', 'Z']]);
    return some.map((a) => [`${at}(${a.join()})`, v(...a)]);
  });
}
const english = new Map(sayings(en));

describe.each(Object.entries(ALL))('%s', (_, pack) => {
  it('says everything English does', () => {
    const said = new Map(sayings(pack));
    expect([...said.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, words] of said) {
      expect(words, key).not.toMatch(/undefined|NaN|\[object| {2}| [.,;]|^\s*$/);
      expect(words, key).not.toMatch(/\b(the|you|and|is|see|dark|away|Sun)\b/);
    }
  });
  it('never says less than English about the glasses', () => {
    // Never without certified ones; off only in full darkness, on before the light is back; otherwise all the time.
    const [never, certified, only, full, before, whole] = {
      es: [
        /nunca/i,
        /certificad/,
        /solo|salvo/i,
        /completamente/,
        /antes de que vuelva la luz/,
        /todo el tiempo/,
      ],
      pt: [/nunca/i, /certificad/, /só|exceto/i, /totalmente/, /antes de a luz voltar/, /tempo todo/],
      fr: [/jamais/, /certifiées/, /sauf/, /complètement|totale/, /avant/, /tout le temps/],
      de: [
        /\bnie\b/,
        /zertifiziert/,
        /nur|außer/,
        /völlig dunkel/,
        /bevor das Licht zurückkommt/,
        /ganze Zeit/,
      ],
      it: [
        /\bmai\b/,
        /certificati/,
        /solo|tranne/,
        /completamente/,
        /prima che torni la luce/,
        /tutto il tempo/,
      ],
      ar: [/أبدًا/, /معتمدة/, /فقط|لا .* إلا/, /التام/, /قبل أن يعود الضوء/, /طوال الوقت/],
    }[_]!;
    expect(pack.glasses[1]).toMatch(never);
    expect(pack.glasses[1]).toMatch(certified);
    for (const rule of [only, full, before]) expect(pack.keep.total).toMatch(rule);
    expect(pack.keep.ring).toMatch(whole);
    expect(pack.keep.none).toMatch(whole);
    expect(pack.keep.edge).toMatch(whole);
    expect(pack.bring(true)).toMatch(whole);
    expect(pack.bring(true).startsWith(pack.bring(false).slice(0, -1))).toBe(true);
    expect(pack.wear.always).toMatch(_ === 'es' ? /siempre/i : whole);
    expect(pack.wear.off).toMatch(only);
    expect(pack.wear.off).toMatch(/plena|total|complètement|völlig|completamente|التام/);
    expect(ABOUT[_ as Code].glasses).toMatch(never);
    expect(ABOUT[_ as Code].glasses).toMatch(certified);
  });
});

describe('small pieces', () => {
  beforeEach(() => speak('en'));
  afterAll(() => speak('en'));

  it('knows what each country calls the glasses', async () => {
    for (const [tag, word] of [
      ['es-ES', 'gafas'],
      ['es-AR', 'anteojos'],
      ['es-CL', 'lentes'],
      ['es-419', 'lentes'],
      ['es', 'gafas'],
    ]) {
      await speak('es', ['fr', tag]);
      expect(L.glasses[1], tag).toContain(word);
    }
    // One is feminine, the others are not.
    expect(
      sayings(spanish('lentes', 'o')).filter(([, w]) =>
        /lentes[^.]* (certificadas|puestas)|Quítatelas/.test(w),
      ),
    ).toEqual([]);
  });
  it('writes days, numbers and countries as they are written there', async () => {
    const said: Record<string, string[]> = {};
    for (const { code: to } of LANGS) {
      await speak(to);
      said[to] = [day('2027-08-02'), shortDay('2027-08-02'), country('EG'), percent(0.97), distance(1.2)];
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "ar": [
          "2 أغسطس 2027",
          "2 أغسطس 2027",
          "مصر",
          "97‎%‎",
          "1.2 كم",
        ],
        "de": [
          "2. August 2027",
          "2. Aug. 2027",
          "Ägypten",
          "97 %",
          "1,2 km",
        ],
        "en": [
          "2 August 2027",
          "2 Aug 2027",
          "Egypt",
          "97%",
          "0.7 mi",
        ],
        "es": [
          "2 ago 2027",
          "2 ago 2027",
          "Egipto",
          "97 %",
          "1,2 km",
        ],
        "fr": [
          "2 août 2027",
          "2 août 2027",
          "Égypte",
          "97 %",
          "1,2 km",
        ],
        "it": [
          "2 agosto 2027",
          "2 ago 2027",
          "Egitto",
          "97%",
          "1,2 km",
        ],
        "pt": [
          "2 ago 2027",
          "2 ago 2027",
          "Egito",
          "97%",
          "1,2 km",
        ],
      }
    `);
  });
  it('takes a place named in another language for what it is', async () => {
    for (const { code: from } of LANGS) {
      await speak(from);
      const said = near('Tarifa');
      for (const { code: to } of LANGS) {
        await speak(to);
        expect(named(said), `${from} to ${to}`).toBe(near('Tarifa'));
        expect(named('Tarifa')).toBe('Tarifa');
      }
    }
  });
  it('gives Italian names and numbers the right little word', () => {
    const [to, much] = [(town: string) => italian.away(town, '9 km'), (n: string) => italian.covered(n)];
    expect(['Tarifa', 'Assuan', 'Il Cairo', 'La Mecca', 'L’Avana', 'L’Hospitalet'].map(to)).toEqual([
      'Portami a Tarifa, 9 km',
      'Portami ad Assuan, 9 km',
      'Portami al Cairo, 9 km',
      'Portami alla Mecca, 9 km',
      'Portami all’Avana, 9 km',
      'Portami a L’Hospitalet, 9 km',
    ]);
    expect(['98%', '80%', '11%', '1%', '10%', '0%'].map((n) => much(n).slice(18, 24))).toEqual([
      'il 98%',
      'l’80% ',
      'l’11% ',
      'l’1% d',
      'il 10%',
      'lo 0% ',
    ]);
  });
  it('keeps a date on one line', async () => {
    for (const { code: to } of LANGS) {
      await speak(to);
      for (const { date } of ECLIPSES) {
        expect(day(date).length, day(date)).toBeLessThan(17);
        expect(shortDay(date).length, shortDay(date)).toBeLessThan(17);
      }
    }
    await speak('it');
    expect(['2028-01-26', '2030-06-01', '2030-11-25'].map(day)).toEqual([
      '26 gen 2028',
      '1º giugno 2030',
      '25 nov 2030',
    ]);
  });
  it('lists where an eclipse goes', async () => {
    const said: Record<string, string> = {};
    for (const { code: to } of LANGS) {
      await speak(to);
      said[to] = lands('patagonia CI');
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "ar": "باتاغونيا، ساحل العاج",
        "de": "Patagonien, Elfenbeinküste",
        "en": "Patagonia, Côte d’Ivoire",
        "es": "Patagonia, Costa de Marfil",
        "fr": "Patagonie, Côte d’Ivoire",
        "it": "Patagonia, Costa d’Avorio",
        "pt": "Patagônia, Costa do Marfim",
      }
    `);
  });
  it('fits the minutes on a card', async () => {
    const said: Record<string, string[]> = {};
    for (const { code: to } of LANGS) {
      await speak(to);
      const eclipse = { kind: 'total' } as Parameters<typeof lasting>[1];
      said[to] = [lasting(275, eclipse), tight(lasting(275, eclipse))];
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "ar": [
          "4 د 40 ث",
          "4 د 40 ث",
        ],
        "de": [
          "4 min 40 s",
          "4 min 40 s",
        ],
        "en": [
          "4 min 40",
          "4 min 40",
        ],
        "es": [
          "4 min 40 s",
          "4 min 40 s",
        ],
        "fr": [
          "4 min 40",
          "4 min 40",
        ],
        "it": [
          "4 min 40 s",
          "4 min 40 s",
        ],
        "pt": [
          "4 min 40 s",
          "4 min 40 s",
        ],
      }
    `);
  });
  it('goes from right to left in Arabic, with the numerals of the clock', async () => {
    await speak('ar', ['ar-EG']);
    expect([code, rtl]).toEqual(['ar', true]);
    expect(new Date(Date.UTC(2027, 7, 2)).toLocaleDateString(locale, { timeZone: 'UTC' })).toMatch(/2027/);
    // A name in Latin letters keeps its own direction.
    expect(L.other(false, 'Tarifa', '12 كم')).toContain('\u2068Tarifa\u2069');
  });
});

describe('the page of sources', () => {
  it('has the same links in every language', () => {
    const links = (to: Code) =>
      [...about(to, 'https://code').matchAll(/href="(https:[^"]+)"/g)].map((m) => m[1]);
    for (const { code: to } of LANGS) {
      expect(links(to)).toEqual(links('en'));
      expect(about(to, 'https://code')).not.toMatch(/undefined|\[|\]/);
    }
  });
});
