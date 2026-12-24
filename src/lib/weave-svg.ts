import { paleShades, type SwatchSpec } from './weave';

const n = (value: number) => +value.toFixed(2);
const rect = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
// Stable pseudo random in -0.5..0.5, so no two yarns are quite alike.
const jitter = (seed: number) => ((Math.sin(seed * 127.1) * 43758.5453) % 1) / 2;

type Attributes = Record<string, string | number | undefined>;
const tag = (name: string, attributes: Attributes, children = '') => {
  const written = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${value}"`)
    .join('');
  return children ? `<${name}${written}>${children}</${name}>` : `<${name}${written}/>`;
};
const path = (d: string, fill: string, opacity?: number) => tag('path', { d, fill, opacity });

/** The cloth as a standalone SVG document. `bare` leaves out the weft, showing only the warp. */
export function weaveSvg(spec: SwatchSpec, { bare = false } = {}): string {
  const { drawdown, warp, weft, ground, gauge = 0.86, beam } = spec;
  const woven = bare ? 0 : (spec.woven ?? drawdown.length);
  const picks = drawdown.length;
  const ends = drawdown[0].length;
  const stripes = [warp].flat();
  const colourOf = (end: number) => stripes[end % stripes.length];

  const warpYarn = Array.from({ length: ends }, (_, end) => {
    const width = gauge + jitter(end + 1) * 0.08;
    return { x: end + (1 - width) / 2 + jitter(end + 31) * 0.04, width, tint: jitter(end + 67) };
  });
  const weftYarn = Array.from({ length: picks }, (_, pick) => {
    const height = 0.86 + jitter(pick + 101) * 0.08;
    return { y: pick + (1 - height) / 2 + jitter(pick + 131) * 0.04, height, tint: jitter(pick + 167) };
  });

  // Shading is grouped by the colour it shades with: black for dyed yarn, a soft tone for pale yarn.
  const shadeOf = (colour: string) => paleShades[colour] ?? '#000';
  const shades = [...new Set([...stripes, weft].map(shadeOf))];
  const strength = (shade: string, opacity: number) => n(Math.min(1, shade === '#000' ? opacity : opacity * 1.9));
  const fill = (name: string, shade: string) => `url(#${name}-${shades.indexOf(shade)})`;
  const weftShade = shadeOf(weft);

  const join = (pieces: [key: string, path: string][]) => {
    const paths = new Map<string, string>();
    for (const [key, path] of pieces) paths.set(key, (paths.get(key) ?? '') + path);
    return [...paths];
  };

  // The warp is painted once, full length. A float is that same paint shown again above the weft,
  // so it has no per pick pieces that could seam.
  const columns = warpYarn.map((yarn, end) => ({
    ...yarn,
    colour: colourOf(end),
    shade: shadeOf(colourOf(end)),
    path: rect(yarn.x, 0, yarn.width, picks),
  }));
  const warpColours = join(columns.map(({ colour, path }) => [colour, path]));
  const warpShades = join(columns.map(({ shade, path }) => [shade, path]));
  const lit = columns.filter(({ tint }) => tint > 0).map(({ path }) => path);
  const dimmed = join(columns.filter(({ tint }) => tint <= 0).map(({ shade, path }) => [shade, path]));

  let floats = '';
  const diveTops: [string, string][] = [];
  const diveBottoms: [string, string][] = [];
  columns.forEach(({ x, width, shade }, end) => {
    const over = (pick: number) => drawdown[(pick + picks) % picks][end] === 1;
    for (let first = 0; first < picks; first++) {
      if (!over(first) || (first > 0 && over(first - 1))) continue;
      let last = first;
      while (last + 1 < picks && over(last + 1)) last++;
      const starts = first > 0 || !over(-1);
      const stops = last < picks - 1 || !over(picks);
      // A hair wider than the yarn, so the mask edge never lands on the yarn edge.
      const left = n(x - 0.02);
      const w = n(width + 0.04);
      floats +=
        (starts ? `M${left} ${first + 0.1}q${n(w / 2)} -0.2 ${w} 0` : `M${left} -0.1h${w}`) +
        (stops ? `V${last + 0.9}q${n(-w / 2)} 0.2 ${-w} 0z` : `V${picks + 0.1}h${-w}z`);
      if (starts) diveTops.push([shade, `M${n(x)} ${first + 0.1}q${n(width / 2)} -0.2 ${n(width)} 0V${first + 0.6}h${n(-width)}z`]);
      if (stops) diveBottoms.push([shade, `M${n(x)} ${last + 0.4}h${n(width)}V${last + 0.9}q${n(-width / 2)} 0.2 ${n(-width)} 0z`]);
    }
  });

  // Everything a row draws stays inside its own cell, so neighbouring rows never stack.
  const rows = drawdown.flatMap((row, pick) => {
    if (picks - 1 - pick >= woven) return [];
    const { y, height, tint } = weftYarn[pick];
    const under: [string, string][] = [];
    let shadowOnWeft = '';
    let left = '';
    let right = '';
    row.forEach((over, end) => {
      const { x, width, shade } = columns[end];
      if (over) {
        shadowOnWeft += rect(x - 0.09, y, width + 0.18, height);
        return;
      }
      under.push([shade, rect(x, y - 0.03, width, height + 0.06)]);
      if (row[end - 1]) left += rect(end, y, 0.42, height);
      if (row[end + 1]) right += rect(end + 0.58, y, 0.42, height);
    });
    return [{ y, height, tint, under: join(under), shadowOnWeft, left, right }];
  });

  // The warp shade follows the yarn edges, whatever the gauge.
  const edge = (1 - gauge) / 2;
  const down = { x1: 0, y1: 0, x2: 0, y2: 1 };
  const across = { x1: 0, y1: 0, x2: 1, y2: 0 };
  type Stop = [offset: number, opacity: number, white?: boolean];
  const round = (near: number, far: number, lo: number, hi: number): Stop[] => [
    [lo, near],
    [lo + 0.31 * (hi - lo), 0.2, true],
    [lo + 0.57 * (hi - lo), 0, true],
    [hi, far],
  ];
  const gradients = [
    { name: 'across', axis: across, stops: round(0.5, 0.55, edge, 1 - edge) },
    { name: 'down', axis: down, stops: round(0.45, 0.55, 0.07, 0.93) },
    // The shade at each end of a float, where the yarn dives under.
    { name: 'top', axis: down, stops: [[0, 0.46], [0.46, 0]] as Stop[] },
    { name: 'bottom', axis: down, stops: [[0.54, 0], [1, 0.46]] as Stop[] },
    { name: 'left', axis: across, stops: [[0, 0.5], [0.42, 0]] as Stop[] },
    { name: 'right', axis: across, stops: [[0.58, 0], [1, 0.5]] as Stop[] },
  ];
  const plies = [
    { name: 'ply-v', width: 1, height: 0.3, lines: ['M0 0.34L1 -0.04', 'M0 0.64L1 0.26', 'M0 0.45L1 0.07'] },
    { name: 'ply-h', width: 0.3, height: 1, lines: ['M-0.04 1L0.34 0', 'M0.26 1L0.64 0', 'M0.07 1L0.45 0'] },
  ];
  const defs = shades
    .map((shade, i) =>
      [
        ...gradients.map(({ name, axis, stops }) =>
          tag(
            'linearGradient',
            { id: `${name}-${i}`, gradientUnits: 'userSpaceOnUse', ...axis, spreadMethod: 'repeat' },
            stops
              .map(([offset, opacity, white]) =>
                tag('stop', {
                  offset: n(offset),
                  'stop-color': white ? '#fff' : shade,
                  'stop-opacity': white ? opacity : strength(shade, opacity),
                }),
              )
              .join(''),
          ),
        ),
        ...plies.map(({ name, width, height, lines: [first, second, gleam] }) =>
          tag(
            'pattern',
            { id: `${name}-${i}`, width, height, patternUnits: 'userSpaceOnUse' },
            tag('path', {
              d: first + second,
              stroke: shade,
              'stroke-opacity': strength(shade, 0.2),
              'stroke-width': 0.07,
            }) + tag('path', { d: gleam, stroke: '#fff', 'stroke-opacity': 0.12, 'stroke-width': 0.05 }),
          ),
        ),
      ].join(''),
    )
    .join('');

  const warpGroup = tag(
    'g',
    { id: 'warp' },
    [
      ...warpColours.map(([colour, d]) => path(d, colour)),
      ...warpShades.map(([shade, d]) => path(d, fill('across', shade)) + path(d, fill('ply-v', shade))),
      path(lit.join(''), '#fff', 0.07),
      ...dimmed.map(([shade, d]) => path(d, shade, strength(shade, 0.08))),
    ].join(''),
  );

  const weftRows = rows
    .map((row) => {
      const band = rect(0, row.y, ends, row.height);
      return [
        ...row.under.map(([shade, d]) => path(d, shade, strength(shade, 0.3))),
        path(band, weft),
        path(band, row.tint > 0 ? '#fff' : weftShade, strength(weftShade, Math.abs(row.tint) * 0.1)),
        path(band, fill('down', weftShade)),
        path(band, fill('ply-h', weftShade)),
        path(row.left, fill('left', weftShade)),
        path(row.right, fill('right', weftShade)),
        path(row.shadowOnWeft, weftShade, strength(weftShade, 0.26)),
      ].join('');
    })
    .join('');

  // The warp again, only where it floats over the weft that has been woven so far.
  const floated =
    woven > 0
      ? tag(
          'g',
          { 'clip-path': 'url(#woven)' },
          tag('use', { href: '#warp', 'clip-path': 'url(#floats)' }) +
            join(diveTops)
              .map(([shade, d]) => path(d, fill('top', shade)))
              .join('') +
            join(diveBottoms)
              .map(([shade, d]) => path(d, fill('bottom', shade)))
              .join(''),
        )
      : '';

  return tag(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: `0 0 ${ends} ${picks}`,
      width: ends * 40,
      height: picks * 40,
      preserveAspectRatio: 'xMidYMid slice',
    },
    [
      tag(
        'defs',
        {},
        defs +
          warpGroup +
          tag('clipPath', { id: 'floats' }, tag('path', { d: floats })) +
          tag('clipPath', { id: 'woven' }, tag('rect', { x: 0, y: picks - woven, width: ends, height: woven })),
      ),
      tag('rect', { width: ends, height: picks, fill: ground }),
      tag('use', { href: '#warp' }),
      weftRows,
      floated,
      beam && !bare ? tag('rect', { x: 0, y: 0, width: ends, height: 1.4, fill: beam }) : '',
    ].join(''),
  );
}
