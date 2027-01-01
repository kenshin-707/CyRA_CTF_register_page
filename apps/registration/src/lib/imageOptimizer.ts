import {
  ALLOWED_ID_MIME_TYPES,
  ALLOWED_PAYMENT_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
} from './constants';

export type DocumentOptimizationProfileKey = 'college_id' | 'payment_screenshot';

export interface OptimizationProfile {
  key: DocumentOptimizationProfileKey;
  quality: number;
  maxWidth: number;
}

export const DOCUMENT_OPTIMIZATION_PROFILES: Record<
  DocumentOptimizationProfileKey,
  OptimizationProfile
> = {
  college_id: {
    key: 'college_id',
    quality: 0.85,
    maxWidth: 1600,
  },
  payment_screenshot: {
    key: 'payment_screenshot',
    quality: 0.92,
    maxWidth: 1800,
  },
};

// Bounded raw decode cap prevents low-end mobile browsers from OOMing on extreme inputs
const MAX_RAW_INPUT_BYTES = 25 * 1024 * 1024;

export interface OptimizationResult {
  file: File;
  originalBytes: number;
  finalBytes: number;
  wasOptimized: boolean;
  retainedOriginal: boolean;
  summaryText: string | null;
}

export function formatReadableFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Strict sequential promise chain so low-end devices never decode multiple images at once
let optimizationQueue: Promise<void> = Promise.resolve();

// Auto-reclaimed map preserving optimization summary badges across Back/Forward wizard steps
const optimizationSummaryCache = new WeakMap<File, string>();

export function getOptimizationSummaryForFile(file: File | null): string | null {
  if (!file) return null;
  return optimizationSummaryCache.get(file) ?? null;
}

export function runSequentiallyInImageQueue<T>(task: () => Promise<T>): Promise<T> {
  const resultPromise = optimizationQueue.then(task, task);
  optimizationQueue = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

function replaceExtensionWithWebp(originalName: string): string {
  const trimmed = originalName.trim() || 'document';
  const dotIdx = trimmed.lastIndexOf('.');
  const base = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  return `${base}.webp`;
}

export interface DecodedRaster {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

export async function decodeBrowserImage(file: File): Promise<DecodedRaster> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // Ignore already-closed bitmap
        }
      },
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = objectUrl;
    if (typeof img.decode === 'function') {
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to decode selected image'));
      });
    }
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function encodeCanvasToWebpBlob(
  decoded: DecodedRaster,
  profile: OptimizationProfile
): Promise<Blob> {
  if (decoded.width <= 0 || decoded.height <= 0) {
    throw new Error('Selected image has invalid dimensions.');
  }

  const targetWidth = Math.min(decoded.width, profile.maxWidth);
  const targetHeight = Math.max(
    1,
    Math.round(decoded.height * (targetWidth / decoded.width))
  );

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error('Browser failed to encode WebP image.'));
            return;
          }
          resolve(result);
        },
        'image/webp',
        profile.quality
      );
    });

    if (blob.type !== 'image/webp') {
      throw new Error(`Browser produced unexpected MIME "${blob.type}" instead of image/webp.`);
    }

    return blob;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export interface OptimizerDependencies {
  decode?: (file: File) => Promise<DecodedRaster>;
  encodeWebp?: (decoded: DecodedRaster, profile: OptimizationProfile) => Promise<Blob>;
}

/**
 * Validates and optimizes a registration upload file according to document profile rules.
 *
 * Safeguards:
 * - PDF payment receipts bypass image conversion completely (validated <= 2 MiB).
 * - WebP images already within profile maxWidth and <= 2 MiB are kept without re-encoding.
 * - Larger WebP output or conversion failures fall back safely to the original only when <= 2 MiB.
 * - Never renames JPEG/PNG files with `.webp` and never degrades quality to hit a target size.
 */
export async function optimizeRegistrationUploadFile(
  file: File,
  options: {
    profileKey: DocumentOptimizationProfileKey;
    isPdfAllowed?: boolean;
  },
  deps?: OptimizerDependencies
): Promise<OptimizationResult> {
  const allowedMimes = options.isPdfAllowed ? ALLOWED_PAYMENT_MIME_TYPES : ALLOWED_ID_MIME_TYPES;
  const mime = (file.type || '').trim().toLowerCase();

  if (!allowedMimes.includes(mime)) {
    throw new Error(
      `Unsupported format. Allowed: ${options.isPdfAllowed ? 'JPG, JPEG, PNG, WebP, or PDF' : 'JPG, JPEG, PNG, or WebP'}.`
    );
  }

  if (file.size === 0) {
    throw new Error('Selected file appears to be empty.');
  }

  // Bypass Canvas conversion completely for PDF payment receipts
  if (mime === 'application/pdf') {
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      throw new Error(
        `File "${file.name}" (${formatReadableFileSize(file.size)}) exceeds the 2 MB maximum upload limit.`
      );
    }
    return {
      file,
      originalBytes: file.size,
      finalBytes: file.size,
      wasOptimized: false,
      retainedOriginal: true,
      summaryText: null,
    };
  }

  if (file.size > MAX_RAW_INPUT_BYTES) {
    throw new Error(
      `Image "${file.name}" is too large (${formatReadableFileSize(file.size)}). Choose an image under 25 MB.`
    );
  }

  const profile = DOCUMENT_OPTIMIZATION_PROFILES[options.profileKey];
  const decodeFn = deps?.decode ?? decodeBrowserImage;
  const encodeFn = deps?.encodeWebp ?? encodeCanvasToWebpBlob;

  return runSequentiallyInImageQueue(async () => {
    let decoded: DecodedRaster | null = null;
    try {
      decoded = await decodeFn(file);

      // Rule 1: Existing WebP already within max width & 2 MiB cap is retained without re-encoding
      if (
        mime === 'image/webp' &&
        decoded.width <= profile.maxWidth &&
        file.size <= MAX_IMAGE_UPLOAD_BYTES
      ) {
        return {
          file,
          originalBytes: file.size,
          finalBytes: file.size,
          wasOptimized: false,
          retainedOriginal: true,
          summaryText: null,
        };
      }

      const webpBlob = await encodeFn(decoded, profile);

      // Rule 2: If WebP output is >= original (and original is valid), retain untouched original
      if (webpBlob.size >= file.size) {
        if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
          throw new Error(
            `Image "${file.name}" (${formatReadableFileSize(file.size)}) exceeds the 2 MB maximum upload limit.`
          );
        }
        return {
          file,
          originalBytes: file.size,
          finalBytes: file.size,
          wasOptimized: false,
          retainedOriginal: true,
          summaryText: null,
        };
      }

      // Rule 4: Enforce strict 2 MiB limit on final optimized WebP
      if (webpBlob.size > MAX_IMAGE_UPLOAD_BYTES) {
        throw new Error(
          `Optimized image (${formatReadableFileSize(webpBlob.size)}) still exceeds the 2 MB maximum upload limit.`
        );
      }

      const optimizedFile = new File([webpBlob], replaceExtensionWithWebp(file.name), {
        type: 'image/webp',
        lastModified: file.lastModified,
      });
      const summaryText = `Image optimized: ${formatReadableFileSize(file.size)} → ${formatReadableFileSize(optimizedFile.size)}`;
      optimizationSummaryCache.set(optimizedFile, summaryText);

      return {
        file: optimizedFile,
        originalBytes: file.size,
        finalBytes: optimizedFile.size,
        wasOptimized: true,
        retainedOriginal: false,
        summaryText,
      };
    } catch (err) {
      // Rule 3: On conversion failure, retain original ONLY if it already meets <= 2 MiB & format checks
      if (
        err instanceof Error &&
        /(exceeds the 2 MB|too large|invalid dimensions|appears to be empty)/i.test(err.message)
      ) {
        throw err;
      }

      if (file.size <= MAX_IMAGE_UPLOAD_BYTES) {
        return {
          file,
          originalBytes: file.size,
          finalBytes: file.size,
          wasOptimized: false,
          retainedOriginal: true,
          summaryText: null,
        };
      }

      throw new Error(
        `Could not optimize "${file.name}" below the 2 MB maximum upload limit. Please select a smaller image.`
      );
    } finally {
      decoded?.cleanup();
    }
  });
}
