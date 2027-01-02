export type TeamCredentialDisplay = {
  teamName: string;
  password: string;
};

export type ParticipantCredentialDisplay = {
  name?: string;
  username: string;
  password: string;
};

export type Result = {
  status: 'pending' | 'paid' | 'stored' | 'complete' | 'failed' | 'cancelled' | 'uncertain';
  paymentStatus?: string;
  reference?: string;
  paymentReference?: string;
  paymentUrl?: string;
  teamName?: string;
  size?: number;
  amount?: number;
  attempt?: number;
  error?: string;
  teamCredentials?: TeamCredentialDisplay;
  credentials?: ParticipantCredentialDisplay[];
};

export type FlowStage =
  | 'waiting'
  | 'payment_verified'
  | 'uploading'
  | 'verifying'
  | 'generating_credentials'
  | 'complete';

type Action = 'pay' | 'retry' | 'cancel' | 'status' | 'upload' | 'finish';
type Options = {
  token: string;
  signal: AbortSignal;
  initialAction?: Action;
  payment?: object;
  file?: File;
  update: (result: Result) => void;
  onStage?: (stage: FlowStage) => void;
  onPaymentRedirect?: (url: string, result: Result) => void;
  retrying: (attempt: number) => void;
};

export class OriginalRequired extends Error {}
export class PaymentUnavailableError extends Error {}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly wait: number,
  ) {
    super(message);
  }
}

export function createSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function nextBackoffMs(pollIndex: number): number {
  const schedule = [3000, 4000, 6000, 8000, 10000, 12000, 15000];
  return schedule[Math.min(pollIndex, schedule.length - 1)];
}

export async function postPdfAction(
  action: Action,
  { token, payment, file, signal }: Pick<Options, 'token' | 'payment' | 'file' | 'signal'>,
): Promise<Result> {
  const headers = new Headers({ 'X-Pdf-Session': token });
  const endpoint =
    action === 'pay'
      ? '/register/payment/initiate'
      : action === 'status'
        ? '/register/payment/status'
        : '/api/pdf/' + action;
  const method = action === 'status' ? 'GET' : 'POST';
  let body: FormData | string | undefined;
  if (action === 'upload') {
    if (!file) throw Error('The original PDF is unavailable.');
    body = new FormData();
    body.append('pdf', file, 'team.pdf');
  } else if (method === 'POST') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(action === 'pay' ? payment : {});
  }
  const response = await fetch(endpoint, {
    method,
    cache: 'no-store',
    redirect: 'error',
    headers,
    ...(body !== undefined ? { body } : {}),
    signal: AbortSignal.any([signal, AbortSignal.timeout(action === 'upload' ? 165000 : 85000)]),
  });
  if ((action === 'pay' || action === 'retry' || action === 'cancel') && (response.status === 404 || response.status === 503)) {
    throw new PaymentUnavailableError(
      'Payment gateway integration is currently pending. Online payments will be available soon.',
    );
  }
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
    !['pending', 'paid', 'stored', 'complete', 'failed', 'cancelled', 'uncertain'].includes(
      data.status,
    )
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

// Only an explicit Pay Now / Retry click may initiate an order or retry.
// Polling uses exponential backoff up to 15s and automatically completes once verified.
export async function runPdfFlow(options: Options) {
  const { signal, update, onStage, onPaymentRedirect, retrying } = options;
  let action: Action =
    options.initialAction ?? (options.payment ? 'pay' : 'status');
  let retries = 0;
  let polls = 0;
  while (true) {
    signal.throwIfAborted();
    if (action === 'upload') onStage?.('uploading');
    if (action === 'finish') onStage?.('generating_credentials');
    let order: Result;
    try {
      order = await postPdfAction(action, options);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof OriginalRequired || error instanceof PaymentUnavailableError) {
        throw error;
      }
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
    if ((action === 'pay' || action === 'retry') && order.paymentUrl) {
      onPaymentRedirect?.(order.paymentUrl, order);
    }
    update(order);
    switch (order.status) {
      case 'pending':
      case 'uncertain':
        onStage?.('waiting');
        if (++polls > 60) {
          throw Error(
            'Payment is still reconciling. Do not pay again — check status again in a moment.',
          );
        }
        await pause(nextBackoffMs(polls - 1), signal);
        action = 'status';
        break;
      case 'paid':
        onStage?.('payment_verified');
        if (!options.file) return;
        action = 'upload';
        break;
      case 'stored':
        onStage?.('verifying');
        options.file = undefined;
        action = 'finish';
        break;
      case 'complete':
        onStage?.('complete');
        return;
      case 'failed':
      case 'cancelled':
      default:
        return;
    }
  }
}
