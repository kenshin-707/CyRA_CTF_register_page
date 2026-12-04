import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
  sanitizeStorageFileName,
  validateUploadedFileBuffer,
} from '../storage/googleDriveService.js';

describe('Document validation and safe filenames', () => {
  it('accepts valid PNG, JPEG, WEBP, and PDF magic signatures within configurable limit', () => {
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(
      validateUploadedFileBuffer({
        buffer: pngBuf,
        mimeType: 'image/png',
        originalName: 'id_card.png',
        documentType: 'college_id',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toEqual({ extension: 'png' });

    const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(
      validateUploadedFileBuffer({
        buffer: jpgBuf,
        mimeType: 'image/jpeg',
        originalName: 'photo.jpeg',
        documentType: 'college_id',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toEqual({ extension: 'jpg' });

    const webpBuf = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    expect(
      validateUploadedFileBuffer({
        buffer: webpBuf,
        mimeType: 'image/webp',
        originalName: 'receipt.webp',
        documentType: 'payment_proof',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toEqual({ extension: 'webp' });

    const pdfBuf = Buffer.from('%PDF-1.7\n...');
    expect(
      validateUploadedFileBuffer({
        buffer: pdfBuf,
        mimeType: 'application/pdf',
        originalName: 'receipt.pdf',
        documentType: 'payment_proof',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toEqual({ extension: 'pdf' });
  });

  it('rejects empty files, spoofed MIME signatures, disallowed document types, and oversized payloads', () => {
    expect(() =>
      validateUploadedFileBuffer({
        buffer: Buffer.alloc(0),
        mimeType: 'image/png',
        originalName: 'empty.png',
        documentType: 'college_id',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toThrow(/empty/i);

    const fakePng = Buffer.from('#!/bin/sh\nrm -rf /');
    expect(() =>
      validateUploadedFileBuffer({
        buffer: fakePng,
        mimeType: 'image/png',
        originalName: 'exploit.png',
        documentType: 'college_id',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toThrow(/signature/i);

    const pdfBuf = Buffer.from('%PDF-1.7\n...');
    expect(() =>
      validateUploadedFileBuffer({
        buffer: pdfBuf,
        mimeType: 'application/pdf',
        originalName: 'receipt.pdf',
        documentType: 'college_id',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toThrow(/unsupported mime/i);

    const oversized = Buffer.alloc(DEFAULT_MAX_DRIVE_UPLOAD_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    expect(() =>
      validateUploadedFileBuffer({
        buffer: oversized,
        mimeType: 'image/jpeg',
        originalName: 'huge.jpg',
        documentType: 'payment_proof',
        maxBytes: DEFAULT_MAX_DRIVE_UPLOAD_BYTES,
      })
    ).toThrow(/limit/i);
  });

  it('sanitizes filenames against path traversal', () => {
    const clean = sanitizeStorageFileName('../../etc/passwd?foo=bar', 'png');
    expect(clean).not.toContain('..');
    expect(clean).not.toContain('/');
    expect(clean.endsWith('.png')).toBe(true);
  });
});
