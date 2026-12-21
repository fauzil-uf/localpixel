import { describe, expect, it } from 'vitest';
import {
  buildBackgroundOutputName,
  computeCoverDrawRect,
  computeFrameDimensions,
  computeSolidBackdropAlpha,
  defringeForegroundRgba,
  refineAlphaMask,
} from './backgroundEngine';

describe('backgroundEngine', () => {
  it('removes plain border backdrop while keeping enclosed subject and white collar intact', () => {
    const w = 24;
    const h = 24;
    const rgba = new Uint8ClampedArray(w * h * 4);

    // Fill entire canvas with light neutral studio wall (#e8edf2)
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = 232;
      rgba[i * 4 + 1] = 237;
      rgba[i * 4 + 2] = 242;
      rgba[i * 4 + 3] = 255;
    }

    // Draw dark blazer/head silhouette in center (x: 6..17, y: 5..23)
    for (let y = 5; y < h; y++) {
      for (let x = 6; x <= 17; x++) {
        const o = (y * w + x) * 4;
        rgba[o] = 28;
        rgba[o + 1] = 35;
        rgba[o + 2] = 48;
      }
    }

    // Draw enclosed white shirt collar inside the dark blazer (x: 10..13, y: 14..18)
    for (let y = 14; y <= 18; y++) {
      for (let x = 10; x <= 13; x++) {
        const o = (y * w + x) * 4;
        rgba[o] = 235;
        rgba[o + 1] = 238;
        rgba[o + 2] = 242;
      }
    }

    const alpha = computeSolidBackdropAlpha(rgba, w, h, 28);

    // Corner wall removed
    expect(alpha[0]).toBe(0);
    expect(alpha[w - 1]).toBe(0);
    // Dark blazer preserved
    expect(alpha[10 * w + 10]).toBe(255);
    // Enclosed white collar inside blazer MUST stay opaque (not punched through!)
    expect(alpha[16 * w + 11]).toBe(255);
  });

  it('applies manual brush overrides and edge tightening cleanly', () => {
    const w = 10;
    const h = 10;
    const base = new Uint8ClampedArray(w * h);
    for (let y = 2; y <= 7; y++) {
      for (let x = 2; x <= 7; x++) {
        base[y * w + x] = 255;
      }
    }
    const manual = new Uint8Array(w * h);
    manual[0] = 1; // force keep top-left corner
    manual[5 * w + 5] = 2; // force erase center

    const noShift = refineAlphaMask(base, w, h, { edgeShift: 0, edgeFeather: 0 }, manual);
    expect(noShift[0]).toBe(255);
    expect(noShift[5 * w + 5]).toBe(0);

    const eroded = refineAlphaMask(base, w, h, { edgeShift: -1, edgeFeather: 0 });
    expect(eroded[2 * w + 2]).toBe(0); // outer border tightened
    expect(eroded[4 * w + 4]).toBe(255); // interior intact
  });

  it('defringes semi-transparent boundary pixels toward adjacent foreground color', () => {
    const w = 6;
    const h = 6;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const alpha = new Uint8ClampedArray(w * h);

    // Left half solid dark hair (20, 20, 25), column 3 semi-transparent white-contaminated halo (220, 220, 220)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const o = idx * 4;
        if (x < 3) {
          rgba[o] = 20;
          rgba[o + 1] = 20;
          rgba[o + 2] = 25;
          rgba[o + 3] = 255;
          alpha[idx] = 255;
        } else if (x === 3) {
          rgba[o] = 220;
          rgba[o + 1] = 220;
          rgba[o + 2] = 220;
          rgba[o + 3] = 128;
          alpha[idx] = 128;
        }
      }
    }

    const defringed = defringeForegroundRgba(rgba, alpha, w, h, true);
    const haloOffset = (3 * w + 3) * 4;
    // Defringed RGB should drop significantly closer to dark hair (20) than pale wall (220)
    expect(defringed[haloOffset]).toBeLessThan(120);
    expect(defringed[haloOffset + 3]).toBe(128);
  });

  it('computes Indonesian formal pas foto frame dimensions and output filenames', () => {
    expect(computeFrameDimensions(1200, 1600, 'original')).toEqual({ width: 1200, height: 1600 });
    expect(computeFrameDimensions(1200, 1600, '3x4')).toEqual({ width: 600, height: 800 });
    expect(computeFrameDimensions(1200, 1600, '4x6')).toEqual({ width: 800, height: 1200 });
    expect(computeFrameDimensions(1200, 1600, '2x3')).toEqual({ width: 400, height: 600 });
    expect(computeFrameDimensions(1200, 1600, '1x1')).toEqual({ width: 1000, height: 1000 });

    const rect = computeCoverDrawRect(1000, 1000, 600, 800, 1, 0, 0);
    expect(rect.dw).toBe(800);
    expect(rect.dh).toBe(800);
    expect(rect.dx).toBe(-100);
    expect(rect.dy).toBe(0);

    expect(buildBackgroundOutputName('foto-diri.png', '#DB1514', '3x4', 'jpeg')).toBe(
      'foto-diri-bg-merah-3x4.jpg',
    );
    expect(buildBackgroundOutputName('foto-diri.jpg', '#0B63CE', '4x6', 'jpeg')).toBe(
      'foto-diri-bg-biru-4x6.jpg',
    );
    expect(buildBackgroundOutputName('foto-diri.jpg', null, 'original', 'jpeg')).toBe(
      'foto-diri-bg-transparan.png',
    );
  });
});
