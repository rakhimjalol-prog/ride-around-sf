import { T } from './tile';

// Northern SF, in the original city's coordinates. East and south are exclusive.
export const WEST = -17 * T, EAST = 18 * T, NORTH = -28 * T, SOUTH = -T;
export function inArea(x: number, z: number, margin = 0) {
  return x >= WEST + margin && x < EAST - margin && z >= NORTH + margin && z < SOUTH - margin;
}
export function keepTile([i, j]: number[]) {
  return inArea(i * T, j * T);
}
export function insideRoad(pts: Float32Array, margin = 0) {
  for (let k = 0; k < pts.length; k += 2) {
    if (!inArea(pts[k], pts[k + 1], margin)) return false;
  }
  return true;
}
