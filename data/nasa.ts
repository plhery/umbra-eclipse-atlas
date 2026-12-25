/**
 * Saves a few lines of NASA's own path tables, for tests/official.test.ts to compare ours with.
 * Usage: node data/nasa.ts. Eclipse predictions by Fred Espenak, NASA's GSFC: free to reproduce with that credit.
 */
import { writeFileSync } from 'node:fs';

const TABLES = [
  '2027Aug02T',
  '2028Jan26A',
  '2028Jul22T',
  '2030Jun01A',
  '2030Nov25T',
  '2034Mar20T',
  '2045Aug12T',
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const all: Record<string, unknown> = {};
for (const name of TABLES) {
  const month = String(MONTHS.indexOf(name.slice(4, 7)) + 1).padStart(2, '0');
  const date = `${name.slice(0, 4)}-${month}-${name.slice(7, 9)}`;
  const reply = await fetch(`https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE${name}path.html`);
  if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
  const text = (await reply.text()).replace(/<[^>]*>/g, '').replaceAll('&Delta;', 'Delta ');
  const deltaT = Number(/Delta T\s*=\s*([\d.]+)/.exec(text)![1]);
  const degrees = ([, d, m, side]: RegExpMatchArray) =>
    +((+d + +m / 60) * (side === 'S' || side === 'W' ? -1 : 1)).toFixed(5);
  // Time, northern edge, southern edge, middle, size, the Sun's height and side, width, how long.
  const rows = [
    ...text.matchAll(/^ *(\d\d:\d\d) +(.+?) +[\d.]{5} +(\d+) +\d+ +\d+ +(\d\d)m([\d.]+)s/gm),
  ].flatMap((r) => {
    const at = [...r[2].matchAll(/(\d+) (\d+\.\d)([NSEW])/g)].map(degrees);
    return at.length === 6 ? [[r[1], ...at, +r[3], +(+r[4] * 60 + +r[5]).toFixed(1)]] : [];
  });
  all[date] = { deltaT, rows: rows.filter((_, i) => i % 6 === 3) };
  console.log(date, rows.length);
  await new Promise((r) => setTimeout(r, 1500));
}
writeFileSync(new URL('../tests/nasa.json', import.meta.url), JSON.stringify(all) + '\n');
