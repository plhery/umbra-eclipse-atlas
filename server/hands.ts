// Making a square is a lot of counting. Other threads do it, so that the one that answers everybody always has time.
import { Worker } from 'node:worker_threads';

type Made = { made: Buffer; whole: boolean };
type Said = { x: number; y: number; made: Uint8Array; whole: boolean; error?: string };
type Wait = { done: (m: Made) => void; failed: (e: Error) => void };

/** So many hands. One that drops dead is replaced, and only what it was holding is lost. */
export function hands(many: number) {
  const hire = () => {
    const holding = new Map<string, Wait>();
    const worker = new Worker(new URL('./hand.ts', import.meta.url), {
      // Too much for one hand ends that hand, and not the whole site.
      resourceLimits: { maxOldGenerationSizeMb: 300 },
      // Something inside geotiff trips over a thread without any.
      workerData: {},
    });
    worker.on('message', ({ x, y, made, whole, error }: Said) => {
      const wait = holding.get(`${x}/${y}`);
      holding.delete(`${x}/${y}`);
      if (error) wait?.failed(new Error(error));
      else wait?.done({ made: Buffer.from(made.buffer, made.byteOffset, made.length), whole });
    });
    worker.on('error', (e) => console.error('a hand gave up', e));
    const since = Date.now();
    worker.on('exit', () => {
      // Dead on arrival: another one would be too.
      if (Date.now() - since < 3000) throw new Error('no hand can start');
      all[all.indexOf(hand)] = hire();
      for (const { failed } of holding.values()) failed(new Error('a hand gave up'));
    });
    const hand = { holding, worker };
    return hand;
  };
  const all: ReturnType<typeof hire>[] = [];
  for (let n = 0; n < many; n++) all.push(hire());
  /** Neighbours go to the same hand, which still has their trees and houses, unless another has much less to do. */
  return (x: number, y: number) =>
    new Promise<Made>((done, failed) => {
      const usual = all[((x >> 2) + (y >> 2)) % many];
      const free = all.reduce((a, b) => (b.holding.size < a.holding.size ? b : a));
      const { holding, worker } = usual.holding.size > free.holding.size + 2 ? free : usual;
      holding.set(`${x}/${y}`, { done, failed });
      worker.postMessage([x, y]);
    });
}
