import { Color, Group, InstancedMesh, Mesh, MeshPhysicalMaterial, Object3D } from 'three';
import { pillow } from './geometry';
import { weave } from './textiles';

const SLAB_DEPTH = 1.7;
const THREADS = ['#b23a2a', '#d8a13a', '#274b7a'];

export interface Part<T> {
  object: T;
  dispose(): void;
}

/** The woven wool slab, its face at z = 0, with a running stitch near the hem. */
export function cloth(board: number, textureSize: number, anisotropy: number): Part<Group> {
  const linen = weave(textureSize, 26, anisotropy);
  linen.color.repeat.set(1 / 8, 1 / 8);
  linen.normal.repeat.set(1 / 8, 1 / 8);
  const slabGeometry = pillow({
    width: board,
    height: board,
    depth: SLAB_DEPTH,
    corner: 1.5,
    edge: 0.75,
    dome: 0,
    cornerSteps: 8,
    edgeSteps: 6,
  });
  const slabMaterial = new MeshPhysicalMaterial({
    color: '#eef3ee',
    map: linen.color,
    normalMap: linen.normal,
    roughness: 0.96,
    specularIntensity: 0.15,
    sheen: 0.35,
    sheenRoughness: 0.8,
    sheenColor: '#f4f8f0',
  });
  const slab = new Mesh(slabGeometry, slabMaterial);
  slab.position.z = -SLAB_DEPTH;
  slab.receiveShadow = true;

  const hem = board / 2 - 1.55;
  const perSide = Math.round((hem * 2) / 1.3);
  const stitchGeometry = pillow({
    width: 1,
    height: 1,
    depth: 1,
    corner: 0.4,
    edge: 0.4,
    dome: 0.2,
    cornerSteps: 3,
    edgeSteps: 3,
  });
  const stitchMaterial = new MeshPhysicalMaterial({ roughness: 0.85, specularIntensity: 0.15 });
  const stitches = new InstancedMesh(stitchGeometry, stitchMaterial, perSide * 4);
  stitches.castShadow = stitches.receiveShadow = true;

  const sage = new Color('#a3b3a2');
  // Three stitches at the foot are sewn in the thread colours.
  const firstTag = perSide * 2 + Math.floor(perSide / 2) - 1;
  const dummy = new Object3D();
  for (let i = 0; i < perSide * 4; i++) {
    // Sides run top, right, bottom, left.
    const side = Math.floor(i / perSide);
    const along = (((i % perSide) + 0.5) / perSide) * 2 * hem - hem;
    const across = side < 2 ? hem : -hem;
    if (side % 2 === 0) dummy.position.set(along, across, -0.04);
    else dummy.position.set(across, along, -0.04);
    dummy.rotation.z = side % 2 === 0 ? 0 : Math.PI / 2;
    dummy.scale.set(0.92, 0.27, 0.24);
    dummy.updateMatrix();
    stitches.setMatrixAt(i, dummy.matrix);
    const tag = THREADS[i - firstTag];
    stitches.setColorAt(i, tag ? new Color(tag) : sage);
  }

  return {
    object: new Group().add(slab, stitches),
    dispose() {
      stitches.dispose();
      for (const item of [slabGeometry, stitchGeometry, slabMaterial, stitchMaterial]) {
        item.dispose();
      }
      linen.color.dispose();
      linen.normal.dispose();
    },
  };
}
