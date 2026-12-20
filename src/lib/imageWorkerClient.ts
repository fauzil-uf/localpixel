import type {
  ImageWorkerRequest,
  ImageWorkerResponse,
  ImageWorkerSuccess,
} from '../workers/image.types';

export interface ActiveImageJob {
  promise: Promise<ImageWorkerSuccess>;
  cancel: () => void;
}

function runSingleWorkerAttempt(
  request: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): { promise: Promise<ImageWorkerSuccess>; terminate: () => void } {
  const worker = new Worker(new URL('../workers/image.worker.ts', import.meta.url), {
    type: 'module',
  });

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

    worker.postMessage(request, [request.buffer]);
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
 * Automatically falls back to pure OffscreenCanvas mode if a WASM codec fetch fails transiently.
 */
export function runImageWorkerJob(
  request: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): ActiveImageJob {
  const backupBuffer = request.skipWasm ? null : request.buffer.slice(0);
  let cancelled = false;
  let current = runSingleWorkerAttempt(request, onProgress);

  const promise = current.promise.catch((err) => {
    if (cancelled || (err instanceof Error && err.name === 'AbortError')) {
      throw err;
    }
    if (!request.skipWasm && backupBuffer) {
      current = runSingleWorkerAttempt(
        { ...request, buffer: backupBuffer, skipWasm: true },
        onProgress,
      );
      return current.promise;
    }
    throw err;
  });

  const cancel = () => {
    cancelled = true;
    current.terminate();
  };

  return { promise, cancel };
}
