import { describe, expect, it } from 'vitest';
import {
  buildOutputFileName,
  formatBytes,
  formatSavingsPercent,
  parsePageRange,
  resolveCustomFileName,
  sanitizeFileName,
} from './format';

describe('format utilities', () => {
  it('formats bytes using KB (0 decimals) and MB (1 decimal)', () => {
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(2048, 'en')).toBe('2 KB');
    expect(formatBytes(500 * 1024, 'en')).toBe('500 KB');
    expect(formatBytes(2.4 * 1024 * 1024, 'en')).toBe('2.4 MB');
  });

  it('computes savings percentage with minus sign when smaller', () => {
    expect(formatSavingsPercent(1000, 250)).toBe(-75);
    expect(formatSavingsPercent(1000, 1000)).toBe(0);
    expect(formatSavingsPercent(0, 100)).toBe(0);
  });

  it('sanitizes filenames and preserves extensions', () => {
    expect(sanitizeFileName('../secret/report:2026?.pdf')).toBe('.._secret_report_2026_.pdf');
    expect(buildOutputFileName('passport.PNG', 'compressed', 'jpg')).toBe(
      'passport-compressed.jpg',
    );
  });

  it('resolves custom filenames safely without doubling extensions', () => {
    expect(resolveCustomFileName('', 'foto-bg-merah-3x4.jpg', 'jpg')).toBe('foto-bg-merah-3x4.jpg');
    expect(resolveCustomFileName('PasFoto_Fauzil_3x4', 'foto-bg-merah-3x4.jpg', 'jpg')).toBe(
      'PasFoto_Fauzil_3x4.jpg',
    );
    expect(resolveCustomFileName('PasFoto_Fauzil_3x4.JPG', 'foto-bg-merah-3x4.jpg', 'jpg')).toBe(
      'PasFoto_Fauzil_3x4.jpg',
    );
    expect(resolveCustomFileName('CV/Fauzil:2026', 'localpixel-merged.pdf', 'pdf')).toBe(
      'CV_Fauzil_2026.pdf',
    );
  });

  it('parses PDF page ranges accurately', () => {
    expect(parsePageRange('', 5)).toEqual([0, 1, 2, 3, 4]);
    expect(parsePageRange('1-3, 5', 5)).toEqual([0, 1, 2, 4]);
    expect(parsePageRange('3, 1, 2-3', 5)).toEqual([0, 1, 2]);
    expect(parsePageRange('0-2', 5)).toBeNull();
    expect(parsePageRange('4-2', 5)).toBeNull();
    expect(parsePageRange('1-6', 5)).toBeNull();
    expect(parsePageRange('abc', 5)).toBeNull();
  });
});
