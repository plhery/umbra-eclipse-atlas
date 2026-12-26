import type { Around } from './around';
import { inSpain, photoTile } from './tiles';

const FINEST = 19;
const COARSE = 15;

/** Photos from planes and satellites, piece by piece, with a coarser one below until the fine one is there. */
export class Photos {
  private kept = new Map<string, ImageBitmap | 'wait' | 'none'>();
  /** Nothing is asked for before this: on a slow line the photo would hold up the answer. */
  wanted = false;
  constructor(private readonly changed: () => void) {}

  private get(z: number, x: number, y: number, spain: boolean) {
    const key = `${spain ? 's' : 'w'}${z}/${x}/${y}`;
    const had = this.kept.get(key);
    if (had) {
      this.kept.delete(key);
      this.kept.set(key, had);
      return had;
    }
    if (!this.wanted) return 'wait';
    this.kept.set(key, 'wait');
    if (this.kept.size > 260) {
      const [old, image] = this.kept.entries().next().value!;
      if (typeof image !== 'string') image.close();
      this.kept.delete(old);
    }
    fetch(photoTile(z, x, y, spain))
      .then(async (r) => {
        const file = await r.blob();
        // Where there is no photo this close, a small grey square comes instead that says so.
        if (!r.ok || (!spain && z > 16 && file.size < 2600)) throw 0;
        const image = await createImageBitmap(file);
        if (this.kept.has(key)) this.kept.set(key, image);
        this.changed();
      })
      .catch(() => {
        if (this.kept.has(key)) this.kept.set(key, 'none');
      });
    return 'wait';
  }

  /** What came in vain is asked for again. */
  again() {
    for (const [key, image] of this.kept) if (image === 'none') this.kept.delete(key);
  }

  /** Draws all that shows. The canvas is already turned, and measured in metres from `x`, `y`. */
  draw(c: CanvasRenderingContext2D, a: Around, x: number, y: number, reach: number, perMetre: number) {
    const { lat, lon } = a.place(x, y);
    const spain = inSpain(lat, lon);
    const fine = Math.min(
      FINEST,
      Math.max(COARSE, Math.ceil(17 + Math.log2((perMetre * a.size * 0.75) / 256))),
    );
    const size = a.corner(fine, 0, 0).size;
    const zero = a.corner(fine, 0, 0);
    const [i0, i1] = [Math.floor((x - reach - zero.x) / size), Math.floor((x + reach - zero.x) / size)];
    const [j0, j1] = [Math.floor((y - reach - zero.y) / size), Math.floor((y + reach - zero.y) / size)];
    const lap = 0.7 / perMetre;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const to = [zero.x + i * size - x, zero.y + j * size - y];
        if (Math.hypot(to[0] + size / 2, to[1] + size / 2) > reach + size * 0.75) continue;
        for (let z = fine; z >= COARSE; z--) {
          const k = 2 ** (fine - z);
          // Not every step in between: the fine one, and a coarse one to have something at once.
          const key = `${spain ? 's' : 'w'}${z}/${Math.floor(i / k)}/${Math.floor(j / k)}`;
          const image =
            z === fine || z === COARSE + 1 || this.kept.has(key)
              ? this.get(z, Math.floor(i / k), Math.floor(j / k), spain)
              : 'wait';
          if (typeof image === 'string') continue;
          const s = image.width / k;
          c.drawImage(image, (i % k) * s, (j % k) * s, s, s, to[0], to[1], size + lap, size + lap);
          break;
        }
      }
  }
}
