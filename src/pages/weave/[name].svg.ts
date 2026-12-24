import type { APIRoute, GetStaticPaths } from 'astro';
import { scrubbed, swatches, type SwatchSpec } from '../../lib/weave';
import { weaveSvg } from '../../lib/weave-svg';

export const getStaticPaths = (() => [
  ...Object.entries(swatches).map(([name, spec]) => ({ params: { name }, props: { spec, bare: false } })),
  ...scrubbed.map((name) => ({ params: { name: `${name}-warp` }, props: { spec: swatches[name], bare: true } })),
]) satisfies GetStaticPaths;

export const GET: APIRoute<{ spec: SwatchSpec; bare: boolean }> = ({ props }) =>
  new Response(weaveSvg(props.spec, { bare: props.bare }), { headers: { 'Content-Type': 'image/svg+xml' } });
