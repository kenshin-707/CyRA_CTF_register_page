import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { init } from '@embedpdf/pdfium';
import { parsePdf } from './parse.mjs';

// Give the function tracer an explicit dependency on the binary exported by PDFium.
const require = createRequire(import.meta.url);
const binaryPath = require.resolve('@embedpdf/pdfium/pdfium.wasm');

// Use the packaged WASM binary only. Every job owns its own isolated instance.
async function render(bytes, size) {
  const wasmBinary = await readFile(binaryPath);
  const api = await init({ wasmBinary, print: () => {}, printErr: () => {} });
  api.PDFiumExt_Init();
  const memory = api.pdfium;
  const ptr = memory.wasmExports.malloc(bytes.length);
  if (!ptr) return 'complex';
  memory.HEAPU8.set(bytes, ptr);
  const doc = api.FPDF_LoadMemDocument(ptr, bytes.length, '');
  if (!doc) return api.FPDF_GetLastError() === 4 ? 'encrypted' : 'invalid';
  if (api.FPDF_GetSecurityHandlerRevision(doc) !== -1) return 'encrypted';
  if (!api.FPDF_DocumentHasValidCrossReferenceTable(doc) || api.FPDF_GetPageCount(doc) !== size)
    return 'invalid';
  if (
    api.FPDF_GetFormType(doc) ||
    api.FPDFDoc_GetAttachmentCount(doc) ||
    api.FPDFDoc_GetJavaScriptActionCount(doc)
  )
    return 'active';
  const bitmap = api.FPDFBitmap_Create(256, 256, 0);
  if (!bitmap) return 'complex';
  for (let i = 0; i < size; i++) {
    const page = api.FPDF_LoadPage(doc, i);
    if (!page) return 'invalid';
    if (api.FPDFPage_GetAnnotCount(page)) return 'active';
    api.FPDF_RenderPageBitmap(bitmap, page, 0, 0, 256, 256, 0, 0);
    api.FPDF_ClosePage(page);
  }
  api.FPDFBitmap_Destroy(bitmap);
  api.FPDF_CloseDocument(doc);
  memory.wasmExports.free(ptr);
  return 'ok';
}

const { bytes, size } = workerData;
const result = await parsePdf(bytes, size);
parentPort.postMessage(result === 'ok' ? await render(bytes, size) : result);
