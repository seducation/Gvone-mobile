import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Clock, ImagePlus, Loader2, RefreshCw, Trash2, Type, X } from 'lucide-react';
import type { StatusBgKey } from '../types/chat';

export const STATUS_BG_MAP: Record<StatusBgKey, string> = {
  obsidian: 'bg-gradient-to-br from-[#0D1117] via-[#162032] to-[#0B1F2E]',
  ocean: 'bg-gradient-to-br from-[#0369A1] via-[#0284C7] to-[#0E7490]',
  emerald: 'bg-gradient-to-br from-[#064E3B] via-[#047857] to-[#0D9488]',
  sunset: 'bg-gradient-to-br from-[#9A3412] via-[#C2410C] to-[#BE123C]',
  violet: 'bg-gradient-to-br from-[#3B0764] via-[#6D28D9] to-[#4338CA]',
  rose: 'bg-gradient-to-br from-[#881337] via-[#BE123C] to-[#9D174D]',
};

export const STATUS_BG_OPTIONS: { key: StatusBgKey; label: string; swatch: string }[] = [
  { key: 'obsidian', label: 'Obsidian', swatch: 'bg-gradient-to-br from-[#162032] to-[#00F2FE]/60' },
  { key: 'ocean', label: 'Ocean', swatch: 'bg-gradient-to-br from-[#0284C7] to-[#0E7490]' },
  { key: 'emerald', label: 'Emerald', swatch: 'bg-gradient-to-br from-[#059669] to-[#0D9488]' },
  { key: 'sunset', label: 'Sunset', swatch: 'bg-gradient-to-br from-[#EA580C] to-[#E11D48]' },
  { key: 'violet', label: 'Violet', swatch: 'bg-gradient-to-br from-[#7C3AED] to-[#4338CA]' },
  { key: 'rose', label: 'Rose', swatch: 'bg-gradient-to-br from-[#E11D48] to-[#9D174D]' },
];

const MAX_STATUS_FILE_BYTES = 15 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 320;

type ComposerMode = 'media' | 'text';

interface StatusComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreateStatus: (input: { caption: string; file?: File; bgColor?: StatusBgKey }) => Promise<void>;
}

export function StatusComposerModal({ open, onClose, onCreateStatus }: StatusComposerModalProps) {
  const [mode, setMode] = useState<ComposerMode>('media');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState<StatusBgKey>('obsidian');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isVideo = Boolean(selectedFile?.type.startsWith('video/'));

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    if (!open) {
      setCaption('');
      setSelectedFile(null);
      setError(null);
      setSubmitting(false);
      setMode('media');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setError('Please choose an image or video file.');
      return;
    }
    if (file.size > MAX_STATUS_FILE_BYTES) {
      setError('File must be 15 MB or smaller.');
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = caption.trim();
    if (mode === 'text' && !trimmed) {
      setError('Write something to share as your status.');
      return;
    }
    if (mode === 'media' && !selectedFile) {
      setError('Select a photo or video first, or switch to Text.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreateStatus({
        caption: trimmed,
        file: mode === 'media' ? selectedFile || undefined : undefined,
        bgColor: mode === 'text' ? bgColor : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share status.');
    } finally {
      setSubmitting(false);
    }
  };

  const textSizeClass =
    caption.length > 180
      ? 'text-lg leading-relaxed'
      : caption.length > 90
        ? 'text-xl leading-snug'
        : 'text-2xl sm:text-[26px] leading-snug';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add status"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] max-h-[94dvh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">New status</h2>
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#F3F4F6] dark:bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setMode('media');
                setError(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                mode === 'media'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Media
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('text');
                setError(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                mode === 'text'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              Text
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[#F3F4F6] dark:hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 9:16 Live Preview Frame */}
        <div className="p-4 flex flex-col gap-3 overflow-y-auto relay-scroll">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {mode === 'text' ? (
            <>
              <div
                className={`relative aspect-[9/14] max-h-[54dvh] w-full rounded-2xl overflow-hidden flex items-center justify-center p-6 ${STATUS_BG_MAP[bgColor]} transition-colors duration-300 shadow-inner`}
              >
                <textarea
                  value={caption}
                  onChange={(e) => {
                    setCaption(e.target.value.slice(0, MAX_CAPTION_LENGTH));
                    if (error) setError(null);
                  }}
                  placeholder="Type a status..."
                  rows={6}
                  autoFocus
                  className={`w-full bg-transparent text-center font-semibold text-white placeholder:text-white/50 resize-none focus:outline-none ${textSizeClass}`}
                />
                <span className="absolute bottom-3 right-3 text-[11px] font-medium text-white/60 tabular-nums">
                  {caption.length}/{MAX_CAPTION_LENGTH}
                </span>
              </div>

              <div className="flex items-center justify-center gap-2.5 pt-0.5">
                {STATUS_BG_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBgColor(opt.key)}
                    aria-label={`${opt.label} background`}
                    title={opt.label}
                    className={`h-7 w-7 rounded-full ${opt.swatch} transition-transform ${
                      bgColor === opt.key
                        ? 'scale-110 ring-2 ring-offset-2 ring-[var(--accent-primary)] dark:ring-[var(--accent-primary)] ring-offset-white dark:ring-offset-[#161B22]'
                        : 'opacity-80 hover:opacity-100 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="relative aspect-[9/14] max-h-[54dvh] w-full rounded-2xl overflow-hidden bg-[#0D1117] border border-[var(--border-subtle)] dark:border-white/[0.08] flex items-center justify-center">
              {previewUrl ? (
                <>
                  {isVideo ? (
                    <video
                      src={previewUrl}
                      className="w-full h-full object-cover"
                      autoPlay
                      loop
                      muted
                      playsInline
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Status preview"
                      className="w-full h-full object-cover"
                    />
                  )}

                  {/* Top quick actions */}
                  <div className="absolute top-3 right-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-8 px-2.5 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/75 transition-colors"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setCaption('');
                      }}
                      className="h-8 w-8 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/75 transition-colors"
                      aria-label="Remove media"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Overlaid caption input */}
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                    <input
                      type="text"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value.slice(0, MAX_CAPTION_LENGTH))}
                      placeholder="Add a caption..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/15 backdrop-blur-md border border-white/15 text-sm text-white placeholder:text-white/65 focus:outline-none focus:border-[#00F2FE]/70"
                    />
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.03] transition-colors"
                >
                  <span className="h-14 w-14 rounded-2xl bg-[#161B22] border border-white/[0.08] flex items-center justify-center text-[#00F2FE]">
                    <ImagePlus className="h-6 w-6" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#F0F6FC]">Choose a photo or video</p>
                    <p className="text-xs text-[var(--text-muted)]">Up to 15 MB · Vertical 9:16 looks best</p>
                  </div>
                </button>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-500 dark:text-rose-400 text-center" role="alert">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
            <Clock className="h-3.5 w-3.5" />
            Visible for 24 hours
          </span>
          <button
            type="submit"
            disabled={submitting || (mode === 'media' && !selectedFile) || (mode === 'text' && !caption.trim())}
            className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {submitting ? 'Sharing...' : 'Share status'}
          </button>
        </div>
      </form>
    </div>
  );
}
