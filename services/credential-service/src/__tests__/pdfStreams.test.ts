import { deflateSync } from 'node:zlib';
import { PDF } from '@libpdf/core';
import { expect, it } from 'vitest';
import { inspect } from '../pdf/inspect.js';

// A PDF 1.7 scanner-style image page. Store the catalog, page tree and page
// in a Flate-compressed object stream, with a separate compressed xref stream.
function compressed(extra = '', pageCount = 1) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R ' + extra + ' >>',
    '<< /Type /Pages /Kids [3 0 R] /Count ' + pageCount + ' >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 6 0 R >>',
  ];
  let header = '',
    body = '';
  objects.forEach((object, index) => {
    header += index + 1 + ' ' + body.length + ' ';
    body += object + ' ';
  });
  let data = Buffer.from('%PDF-1.7\n');
  const offsets = new Map<number, number>();
  function stream(id: number, dict: string, bytes: Buffer) {
    offsets.set(id, data.length);
    const zip = deflateSync(bytes);
    data = Buffer.concat([
      data,
      Buffer.from(
        id + ' 0 obj\n<< ' + dict + ' /Length ' + zip.length + ' /Filter /FlateDecode >>\nstream\n',
      ),
      zip,
      Buffer.from('\nendstream\nendobj\n'),
    ]);
  }
  stream(4, '/Type /ObjStm /N 3 /First ' + header.length, Buffer.from(header + body));
  stream(
    5,
    '/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceRGB',
    Buffer.from([255, 0, 0]),
  );
  stream(6, '', Buffer.from('q 300 0 0 400 0 0 cm /Im0 Do Q\n'));
  const start = data.length;
  offsets.set(7, start);
  const xref = Buffer.alloc(8 * 7);
  for (let i = 0; i < 8; i++) {
    xref[i * 7] = i === 0 ? 0 : i < 4 ? 2 : 1;
    xref.writeUInt32BE(i === 0 ? 0 : i < 4 ? 4 : offsets.get(i)!, i * 7 + 1);
    xref.writeUInt16BE(i === 0 ? 65535 : i < 4 ? i - 1 : 0, i * 7 + 5);
  }
  stream(7, '/Type /XRef /Size 8 /Root 1 0 R /W [1 4 2]', xref);
  return Buffer.concat([data, Buffer.from('startxref\n' + start + '\n%%EOF\n')]);
}

it('accepts compressed page dictionaries, images and xref streams', async () => {
  await expect(inspect(compressed(), 1)).resolves.toBeUndefined();
});

it('rejects active entries hidden inside a compressed object stream', async () => {
  for (const entry of [
    '/OpenAction << /S /JavaScript /JS (test) >>',
    '/J#53 (x)',
    '/Names << /EmbeddedFiles <<>> >>',
    '/AA <<>>',
  ]) {
    await expect(inspect(compressed(entry), 1)).rejects.toThrow(/interactive/);
  }
});

it('rejects inconsistent page counts and corrupt stream offsets', async () => {
  await expect(inspect(compressed('', 2), 2)).rejects.toThrow(/damaged/);
  const image = compressed();
  image[image.indexOf('stream\n', image.indexOf('/Subtype /Image')) + 7] ^= 255;
  await expect(inspect(image, 1)).rejects.toThrow(/damaged/);
  const damaged = compressed();
  damaged[damaged.lastIndexOf('startxref') + 10] = 49;
  await expect(inspect(damaged, 1)).rejects.toThrow(/damaged/);
});

it('rejects encrypted streams even with an empty user password', async () => {
  for (const userPassword of ['', 'test-only']) {
    const doc = PDF.create();
    doc.addPage();
    doc.setProtection({ ownerPassword: 'synthetic-owner', userPassword });
    const bytes = Buffer.from(await doc.save({ useXRefStream: true }));
    await expect(inspect(bytes, 1)).rejects.toThrow(/encrypted/);
  }
});

it(
  'checks a generated two-page sample',
  async () => {
    const sample = (await import('./pdfFixture.js')).pdf(2);
    await expect(inspect(sample, 2)).resolves.toBeUndefined();
    for (const size of [1, 3, 4]) await expect(inspect(sample, size)).rejects.toThrow(/exactly/);
  },
  15000,
);
