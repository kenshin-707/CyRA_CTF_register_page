import { getEnv } from '../config/env.js';
import { type AppsScriptOperation, signAppsScriptRequest } from '../lib/appsScriptAuth.js';

export interface AppsScriptTeamFoldersResponse {
  folderId: string;
  rootFolderId: string;
  teamFolderName: string;
  participantIdsTeamFolderId: string;
  paymentProofsTeamFolderId: string;
  additionalDocsTeamFolderId: string;
}

export interface AppsScriptParticipantFolderResponse {
  folderId: string;
  parentTeamFolderId: string;
  participantFolderName: string;
}

export interface AppsScriptDocumentMetadata {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  parentFolderId: string;
  uploadStatus?: string;
}

export interface AppsScriptDocumentDownload extends AppsScriptDocumentMetadata {
  base64Content: string;
}

export interface AppsScriptReplaceResponse {
  archivedFileId: string;
  archivedFolderId: string;
  replacementReason: string;
  replacedAt?: string;
  newDocument: AppsScriptDocumentMetadata;
}

export function isAppsScriptConfigured(): boolean {
  try {
    const env = getEnv();
    return Boolean(env.appsScriptWebAppUrl && env.appsScriptSharedSecret);
  } catch {
    return false;
  }
}

export function isEmailAppsScriptConfigured(): boolean {
  try {
    const env = getEnv();
    return Boolean(env.emailAppsScriptWebAppUrl && env.emailAppsScriptSharedSecret);
  } catch {
    return false;
  }
}

function requireAppsScriptConfig(): { url: string; secret: string; timeoutMs: number } {
  const env = getEnv();
  if (!env.appsScriptWebAppUrl || !env.appsScriptSharedSecret) {
    throw new Error(
      'Google Apps Script bridge is not configured. Set APPS_SCRIPT_WEB_APP_URL and APPS_SCRIPT_SHARED_SECRET.'
    );
  }
  return {
    url: env.appsScriptWebAppUrl,
    secret: env.appsScriptSharedSecret,
    timeoutMs: env.appsScriptTimeoutMs,
  };
}

function requireEmailAppsScriptConfig(): { url: string; secret: string; timeoutMs: number } {
  const env = getEnv();
  if (!env.emailAppsScriptWebAppUrl || !env.emailAppsScriptSharedSecret) {
    throw new Error(
      'Email Apps Script bridge is not configured. Set EMAIL_APPS_SCRIPT_WEB_APP_URL and shared secret.'
    );
  }
  return {
    url: env.emailAppsScriptWebAppUrl,
    secret: env.emailAppsScriptSharedSecret,
    timeoutMs: env.appsScriptTimeoutMs,
  };
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Invokes a deployed Google Apps Script Web App server-to-server with signed HMAC envelope,
 * bounded timeout, and exponential backoff retries (using unique requestId per HTTP attempt).
 */
export async function invokeSignedAppsScriptEndpoint<TResponse>(
  cfg: { url: string; secret: string; timeoutMs: number },
  operation: AppsScriptOperation,
  payload: Record<string, unknown>,
  maxAttempts = 3
): Promise<TResponse> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const envelope = signAppsScriptRequest({
      operation,
      payload,
      sharedSecret: cfg.secret,
    });

    try {
      const response = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(envelope),
        redirect: 'follow',
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });

      const rawText = await response.text();
      let parsed: { ok?: boolean; statusCode?: number; requestId?: string; data?: TResponse; error?: string };
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        throw new Error(
          `Apps Script returned non-JSON response (HTTP ${response.status}). Ensure Web App is deployed with latest code and access="Anyone".`
        );
      }

      const effectiveStatus = parsed.statusCode ?? response.status;
      if (!response.ok || !parsed.ok) {
        const message = parsed.error || `Apps Script operation "${operation}" failed (${effectiveStatus})`;
        if (isRetryableStatus(effectiveStatus) && attempt < maxAttempts) {
          throw Object.assign(new Error(message), { retryable: true });
        }
        throw new Error(message);
      }

      if (parsed.requestId && parsed.requestId !== envelope.requestId) {
        throw new Error('Apps Script response requestId mismatch');
      }

      if (typeof parsed.data === 'undefined') {
        throw new Error(`Apps Script returned empty data for operation "${operation}"`);
      }

      return parsed.data;
    } catch (err) {
      lastError = err;
      const isTimeoutOrNetwork =
        err instanceof Error &&
        (err.name === 'TimeoutError' ||
          err.name === 'AbortError' ||
          err.name === 'TypeError' ||
          (err as { retryable?: boolean }).retryable === true);

      if (!isTimeoutOrNetwork || attempt === maxAttempts) {
        throw err;
      }

      await new Promise((r) => setTimeout(r, 350 * 2 ** (attempt - 1)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Apps Script bridge request failed');
}

export async function invokeAppsScript<TResponse>(
  operation: AppsScriptOperation,
  payload: Record<string, unknown>,
  maxAttempts = 3
): Promise<TResponse> {
  return invokeSignedAppsScriptEndpoint<TResponse>(
    requireAppsScriptConfig(),
    operation,
    payload,
    maxAttempts
  );
}

export interface AppsScriptSendEmailResponse {
  sent: boolean;
  deduplicated?: boolean;
  messageId?: string;
  remainingDailyQuota?: number;
}

export async function sendEmailViaAppsScript(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  senderName?: string;
  idempotencyKey?: string;
}): Promise<AppsScriptSendEmailResponse> {
  return invokeSignedAppsScriptEndpoint<AppsScriptSendEmailResponse>(
    requireEmailAppsScriptConfig(),
    'sendEmail',
    {
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
      ...(params.senderName ? { senderName: params.senderName } : {}),
      ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
    }
  );
}

export async function healthCheckAppsScript() {
  const env = getEnv();
  return invokeAppsScript<{
    status: string;
    service: string;
    rootFolderId: string;
    rootFolderName: string;
    maxFileSizeBytes: number;
    timestamp: string;
  }>('healthCheck', {
    ...(env.googleDriveRootFolderId ? { rootFolderId: env.googleDriveRootFolderId } : {}),
  });
}

export async function createTeamFolderViaAppsScript(params: {
  teamId: string;
  registrationReference: string;
  teamName?: string;
}) {
  return invokeAppsScript<AppsScriptTeamFoldersResponse>('createTeamFolder', {
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    ...(params.teamName ? { teamName: params.teamName } : {}),
  });
}

export async function createParticipantFolderViaAppsScript(params: {
  teamId: string;
  registrationReference: string;
  participantId: string;
  participantOrder: number;
}) {
  return invokeAppsScript<AppsScriptParticipantFolderResponse>('createParticipantFolder', {
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    participantId: params.participantId,
    participantOrder: params.participantOrder,
  });
}

export async function uploadParticipantIdViaAppsScript(params: {
  teamId: string;
  registrationReference: string;
  teamName?: string;
  driveFolderId?: string | null;
  participantId: string;
  participantName?: string;
  participantOrder: number;
  mimeType: string;
  originalFileName: string;
  buffer: Buffer;
  idempotencyKey: string;
}) {
  const result = await invokeAppsScript<AppsScriptDocumentMetadata>('uploadParticipantID', {
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    ...(params.teamName ? { teamName: params.teamName } : {}),
    ...(params.driveFolderId ? { driveFolderId: params.driveFolderId } : {}),
    participantId: params.participantId,
    ...(params.participantName ? { participantName: params.participantName } : {}),
    participantOrder: params.participantOrder,
    documentType: 'college_id',
    mimeType: params.mimeType,
    originalFileName: params.originalFileName,
    idempotencyKey: params.idempotencyKey,
    base64Content: params.buffer.toString('base64'),
  });

  if (!result.fileId) {
    throw new Error('Apps Script did not return a Drive fileId for participant ID');
  }
  return result;
}

export async function uploadPaymentProofViaAppsScript(params: {
  teamId: string;
  registrationReference: string;
  teamName?: string;
  driveFolderId?: string | null;
  mimeType: string;
  originalFileName: string;
  buffer: Buffer;
  idempotencyKey: string;
}) {
  const result = await invokeAppsScript<AppsScriptDocumentMetadata>('uploadPaymentProof', {
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    ...(params.teamName ? { teamName: params.teamName } : {}),
    ...(params.driveFolderId ? { driveFolderId: params.driveFolderId } : {}),
    documentType: 'payment_proof',
    mimeType: params.mimeType,
    originalFileName: params.originalFileName,
    idempotencyKey: params.idempotencyKey,
    base64Content: params.buffer.toString('base64'),
  });

  if (!result.fileId) {
    throw new Error('Apps Script did not return a Drive fileId for payment proof');
  }
  return result;
}

export async function uploadAdditionalDocumentViaAppsScript(params: {
  teamId: string;
  registrationReference: string;
  teamName?: string;
  driveFolderId?: string | null;
  mimeType: string;
  originalFileName: string;
  buffer: Buffer;
  idempotencyKey: string;
}) {
  const result = await invokeAppsScript<AppsScriptDocumentMetadata>('uploadAdditionalDocument', {
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    ...(params.teamName ? { teamName: params.teamName } : {}),
    ...(params.driveFolderId ? { driveFolderId: params.driveFolderId } : {}),
    documentType: 'additional_document',
    mimeType: params.mimeType,
    originalFileName: params.originalFileName,
    idempotencyKey: params.idempotencyKey,
    base64Content: params.buffer.toString('base64'),
  });

  if (!result.fileId) {
    throw new Error('Apps Script did not return a Drive fileId for additional document');
  }
  return result;
}

export async function getDocumentMetadataViaAppsScript(fileId: string) {
  return invokeAppsScript<AppsScriptDocumentMetadata>('getDocumentMetadata', { fileId });
}

export async function getDocumentBinaryViaAppsScript(fileId: string) {
  const result = await invokeAppsScript<AppsScriptDocumentDownload>('getDocument', { fileId });
  if (!result.base64Content) {
    throw new Error('Apps Script returned empty document content');
  }
  return {
    buffer: Buffer.from(result.base64Content, 'base64'),
    mimeType: result.mimeType || 'application/octet-stream',
    fileName: result.fileName || 'document',
    fileSize: result.fileSize,
    parentFolderId: result.parentFolderId,
  };
}

export async function replaceDocumentViaAppsScript(params: {
  existingFileId: string;
  teamId: string;
  registrationReference: string;
  teamName?: string;
  driveFolderId?: string | null;
  participantId?: string;
  participantName?: string;
  participantOrder?: number;
  documentType: 'college_id' | 'payment_proof' | 'additional_document';
  mimeType: string;
  originalFileName: string;
  buffer: Buffer;
  idempotencyKey: string;
  reason: string;
}) {
  const result = await invokeAppsScript<AppsScriptReplaceResponse>('replaceDocument', {
    existingFileId: params.existingFileId,
    teamId: params.teamId,
    registrationReference: params.registrationReference,
    ...(params.teamName ? { teamName: params.teamName } : {}),
    ...(params.driveFolderId ? { driveFolderId: params.driveFolderId } : {}),
    ...(params.participantId ? { participantId: params.participantId } : {}),
    ...(params.participantName ? { participantName: params.participantName } : {}),
    ...(params.participantOrder ? { participantOrder: params.participantOrder } : {}),
    documentType: params.documentType,
    mimeType: params.mimeType,
    originalFileName: params.originalFileName,
    idempotencyKey: params.idempotencyKey,
    reason: params.reason,
    base64Content: params.buffer.toString('base64'),
  });

  if (!result.newDocument?.fileId) {
    throw new Error('Apps Script replacement did not return new document metadata');
  }
  return result;
}

export interface AppsScriptDeleteResponse {
  trashedFileIds: string[];
  trashedFileCount: number;
  trashedFolderCount: number;
  deletedAt?: string;
}

export async function deleteDocumentsViaAppsScript(params: {
  fileIds: string[];
  teamId?: string;
  registrationReference?: string;
  teamName?: string;
  driveFolderId?: string | null;
  trashTeamFolders?: boolean;
  participantId?: string;
  participantOrder?: number;
}) {
  return invokeAppsScript<AppsScriptDeleteResponse>('deleteDocuments', {
    fileIds: params.fileIds.filter(Boolean),
    ...(params.teamId ? { teamId: params.teamId } : {}),
    ...(params.registrationReference ? { registrationReference: params.registrationReference } : {}),
    ...(params.teamName ? { teamName: params.teamName } : {}),
    ...(params.driveFolderId ? { driveFolderId: params.driveFolderId } : {}),
    ...(params.trashTeamFolders ? { trashTeamFolders: true } : {}),
    ...(params.participantId ? { participantId: params.participantId } : {}),
    ...(params.participantOrder ? { participantOrder: params.participantOrder } : {}),
  });
}
