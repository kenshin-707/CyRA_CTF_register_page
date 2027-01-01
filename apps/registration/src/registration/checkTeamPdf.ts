import { checkEnvelope, checkResult } from '../../../../services/credential-service/src/pdf/validate';

export async function checkTeamPdf(bytes: Uint8Array, size: number, signal: AbortSignal) {
  checkEnvelope(bytes, size);
  signal.throwIfAborted();
  const worker = new Worker(new URL('../../../../shared/pdf/browser.mjs', import.meta.url), {
    type: 'module',
  });
  let timer: number | undefined;
  let cancel: () => void = () => {};
  try {
    const result = await new Promise<unknown>((resolve) => {
      cancel = () => resolve('cancelled');
      signal.addEventListener('abort', cancel, { once: true });
      timer = window.setTimeout(() => resolve('complex'), 10000);
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = () => resolve('unavailable');
      worker.postMessage({ bytes, size }, [bytes.buffer]);
    });
    signal.throwIfAborted();
    checkResult(result, size);
  } finally {
    signal.removeEventListener('abort', cancel);
    window.clearTimeout(timer);
    worker.terminate();
  }
}
