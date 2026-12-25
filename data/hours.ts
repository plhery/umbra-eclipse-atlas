/** Prints, for each eclipse, the hours (from midnight UTC of its date) when towns on its path are at the best moment. */
import { readFileSync } from 'node:fs';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse.ts';

const towns = readFileSync(new URL('raw/cities15000.txt', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .map((l) => l.split('\t'));
for (const e of ECLIPSES) {
  const seen = new Map<number, number>();
  for (const t of towns)
    if (pathMargin(e, +t[4], +t[5]) > 0) {
      const h = Math.round((localEclipse(e, +t[4], +t[5]).max - Date.parse(e.date)) / 3600e3);
      seen.set(h, (seen.get(h) ?? 0) + 1);
    }
  console.log(
    e.date,
    [...seen.keys()].sort((a, b) => a - b).join(','),
    [...seen.values()].reduce((a, b) => a + b, 0),
  );
}
