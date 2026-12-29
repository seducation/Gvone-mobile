import { useEffect } from 'react';
import { Download, X } from 'lucide-react';

interface LightboxModalProps {
  src: string | null;
  alt: string;
  onClose: () => void;
}

export function LightboxModal({ src, alt, onClose }: LightboxModalProps) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-5 py-3.5 text-white/90"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium truncate max-w-[65vw]">{alt}</span>
        <div className="flex items-center gap-2">
          <a
            href={src}
            download={alt || 'image'}
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
            title="Download image"
          >
            <Download className="h-5 w-5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full object-contain rounded-lg shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    </div>
  );
}
