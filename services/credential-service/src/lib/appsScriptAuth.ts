import crypto from 'node:crypto';

export type AppsScriptOperation =
  | 'healthCheck'
  | 'createTeamFolder'
  | 'createParticipantFolder'
  | 'uploadParticipantID'
  | 'uploadPaymentProof'
  | 'uploadAdditionalDocument'
  | 'getDocumentMetadata'
  | 'getDocument'
  | 'replaceDocument'
  | 'deleteDocuments'
  | 'sendEmail';

export interface SignedAppsScriptEnvelope<TPayload = Record<string, unknown>> {
  operation: AppsScriptOperation;
  timestamp: number;
  requestId: string;
  payloadHash: string;
  signature: string;
  payload: TPayload;
}

/**
 * Produces deterministic canonical JSON serialization (lexicographically sorted keys),
 * matching `canonicalJsonStringify_` inside `google-apps-script/Authentication.gs`.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries: string[] = [];
  for (const key of keys) {
    if (typeof obj[key] === 'undefined') continue;
    entries.push(`${JSON.stringify(key)}:${canonicalJsonStringify(obj[key])}`);
  }
  return `{${entries.join(',')}}`;
}

/**
 * Signs an Apps Script bridge request using HMAC-SHA256 + timestamp + nonce `requestId`
 * for integrity, authenticity, and replay protection.
 */
export function signAppsScriptRequest<TPayload extends Record<string, unknown>>(params: {
  operation: AppsScriptOperation;
  payload: TPayload;
  sharedSecret: string;
  timestamp?: number;
  requestId?: string;
}): SignedAppsScriptEnvelope<TPayload> {
  if (!params.sharedSecret || params.sharedSecret.length < 24) {
    throw new Error('APPS_SCRIPT_SHARED_SECRET must be configured (min 24 chars)');
  }

  const timestamp = params.timestamp ?? Date.now();
  const requestId = params.requestId ?? crypto.randomUUID();
  const serializedPayload = canonicalJsonStringify(params.payload);
  const payloadHash = crypto.createHash('sha256').update(serializedPayload, 'utf8').digest('hex');

  const signingString = `${timestamp}.${requestId}.${params.operation}.${payloadHash}`;
  const signature = crypto
    .createHmac('sha256', params.sharedSecret)
    .update(signingString, 'utf8')
    .digest('hex');

  return {
    operation: params.operation,
    timestamp,
    requestId,
    payloadHash,
    signature,
    payload: params.payload,
  };
}
