import { describe, expect, it } from 'vitest';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse';
import { km, turn } from '../src/geo';
import { centreLine, opening, outline, shadow, toTheDark } from '../src/path';
import { loadAtlas } from '../src/places';

const atlas = await loadAtlas();
const inside = (shape: [number, number][], lat: number, lon: number) => {
  let odd = false;
  for (let i = 1; i < shape.length; i++) {
    const [[x1, y1], [x2, y2]] = [shape[i - 1], shape[i]];
    if (y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd;
  }
  return odd;
};

describe.each(ECLIPSES)('$date', (eclipse) => {
  const line = centreLine(eclipse);
  const shape = outline(eclipse, line);
  it('draws the path where it is', () => {
    let [right, wrong] = [0, 0];
    for (const p of atlas.places) {
      const dark = pathMargin(eclipse, p.lat, p.lon) > 0;
      const drawn = [-360, 0, 360].some((by) => inside(shape, p.lat, p.lon + by));
      if (dark && drawn) right++;
      // The very ends, where the Sun rises or sets in the dark, are drawn a little short.
      else if (dark !== drawn && Math.abs(pathMargin(eclipse, p.lat, p.lon)) > 0.0015) wrong++;
    }
    expect(right).toBeGreaterThan(0);
    expect(wrong).toBeLessThanOrEqual(Math.max(2, right * 0.05));
  });
  it('opens on some of the path', () => {
    for (const home of ['Europe/Zurich', 'America/New_York', 'Australia/Sydney', 'Asia/Tokyo']) {
      const [[w, s], [e, n]] = opening(eclipse, line, atlas.fromZone(home), atlas.places, []);
      expect(e - w).toBeLessThan(360);
      expect(line.some((p) => p.lat >= s && p.lat <= n && (((p.lon - w) % 360) + 360) % 360 <= e - w)).toBe(
        true,
      );
    }
  });
  it('has a shadow around the middle of the path', () => {
    const middle = line[line.length >> 1];
    const ring = shadow(eclipse, middle.when)!;
    for (const [lon, lat] of ring) {
      const d = km(middle.lat, middle.lon, lat, turn(lon));
      expect(d).toBeGreaterThan(5);
      expect(d).toBeLessThan(1500);
    }
  });
});

it('finds the nearest dark from outside', () => {
  const eclipse = ECLIPSES.find((e) => e.date === '2027-08-02')!;
  const out = toTheDark(eclipse, centreLine(eclipse), 37.386, -5.992);
  expect(out.far).toBeGreaterThan(50);
  expect(out.far).toBeLessThan(90);
  expect(localEclipse(eclipse, out.lat - 0.02, out.lon).dark).toBeGreaterThan(0);
});
