import { BufferAttribute, BufferGeometry } from 'three';

export interface PillowForm {
  /** Radius of the footprint corners, seen from the front. */
  corner: number;
  /** Radius of the rounded front edge. */
  edge: number;
  /** Extra height at the centre of the front face. */
  dome: number;
}

export interface PillowShape extends PillowForm {
  width: number;
  height: number;
  depth: number;
  /** A second, squarer and flatter form, stored as morph target 0. */
  crisp?: PillowForm;
  cornerSteps: number;
  edgeSteps: number;
}

/**
 * A soft rounded slab sitting on z = 0 with its face toward +z. No back face, since nothing
 * ever looks from behind. UVs are in world units, unwrapped down the sides.
 */
export function pillow(shape: PillowShape): BufferGeometry {
  const { width, height, depth, cornerSteps, edgeSteps, crisp } = shape;
  const half = Math.min(width, height) / 2;
  const perRing = 4 * (cornerSteps + 1);
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ] as const;
  // The bottom ring, the rounded edge, then a flat lip and a shoulder ring inside it.
  const ringCount = edgeSteps + 4;
  const indices: number[] = [];
  for (let r = 0; r < ringCount - 1; r++) {
    for (let j = 0; j < perRing; j++) {
      const a = r * perRing + j;
      const b = r * perRing + ((j + 1) % perRing);
      indices.push(a, b, b + perRing, a, b + perRing, a + perRing);
    }
  }
  const centre = ringCount * perRing;
  const last = centre - perRing;
  for (let j = 0; j < perRing; j++) {
    indices.push(last + j, last + ((j + 1) % perRing), centre);
  }

  function build({ corner, edge, dome }: PillowForm): BufferGeometry {
    const face = half - edge;
    // How steeply the dome rises where it leaves the rounded edge.
    const slope = (3 * dome) / face;
    // Each ring is the footprint pulled in by `inset` at height `z`. `out` and `up` are the
    // two parts of its normal. Normals are exact here, because averaging them over these
    // long thin triangles would leave creases across flat faces.
    const rings = [{ inset: edge * 0.15, z: 0, out: 1, up: 0 }];
    for (let i = 0; i <= edgeSteps; i++) {
      const angle = (i / edgeSteps) * (Math.PI / 2);
      const up = Math.sin(angle);
      rings.push({
        inset: edge * (1 - Math.cos(angle)),
        z: depth - edge + edge * up,
        out: Math.cos(angle) + slope * up,
        up,
      });
    }
    for (const f of [0.3, 0.65]) {
      const z = depth + dome * (1 - (1 - f) ** 3);
      rings.push({ inset: edge + face * f, z, out: slope * (1 - f) ** 2, up: 1 });
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (const { inset, z, out, up } of rings) {
      // Shrinks with the face, so the inner rings never fold over themselves.
      const radius = (half - inset) * (corner / half);
      const scale = 1 / Math.hypot(out, up);
      corners.forEach(([sx, sy], quadrant) => {
        for (let step = 0; step <= cornerSteps; step++) {
          const angle = (quadrant + step / cornerSteps) * (Math.PI / 2);
          const nx = Math.cos(angle);
          const ny = Math.sin(angle);
          const x = sx * (width / 2 - inset - radius) + nx * radius;
          const y = sy * (height / 2 - inset - radius) + ny * radius;
          const drop = Math.max(0, depth - z);
          positions.push(x, y, z);
          normals.push(nx * out * scale, ny * out * scale, up * scale);
          uvs.push(x + nx * drop, y + ny * drop);
        }
      });
    }
    positions.push(0, 0, depth + dome);
    normals.push(0, 0, 1);
    uvs.push(0, 0);

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    return geometry;
  }

  const geometry = build(shape);
  if (crisp) {
    const squared = build(crisp);
    for (const name of ['position', 'normal'] as const) {
      const from = geometry.getAttribute(name).array;
      const delta = Float32Array.from(squared.getAttribute(name).array, (v, i) => v - from[i]!);
      geometry.morphAttributes[name] = [new BufferAttribute(delta, 3)];
    }
    geometry.morphTargetsRelative = true;
    squared.dispose();
  }
  return geometry;
}
