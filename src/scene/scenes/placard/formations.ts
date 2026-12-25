import { Color } from 'three';
import { random } from './textiles';

/** One wool block. x and y are board units from the centre, one unit per QR module. */
export interface Tile {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  /** 0 is a soft round tuft, 1 a squared one that merges with its neighbours. */
  crisp: number;
  color: Color;
}

export interface Grid {
  size: number;
  dark: { col: number; row: number }[];
}

const PINE = new Color('#0e3f30');
const GREEN = new Color('#1a5c44');

export function parseGrid(bits: string): Grid {
  const size = Math.sqrt(bits.length);
  if (!size || !Number.isInteger(size)) throw new Error('The placard needs a square data-matrix.');
  const dark: Grid['dark'] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') dark.push({ col: i % size, row: Math.floor(i / size) });
  }
  return { size, dark };
}

/** One tile per dark module. */
export function layout({ size, dark }: Grid): Tile[] {
  const next = random(101);
  return dark.map(({ col, row }) => {
    // Finder squares stay even, so they read crisply.
    const finder = (col < 7 && (row < 7 || row >= size - 7)) || (col >= size - 7 && row < 7);
    const lift = next();
    const tone = next();
    return {
      x: col - (size - 1) / 2,
      y: (size - 1) / 2 - row,
      z: 0,
      width: finder ? 1.01 : 0.99,
      height: finder ? 1.01 : 0.99,
      depth: finder ? 0.72 : 0.56 + lift * 0.34,
      crisp: finder ? 1 : 0,
      color: PINE.clone().lerp(GREEN, finder ? 0.12 : tone * tone * 0.8),
    };
  });
}
