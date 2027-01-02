import { useEffect, useRef, useState } from 'react';
import { FileCheck2, FileUp } from 'lucide-react';
import { DocumentPreview } from './DocumentPreview';
import { checkTeamPdf } from './checkTeamPdf';
import {
  PDF_LIMIT,
  PdfValidationError,
} from '../../../../services/credential-service/src/pdf/validate';

type Props = {
  size: number;
  participants?: string[];
  file?: File;
  onChange: (file?: File) => void;
  disabled?: boolean;
};

export function TeamPdfCard({ size, participants, file, onChange, disabled }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController>();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const requirement = `Your PDF must contain exactly ${size} page${size === 1 ? '' : 's'}.`;

  useEffect(
    () => () => {
      active.current?.abort();
    },
    [size],
  );
  async function select(files: File[]) {
    if (disabled) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    onChange(undefined);
    setError('');
    setReading(false);
    if (!files.length) return;
    const [next] = files;
    if (
      files.length !== 1 ||
      (next.type && next.type !== 'application/pdf' && next.type !== 'application/octet-stream') ||
      !/\.pdf$/i.test(next.name)
    ) {
      setError('Select a single PDF file.');
      return;
    }
    if (next.size >= PDF_LIMIT) {
      setError('Choose a file smaller than 3 MB (3,000,000 bytes).');
      return;
    }
    setReading(true);
    try {
      // Snapshot before validation transfers the buffer to its worker. A disk-backed
      // File can become unreadable if the source is moved during payment.
      const bytes = await next.arrayBuffer();
      const snapshot = new File([bytes], next.name, { type: 'application/pdf' });
      await checkTeamPdf(new Uint8Array(bytes), size, signal);
      if (!signal.aborted) onChange(snapshot);
    } catch (e) {
      if (!signal.aborted)
        setError(e instanceof PdfValidationError ? e.message : 'Unable to read this PDF.');
    } finally {
      if (!signal.aborted) setReading(false);
    }
  }

  return (
    <section
      aria-label="Team College ID Proof"
      aria-busy={reading}
      className="min-w-0 space-y-4 rounded-2xl border border-white/70 bg-white/50 p-4 text-base text-slate-800 shadow-sm backdrop-blur-lg dark:border-white/15 dark:bg-white/5 dark:text-[#E4DFEF] sm:p-6"
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void select(Array.from(e.dataTransfer.files));
      }}
    >
      <h3 className="flex items-center gap-2 text-base font-semibold sm:text-lg">
        <FileCheck2 className="shrink-0 text-[#C80858] dark:text-[#FF9FCA]" size={21} aria-hidden />
        Team College ID Proof
      </h3>
      <ul className="list-disc space-y-1 pl-5 leading-relaxed">
        <li>Combine all team members’ college IDs into a single PDF.</li>
        <li>Each page must contain one participant’s college ID.</li>
        <li>Arrange the IDs in the same order as participant registration.</li>
        <li>File size must be below 3 MB.</li>
        <li>Only PDF files are accepted.</li>
      </ul>
      <p aria-live="polite" className="font-semibold text-[#AA064C] dark:text-[#FF9FCA]">
        {requirement}
      </p>
      <input
        ref={picker}
        hidden
        disabled={disabled}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Team college ID PDF"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (files.length) void select(files);
        }}
      />
      {!file && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => picker.current?.click()}
          className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 transition-colors motion-reduce:transition-none focus-visible:outline-rose-500 ${dragging ? 'border-[#C80858] bg-pink-400/20' : 'border-pink-500/40 bg-white/40 hover:bg-pink-400/10 dark:bg-black/15'}`}
        >
          <FileUp size={24} aria-hidden />
          <span className="font-semibold">{reading ? 'Checking PDF…' : 'Select PDF'}</span>
          <span className="text-sm">or drag and drop here</span>
        </button>
      )}
      {error && (
        <p role="alert" className="font-medium text-rose-700 dark:text-rose-200">
          {error}
        </p>
      )}
      {file && (
        <div className={dragging ? 'rounded-xl ring-2 ring-pink-400' : ''}>
          <DocumentPreview
            file={file}
            count={size}
            participants={participants}
            disabled={disabled}
            replace={() => picker.current?.click()}
            remove={() => void select([])}
          />
        </div>
      )}
      <p className="text-sm leading-relaxed">
        Check the page order and legibility. Your PDF stays on this device until payment is
        confirmed.
      </p>
    </section>
  );
}
