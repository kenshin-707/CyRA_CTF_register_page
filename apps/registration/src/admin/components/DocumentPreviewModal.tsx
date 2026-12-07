import { useEffect, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import { downloadProtectedDocument, fetchProtectedDocumentBlob } from '../services/adminService';

export function DocumentPreviewModal({
  documentId,
  title,
  onClose,
}: {
  documentId: string | null;
  title?: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    objectUrl: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    if (!documentId) {
      setPreview(null);
      setError(null);
      return;
    }

    let revoked = false;
    let localUrl: string | null = null;
    setLoading(true);
    setError(null);

    fetchProtectedDocumentBlob(documentId, false)
      .then((res) => {
        if (revoked) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        localUrl = res.objectUrl;
        setPreview(res);
      })
      .catch((err) => {
        if (!revoked) {
          setError(err instanceof Error ? err.message : 'Unable to stream document');
        }
      })
      .finally(() => {
        if (!revoked) setLoading(false);
      });

    return () => {
      revoked = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [documentId]);

  useEffect(() => {
    if (!documentId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [documentId, onClose]);

  if (!documentId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="admin-panel flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#8B75FF]/20 px-5 py-3.5">
          <div>
            <div className="font-mono text-[11px] uppercase text-[#FF9FCA]">
              Private Google Drive Vault Stream
            </div>
            <h3 id="document-preview-modal-title" className="font-orbitron text-sm font-bold text-white">
              {title || preview?.fileName || 'Document Preview'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void downloadProtectedDocument(documentId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#8B75FF]/35 px-3 py-1.5 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-lg p-1 text-[#BCAEFF] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#090814] p-4">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs text-[#BCAEFF]">
              <Loader2 className="h-6 w-6 animate-spin text-[#FF9FCA]" />
              <span>Decrypting &amp; streaming file through authenticated backend...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {error}
            </div>
          ) : preview ? (
            preview.mimeType === 'application/pdf' ? (
              <iframe
                src={preview.objectUrl}
                title={preview.fileName}
                className="h-[72vh] w-full rounded-lg border border-[#8B75FF]/20 bg-white"
              />
            ) : (
              <img
                src={preview.objectUrl}
                alt={preview.fileName}
                className="max-h-[72vh] max-w-full rounded-lg border border-[#8B75FF]/20 object-contain"
              />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
