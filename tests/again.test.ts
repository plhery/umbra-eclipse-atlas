import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { again } from '../src/again';

const line = new EventTarget();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('addEventListener', line.addEventListener.bind(line));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const failing = (times: number) => {
  const ask = vi.fn(async () => {
    if (ask.mock.calls.length <= times) throw new Error('lost');
    return 'here';
  });
  return ask;
};

it('asks again after a second, then two, and gives up after the third time', async () => {
  const ask = failing(2);
  const got = again(ask);
  await vi.advanceTimersByTimeAsync(999);
  expect(ask).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2001);
  expect(await got).toBe('here');
  const never = expect(again(failing(9))).rejects.toThrow('lost');
  await vi.advanceTimersByTimeAsync(3000);
  await never;
});

it('waits no longer once the line is back', async () => {
  const ask = failing(1);
  const got = again(ask);
  await vi.advanceTimersByTimeAsync(10);
  line.dispatchEvent(new Event('online'));
  expect(await got).toBe('here');
});
