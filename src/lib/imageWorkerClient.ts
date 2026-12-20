import type {
  ImageWorkerRequest,
  ImageWorkerResponse,
  ImageWorkerSuccess,
} from '../workers/image.types';

export interface ActiveImageJob {
  promise: Promise<ImageWorkerSuccess>;
  cancel: () => void;
}

/**
 * Runs a single image job in a dedicated Web Worker with instant cancellation via worker.terminate().
 */
export function runImageWorkerJob(
  request: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): ActiveImageJob {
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

    // Transfer the ArrayBuffer zero-copy into the worker
    worker.postMessage(request, [request.buffer]);
  });

  const cancel = () => {
    if (settled) return;
    settled = true;
    worker.terminate();
    const abortErr = new Error('CANCELLED');
    abortErr.name = 'AbortError';
    rejectFn?.(abortErr);
  };

  return { promise, cancel };
}
