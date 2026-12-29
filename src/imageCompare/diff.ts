/**
 * Pixel difference between two images. Pure code with no `vscode` or DOM import: the webview
 * bundles it to draw the Difference mode, and the unit tests run it directly.
 */

/** RGBA pixels, 4 bytes per pixel, row by row, as `ImageData` holds them. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

export interface DiffOptions {
  /**
   * How far apart two pixels may be and still count as the same: the largest allowed difference
   * in any one channel (red, green, blue or alpha), from 0 (exact) to 255.
   */
  readonly tolerance?: number;
  /** Also draw the difference image. Defaults to `true`. */
  readonly render?: boolean;
}

export interface DiffResult {
  /** Size of the difference image: the larger width and the larger height of the two images. */
  readonly width: number;
  readonly height: number;
  /** Pixels inside both images. */
  readonly overlap: number;
  /** Pixels inside both images that differ by more than the tolerance. */
  readonly changed: number;
  /** Pixels inside one image only, when the sizes differ. They always count as different. */
  readonly outside: number;
  /** `true` when nothing differs: same size and no changed pixels. */
  readonly identical: boolean;
  /** The difference image as RGBA bytes, when `render` was not `false`. */
  readonly image?: Uint8ClampedArray;
}

/** Changed pixels: magenta. */
export const CHANGED_COLOR: readonly [number, number, number, number] = [255, 0, 255, 255];
/** Pixels inside one image only: amber. */
export const OUTSIDE_COLOR: readonly [number, number, number, number] = [255, 170, 0, 200];
/** How much of an unchanged approved pixel shows through, so the changes stand out. */
export const UNCHANGED_ALPHA = 0.3;

/**
 * Compares `approved` with `received`, aligned at the top-left corner.
 *
 * In the difference image, changed pixels are magenta, pixels inside one image only are amber, and
 * unchanged pixels are a faded grey copy of the approved image.
 */
export function diffImages(
  approved: RgbaImage,
  received: RgbaImage,
  options: DiffOptions = {},
): DiffResult {
  checkImage(approved, 'approved');
  checkImage(received, 'received');
  const tolerance = Math.min(255, Math.max(0, options.tolerance ?? 0));
  const render = options.render ?? true;

  const width = Math.max(approved.width, received.width);
  const height = Math.max(approved.height, received.height);
  const image = render ? new Uint8ClampedArray(width * height * 4) : undefined;
  const a = approved.data;
  const b = received.data;

  let changed = 0;
  let outside = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inA = x < approved.width && y < approved.height;
      const inB = x < received.width && y < received.height;
      const out = (y * width + x) * 4;
      if (inA && inB) {
        const i = (y * approved.width + x) * 4;
        const j = (y * received.width + x) * 4;
        const delta = Math.max(
          Math.abs(Number(a[i]) - Number(b[j])),
          Math.abs(Number(a[i + 1]) - Number(b[j + 1])),
          Math.abs(Number(a[i + 2]) - Number(b[j + 2])),
          Math.abs(Number(a[i + 3]) - Number(b[j + 3])),
        );
        if (delta > tolerance) {
          changed++;
          image?.set(CHANGED_COLOR, out);
        } else if (image) {
          const grey = Math.round(
            0.299 * Number(a[i]) + 0.587 * Number(a[i + 1]) + 0.114 * Number(a[i + 2]),
          );
          image[out] = grey;
          image[out + 1] = grey;
          image[out + 2] = grey;
          image[out + 3] = Math.round(Number(a[i + 3]) * UNCHANGED_ALPHA);
        }
      } else if (inA || inB) {
        outside++;
        image?.set(OUTSIDE_COLOR, out);
      }
    }
  }

  const overlap =
    Math.min(approved.width, received.width) * Math.min(approved.height, received.height);
  const result: DiffResult = {
    width,
    height,
    overlap,
    changed,
    outside,
    identical: changed === 0 && outside === 0,
  };
  return image ? { ...result, image } : result;
}

/** A short summary such as `120 pixels differ (0.75%)` or `No differences`. */
export function describeDiff(result: DiffResult): string {
  if (result.identical) {
    return 'No differences';
  }
  const parts: string[] = [];
  if (result.changed > 0 || result.outside === 0) {
    const percent = result.overlap === 0 ? 0 : (result.changed / result.overlap) * 100;
    parts.push(
      `${plural(result.changed, 'pixel differs', 'pixels differ')} (${formatPercent(percent)})`,
    );
  }
  if (result.outside > 0) {
    parts.push(`${plural(result.outside, 'pixel', 'pixels')} outside the overlapping area`);
  }
  return parts.join(', plus ');
}

function formatPercent(percent: number): string {
  if (percent > 0 && percent < 0.01) {
    return '<0.01%';
  }
  return `${percent.toFixed(2).replace(/\.?0+$/, '')}%`;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

function checkImage(image: RgbaImage, label: string): void {
  if (
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width < 0 ||
    image.height < 0 ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new Error(
      `The ${label} image is ${String(image.width)}×${String(image.height)} but holds ${String(image.data.length)} bytes.`,
    );
  }
}
