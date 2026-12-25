import { localEclipse, type Coming } from './eclipse';
import { km } from './geo';
import { mapped } from './mapped';
import type { Place } from './places';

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

/** Without the houses around them nobody could see for themselves why a place is good. */
const load = async (eclipse: Coming) =>
  (mapped(eclipse) && (await FILES[`./data/stands/${eclipse.date}.json`]?.())?.default) || {};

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
