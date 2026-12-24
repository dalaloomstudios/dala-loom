import { Mesh, NoBlending, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { SceneFactory, SceneFrame } from '../../types';
import { fragmentShader, vertexShader } from './shaders';
import { createStripes, createWefts, SETT_THREADS } from './stripes';

const PICK_S = 2.6;
const PICK_GAP = 1.9;
/** Wind phase and place in the pick cycle of the first frame, which is the poster. */
const START_TIME = 3.4;
const START_PHASE = 0.393;
/**
 * The opening burst: how long it lasts, the picks it adds to the steady pace, the beats that
 * move the fell and how far they take it, as a share of its starting distance.
 */
const INTRO_S = 3.6;
const INTRO_EXTRA = 3.5;
const INTRO_BEATS = 5;
const INTRO_REACH = 0.26;
const INTRO_CURVE = 1.6;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

const createSteppe: SceneFactory = ({ coarse }) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.5, 400);

  const stripes = createStripes();
  const wefts = createWefts();
  const segments = coarse ? 150 : 260;
  const geometry = new PlaneGeometry(1, 1, segments, segments);
  const uniforms = {
    uStripes: { value: stripes },
    uWefts: { value: wefts },
    uThreads: { value: SETT_THREADS },
    uNear: { value: 4 },
    uFar: { value: 200 },
    uSpread: { value: 0.46 },
    uTime: { value: START_TIME },
    uFell: { value: 0 },
    /** Picks the finished cloth has been taken up by. */
    uTaken: { value: 0 },
    /** Where the fell started and where the opening burst leaves it. */
    uIntro: { value: new Vector2() },
    /** Index of the newest pick, which is what gives a thread its colour. */
    uCount: { value: 0 },
    /** Depth, sweep, direction and opacity of the newest pick. */
    uPick: { value: new Vector4() },
    uPress: { value: new Vector3() },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    blending: NoBlending,
    defines: { WEFTS: wefts.length, INTRO_BEATS: INTRO_BEATS.toFixed(1), INTRO_CURVE: INTRO_CURVE.toFixed(1) },
  });
  const land = new Mesh(geometry, material);
  land.frustumCulled = false;
  scene.add(land);

  const ray = new Vector3();
  // Composition, set by resize.
  let horizon = 0.545;
  let cameraHeight = 2.4;
  let startFell = 17;

  let age = 0;
  let progress = 0;

  /** Places the camera for the current progress and returns where the fell is, given its rest. */
  function frameCamera(pointerX: number, rest: number): number {
    const eased = smooth(0, 1, progress);
    const height = cameraHeight + 1.1 * eased;
    camera.position.set(pointerX * 0.22, height, 0);
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const nearEdge = height / ((2 - 2 * horizon) * tanHalf);
    uniforms.uNear.value = nearEdge * 0.55;
    return lerp(rest, nearEdge * 0.45, eased);
  }

  // Where the pointer's ray meets the ground, for the press under it.
  function press({ pointer }: SceneFrame): void {
    const horizonY = 1 - 2 * horizon;
    const strength = smooth(horizonY - 0.04, horizonY - 0.3, pointer.y);
    if (strength > 0) {
      ray.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position);
      const t = -camera.position.y / ray.y;
      uniforms.uPress.value.set(camera.position.x + ray.x * t, -ray.z * t, strength);
    } else {
      uniforms.uPress.value.z = 0;
    }
  }

  // The weave is a function of age alone, so a frozen age is a frozen frame. Each pick sweeps
  // across and is beaten in. The first beats build cloth toward the viewer, later ones take it up.
  function poseLoom(pointerX: number): void {
    const clock = START_PHASE + age / PICK_S + INTRO_EXTRA * smooth(0, INTRO_S, age);
    const count = Math.floor(clock);
    const phase = clock - count;
    const sweep = smooth(0.04, 0.62, phase);
    const beat = smooth(0.7, 0.96, phase);
    const beaten = count + beat;
    // Each beat carries the fell less far than the one before, so it comes to rest.
    const reached = 1 - (1 - Math.min(beaten / INTRO_BEATS, 1)) ** INTRO_CURVE;
    const fell = frameCamera(pointerX, startFell * (1 - INTRO_REACH * reached));
    const direction = count % 2 === 0 ? 1 : -1;
    const shown = progress < 0.85 ? 1 - smooth(0.8, 1, phase) : 0;
    uniforms.uFell.value = fell;
    uniforms.uPick.value.set(fell - PICK_GAP * (1 - beat), sweep, direction, shown);
    uniforms.uTaken.value = Math.max(0, beaten - INTRO_BEATS);
    uniforms.uCount.value = count;
  }

  return {
    scene,
    camera,
    resize(width, height) {
      const aspect = width / height;
      const tall = 1 - smooth(0.55, 1.25, aspect);
      horizon = lerp(0.545, 0.585, tall);
      cameraHeight = lerp(2.4, 2.75, tall);
      camera.fov = lerp(32, 40, tall);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      // Shift the lens rather than tilt, so the horizon sits where the layout wants it.
      camera.projectionMatrix.elements[9] = 2 * horizon - 1;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
      uniforms.uSpread.value = tanHalf * aspect;
      startFell = (cameraHeight / ((2 - 2 * horizon) * tanHalf)) * (aspect < 0.9 ? 2.3 : 2.4);
      uniforms.uIntro.value.set(startFell, startFell * (1 - INTRO_REACH));
    },
    update(frame) {
      progress = clamp01(frame.progress);
      age += frame.dt;
      poseLoom(frame.pointer.x);
      camera.updateMatrixWorld();
      uniforms.uTime.value = START_TIME + frame.time;
      press(frame);
    },
    // Every posed frame is already complete, so resting is simply not moving on.
    settle() {},
    dispose() {
      geometry.dispose();
      material.dispose();
      stripes.dispose();
    },
  };
};

export default createSteppe;
