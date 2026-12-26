// Keeps, of whole countries of names, only the lines along one path: node data/narrow.ts 2027-08-02 <out.jsonl.zst> <dump.jsonl.zst>…
// data/names.ts reads the result as it reads the dumps, so another language needs no second download.
import { createReadStream, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { createZstdCompress, createZstdDecompress } from 'node:zlib';
import { ECLIPSES, pathMargin } from '../src/eclipse.ts';

/** As wide as data/names.ts looks. */
const WIDE = 100;
const [date, out, ...dumps] = process.argv.slice(2);
const eclipse = ECLIPSES.find((e) => e.date === date)!;
const near = (lat: number, lon: number) => pathMargin(eclipse, lat, lon) > -WIDE / 6371;

const pack = createZstdCompress();
const file = pack.pipe(createWriteStream(out));
let [read, kept] = [0, 0];
for (const dump of dumps) {
  const lines = createInterface({
    input: createReadStream(dump).pipe(createZstdDecompress()),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    read++;
    const all = line.matchAll(/"centroid":\[(-?[\d.eE-]+),(-?[\d.eE-]+)\]/g);
    if (![...all].some(([, lon, lat]) => near(+lat, +lon))) continue;
    kept++;
    if (!pack.write(`${line}\n`)) await once(pack, 'drain');
  }
  console.log(dump, `${read} lines, ${kept} kept`);
}
pack.end();
await finished(file);
