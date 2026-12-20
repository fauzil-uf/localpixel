import type {
  ImageWorkerRequest,
  ImageWorkerResponse,
  ImageWorkerSuccess,
} from '../workers/image.types';
import { processImageInMainThreadFallback } from './imageFallbackEngine';

export interface ActiveImageJob {
  promise: Promise<ImageWorkerSuccess>;
  cancel: () => void;
}

function runSingleWorkerAttempt(
  request: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): { promise: Promise<ImageWorkerSuccess>; terminate: () => void } {
  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/image.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch (syncErr) {
    return {
      promise: Promise.reject(
        syncErr instanceof Error ? syncErr : new Error('Worker instantiation blocked'),
      ),
      terminate: () => {},
    };
  }

  let settled = false;
  let rejectFn: ((err: Error) => void) | null = null;

  const promise = new Promise<ImageWorkerSuccess>((resolve, reject) => {
    rejectFn = reject;

    worker.onmessage = (event: MessageEvent<ImageWorkerResponse>) => {
      const msg = event.data;
      if (msg.id !== request.id) return;

      if (msg.type === 'progress') {
        onProgress?.(msg.percent);
      } else if (msg.type === 'result') {
        settled = true;
        worker.terminate();
        resolve(msg);
      } else if (msg.type === 'error') {
        settled = true;
        worker.terminate();
        const err = new Error(msg.message);
        err.name = msg.code;
        reject(err);
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(err.message || 'Image worker crashed'));
    };

    try {
      worker.postMessage(request, [request.buffer]);
    } catch (postErr) {
      settled = true;
      worker.terminate();
      reject(postErr instanceof Error ? postErr : new Error('Worker postMessage failed'));
    }
  });

  const terminate = () => {
    if (settled) return;
    settled = true;
    worker.terminate();
    const abortErr = new Error('CANCELLED');
    abortErr.name = 'AbortError';
    rejectFn?.(abortErr);
  };

  return { promise, terminate };
}

/**
 * Runs an image job in a dedicated Web Worker with instant cancellation via worker.terminate().
 * If Worker creation is blocked (e.g. sandboxed iframe) or WASM fetch fails, falls back seamlessly
 * to the in-bundle Canvas+SSIM engine.
 */
export function runImageWorkerJob(
  request: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): ActiveImageJob {
  const backupBuffer = request.buffer.slice(0);
  let cancelled = false;
  const current = runSingleWorkerAttempt(request, onProgress);

  const promise = current.promise.catch(async (err) => {
    if (cancelled || (err instanceof Error && err.name === 'AbortError')) {
      throw err;
    }
    return processImageInMainThreadFallback({ ...request, buffer: backupBuffer }, onProgress);
  });

  const cancel = () => {
    cancelled = true;
    current.terminate();
  };

  return { promise, cancel };
}
