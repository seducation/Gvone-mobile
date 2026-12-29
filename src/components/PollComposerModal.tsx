import { useState, type FormEvent } from 'react';
import { BarChart3, Plus, Trash2, X } from 'lucide-react';
import type { PollMeta } from '../types/chat';

interface PollComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreatePoll: (poll: PollMeta) => Promise<void>;
}

export function PollComposerModal({ open, onClose, onCreatePoll }: PollComposerModalProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const updateOption = (idx: number, val: string) => {
    setOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const addOption = () => {
    if (options.length >= 10) return;
    setOptions((prev) => [...prev, '']);
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanQ = question.trim();
    if (!cleanQ) {
      setError('Enter a poll question.');
      return;
    }
    const seen = new Set<string>();
    const cleanOpts: { id: string; text: string; votes: string[] }[] = [];
    for (const raw of options) {
      const text = raw.trim();
      if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleanOpts.push({
        id: crypto.randomUUID().slice(0, 12),
        text,
        votes: [],
      });
    }
    if (cleanOpts.length < 2) {
      setError('Add at least two unique options.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreatePoll({
        isPoll: true,
        question: cleanQ,
        options: cleanOpts,
        allowMultiple,
        closed: false,
      });
      setQuestion('');
      setOptions(['', '']);
      setAllowMultiple(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create poll.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create poll"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <BarChart3 className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
              Create poll
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
              Question
            </label>
            <input
              type="text"
              autoFocus
              maxLength={240}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
              Options
            </label>
            <div className="space-y-2 max-h-56 overflow-y-auto relay-scroll pr-0.5">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={opt}
                    onChange={(e) => updateOption(idx, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOption(idx)}
                      className="h-9 w-9 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 shrink-0 transition-colors"
                      aria-label={`Remove option ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {options.length < 10 && (
              <button
                type="button"
                onClick={addOption}
                className="text-xs font-medium text-[var(--accent-primary)] dark:text-[#3B82F6] hover:opacity-80 inline-flex items-center gap-1 pt-0.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add option
              </button>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
            <span className="text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              Allow multiple answers
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allowMultiple}
              onClick={() => setAllowMultiple((v) => !v)}
              className={`relative h-6 w-11 rounded-full transition-colors shrink-0 ${
                allowMultiple ? 'bg-[var(--accent-primary)] dark:bg-[#3B82F6]' : 'bg-black/15 dark:bg-[#3D3D3D]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  allowMultiple ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </label>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#0D1117] dark:bg-white text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {submitting ? 'Creating...' : 'Send poll'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
