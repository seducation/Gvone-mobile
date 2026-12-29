import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Trash2, X } from 'lucide-react';
import { getConversationDisplay, isRssConversation } from '../lib/appwriteConfig';
import { toIsoDateKey } from '../lib/productivity';
import type {
  CalendarEvent,
  CalendarEventCategory,
  ChatConversation,
  ChatUser,
} from '../types/chat';

interface CalendarEventModalProps {
  open: boolean;
  initialDate?: string;
  editingEvent?: CalendarEvent | null;
  currentUserId: string;
  conversations: ChatConversation[];
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onSave: (event: CalendarEvent) => void;
  onDelete?: (eventId: string) => void;
}

const CATEGORIES: { id: CalendarEventCategory; label: string }[] = [
  { id: 'meeting', label: 'Meeting' },
  { id: 'deadline', label: 'Deadline' },
  { id: 'reminder', label: 'Reminder' },
  { id: 'personal', label: 'Personal' },
];

export function CalendarEventModal({
  open,
  initialDate,
  editingEvent,
  currentUserId,
  conversations,
  profilesMap,
  onClose,
  onSave,
  onDelete,
}: CalendarEventModalProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(initialDate || toIsoDateKey(new Date()));
  const [allDay, setAllDay] = useState(false);
  const [time, setTime] = useState('09:00');
  const [endTime, setEndTime] = useState('');
  const [category, setCategory] = useState<CalendarEventCategory>('meeting');
  const [conversationId, setConversationId] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setError(null);
    if (editingEvent) {
      setTitle(editingEvent.title);
      setDate(editingEvent.date);
      setAllDay(Boolean(editingEvent.allDay || !editingEvent.time));
      setTime(editingEvent.time || '09:00');
      setEndTime(editingEvent.endTime || '');
      setCategory(editingEvent.category || 'meeting');
      setConversationId(editingEvent.conversationId || '');
      setDescription(editingEvent.description || '');
    } else {
      setTitle('');
      setDate(initialDate || toIsoDateKey(new Date()));
      setAllDay(false);
      setTime('10:00');
      setEndTime('');
      setCategory('meeting');
      setConversationId('');
      setDescription('');
    }
  }, [open, editingEvent, initialDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const linkableConversations = conversations.filter(
    (c) => !isRssConversation(c) && c.participantIds.includes(currentUserId)
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter an event title.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Pick a valid date.');
      return;
    }
    const now = new Date().toISOString();
    onSave({
      id: editingEvent?.id || `ev_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      title: cleanTitle,
      date,
      allDay,
      time: allDay ? undefined : time || undefined,
      endTime: allDay ? undefined : endTime || undefined,
      category,
      conversationId: conversationId || undefined,
      description: description.trim() || undefined,
      createdAt: editingEvent?.createdAt || now,
      updatedAt: now,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingEvent ? 'Edit calendar event' : 'New calendar event'}
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <CalendarDays className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              {editingEvent ? 'Edit event' : 'New event'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto relay-scroll">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Title
            </label>
            <input
              type="text"
              autoFocus
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sprint review with team"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CalendarEventCategory)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Time
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                />
                <span>All day</span>
              </label>
            </div>

            {!allDay && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  aria-label="Start time"
                />
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  placeholder="End"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  aria-label="End time (optional)"
                />
              </div>
            )}
          </div>

          {linkableConversations.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Linked chat or thread (optional)
              </label>
              <select
                value={conversationId}
                onChange={(e) => setConversationId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="">None</option>
                {linkableConversations.map((conv) => {
                  const display = getConversationDisplay(conv, currentUserId, profilesMap);
                  return (
                    <option key={conv.id} value={conv.id}>
                      {display.title}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Notes (optional)
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Location, meeting link, or prep details..."
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)] resize-none relay-scroll"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-1">
            {editingEvent && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(editingEvent.id);
                      onClose();
                    }}
                    className="h-9 px-3 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-9 px-2.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-9 px-3 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                {editingEvent ? 'Save event' : 'Add event'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
