import { init } from '@embedpdf/pdfium';
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';

// One short-lived worker per validated file. Never hand the source PDF to a viewer.
self.onmessage = async ({ data }: MessageEvent<{ file: File; count: number }>) => {
  try {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw Error();
    const api = await init({
      wasmBinary: await response.arrayBuffer(),
      print: () => {},
      printErr: () => {},
    });
    api.PDFiumExt_Init();
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    const memory = api.pdfium as typeof api.pdfium & { HEAPU8: Uint8Array };
    const ptr = memory.wasmExports.malloc(bytes.length);
    if (!ptr) throw Error();
    memory.HEAPU8.set(bytes, ptr);
    const doc = api.FPDF_LoadMemDocument(ptr, bytes.length, '');
    if (!doc || api.FPDF_GetPageCount(doc) !== data.count) throw Error();
    for (let index = 0; index < data.count; index++) {
      const page = api.FPDF_LoadPage(doc, index);
      if (!page) throw Error();
      const w = api.FPDF_GetPageWidthF(page);
      const h = api.FPDF_GetPageHeightF(page);
      if (!(w > 0 && h > 0 && Number.isFinite(w + h))) throw Error();
      const scale = 1600 / Math.max(w, h);
      const width = Math.max(1, Math.round(w * scale));
      const height = Math.max(1, Math.round(h * scale));
      const bitmap = api.FPDFBitmap_Create(width, height, 0);
      if (!bitmap) throw Error();
      api.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
      // Reverse byte order gives canvas-compatible RGBx.
      api.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, 0x10);
      const start = api.FPDFBitmap_GetBuffer(bitmap);
      const pixels = memory.HEAPU8.slice(start, start + width * height * 4);
      for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      api.FPDFBitmap_Destroy(bitmap);
      api.FPDF_ClosePage(page);
      self.postMessage({ width, height, buffer: pixels.buffer }, { transfer: [pixels.buffer] });
    }
    api.FPDF_CloseDocument(doc);
    memory.wasmExports.free(ptr);
  } catch {
    self.postMessage({ error: true });
  }
};
