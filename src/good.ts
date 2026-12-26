import { localEclipse, pathMargin, type Coming } from './eclipse';
import { km } from './geo';
import { NEAR } from './path';
import type { Atlas, Place } from './places';
import type { Skies } from './skies';

/** A town worth the trip: how long it goes dark there, and how often that hour is clear, in days out of 20. */
export type Good = { place: Place; far: number; dark: number; clear: number | null };

/**
 * Where most governments tell people not to go. Never suggested to anyone from elsewhere; still on the map.
 */
const AWAY = new Set('AF BF BY CF HT IQ IR KP LY ML MM NE RU SD SO SS SY UA YE'.split(' '));
/** One travels between these without a border. */
const SCHENGEN = new Set(
  'AT BE BG CH CZ DE DK EE ES FI FR GR HR HU IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' '),
);
const easy = (a: string, b: string) => a === b || (SCHENGEN.has(a) && SCHENGEN.has(b));
/** Longer than this hardly makes a trip better. */
const PLENTY = 150;

const see = (
  eclipse: Coming,
  place: Place,
  skies: Skies | null,
  from: { lat: number; lon: number },
): Good => ({
  place,
  far: km(from.lat, from.lon, place.lat, place.lon),
  dark: localEclipse(eclipse, place.lat, place.lon).dark,
  clear: skies?.clear(place.lat, place.lon) ?? null,
});
/** How good it is there, whatever the way: long enough, and most likely clear. */
const worth = ({ dark, clear }: Good) =>
  (0.35 + 0.65 * Math.min(1, dark / PLENTY)) * (0.25 + (0.75 * (clear ?? 10)) / 20);

/** From a place where it does not go dark, the one town to go to: near, but not the first village inside the edge. */
export function wayOut(
  eclipse: Coming,
  atlas: Atlas,
  skies: Skies | null,
  from: { lat: number; lon: number },
): Good | null {
  const home = atlas.nearest(from.lat, from.lon).place.country;
  const least = Math.min(60, eclipse.longest * 0.3);
  const near = atlas
    .around(from.lat, from.lon, 3)
    .filter((p) => (p.country === home || !AWAY.has(p.country)) && pathMargin(eclipse, p.lat, p.lon) > 0)
    .map((p) => see(eclipse, p, skies, from))
    .filter((g) => g.dark >= least);
  const suggested = (skies?.picks ?? []).map(([id]) => see(eclipse, atlas.places[id], skies, from));
  const known = new Set(suggested.map((g) => g.place.id));
  const value = (g: Good) =>
    (worth(g) * (easy(g.place.country, home) ? 1.4 : 1) * (known.has(g.place.id) ? 1.3 : 1)) / (g.far + 60);
  let best: Good | null = null;
  for (const g of [...near, ...suggested]) if (!best || value(g) > value(best)) best = g;
  return best;
}

/**
 * A handful of towns for someone with no place yet: the best ones, near ones with many places to sleep first,
 * not all in one spot. Shown the longest dark first, the minutes are what people read, but none from another
 * continent before those around home: the map opens on these.
 */
export function goodTowns(
  eclipse: Coming,
  atlas: Atlas,
  skies: Skies,
  home: { lat: number; lon: number },
  most = 10,
): Good[] {
  const from = atlas.nearest(home.lat, home.lon).place.country;
  const all = skies.picks.map(([id, score, rooms = 0]) => {
    const g = see(eclipse, atlas.places[id], skies, home);
    // Where many people stay there is a bed left, and a reason to go.
    const good = score * (0.4 + 0.2 * Math.log10(rooms + 1));
    return { g, good, value: (good * (easy(g.place.country, from) ? 1.3 : 1)) / (1 + g.far / 3000) };
  });
  all.sort((a, b) => b.value - a.value);
  // Under clouds most days: only if there is nothing better.
  const fair = all.filter(({ g }) => (g.clear ?? 20) >= 6);
  if (fair.length >= 4) all.splice(0, all.length, ...fair);
  // The best of all is worth any way there.
  const top = all.reduce((a, b) => (b.good > a.good ? b : a), all[0]);
  const kept = new Set<Good>(top && [top.g]);
  // Two of each country first, then more of the best.
  for (const share of [2, 4, most])
    for (const { g } of all) {
      const { lat, lon, country } = g.place;
      const same = [...kept].filter((k) => k.place.country === country).length;
      if (kept.size === most || kept.has(g) || same >= share) continue;
      if (![...kept].some((k) => km(k.place.lat, k.place.lon, lat, lon) < 40)) kept.add(g);
    }
  return [...kept].sort((a, b) => +(b.far < NEAR) - +(a.far < NEAR) || b.dark - a.dark);
}
