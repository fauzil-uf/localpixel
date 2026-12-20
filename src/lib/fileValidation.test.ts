import { describe, expect, it } from 'vitest';
import { detectFileKindFromBytes } from './fileValidation';

describe('magic byte detection', () => {
  it('detects PDF, JPEG, PNG, WebP, and AVIF headers', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
    expect(detectFileKindFromBytes(pdf)).toBe('pdf');

    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectFileKindFromBytes(jpg)).toBe('jpeg');

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectFileKindFromBytes(png)).toBe('png');

    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]);
    expect(detectFileKindFromBytes(webp)).toBe('webp');

    // ISOBMFF ftyp box at offset 4 with avif brand
    const avif = new Uint8Array([
      0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
    ]);
    expect(detectFileKindFromBytes(avif)).toBe('avif');

    const unknown = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectFileKindFromBytes(unknown)).toBe('unknown');
  });
});
