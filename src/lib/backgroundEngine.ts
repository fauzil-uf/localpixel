export type CutoutMethod = 'ai' | 'solid';
export type AiModelQuality = 'isnet_quint8' | 'isnet_fp16';
export type PhotoFrameId = 'original' | '3x4' | '4x6' | '2x3' | '1x1';
export type BgOutputFormat = 'jpeg' | 'png' | 'webp';

export interface FormalBgPreset {
  id: string;
  color: string | null; // null = transparent
  labelEn: string;
  labelId: string;
  descEn: string;
  descId: string;
  slug: string;
}

export const FORMAL_BG_PRESETS: FormalBgPreset[] = [
  {
    id: 'red_formal',
    color: '#DB1514',
    labelEn: 'Formal Red',
    labelId: 'Merah Formal',
    descEn: 'Indonesian ID, CPNS & diploma standard',
    descId: 'Standar pas foto KTP, CPNS & ijazah',
    slug: 'merah',
  },
  {
    id: 'red_studio',
    color: '#C8102E',
    labelEn: 'Deep Red',
    labelId: 'Merah Studio',
    descEn: 'Richer crimson studio tone',
    descId: 'Merah tua klasik bergaya studio',
    slug: 'merah-studio',
  },
  {
    id: 'blue_formal',
    color: '#0B63CE',
    labelEn: 'Formal Blue',
    labelId: 'Biru Formal',
    descEn: 'Official ID, CPNS & academic standard',
    descId: 'Standar pas foto KTP, CPNS & akademik',
    slug: 'biru',
  },
  {
    id: 'white_clean',
    color: '#FFFFFF',
    labelEn: 'Pure White',
    labelId: 'Putih Bersih',
    descEn: 'Passport, visa & international CV',
    descId: 'Paspor, visa & CV internasional',
    slug: 'putih',
  },
  {
    id: 'gray_studio',
    color: '#E5E7EB',
    labelEn: 'Studio Gray',
    labelId: 'Abu-abu Studio',
    descEn: 'Clean corporate & LinkedIn headshot',
    descId: 'Foto profil kerja & LinkedIn rapi',
    slug: 'abu-studio',
  },
  {
    id: 'transparent',
    color: null,
    labelEn: 'Transparent',
    labelId: 'Transparan',
    descEn: 'PNG cutout with no background',
    descId: 'PNG transparan tanpa latar belakang',
    slug: 'transparan',
  },
];

export interface PhotoFramePreset {
  id: PhotoFrameId;
  labelEn: string;
  labelId: string;
  hintEn: string;
  hintId: string;
  width: number;
  height: number;
}

export const PHOTO_FRAME_PRESETS: PhotoFramePreset[] = [
  {
    id: 'original',
    labelEn: 'Original',
    labelId: 'Asli',
    hintEn: 'No crop',
    hintId: 'Tanpa potong',
    width: 0,
    height: 0,
  },
  {
    id: '3x4',
    labelEn: '3 × 4 cm',
    labelId: '3 × 4 cm',
    hintEn: '600 × 800 px',
    hintId: '600 × 800 px',
    width: 600,
    height: 800,
  },
  {
    id: '4x6',
    labelEn: '4 × 6 cm',
    labelId: '4 × 6 cm',
    hintEn: '800 × 1200 px',
    hintId: '800 × 1200 px',
    width: 800,
    height: 1200,
  },
  {
    id: '2x3',
    labelEn: '2 × 3 cm',
    labelId: '2 × 3 cm',
    hintEn: '400 × 600 px',
    hintId: '400 × 600 px',
    width: 400,
    height: 600,
  },
  {
    id: '1x1',
    labelEn: '1 : 1',
    labelId: '1 : 1',
    hintEn: '1000 × 1000 px',
    hintId: '1000 × 1000 px',
    width: 1000,
    height: 1000,
  },
];

export interface WorkingPortrait {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  workingBlob: Blob;
}

export interface RefineOptions {
  /** -3 (tighten/erode) to +2 (expand/dilate) */
  edgeShift: number;
  /** 0 to 4 px Gaussian-like feathering */
  edgeFeather: number;
  /** Color decontamination for semi-transparent edge pixels */
  defringe: boolean;
}

export interface FrameComposeOptions {
  bgColor: string | null;
  frame: PhotoFrameId;
  zoom: number;
  offsetX: number; // -40..40 percent
  offsetY: number; // -40..40 percent
}

export class BgCutoutError extends Error {
  code: 'MODEL_FETCH_FAILED' | 'DECODE_FAILED' | 'UNKNOWN';
  constructor(code: 'MODEL_FETCH_FAILED' | 'DECODE_FAILED' | 'UNKNOWN', message: string) {
    super(message);
    this.name = 'BgCutoutError';
    this.code = code;
  }
}

const MAX_WORKING_EDGE = 1800;

/**
 * Decodes an uploaded image File into a bounded working RGBA buffer + PNG/JPEG blob
 * so both AI segmentation and interactive 60fps canvas compositing stay responsive.
 */
export async function decodeWorkingPortrait(file: File): Promise<WorkingPortrait> {
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let tempUrl: string | null = null;

  try {
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        srcW = bitmap.width;
        srcH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      tempUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = tempUrl!;
      });
      srcW = imgEl.naturalWidth;
      srcH = imgEl.naturalHeight;
    }

    if (srcW <= 0 || srcH <= 0) {
      throw new BgCutoutError('DECODE_FAILED', 'Image dimensions are invalid');
    }

    const scale = Math.min(1, MAX_WORKING_EDGE / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new BgCutoutError('DECODE_FAILED', '2D Canvas unavailable');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, width, height);
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const workingBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode working image'))),
        'image/png',
      );
    });

    canvas.width = 0;
    canvas.height = 0;

    return {
      width,
      height,
      rgba: new Uint8ClampedArray(imageData.data),
      workingBlob,
    };
  } catch (err) {
    if (err instanceof BgCutoutError) throw err;
    throw new BgCutoutError(
      'DECODE_FAILED',
      err instanceof Error ? err.message : 'Could not decode image',
    );
  } finally {
    bitmap?.close();
    if (tempUrl) URL.revokeObjectURL(tempUrl);
  }
}

/**
 * Runs 100% client-side AI foreground segmentation using @imgly/background-removal (ISNet ONNX).
 * Lazy-loaded on demand so other LocalPixel tools pay zero bundle cost.
 */
export async function computeAiCutoutAlpha(
  portrait: WorkingPortrait,
  model: AiModelQuality,
  onProgress?: (stage: 'download' | 'infer', percent: number) => void,
): Promise<Uint8ClampedArray> {
  try {
    onProgress?.('download', 5);
    const { removeBackground } = await import('@imgly/background-removal');

    const cutoutBlob = await removeBackground(portrait.workingBlob, {
      model,
      output: {
        format: 'image/png',
        quality: 1,
      },
      progress: (key: string, current: number, total: number) => {
        if (!onProgress) return;
        const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 50;
        if (key.startsWith('fetch:')) {
          onProgress('download', Math.max(5, Math.min(95, pct)));
        } else {
          onProgress('infer', Math.max(10, Math.min(99, pct)));
        }
      },
    });

    onProgress?.('infer', 98);

    // Extract alpha channel from returned PNG at exact working dimensions
    const url = URL.createObjectURL(cutoutBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode AI mask PNG'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = portrait.width;
      canvas.height = portrait.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0, portrait.width, portrait.height);
      const data = ctx.getImageData(0, 0, portrait.width, portrait.height).data;
      const alpha = new Uint8ClampedArray(portrait.width * portrait.height);
      for (let i = 0, p = 3; i < alpha.length; i++, p += 4) {
        alpha[i] = data[p];
      }
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.('infer', 100);
      return alpha;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isNetwork =
      /fetch|network|failed to load|cors|aborted|offline|resource/i.test(msg) ||
      (typeof navigator !== 'undefined' && !navigator.onLine);
    throw new BgCutoutError(isNetwork ? 'MODEL_FETCH_FAILED' : 'UNKNOWN', msg);
  }
}

/**
 * Perceptual weighted Euclidean color distance (0..~765 scale).
 */
function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const wr = 2 + rMean / 256;
  const wg = 4;
  const wb = 2 + (255 - rMean) / 256;
  return Math.sqrt(wr * dr * dr + wg * dg * dg + wb * db * db);
}

/**
 * Fast, 100% offline solid-backdrop segmentation for photos taken against a plain wall or studio backdrop.
 * Uses border-seeded BFS flood-fill against sampled upper-border swatches so enclosed regions
 * (e.g. white shirt collar on white wall) stay intact.
 *
 * @param tolerance 10..70 (default 30)
 */
export function computeSolidBackdropAlpha(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance = 30,
): Uint8ClampedArray {
  const total = width * height;
  const alpha = new Uint8ClampedArray(total);
  alpha.fill(255);
  if (width < 4 || height < 4) return alpha;

  // 1. Sample representative border swatches along top edge + upper 55% of left & right edges
  // (avoids bottom edge where clothing/shoulders meet the frame)
  const samples: Array<[number, number, number]> = [];
  const pushPx = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 20) return;
    samples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
  };

  const stepX = Math.max(1, Math.floor(width / 18));
  for (let x = 0; x < width; x += stepX) {
    pushPx(x, 0);
    pushPx(x, Math.min(height - 1, 2));
  }
  const sideMaxY = Math.floor(height * 0.55);
  const stepY = Math.max(1, Math.floor(sideMaxY / 12));
  for (let y = 0; y <= sideMaxY; y += stepY) {
    pushPx(0, y);
    pushPx(width - 1, y);
  }

  if (samples.length === 0) return alpha;

  // Build up to 5 compact cluster centroids so mild left-to-right wall lighting gradients are covered
  const swatches: Array<[number, number, number, number]> = []; // [rSum, gSum, bSum, count]
  const clusterRadius = 42;
  for (const [r, g, b] of samples) {
    let matched = false;
    for (const s of swatches) {
      const cr = s[0] / s[3];
      const cg = s[1] / s[3];
      const cb = s[2] / s[3];
      if (colorDist(r, g, b, cr, cg, cb) <= clusterRadius) {
        s[0] += r;
        s[1] += g;
        s[2] += b;
        s[3] += 1;
        matched = true;
        break;
      }
    }
    if (!matched && swatches.length < 6) {
      swatches.push([r, g, b, 1]);
    }
  }

  // Keep dominant border clusters (at least 10% of border samples, or top 2)
  swatches.sort((a, b) => b[3] - a[3]);
  const minCount = Math.max(2, Math.floor(samples.length * 0.1));
  const palette = swatches
    .filter((s, i) => i < 2 || s[3] >= minCount)
    .slice(0, 4)
    .map((s): [number, number, number] => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]);

  // Convert UI tolerance (10..65) to perceptual weighted distance threshold
  const hardThresh = tolerance * 2.25;
  const softThresh = hardThresh * 1.42;
  // Block flood-fill from jumping across crisp foreground boundaries (e.g., light wall -> white shirt collar)
  const edgeStepLimit = Math.max(24, hardThresh * 0.48);

  const minPaletteDist = (pxIdx: number): number => {
    const o = pxIdx * 4;
    if (rgba[o + 3] < 20) return 0;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    let best = Infinity;
    for (let k = 0; k < palette.length; k++) {
      const p = palette[k];
      const d = colorDist(r, g, b, p[0], p[1], p[2]);
      if (d < best) best = d;
    }
    return best;
  };

  // 2. Flood-fill from top edge and upper/side edges (leaving bottom-center torso untouched)
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    const d = minPaletteDist(idx);
    if (d <= softThresh) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
  }
  for (let y = 0; y < height; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const d = minPaletteDist(idx);

    if (d <= hardThresh) {
      alpha[idx] = 0;
    } else if (d < softThresh) {
      const t = (d - hardThresh) / Math.max(1, softThresh - hardThresh);
      // Smoothstep transition for soft anti-aliased wall edges
      const smooth = t * t * (3 - 2 * t);
      alpha[idx] = Math.round(smooth * 255);
    }

    // Only keep flooding through pixels clearly within background range
    if (d > hardThresh * 1.12) continue;

    const x = idx % width;
    const y = (idx - x) / width;
    const o = idx * 4;
    const r0 = rgba[o];
    const g0 = rgba[o + 1];
    const b0 = rgba[o + 2];

    const tryNeighbor = (nx: number, ny: number) => {
      const nIdx = ny * width + nx;
      if (visited[nIdx]) return;
      const no = nIdx * 4;
      const step = colorDist(r0, g0, b0, rgba[no], rgba[no + 1], rgba[no + 2]);
      if (step > edgeStepLimit) return;
      const nd = minPaletteDist(nIdx);
      if (nd <= softThresh) {
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    };

    if (x > 0) tryNeighbor(x - 1, y);
    if (x + 1 < width) tryNeighbor(x + 1, y);
    if (y > 0) tryNeighbor(x, y - 1);
    if (y + 1 < height) tryNeighbor(x, y + 1);
  }

  return alpha;
}

/**
 * Separable 1D morphological erode/dilate pass on an alpha channel.
 */
function morphAlpha(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  mode: 'erode' | 'dilate',
): Uint8ClampedArray {
  if (radius <= 0) return src;
  const r = Math.min(4, Math.round(radius));
  const tmp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      let best = mode === 'erode' ? 255 : 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const v = src[rowOff + kx];
        if (mode === 'erode' ? v < best : v > best) best = v;
      }
      tmp[rowOff + x] = best;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x++) {
      let best = mode === 'erode' ? 255 : 0;
      for (let ky = y0; ky <= y1; ky++) {
        const v = tmp[ky * width + x];
        if (mode === 'erode' ? v < best : v > best) best = v;
      }
      dst[y * width + x] = best;
    }
  }

  return dst;
}

/**
 * Separable box blur (2 passes approximates Gaussian) for smooth studio edge feathering.
 */
function blurAlpha(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  const r = Math.min(4, Math.round(radius));
  if (r <= 0) return src;

  let cur = src;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Uint8ClampedArray(cur.length);
    const dst = new Uint8ClampedArray(cur.length);

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      let sum = 0;
      let count = 0;
      for (let kx = 0; kx <= Math.min(width - 1, r); kx++) {
        sum += cur[rowOff + kx];
        count++;
      }
      for (let x = 0; x < width; x++) {
        tmp[rowOff + x] = Math.round(sum / count);
        const removeIdx = x - r;
        const addIdx = x + r + 1;
        if (removeIdx >= 0) {
          sum -= cur[rowOff + removeIdx];
          count--;
        }
        if (addIdx < width) {
          sum += cur[rowOff + addIdx];
          count++;
        }
      }
    }

    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = 0; ky <= Math.min(height - 1, r); ky++) {
        sum += tmp[ky * width + x];
        count++;
      }
      for (let y = 0; y < height; y++) {
        dst[y * width + x] = Math.round(sum / count);
        const removeY = y - r;
        const addY = y + r + 1;
        if (removeY >= 0) {
          sum -= tmp[removeY * width + x];
          count--;
        }
        if (addY < height) {
          sum += tmp[addY * width + x];
          count++;
        }
      }
    }

    cur = dst;
  }

  return cur;
}

/**
 * Applies manual brush overrides, edge shift (tighten/expand), and feather smoothing to base alpha.
 */
export function refineAlphaMask(
  baseAlpha: Uint8ClampedArray,
  width: number,
  height: number,
  options: Pick<RefineOptions, 'edgeShift' | 'edgeFeather'>,
  manualMask?: Uint8Array | null,
): Uint8ClampedArray {
  let alpha: Uint8ClampedArray = new Uint8ClampedArray(baseAlpha);

  // Merge manual brush overrides before edge feathering so hand-painted edges blend smoothly
  if (manualMask && manualMask.length === alpha.length) {
    for (let i = 0; i < alpha.length; i++) {
      if (manualMask[i] === 1) alpha[i] = 255;
      else if (manualMask[i] === 2) alpha[i] = 0;
    }
  }

  // Integer + fractional edge shift
  const shift = Math.max(-3, Math.min(2, options.edgeShift));
  const absShift = Math.abs(shift);
  const intRadius = Math.floor(absShift);
  const frac = absShift - intRadius;

  if (intRadius > 0) {
    alpha = morphAlpha(alpha, width, height, intRadius, shift < 0 ? 'erode' : 'dilate');
  }
  if (frac > 0.05) {
    const stepped = morphAlpha(alpha, width, height, 1, shift < 0 ? 'erode' : 'dilate');
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = Math.round(alpha[i] * (1 - frac) + stepped[i] * frac);
    }
  }

  // Feathering (only softens edge band cleanly)
  if (options.edgeFeather > 0) {
    const blurred = blurAlpha(alpha, width, height, options.edgeFeather);
    // Keep solid interior fully opaque and far exterior fully transparent
    for (let i = 0; i < alpha.length; i++) {
      const orig = alpha[i];
      const b = blurred[i];
      if (orig === 255 && b > 245) alpha[i] = 255;
      else if (orig === 0 && b < 10) alpha[i] = 0;
      else alpha[i] = b;
    }
  }

  return alpha;
}

/**
 * Color decontamination (defringe): replaces leaked old-background color in semi-transparent
 * boundary pixels (4 < alpha < 245) with the weighted average of nearby solid foreground pixels.
 * Dramatically eliminates white/blue fringes around dark hair when placed on formal red backgrounds.
 */
export function defringeForegroundRgba(
  sourceRgba: Uint8ClampedArray,
  refinedAlpha: Uint8ClampedArray,
  width: number,
  height: number,
  enabled: boolean,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba.length);

  for (let i = 0, p = 0; i < refinedAlpha.length; i++, p += 4) {
    out[p] = sourceRgba[p];
    out[p + 1] = sourceRgba[p + 1];
    out[p + 2] = sourceRgba[p + 2];
    out[p + 3] = refinedAlpha[i];
  }

  if (!enabled) return out;

  const searchR = 4;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const a = refinedAlpha[idx];
      if (a <= 4 || a >= 246) continue;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let wSum = 0;

      const y0 = Math.max(0, y - searchR);
      const y1 = Math.min(height - 1, y + searchR);
      const x0 = Math.max(0, x - searchR);
      const x1 = Math.min(width - 1, x + searchR);

      for (let ky = y0; ky <= y1; ky++) {
        const kRow = ky * width;
        for (let kx = x0; kx <= x1; kx++) {
          const kIdx = kRow + kx;
          const ka = refinedAlpha[kIdx];
          if (ka < 240) continue;
          const dx = kx - x;
          const dy = ky - y;
          const w = 1 / (1 + dx * dx + dy * dy);
          const kp = kIdx * 4;
          rSum += sourceRgba[kp] * w;
          gSum += sourceRgba[kp + 1] * w;
          bSum += sourceRgba[kp + 2] * w;
          wSum += w;
        }
      }

      if (wSum > 0) {
        const p = idx * 4;
        // Blend strength is stronger the more semi-transparent the boundary pixel is
        const strength = Math.min(0.92, (255 - a) / 215);
        const fgR = rSum / wSum;
        const fgG = gSum / wSum;
        const fgB = bSum / wSum;
        out[p] = Math.round(sourceRgba[p] * (1 - strength) + fgR * strength);
        out[p + 1] = Math.round(sourceRgba[p + 1] * (1 - strength) + fgG * strength);
        out[p + 2] = Math.round(sourceRgba[p + 2] * (1 - strength) + fgB * strength);
      }
    }
  }

  return out;
}

/**
 * Builds an offscreen foreground canvas (transparent background, refined + defringed pixels).
 */
export function buildForegroundCanvas(
  sourceRgba: Uint8ClampedArray,
  baseAlpha: Uint8ClampedArray,
  width: number,
  height: number,
  refine: RefineOptions,
  manualMask?: Uint8Array | null,
): HTMLCanvasElement {
  const refinedAlpha = refineAlphaMask(baseAlpha, width, height, refine, manualMask);
  const fgRgba = defringeForegroundRgba(sourceRgba, refinedAlpha, width, height, refine.defringe);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = new ImageData(new Uint8ClampedArray(fgRgba), width, height);
    ctx.putImageData(imgData, 0, 0);
  }
  return canvas;
}

export function computeFrameDimensions(
  srcWidth: number,
  srcHeight: number,
  frame: PhotoFrameId,
): { width: number; height: number } {
  const preset = PHOTO_FRAME_PRESETS.find((f) => f.id === frame);
  if (!preset || frame === 'original' || preset.width === 0 || preset.height === 0) {
    return { width: srcWidth, height: srcHeight };
  }
  return { width: preset.width, height: preset.height };
}

/**
 * Computes cover-fit draw rectangle inside target frame with zoom & X/Y offset.
 */
export function computeCoverDrawRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
): { dx: number; dy: number; dw: number; dh: number } {
  const baseScale = Math.max(dstW / srcW, dstH / srcH);
  const safeZoom = Math.max(0.85, Math.min(2.5, zoom));
  const dw = srcW * baseScale * safeZoom;
  const dh = srcH * baseScale * safeZoom;
  const dx = (dstW - dw) / 2 + (offsetX / 100) * dstW;
  const dy = (dstH - dh) / 2 + (offsetY / 100) * dstH;
  return { dx, dy, dw, dh };
}

/**
 * Composites the refined foreground onto the selected formal background & target frame size.
 * Fast enough (< 3 ms) for live 60 FPS interactive slider & color swatch updates.
 */
export function renderCompositeToCanvas(
  targetCanvas: HTMLCanvasElement,
  foregroundCanvas: HTMLCanvasElement,
  options: FrameComposeOptions,
): { width: number; height: number } {
  const { width, height } = computeFrameDimensions(
    foregroundCanvas.width,
    foregroundCanvas.height,
    options.frame,
  );
  if (targetCanvas.width !== width) targetCanvas.width = width;
  if (targetCanvas.height !== height) targetCanvas.height = height;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return { width, height };

  ctx.clearRect(0, 0, width, height);

  if (options.bgColor) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const { dx, dy, dw, dh } = computeCoverDrawRect(
    foregroundCanvas.width,
    foregroundCanvas.height,
    width,
    height,
    options.zoom,
    options.offsetX,
    options.offsetY,
  );
  ctx.drawImage(foregroundCanvas, dx, dy, dw, dh);

  return { width, height };
}

/**
 * Renders the original unedited photo into the same target frame/zoom/offset
 * so Before/After comparison lines up pixel-for-pixel even when cropped to 3×4 or 4×6.
 */
export function renderOriginalFramedCanvas(
  sourceRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: FrameComposeOptions,
): HTMLCanvasElement {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d');
  if (sCtx) {
    sCtx.putImageData(new ImageData(new Uint8ClampedArray(sourceRgba), srcW, srcH), 0, 0);
  }

  const outCanvas = document.createElement('canvas');
  const { width, height } = computeFrameDimensions(srcW, srcH, options.frame);
  outCanvas.width = width;
  outCanvas.height = height;
  const oCtx = outCanvas.getContext('2d');
  if (oCtx) {
    oCtx.fillStyle = '#0f172a';
    oCtx.fillRect(0, 0, width, height);
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    const { dx, dy, dw, dh } = computeCoverDrawRect(
      srcW,
      srcH,
      width,
      height,
      options.zoom,
      options.offsetX,
      options.offsetY,
    );
    oCtx.drawImage(srcCanvas, dx, dy, dw, dh);
  }
  srcCanvas.width = 0;
  srcCanvas.height = 0;
  return outCanvas;
}

export async function exportCompositeBlob(
  foregroundCanvas: HTMLCanvasElement,
  compose: FrameComposeOptions,
  format: BgOutputFormat,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number; mime: string }> {
  const effectiveFormat: BgOutputFormat =
    compose.bgColor === null && format === 'jpeg' ? 'png' : format;
  const mime =
    effectiveFormat === 'png'
      ? 'image/png'
      : effectiveFormat === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  const outCanvas = document.createElement('canvas');
  const { width, height } = renderCompositeToCanvas(outCanvas, foregroundCanvas, compose);

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Export encoding failed'))),
      mime,
      effectiveFormat === 'png' ? undefined : Math.max(0.5, Math.min(1, quality / 100)),
    );
  });

  outCanvas.width = 0;
  outCanvas.height = 0;
  return { blob, width, height, mime };
}

export function buildBackgroundOutputName(
  originalName: string,
  bgColor: string | null,
  frame: PhotoFrameId,
  format: BgOutputFormat,
): string {
  const base = originalName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'photo';

  const preset = FORMAL_BG_PRESETS.find(
    (p) => (p.color?.toLowerCase() ?? null) === (bgColor?.toLowerCase() ?? null),
  );
  const colorTag = preset ? preset.slug : bgColor ? bgColor.replace('#', '').toLowerCase() : 'transparan';
  const frameTag = frame === 'original' ? '' : `-${frame}`;
  const ext = bgColor === null && format === 'jpeg' ? 'png' : format === 'jpeg' ? 'jpg' : format;

  return `${base}-bg-${colorTag}${frameTag}.${ext}`;
}
