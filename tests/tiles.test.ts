import { expect, it } from 'vitest';
import {
  highest,
  inSpain,
  packTree,
  packWall,
  placeOf,
  squareAt,
  treeHeight,
  wallHeight,
} from '../src/tiles';

it('keeps heights in one byte', () => {
  for (const m of [0, 2.4, 5.5, 18, 35.9, 36]) expect(wallHeight(packWall(m))).toBeCloseTo(m, 0);
  for (const m of [37, 60, 101, 250, 480]) expect(Math.abs(wallHeight(packWall(m)) - m)).toBeLessThan(6);
  // Taller than anything ever built is still just the tallest.
  expect(packWall(900)).toBe(255);
  expect(treeHeight(packTree(12.4))).toBeCloseTo(12.4, 1);
  let last = -1;
  for (let m = 0; m < 480; m += 0.5) {
    expect(packWall(m)).toBeGreaterThanOrEqual(last);
    last = packWall(m);
  }
});
it('goes from a place to a square and back', () => {
  for (const [lat, lon] of [
    [36.42, -5.15],
    [-45.03, 168.66],
    [64.1, -21.9],
  ]) {
    const { x, y } = squareAt(lat, lon);
    expect(placeOf(x, y).lat).toBeCloseTo(lat, 8);
    expect(placeOf(x, y).lon).toBeCloseTo(lon, 8);
  }
});
it('knows whose photo it is', () => {
  for (const [lat, lon] of [
    [36.42, -5.15],
    [41.39, 2.17],
    [35.89, -5.32],
    [39.57, 2.65],
    [28.1, -15.4],
    [43.32, -1.98],
  ])
    expect(inSpain(lat, lon)).toBe(true);
  for (const [lat, lon] of [
    [35.77, -5.8],
    [38.72, -9.14],
    [43.3, 0.37],
    [42.7, 2.9],
    [36.75, 5.06],
  ])
    expect(inSpain(lat, lon)).toBe(false);
});

it('allows for towers on the Arabian Peninsula, and there only', () => {
  // Mecca, Jeddah, Yanbu, Aden; then Marsa Alam, Port Sudan, Luxor, Tangier.
  for (const [lat, lon] of [
    [21.42, 39.83],
    [21.54, 39.17],
    [24.09, 38.06],
    [12.8, 45.03],
  ])
    expect(highest(lat, lon)).toBe(60);
  for (const [lat, lon] of [
    [25.07, 34.88],
    [19.62, 37.22],
    [25.69, 32.64],
    [35.78, -5.81],
  ])
    expect(highest(lat, lon)).toBe(25);
});
