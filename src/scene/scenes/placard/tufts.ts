import {
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';
import type { Part } from './cloth';
import type { Tile } from './formations';
import { pillow } from './geometry';
import { KEY } from './studio';
import { loops, random, softSquare } from './textiles';

export interface Tufts extends Part<Group> {
  set(index: number, tile: Tile): void;
  /** Call once after a round of set(). */
  commit(): void;
}

/**
 * The wool blocks, each with a soft dark patch under it. With a shadow map the patch stands in for
 * ambient occlusion. Without one, `castsShadow` throws it away from the key light instead.
 */
export function woolTufts(
  count: number,
  textureSize: number,
  anisotropy: number,
  castsShadow: boolean,
): Tufts {
  const next = random(404);
  const turns = Array.from({ length: count }, () => Math.floor(next() * 4));
  // Hand placed, so nothing sits perfectly square.
  const wobble = Array.from({ length: count }, () => [next() - 0.5, next() - 0.5, next() - 0.5]);

  const wool = loops(textureSize, anisotropy);
  wool.color.repeat.set(1 / 6, 1 / 6);
  wool.normal.repeat.set(1 / 6, 1 / 6);
  const geometry = pillow({
    width: 1,
    height: 1,
    depth: 1,
    corner: 0.32,
    edge: 0.27,
    dome: 0.05,
    crisp: { corner: 0.05, edge: 0.14, dome: 0.02 },
    cornerSteps: 3,
    edgeSteps: 3,
  });
  const patches = new Float32Array(count * 2).map(() => next());
  geometry.setAttribute('patchUv', new InstancedBufferAttribute(patches, 2));
  const material = new MeshPhysicalMaterial({
    map: wool.color,
    normalMap: wool.normal,
    roughness: 0.95,
    specularIntensity: 0.1,
    sheen: 0.7,
    sheenRoughness: 0.5,
    sheenColor: '#6c9c80',
  });
  // Each block samples its own patch of the wool, so no two look stamped from one mould.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 patchUv;')
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvMapUv += patchUv;\nvNormalMapUv += patchUv;',
      );
  };
  const blocks = new InstancedMesh(geometry, material, count);
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;

  const patchMap = castsShadow ? softSquare(0.55, 0.35, 0.45) : softSquare(0.6, 0.25, 0.4);
  const patchGeometry = new PlaneGeometry(1, 1);
  const patchMaterial = new MeshBasicMaterial({
    color: '#1c2a20',
    alphaMap: patchMap,
    transparent: true,
    opacity: castsShadow ? 0.46 : 0.3,
    depthWrite: false,
  });
  const shade = new InstancedMesh(patchGeometry, patchMaterial, count);
  shade.frustumCulled = false;

  const dummy = new Object3D();
  // setMorphAt reads the weights off a mesh.
  const morph = new Mesh(geometry);
  const color = new Color();

  return {
    object: new Group().add(shade, blocks),
    set(index, tile) {
      const turn = turns[index]!;
      const [rx, ry, rz] = wobble[index]!;
      const loose = 1 - tile.crisp;
      dummy.position.set(tile.x, tile.y, tile.z - 0.05);
      dummy.rotation.set(
        rx! * 0.08 * loose,
        ry! * 0.08 * loose,
        (turn * Math.PI) / 2 + rz! * 0.09 * loose,
      );
      // Quarter turns swap which local axis is horizontal.
      const sideways = turn % 2 === 1;
      dummy.scale.set(
        sideways ? tile.height : tile.width,
        sideways ? tile.width : tile.height,
        tile.depth,
      );
      dummy.updateMatrix();
      blocks.setMatrixAt(index, dummy.matrix);
      blocks.setColorAt(index, color.copy(tile.color));
      morph.morphTargetInfluences![0] = tile.crisp;
      blocks.setMorphAt(index, morph);

      // The patch tightens to nothing as the block lifts off the slab. A cast shadow also slides
      // out from under the block with its height, and lasts longer.
      const height = castsShadow ? tile.z + tile.depth * 0.4 : 0;
      const spread = (0.9 + tile.depth * 0.55) * Math.max(0, 1 - tile.z / (castsShadow ? 6 : 2.5));
      dummy.position.set(
        tile.x + 0.12 - (height * KEY.x) / KEY.z,
        tile.y - 0.16 - (height * KEY.y) / KEY.z,
        0.02,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(tile.width * spread, tile.height * spread, 1);
      dummy.updateMatrix();
      shade.setMatrixAt(index, dummy.matrix);
    },
    commit() {
      blocks.instanceMatrix.needsUpdate = true;
      blocks.instanceColor!.needsUpdate = true;
      blocks.morphTexture!.needsUpdate = true;
      shade.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      blocks.dispose();
      shade.dispose();
      for (const item of [geometry, material, patchGeometry, patchMaterial, patchMap]) {
        item.dispose();
      }
      wool.color.dispose();
      wool.normal.dispose();
    },
  };
}
