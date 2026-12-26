import { HOUSE, TREE } from './around';
import type { Eclipse, Local } from './eclipse';
import type { Good } from './good';
import { HILL, type Answer, type Thing } from './judge';
import { CALLED, code, L, locale, rtl, type What } from './lang';

/** Made once for each language. */
const once = <T>(make: () => T) => {
  let [made, for_] = [undefined as T, ''];
  return () => {
    if (for_ !== locale) [made, for_] = [make(), locale];
    return made;
  };
};
const regions = once(() => {
  try {
    return new Intl.DisplayNames(locale, { type: 'region' });
  } catch {
    return null;
  }
});
export const country = (land: string) => CALLED[`${code} ${land}`] ?? regions()?.of(land) ?? land;
/** "Patagonia, Côte d’Ivoire": countries by code, and parts of them. */
export const lands = (where: string) =>
  where
    .split(' ')
    .map((w) => L.parts[w as keyof typeof L.parts] ?? country(w))
    .join(L.comma);

const dates = once(() => {
  const as = (month: 'long' | 'short') =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' });
  return { long: as('long'), short: as('short') };
});
/** Some count the first of a month: "1er juin", "1º giugno". */
const FIRST: Record<string, string> = { fr: '1er ', it: '1º ' };
const first = (date: string) => date.replace(/^1 /, FIRST[code] ?? '1 ');
const full = (date: string) => first(dates().long.format(Date.parse(date)));
/** "2 August 2027". What would take two lines of a phone's list is short there: "2 ago 2027", "25. Nov. 2030". */
export const day = (date: string): string => {
  const long = full(date);
  // Italian has the wider word beside it: "10 min 30 s di anello".
  return / de /.test(long) || long.length > (code === 'it' ? 14 : 16) ? shortDay(date) : long;
};
/** The same for a small space: "2 Aug 2027". */
export const shortDay = (date: string): string =>
  code === 'en'
    ? full(date).replace(/( \p{L}{3})\p{L}* /u, '$1 ')
    : first(dates().short.format(Date.parse(date)))
        .replace(/ de /g, ' ')
        .replace(/\.(?= \d)/, code === 'fr' || code === 'de' ? '.' : '');

/** What stands before the name of a place one is only near to. A link may come from another language. */
const NEAR = /^(Near|Cerca de|Perto d[eoa]|Près de|Nähe|In zona|قرب) |^Près d’/;
const close = (name: string) =>
  name
    .replace(NEAR, '')
    .replace(/^Près du /, 'Le ')
    .replace(/^Près des /, 'Les ');
/** "Near Hotel Rembrandt", said once. */
export const near = (name: string) => L.near(close(name));
/** A name in Latin letters, between Arabic ones, keeps its own direction. */
export const apart = (name: string) => (rtl ? `\u2068${name}\u2069` : name);
/** A name out of a link, in the words of whoever reads it. */
export const named = (name: string) => (close(name) === name ? name : near(name));

const share = once(() => new Intl.NumberFormat(locale, { style: 'percent' }));
export const percent = (cover: number) =>
  share().format((cover > 0.005 ? Math.max(1, Math.min(99, Math.floor(cover * 100))) : 0) / 100);

/**
 * No finer than we know it. Next to Paris Observatory, which follows the Moon's mountains, we are up to 5 seconds
 * off, and up to 16 for a ring or once nobody can tell how fast the Earth will be turning: tests/official.test.ts.
 */
const rounded = (seconds: number, { kind, date }: Eclipse) => {
  const step = kind === 'total' && date < '2034' ? 5 : 10;
  return Math.round(seconds / step) * step;
};
/** Under a minute is within two or three kilometres of the edge, and the edge itself is good to about one. */
export const EDGE = 60;
const minutes = (seconds: number, eclipse: Eclipse, as: typeof L.lasting) => {
  if (seconds < EDGE) return L.under;
  const s = rounded(seconds, eclipse);
  return as(Math.floor(s / 60), s % 60);
};
export const lasting = (seconds: number, eclipse: Eclipse) => minutes(seconds, eclipse, L.lasting);

/**
 * Places that stopped changing their clocks since 2024 (tzdata 2026f), Morocco in September 2026. A phone that has not
 * been updated since would be an hour wrong there, or not know the name at all. The sign is turned round in these names.
 */
const CLOCKS: Record<string, string> = {
  'Africa/Casablanca': 'UTC',
  'Africa/El_Aaiun': 'UTC',
  'America/Asuncion': 'Etc/GMT+3',
  'America/Coyhaique': 'Etc/GMT+3',
  'America/Edmonton': 'Etc/GMT+6',
  'America/Vancouver': 'Etc/GMT+7',
  'America/Winnipeg': 'Etc/GMT+5',
  'Asia/Almaty': 'Etc/GMT-5',
  'Asia/Qostanay': 'Etc/GMT-5',
};
export const clock = (when: number, zone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CLOCKS[zone] ?? zone,
  }).format(when);

const american = () => code === 'en' && /^en-(US|LR)$/.test(navigator.language);
const whole = once(() => new Intl.NumberFormat(locale));
const tenth = once(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
/** The other side of the world is about that far: hundreds will do. */
const round = (n: number) => whole().format(n < 2000 ? Math.round(n) : Math.round(n / 100) * 100);
/** Keeps a number and what it counts on one line. */
export const tight = (s: string) =>
  s.replace(
    /(\d) (?=(?:km|m|mi|ft|min|s|كم|م|د|ث|دقيقة|دقائق|ثانية|ثوانٍ)(?![\p{L}\p{M}]))|(?<=min) (?=\d)/gu,
    '$1\u00a0',
  );
export const metres = (m: number) =>
  american()
    ? `${round(Math.max(3, m * 3.2808))} ft`
    : m < 950
      ? `${Math.max(1, Math.round(m))} ${L.units.m}`
      : distance(m / 1000);
export const distance = (km: number) => {
  if (!american() && km < 0.95) return `${Math.max(1, Math.round(km * 10)) * 100} ${L.units.m}`;
  const n = american() ? km * 0.62137 : km;
  return `${n < 9.5 ? tenth().format(Math.max(0.1, n)) : round(n)} ${american() ? 'mi' : L.units.km}`;
};

export type Act = 'sure' | 'move' | 'stand' | 'map' | 'wait' | 'away';
export type Said = { big: string; line: string; act: Act };

const NAMES: Record<number, What> = { [TREE]: 'tree', [HOUSE]: 'building', [HILL]: 'hill' };
const about = ({ kind, tall, far }: Thing) => L.about(kind === HILL ? '' : metres(tall), metres(far));

/** Where to find the Sun: "low in the south-west". */
export const where = ({ altitude, azimuth }: Pick<Local, 'altitude' | 'azimuth'>, plain = false) =>
  L.where(Math.round(azimuth / 45) % 8, plain ? '' : altitude < 12 ? 'low' : altitude > 65 ? 'high' : '');

/** The Sun comes up or goes down just then: in flat country that is no hill in the way. */
const FLAT = 2;

/** More clouds than Sun. */
const SUNNY = 11;
/** What twenty years of satellite pictures say about that hour, in one word. */
export const skies = (clear: number) => L.skies[clear >= 16 ? 0 : clear >= SUNNY ? 1 : clear >= 6 ? 2 : 3];
const upper = (s: string) => s.replace(/^./u, (c) => c.toUpperCase());
/** For a card, where the sky is not usually clear: "Often cloudy". */
export const outlook = (clear: number | null) => (clear === null || clear >= 16 ? '' : upper(skies(clear)));

/** Seconds left on each side of the dark, for whoever is slow. */
const EARLY = 5;
/** Where the glasses never come off: at a ring, outside the path, and at its edge, where nobody is sure of the dark. */
export const always = ({ kind, dark }: Pick<Local, 'kind' | 'dark'>) => kind !== 'total' || dark < EDGE;
/** What to wear at that minute. Off in full darkness only, and not where nobody is sure of it. */
export function wear({ kind, start, dark }: Pick<Local, 'kind' | 'start' | 'dark'>, when: number) {
  if (kind === 'none') return null;
  if (always({ kind, dark })) return { off: false, text: L.wear.always };
  const off = when > start + EARLY * 1000 && when < start + (dark - EARLY) * 1000;
  return { off, text: off ? L.wear.off : L.wear.on };
}

/** Glasses come off in full darkness and at no other time: never for a ring, never outside the path. */
export const glasses = ({ kind, dark }: Pick<Local, 'kind' | 'dark'>) =>
  L.keep[kind === 'ring' ? 'ring' : kind !== 'total' ? 'none' : dark < EDGE ? 'edge' : 'total'];

/**
 * What is known of the way to the Sun: all of it, not yet, not yet because of a crowd, nothing, or only the hills,
 * where we have no map of the houses and trees.
 */
export type Known = 'yes' | 'soon' | 'queue' | 'no' | 'hills';
/** The answer to "will I see it from here?", as short as it gets. */
export function say(
  local: Local,
  eclipse: Eclipse,
  answer: Answer,
  known: Known,
  zone: string,
  /** Kilometres to the path, from outside of it. */
  away: number,
  clear: number | null,
  /** When the Sun comes out from behind something, if it starts hidden. */
  until: number | null,
  /** Outside the path: the town to go to instead, once known. */
  out: Good | null | undefined = null,
  /** Metres to the nearest clear spot, once found. */
  step: number | null = null,
  /** The nearest good place, in kilometres, when there is no such spot within a walk. */
  stand: { name: string; far: number } | null = null,
  /** Whether the sea is in on the beach there. */
  tide = false,
): Said {
  const ring = eclipse.kind === 'ring';
  if (!local.dark) {
    const none = local.kind === 'none';
    if (out === undefined)
      return { big: L.looking, line: none ? '' : L.covered(percent(local.cover)), act: 'wait' };
    const there = out ? L.other(ring, out.place.called, distance(out.far)) : L.strip(ring, distance(away));
    return {
      big: none ? L.unseen : L.stays(ring),
      line: none ? there : L.coveredAt(percent(local.cover), clock(local.max, zone), where(local)),
      act: out ? 'away' : 'map',
    };
  }
  if (local.dark < EDGE) return { big: L.edge, line: L.brief(ring), act: 'map' };
  const main = L.main(ring, minutes(local.dark, eclipse, L.during), clock(local.start, zone));
  if (known === 'soon') return { big: L.looking, line: main, act: 'wait' };
  if (known === 'queue') return { big: L.busy, line: main, act: 'wait' };
  if (known === 'no')
    return navigator.onLine === false
      ? { big: L.offline[0], line: L.offline[1], act: 'map' }
      : { big: L.unsure, line: L.unmapped, act: 'sure' };
  const act = stand ? 'stand' : 'move';
  const at = stand ? ` ${L.seeAt(stand.name, distance(stand.far))}` : '';
  if (answer.on === 'water') return { big: L.water[0], line: L.water[1] + at, act };
  if (answer.on === 'tree') return { big: L.tree[0], line: at.trim() || L.tree[1], act };
  const { thing } = answer;
  // A hill can hide it, and we know the hills. Without one we still don't know about the house across the street.
  if (known === 'hills' && answer.sight === 'clear')
    return { big: L.gets(ring), line: `${main} ${L.hills}`, act: 'sure' };
  const low = local.altitude < FLAT && thing?.kind === HILL && `${L.comma}${where(local, true)}.`;
  if (answer.sight === 'hidden' && low) return { big: L.low[0], line: L.low[1] + low + at, act };
  if (answer.sight === 'hidden' && thing)
    return {
      big: L.inTheWay[NAMES[thing.kind]],
      line: (answer.hill && thing.kind !== HILL ? L.behind(metres(answer.hill.far)) : about(thing)) + at,
      act,
    };
  // Where to stand is worth more than why nobody knows about here.
  const there = stand
    ? L.go(distance(stand.far))
    : step && (step < 15 ? L.step(metres(step)) : L.walk(metres(step)));
  const from = stand ? `${L.to(stand.name)} ` : '';
  const then = stand ? '' : ` ${main}`;
  if (answer.sight === 'close' && thing?.untold)
    return {
      big: there || L.unsure,
      line: from + L.untold(thing.far < 15 ? '' : metres(thing.far), !!answer.open) + then,
      act,
    };
  if (answer.sight === 'close' && thing && !(answer.blind && thing.kind === TREE))
    return {
      big: there || L.tight,
      line: from + (low ? L.sits + low : L.mayHide[NAMES[thing.kind]]) + then,
      act,
    };
  if (answer.blind) return { big: there || L.unsure, line: from + L.misses + then, act };
  const roof = answer.on === 'roof';
  return {
    big: roof ? L.roof : clear !== null && clear < SUNNY ? L.clouds : L.yes,
    line: [main, until ? L.until(clock(until, zone)) : tide ? L.tide : clear !== null && L.sunny(clear)]
      .filter(Boolean)
      .join(' '),
    // Few people can stand up there: the ground next to it comes first.
    act: roof ? act : 'sure',
  };
}
