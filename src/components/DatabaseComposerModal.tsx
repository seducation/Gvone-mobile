import { useState, type FormEvent } from 'react';
import { Plus, Table2, Trash2, X } from 'lucide-react';
import {
  buildDatabaseFromTemplate,
  DB_TEMPLATES,
  DEFAULT_DATABASE_STATUSES,
  type DatabaseTemplate,
} from '../lib/productivity';
import type { DatabaseMeta } from '../types/chat';

interface DatabaseComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreateDatabase: (database: DatabaseMeta) => Promise<void>;
}

export function DatabaseComposerModal({
  open,
  onClose,
  onCreateDatabase,
}: DatabaseComposerModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState<string[]>(['', '']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const updateRow = (idx: number, val: string) => {
    setRows((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const addRow = () => {
    if (rows.length >= 20) return;
    setRows((prev) => [...prev, '']);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUseTemplate = async (template: DatabaseTemplate) => {
    setError(null);
    setSubmitting(true);
    try {
      await onCreateDatabase(buildDatabaseFromTemplate(template));
      setTitle('');
      setDescription('');
      setRows(['', '']);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create database table.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a table title.');
      return;
    }

    const now = new Date().toISOString();
    const cleanRows = rows
      .map((r) => r.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: crypto.randomUUID().slice(0, 12),
        text,
        statusId: DEFAULT_DATABASE_STATUSES[0].id,
        done: false,
        order: idx,
        updatedAt: now,
      }));

    setSubmitting(true);
    try {
      await onCreateDatabase({
        isDatabase: true,
        title: cleanTitle,
        description: description.trim() || undefined,
        defaultView: 'table',
        statuses: DEFAULT_DATABASE_STATUSES,
        rows: cleanRows,
        updatedAt: now,
      });
      setTitle('');
      setDescription('');
      setRows(['', '']);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create database table.');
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
        aria-label="Create database table"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Table2 className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              Create database
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto relay-scroll p-5 space-y-5">
          {/* Quick-start Templates */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Start from a template
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DB_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleUseTemplate(tpl)}
                  className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 text-left transition-colors disabled:opacity-50"
                >
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{tpl.label}</div>
                  <div className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                    {tpl.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Or create a blank table
              </div>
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
                  placeholder="e.g. Launch checklist"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Description (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short context for collaborators"
                  className="w-full h-9 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Rows
                  </label>
                  <button
                    type="button"
                    onClick={addRow}
                    disabled={rows.length >= 20}
                    className="text-xs font-medium text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add row</span>
                  </button>
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto relay-scroll pr-0.5">
                  {rows.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={140}
                        value={val}
                        onChange={(e) => updateRow(idx, e.target.value)}
                        placeholder={`Item ${idx + 1}`}
                        className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                      />
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                          aria-label="Remove row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-rose-500 font-medium">{error}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create table'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
