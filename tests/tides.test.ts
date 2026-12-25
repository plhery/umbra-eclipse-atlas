import { describe, expect, it } from 'vitest';
import { loadTides } from '../src/tides';

describe('the sea when the Sun goes', () => {
  it('is in at Las Grutas in February, on the beach and nowhere else', async () => {
    const tide = await loadTides('2027-02-06');
    for (const [lat, lon] of [
      // Bajada los Acantilados, Los Tamariscos, Playa Orengo.
      [-40.80554, -65.07611],
      [-40.72608, -64.93893],
      [-40.82666, -64.7076],
    ])
      expect(tide(lat, lon)).toBe(true);
    // A square in the middle of town, then Mar del Plata, Busua and Assinie, where it is halfway.
    for (const [lat, lon] of [
      [-40.79601, -65.07995],
      [-38.0055, -57.5426],
      [4.8075, -1.9385],
      [5.1304, -3.2797],
    ])
      expect(tide(lat, lon)).toBe(false);
  });
  it('is out, or hardly moves, along the path of August', async () => {
    const tide = await loadTides('2027-08-02');
    // Cádiz, Marbella.
    expect(tide(36.5236, -6.2862)).toBe(false);
    expect(tide(36.5073, -4.8857)).toBe(false);
  });
});
