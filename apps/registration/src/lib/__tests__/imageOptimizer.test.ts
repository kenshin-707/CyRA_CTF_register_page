import { describe, expect, it, vi } from 'vitest';
import { MAX_IMAGE_UPLOAD_BYTES } from '../constants';
import {
  DOCUMENT_OPTIMIZATION_PROFILES,
  getOptimizationSummaryForFile,
  optimizeRegistrationUploadFile,
  runSequentiallyInImageQueue,
  type DecodedRaster,
} from '../imageOptimizer';

function makeFile(name: string, type: string, sizeBytes: number): File {
  const buf = new Uint8Array(sizeBytes);
  return new File([buf], name, { type, lastModified: 1700000000000 });
}

function makeFakeDecoder(width: number, height: number) {
  const cleanup = vi.fn();
  const decode = vi.fn(
    async (): Promise<DecodedRaster> => ({
      source: {} as CanvasImageSource,
      width,
      height,
      cleanup,
    })
  );
  return { decode, cleanup };
}

describe('browser-side registration image optimizer', () => {
  it('defines exact Profile A (85%, 1600px) and Profile B (92%, 1800px) settings', () => {
    expect(DOCUMENT_OPTIMIZATION_PROFILES.college_id).toEqual({
      key: 'college_id',
      quality: 0.85,
      maxWidth: 1600,
    });
    expect(DOCUMENT_OPTIMIZATION_PROFILES.payment_screenshot).toEqual({
      key: 'payment_screenshot',
      quality: 0.92,
      maxWidth: 1800,
    });
  });

  it('converts oversized JPEG/PNG to smaller WebP with .webp extension and records summary', async () => {
    const bigJpeg = makeFile('student_id.jpg', 'image/jpeg', 3 * 1024 * 1024);
    const { decode, cleanup } = makeFakeDecoder(3200, 2000);
    const encodeWebp = vi.fn(async (_decoded, profile) => {
      expect(profile.quality).toBe(0.85);
      expect(profile.maxWidth).toBe(1600);
      return new Blob([new Uint8Array(240 * 1024)], { type: 'image/webp' });
    });

    const res = await optimizeRegistrationUploadFile(
      bigJpeg,
      { profileKey: 'college_id' },
      { decode, encodeWebp }
    );

    expect(res.wasOptimized).toBe(true);
    expect(res.retainedOriginal).toBe(false);
    expect(res.file.name).toBe('student_id.webp');
    expect(res.file.type).toBe('image/webp');
    expect(res.file.size).toBe(240 * 1024);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(getOptimizationSummaryForFile(res.file)).toContain('→');
  });

  it('skips re-encoding when input is already WebP within maxWidth and <= 2 MiB', async () => {
    const existingWebp = makeFile('receipt.webp', 'image/webp', 120 * 1024);
    const { decode, cleanup } = makeFakeDecoder(1200, 1600);
    const encodeWebp = vi.fn();

    const res = await optimizeRegistrationUploadFile(
      existingWebp,
      { profileKey: 'payment_screenshot' },
      { decode, encodeWebp }
    );

    expect(encodeWebp).not.toHaveBeenCalled();
    expect(res.retainedOriginal).toBe(true);
    expect(res.file).toBe(existingWebp);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('retains untouched original (never renaming PNG/JPEG to .webp) when WebP is larger', async () => {
    const smallPng = makeFile('screenshot.png', 'image/png', 150 * 1024);
    const { decode, cleanup } = makeFakeDecoder(1080, 1920);
    const encodeWebp = vi.fn(
      async () => new Blob([new Uint8Array(220 * 1024)], { type: 'image/webp' })
    );

    const res = await optimizeRegistrationUploadFile(
      smallPng,
      { profileKey: 'payment_screenshot' },
      { decode, encodeWebp }
    );

    expect(res.wasOptimized).toBe(false);
    expect(res.retainedOriginal).toBe(true);
    expect(res.file).toBe(smallPng);
    expect(res.file.name).toBe('screenshot.png');
    expect(res.file.type).toBe('image/png');
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('falls back safely on conversion failure if original <= 2 MiB, and rejects if > 2 MiB', async () => {
    const smallJpeg = makeFile('valid.jpg', 'image/jpeg', 600 * 1024);
    const okFallback = await optimizeRegistrationUploadFile(
      smallJpeg,
      { profileKey: 'college_id' },
      {
        decode: async () => {
          throw new Error('Canvas WebP unsupported');
        },
      }
    );
    expect(okFallback.file).toBe(smallJpeg);
    expect(okFallback.retainedOriginal).toBe(true);

    const hugeJpeg = makeFile('huge.jpg', 'image/jpeg', MAX_IMAGE_UPLOAD_BYTES + 1024);
    await expect(
      optimizeRegistrationUploadFile(
        hugeJpeg,
        { profileKey: 'college_id' },
        {
          decode: async () => {
            throw new Error('Canvas WebP unsupported');
          },
        }
      )
    ).rejects.toThrow(/2 MB/i);
  });

  it('rejects optimized WebP output that still exceeds 2 MiB', async () => {
    const hugePng = makeFile('huge.png', 'image/png', 4 * 1024 * 1024);
    const { decode } = makeFakeDecoder(3200, 2400);
    await expect(
      optimizeRegistrationUploadFile(
        hugePng,
        { profileKey: 'payment_screenshot' },
        {
          decode,
          encodeWebp: async () =>
            new Blob([new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 1)], { type: 'image/webp' }),
        }
      )
    ).rejects.toThrow(/2 MB/i);
  });

  it('bypasses Canvas conversion for valid PDF payment receipts while enforcing 2 MiB limit', async () => {
    const decode = vi.fn();
    const validPdf = makeFile('receipt.pdf', 'application/pdf', 450 * 1024);
    const pdfRes = await optimizeRegistrationUploadFile(
      validPdf,
      { profileKey: 'payment_screenshot', isPdfAllowed: true },
      { decode }
    );
    expect(decode).not.toHaveBeenCalled();
    expect(pdfRes.file).toBe(validPdf);

    const bigPdf = makeFile('big.pdf', 'application/pdf', MAX_IMAGE_UPLOAD_BYTES + 1);
    await expect(
      optimizeRegistrationUploadFile(
        bigPdf,
        { profileKey: 'payment_screenshot', isPdfAllowed: true },
        { decode }
      )
    ).rejects.toThrow(/2 MB/i);
  });

  it('executes image optimization tasks strictly sequentially', async () => {
    const events: string[] = [];
    let active = 0;

    const makeTask = (id: number) =>
      runSequentiallyInImageQueue(async () => {
        active += 1;
        expect(active).toBe(1);
        events.push(`start-${id}`);
        await new Promise((r) => { setTimeout(r, 10); });
        events.push(`end-${id}`);
        active -= 1;
      });

    await Promise.all([makeTask(1), makeTask(2), makeTask(3)]);
    expect(events).toEqual(['start-1', 'end-1', 'start-2', 'end-2', 'start-3', 'end-3']);
  });
});
