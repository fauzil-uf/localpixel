export type DetectedFileKind = 'pdf' | 'jpeg' | 'png' | 'webp' | 'avif' | 'unknown';

export const FILE_LIMITS = {
  MAX_BATCH_FILES: 20,
  MAX_PDF_BYTES: 100 * 1024 * 1024, // 100 MB
  MAX_PDF_PAGES: 300,
  MAX_IMAGE_BYTES: 50 * 1024 * 1024, // 50 MB
  MAX_IMAGE_PIXELS: 50_000_000, // 50 MP
} as const;

export type ValidationErrorCode = 'FILE_TYPE' | 'FILE_TOO_LARGE' | 'TOO_MANY_FILES';

export function detectFileKindFromBytes(bytes: Uint8Array): DetectedFileKind {
  if (bytes.length < 12) return 'unknown';

  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  // ISOBMFF (AVIF / AVIS): box type 'ftyp' at bytes 4..7, then major/compatible brands
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const boxEnd = Math.min(bytes.length, 64);
    const ascii = String.fromCharCode(...bytes.slice(8, boxEnd));
    if (ascii.includes('avif') || ascii.includes('avis')) {
      return 'avif';
    }
  }

  return 'unknown';
}

export async function detectFileKind(file: File): Promise<DetectedFileKind> {
  const headerBuffer = await file.slice(0, 64).arrayBuffer();
  return detectFileKindFromBytes(new Uint8Array(headerBuffer));
}

export function isImageKind(kind: DetectedFileKind): kind is 'jpeg' | 'png' | 'webp' | 'avif' {
  return kind === 'jpeg' || kind === 'png' || kind === 'webp' || kind === 'avif';
}

export function kindToMime(kind: DetectedFileKind): string {
  switch (kind) {
    case 'pdf':
      return 'application/pdf';
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'avif':
      return 'image/avif';
    default:
      return 'application/octet-stream';
  }
}

export function kindToExt(kind: DetectedFileKind): string {
  switch (kind) {
    case 'pdf':
      return 'pdf';
    case 'jpeg':
      return 'jpg';
    case 'png':
      return 'png';
    case 'webp':
      return 'webp';
    case 'avif':
      return 'avif';
    default:
      return 'bin';
  }
}

export interface ValidatedFile {
  file: File;
  kind: DetectedFileKind;
}

export interface ValidationFailure {
  file: File;
  code: ValidationErrorCode;
  limitBytes?: number;
}

export async function validateFiles(
  incoming: File[],
  accepted: 'image' | 'pdf' | 'both',
  existingCount = 0,
): Promise<{
  valid: ValidatedFile[];
  rejected: ValidationFailure[];
  truncatedByBatchLimit: boolean;
}> {
  const remainingSlots = Math.max(0, FILE_LIMITS.MAX_BATCH_FILES - existingCount);
  const truncatedByBatchLimit = incoming.length > remainingSlots;
  const toCheck = incoming.slice(0, remainingSlots);

  const valid: ValidatedFile[] = [];
  const rejected: ValidationFailure[] = [];

  for (const file of toCheck) {
    const kind = await detectFileKind(file);

    const matchesAccepted =
      (accepted === 'pdf' && kind === 'pdf') ||
      (accepted === 'image' && isImageKind(kind)) ||
      (accepted === 'both' && (kind === 'pdf' || isImageKind(kind)));

    if (!matchesAccepted) {
      rejected.push({ file, code: 'FILE_TYPE' });
      continue;
    }

    const limitBytes =
      kind === 'pdf' ? FILE_LIMITS.MAX_PDF_BYTES : FILE_LIMITS.MAX_IMAGE_BYTES;
    if (file.size > limitBytes) {
      rejected.push({ file, code: 'FILE_TOO_LARGE', limitBytes });
      continue;
    }

    valid.push({ file, kind });
  }

  return { valid, rejected, truncatedByBatchLimit };
}

export async function probeImageDimensions(
  file: Blob,
): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }
}
