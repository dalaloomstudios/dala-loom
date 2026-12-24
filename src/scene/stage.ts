import type { WebGLRenderer } from 'three';
import type { MotionSource } from './motion';
import type { SceneFactory, SceneModule } from './types';

export interface StageHandle {
  setProgress(p: number): void;
}

interface Rig {
  renderer: WebGLRenderer;
  module: SceneModule;
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'sizing'; rig: Rig }
  | { kind: 'compiling'; rig: Rig }
  | { kind: 'live'; rig: Rig }
  | { kind: 'still'; rig: Rig }
  | { kind: 'failed' };

const STAGE_ATTRIBUTE = {
  idle: 'idle',
  loading: 'loading',
  sizing: 'loading',
  compiling: 'loading',
  live: 'live',
  still: 'still',
  failed: 'failed',
} as const satisfies Record<State['kind'], string>;

const PRELOAD_MARGIN = '300px';
const SLOW_FRAME_MS = 22;
const SAMPLE_FRAMES = 60;
/** Below this share of the stage on screen, drawing stops. */
const MIN_VISIBLE = 0.1;
/** How close the eased pointer is to its target, in host half widths, to count as settled. */
const SETTLED = 0.002;
const MAX_STEP_S = 1 / 20;
const POINTER_EASE = 6;

const clampUnit = (value: number) => Math.min(1, Math.max(-1, value));

function afterPaintWhenIdle(run: () => void): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
      else setTimeout(run, 200);
    }),
  );
}

function discard(renderer: WebGLRenderer): void {
  renderer.dispose();
  if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  renderer.domElement.remove();
}

export function mountStage(
  host: HTMLElement,
  load: () => Promise<{ default: SceneFactory }>,
  motion: MotionSource,
): StageHandle {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const listening = new AbortController();
  const pointer = { x: 0, y: 0 };
  let cursor: { x: number; y: number } | null = null;
  let state: State = { kind: 'idle' };
  let progress = 0;
  let time = 0;
  let onScreen = false;
  let request = 0;
  let previous: number | null = null;
  // Text is never in the canvas, so dense screens trade a little sharpness for fill rate.
  const ratioCap = coarse ? 1.5 : 1.75;
  let pixelBudget = coarse ? 1.3e6 : 2.6e6;
  /** Progress on the canvas now, null when the canvas has to be drawn again. */
  let drawnProgress: number | null = null;
  /** Live seconds the scene has not been told about yet. */
  let owed = 0;
  let skipped = false;
  let sample: { frames: number; total: number } | null = { frames: 0, total: 0 };

  const hasArea = () => host.clientWidth > 0 && host.clientHeight > 0;

  function enter(next: State): void {
    state = next;
    host.dataset.stage = STAGE_ATTRIBUTE[next.kind];
    syncLoop();
  }

  function syncLoop(): void {
    const run = state.kind === 'live' && onScreen && !document.hidden && hasArea();
    if (run && !request) {
      previous = null;
      request = requestAnimationFrame(tick);
    } else if (!run && request) {
      cancelAnimationFrame(request);
      request = 0;
    }
  }

  function guard(step: () => void): void {
    try {
      step();
    } catch (error) {
      fail(error);
    }
  }

  function resize(rig: Rig): boolean {
    if (!hasArea()) return false;
    const { clientWidth: width, clientHeight: height } = host;
    const ratio = Math.min(devicePixelRatio, ratioCap, Math.sqrt(pixelBudget / (width * height)));
    rig.renderer.setPixelRatio(Math.max(1, ratio));
    rig.renderer.setSize(width, height, false);
    rig.module.resize(width, height);
    drawnProgress = null;
    return true;
  }

  function pose({ module }: Rig, dt: number): void {
    module.update({ time, dt, progress, pointer });
  }

  function draw(rig: Rig, kind: 'live' | 'still', dt: number): void {
    pose(rig, dt);
    if (kind === 'still') rig.module.settle();
    rig.renderer.render(rig.module.scene, rig.module.camera);
    drawnProgress = progress;
  }

  // Draws before changing state, so the fallback is never hidden behind an empty canvas.
  function present(rig: Rig): void {
    const kind = motion.allowed ? 'live' : 'still';
    draw(rig, kind, 0);
    enter({ kind, rig });
  }

  // Builds the shaders without blocking before the first draw. Instance buffers only exist after
  // a pose, and they decide which shaders are needed, so the scene is posed first.
  async function compile(rig: Rig): Promise<void> {
    try {
      enter({ kind: 'compiling', rig });
      pose(rig, 0);
      await rig.renderer.compileAsync(rig.module.scene, rig.module.camera);
      // The context may have been lost, or the host resized, during the await.
      if (state.kind !== 'compiling') return;
      if (resize(rig)) present(rig);
      else enter({ kind: 'sizing', rig });
    } catch (error) {
      fail(error);
    }
  }

  function onResize(): void {
    guard(() => {
      if (state.kind === 'sizing') {
        if (resize(state.rig)) void compile(state.rig);
      } else if (state.kind === 'live' || state.kind === 'still') {
        if (resize(state.rig)) draw(state.rig, state.kind, 0);
        syncLoop();
      }
    });
  }

  /** Returns whether the pointer is still on its way. */
  function easePointer(dt: number): boolean {
    let x = 0;
    let y = 0;
    if (cursor) {
      const box = host.getBoundingClientRect();
      x = clampUnit(((cursor.x - box.left) / box.width) * 2 - 1);
      y = clampUnit(1 - ((cursor.y - box.top) / box.height) * 2);
    }
    const blend = 1 - Math.exp(-POINTER_EASE * dt);
    pointer.x += (x - pointer.x) * blend;
    pointer.y += (y - pointer.y) * blend;
    return Math.abs(x - pointer.x) > SETTLED || Math.abs(y - pointer.y) > SETTLED;
  }

  function measure(rig: Rig, elapsed: number): void {
    if (!sample) return;
    sample.frames += 1;
    sample.total += elapsed;
    if (sample.frames < SAMPLE_FRAMES) return;
    if (sample.total / sample.frames > SLOW_FRAME_MS) {
      pixelBudget /= 2;
      resize(rig);
    }
    sample = null;
  }

  function tick(now: number): void {
    request = 0;
    if (state.kind !== 'live') return;
    const { rig } = state;
    const elapsed = previous === null ? 0 : now - previous;
    previous = now;
    guard(() => {
      if (elapsed) measure(rig, elapsed);
      const dt = Math.min(elapsed / 1000, MAX_STEP_S);
      time += dt;
      owed += dt;
      const moving = easePointer(dt);
      // Full rate while something drives the scene, or while it is being timed. Otherwise the
      // slow drift is drawn every second frame.
      skipped = !skipped && !moving && !sample && progress === drawnProgress;
      if (!skipped) {
        draw(rig, 'live', owed);
        owed = 0;
      }
      request = requestAnimationFrame(tick);
    });
  }

  async function start(): Promise<void> {
    enter({ kind: 'loading' });
    try {
      const [{ WebGLRenderer }, { default: createScene }] = await Promise.all([
        import('./renderer'),
        load(),
      ]);
      const renderer = new WebGLRenderer({ alpha: true, antialias: true });
      const canvas = renderer.domElement;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText =
        'display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      canvas.addEventListener('webglcontextlost', () => fail(new Error('WebGL context lost')), {
        signal: listening.signal,
      });
      let module: SceneModule;
      try {
        module = await createScene({ renderer, host, coarse });
      } catch (error) {
        discard(renderer);
        throw error;
      }
      // The context may have been lost while the scene was being built.
      if (state.kind !== 'loading') {
        module.dispose();
        discard(renderer);
        return;
      }

      host.append(canvas);
      enter({ kind: 'sizing', rig: { renderer, module } });
      // observe() reports the current size at once, which starts the first frame.
      sizes.observe(host);
    } catch (error) {
      fail(error);
    }
  }

  function fail(cause: unknown): void {
    if (state.kind === 'failed') return;
    console.warn('Scene unavailable, keeping the fallback.', cause);
    const rig = 'rig' in state ? state.rig : null;
    enter({ kind: 'failed' });
    listening.abort();
    proximity.disconnect();
    visibility.disconnect();
    sizes.disconnect();
    unsubscribe();
    if (!rig) return;
    try {
      rig.module.dispose();
    } catch (error) {
      console.warn('Scene dispose failed.', error);
    }
    discard(rig.renderer);
  }

  const sizes = new ResizeObserver(onResize);

  const visibility = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1);
      if (entry) onScreen = entry.intersectionRatio >= MIN_VISIBLE;
      syncLoop();
    },
    { threshold: MIN_VISIBLE },
  );

  const proximity = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      proximity.disconnect();
      afterPaintWhenIdle(() => {
        if (state.kind === 'idle') void start();
      });
    },
    { rootMargin: PRELOAD_MARGIN },
  );

  const unsubscribe = motion.subscribe(() => {
    guard(() => {
      if (state.kind === 'live' || state.kind === 'still') present(state.rig);
    });
  });

  document.addEventListener('visibilitychange', syncLoop, { signal: listening.signal });
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'touch') cursor = { x: event.clientX, y: event.clientY };
    },
    { passive: true, signal: listening.signal },
  );

  enter({ kind: 'idle' });
  visibility.observe(host);
  proximity.observe(host);

  return {
    setProgress(next) {
      if (next === progress) return;
      progress = next;
      // A live stage picks this up on its next frame.
      guard(() => {
        if (state.kind === 'still') draw(state.rig, 'still', 0);
      });
    },
  };
}
