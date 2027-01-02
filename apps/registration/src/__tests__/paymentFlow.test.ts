import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  createSessionToken,
  nextBackoffMs,
  OriginalRequired,
  PaymentUnavailableError,
  runPdfFlow,
  type FlowStage,
} from '../registration/pdfFlow';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('payment & automatic post-payment flow', () => {
  it('generates unique 64-hex session tokens and bounded backoff delays', () => {
    const a = createSessionToken();
    const b = createSessionToken();
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(b).toMatch(/^[a-f0-9]{64}$/);
    expect(a).not.toBe(b);
    expect(nextBackoffMs(0)).toBe(3000);
    expect(nextBackoffMs(3)).toBe(8000);
    expect(nextBackoffMs(99)).toBe(15000);
  });

  it('transitions automatically from pay -> waiting -> paid -> upload -> stored -> complete', async () => {
    vi.useFakeTimers();
    const responses = [
      {
        status: 200,
        body: {
          status: 'pending',
          paymentStatus: 'pending',
          reference: 'CYRA-2027-000001',
          paymentReference: 'PAY-0123456789ABCDEF01234567',
          paymentUrl: 'https://payments.example.edu/checkout?order_ref=PAY-0123456789ABCDEF01234567',
          teamName: 'Sakura Squad',
          amount: 400,
          size: 2,
        },
      },
      {
        status: 200,
        body: { status: 'paid', paymentStatus: 'paid', reference: 'CYRA-2027-000001', amount: 400, size: 2 },
      },
      {
        status: 200,
        body: { status: 'stored', paymentStatus: 'paid', reference: 'CYRA-2027-000001', amount: 400, size: 2 },
      },
      {
        status: 200,
        body: {
          status: 'complete',
          paymentStatus: 'paid',
          reference: 'CYRA-2027-000001',
          amount: 400,
          size: 2,
          teamCredentials: { teamName: 'Sakura Squad', password: 'TeamPassword!1234567' },
          credentials: [
            { name: 'Alice', username: 'alice', password: 'UserPassword1!234567' },
            { name: 'Bob', username: 'bob', password: 'UserPassword2!234567' },
          ],
        },
      },
    ];
    let idx = 0;
    const actions: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        actions.push(url);
        const r = responses[idx++];
        return new Response(JSON.stringify(r.body), { status: r.status });
      }),
    );

    const stages: FlowStage[] = [];
    const redirects: string[] = [];
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'team.pdf', { type: 'application/pdf' });
    const controller = new AbortController();

    const run = runPdfFlow({
      token: createSessionToken(),
      signal: controller.signal,
      initialAction: 'pay',
      payment: { teamName: 'Sakura Squad' },
      file,
      onStage: (s) => stages.push(s),
      onPaymentRedirect: (u) => redirects.push(u),
      retrying: () => {},
      update: () => {},
    });
    await vi.runAllTimersAsync();
    await run;

    expect(actions).toEqual([
      '/register/payment/initiate',
      '/register/payment/status',
      '/api/pdf/upload',
      '/api/pdf/finish',
    ]);
    expect(redirects).toEqual(['https://payments.example.edu/checkout?order_ref=PAY-0123456789ABCDEF01234567']);
    expect(stages).toEqual([
      'waiting',
      'payment_verified',
      'uploading',
      'verifying',
      'generating_credentials',
      'complete',
    ]);
  });

  it('surfaces PaymentUnavailableError when gateway is disabled (404/503)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    await expect(
      runPdfFlow({
        token: createSessionToken(),
        signal: new AbortController().signal,
        initialAction: 'pay',
        payment: {},
        retrying: () => {},
        update: () => {},
      }),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
  });

  it('stops with OriginalRequired if reselected PDF digest mismatches', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ code: 'original_required', error: 'Mismatch' }), {
          status: 409,
        }),
      ),
    );
    await expect(
      runPdfFlow({
        token: createSessionToken(),
        signal: new AbortController().signal,
        initialAction: 'status',
        file: new File([new Uint8Array([1])], 'other.pdf', { type: 'application/pdf' }),
        retrying: () => {},
        update: () => {},
      }),
    ).rejects.toBeInstanceOf(OriginalRequired);
  });
});
