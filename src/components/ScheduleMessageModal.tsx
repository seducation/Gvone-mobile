import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Send, Trash2, X } from 'lucide-react';
import type { ScheduledMessage } from '../types/chat';

interface ScheduleMessageModalProps {
  open: boolean;
  initialText: string;
  scheduledMessages: ScheduledMessage[];
  onClose: () => void;
  onSchedule: (text: string, sendAtIso: string) => Promise<void>;
  onCancelScheduled: (scheduledId: string) => Promise<void>;
  onSendNow: (scheduledId: string) => Promise<void>;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduleMessageModal({
  open,
  initialText,
  scheduledMessages,
  onClose,
  onSchedule,
  onCancelScheduled,
  onSendNow,
}: ScheduleMessageModalProps) {
  const [text, setText] = useState(initialText);
  const [sendAtLocal, setSendAtLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 10 * 60 * 1000))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setText(initialText);
    setSendAtLocal(toLocalDateTimeInput(new Date(Date.now() + 10 * 60 * 1000)));
    setError(null);
  }, [open, initialText]);

  if (!open) return null;

  const applyQuickOffset = (minutes: number) => {
    setSendAtLocal(toLocalDateTimeInput(new Date(Date.now() + minutes * 60 * 1000)));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Enter the message you want to schedule.');
      return;
    }
    const parsed = new Date(sendAtLocal);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now() + 10_000) {
      setError('Choose a future date and time.');
      return;
    }
    setSubmitting(true);
    try {
      await onSchedule(trimmed, parsed.toISOString());
      setText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule message.');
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
        aria-label="Schedule message"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <CalendarClock className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
              Schedule message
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
              Message
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write your scheduled message..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] outline-none resize-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
              Send at
            </label>
            <input
              type="datetime-local"
              value={sendAtLocal}
              onChange={(e) => setSendAtLocal(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[
                { label: 'In 1 min', mins: 1 },
                { label: 'In 10 min', mins: 10 },
                { label: 'In 1 hour', mins: 60 },
                { label: 'Tomorrow', mins: 24 * 60 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickOffset(preset.mins)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] dark:bg-[#2E2E2E] hover:bg-[#E2E7EC] dark:hover:bg-[var(--bg-elevated)] text-[11.5px] font-medium text-[var(--text-secondary)] dark:text-[#D4D4D4] transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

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
              {submitting ? 'Scheduling...' : 'Schedule'}
            </button>
          </div>
        </form>

        {scheduledMessages.length > 0 && (
          <div className="px-5 pb-5 pt-3 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2">
            <div className="text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
              Scheduled in this chat ({scheduledMessages.length})
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto relay-scroll pr-0.5">
              {scheduledMessages.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.06] dark:border-[var(--border-subtle)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {item.poll ? `Poll: ${item.poll.question}` : item.text}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] mt-0.5">
                      {new Date(item.sendAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSendNow(item.id)}
                      className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--accent-primary)] dark:text-[#3B82F6] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                      title="Send now"
                      aria-label="Send scheduled message now"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onCancelScheduled(item.id)}
                      className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                      title="Cancel"
                      aria-label="Cancel scheduled message"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
