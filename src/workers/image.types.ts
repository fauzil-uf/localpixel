import type { CompressionPreset } from '../components/shared/PresetCards';

export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'avif';

export interface CompressImageRequest {
  type: 'compress';
  id: string;
  buffer: ArrayBuffer;
  inputMime: string;
  inputFormat: ImageFormat;
  outputFormat: ImageFormat | 'same';
  mode: 'preset' | 'target' | 'manual';
  preset: CompressionPreset;
  manualQuality: number;
  targetBytes?: number;
  reduceColors?: boolean;
  backgroundHex?: string;
  resizeMaxEdge?: number;
  skipWasm?: boolean;
}

export interface ResizeImageRequest {
  type: 'resize';
  id: string;
  buffer: ArrayBuffer;
  inputMime: string;
  inputFormat: ImageFormat;
  outputFormat: ImageFormat | 'same';
  targetWidth: number;
  targetHeight: number;
  quality: number;
  backgroundHex?: string;
  skipWasm?: boolean;
}

export interface ConvertImageRequest {
  type: 'convert';
  id: string;
  buffer: ArrayBuffer;
  inputMime: string;
  inputFormat: ImageFormat;
  outputFormat: ImageFormat;
  quality: number;
  backgroundHex: string;
  skipWasm?: boolean;
}

export type ImageWorkerRequest =
  | CompressImageRequest
  | ResizeImageRequest
  | ConvertImageRequest;

export interface ImageWorkerProgress {
  type: 'progress';
  id: string;
  percent: number;
}

export interface ImageWorkerSuccess {
  type: 'result';
  id: string;
  buffer: ArrayBuffer;
  mime: string;
  format: ImageFormat;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  ssimScore: number | null;
  qualityUsed: number | null;
  noSavings: boolean;
  scaledToHitTarget?: boolean;
  elapsedMs: number;
}

export interface ImageWorkerError {
  type: 'error';
  id: string;
  code: 'IMAGE_DECODE' | 'OUT_OF_MEMORY' | 'UNKNOWN';
  message: string;
}

export type ImageWorkerResponse =
  | ImageWorkerProgress
  | ImageWorkerSuccess
  | ImageWorkerError;
