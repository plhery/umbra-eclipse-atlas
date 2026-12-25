// One of the hands of hands.ts: a thread that makes squares.
import { parentPort } from 'node:worker_threads';
import { makeTile, pack } from './tile.ts';

parentPort!.on('message', async ([x, y]: [number, number]) => {
  try {
    const { cells, whole } = await makeTile(x, y);
    parentPort!.postMessage({ x, y, made: await pack(cells), whole });
  } catch (e) {
    parentPort!.postMessage({ x, y, error: String(e) });
  }
});
