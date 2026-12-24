import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
} from 'three';
import type { Part } from './cloth';
import { softSquare } from './textiles';

/** Where the key light stands, so hand made shadows can fall the same way as real ones. */
export const KEY = { x: -28, y: 34, z: 48 };

/**
 * A warm key from the upper left that casts the shadows, a cool fill, and a lamp near the top
 * left corner so light falls off across the face.
 */
export function lights(board: number): Part<Group> {
  const key = new DirectionalLight('#fff3e3', 1.95);
  key.position.set(KEY.x, KEY.y, KEY.z);
  key.castShadow = true;
  key.shadow.mapSize.set(1280, 1280);
  key.shadow.radius = 5;
  key.shadow.intensity = 0.8;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.04;
  const reach = board * 0.72;
  Object.assign(key.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 30,
    far: 100,
  });
  key.shadow.camera.updateProjectionMatrix();

  const fill = new HemisphereLight('#e4f0fa', '#a4aa96', 1.68);
  fill.position.set(0.4, 1, 0.6);

  const lamp = new PointLight('#fff6e9', 230);
  lamp.position.set(-board * 0.55, board * 0.55, board * 0.36);

  return {
    object: new Group().add(key, fill, lamp),
    dispose: () => key.shadow.dispose(),
  };
}

export interface GroundShadow extends Part<Mesh> {
  /**
   * Centres the shadow on x, y and spreads it `reachX` and `reachY` to each side. A side that
   * would cross `viewX` or `viewY`, the half extents visible at its depth, is drawn in, so the
   * shadow always fades out inside the canvas.
   */
  lay(x: number, y: number, reachX: number, reachY: number, viewX: number, viewY: number): void;
}

/** The soft shadow the floating placard throws on the ground behind it. */
export function groundShadow(board: number): GroundShadow {
  // Reaches zero exactly at the edge of the plane.
  const map = softSquare(0.72, 0.15, 0.28);
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicMaterial({
    color: '#000000',
    alphaMap: map,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = -1;
  // Far enough back that the turned slab never passes through it.
  mesh.position.z = -board * 0.3;
  return {
    object: mesh,
    lay(x, y, reachX, reachY, viewX, viewY) {
      const left = Math.max(x - reachX, -viewX);
      const right = Math.min(x + reachX, viewX);
      const bottom = Math.max(y - reachY, -viewY);
      const top = Math.min(y + reachY, viewY);
      mesh.position.x = (left + right) / 2;
      mesh.position.y = (bottom + top) / 2;
      mesh.scale.set(right - left, top - bottom, 1);
    },
    dispose() {
      for (const item of [geometry, material, map]) item.dispose();
    },
  };
}
