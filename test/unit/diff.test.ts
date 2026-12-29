import * as assert from 'node:assert/strict';
import {
  CHANGED_COLOR,
  describeDiff,
  diffImages,
  OUTSIDE_COLOR,
  type DiffResult,
  type RgbaImage,
} from '../../src/imageCompare/diff';

type Pixel = readonly [number, number, number, number];

function solid(
  width: number,
  height: number,
  pixel: Pixel,
): RgbaImage & { data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data.set(pixel, i);
  }
  return { width, height, data };
}

function setPixel(
  image: { width: number; data: Uint8ClampedArray },
  x: number,
  y: number,
  pixel: Pixel,
): void {
  image.data.set(pixel, (y * image.width + x) * 4);
}

function pixelAt(result: DiffResult, x: number, y: number): number[] {
  assert.ok(result.image);
  const i = (y * result.width + x) * 4;
  return [...result.image.slice(i, i + 4)];
}

const WHITE: Pixel = [255, 255, 255, 255];
const BLACK: Pixel = [0, 0, 0, 255];

describe('diffImages', () => {
  it('finds no differences between identical images', () => {
    const result = diffImages(solid(4, 3, WHITE), solid(4, 3, WHITE));
    assert.equal(result.identical, true);
    assert.equal(result.changed, 0);
    assert.equal(result.outside, 0);
    assert.equal(result.overlap, 12);
    assert.equal(describeDiff(result), 'No differences');
  });

  it('counts the pixels that differ and marks them magenta', () => {
    const approved = solid(10, 10, WHITE);
    const received = solid(10, 10, WHITE);
    setPixel(received, 2, 3, BLACK);
    setPixel(received, 9, 9, [255, 255, 254, 255]);
    setPixel(received, 0, 0, [255, 255, 255, 0]);
    const result = diffImages(approved, received);
    assert.equal(result.changed, 3);
    assert.equal(result.identical, false);
    assert.deepEqual(pixelAt(result, 2, 3), [...CHANGED_COLOR]);
    assert.deepEqual(pixelAt(result, 9, 9), [...CHANGED_COLOR]);
    assert.equal(describeDiff(result), '3 pixels differ (3%)');
  });

  it('draws unchanged pixels as a faded grey copy of the approved image', () => {
    const result = diffImages(solid(1, 1, [200, 100, 50, 255]), solid(1, 1, [200, 100, 50, 255]));
    const grey = Math.round(0.299 * 200 + 0.587 * 100 + 0.114 * 50);
    assert.deepEqual(pixelAt(result, 0, 0), [grey, grey, grey, Math.round(255 * 0.3)]);
  });

  it('ignores differences within the tolerance', () => {
    const approved = solid(2, 1, [100, 100, 100, 255]);
    const received = solid(2, 1, [100, 100, 100, 255]);
    setPixel(received, 0, 0, [104, 100, 100, 255]);
    setPixel(received, 1, 0, [100, 100, 110, 255]);
    assert.equal(diffImages(approved, received, { tolerance: 4 }).changed, 1);
    assert.equal(diffImages(approved, received, { tolerance: 10 }).changed, 0);
    assert.equal(diffImages(approved, received, { tolerance: 3 }).changed, 2);
    // Out-of-range tolerances are clamped.
    assert.equal(diffImages(approved, received, { tolerance: -5 }).changed, 2);
    assert.equal(diffImages(approved, received, { tolerance: 999 }).changed, 0);
  });

  it('compares the overlapping area when the sizes differ and flags the rest', () => {
    const approved = solid(4, 2, WHITE);
    const received = solid(3, 3, WHITE);
    setPixel(received, 1, 1, BLACK);
    const result = diffImages(approved, received);
    assert.equal(result.width, 4);
    assert.equal(result.height, 3);
    assert.equal(result.overlap, 6);
    assert.equal(result.changed, 1);
    // Column x=3 of the approved image (2 pixels) and row y=2 of the received image (3 pixels).
    assert.equal(result.outside, 5);
    assert.equal(result.identical, false);
    assert.deepEqual(pixelAt(result, 3, 0), [...OUTSIDE_COLOR]);
    assert.deepEqual(pixelAt(result, 0, 2), [...OUTSIDE_COLOR]);
    // Outside both images: transparent.
    assert.deepEqual(pixelAt(result, 3, 2), [0, 0, 0, 0]);
    assert.equal(
      describeDiff(result),
      '1 pixel differs (16.67%), plus 5 pixels outside the overlapping area',
    );
  });

  it('describes a size change with no other change', () => {
    const result = diffImages(solid(2, 2, WHITE), solid(2, 3, WHITE));
    assert.equal(result.changed, 0);
    assert.equal(describeDiff(result), '2 pixels outside the overlapping area');
  });

  it('can skip drawing the difference image', () => {
    const result = diffImages(solid(2, 2, WHITE), solid(2, 2, BLACK), { render: false });
    assert.equal(result.image, undefined);
    assert.equal(result.changed, 4);
  });

  it('handles empty images', () => {
    const result = diffImages(solid(0, 0, WHITE), solid(0, 0, WHITE));
    assert.equal(result.identical, true);
    const grown = diffImages(solid(0, 0, WHITE), solid(1, 1, WHITE));
    assert.equal(grown.overlap, 0);
    assert.equal(describeDiff(grown), '1 pixel outside the overlapping area');
    assert.equal(describeDiff({ ...grown, outside: 0, identical: false }), '0 pixels differ (0%)');
  });

  it('shows tiny changes as under a hundredth of a percent', () => {
    const approved = solid(200, 100, WHITE);
    const received = solid(200, 100, WHITE);
    setPixel(received, 5, 5, BLACK);
    assert.equal(describeDiff(diffImages(approved, received)), '1 pixel differs (<0.01%)');
  });

  it('groups thousands in counts', () => {
    const result = diffImages(solid(100, 20, WHITE), solid(100, 20, BLACK));
    assert.equal(describeDiff(result), '2,000 pixels differ (100%)');
  });

  it('rejects pixel buffers of the wrong size', () => {
    assert.throws(
      () => diffImages({ width: 2, height: 2, data: new Uint8ClampedArray(3) }, solid(1, 1, WHITE)),
      /approved image is 2×2 but holds 3 bytes/,
    );
    assert.throws(
      () =>
        diffImages(solid(1, 1, WHITE), { width: 1.5, height: 1, data: new Uint8ClampedArray(6) }),
      /received image/,
    );
    assert.throws(
      () =>
        diffImages(solid(1, 1, WHITE), { width: -1, height: 1, data: new Uint8ClampedArray(0) }),
      /received image/,
    );
  });
});
