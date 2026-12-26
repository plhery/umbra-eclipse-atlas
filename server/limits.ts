// What keeps a crowd, or a robot, from hurting the machine this runs on.
import { readdir, stat, unlink } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';

/**
 * So many things at a time, the others wait in line. Whoever got the least so far goes first, so that one visitor's
 * nine squares do not hold up the first one of somebody else. Too long a line is refused.
 */
export function line(atOnce: number, longest: number) {
  let busy = 0;
  const waiting: { who: string; go: () => void }[] = [];
  /** How many turns each visitor has had, and how many of theirs are still around. */
  const had = new Map<string, { turns: number; left: number }>();
  return async function turn<T>(who: string, work: () => Promise<T>) {
    if (waiting.length >= longest) throw new Busy();
    const mine = had.get(who) ?? { turns: 0, left: 0 };
    had.set(who, mine);
    mine.left++;
    if (busy >= atOnce) await new Promise<void>((go) => waiting.push({ who, go }));
    else busy++;
    mine.turns++;
    try {
      return await work();
    } finally {
      if (!--mine.left) had.delete(who);
      // The next one takes over the seat, so nobody slips in between.
      let next = 0;
      waiting.forEach((w, i) => {
        if (had.get(w.who)!.turns < had.get(waiting[next].who)!.turns) next = i;
      });
      if (waiting.length) waiting.splice(next, 1)[0].go();
      else busy--;
    }
  };
}
export class Busy extends Error {}

/**
 * Keeps what may be wanted again, of all kinds together, under so many bytes: what nobody asked for the longest goes
 * first. By weight and not by number, for one piece of map is a hundred times another. Whoever asks for something that
 * is still on its way waits for the same one.
 */
export function shelf(most: number) {
  type Thing = { it: Promise<unknown>; bytes: number };
  const kept = new Map<string, Thing>();
  let all = 0;
  const drop = (name: string) => {
    all -= kept.get(name)?.bytes ?? 0;
    kept.delete(name);
  };
  const keep =
    <T>(kind: string, make: (key: string) => Promise<T>, weigh: (it: T) => number) =>
    (key: string) => {
      const name = `${kind} ${key}`;
      const had = kept.get(name);
      if (had) {
        kept.delete(name);
        kept.set(name, had);
        return had.it as Promise<T>;
      }
      const it = make(key);
      const thing: Thing = { it, bytes: 0 };
      kept.set(name, thing);
      it.then(
        (made) => {
          // Nothing weighs nothing: its name and its place count too.
          thing.bytes = weigh(made) + 500;
          all += thing.bytes;
          for (const [old, { bytes }] of kept) {
            if (all <= most) break;
            if (bytes) drop(old);
          }
        },
        () => drop(name),
      );
      return it;
    };
  return Object.assign(keep, { weight: () => all });
}

/** Everybody may do a lot at once, then so much per second. */
export function allowance(most: number, perSecond: number, now = Date.now) {
  const left = new Map<string, { n: number; at: number }>();
  return (who: string) => {
    const t = now();
    const had = left.get(who) ?? { n: most, at: t };
    const n = Math.min(most, had.n + ((t - had.at) / 1000) * perSecond);
    left.delete(who);
    left.set(who, { n: n < 1 ? n : n - 1, at: t });
    if (left.size > 5000) left.delete(left.keys().next().value!);
    return n >= 1;
  };
}
/** Behind Cloudflare everybody comes from the same address, and it says who it really is. */
export const visitor = (req: IncomingMessage) =>
  String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? '');

/** Keeps a folder under so many bytes: what was made first goes first. */
export async function trim(folder: string, most: number) {
  const files: { path: string; size: number; at: number }[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, e.name);
      if (e.isDirectory()) await walk(path);
      else {
        const s = await stat(path).catch(() => null);
        if (s) files.push({ path, size: s.blocks * 512, at: s.mtimeMs });
      }
    }
  };
  await walk(folder);
  let all = files.reduce((sum, f) => sum + f.size, 0);
  if (all <= most) return all;
  files.sort((a, b) => a.at - b.at);
  for (const f of files) {
    if (all <= most * 0.9) break;
    await unlink(f.path).catch(() => {});
    all -= f.size;
  }
  return all;
}
