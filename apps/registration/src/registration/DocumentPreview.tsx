import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  RefreshCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

type Page = { width: number; height: number; buffer: ArrayBuffer };
const cache = new WeakMap<File, Page[]>();
const control =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-pink-500/25 px-3 text-sm font-semibold transition-colors enabled:hover:bg-pink-400/15 disabled:opacity-40 motion-reduce:transition-none';

function PageImage({ page }: { page: Page }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current
      ?.getContext('2d')
      ?.putImageData(new ImageData(new Uint8ClampedArray(page.buffer), page.width, page.height), 0, 0);
  }, [page]);
  return (
    <canvas ref={ref} width={page.width} height={page.height} className="h-full w-full object-contain" />
  );
}

function Viewer({
  pages,
  names,
  initial,
  close,
}: {
  pages: Page[];
  names: string[];
  initial: number;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initial);
  const [zoom, setZoom] = useState(100);
  function move(delta: number) {
    if (!pages[index + delta]) return;
    setIndex(index + delta);
    setZoom(100);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="College ID preview"
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}
      className="m-auto h-[92dvh] max-h-[96dvh] w-[960px] max-w-[96vw] overflow-hidden rounded-2xl border border-white/30 bg-[#fff8fc] text-slate-900 shadow-2xl backdrop:bg-slate-950/75 dark:bg-[#211a31] dark:text-white"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-2 p-3">
          <div aria-live="polite" className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-sm">
              Page {index + 1} of {pages.length}
            </p>
            <strong>{names[index]}</strong>
          </div>
          <button type="button" className={control} aria-label="Close preview" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div
          key={index}
          className="min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-900/10 dark:bg-black/30"
        >
          <div style={{ width: zoom + '%', height: zoom + '%' }}>
            <PageImage page={pages[index]} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1 p-2 sm:gap-3">
          <button
            type="button"
            className={control}
            aria-label="Previous page"
            disabled={!index}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className={control}
            aria-label="Zoom out"
            disabled={zoom <= 75}
            onClick={() => setZoom(zoom - 25)}
          >
            <ZoomOut size={18} />
          </button>
          <button
            type="button"
            className="min-h-11 w-14 text-sm font-bold"
            aria-label="Reset zoom"
            onClick={() => setZoom(100)}
          >
            {zoom}%
          </button>
          <button
            type="button"
            className={control}
            aria-label="Zoom in"
            disabled={zoom >= 300}
            onClick={() => setZoom(zoom + 25)}
          >
            <ZoomIn size={18} />
          </button>
          <button
            type="button"
            className={control}
            aria-label="Next page"
            disabled={index === pages.length - 1}
            onClick={() => move(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </dialog>
  );
}

type Props = {
  file: File;
  count: number;
  participants?: string[];
  replace?: () => void;
  remove?: () => void;
  disabled?: boolean;
};
export function DocumentPreview({ file, count, participants, replace, remove, disabled }: Props) {
  const [pages, setPages] = useState<Page[]>(() => cache.get(file) ?? []);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState<number>();
  const names = Array.from(
    { length: count },
    (_, i) => participants?.[i]?.trim() || 'Participant ' + (i + 1),
  );
  useEffect(() => {
    if (cache.has(file)) return;
    const worker = new Worker(new URL('./pdfPreview.worker.ts', import.meta.url), { type: 'module' });
    const result: Page[] = [];
    function stop() {
      clearTimeout(timer);
      worker.terminate();
    }
    function fail() {
      stop();
      setFailed(true);
    }
    const timer = setTimeout(fail, 30000);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      result.push(data);
      if (result.length === count) {
        stop();
        cache.set(file, result);
        setPages(result);
      }
    };
    worker.postMessage({ file, count });
    return stop;
  }, [file, count]);
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
          <span className="flex shrink-0 flex-col items-center rounded-xl bg-pink-400/15 p-2 text-sm font-bold text-[#aa064c] dark:text-[#ff9fca]">
            <FileText size={22} />
            PDF
          </span>
          <div className="min-w-0">
            <p className="font-semibold [overflow-wrap:anywhere]">{file.name}</p>
            <p className="text-sm">
              {file.size >= 1000000
                ? (file.size / 1000000).toFixed(2) + ' MB'
                : (file.size / 1000).toFixed(1) + ' KB'}{' '}
              · {count} {count === 1 ? 'page' : 'pages'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200">
          <BadgeCheck size={17} />
          Document validated
        </span>
      </div>
      {failed ? (
        <p role="alert">Preview unavailable. Check the page order on your device before continuing.</p>
      ) : !pages.length ? (
        <p role="status">Preparing preview…</p>
      ) : (
        replace && (
          <div className="flex snap-x gap-3 overflow-x-auto p-1 pb-3">
            {pages.map((page, i) => (
              <button
                type="button"
                key={i}
                disabled={disabled}
                onClick={() => setCurrent(i)}
                className="group w-36 shrink-0 snap-start self-start text-left text-sm [overflow-wrap:anywhere]"
              >
                <div className="h-40 rounded-xl border border-pink-400/25 bg-slate-900/5 p-2 shadow-sm transition-colors group-hover:border-pink-500 motion-reduce:transition-none dark:bg-black/25">
                  <PageImage page={page} />
                </div>
                <span className="mt-2 block font-semibold text-[#aa064c] dark:text-[#ff9fca]">
                  Page {i + 1}
                </span>
                {names[i]}
              </button>
            ))}
          </div>
        )
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || !pages.length}
          className={control}
          onClick={() => setCurrent(0)}
        >
          <Eye size={17} />
          {replace ? 'Preview' : 'View document'}
        </button>
        {replace && (
          <button type="button" disabled={disabled} className={control} onClick={replace}>
            <RefreshCw size={16} />
            Replace
          </button>
        )}
        {remove && (
          <button
            type="button"
            disabled={disabled}
            className={control + ' text-rose-700 dark:text-rose-200'}
            onClick={remove}
          >
            <Trash2 size={16} />
            Remove
          </button>
        )}
      </div>
      {current !== undefined && (
        <Viewer pages={pages} names={names} initial={current} close={() => setCurrent(undefined)} />
      )}
    </div>
  );
}
