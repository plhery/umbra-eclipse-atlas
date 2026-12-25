const FILES = import.meta.glob<{ default: number[][] }>('./data/tides/*.json');

/** Whether the sea takes a good part of the beach there when the Sun goes. Most coasts have no such luck to worry about. */
export type Tides = (lat: number, lon: number) => boolean;
export async function loadTides(date: string): Promise<Tides> {
  const rows = (await FILES[`./data/tides/${date}.json`]?.())?.default ?? [];
  const squares = new Set<string>();
  for (const [row, ...steps] of rows) {
    let column = 0;
    for (const step of steps) squares.add(`${row},${(column += step)}`);
  }
  // On the beach, or just above it.
  return (lat, lon) =>
    squares.size > 0 &&
    [-1, 0, 1].some((i) =>
      [-1, 0, 1].some((j) => squares.has(`${Math.round(lat * 500) + i},${Math.round(lon * 500) + j}`)),
    );
}
