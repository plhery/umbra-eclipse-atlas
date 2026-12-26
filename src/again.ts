/** For a line that hiccups: asks again, each time a little later, and at once when the line is back. */
export async function again<T>(ask: () => Promise<T>, times = 3): Promise<T> {
  for (let n = 1; ; n++)
    try {
      return await ask();
    } catch (e) {
      if (n >= times) throw e;
      await new Promise<void>((go) => {
        setTimeout(go, Math.min(1000 * 2 ** (n - 1), 15000));
        addEventListener('online', () => go(), { once: true });
      });
    }
}
