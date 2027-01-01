import { Worker } from 'node:worker_threads';
import { checkEnvelope, checkResult } from './validate.js';

// Bound the memory cost of validation separately from the Drive transfer lease.
let running = 0;
export async function inspect(bytes: Buffer, size: number) {
  checkEnvelope(bytes, size);
  if (running >= 2) throw new Error('PDF workers busy');
  running++;
  try {
    await inspectInWorker(bytes, size);
  } finally {
    running--;
  }
}

async function inspectInWorker(bytes: Buffer, size: number) {
  const worker = new Worker(new URL('../../../../shared/pdf/backend.mjs', import.meta.url), {
    workerData: { bytes: new Uint8Array(bytes), size },
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    env: {},
    execArgv: [],
    stdout: true,
    stderr: true,
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await new Promise<unknown>((resolve) => {
      timer = setTimeout(() => resolve('complex'), 7000);
      worker.once('message', resolve);
      worker.once('error', () => resolve('unavailable'));
      worker.once('exit', () => resolve('invalid'));
    });
    if (result === 'unavailable') throw new Error('PDF worker unavailable');
    checkResult(result, size);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
