import { again } from './again';
import { localEclipse, type Coming } from './eclipse';
import { km } from './geo';
import { code } from './lang';
import { mapped } from './mapped';
import type { Place, Said } from './places';

export const KINDS = [
  'town',
  'beach',
  'view',
  'hill',
  'cape',
  'camp',
  'park',
  'square',
  'tower',
  'sight',
] as const;
export type Kind = (typeof KINDS)[number];
export type PackedStand = [kind: number, name: string, lat: number, lon: number];
/** One place to stand, checked beforehand: nothing between it and the Sun. */
export type Stand = { kind: Kind; name: string; lat: number; lon: number; dark: number; far: number };

const FILES = import.meta.glob<{ default: Record<string, PackedStand[]> }>('./data/stands/*.json');

const SAID = import.meta.glob<{ default: Said }>('./data/said/*.json');

/** Without the houses around them nobody could see for themselves why a place is good. */
async function load(eclipse: Coming): Promise<Record<string, PackedStand[]>> {
  if (!mapped(eclipse)) return {};
  const ask = FILES[`./data/stands/${eclipse.date}.json`];
  const [file, other] = await Promise.all([
    ask && again(ask),
    SAID[`./data/said/${code}.json`]?.().catch(() => null),
  ]);
  const said = other?.default.stands;
  if (!file || !said) return file?.default ?? {};
  return Object.fromEntries(
    Object.entries(file.default).map(([town, all]) => [
      town,
      all.map(([kind, name, lat, lon]) => [kind, said[name] ?? name, lat, lon]),
    ]),
  );
}

/** The nearest place to stand from anywhere, if there is one within a short drive. */
export async function standNear(eclipse: Coming, lat: number, lon: number) {
  let best: { name: string; lat: number; lon: number; far: number } | null = null;
  for (const [, name, la, lo] of Object.values(await load(eclipse)).flat()) {
    const far = km(lat, lon, la, lo);
    if (far < (best?.far ?? 25)) best = { name, lat: la, lon: lo, far };
  }
  return best;
}

/** Whether this is among old stones: beside a temple, a castle, a ruin. */
export const ancient = async (eclipse: Coming, lat: number, lon: number) =>
  Object.values(await load(eclipse))
    .flat()
    .some(([kind, , la, lo]) => KINDS[kind] === 'sight' && km(lat, lon, la, lo) < 0.25);

/** Every checked place of one kind, by the town it is near. */
export async function standsOf(eclipse: Coming, kind: Kind) {
  return Object.entries(await load(eclipse)).flatMap(([town, all]) =>
    all
      .filter(([k]) => KINDS[k] === kind)
      .map(([, name, lat, lon]) => ({
        town: +town,
        name,
        lat,
        lon,
        dark: localEclipse(eclipse, lat, lon).dark,
      })),
  );
}

/** Places to stand around one suggested town, the best first. Empty when nobody checked any. */
export async function standsAround(eclipse: Coming, town: Place): Promise<Stand[]> {
  const all = (await load(eclipse))[town.id] ?? [];
  return all.map(([kind, name, lat, lon]) => ({
    kind: KINDS[kind],
    name,
    lat,
    lon,
    dark: localEclipse(eclipse, lat, lon).dark,
    far: km(town.lat, town.lon, lat, lon),
  }));
}
