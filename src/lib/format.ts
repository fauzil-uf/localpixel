export function formatBytes(bytes: number, locale = 'en'): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(Math.round(kb));
    return `${formatted} KB`;
  }
  const mb = kb / 1024;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(mb);
  return `${formatted} MB`;
}

export function formatSavingsPercent(before: number, after: number): number {
  if (before <= 0) return 0;
  return Math.round(((after - before) / before) * 100);
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  const base = cleaned.length > 0 ? cleaned : 'file';
  if (base.length <= 120) return base;
  const dot = base.lastIndexOf('.');
  if (dot > 0 && base.length - dot <= 10) {
    const ext = base.slice(dot);
    return base.slice(0, 120 - ext.length) + ext;
  }
  return base.slice(0, 120);
}

export function splitFileName(name: string): { stem: string; ext: string } {
  const safe = sanitizeFileName(name);
  const dot = safe.lastIndexOf('.');
  if (dot <= 0) return { stem: safe, ext: '' };
  return { stem: safe.slice(0, dot), ext: safe.slice(dot + 1).toLowerCase() };
}

export function buildOutputFileName(
  originalName: string,
  suffix: 'compressed' | 'resized' | 'converted' | 'merged' | 'pages',
  targetExt?: string,
): string {
  const { stem, ext } = splitFileName(originalName);
  const finalExt = (targetExt ?? ext) || 'bin';
  return sanitizeFileName(`${stem}-${suffix}.${finalExt}`);
}

/**
 * Resolves a user-entered custom filename (stem or full name) while keeping the required
 * output extension, preventing duplicate extensions like ".jpg.jpg", and falling back cleanly
 * to `defaultName` when empty.
 */
export function resolveCustomFileName(
  customInput: string,
  defaultName: string,
  requiredExt?: string,
): string {
  const { ext: fallbackExt } = splitFileName(defaultName);
  const ext = (requiredExt ?? fallbackExt).replace(/^\.+/, '').toLowerCase();
  const trimmed = customInput.trim();
  if (!trimmed) {
    return sanitizeFileName(defaultName);
  }
  const suffix = ext ? `.${ext}` : '';
  const withoutMatchingExt =
    suffix && trimmed.toLowerCase().endsWith(suffix)
      ? trimmed.slice(0, -suffix.length).trim()
      : trimmed;
  if (!withoutMatchingExt) {
    return sanitizeFileName(defaultName);
  }
  return sanitizeFileName(ext ? `${withoutMatchingExt}.${ext}` : withoutMatchingExt);
}

export function middleTruncate(text: string, maxLength = 34): string {
  if (text.length <= maxLength) return text;
  const keepStart = Math.ceil((maxLength - 3) * 0.6);
  const keepEnd = Math.floor((maxLength - 3) * 0.4);
  return `${text.slice(0, keepStart)}...${text.slice(text.length - keepEnd)}`;
}

/**
 * Parse a 1-indexed page range string like "1-3, 5, 7-9" into sorted unique page indices (0-indexed).
 * Returns null if input is invalid.
 */
export function parsePageRange(input: string, totalPages: number): number[] | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }

  const pages = new Set<number>();
  const parts = trimmed.split(',');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) return null;

    if (part.includes('-')) {
      const bounds = part.split('-').map((s) => s.trim());
      if (bounds.length !== 2) return null;
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 1 ||
        end < start ||
        end > totalPages
      ) {
        return null;
      }
      for (let p = start; p <= end; p++) {
        pages.add(p - 1);
      }
    } else {
      const page = Number(part);
      if (!Number.isInteger(page) || page < 1 || page > totalPages) {
        return null;
      }
      pages.add(page - 1);
    }
  }

  if (pages.size === 0) return null;
  return Array.from(pages).sort((a, b) => a - b);
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} s`;
  const m = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${m}m ${rem}s`;
}
