import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FileCheck2, ImagePlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import {
  formatReadableFileSize,
  getOptimizationSummaryForFile,
  optimizeRegistrationUploadFile,
  type DocumentOptimizationProfileKey,
} from '../lib/imageOptimizer';
import { SmoothInlineStatus } from './smoothui/SmoothRegistrationMotion';

interface RegistrationFileUploadProps {
  label: string;
  accept: string;
  allowedMimeTypes: string[];
  emptyHint: string;
  file: File | null;
  onChange: (file: File | null) => void;
  optimizationProfile: DocumentOptimizationProfileKey;
  onProcessingChange?: (processing: boolean) => void;
  isPdfAllowed?: boolean;
}

export function RegistrationFileUpload({
  label,
  accept,
  allowedMimeTypes: _allowedMimeTypes,
  emptyHint,
  file,
  onChange,
  optimizationProfile,
  onProcessingChange,
  isPdfAllowed = false,
}: RegistrationFileUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const jobIdRef = useRef(0);
  const processingCallbackRef = useRef(onProcessingChange);
  processingCallbackRef.current = onProcessingChange;

  const shouldReduceMotion = useReducedMotion();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [optimizing, setOptimizing] = useState(false);

  useEffect(() => {
    if (!file || file.type === 'application/pdf') {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    return () => {
      jobIdRef.current += 1;
      processingCallbackRef.current?.(false);
    };
  }, []);

  const handleFileSelect = async (selected: File | null) => {
    setFileError(null);
    if (!selected) {
      return;
    }

    const currentJobId = ++jobIdRef.current;
    setOptimizing(true);
    processingCallbackRef.current?.(true);

    try {
      const result = await optimizeRegistrationUploadFile(selected, {
        profileKey: optimizationProfile,
        isPdfAllowed,
      });

      // Ignore stale result if the user removed or replaced the file mid-optimization
      if (jobIdRef.current !== currentJobId) {
        return;
      }

      onChange(result.file);
    } catch (err) {
      if (jobIdRef.current !== currentJobId) {
        return;
      }
      setFileError(
        err instanceof Error ? err.message : 'Unable to process selected file. Please choose another file.'
      );
      if (inputRef.current) inputRef.current.value = '';
    } finally {
      if (jobIdRef.current === currentJobId) {
        setOptimizing(false);
        processingCallbackRef.current?.(false);
      }
    }
  };

  const handleRemove = () => {
    jobIdRef.current += 1;
    setOptimizing(false);
    processingCallbackRef.current?.(false);
    setFileError(null);
    if (inputRef.current) inputRef.current.value = '';
    onChange(null);
  };

  const optimizationSummary = getOptimizationSummaryForFile(file);

  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
        {label}
      </label>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        id={`upload-${label.replace(/\W+/g, '-').toLowerCase()}`}
        onChange={(e) => {
          void handleFileSelect(e.target.files?.[0] ?? null);
        }}
      />

      <AnimatePresence mode="wait">
        {optimizing ? (
          <motion.div
            key="optimizing"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
            className="mt-1.5 flex h-[44px] items-center justify-between rounded-lg border border-indigo-brand/35 bg-indigo-brand/10 px-3.5 text-xs font-medium text-indigo-brand dark:border-dark-primary/40 dark:bg-dark-primary/15 dark:text-dark-lavender"
          >
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#C80858] dark:text-[#FF9FCA]" />
              <span>Optimizing image...</span>
            </span>
            <button
              type="button"
              onClick={handleRemove}
              className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-300"
            >
              Cancel
            </button>
          </motion.div>
        ) : !file ? (
          <motion.button
            key="empty"
            type="button"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
            onClick={() => inputRef.current?.click()}
            className="mt-1.5 flex h-[44px] w-full cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-white px-3.5 text-left text-xs text-slate-600 transition-colors duration-150 hover:border-[#C80858] focus-visible:border-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12] dark:text-[#B8B4C8] dark:hover:border-[#E11D6D] dark:focus-visible:border-[#E11D6D] dark:focus-visible:ring-[#E11D6D]/30"
          >
            <span className="flex items-center gap-2 truncate">
              {isPdfAllowed ? (
                <FileCheck2 className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#8E8A9E]" strokeWidth={1.5} />
              ) : (
                <ImagePlus className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#8E8A9E]" strokeWidth={1.5} />
              )}
              <span className="truncate">{emptyHint}</span>
            </span>
            <span className="shrink-0 font-semibold text-[#C80858] dark:text-[#FF9FCA]">
              Choose file
            </span>
          </motion.button>
        ) : (
          <motion.div
            key="attached"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
            className="mt-1.5 flex items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-2.5 dark:border-emerald-400/30 dark:bg-emerald-500/10"
          >
            <div className="flex min-w-0 items-center gap-3">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={file.name}
                  className="h-11 w-11 shrink-0 rounded-md border border-slate-200 object-cover dark:border-white/15"
                />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-indigo-brand/25 bg-indigo-brand/10 font-mono text-[10px] font-bold text-indigo-brand dark:border-dark-primary/35 dark:text-dark-lavender">
                  PDF
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900 dark:text-[#F5F1FF]">
                  {file.name}
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {optimizationSummary
                    ? `${optimizationSummary} · Ready to upload`
                    : `${formatReadableFileSize(file.size)} · Ready to upload`}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                title="Replace file"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-[#C80858] hover:text-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 dark:border-white/15 dark:bg-[#181624] dark:text-[#F5F1FF] dark:hover:border-[#FF9FCA] dark:hover:text-[#FF9FCA]"
              >
                <RefreshCw className="h-3 w-3" />
                Replace
              </button>
              <button
                type="button"
                onClick={handleRemove}
                title="Remove file"
                aria-label={`Remove ${file.name}`}
                className="inline-flex items-center justify-center rounded-md border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-600 transition hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {fileError && <SmoothInlineStatus status="error" message={fileError} />}
    </div>
  );
}
