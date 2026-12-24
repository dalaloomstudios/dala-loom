import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { Part } from './cloth';
import { LIME } from './formations';
import { softSquare } from './textiles';

export interface Beam extends Part<Group> {
  /** 0 hides it. */
  set(strength: number, y: number): void;
}

/** The scan line and the light it spills on the slab. */
export function scanBeam(codeSize: number): Beam {
  const map = softSquare(0.5, 0.45, 0.5);
  const geometry = new PlaneGeometry(1, 1);
  const lineMaterial = new MeshBasicMaterial({ color: '#dff165', transparent: true });
  const glowMaterial = new MeshBasicMaterial({
    color: LIME,
    alphaMap: map,
    transparent: true,
    depthWrite: false,
  });
  const line = new Mesh(geometry, lineMaterial);
  line.scale.set(codeSize + 4, 0.16, 1);
  line.position.z = 2.1;
  const glow = new Mesh(geometry, glowMaterial);
  glow.scale.set(codeSize + 9, 4.6, 1);
  glow.position.z = 0.04;
  const object = new Group().add(line, glow);

  return {
    object,
    set(strength, y) {
      object.visible = strength > 0.001;
      object.position.y = y;
      lineMaterial.opacity = strength;
      glowMaterial.opacity = strength * 0.55;
    },
    dispose() {
      for (const item of [geometry, lineMaterial, glowMaterial, map]) item.dispose();
    },
  };
}
