import path from 'node:path';
import { getEnv } from '../config/env.js';

export const DEFAULT_MAX_DRIVE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB strict upload limit

export const ALLOWED_DOC_MIME_MAP = {
  college_id: ['image/jpeg', 'image/png', 'image/webp'],
  payment_proof: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  additional_document: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
} as const;

export function getConfiguredMaxUploadBytes(): number {
  try {
    return Math.min(getEnv().appsScriptMaxFileBytes, DEFAULT_MAX_DRIVE_UPLOAD_BYTES);
  } catch {
    return DEFAULT_MAX_DRIVE_UPLOAD_BYTES;
  }
}

/**
 * Validates file MIME type, size, extension, and leading binary signature (magic bytes)
 * on the Vercel backend before forwarding any payload to Google Apps Script.
 */
export function validateUploadedFileBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  documentType: 'college_id' | 'payment_proof' | 'additional_document';
  maxBytes?: number;
}): { extension: string } {
  const allowedMimes = ALLOWED_DOC_MIME_MAP[params.documentType] as readonly string[];
  const normalizedMime = params.mimeType.trim().toLowerCase();

  if (!allowedMimes.includes(normalizedMime)) {
    throw new Error(
      `Unsupported MIME type "${params.mimeType}" for ${params.documentType}. Allowed: ${allowedMimes.join(', ')}`
    );
  }

  const maxLimit = Math.min(
    params.maxBytes ?? getConfiguredMaxUploadBytes(),
    DEFAULT_MAX_DRIVE_UPLOAD_BYTES
  );
  if (params.buffer.length === 0) {
    throw new Error('Uploaded file is empty');
  }
  if (params.buffer.length > maxLimit) {
    const maxMb = (maxLimit / (1024 * 1024)).toFixed(2);
    throw new Error(
      `Uploaded file exceeds the ${maxMb} MB maximum upload size limit (${params.buffer.length} bytes)`
    );
  }

  const b = params.buffer;
  const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isPng =
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a;
  const isWebp =
    b.length >= 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = b.length >= 5 && b.subarray(0, 5).toString('ascii') === '%PDF-';

  const magicValid =
    (normalizedMime === 'image/jpeg' && isJpeg) ||
    (normalizedMime === 'image/png' && isPng) ||
    (normalizedMime === 'image/webp' && isWebp) ||
    (normalizedMime === 'application/pdf' && isPdf);

  if (!magicValid) {
    throw new Error('Uploaded file binary signature does not match declared MIME type');
  }

  const extByMime: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  };

  const ext = extByMime[normalizedMime];
  const rawExt = path.extname(params.originalName).toLowerCase().replace('.', '');
  if (rawExt && !['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(rawExt)) {
    throw new Error(`Disallowed file extension ".${rawExt}"`);
  }

  return { extension: ext };
}

export function sanitizeStorageFileName(baseName: string, extension: string): string {
  const safeBase = path
    .basename(baseName)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
  return `${safeBase || 'document'}.${extension}`;
}
