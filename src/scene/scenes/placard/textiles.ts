import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';

/** The texture size the feature dimensions below are written for. */
const FULL = 256;
/** Soft shadows carry no detail. */
const SHADOW_SIZE = 128;

/** Seeded, so every visit weaves the same cloth. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Short loose hairs over a flat ground, tileable. Values stay near 0. */
function fibres(size: number, seed: number, count: number, length: number): Float32Array {
  const scale = size / FULL;
  const next = random(seed);
  const field = new Float32Array(size * size);
  for (let i = 0; i < count * scale; i++) {
    let x = next() * size;
    let y = next() * size;
    let angle = next() * Math.PI * 2;
    const curl = ((next() - 0.5) * 0.35) / scale;
    const tone = next() - 0.45;
    const steps = Math.round(length * scale * (0.5 + next()));
    for (let s = 0; s < steps; s++) {
      const col = ((Math.round(x) % size) + size) % size;
      const row = ((Math.round(y) % size) + size) % size;
      const at = row * size + col;
      field[at] = (field[at] ?? 0) * 0.35 + tone * Math.sin((Math.PI * (s + 0.5)) / steps);
      x += Math.cos(angle);
      y += Math.sin(angle);
      angle += curl;
    }
  }
  return field;
}

function texture(size: number, data: Uint8Array, anisotropy: number): DataTexture {
  const map = new DataTexture(data, size, size, RGBAFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}

export interface Cloth {
  color: DataTexture;
  normal: DataTexture;
}

function cloth(
  size: number,
  height: Float32Array,
  shade: Float32Array,
  relief: number,
  anisotropy: number,
): Cloth {
  const color = new Uint8Array(size * size * 4).fill(255);
  const normal = new Uint8Array(size * size * 4).fill(255);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  const byte = (n: number) => Math.round((n * 0.5 + 0.5) * 255);
  // A step between smaller texels spans more of the cloth, so it counts for less.
  const rise = (relief * size) / FULL;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const nx = (at(x - 1, y) - at(x + 1, y)) * rise;
      const ny = (at(x, y - 1) - at(x, y + 1)) * rise;
      // sqrt, not hypot, which is several times slower across a whole texture.
      const inverse = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      normal[i * 4] = byte(nx * inverse);
      normal[i * 4 + 1] = byte(ny * inverse);
      normal[i * 4 + 2] = byte(inverse);
      const value = Math.round(255 * Math.min(1, Math.max(0, shade[i] ?? 1)));
      color[i * 4] = color[i * 4 + 1] = color[i * 4 + 2] = value;
    }
  }
  return { color: texture(size, color, anisotropy), normal: texture(size, normal, anisotropy) };
}

/** Needle punched wool: tight little loops in no order, with stray hairs over them. */
export function loops(size: number, anisotropy: number): Cloth {
  const next = random(7);
  const height = fibres(size, 19, 7000, 12).map((h) => h * 1.1);
  const tone = new Float32Array(size * size);
  const step = (5 * size) / FULL;
  const cells = Math.floor(size / step);
  const pitch = size / cells;
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      const cx = (gx + next()) * pitch;
      const cy = (gy + next()) * pitch;
      const radius = pitch * (0.55 + next() * 0.3);
      const shade = next() - 0.5;
      for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
        for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
          const square = ((x - cx) ** 2 + (y - cy) ** 2) / radius ** 2;
          if (square >= 1) continue;
          const i = ((y + size) % size) * size + ((x + size) % size);
          const bump = Math.sqrt(1 - square);
          if (bump * 0.6 > (height[i] ?? 0)) {
            height[i] = bump * 0.6;
            tone[i] = shade;
          }
        }
      }
    }
  }
  const shade = height.map((h, i) => 0.82 + h * 0.24 + (tone[i] ?? 0) * 0.14);
  return cloth(size, height, shade, 0.9, anisotropy);
}

/** A fine plain weave with a little hair on top. */
export function weave(size: number, threads: number, anisotropy: number): Cloth {
  const pitch = size / threads;
  const next = random(31);
  const warp = Array.from({ length: threads }, () => next() - 0.5);
  const weft = Array.from({ length: threads }, () => next() - 0.5);
  const hairs = fibres(size, 11, 4200, 10);
  const round = (v: number) => Math.sin(Math.PI * (((v + 0.5) / pitch) % 1));
  const height = new Float32Array(size * size);
  const shade = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const col = Math.floor(x / pitch);
      const row = Math.floor(y / pitch);
      const over = (col + row) % 2 === 0;
      const across = round(over ? x : y);
      const along = round(over ? y : x);
      const slub = (over ? warp[col] : weft[row]) ?? 0;
      const thread = Math.sqrt(across) * (0.55 + 0.45 * along);
      height[i] = thread * 0.8 + (hairs[i] ?? 0) * 1.1;
      shade[i] = 0.955 + thread * 0.045 + slub * 0.035 + (hairs[i] ?? 0) * 0.055;
    }
  }
  return cloth(size, height, shade, 0.55, anisotropy);
}

/**
 * Coverage of a soft edged rounded square, for shadows. `inner` and `soft` are fractions of the
 * half width of the texture.
 */
export function softSquare(inner: number, radius: number, soft: number): DataTexture {
  const size = SHADOW_SIZE;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const qx = Math.abs(((x + 0.5) / size) * 2 - 1) - (inner - radius);
      const qy = Math.abs(((y + 0.5) / size) * 2 - 1) - (inner - radius);
      const distance =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      const t = Math.min(1, Math.max(0, (distance + soft) / (2 * soft)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * (1 - t * t * (3 - 2 * t)));
    }
  }
  return texture(size, data, 1);
}
