import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from 'three';

type Colour = [number, number, number];

const PINE: Colour = [0x0f, 0x3a, 0x2d];
const GREEN: Colour = [0x1b, 0x68, 0x4c];
const WOOL: Colour = [0xe8, 0xe6, 0xda];
const MADDER: Colour = [0xb2, 0x3a, 0x2a];
const OCHRE: Colour = [0xd8, 0xa1, 0x3a];
const INDIGO: Colour = [0x27, 0x4b, 0x7a];
const LIME: Colour = [0xdf, 0xf1, 0x65];

/** Threads, colour, and the colour of the alternate picks in a toothed band. */
type Band = [number, Colour, Colour?];

// One repeat, read left to right. The camera looks down its middle.
const SETT: Band[] = [
  [12, PINE],
  [2, WOOL],
  [2, PINE],
  [5, MADDER],
  [1, OCHRE],
  [2, MADDER],
  [15, GREEN],
  [1, LIME],
  [3, GREEN],
  [2, PINE],
  [5, WOOL, PINE],
  [2, PINE],
  [4, WOOL],
  [1, INDIGO],
  [1, WOOL],
  [1, INDIGO],
  [2, WOOL],
  [6, GREEN],
  [7, PINE],
  [2, GREEN],
  [1, WOOL],
  [6, PINE],
  [2, OCHRE],
  [1, PINE],
  [6, OCHRE],
  [3, INDIGO],
  [3, OCHRE, MADDER],
  [4, INDIGO],
  [12, GREEN],
  [2, WOOL],
  [8, MADDER],
  [1, WOOL],
  [5, PINE],
  [4, GREEN, WOOL],
  [9, GREEN],
  [2, INDIGO],
];

/**
 * The weft, one colour per pick, repeating. Neighbours always differ, and the opening picks are
 * bright so the first seconds show several colours. The length divides the weave's 64 pick wrap.
 */
const WEFT_ORDER: Colour[] = [
  OCHRE, MADDER, WOOL, INDIGO, OCHRE, GREEN, WOOL, MADDER,
  PINE, OCHRE, INDIGO, WOOL, LIME, MADDER, GREEN, WOOL,
];

export const createWefts = (): Color[] =>
  WEFT_ORDER.map(([r, g, b]) => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace));

export const SETT_THREADS = SETT.reduce((sum, [count]) => sum + count, 0);

/** Row 0 holds each thread's colour and row 1 the alternate, so mipmaps average the pattern. */
export function createStripes(): DataTexture {
  const data = new Uint8Array(SETT_THREADS * 2 * 4);
  let thread = 0;
  for (const [count, colour, alternate] of SETT) {
    for (let i = 0; i < count; i++, thread++) {
      data.set([...colour, 255], thread * 4);
      data.set([...(alternate ?? colour), 255], (SETT_THREADS + thread) * 4);
    }
  }
  const texture = new DataTexture(data, SETT_THREADS, 2, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
