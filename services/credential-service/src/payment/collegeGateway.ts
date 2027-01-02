import type { RequestHandler } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import {
  BankCallbackError,
  DEFAULT_BANK_CALLBACK_URL,
  isRealPaymentEnabled,
  loadBankGatewayConfig,
  verifyBankCallback,
  type BankGatewayConfig,
  type VerifiedBankCallback,
} from './gateway.js';

const CALLBACK_LIMIT_BYTES = 64 * 1024;

export interface CallbackDeps {
  getConfig?: () => BankGatewayConfig;
  recordPayment?: (args: {
    p_payment_ref: string;
    p_event: string;
    p_payment: string;
    p_amount: number;
    p_currency: string;
    p_outcome: VerifiedBankCallback['outcome'];
    p_payload_digest: string;
    p_reason: string | null;
  }) => Promise<{
    applied: boolean;
    duplicate: boolean;
    late_capture?: boolean;
    ignored_after_paid?: boolean;
    payment_status: string;
  }>;
  nowMs?: () => number;
}

async function defaultRecordPayment(args: Parameters<NonNullable<CallbackDeps['recordPayment']>>[0]) {
  const { data, error } = await getSupabaseAdmin()
    .rpc('pdf_record_payment_v2', args)
    .abortSignal(AbortSignal.timeout(6000));
  if (error) {
    if (/mismatch|Conflicting|Already paid|Invalid/i.test(error.message)) {
      throw new BankCallbackError(409, 'payment_conflict', 'Callback conflicts with order record.');
    }
    throw new BankCallbackError(503, 'persistence_error', 'Unable to persist callback.');
  }
  return data;
}

/**
 * Payment callback handler mounted at `/register/payment/callback`.
 * Stays closed (discards bytes, returns 503 integration pending, zero DB writes)
 * until the official bank gateway configuration and verification secret are enabled.
 */
export function createCollegeCallback(deps: CallbackDeps = {}): RequestHandler {
  const getConfig = deps.getConfig ?? loadBankGatewayConfig;
  const recordPayment = deps.recordPayment ?? defaultRecordPayment;
  const nowMs = deps.nowMs ?? Date.now;

  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    const config = getConfig();
    const enabled = isRealPaymentEnabled(config);

    if (req.method === 'GET' || req.method === 'HEAD') {
      res.json({
        reachable: true,
        integration: enabled ? 'configured' : 'pending',
        callback: config.callbackUrl || DEFAULT_BANK_CALLBACK_URL,
      });
      return;
    }

    if (req.method !== 'POST') {
      res.set('Allow', 'GET, HEAD, POST').status(405).json({ integration: enabled ? 'configured' : 'pending' });
      return;
    }

    const reject = (status: number, body: Record<string, unknown>) => {
      if (!res.headersSent && !res.destroyed) res.status(status).json(body);
    };

    if (Number(req.headers['content-length']) > CALLBACK_LIMIT_BYTES) {
      reject(413, { integration: enabled ? 'configured' : 'pending', error: 'Payload too large' });
      req.resume();
      return;
    }

    let bytes = 0;
    const chunks: Buffer[] = [];
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      bytes += chunk.length;
      if (bytes > CALLBACK_LIMIT_BYTES) {
        aborted = true;
        reject(413, { integration: enabled ? 'configured' : 'pending', error: 'Payload too large' });
        return;
      }
      if (enabled) chunks.push(chunk);
    });

    req.once('error', () => {
      if (!aborted) {
        aborted = true;
        reject(503, { integration: enabled ? 'configured' : 'pending' });
      }
    });

    const finalize = async () => {
      if (aborted) return;
      if (!enabled) {
        // Closed adapter: bytes were discarded without parsing, logging, or database writes.
        reject(503, { integration: 'pending' });
        return;
      }
      try {
        const rawBody = Buffer.concat(chunks);
        const { event, payloadDigest } = verifyBankCallback({
          rawBody,
          headers: req.headers,
          config,
          nowMs: nowMs(),
        });
        const outcome = await recordPayment({
          p_payment_ref: event.paymentReference,
          p_event: event.eventId,
          p_payment: event.providerPaymentId,
          p_amount: event.amountInr,
          p_currency: event.currency,
          p_outcome: event.outcome,
          p_payload_digest: payloadDigest,
          p_reason: event.reason ?? null,
        });
        res.status(200).json({
          received: true,
          duplicate: Boolean(outcome.duplicate),
          status: outcome.payment_status,
        });
      } catch (err) {
        if (err instanceof BankCallbackError) {
          reject(err.status, { error: err.message, code: err.code });
          return;
        }
        reject(503, { error: 'Unable to process callback', code: 'callback_error' });
      }
    };

    req.once('end', () => {
      void finalize();
    });
    if (req.readableEnded) {
      void finalize();
    }
  };
}

export const collegeCallback: RequestHandler = createCollegeCallback();
