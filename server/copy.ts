// Our own copy of the map and of its names, one folder per eclipse. data/copy.sh makes them, data/COPY.md says how.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { PMTiles, SharedPromiseCache, type Source } from 'pmtiles';
import { ECLIPSES, pathMargin, type Coming } from '../src/eclipse.ts';
import { housesAt } from '../src/mapped.ts';
import { placeOf } from '../src/tiles.ts';
import { Names } from './names.ts';

/** How far past the edge of the path a copy goes, in kilometres. */
export const PAST = 5;
const EARTH = 6371;
export const THEMES = { buildings: 14, transportation: 14, base: 13 } as const;
export type Theme = keyof typeof THEMES;

/** Open for good: Node stops the whole program when it finds an open file that nobody holds any more. */
const held: Promise<FileHandle>[] = [];
/** A piece of a file on our own disk, the way PMTiles asks for it. */
export function onDisk(path: string): Source {
  const file = open(path);
  file.catch(() => {});
  held.push(file);
  return {
    getKey: () => path,
    async getBytes(offset, length) {
      const data = new Uint8Array(length);
      const { bytesRead } = await (await file).read(data, 0, length, offset);
      return { data: data.buffer.slice(0, bytesRead) };
    },
  };
}

/** Whether some of a tile of the map lies on the path, or within so many kilometres of it. */
export function along(eclipse: Coming, z: number, x: number, y: number, km = PAST) {
  for (let j = 0; j <= 4; j++)
    for (let i = 0; i <= 4; i++) {
      const { lat, lon } = placeOf(x + i / 4, y + j / 4, z);
      if (pathMargin(eclipse, lat, lon) > -km / EARTH) return true;
    }
  return false;
}

type Copy = { eclipse: Coming; tiles: Record<Theme, PMTiles>; names: Names; release: string };
/** Where in the files the tiles are: a page of it is 0.3 MB, and all of them together 45, for each thread. */
const pages = new SharedPromiseCache(60);
const FOLDER = process.env.COPY_DIR ?? join(import.meta.dirname, '../.copy');
export const copies: Copy[] = (existsSync(FOLDER) ? readdirSync(FOLDER) : []).flatMap((date) => {
  const eclipse = ECLIPSES.find((e) => e.date === date);
  const dir = join(FOLDER, date);
  // The note comes last: without it the copy is not finished.
  if (!eclipse || !existsSync(join(dir, 'copy.json'))) return [];
  const { release } = JSON.parse(readFileSync(join(dir, 'copy.json'), 'utf8')) as { release: string };
  const tiles = Object.fromEntries(
    Object.keys(THEMES).map((t) => [t, new PMTiles(onDisk(join(dir, `${t}.pmtiles`)), pages)]),
  ) as Copy['tiles'];
  return [
    {
      eclipse,
      tiles,
      names: new Names(join(dir, existsSync(join(dir, 'search.db')) ? 'search.db' : 'names.db')),
      release,
    },
  ];
});

/** The copy a tile is in. A tile it does not hold is then an empty one. */
export const copyOf = (z: number, x: number, y: number) =>
  copies.find((c) => along(c.eclipse, z, x, y, PAST - 1));
/**
 * For preparing a new path on one's own machine: what no copy holds is then read from Overture's tiles, which are
 * not there for a site to lean on ("Don't use these tiles in production").
 */
export const LIVE = process.env.LIVE_MAP === '1';
/** Buildings and trees matter where it goes dark, and nowhere else. A little further is for the neighbours. */
export const matters = (x: number, y: number) => {
  const { lat, lon } = placeOf(x + 0.5, y + 0.5);
  return LIVE ? ECLIPSES.some((e) => pathMargin(e, lat, lon) > -2 / EARTH) : housesAt(lat, lon, 2 / EARTH);
};
