export type Result = {
  status: 'pending' | 'paid' | 'stored' | 'complete' | 'failed' | 'cancelled';
  reference?: string;
  size?: number;
  amount?: number;
  credentials?: { username: string; password: string }[];
};

type Action = 'pay' | 'status' | 'upload' | 'finish';
type Options = {
  token: string;
  signal: AbortSignal;
  payment?: object;
  file?: File;
  update: (result: Result) => void;
  retrying: (attempt: number) => void;
};

export class OriginalRequired extends Error {}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly wait: number,
  ) {
    super(message);
  }
}

async function post(action: Action, { token, payment, file, signal }: Options): Promise<Result> {
  const headers = new Headers({ 'X-Pdf-Session': token });
  let body: FormData | string;
  if (action === 'upload') {
    if (!file) throw Error('The original PDF is unavailable.');
    body = new FormData();
    body.append('pdf', file, 'team.pdf');
  } else {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(action === 'pay' ? payment : {});
  }
  const response = await fetch('/api/pdf/' + action, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers,
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(action === 'upload' ? 165000 : 85000)]),
  });
  const data = await response.json();
  if (response.status === 409 && data.code === 'original_required')
    throw new OriginalRequired(data.error);
  if (!response.ok)
    throw new RequestError(
      data.error || 'Unable to confirm this step.',
      response.status,
      Number(response.headers.get('Retry-After')) * 1000 || 0,
    );
  if (
    !['pending', 'paid', 'stored', 'complete'].includes(data.status) &&
    !(action === 'pay' && ['failed', 'cancelled'].includes(data.status))
  )
    throw Error('Unknown registration status.');
  if (
    (action === 'upload' && !['stored', 'complete'].includes(data.status)) ||
    (action === 'finish' && data.status !== 'complete')
  )
    throw Error('Unable to confirm registration progress.');
  return data;
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// Only an explicit payment click may start an order. Reconcile uncertain responses
// before sending any more bytes or attempting to finish the same order.
export async function runPdfFlow(options: Options) {
  const { signal, update, retrying } = options;
  let action: Action = options.payment ? 'pay' : 'status';
  let retries = 0;
  let polls = 0;
  while (true) {
    signal.throwIfAborted();
    let order: Result;
    try {
      order = await post(action, options);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof OriginalRequired) throw error;
      const http = error instanceof RequestError ? error : undefined;
      if (http && http.status < 500 && ![408, 409, 429].includes(http.status)) throw error;
      if (retries >= 3 || (http && http.wait > 60000)) throw error;
      retrying(++retries);
      await pause(Math.max(1000 * 2 ** (retries - 1), http?.wait ?? 0), signal);
      action = 'status';
      continue;
    }
    signal.throwIfAborted();
    retrying(0);
    update(order);
    switch (order.status) {
      case 'pending':
        if (++polls > 40) throw Error('Payment is still pending. Resume later with your existing order.');
        await pause(3000, signal);
        action = 'status';
        break;
      case 'paid':
        if (!options.file) return;
        action = 'upload';
        break;
      case 'stored':
        options.file = undefined;
        action = 'finish';
        break;
      default:
        return;
    }
  }
}
