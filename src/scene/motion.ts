const STORAGE_KEY = 'dala-motion';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Whether an animation may run, and word of each change. */
export interface MotionSource {
  readonly allowed: boolean;
  /** Calls fn on each change, not on subscribe. Returns the unsubscribe function. */
  subscribe(fn: (allowed: boolean) => void): () => void;
}

function createSource(read: () => boolean): MotionSource & { publish(): void } {
  const listeners = new Set<(allowed: boolean) => void>();
  let allowed = read();
  return {
    get allowed(): boolean {
      return allowed;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    publish() {
      const next = read();
      if (next === allowed) return;
      allowed = next;
      for (const listener of listeners) listener(next);
    },
  };
}

function readPaused(): boolean | null {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'paused';
  } catch {
    return null;
  }
}

let paused = readPaused() ?? false;

const system = createSource(() => !reducedMotion.matches);
const pausable = createSource(() => !reducedMotion.matches && !paused);

/** For animations with no pause button: only the system setting stops them. */
export const systemMotion: MotionSource = system;

/** For animations with a pause button: the visitor's saved choice stops them too. */
export const motion = {
  get allowed(): boolean {
    return pausable.allowed;
  },
  subscribe: pausable.subscribe,
  toggle(): void {
    paused = !paused;
    try {
      localStorage.setItem(STORAGE_KEY, paused ? 'paused' : 'playing');
    } catch {
      // Storage is blocked, so the choice lasts for this page only.
    }
    pausable.publish();
  },
};

reducedMotion.addEventListener('change', () => {
  system.publish();
  pausable.publish();
});
// A page restored from the back/forward cache missed toggles made on later pages.
addEventListener('pageshow', () => {
  paused = readPaused() ?? paused;
  pausable.publish();
});
