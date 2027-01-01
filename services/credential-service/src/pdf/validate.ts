export const PDF_LIMIT = 3_000_000;
export class PdfValidationError extends Error {}

export function checkResult(code: unknown, size: number) {
  if (code === 'ok') return;
  const message =
    code === 'pages'
      ? `Your PDF must contain exactly ${size} ${size === 1 ? 'page' : 'pages'}, one ID per participant.`
      : code === 'encrypted'
        ? 'This PDF is encrypted. Save a copy without password protection and select it again.'
        : code === 'active'
          ? 'This PDF contains links, forms, attachments or other interactive content. Export a flat PDF and try again.'
          : code === 'complex'
            ? 'This PDF is too complex to check safely. Reduce the scan resolution and export it again.'
            : code === 'unavailable'
              ? 'PDF validation is temporarily unavailable. Please retry.'
              : 'This PDF is incomplete or damaged. Export a new PDF from the original scans and try again.';
  throw new PdfValidationError(message);
}

// Cheap rejection before starting a worker. The parser owns all xref decoding.
export function checkEnvelope(bytes: Uint8Array, size: number) {
  if (bytes.length >= PDF_LIMIT)
    throw new PdfValidationError('Choose a PDF below 3 MB (3,000,000 bytes).');
  if (!bytes.length || !Number.isInteger(size) || size < 1 || size > 4) checkResult('invalid', size);
  const decoder = new TextDecoder('latin1');
  const start = decoder.decode(bytes.subarray(0, 16));
  const end = decoder.decode(bytes.subarray(-2048));
  const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(end);
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(start) ||
    !trailer ||
    +trailer[1] >= bytes.length ||
    +trailer[1] === 0
  ) {
    checkResult('invalid', size);
  }
}
