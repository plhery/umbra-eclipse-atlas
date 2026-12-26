// The last step of a copy: is everything there, and is it the same as the original? Only then is copy.json written,
// and without that note the server does not touch the folder.
// node data/seal.ts 2027-08-02 <release> <folder with the copy> <folder with the notes of data/fetch.ts>
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Entry, PMTiles, zxyToTileId } from 'pmtiles';
import { onDisk, PAST, THEMES, type Theme } from '../server/copy.ts';
import { Names } from '../server/names.ts';
import { ECLIPSES } from '../src/eclipse.ts';
import { squares } from './squares.ts';

const [date, release, folder, notes] = process.argv.slice(2);
const eclipse = ECLIPSES.find((e) => e.date === date)!;
const BUCKET = `https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${release}/`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function patient<T>(ask: () => Promise<T>) {
  for (let i = 0; ; i++)
    try {
      return await ask();
    } catch (e) {
      if (i > 6) throw e;
      await wait(1500 * (i + 1));
    }
}

/** How long each of these tiles is, by its number: read from the directories, not from the tiles. */
async function lengths(url: string | ReturnType<typeof onDisk>, ids: number[]) {
  const read = (from: number, n: number) =>
    patient(async () => {
      if (typeof url !== 'string') return (await url.getBytes(from, n)).data;
      const r = await fetch(url, { headers: { range: `bytes=${from}-${from + n - 1}` } });
      if (r.status !== 206) throw new Error(`${r.status} for ${url}`);
      return r.arrayBuffer();
    });
  const file = new PMTiles({
    getKey: () => `${url}`,
    getBytes: async (o, n) => ({ data: await read(o, n) }),
  });
  const h = await file.getHeader();
  const cache = (file as unknown as { cache: { getDirectory(...a: unknown[]): Promise<Entry[]> } }).cache;
  const open = (offset: number, length: number) => cache.getDirectory(file.source, offset, length, h);
  const out = new Map<number, number>();
  const walk = async (entries: Entry[], some: number[]) => {
    const under = new Map<Entry, number[]>();
    let i = 0;
    for (const id of some) {
      while (i + 1 < entries.length && entries[i + 1].tileId <= id) i++;
      const e = entries[i];
      if (!e || e.tileId > id) continue;
      if (e.runLength) id < e.tileId + e.runLength && out.set(id, e.length);
      else if (under.has(e)) under.get(e)!.push(id);
      else under.set(e, [id]);
    }
    const all = [...under];
    for (let j = 0; j < all.length; j += 3)
      await Promise.all(
        all
          .slice(j, j + 3)
          .map(async ([e, mine]) => walk(await open(h.leafDirectoryOffset + e.offset, e.length), mine)),
      );
  };
  await walk(await open(h.rootDirectoryOffset, h.rootDirectoryLength), ids);
  return { out, file, tiles: h.numAddressedTiles };
}
async function sum(path: string) {
  const sha256 = createHash('sha256');
  for await (const part of createReadStream(path)) sha256.update(part);
  return { bytes: statSync(path).size, sha256: sha256.digest('hex') };
}

const wrong: string[] = [];
const files: Record<string, unknown> = {};
for (const [theme, zoom] of Object.entries(THEMES) as [Theme, number][]) {
  const tiles = squares(eclipse, zoom, PAST - 1).map(([x, y]) => ({ x, y, id: zxyToTileId(zoom, x, y) }));
  tiles.sort((a, b) => a.id - b.id);
  const ids = tiles.map((t) => t.id);
  const [theirs, ours] = [
    await lengths(`${BUCKET}${theme}.pmtiles`, ids),
    await lengths(onDisk(join(folder, `${theme}.pmtiles`)), ids),
  ];
  const off = ids.filter((id) => theirs.out.get(id) !== ours.out.get(id));
  // A few hundred of them, byte for byte.
  const some = tiles.filter(({ id }) => theirs.out.has(id));
  let same = 0;
  for (let k = 0; k < 200; k++) {
    const { x, y } = some[Math.floor(((k + 0.5) / 200) * some.length)];
    const [a, b] = await Promise.all(
      [theirs, ours].map(({ file }) => patient(() => file.getZxy(zoom, x, y))),
    );
    if (a && b && Buffer.from(a.data).equals(Buffer.from(b.data))) same++;
  }
  if (off.length || same < 200)
    wrong.push(`${theme}: ${off.length} tiles missing or different, ${same} of 200 the same`);
  files[theme] = {
    zoom,
    asked: ids.length,
    there: theirs.out.size,
    inFile: ours.tiles,
    different: off.length,
    ...(await sum(join(folder, `${theme}.pmtiles`))),
  };
  console.log(theme, JSON.stringify(files[theme]));
}
const names = new Names(join(folder, 'search.db'));
if (!names.find('hotel', { lat: eclipse.top[0], lon: eclipse.top[1] }).length)
  wrong.push('names: no hotel at all');
files.names = await sum(join(folder, 'search.db'));
console.log('names', JSON.stringify(files.names));
if (wrong.length) throw new Error(wrong.join('\n'));
const from = readdirSync(notes)
  .filter((f) => f.endsWith('.jsonl.zst.json'))
  .map((f) => JSON.parse(readFileSync(join(notes, f), 'utf8')));
const note = {
  eclipse: date,
  release,
  made: new Date().toISOString(),
  kilometresPastThePath: PAST,
  licence: 'ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/',
  credit: '© OpenStreetMap contributors, Overture Maps Foundation',
  map: BUCKET,
  names: from,
  files,
};
writeFileSync(join(folder, 'copy.json'), `${JSON.stringify(note, null, 2)}\n`);
console.log('whole');
