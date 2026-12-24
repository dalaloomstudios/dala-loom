// Named re-export so the lazy chunk is tree shaken. import('three') keeps the whole library.
export { WebGLRenderer } from 'three';
