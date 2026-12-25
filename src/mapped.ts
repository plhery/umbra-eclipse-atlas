import { ECLIPSES, pathMargin, type Eclipse } from './eclipse.ts';

/**
 * The eclipses we have a map of our own for, every house and tree along the path: one note each in data/copies/.
 * For the others we know the towns, the hills, the Sun and the weather, and say that we know no more.
 */
export const MAPPED = ['2027-02-06', '2027-08-02'];
export const mapped = ({ date }: Eclipse) => MAPPED.includes(date);
/** Whether houses and trees are known here. Paths cross: it may be thanks to another eclipse. */
export const housesAt = (lat: number, lon: number, past = 0) =>
  ECLIPSES.some((e) => mapped(e) && pathMargin(e, lat, lon) > -past);
