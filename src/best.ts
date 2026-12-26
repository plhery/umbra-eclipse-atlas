// What the search shows, and in which order.
import { L } from './lang';
import { fold } from './places';

type Found = { name: string; town?: { name: string }; gets: string; dark: boolean };

/**
 * The very town that was typed, then the ones it gets dark in, and none from the other side of the world, unless it is
 * the one that was typed: whoever asks for New York is not after a New York Pizza in Spain.
 */
export function best<T extends Found>(hits: T[], words: string): T[] {
  const typed = (h: T) => !!h.town && [h.name, h.town.name].some((n) => fold(n) === fold(words));
  const some = hits.filter((h) => h.gets !== L.none);
  const only = some.some(typed) ? undefined : hits.find(typed);
  const rank = (h: T) => 2 * +typed(h) + +h.dark;
  return (some.length ? hits.filter((h) => h === only || some.includes(h)) : hits)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 8);
}
