import crypto from 'node:crypto';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import {
  buildBankRedirectUrl,
  generatePaymentReference,
  isRealPaymentEnabled,
  loadBankGatewayConfig,
  signBankCallbackForTest,
  verifyBankCallback,
} from '../payment/gateway.js';
import { createCollegeCallback } from '../payment/collegeGateway.js';
import { decryptPassword, encryptPassword } from '../security/crypto.js';

const SECRET_HEX = crypto.randomBytes(32).toString('hex');
const ENC_KEY = crypto.randomBytes(32);
const ACTIVE_CONFIG = loadBankGatewayConfig({
  PAYMENT_PROVIDER: 'bank',
  PAYMENT_VERIFICATION_MODE: 'hmac',
  BANK_GATEWAY_URL: 'https://payments.example.edu/checkout',
  BANK_AMOUNT_PARAM: 'amt',
  BANK_REFERENCE_PARAM: 'order_ref',
  BANK_MERCHANT_ID: 'CYRA2027',
  BANK_CALLBACK_PARAM: 'callback_url',
  BANK_CALLBACK_HMAC_SECRET: SECRET_HEX,
});

describe('bank payment gateway adapter & callback security', () => {
  it('stays disabled by default and never approves payments unless bank HMAC verification is configured', () => {
    expect(isRealPaymentEnabled(loadBankGatewayConfig({}))).toBe(false);
    expect(
      isRealPaymentEnabled(
        loadBankGatewayConfig({
          PAYMENT_PROVIDER: 'disabled',
          PAYMENT_VERIFICATION_MODE: 'hmac',
          BANK_GATEWAY_URL: 'https://payments.example.edu/checkout',
          BANK_CALLBACK_HMAC_SECRET: SECRET_HEX,
        }),
      ),
    ).toBe(false);
    expect(
      isRealPaymentEnabled(
        loadBankGatewayConfig({
          PAYMENT_PROVIDER: 'bank',
          PAYMENT_VERIFICATION_MODE: 'disabled',
          BANK_GATEWAY_URL: 'https://payments.example.edu/checkout',
          BANK_CALLBACK_HMAC_SECRET: SECRET_HEX,
        }),
      ),
    ).toBe(false);
    expect(
      isRealPaymentEnabled(
        loadBankGatewayConfig({
          PAYMENT_PROVIDER: 'bank',
          PAYMENT_VERIFICATION_MODE: 'hmac',
          BANK_GATEWAY_URL: 'http://insecure.example.edu/checkout',
          BANK_CALLBACK_HMAC_SECRET: SECRET_HEX,
        }),
      ),
    ).toBe(false);
    expect(isRealPaymentEnabled(ACTIVE_CONFIG)).toBe(true);
  });

  it('generates opaque payment references and forwards only amount and opaque ref', () => {
    const ref = generatePaymentReference();
    expect(ref).toMatch(/^PAY-[A-F0-9]{24}$/);
    const url = new URL(
      buildBankRedirectUrl({ paymentReference: ref, amountInr: 800 }, ACTIVE_CONFIG),
    );
    expect(url.origin).toBe('https://payments.example.edu');
    expect(url.searchParams.get('amt')).toBe('800');
    expect(url.searchParams.get('order_ref')).toBe(ref);
    expect(url.searchParams.get('merchant_id')).toBe('CYRA2027');
    expect(url.searchParams.get('callback_url')).toBe(
      'https://cyra-ctf.vercel.app/register/payment/callback',
    );
  });

  it('verifies HMAC signature, timestamp skew, and payload schema strictly', () => {
    const ref = generatePaymentReference();
    const nowMs = 1_800_000_000_000;
    const ts = Math.floor(nowMs / 1000);
    const body = Buffer.from(
      JSON.stringify({
        eventId: 'evt-1',
        providerPaymentId: 'pay-1',
        paymentReference: ref,
        amountInr: 400,
        currency: 'INR',
        outcome: 'captured',
      }),
    );
    const sig = signBankCallbackForTest(body, ts, SECRET_HEX);
    const verified = verifyBankCallback({
      rawBody: body,
      headers: { 'x-bank-signature': sig, 'x-bank-timestamp': String(ts) },
      config: ACTIVE_CONFIG,
      nowMs,
    });
    expect(verified.event.paymentReference).toBe(ref);
    expect(verified.event.outcome).toBe('captured');
    expect(verified.payloadDigest).toMatch(/^[a-f0-9]{64}$/);

    // Tampered body
    expect(() =>
      verifyBankCallback({
        rawBody: Buffer.from(body.toString('utf8').replace('400', '200')),
        headers: { 'x-bank-signature': sig, 'x-bank-timestamp': String(ts) },
        config: ACTIVE_CONFIG,
        nowMs,
      }),
    ).toThrow(/authentication failed/i);

    // Stale replay timestamp
    expect(() =>
      verifyBankCallback({
        rawBody: body,
        headers: { 'x-bank-signature': sig, 'x-bank-timestamp': String(ts - 999) },
        config: ACTIVE_CONFIG,
        nowMs,
      }),
    ).toThrow(/outside allowed window/i);

    // Wrong currency
    const badCurrency = Buffer.from(
      JSON.stringify({
        eventId: 'evt-2',
        providerPaymentId: 'pay-2',
        paymentReference: ref,
        amountInr: 400,
        currency: 'USD',
        outcome: 'captured',
      }),
    );
    const badSig = signBankCallbackForTest(badCurrency, ts, SECRET_HEX);
    expect(() =>
      verifyBankCallback({
        rawBody: badCurrency,
        headers: { 'x-bank-signature': badSig, 'x-bank-timestamp': String(ts) },
        config: ACTIVE_CONFIG,
        nowMs,
      }),
    ).toThrow(/invalid callback payload/i);
  });

  it('keeps callback endpoint closed when disabled and accepts signed callbacks when configured', async () => {
    const app = express();
    const recordPayment = vi.fn(async () => ({
      applied: true,
      duplicate: false,
      payment_status: 'paid',
    }));
    app.all('/closed', createCollegeCallback({ getConfig: () => loadBankGatewayConfig({}), recordPayment }));
    app.all(
      '/open',
      createCollegeCallback({
        getConfig: () => ACTIVE_CONFIG,
        recordPayment,
        nowMs: () => 1_800_000_000_000,
      }),
    );
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const closedGet = await fetch(`${base}/closed`);
      expect(closedGet.status).toBe(200);
      expect(await closedGet.json()).toMatchObject({ reachable: true, integration: 'pending' });

      const closedPost = await fetch(`${base}/closed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fake: true }),
      });
      expect(closedPost.status).toBe(503);
      expect(recordPayment).not.toHaveBeenCalled();

      const ref = generatePaymentReference();
      const ts = 1_800_000_000;
      const body = Buffer.from(
        JSON.stringify({
          eventId: 'evt-open-1',
          providerPaymentId: 'bank-tx-1',
          paymentReference: ref,
          amountInr: 600,
          currency: 'INR',
          outcome: 'captured',
        }),
      );
      const sig = signBankCallbackForTest(body, ts, SECRET_HEX);
      const openPost = await fetch(`${base}/open`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-bank-signature': sig,
          'x-bank-timestamp': String(ts),
        },
        body,
      });
      expect(openPost.status).toBe(200);
      expect(await openPost.json()).toEqual({ received: true, duplicate: false, status: 'paid' });
      expect(recordPayment).toHaveBeenCalledTimes(1);
    } finally {
      server.close();
    }
  });

  it('produces encrypted 20-char passwords matching DB format constraint for team and individuals', () => {
    const regex = /^[a-zA-Z0-9_-]+:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{27}=$/;
    const encrypted = encryptPassword('A1b2C3d4E5f6G7h8!@#$', { v1: ENC_KEY }, 'v1');
    expect(encrypted.encryptedPassword).toMatch(regex);
    expect(decryptPassword(encrypted.encryptedPassword, { v1: ENC_KEY }, 'v1')).toBe(
      'A1b2C3d4E5f6G7h8!@#$',
    );
  });
});
