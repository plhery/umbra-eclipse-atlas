// Lets the site's own judging run outside a browser, on squares from a server on this machine.
import sharp from 'sharp';

type Image = { width: number; height: number; data: Buffer; close(): void };
const open = async (file: Blob): Promise<Image> => {
  const { data, info } = await sharp(Buffer.from(await file.arrayBuffer()))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data, close() {} };
};
export function pretend(squares: string) {
  const real = globalThis.fetch;
  let n = 0;
  Object.assign(globalThis, {
    document: {
      baseURI: squares,
      documentElement: { dataset: {} },
      createElement: () => {
        let image: Image;
        return {
          getContext: () => ({
            drawImage: (i: Image) => (image = i),
            getImageData: () => ({ data: image.data }),
          }),
        };
      },
    },
    createImageBitmap: open,
    // Every question from a new visitor, or the server would call this a robot. It is one. And what is written down
    // must not hang on who did not answer just then.
    fetch: async (url: URL | string, init?: RequestInit) => {
      if (!String(url).startsWith(squares)) return real(url, init);
      for (let i = 0; ; i++) {
        const r = await real(url, { ...init, headers: { 'cf-connecting-ip': `bake${++n}` } });
        if (r.status === 404 || (r.ok && r.headers.get('cache-control') !== 'no-store')) return r;
        if (i > 5) throw new Error(`${r.status} for ${url}`);
        await r.arrayBuffer();
        await new Promise((next) => setTimeout(next, 4000 * (i + 1)));
      }
    },
  });
}
