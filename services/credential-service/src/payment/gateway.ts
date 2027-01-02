import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { z } from 'zod';

export const DEFAULT_BANK_CALLBACK_URL = 'https://cyra-ctf.vercel.app/register/payment/callback';

export type BankPaymentOutcome = 'captured' | 'failed' | 'cancelled' | 'pending' | 'uncertain';

export interface BankGatewayConfig {
  provider: 'disabled' | 'bank';
  verificationMode: 'disabled' | 'hmac';
  gatewayUrl?: string;
  amountParam: string;
  referenceParam: string;
  callbackUrl: string;
  callbackParam?: string;
  merchantId?: string;
  merchantParam: string;
  authMode: 'none' | 'hmac_sha256' | 'bearer';
  callbackHmacSecret?: string;
  callbackHeader: string;
  callbackTimestampHeader: string;
  callbackMaxSkewSeconds: number;
}

const paramName = z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/);

const bankCallbackPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1).max(200),
    providerPaymentId: z.string().trim().min(1).max(200),
    paymentReference: z.string().trim().regex(/^PAY-[A-F0-9]{24}$/),
    amountInr: z.number().int().positive(),
    currency: z.literal('INR'),
    outcome: z.enum(['captured', 'failed', 'cancelled', 'pending', 'uncertain']),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export type VerifiedBankCallback = z.infer<typeof bankCallbackPayloadSchema>;

/**
 * Generates an opaque payment session reference sent to the bank gateway and callbacks.
 * Completely independent from `x-pdf-session` (never exposes the browser auth token).
 */
export function generatePaymentReference(): string {
  return 'PAY-' + randomBytes(12).toString('hex').toUpperCase();
}

export function loadBankGatewayConfig(source: NodeJS.ProcessEnv = process.env): BankGatewayConfig {
  const rawProvider = source.PAYMENT_PROVIDER;
  const provider: BankGatewayConfig['provider'] =
    rawProvider === 'bank' ? 'bank' : 'disabled';
  const verificationMode: BankGatewayConfig['verificationMode'] =
    source.PAYMENT_VERIFICATION_MODE === 'hmac' ? 'hmac' : 'disabled';

  const gatewayUrl = source.BANK_GATEWAY_URL?.trim() || undefined;
  const callbackUrl = source.BANK_CALLBACK_URL?.trim() || DEFAULT_BANK_CALLBACK_URL;
  const callbackHmacSecret = source.BANK_CALLBACK_HMAC_SECRET?.trim() || undefined;
  const authModeRaw = source.BANK_AUTH_MODE?.trim();
  const authMode: BankGatewayConfig['authMode'] =
    authModeRaw === 'none' || authModeRaw === 'bearer' ? authModeRaw : 'hmac_sha256';
  const skewRaw = Number(source.BANK_CALLBACK_MAX_SKEW_SECONDS ?? 300);
  const callbackMaxSkewSeconds =
    Number.isFinite(skewRaw) && skewRaw >= 30 && skewRaw <= 3600 ? Math.floor(skewRaw) : 300;

  return {
    provider,
    verificationMode,
    gatewayUrl,
    amountParam: paramName.safeParse(source.BANK_AMOUNT_PARAM).success
      ? source.BANK_AMOUNT_PARAM!.trim()
      : 'amount',
    referenceParam: paramName.safeParse(source.BANK_REFERENCE_PARAM).success
      ? source.BANK_REFERENCE_PARAM!.trim()
      : 'reference',
    callbackUrl,
    callbackParam: paramName.safeParse(source.BANK_CALLBACK_PARAM).success
      ? source.BANK_CALLBACK_PARAM!.trim()
      : undefined,
    merchantId: source.BANK_MERCHANT_ID?.trim() || undefined,
    merchantParam: paramName.safeParse(source.BANK_MERCHANT_PARAM).success
      ? source.BANK_MERCHANT_PARAM!.trim()
      : 'merchant_id',
    authMode,
    callbackHmacSecret,
    callbackHeader: (source.BANK_CALLBACK_HEADER?.trim() || 'x-bank-signature').toLowerCase(),
    callbackTimestampHeader: (
      source.BANK_CALLBACK_TIMESTAMP_HEADER?.trim() || 'x-bank-timestamp'
    ).toLowerCase(),
    callbackMaxSkewSeconds,
  };
}

function isValidHttpsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Returns true ONLY when the real bank gateway and callback verification are completely configured.
 * Demo mode can NEVER enable real payment approval.
 */
export function isRealPaymentEnabled(config: BankGatewayConfig = loadBankGatewayConfig()): boolean {
  if (config.provider !== 'bank' || config.verificationMode !== 'hmac') return false;
  if (!isValidHttpsUrl(config.gatewayUrl)) return false;
  if (!config.callbackHmacSecret || !/^[a-fA-F0-9]{64}$/.test(config.callbackHmacSecret)) {
    return false;
  }
  // Ensure callback signing secret never reuses encryption or storage keys when reading live env.
  const reused = [
    process.env.CREDENTIAL_ENCRYPTION_KEY,
    process.env.PDF_STORAGE_UPLOAD_HMAC_SECRET,
    process.env.PDF_STORAGE_ADMIN_HMAC_SECRET,
    process.env.EMAIL_APPS_SCRIPT_SHARED_SECRET,
    process.env.ADMIN_SESSION_ENCRYPTION_KEY,
  ].some((k) => k && k.toLowerCase() === config.callbackHmacSecret!.toLowerCase());
  return !reused;
}

/**
 * Constructs the bank redirect URL forwarding only the authoritative amount and opaque payment ref.
 * Never includes participant PII, passwords, or `x-pdf-session`.
 */
export function buildBankRedirectUrl(
  params: { paymentReference: string; amountInr: number },
  config: BankGatewayConfig = loadBankGatewayConfig(),
): string {
  if (!isRealPaymentEnabled(config) || !config.gatewayUrl) {
    throw new Error('Bank payment gateway is not configured.');
  }
  if (!/^PAY-[A-F0-9]{24}$/.test(params.paymentReference)) {
    throw new Error('Invalid payment reference.');
  }
  if (!Number.isInteger(params.amountInr) || params.amountInr <= 0) {
    throw new Error('Invalid payment amount.');
  }
  const url = new URL(config.gatewayUrl);
  url.searchParams.set(config.amountParam, String(params.amountInr));
  url.searchParams.set(config.referenceParam, params.paymentReference);
  if (config.merchantId) {
    url.searchParams.set(config.merchantParam, config.merchantId);
  }
  if (config.callbackParam && isValidHttpsUrl(config.callbackUrl)) {
    url.searchParams.set(config.callbackParam, config.callbackUrl);
  }
  return url.toString();
}

export class BankCallbackError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function signBankCallbackForTest(
  rawBody: Buffer,
  timestampSeconds: number,
  secretHex: string,
): string {
  const mac = createHmac('sha256', Buffer.from(secretHex, 'hex'));
  mac.update(`${timestampSeconds}.`);
  mac.update(rawBody);
  return mac.digest('hex');
}

/**
 * Verifies bank callback authentication (HMAC-SHA256 + timestamp replay window),
 * computes a SHA-256 payload digest, and strictly validates the callback payload.
 */
export function verifyBankCallback(params: {
  rawBody: Buffer;
  headers: IncomingHttpHeaders;
  config: BankGatewayConfig;
  nowMs?: number;
}): { event: VerifiedBankCallback; payloadDigest: string } {
  const { rawBody, headers, config, nowMs = Date.now() } = params;
  if (!isRealPaymentEnabled(config) || !config.callbackHmacSecret) {
    throw new BankCallbackError(503, 'integration_pending', 'Payment verification is disabled.');
  }

  const rawSig = headers[config.callbackHeader];
  const rawTs = headers[config.callbackTimestampHeader];
  if (typeof rawSig !== 'string' || typeof rawTs !== 'string') {
    throw new BankCallbackError(401, 'missing_signature', 'Missing callback authentication headers.');
  }

  const tsSeconds = Number(rawTs.trim());
  if (!Number.isInteger(tsSeconds) || tsSeconds <= 0) {
    throw new BankCallbackError(401, 'invalid_timestamp', 'Invalid callback timestamp.');
  }
  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > config.callbackMaxSkewSeconds) {
    throw new BankCallbackError(401, 'stale_callback', 'Callback timestamp outside allowed window.');
  }

  const normalizedSig = rawSig.trim().replace(/^sha256=/i, '');
  if (!/^[a-fA-F0-9]{64}$/.test(normalizedSig)) {
    throw new BankCallbackError(401, 'invalid_signature', 'Invalid callback signature format.');
  }

  const expectedHex = signBankCallbackForTest(rawBody, tsSeconds, config.callbackHmacSecret);
  if (
    !timingSafeEqual(
      Buffer.from(normalizedSig.toLowerCase(), 'hex'),
      Buffer.from(expectedHex, 'hex'),
    )
  ) {
    throw new BankCallbackError(401, 'bad_signature', 'Callback authentication failed.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new BankCallbackError(400, 'invalid_json', 'Malformed callback JSON payload.');
  }

  const result = bankCallbackPayloadSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new BankCallbackError(400, 'invalid_payload', 'Invalid callback payload schema.');
  }

  const payloadDigest = createHash('sha256').update(rawBody).digest('hex');
  return { event: result.data, payloadDigest };
}
