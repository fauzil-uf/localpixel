import { describe, expect, it } from 'vitest';
import {
  clampCustomMm,
  computeImagePlacement,
  MM_TO_PT,
  normalizeRotation,
  PAPER_MM,
  readJpegExifRotation,
  type RotationDegrees,
} from './imageToPdfEngine';

function buildMinimalExifJpeg(orientation: number, littleEndian: boolean): Uint8Array {
  // SOI (2) + APP1 marker (2) + length (2) + "Exif\0\0" (6) + TIFF header (8) + IFD0 count (2) + 1 entry (12) + EOI (2)
  const buf = new ArrayBuffer(36);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe1;
  view.setUint16(4, 30, false); // APP1 length (includes 2 length bytes + 28 payload bytes)

  // "Exif\0\0"
  bytes[6] = 0x45;
  bytes[7] = 0x78;
  bytes[8] = 0x69;
  bytes[9] = 0x66;
  bytes[10] = 0x00;
  bytes[11] = 0x00;

  // TIFF header at offset 12
  if (littleEndian) {
    bytes[12] = 0x49;
    bytes[13] = 0x49;
  } else {
    bytes[12] = 0x4d;
    bytes[13] = 0x4d;
  }
  view.setUint16(14, 0x002a, littleEndian);
  view.setUint32(16, 8, littleEndian); // IFD0 immediately after 8-byte TIFF header

  // IFD0 at offset 20
  view.setUint16(20, 1, littleEndian); // 1 tag entry
  view.setUint16(22, 0x0112, littleEndian); // Orientation tag
  view.setUint16(24, 3, littleEndian); // SHORT type
  view.setUint32(26, 1, littleEndian); // count = 1
  view.setUint16(30, orientation, littleEndian);

  bytes[34] = 0xff;
  bytes[35] = 0xd9;
  return bytes;
}

describe('imageToPdfEngine', () => {
  it('normalizes rotation angles to 0/90/180/270', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(360)).toBe(0);
  });

  it('clamps custom paper mm within safe bounds', () => {
    expect(clampCustomMm(215, 210)).toBe(215);
    expect(clampCustomMm(5, 210)).toBe(30);
    expect(clampCustomMm(5000, 210)).toBe(1200);
    expect(clampCustomMm(Number.NaN, 210)).toBe(210);
  });

  it('computes F4/Folio (215 × 330 mm) and custom mm page dimensions accurately', () => {
    const f4Portrait = computeImagePlacement(1000, 1500, 0, {
      pageSize: 'f4',
      margin: 'small',
      orientation: 'auto',
    });
    expect(f4Portrait.pageW).toBeCloseTo(PAPER_MM.f4[0] * MM_TO_PT, 4);
    expect(f4Portrait.pageH).toBeCloseTo(PAPER_MM.f4[1] * MM_TO_PT, 4);

    // Landscape image auto-flips F4 to landscape
    const f4Landscape = computeImagePlacement(1600, 1000, 0, {
      pageSize: 'f4',
      margin: 'none',
      orientation: 'auto',
    });
    expect(f4Landscape.pageW).toBeCloseTo(PAPER_MM.f4[1] * MM_TO_PT, 4);
    expect(f4Landscape.pageH).toBeCloseTo(PAPER_MM.f4[0] * MM_TO_PT, 4);

    // Custom paper preserves exact width × height entered by the user
    const custom = computeImagePlacement(1000, 800, 0, {
      pageSize: 'custom',
      margin: 'none',
      orientation: 'auto',
      customWidthMm: 215,
      customHeightMm: 330,
    });
    expect(custom.pageW).toBeCloseTo(215 * MM_TO_PT, 4);
    expect(custom.pageH).toBeCloseTo(330 * MM_TO_PT, 4);
  });

  it('centers rotated images inside exact page bounding boxes for all 4 rotations', () => {
    const rotations: RotationDegrees[] = [0, 90, 180, 270];

    for (const rot of rotations) {
      const p = computeImagePlacement(1200, 800, rot, {
        pageSize: 'a4',
        margin: 'small',
        orientation: 'portrait',
      });

      const rad = (p.pdfRotateDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const corners = [
        [0, 0],
        [p.drawW, 0],
        [0, p.drawH],
        [p.drawW, p.drawH],
      ].map(([u, v]) => [p.x + u * cos - v * sin, p.y + u * sin + v * cos]);

      const xs = corners.map(([cx]) => cx);
      const ys = corners.map(([, cy]) => cy);

      expect(Math.min(...xs)).toBeCloseTo(p.boxX, 5);
      expect(Math.max(...xs)).toBeCloseTo(p.boxX + p.boxW, 5);
      expect(Math.min(...ys)).toBeCloseTo(p.boxY, 5);
      expect(Math.max(...ys)).toBeCloseTo(p.boxY + p.boxH, 5);

      // Verify image stays strictly centered on the page
      expect(p.boxX).toBeCloseTo(p.pageW - (p.boxX + p.boxW), 5);
      expect(p.boxY).toBeCloseTo(p.pageH - (p.boxY + p.boxH), 5);
    }
  });

  it('reads JPEG EXIF orientation for both little-endian and big-endian headers', () => {
    expect(readJpegExifRotation(buildMinimalExifJpeg(1, true))).toBe(0);
    expect(readJpegExifRotation(buildMinimalExifJpeg(3, true))).toBe(180);
    expect(readJpegExifRotation(buildMinimalExifJpeg(6, true))).toBe(90);
    expect(readJpegExifRotation(buildMinimalExifJpeg(8, false))).toBe(270);
    // Non-JPEG / empty bytes gracefully return 0
    expect(readJpegExifRotation(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(0);
  });
});
