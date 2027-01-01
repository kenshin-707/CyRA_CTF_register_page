// Shared by the browser and server workers. Inspect decoded PDF objects, including
// compressed dictionaries and escaped names, before allowing a local preview.
import { PDF } from '@libpdf/core';

const restrictedKeys = new Set([
  'JS',
  'JavaScript',
  'OpenAction',
  'AA',
  'Launch',
  'URI',
  'Action',
  'RichMedia',
  'AcroForm',
  'XFA',
  'Filespec',
  'EmbeddedFile',
  'EmbeddedFiles',
  'SubmitForm',
  'GoToR',
  'Sound',
  'Movie',
  'EF',
  'AF',
  'RichMediaContent',
  'RichMediaSettings',
]);
const unsafeNames = new Set([
  'JavaScript',
  'Launch',
  'GoToR',
  'GoToE',
  'SubmitForm',
  'ImportData',
  'URI',
  'Action',
  'EmbeddedFile',
  'Filespec',
  'RichMedia',
  'Movie',
  'Sound',
  'FileAttachment',
]);

async function checkDocument(pdf, expected) {
  const trailer = pdf.context.info.trailer;
  if (pdf.isEncrypted || trailer.has('Encrypt')) return 'encrypted';
  if (pdf.recoveredViaBruteForce || pdf.warnings.length) return 'invalid';
  const resolve = (ref) => pdf.getObject(ref);
  const catalog = pdf.getCatalog();
  if (catalog.getName('Type', resolve)?.value !== 'Catalog') return 'invalid';

  // Count distinct leaves independently of the declared /Count. Reject cycles,
  // repeated children and missing page references rather than repairing them.
  const pages = new Set();
  function count(node, depth) {
    if (!node || depth > 32 || pages.has(node)) throw Error();
    pages.add(node);
    const kind = node.getName('Type', resolve)?.value;
    if (kind === 'Page') return 1;
    const kids = node.getArray('Kids', resolve);
    if (kind !== 'Pages' || !kids?.length || kids.length > 10000) throw Error();
    let n = 0;
    for (const kid of kids) {
      if (kid.type !== 'ref') throw Error();
      n += count(resolve(kid), depth + 1);
    }
    if (node.getNumber('Count', resolve)?.value !== n) throw Error();
    return n;
  }
  const actual = count(catalog.getDict('Pages', resolve), 0);
  if (actual !== pdf.getPageCount()) return 'invalid';
  if (actual !== expected) return 'pages';

  let remaining = 128 * 1024 * 1024;
  const seen = new Set();
  const pending = [trailer, catalog];
  let budget = 100000;
  while (pending.length) {
    if (--budget < 0) return 'complex';
    const value = pending.pop();
    if (!value) return 'invalid';
    if (seen.has(value)) continue;
    seen.add(value);
    if (value.type === 'ref') {
      pending.push(resolve(value));
    } else if (value.type === 'array') {
      if (value.length > budget) return 'complex';
      for (const item of value) pending.push(item);
    } else if (value.type === 'dict' || value.type === 'stream') {
      if (value.has('Encrypt')) return 'encrypted';
      if (value.has('Annots') && value.getArray('Annots', resolve)?.length !== 0) return 'active';
      if (value.type === 'stream') {
        if (value.has('F') || value.has('FFilter')) return 'active';
        if (value.data.length !== value.getNumber('Length', resolve)?.value) return 'invalid';
        const filters = value.get('Filter', resolve);
        const first = filters?.type === 'array' ? filters.at(0, resolve) : filters;
        // PDF decoders can silently repair truncated Flate streams. Check the
        // checksum and drain in chunks, without retaining the decoded images.
        if (first?.value === 'FlateDecode' || first?.value === 'Fl') {
          const reader = new Blob([value.data])
            .stream()
            .pipeThrough(new DecompressionStream('deflate'))
            .getReader();
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            remaining -= chunk.value.byteLength;
            if (remaining < 0) {
              await reader.cancel();
              return 'complex';
            }
          }
        }
        if (value.getName('Subtype', resolve)?.value === 'Image') {
          const width = value.getNumber('Width', resolve)?.value;
          const height = value.getNumber('Height', resolve)?.value;
          if (!(width > 0 && height > 0)) return 'invalid';
          if (width * height > 40000000) return 'complex';
        }
      }
      for (const [key, item] of value) {
        if (restrictedKeys.has(key.value)) return 'active';
        pending.push(item);
      }
    } else if (value.type === 'name' && unsafeNames.has(value.value)) {
      return 'active';
    }
  }
  for (const page of pdf.getPages()) {
    if (!(page.width > 0 && page.height > 0)) return 'invalid';
  }
  return pdf.warnings.length ? 'invalid' : 'ok';
}

export async function parsePdf(bytes, expected) {
  try {
    const pdf = await PDF.load(bytes, { lenient: false });
    return await checkDocument(pdf, expected);
  } catch (err) {
    // Never forward a library diagnostic or document text.
    return /password|encrypt|authentication/i.test(err?.message ?? '') ? 'encrypted' : 'invalid';
  }
}
