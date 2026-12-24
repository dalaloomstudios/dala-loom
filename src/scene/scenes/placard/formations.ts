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

export interface Formation {
  /** Degrees the placard is turned while this formation is held. */
  yaw: number;
  pitch: number;
  /** Returns one tile per dark module, in no particular order. */
  layout(grid: Grid): Tile[];
}

const PINE = new Color('#0e3f30');
const GREEN = new Color('#1a5c44');
const SAGE = new Color('#6f9581');
export const LIME = new Color('#c4e22a');

export function parseGrid(bits: string): Grid {
  const size = Math.sqrt(bits.length);
  if (!size || !Number.isInteger(size)) throw new Error('The placard needs a square data-matrix.');
  const dark: Grid['dark'] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') dark.push({ col: i % size, row: Math.floor(i / size) });
  }
  return { size, dark };
}

const scan: Formation = {
  yaw: -12,
  pitch: -6,
  layout({ size, dark }) {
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
  },
};

const CHECK = [
  [-8.5, 0],
  [-2.5, -6],
  [8.5, 5.5],
] as const;
const CHECK_RADIUS = 2;
/** Half widths of the three stitched frames around the check. */
const FRAMES = [12.9, 14.4, 15.9];

function distanceToCheck(x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < CHECK.length - 1; i++) {
    const [ax, ay] = CHECK[i]!;
    const [bx, by] = CHECK[i + 1]!;
    const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
    const t = Math.min(1, Math.max(0, along));
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

const verify: Formation = {
  yaw: -8,
  pitch: -5,
  layout({ dark }) {
    const next = random(202);
    const tiles: Tile[] = [];
    for (let y = -11; y <= 11; y++) {
      for (let x = -12; x <= 12; x++) {
        if (distanceToCheck(x, y) > CHECK_RADIUS) continue;
        tiles.push({
          x,
          y,
          z: 0,
          width: 0.99,
          height: 0.99,
          depth: 1.15 + next() * 0.25,
          crisp: 0,
          color: LIME.clone().offsetHSL(0, 0, (next() - 0.6) * 0.05),
        });
      }
    }
    const rest = dark.length - tiles.length;
    if (rest < 0) throw new Error('The matrix is too small for the check formation.');
    const total = FRAMES.reduce((sum, half) => sum + half, 0);
    let placed = 0;
    let reached = 0;
    for (const [ring, half] of FRAMES.entries()) {
      reached += half;
      const count = Math.round((rest * reached) / total) - placed;
      placed += count;
      for (let i = 0; i < count; i++) {
        const walk = ((i + 0.5) / count) * 4;
        const side = Math.floor(walk);
        const t = (walk - side) * 2 * half - half;
        const flat = side % 2 === 0;
        tiles.push({
          x: side === 0 ? t : side === 1 ? half : side === 2 ? -t : -half,
          y: side === 0 ? half : side === 1 ? -t : side === 2 ? -half : t,
          z: 0,
          width: flat ? 0.82 : 0.5,
          height: flat ? 0.5 : 0.82,
          depth: 0.3,
          crisp: 0,
          // The frame fades toward the check, so the eye goes to the middle.
          color: SAGE.clone().offsetHSL(0, 0, (FRAMES.length - 1 - ring) * 0.09 + (next() - 0.5) / 20),
        });
      }
    }
    return tiles;
  },
};

const LEDGER_ROWS = 10;
/** The three columns of the ledger: first board x, shortest and longest bar in cells. */
const COLUMNS = [
  { start: -12, min: 5, max: 9, color: PINE },
  { start: -2, min: 4, max: 11, color: GREEN },
  { start: 10, min: 2, max: 6, color: SAGE },
];

const record: Formation = {
  yaw: -14,
  pitch: -7,
  layout({ dark }) {
    const next = random(303);
    // Every row is two modules tall. The marker takes four modules, bars take two per cell.
    const barModules = dark.length - LEDGER_ROWS * 4;
    let cells = Math.ceil(barModules / 2);
    const rows = Array.from({ length: LEDGER_ROWS }, () => COLUMNS.map((column) => column.min));
    cells -= LEDGER_ROWS * COLUMNS.reduce((sum, column) => sum + column.min, 0);
    const room = LEDGER_ROWS * COLUMNS.reduce((sum, column) => sum + column.max - column.min, 0);
    if (cells < 0 || cells > room) throw new Error('The matrix does not fit the ledger formation.');
    while (cells > 0) {
      const row = rows[Math.floor(next() * LEDGER_ROWS)]!;
      const index = Math.floor(next() * COLUMNS.length);
      if (row[index]! >= COLUMNS[index]!.max) continue;
      row[index]! += 1;
      cells -= 1;
    }

    const tiles: Tile[] = [];
    const add = (x: number, y: number, height: number, depth: number, color: Color, crisp = 0.4) =>
      tiles.push({ x, y, z: 0, width: 1, height, depth, crisp, color: color.clone() });
    // One bar end is a single double height module when the count is odd.
    let single = barModules % 2;
    rows.forEach((lengths, r) => {
      const top = 14 - r * 3;
      for (const x of [-15, -14]) for (const y of [top, top - 1]) add(x, y, 0.99, 1.05, LIME, 1);
      COLUMNS.forEach((column, c) => {
        const length = lengths[c]!;
        for (let i = 0; i < length; i++) {
          if (single && i === length - 1) {
            add(column.start + i, top - 0.5, 1.99, 0.6, column.color);
            single = 0;
          } else {
            add(column.start + i, top, 0.99, 0.6, column.color);
            add(column.start + i, top - 1, 0.99, 0.6, column.color);
          }
        }
      });
    });
    return tiles;
  },
};

export const formations: readonly [Formation, ...Formation[]] = [scan, verify, record];

/**
 * Reorders `targets` so that module i travels a short way from `from[i]`. Swapping while it
 * lowers the sum of squared distances also removes almost every crossing path.
 */
function pairUp(from: Tile[], targets: Tile[]): Tile[] {
  const to = [...targets];
  const cost = (a: Tile, b: Tile) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  for (let pass = 0, swapped = true; swapped && pass < 24; pass++) {
    swapped = false;
    for (let i = 0; i < from.length; i++) {
      for (let j = i + 1; j < from.length; j++) {
        const a = from[i]!;
        const b = from[j]!;
        const p = to[i]!;
        const q = to[j]!;
        if (cost(a, q) + cost(b, p) < cost(a, p) + cost(b, q) - 1e-6) {
          to[i] = q;
          to[j] = p;
          swapped = true;
        }
      }
    }
  }
  return to;
}

/**
 * Lays out the given formations so that index i is the same module in each of them. Awaits
 * `pause` before each one, since pairing is slow enough to be worth splitting up.
 */
export async function arrange(
  grid: Grid,
  list: readonly Formation[],
  pause: () => Promise<void>,
): Promise<Tile[][]> {
  const layouts: Tile[][] = [];
  for (const formation of list) {
    await pause();
    const tiles = formation.layout(grid);
    const previous = layouts.at(-1);
    layouts.push(previous ? pairUp(previous, tiles) : tiles);
  }
  return layouts;
}

const STAGGER = 0.4;
const HOLD = 0.08;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Where a segment stands between two formations, with a short rest at both ends. */
export const travel = (t: number) => clamp((t - HOLD) / (1 - 2 * HOLD));

/**
 * Writes module `a` on its way to `b` into `out`. A diagonal wave decides who leaves first,
 * and each block arcs at its own height so that blocks pass over each other.
 */
export function blend(a: Tile, b: Tile, t: number, seed: number, span: number, out: Tile): void {
  const delay = clamp((b.x - b.y) / (2 * span) + 0.5);
  const local = ease(clamp((travel(t) - delay * STAGGER) / (1 - STAGGER)));
  const mix = (from: number, to: number) => from + (to - from) * local;
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  const arc = Math.sin(Math.PI * local) * (0.8 + Math.min(distance, 16) * 0.2 + seed * 2.2);
  out.x = mix(a.x, b.x);
  out.y = mix(a.y, b.y);
  out.z = mix(a.z, b.z) + arc;
  out.width = mix(a.width, b.width);
  out.height = mix(a.height, b.height);
  out.depth = mix(a.depth, b.depth);
  out.crisp = mix(a.crisp, b.crisp);
  out.color.lerpColors(a.color, b.color, local);
}
