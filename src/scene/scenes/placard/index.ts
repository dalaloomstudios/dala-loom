import { Color, Group, MathUtils, PCFShadowMap, PerspectiveCamera, Scene } from 'three';
import type { SceneFactory, SceneFrame } from '../../types';
import { scanBeam } from './beam';
import { cloth } from './cloth';
import { arrange, blend, formations, LIME, parseGrid, travel, type Tile } from './formations';
import { groundShadow, lights } from './studio';
import { random } from './textiles';
import { woolTufts } from './tufts';

const QUIET = 4;
const FOV = 22;
const MARGIN = 1.15;
const POINTER_TILT = 5.5;
/** How far the ground shadow spreads from its centre, in board widths. */
const SHADOW_REACH = 0.69;
const REST = { yaw: -18, pitch: -8 };
/** Board rows from the centre where the parked beam looks best, clear of the finder squares. */
const BEAM_PARK = -4.5;

/** Ends the current task, so building the scene never blocks input for long. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

const degrees = MathUtils.degToRad;
const smooth = MathUtils.smoothstep;

const createPlacard: SceneFactory = async ({ renderer, host, coarse }) => {
  const grid = parseGrid(host.dataset.matrix ?? '');
  const story = host.dataset.story !== undefined;
  const board = grid.size + QUIET * 2;
  const layouts = await arrange(grid, story ? formations : [formations[0]], breathe);
  const count = grid.dark.length;
  const next = random(505);
  const lifts = Array.from({ length: count }, () => next());

  // Some phones cannot sample a depth comparison and shade the whole slab, so touch devices get no
  // shadow map and the tufts draw their own shadows.
  renderer.shadowMap.enabled = !coarse;
  renderer.shadowMap.type = PCFShadowMap;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textureSize = coarse ? 128 : 256;

  await breathe();
  const slab = cloth(board, textureSize, anisotropy);
  await breathe();
  const tufts = woolTufts(count, textureSize, anisotropy, coarse);
  await breathe();
  const beam = scanBeam(grid.size);
  const studio = lights(board);
  const ground = groundShadow(board);

  const placard = new Group().add(slab.object, tufts.object);
  if (story) placard.add(beam.object);
  const scene = new Scene().add(placard, ground.object, studio.object);
  const camera = new PerspectiveCamera(FOV, 1, 10, 600);

  const tile: Tile = { x: 0, y: 0, z: 0, width: 1, height: 1, depth: 1, crisp: 0, color: new Color() };
  let lastProgress = 0;

  /** Everything on screen follows from progress, the beam row, the pointer and the float. */
  function pose(progress: number, beamY: number, pointer: SceneFrame['pointer'], float: number) {
    const last = layouts.length - 1;
    const p = MathUtils.clamp(progress, 0, story ? last : 1);
    const segment = story ? Math.min(Math.floor(p), last - 1) : 0;
    const t = story ? p - segment : 0;
    const from = layouts[segment]!;
    const to = layouts[segment + 1] ?? from;
    const beamStrength = story ? 1 - smooth(p, 0.04, 0.3) : 0;

    for (let i = 0; i < count; i++) {
      blend(from[i]!, to[i]!, t, lifts[i]!, board / 2, tile);
      // Blocks under the beam rise and take its colour.
      const near = beamStrength * Math.exp(-(((tile.y - beamY) / 1.25) ** 2));
      tile.depth *= 1 + near * 0.9;
      tile.color.lerp(LIME, near * 0.62);
      tufts.set(i, tile);
    }
    tufts.commit();
    beam.set(beamStrength, beamY);

    let { yaw, pitch } = REST;
    if (story) {
      const a = formations[segment]!;
      const b = formations[segment + 1]!;
      const turn = smooth(travel(t), 0, 1);
      yaw = MathUtils.lerp(a.yaw, b.yaw, turn);
      pitch = MathUtils.lerp(a.pitch, b.pitch, turn);
    } else {
      const facing = 1 - smooth(p, 0, 1);
      yaw *= facing;
      pitch *= facing;
    }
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
      const sweep = Math.sin(time * 0.55 - 0.45) * (grid.size / 2 - 0.5);
      pose(progress, sweep, pointer, Math.sin(time * 0.7) * 0.14);
    },
    settle() {
      const held = story ? Math.round(lastProgress) : lastProgress;
      pose(held, BEAM_PARK, { x: 0, y: 0 }, 0);
    },
    dispose() {
      for (const part of [slab, tufts, beam, studio, ground]) part.dispose();
    },
  };
};

export default createPlacard;
