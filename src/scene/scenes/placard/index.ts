import { Group, MathUtils, PCFShadowMap, PerspectiveCamera, Scene } from 'three';
import type { SceneFactory, SceneFrame } from '../../types';
import { cloth } from './cloth';
import { layout, parseGrid } from './formations';
import { groundShadow, lights } from './studio';
import { woolTufts } from './tufts';

const QUIET = 4;
const FOV = 22;
const MARGIN = 1.15;
const POINTER_TILT = 5.5;
/** How far the ground shadow spreads from its centre, in board widths. */
const SHADOW_REACH = 0.69;
const REST = { yaw: -18, pitch: -8 };

/** Ends the current task, so building the scene never blocks input for long. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

const degrees = MathUtils.degToRad;
const smooth = MathUtils.smoothstep;

const createPlacard: SceneFactory = async ({ renderer, host, coarse }) => {
  const grid = parseGrid(host.dataset.matrix ?? '');
  const board = grid.size + QUIET * 2;
  await breathe();
  const tiles = layout(grid);

  // Some phones cannot sample a depth comparison and shade the whole slab, so touch devices get no
  // shadow map and the tufts draw their own shadows.
  renderer.shadowMap.enabled = !coarse;
  renderer.shadowMap.type = PCFShadowMap;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textureSize = coarse ? 128 : 256;

  await breathe();
  const slab = cloth(board, textureSize, anisotropy);
  await breathe();
  const tufts = woolTufts(tiles.length, textureSize, anisotropy, coarse);
  tiles.forEach((tile, index) => tufts.set(index, tile));
  tufts.commit();
  const studio = lights(board);
  const ground = groundShadow(board);

  const placard = new Group().add(slab.object, tufts.object);
  const scene = new Scene().add(placard, ground.object, studio.object);
  const camera = new PerspectiveCamera(FOV, 1, 10, 600);

  let lastProgress = 0;

  /** Everything that moves follows from progress, the pointer and the float. */
  function pose(progress: number, pointer: SceneFrame['pointer'], float: number) {
    const facing = 1 - smooth(progress, 0, 1);
    const yaw = REST.yaw * facing;
    const pitch = REST.pitch * facing;
    placard.rotation.set(
      degrees(pitch - pointer.y * POINTER_TILT),
      degrees(yaw + pointer.x * POINTER_TILT),
      0,
    );
    placard.position.y = float;
    const viewY = Math.tan(degrees(FOV) / 2) * (camera.position.z - ground.object.position.z);
    ground.lay(
      1.4,
      -2.5 + float * 0.5,
      board * SHADOW_REACH * Math.cos(placard.rotation.y),
      board * SHADOW_REACH * Math.cos(placard.rotation.x),
      viewY * camera.aspect,
      viewY,
    );
  }

  return {
    scene,
    camera,
    resize(width, height) {
      camera.aspect = width / height;
      const half = (board / 2) * MARGIN;
      camera.position.z = half / Math.tan(degrees(FOV) / 2) / Math.min(1, camera.aspect);
      camera.updateProjectionMatrix();
    },
    update({ time, progress, pointer }) {
      lastProgress = progress;
      pose(progress, pointer, Math.sin(time * 0.7) * 0.14);
    },
    settle() {
      pose(lastProgress, { x: 0, y: 0 }, 0);
    },
    dispose() {
      for (const part of [slab, tufts, studio, ground]) part.dispose();
    },
  };
};

export default createPlacard;
