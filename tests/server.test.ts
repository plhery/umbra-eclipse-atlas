import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { allowance, Busy, line, shelf, trim } from '../server/limits';

it('does so many things at a time and refuses a line that is too long', async () => {
  const turn = line(2, 3);
  let [now, most] = [0, 0];
  const work = async () => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 5));
    now--;
  };
  const all = await Promise.allSettled(Array.from({ length: 7 }, () => turn('me', work)));
  expect(most).toBe(2);
  expect(all.filter((r) => r.status === 'rejected' && r.reason instanceof Busy)).toHaveLength(2);
  // And goes on after somebody failed.
  await expect(turn('me', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
  await turn('me', work);
  expect(most).toBe(2);
});
it('does not let one crowd hold up somebody else', async () => {
  const turn = line(1, 50);
  const order: string[] = [];
  const ask = (who: string) => turn(who, async () => void order.push(who));
  await Promise.all([...Array.from({ length: 9 }, () => ask('a')), ask('b'), ask('c'), ask('b')]);
  expect(order.slice(0, 5).sort()).toEqual(['a', 'a', 'b', 'b', 'c']);
});
it('gives everybody their share, and lets it grow back', () => {
  let t = 0;
  const may = allowance(3, 0.5, () => t);
  expect([may('a'), may('a'), may('a'), may('a'), may('b')]).toEqual([true, true, true, false, true]);
  t = 2100;
  expect([may('a'), may('a')]).toEqual([true, false]);
});
it('keeps what it has at hand under a weight, whatever kind it is', async () => {
  const keep = shelf(10000);
  let made: string[] = [];
  const kind = (name: string, bytes: number) =>
    keep(
      name,
      async (key) => {
        made.push(name + key);
        return bytes;
      },
      (b) => b,
    );
  const [small, big] = [kind('small', 1000), kind('big', 5000)];
  // Asked for twice, made once, also while it is still on its way.
  await Promise.all([small('1'), small('1'), small('2')]);
  await small('1');
  expect(made).toEqual(['small1', 'small2']);
  expect(keep.weight()).toBe(3000);
  // The one nobody asked for the longest makes room, and no more than that.
  await big('1');
  await small('3');
  await small('1');
  made = [];
  expect(keep.weight()).toBe(10000);
  await big('2');
  expect(keep.weight()).toBeLessThanOrEqual(10000);
  await small('1');
  await small('3');
  expect(made).toEqual(['big2']);
  // Many at once, and things bigger than the whole of it: still under the weight in the end.
  await Promise.all(Array.from({ length: 200 }, (_, i) => (i % 9 ? small : big)(`many ${i}`)));
  await kind('huge', 50000)('1');
  expect(keep.weight()).toBeLessThanOrEqual(10000);
});
it('forgets what failed, and what is empty counts too', async () => {
  const keep = shelf(10000);
  let times = 0;
  const once = keep(
    'once',
    async () => {
      if (!times++) throw new Error('no');
      return null;
    },
    () => 0,
  );
  await expect(once('a')).rejects.toThrow('no');
  expect(await once('a')).toBe(null);
  expect(times).toBe(2);
  for (let i = 0; i < 100; i++) await once(`${i}`);
  expect(keep.weight()).toBe(10000);
});
it('throws the oldest away when the folder is full', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'trim-'));
  await mkdir(join(dir, 'a'));
  for (let i = 0; i < 5; i++) {
    await writeFile(join(dir, 'a', `${i}`), new Uint8Array(40960));
    await utimes(join(dir, 'a', `${i}`), i, i);
  }
  expect(await trim(dir, 1e6)).toBe(5 * 40960);
  expect(await readdir(join(dir, 'a'))).toHaveLength(5);
  await trim(dir, 3 * 40960);
  expect(await readdir(join(dir, 'a'))).toEqual(['3', '4']);
  await rm(dir, { recursive: true });
});
