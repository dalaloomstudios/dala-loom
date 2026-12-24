/** drawdown[pick][end]: 1 means the warp end lies over the weft pick. */
export type Drawdown = readonly (readonly (0 | 1)[])[];

function draft(ends: number, picks: number, warpOver: (pick: number, end: number) => boolean): Drawdown {
  return Array.from({ length: picks }, (_, pick) =>
    Array.from({ length: ends }, (_, end) => (warpOver(pick, end) ? 1 : 0)),
  );
}

const plainWeave = (ends: number, picks: number) => draft(ends, picks, (pick, end) => (pick + end) % 2 === 0);

const twill = (ends: number, picks: number) => draft(ends, picks, (pick, end) => (pick + end) % 4 < 2);

/** 2/2 twill that reverses, with a half step break, every four ends. */
const herringbone = (ends: number, picks: number) =>
  draft(ends, picks, (pick, end) => {
    const step = Math.floor(end / 4) % 2 === 0 ? end % 4 : 5 - (end % 4);
    return (pick + step) % 4 < 2;
  });

/** Undyed yarn. */
const WOOL = '#e8e6da';
const SAGE = '#9abd9f';
/** Pale yarns shade toward a deeper tone of their own. Black turns them muddy. */
export const paleShades: Record<string, string> = { [WOOL]: '#b9b5a4', [SAGE]: '#5b8266' };

export interface SwatchSpec {
  drawdown: Drawdown;
  /** One colour, or a stripe repeat across the ends. */
  warp: string | string[];
  weft: string;
  /** Seen through the gaps between threads. */
  ground: string;
  /** Picks already woven, counted from the bottom. */
  woven?: number;
  /** Warp width as a share of the thread spacing. */
  gauge?: number;
  /** Colour of the bar across the top of an unfinished piece. */
  beam?: string;
}

/** Every swatch on the site. Each is built once as /weave/<name>.svg. */
export const swatches = {
  plain: {
    drawdown: plainWeave(24, 11),
    warp: [WOOL, WOOL, WOOL, WOOL, '#a8402f', WOOL, '#a8402f'],
    weft: SAGE,
    ground: '#35483a',
  },
  twill: { drawdown: twill(24, 11), warp: '#2d5586', weft: WOOL, ground: '#121f33' },
  herringbone: { drawdown: herringbone(24, 11), warp: '#d29a33', weft: '#8f2f23', ground: '#2b160f' },
  'apps-qrda': { drawdown: twill(26, 18), warp: '#1f6a4f', weft: '#173d31', ground: '#08201a' },
  // Standalone images cannot read the page's custom properties, so these are literal colours.
  'apps-loom': {
    drawdown: plainWeave(26, 17),
    warp: WOOL,
    weft: '#a63628',
    ground: '#0f3a2d',
    woven: 5,
    gauge: 0.64,
    beam: '#08231a',
  },
} satisfies Record<string, SwatchSpec>;

export type SwatchName = keyof typeof swatches;

/** Swatches that are woven on scroll also get a `<name>-warp.svg` to weave onto. */
export const scrubbed = ['plain', 'twill', 'herringbone'] as const satisfies readonly SwatchName[];
export type ScrubbedName = (typeof scrubbed)[number];
