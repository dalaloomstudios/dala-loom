import type * as THREE from 'three';

export interface SceneFrame {
  /** Seconds of live animation. Does not advance while paused or off screen. */
  time: number;
  dt: number;
  /** Smoothed, -1..1 over the host, y up. Zero for touch. Holds its last value while still. */
  pointer: { x: number; y: number };
  progress: number;
}

export interface SceneModule {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** CSS pixels. Called before the first update and again if the pixel ratio changes. */
  resize(width: number, height: number): void;
  update(frame: SceneFrame): void;
  /**
   * Turn the frame that update() just posed into a resting one, for a single static frame.
   * Later update() calls may resume.
   */
  settle(): void;
  dispose(): void;
}

export interface SceneContext {
  renderer: THREE.WebGLRenderer;
  host: HTMLElement;
  coarse: boolean;
}

export type SceneFactory = (ctx: SceneContext) => SceneModule | Promise<SceneModule>;
