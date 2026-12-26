import { describe, expect, it, vi } from 'vitest';
import { HOUSE, TREE } from '../src/around';
import { ECLIPSES, localEclipse } from '../src/eclipse';
import { HILL, type Answer, type Thing } from '../src/judge';
import type { Place } from '../src/places';

vi.stubGlobal('navigator', { language: 'en-GB' });
const { always, clock, distance, glasses, lasting, metres, percent, say, wear } =
  await import('../src/words');

type Known = import('../src/words').Known;
const of = (date: string) => ECLIPSES.find((e) => e.date === date)!;
const estepona = localEclipse(of('2027-08-02'), 36.4234, -5.1472);
const free: Answer = { sight: 'clear', thing: null, hill: null, open: true, blind: false, on: 'ground' };
const tell = (answer: Partial<Answer>, known: Known = 'yes', local = estepona, eclipse = of('2027-08-02')) =>
  say(local, eclipse, { ...free, ...answer }, known, 'Europe/Madrid', 70, 18, null);

describe('where we have no map of houses and trees', () => {
  const hill: Thing = { kind: HILL, far: 4000, tall: 300 } as Thing;
  const ring = of('2028-01-26');
  it('never says that you will see it, whatever the hills', () => {
    for (const answer of [{}, { thing: hill }]) {
      const { big, line, act } = tell(answer, 'hills');
      expect(big).toBe('It goes dark here.');
      expect(line).toMatch(/^Dark for about .* No map of houses and trees here yet\.$/);
      expect(act).toBe('sure');
    }
    const { big } = tell({}, 'hills', { ...estepona, kind: 'ring' }, ring);
    expect(big).toBe('You get the ring here.');
  });
  it('does not make up a hill when the Sun is on the horizon', () => {
    const lagos = { ...estepona, kind: 'ring' as const, altitude: 0.2, azimuth: 254 };
    expect(tell({ sight: 'hidden', thing: hill }, 'hills', lagos, ring)).toMatchObject({
      big: 'The Sun is too low here.',
      line: 'It’s right on the horizon, in the west.',
    });
    expect(tell({ sight: 'close', thing: hill }, 'hills', lagos, ring).line).toMatch(
      /^The Sun is right on the horizon, in the west\. Ring for about/,
    );
  });
  it('still knows a hill in the way', () => {
    expect(tell({ sight: 'hidden', thing: hill }, 'hills').big).toBe('A hill is in the way.');
  });
});
it('says so when too many people ask at once', () => {
  expect(tell({}, 'queue')).toMatchObject({ big: 'It’s busy. Hold on…', act: 'wait' });
});

describe('glasses', () => {
  it('come off in full darkness only', () => {
    expect(glasses({ kind: 'total', dark: 59 })).toBe(
      'Keep them on the whole time. It may not go fully dark here.',
    );
    expect(glasses({ kind: 'total', dark: 200 })).toMatch(/^Off only while it’s fully dark/);
    for (const kind of ['ring', 'partial', 'none'] as const) {
      expect(glasses({ kind, dark: 200 })).toMatch(/^Keep them on the whole time/);
      expect(glasses({ kind, dark: 200 })).not.toMatch(/off/i);
    }
  });
  it('never stay out of a total eclipse’s own path, whatever the place', () => {
    for (const e of ECLIPSES)
      for (let lat = -80; lat <= 80; lat += 10)
        for (let lon = -180; lon < 180; lon += 15) {
          const local = localEclipse(e, lat, lon);
          const { kind, dark } = local;
          if (e.kind === 'ring' || !dark) expect(kind).not.toBe('total');
          const off = e.kind === 'total' && dark >= 60;
          expect(/^Off/.test(glasses(local))).toBe(off);
          // The label on the picture, "Get ready" and a shared text all say the same.
          expect(always(local)).toBe(!off);
          if (!off) expect(glasses(local)).toMatch(/^Keep them on the whole time\./);
          if (!off && kind !== 'none') expect(wear(local, local.max)!.text).toMatch(/on all the time$/);
        }
  });
  it('come off for the dark minutes only, and never where the dark is not sure', () => {
    const { max, start, dark } = estepona;
    const off = (when: number, local = estepona) => !!wear(local, when)?.off;
    expect([off(max), off(start - 1), off(start + 1000), off(start + dark * 1000 - 1000)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(off(max, { ...estepona, dark: 50, start: max - 25e3 })).toBe(false);
    for (const e of ECLIPSES)
      for (let lat = -80; lat <= 80; lat += 10)
        for (let lon = -180; lon < 180; lon += 15) {
          const local = localEclipse(e, lat, lon);
          for (let m = -90; m <= 90; m += 3)
            if (off(local.max + m * 60e3, local)) {
              expect(local.kind).toBe('total');
              expect(Math.abs(m * 60)).toBeLessThan(local.dark);
            }
        }
  });
  it('no answer tells anyone to look up', () => {
    const things = [TREE, HOUSE, HILL].map((kind) => ({ kind, far: 12, tall: 9 }));
    for (const e of [of('2027-08-02'), of('2028-01-26')]) {
      const local = localEclipse(e, 36.4234, -5.1472);
      for (const sight of ['clear', 'close', 'hidden'] as const)
        for (const thing of [null, ...things])
          for (const on of ['ground', 'roof', 'water', 'tree'] as const)
            for (const known of ['yes', 'soon', 'no'] as const)
              for (const blind of [true, false]) {
                const { big, line } = tell({ sight, thing, on, blind }, known, local, e);
                expect(big + line).not.toMatch(/look (up|at)|stare|watch the sun/i);
              }
    }
  });
});

describe('the answer in words', () => {
  it('promises only what is known', () => {
    expect(tell({}).big).toBe('You’ll see it.');
    expect(tell({}).line).toMatch(/from 10:4\d\. Sunny 18 years out of 20\.$/);
    // More clouds than Sun: that goes first.
    const grey = (clear: number) =>
      say(estepona, of('2027-08-02'), free, 'yes', 'Europe/Madrid', 0, clear, null);
    expect(grey(7).big).toBe('Yes, if the clouds let you.');
    expect([1, 0, 20].map((n) => grey(n).line.split('. ')[1])).toEqual([
      'Sunny 1 year out of 20.',
      'Hardly ever sunny.',
      'Sunny nearly every year.',
    ]);
    // The tide takes the place of the clouds, and says nothing where one can't stand and see anyway.
    const beach = (answer: Partial<Answer>) =>
      say(
        estepona,
        of('2027-08-02'),
        { ...free, ...answer },
        'yes',
        'Europe/Madrid',
        0,
        13,
        null,
        null,
        null,
        null,
        true,
      );
    expect(beach({}).line).toMatch(/from 10:4\d\. High tide: the beach may be narrow\.$/);
    expect(beach({ on: 'water' }).line).not.toMatch(/tide/);
    expect(tell({}, 'soon')).toMatchObject({ big: 'Looking…', act: 'wait' });
    for (const said of [
      tell({}, 'no'),
      tell({ blind: true }),
      tell({ sight: 'close', thing: { kind: HOUSE, far: 9, tall: 7, untold: true } }),
    ])
      expect(said.big).toBe('Can’t tell from here.');
    expect(tell({ sight: 'close', thing: { kind: HOUSE, far: 9, tall: 7 } }).big).toBe('Too close to call.');
  });
  it('says what is in the way', () => {
    const by = (kind: number) => tell({ sight: 'hidden', thing: { kind, far: 12, tall: 9 } });
    expect(by(TREE).big).toBe('A tree is in the way.');
    expect(by(HOUSE).line).toBe('9 m tall, 12 m away.');
    expect(by(HILL).line).toBe('12 m away.');
    expect(tell({ on: 'water' }).act).toBe('move');
    const hill = { kind: HILL, far: 1900, tall: 0 };
    const both = tell({ sight: 'hidden', thing: { kind: HOUSE, far: 12, tall: 9 }, hill });
    expect([both.big, both.line]).toEqual([
      'A building is in the way.',
      'And a hill behind it, 1.9 km away.',
    ]);
  });
  it('gives the clear spot first, then what nobody knows', () => {
    const found = (answer: Partial<Answer>) =>
      say(estepona, of('2027-08-02'), { ...free, ...answer }, 'yes', 'Europe/Madrid', 0, 18, null, null, 28);
    const flats = { kind: HOUSE, far: 9, tall: 7, untold: true };
    expect(found({ sight: 'close', thing: flats })).toEqual({
      big: 'Walk 28 m to be sure.',
      line: expect.stringMatching(
        /^The building next door may be taller than it looks\. Dark for about .*, from 10:4\d\.$/,
      ),
      act: 'move',
    });
    // Where the picture already shows it in front of the Sun, that would make no sense.
    expect(found({ sight: 'close', thing: flats, open: false }).line).toContain(
      'next door may hide it here.',
    );
    expect(found({ sight: 'close', thing: { ...flats, far: 31 } }).line).toContain(
      'The building 31 m away may',
    );
    expect(found({ sight: 'close', thing: { kind: TREE, far: 3, tall: 6 } }).line).toMatch(
      /^A tree may hide it here\. Dark/,
    );
    expect(found({ blind: true }).big).toBe('Walk 28 m to be sure.');
    // A plain no stays a no, and a plain yes a yes.
    expect(found({ sight: 'hidden', thing: flats }).big).toBe('A building is in the way.');
    expect(found({}).big).toBe('You’ll see it.');
  });
  it('names the nearest good place when there is no such spot within a walk', () => {
    const park = { name: 'Corniche Park', far: 1.2 };
    const far = (answer: Partial<Answer>) =>
      say(
        estepona,
        of('2027-08-02'),
        { ...free, ...answer },
        'yes',
        'Europe/Madrid',
        0,
        18,
        null,
        null,
        null,
        park,
      );
    expect(far({ sight: 'close', thing: { kind: HOUSE, far: 9, tall: 7, untold: true } })).toEqual({
      big: 'Go 1.2 km to be sure.',
      line: 'To Corniche Park. The building next door may be taller than it looks.',
      act: 'stand',
    });
    expect(far({ sight: 'hidden', thing: { kind: HOUSE, far: 12, tall: 9 } })).toEqual({
      big: 'A building is in the way.',
      line: '9 m tall, 12 m away. You’ll see it at Corniche Park, 1.2 km away.',
      act: 'stand',
    });
    expect(far({}).act).toBe('sure');
  });
  it('sends people down from a roof first', () => {
    expect(tell({ on: 'roof' })).toMatchObject({ big: 'From the roof, yes.', act: 'move' });
  });
  it('is honest outside the path', () => {
    const seville = localEclipse(of('2027-08-02'), 37.386, -5.992);
    expect(tell({}, 'yes', seville)).toMatchObject({ big: 'It won’t go dark here.', act: 'map' });
    expect(tell({}, 'yes', seville).line).toContain('98%');
    const place = { name: 'Cádiz' } as Place;
    const away = say(seville, of('2027-08-02'), free, 'yes', 'Europe/Madrid', 70, null, null, {
      place,
      far: 99,
      dark: 175,
      clear: 17,
    });
    expect(away.line).toBe('98% covered at 10:47, in the east.');
    expect(away.act).toBe('away');
    const lima = localEclipse(of('2027-08-02'), -12, -77);
    expect(tell({}, 'yes', lima).big).toBe('You won’t see it here.');
  });
  it('does not promise the dark on the very edge', () => {
    for (const sight of ['clear', 'close', 'hidden'] as const) {
      const local = { ...estepona, dark: 41 };
      expect(tell({ sight }, 'yes', local)).toMatchObject({ big: 'Right on the edge.', act: 'map' });
    }
  });
  it('never calls a ring dark', () => {
    const e = of('2028-01-26');
    const local = localEclipse(e, 37.386, -5.992);
    expect(local.kind).toBe('ring');
    expect(tell({}, 'yes', local, e).line).toMatch(/^Ring for about/);
  });
});

it('writes numbers people read', () => {
  const [near, late, ring] = ['2027-08-02', '2045-08-12', '2028-01-26'].map(of);
  expect([lasting(278.6, near), lasting(242, near)]).toEqual(['4 min 40', '4 min']);
  expect([lasting(343.4, late), lasting(418.2, ring)]).toEqual(['5 min 40', '7 min']);
  expect(lasting(59.4, near)).toBe('under 1 min');
  // All but a sliver is not all.
  expect([percent(0.9999), percent(0.984), percent(0)]).toEqual(['99%', '98%', '0%']);
  expect([metres(11.4), metres(1200), distance(69.6)]).toEqual(['11 m', '1.2 km', '70 km']);
  expect(clock(Date.parse('2027-08-02T08:46:00Z'), 'Europe/Madrid')).toBe('10:46');
  // Whatever the phone still believes: Morocco has been on GMT since September 2026.
  expect(clock(Date.parse('2027-08-02T08:45:00Z'), 'Africa/Casablanca')).toBe('08:45');
  expect(clock(Date.parse('2033-03-30T18:00:00Z'), 'America/Vancouver')).toBe('11:00');
  expect(clock(Date.parse('2030-06-01T06:00:00Z'), 'Asia/Almaty')).toBe('11:00');
});
