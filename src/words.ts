import { HOUSE, TREE } from './around';
import type { Eclipse, Local } from './eclipse';
import type { Good } from './good';
import { HILL, type Answer, type Thing } from './judge';

const countries = (() => {
  try {
    return new Intl.DisplayNames('en', { type: 'region' });
  } catch {
    return null;
  }
})();
/** The day alone, for a small space: "2 Aug 2027". */
export const day = (label: string) => label.replace(/( \p{L}{3})\p{L}* /u, '$1 ');
/** "Near Hotel Rembrandt", said once. */
export const near = (name: string) => (name.startsWith('Near ') ? name : `Near ${name}`);
export const country = (code: string) => countries?.of(code) ?? code;

export const percent = (cover: number) =>
  `${cover > 0.005 ? Math.max(1, Math.min(99, Math.floor(cover * 100))) : 0}%`;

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
export const lasting = (seconds: number, eclipse: Eclipse) => {
  if (seconds < EDGE) return 'under 1 min';
  const s = rounded(seconds, eclipse);
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, '0')}` : ''}`;
};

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

const american = typeof navigator !== 'undefined' && /^en-(US|LR)$/.test(navigator.language);
/** The other side of the world is about that far: hundreds will do. */
const round = (n: number) =>
  new Intl.NumberFormat('en').format(n < 2000 ? Math.round(n) : Math.round(n / 100) * 100);
/** Keeps a number and what it counts on one line. */
export const tight = (s: string) => s.replace(/(\d) (?=(?:km|m|mi|ft|min)\b)|(?<=min) (?=\d)/g, '$1\u00a0');
export const metres = (m: number) =>
  american
    ? `${round(Math.max(3, m * 3.2808))} ft`
    : m < 950
      ? `${Math.max(1, Math.round(m))} m`
      : distance(m / 1000);
export const distance = (km: number) => {
  if (!american && km < 0.95) return `${Math.max(1, Math.round(km * 10)) * 100} m`;
  const n = american ? km * 0.62137 : km;
  return `${n < 9.5 ? Math.max(0.1, n).toFixed(1).replace('.0', '') : round(n)} ${american ? 'mi' : 'km'}`;
};

export type Act = 'sure' | 'move' | 'stand' | 'map' | 'wait' | 'away';
export type Said = { big: string; line: string; act: Act };

const NAMES: Record<number, string> = { [TREE]: 'tree', [HOUSE]: 'building', [HILL]: 'hill' };
const about = ({ kind, tall, far }: Thing) =>
  kind === HILL ? `${metres(far)} away` : `${metres(tall)} tall, ${metres(far)} away`;

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Where to find the Sun: "low in the south-west". */
export const where = ({ altitude, azimuth }: Pick<Local, 'altitude' | 'azimuth'>) =>
  `${altitude < 12 ? 'low ' : altitude > 65 ? 'high ' : ''}in the ${WINDS[Math.round(azimuth / 45) % 8]}`;

/** The Sun comes up or goes down just then: in flat country that is no hill in the way. */
const FLAT = 2;

/** More clouds than Sun. */
const SUNNY = 11;
/** What twenty years of satellite pictures say about that hour, in one word. */
export const skies = (clear: number) =>
  clear >= 16
    ? 'usually sunny'
    : clear >= SUNNY
      ? 'often sunny'
      : clear >= 6
        ? 'often cloudy'
        : 'usually cloudy';
const upper = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** For a card, where the sky is not usually clear: "Often cloudy". */
export const outlook = (clear: number | null) => (clear === null || clear >= 16 ? '' : upper(skies(clear)));
const weather = (clear: number | null) =>
  clear === null
    ? ''
    : clear > 19
      ? ' Sunny nearly every year.'
      : clear < 1
        ? ' Hardly ever sunny.'
        : ` Sunny ${clear} year${clear > 1 ? 's' : ''} out of 20.`;

/** Seconds left on each side of the dark, for whoever is slow. */
const EARLY = 5;
/** What to wear at that minute. Off in full darkness only, and not where nobody is sure of it. */
export function wear({ kind, start, dark }: Pick<Local, 'kind' | 'start' | 'dark'>, when: number) {
  if (kind === 'none') return null;
  if (kind !== 'total') return { off: false, text: 'Eclipse glasses on all the time' };
  const off = dark >= EDGE && when > start + EARLY * 1000 && when < start + (dark - EARLY) * 1000;
  return { off, text: off ? 'Glasses off only while it’s dark' : 'Eclipse glasses on' };
}

/** Glasses come off in full darkness and at no other time: never for a ring, never outside the path. */
export const glasses = (kind: Local['kind']) =>
  kind === 'total'
    ? 'Off only while it’s fully dark. On again before the light is back.'
    : kind === 'ring'
      ? 'On the whole time. A ring is still the Sun.'
      : 'On the whole time. It never goes fully dark here.';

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
  const what = ring ? 'ring' : 'dark';
  if (!local.dark) {
    const none = local.kind === 'none';
    if (out === undefined)
      return { big: 'Looking…', line: none ? '' : `${percent(local.cover)} covered here.`, act: 'wait' };
    const there = out
      ? `${out.place.name} gets ${ring ? 'the ring' : 'dark'}, ${distance(out.far)} away.`
      : `The ${what} is ${distance(away)} away.`;
    return {
      big: none ? 'You won’t see it here.' : ring ? 'No ring here.' : 'It won’t go dark here.',
      line: none ? there : `${percent(local.cover)} covered at ${clock(local.max, zone)}, ${where(local)}.`,
      act: out ? 'away' : 'map',
    };
  }
  if (local.dark < EDGE)
    return {
      big: 'Right on the edge.',
      line: `The ${what} lasts under a minute here, if it comes at all.`,
      act: 'map',
    };
  const main = `${ring ? 'Ring' : 'Dark'} for about ${lasting(local.dark, eclipse)}, from ${clock(local.start, zone)}.`;
  if (known === 'soon') return { big: 'Looking…', line: main, act: 'wait' };
  if (known === 'queue') return { big: 'It’s busy. Hold on…', line: main, act: 'wait' };
  if (known === 'no')
    return navigator.onLine === false
      ? { big: 'You’re offline.', line: 'Spots you opened before still work.', act: 'map' }
      : { big: 'Can’t tell from here.', line: 'No map of this place right now.', act: 'sure' };
  const act = stand ? 'stand' : 'move';
  const at = stand ? ` You’ll see it at ${stand.name}, ${distance(stand.far)} away.` : '';
  if (answer.on === 'water') return { big: 'That’s water.', line: `Fine if you have a boat.${at}`, act };
  if (answer.on === 'tree')
    return { big: 'You’re under a tree.', line: at.trim() || 'Step out from under it.', act };
  const { thing } = answer;
  // A hill can hide it, and we know the hills. Without one we still don't know about the house across the street.
  if (known === 'hills' && answer.sight === 'clear')
    return {
      big: ring ? 'You get the ring here.' : 'It goes dark here.',
      line: `${main} No map of houses and trees here yet.`,
      act: 'sure',
    };
  const low = local.altitude < FLAT && thing?.kind === HILL && `on the horizon, ${where(local).slice(4)}.`;
  if (answer.sight === 'hidden' && low)
    return { big: 'The Sun is too low here.', line: `It’s right ${low}${at}`, act };
  if (answer.sight === 'hidden' && thing)
    return {
      big: `A ${NAMES[thing.kind]} is in the way.`,
      line:
        (answer.hill && thing.kind !== HILL
          ? `And a hill behind it, ${about(answer.hill)}.`
          : upper(`${about(thing)}.`)) + at,
      act,
    };
  // Where to stand is worth more than why nobody knows about here.
  const there = stand
    ? `Go ${distance(stand.far)} to be sure.`
    : step && (step < 15 ? `Step ${metres(step)} aside.` : `Walk ${metres(step)} to be sure.`);
  const from = stand ? `To ${stand.name}. ` : '';
  const then = stand ? '' : ` ${main}`;
  if (answer.sight === 'close' && thing?.untold)
    return {
      big: there || 'Can’t tell from here.',
      line: `${from}The building ${thing.far < 15 ? 'next door' : `${metres(thing.far)} away`} may ${answer.open ? 'be taller than it looks' : 'hide it here'}.${then}`,
      act,
    };
  if (answer.sight === 'close' && thing && !(answer.blind && thing.kind === TREE))
    return {
      big: there || 'Too close to call.',
      line: `${from}${low ? `The Sun is right ${low}` : `A ${NAMES[thing.kind]} may hide it here.`}${then}`,
      act,
    };
  if (answer.blind)
    return {
      big: there || 'Can’t tell from here.',
      line: `${from}The map misses buildings around you.${then}`,
      act,
    };
  const roof = answer.on === 'roof';
  return {
    big: roof
      ? 'From the roof, yes.'
      : clear !== null && clear < SUNNY
        ? 'Yes, if the clouds let you.'
        : 'You’ll see it.',
    line: until
      ? `${main} The start is hidden until ${clock(until, zone)}.`
      : `${main}${tide ? ' High tide: the beach may be narrow.' : weather(clear)}`,
    // Few people can stand up there: the ground next to it comes first.
    act: roof ? act : 'sure',
  };
}
