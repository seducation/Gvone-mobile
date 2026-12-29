import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Maximize2,
  Plus,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  formatShortDateLabel,
  getMonthGridCells,
  isOverdueDate,
  loadDatabaseViewPref,
  saveDatabaseViewPref,
  toIsoDateKey,
} from '../lib/productivity';
import type {
  ChatUser,
  DatabaseMeta,
  DatabasePriority,
  DatabaseRow,
  DatabaseStatusTone,
  DatabaseViewMode,
} from '../types/chat';
import { NotionBlockRenderer } from './NotionBlockRenderer';

interface DatabaseCardProps {
  database: DatabaseMeta;
  databaseId?: string;
  editable?: boolean;
  expanded?: boolean;
  members?: ChatUser[];
  currentUserId?: string;
  onChange?: (nextDb: DatabaseMeta) => void;
  onOpenPage?: () => void;
  onSelectRowDetail?: (rowId: string | null) => void;
  selectedRowId?: string | null;
}

const TONE_CLASSES: Record<DatabaseStatusTone, string> = {
  neutral: 'bg-black/[0.06] dark:bg-white/[0.1] text-[var(--text-secondary)] dark:text-[var(--text-primary)]',
  blue: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  green: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  red: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

const PRIORITY_META: Record<DatabasePriority, { label: string; className: string; rank: number }> = {
  high: { label: 'High', className: 'text-rose-500 font-medium', rank: 3 },
  medium: { label: 'Med', className: 'text-amber-600 dark:text-amber-400 font-medium', rank: 2 },
  low: { label: 'Low', className: 'text-[var(--text-muted)]', rank: 1 },
};

const PRIORITY_CYCLE: (DatabasePriority | undefined)[] = ['medium', 'high', 'low', undefined];

type SortOption = 'order' | 'date' | 'priority' | 'status';

export function DatabaseCard({
  database,
  databaseId,
  editable = false,
  expanded = false,
  members = [],
  currentUserId,
  onChange,
  onOpenPage,
  onSelectRowDetail,
  selectedRowId: controlledRowId,
}: DatabaseCardProps) {
  const prefKey = databaseId || database.title || 'default';
  const [viewMode, setViewMode] = useState<DatabaseViewMode>(() =>
    loadDatabaseViewPref(prefKey, database.defaultView || 'table')
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('order');
  const [newRowText, setNewRowText] = useState('');
  const [columnDrafts, setColumnDrafts] = useState<Record<string, string>>({});
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [internalRowId, setInternalRowId] = useState<string | null>(null);
  const [notesMode, setNotesMode] = useState<'preview' | 'write'>('preview');

  const today = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());

  const activeRowId = controlledRowId !== undefined ? controlledRowId : internalRowId;
  const setActiveRowId = (rowId: string | null) => {
    setNotesMode('preview');
    if (onSelectRowDetail) onSelectRowDetail(rowId);
    else setInternalRowId(rowId);
  };

  const statuses = useMemo(
    () =>
      database.statuses.length > 0
        ? database.statuses
        : [
            { id: 'todo', label: 'To do', tone: 'neutral' as const },
            { id: 'in_progress', label: 'In progress', tone: 'blue' as const },
            { id: 'done', label: 'Done', tone: 'green' as const },
          ],
    [database.statuses]
  );

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const handleSetViewMode = (mode: DatabaseViewMode) => {
    setViewMode(mode);
    saveDatabaseViewPref(prefKey, mode);
  };

  const updateRow = (rowId: string, patch: Partial<DatabaseRow>) => {
    if (!editable || !onChange) return;
    onChange({
      ...database,
      updatedAt: new Date().toISOString(),
      rows: database.rows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              ...patch,
              updatedBy: currentUserId || r.updatedBy,
              updatedAt: new Date().toISOString(),
            }
          : r
      ),
    });
  };

  const cycleStatus = (row: DatabaseRow) => {
    if (!editable || !onChange) return;
    const idx = statuses.findIndex((s) => s.id === row.statusId);
    const next = statuses[(idx + 1) % statuses.length];
    updateRow(row.id, { statusId: next.id, done: next.tone === 'green' });
  };

  const cyclePriority = (row: DatabaseRow) => {
    if (!editable || !onChange) return;
    const idx = PRIORITY_CYCLE.indexOf(row.priority);
    const next = PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length];
    updateRow(row.id, { priority: next });
  };

  const moveRowToStatus = (row: DatabaseRow, targetStatusId: string) => {
    const target = statuses.find((s) => s.id === targetStatusId);
    if (!target || row.statusId === targetStatusId) return;
    updateRow(row.id, { statusId: targetStatusId, done: target.tone === 'green' });
  };

  const deleteRow = (rowId: string) => {
    if (!editable || !onChange) return;
    if (activeRowId === rowId) setActiveRowId(null);
    onChange({
      ...database,
      updatedAt: new Date().toISOString(),
      rows: database.rows.filter((r) => r.id !== rowId),
    });
  };

  const addRow = (textRaw: string, statusId?: string, date?: string) => {
    if (!editable || !onChange) return;
    const text = textRaw.trim();
    if (!text) return;
    const targetStatusId = statusId || statuses[0].id;
    const targetStatus = statuses.find((s) => s.id === targetStatusId);
    const now = new Date().toISOString();
    onChange({
      ...database,
      updatedAt: now,
      rows: [
        ...database.rows,
        {
          id: crypto.randomUUID().slice(0, 12),
          text,
          statusId: targetStatusId,
          done: targetStatus?.tone === 'green',
          date: date || undefined,
          order: database.rows.length,
          updatedBy: currentUserId,
          updatedAt: now,
        },
      ],
    });
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = database.rows.filter((row) => {
      if (statusFilter !== 'all' && row.statusId !== statusFilter) return false;
      if (assigneeFilter === 'me' && row.assigneeId !== currentUserId) return false;
      if (assigneeFilter !== 'all' && assigneeFilter !== 'me' && row.assigneeId !== assigneeFilter) {
        return false;
      }
      if (q) {
        const hay = `${row.text} ${row.notes || ''} ${row.date || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date') {
        if (a.date && b.date) return a.date.localeCompare(b.date);
        if (a.date) return -1;
        if (b.date) return 1;
      } else if (sortBy === 'priority') {
        const ra = a.priority ? PRIORITY_META[a.priority].rank : 0;
        const rb = b.priority ? PRIORITY_META[b.priority].rank : 0;
        if (ra !== rb) return rb - ra;
      } else if (sortBy === 'status') {
        const sa = statuses.findIndex((s) => s.id === a.statusId);
        const sb = statuses.findIndex((s) => s.id === b.statusId);
        if (sa !== sb) return sa - sb;
      }
      return (a.order ?? 0) - (b.order ?? 0);
    });
  }, [database.rows, searchQuery, statusFilter, assigneeFilter, currentUserId, sortBy, statuses]);

  const activeRow = activeRowId ? database.rows.find((r) => r.id === activeRowId) || null : null;
  const doneCount = database.rows.filter((r) => r.done).length;

  // Compact inline chat card mode
  if (!expanded) {
    return (
      <div className="w-full max-w-[600px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Table2 className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                {database.title || 'Untitled table'}
              </div>
              {database.description && (
                <div className="text-[11.5px] text-[var(--text-secondary)] truncate">
                  {database.description}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              {doneCount}/{database.rows.length}
            </span>
            {onOpenPage && (
              <button
                type="button"
                onClick={onOpenPage}
                className="h-7 px-2 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                title="Open database views"
              >
                <Maximize2 className="h-3 w-3" />
                <span className="hidden sm:inline">Open</span>
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {database.rows.length === 0 ? (
            <div className="px-3.5 py-4 text-xs text-[var(--text-muted)] text-center">
              No rows yet.
            </div>
          ) : (
            database.rows.slice(0, 6).map((row) => {
              const status = statuses.find((s) => s.id === row.statusId) || statuses[0];
              const overdue = isOverdueDate(row.date, row.done);
              const assignee = row.assigneeId ? memberMap.get(row.assigneeId) : undefined;
              return (
                <div
                  key={row.id}
                  className="px-3.5 py-2 flex items-center gap-2.5 hover:bg-[var(--bg-elevated)]/50 transition-colors group"
                >
                  <input
                    type="checkbox"
                    checked={row.done}
                    disabled={!editable}
                    onChange={(e) => updateRow(row.id, { done: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)] cursor-pointer disabled:cursor-default shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => onOpenPage?.()}
                    className={`flex-1 min-w-0 text-left text-[13px] truncate ${
                      row.done
                        ? 'line-through text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
                        : 'text-[var(--text-primary)] hover:text-[var(--accent-primary)]'
                    }`}
                  >
                    {row.text}
                  </button>
                  {row.priority && (
                    <span className={`hidden sm:inline text-[10.5px] shrink-0 ${PRIORITY_META[row.priority].className}`}>
                      {PRIORITY_META[row.priority].label}
                    </span>
                  )}
                  {assignee && (
                    <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] shrink-0 truncate max-w-[72px]">
                      {assignee.name.split(' ')[0]}
                    </span>
                  )}
                  {row.date && (
                    <span
                      className={`hidden sm:inline text-[11px] font-mono tabular-nums shrink-0 ${
                        overdue ? 'text-rose-500 font-medium' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {formatShortDateLabel(row.date)}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => cycleStatus(row)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 transition-opacity ${
                      TONE_CLASSES[status.tone] || TONE_CLASSES.neutral
                    } ${editable ? 'cursor-pointer hover:opacity-85' : 'cursor-default'}`}
                    title={editable ? 'Click to change status' : status.label}
                  >
                    {status.label}
                  </button>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => deleteRow(row.id)}
                      className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all shrink-0"
                      aria-label="Delete row"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
          {database.rows.length > 6 && onOpenPage && (
            <button
              type="button"
              onClick={onOpenPage}
              className="w-full px-3.5 py-2 text-[11.5px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]/60 text-left transition-colors"
            >
              View all {database.rows.length} rows in Table, Board, or Calendar…
            </button>
          )}
        </div>

        {editable && (
          <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center gap-2 bg-black/[0.015] dark:bg-white/[0.02]">
            <input
              type="text"
              value={newRowText}
              onChange={(e) => setNewRowText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addRow(newRowText);
                  setNewRowText('');
                }
              }}
              placeholder="Add a row..."
              maxLength={140}
              className="flex-1 min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                addRow(newRowText);
                setNewRowText('');
              }}
              disabled={!newRowText.trim()}
              className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 hover:opacity-90 transition-opacity shrink-0"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // Row detail mini-page inside expanded Side Peek
  if (activeRow) {
    const status = statuses.find((s) => s.id === activeRow.statusId) || statuses[0];
    return (
      <div className="space-y-5 panel-enter">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveRowId(null)}
            className="h-8 px-2.5 -ml-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {database.title}</span>
          </button>
          {editable && (
            <button
              type="button"
              onClick={() => deleteRow(activeRow.id)}
              className="h-8 px-2.5 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          <input
            type="text"
            value={activeRow.text}
            disabled={!editable}
            maxLength={160}
            onChange={(e) => updateRow(activeRow.id, { text: e.target.value })}
            className="w-full bg-transparent font-display text-xl font-semibold text-[var(--text-primary)] outline-none border-b border-transparent focus:border-[var(--accent-primary)] pb-1"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)] block">Status</span>
              <select
                disabled={!editable}
                value={status.id}
                onChange={(e) => moveRowToStatus(activeRow, e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)] block">Priority</span>
              <select
                disabled={!editable}
                value={activeRow.priority || ''}
                onChange={(e) =>
                  updateRow(activeRow.id, {
                    priority: (e.target.value || undefined) as DatabasePriority | undefined,
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="">None</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)] block">Due date</span>
              <input
                type="date"
                disabled={!editable}
                value={activeRow.date || ''}
                onChange={(e) => updateRow(activeRow.id, { date: e.target.value || undefined })}
                className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)] block">Assignee</span>
              <select
                disabled={!editable}
                value={activeRow.assigneeId || ''}
                onChange={(e) =>
                  updateRow(activeRow.id, { assigneeId: e.target.value || undefined })
                }
                className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === currentUserId ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Notes</span>
            {editable && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setNotesMode('preview')}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                    notesMode === 'preview'
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => setNotesMode('write')}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                    notesMode === 'write'
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Write
                </button>
              </div>
            )}
          </div>

          {notesMode === 'write' && editable ? (
            <textarea
              rows={8}
              value={activeRow.notes || ''}
              onChange={(e) => updateRow(activeRow.id, { notes: e.target.value })}
              placeholder="Write specs, checklist items (- [ ] ), links, or context..."
              className="w-full p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)] resize-y relay-scroll font-mono leading-relaxed"
            />
          ) : activeRow.notes?.trim() ? (
            <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <NotionBlockRenderer text={activeRow.notes} />
            </div>
          ) : (
            <button
              type="button"
              disabled={!editable}
              onClick={() => setNotesMode('write')}
              className="w-full p-5 rounded-xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50 transition-colors text-center"
            >
              {editable ? 'Click to add Markdown notes, specs, or checklists.' : 'No notes yet.'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Expanded multi-view database (Side Peek)
  const calCells = getMonthGridCells(calYear, calMonth);
  const calMonthLabel = new Date(calYear, calMonth, 1).toLocaleDateString([], {
    month: 'long',
    year: 'numeric',
  });
  const unscheduledRows = filteredRows.filter((r) => !r.date);
  const todayKey = toIsoDateKey(new Date());

  return (
    <div className="space-y-4">
      {/* Top Toolbar: View Switcher + Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Database view"
          className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
        >
          {(
            [
              { id: 'table', label: 'Table', Icon: Table2 },
              { id: 'board', label: 'Board', Icon: Columns3 },
              { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSetViewMode(id)}
                className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
          {doneCount}/{database.rows.length} done
        </span>
      </div>

      {/* Filter & Sort Row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          {statuses.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>

        {members.length > 0 && (
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            aria-label="Filter by assignee"
          >
            <option value="all">Everyone</option>
            {currentUserId && <option value="me">Assigned to me</option>}
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
          aria-label="Sort rows"
        >
          <option value="order">Manual order</option>
          <option value="date">Due date</option>
          <option value="priority">Priority</option>
          <option value="status">Status</option>
        </select>
      </div>

      {/* View Body */}
      {viewMode === 'table' && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto relay-scroll">
            <table className="w-full text-left border-collapse min-w-[480px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="w-9 px-3 py-2" />
                  <th className="px-2 py-2">Task</th>
                  <th className="px-2 py-2 w-28">Status</th>
                  <th className="px-2 py-2 w-16">Priority</th>
                  <th className="px-2 py-2 w-28">Assignee</th>
                  <th className="px-2 py-2 w-32">Due</th>
                  {editable && <th className="w-9 px-2 py-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={editable ? 7 : 6}
                      className="px-4 py-8 text-center text-xs text-[var(--text-muted)]"
                    >
                      No matching rows.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const status = statuses.find((s) => s.id === row.statusId) || statuses[0];
                    const overdue = isOverdueDate(row.date, row.done);
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-[var(--bg-elevated)]/45 transition-colors group"
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.done}
                            disabled={!editable}
                            onChange={(e) => updateRow(row.id, { done: e.target.checked })}
                            className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)] cursor-pointer disabled:cursor-default"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            onClick={() => setActiveRowId(row.id)}
                            className={`text-left text-[13px] hover:text-[var(--accent-primary)] transition-colors ${
                              row.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)] font-medium'
                            }`}
                          >
                            {row.text}
                          </button>
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            disabled={!editable}
                            onClick={() => cycleStatus(row)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${
                              TONE_CLASSES[status.tone] || TONE_CLASSES.neutral
                            } ${editable ? 'hover:opacity-85 cursor-pointer' : 'cursor-default'}`}
                          >
                            {status.label}
                          </button>
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            disabled={!editable}
                            onClick={() => cyclePriority(row)}
                            className={`text-[11px] whitespace-nowrap ${
                              row.priority ? PRIORITY_META[row.priority].className : 'text-[var(--text-muted)]'
                            } ${editable ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                          >
                            {row.priority ? PRIORITY_META[row.priority].label : '—'}
                          </button>
                        </td>
                        <td className="px-2 py-2">
                          <select
                            disabled={!editable}
                            value={row.assigneeId || ''}
                            onChange={(e) =>
                              updateRow(row.id, { assigneeId: e.target.value || undefined })
                            }
                            className="w-full max-w-[110px] bg-transparent text-[11.5px] text-[var(--text-secondary)] outline-none cursor-pointer disabled:cursor-default truncate"
                          >
                            <option value="">Unassigned</option>
                            {members.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name.split(' ')[0]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="date"
                            disabled={!editable}
                            value={row.date || ''}
                            onChange={(e) =>
                              updateRow(row.id, { date: e.target.value || undefined })
                            }
                            className={`bg-transparent font-mono text-[11px] tabular-nums outline-none w-[112px] ${
                              overdue ? 'text-rose-500 font-medium' : 'text-[var(--text-secondary)]'
                            }`}
                          />
                        </td>
                        {editable && (
                          <td className="px-2 py-2">
                            <button
                              type="button"
                              onClick={() => deleteRow(row.id)}
                              className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all"
                              aria-label="Delete row"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {editable && (
            <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center gap-2 bg-black/[0.015] dark:bg-white/[0.02]">
              <input
                type="text"
                value={newRowText}
                onChange={(e) => setNewRowText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addRow(newRowText);
                    setNewRowText('');
                  }
                }}
                placeholder="Add a row..."
                maxLength={140}
                className="flex-1 min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  addRow(newRowText);
                  setNewRowText('');
                }}
                disabled={!newRowText.trim()}
                className="h-7 px-2.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          )}
        </div>
      )}

      {viewMode === 'board' && (
        <div className="flex gap-3 overflow-x-auto pb-2 relay-scroll -mx-1 px-1">
          {statuses.map((status, colIdx) => {
            const colRows = filteredRows.filter((r) => r.statusId === status.id);
            const draft = columnDrafts[status.id] || '';
            return (
              <div
                key={status.id}
                onDragOver={(e) => {
                  if (!editable) return;
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!editable) return;
                  e.preventDefault();
                  const rowId = e.dataTransfer.getData('text/plain') || draggingRowId;
                  const targetRow = database.rows.find((r) => r.id === rowId);
                  if (targetRow) moveRowToStatus(targetRow, status.id);
                  setDraggingRowId(null);
                }}
                className="w-[240px] shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col max-h-[520px]"
              >
                <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                      TONE_CLASSES[status.tone] || TONE_CLASSES.neutral
                    }`}
                  >
                    {status.label}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {colRows.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto relay-scroll p-2 space-y-2">
                  {colRows.length === 0 ? (
                    <div className="py-5 text-center text-[11px] text-[var(--text-muted)]">
                      No items
                    </div>
                  ) : (
                    colRows.map((row) => {
                      const assignee = row.assigneeId ? memberMap.get(row.assigneeId) : undefined;
                      const overdue = isOverdueDate(row.date, row.done);
                      return (
                        <div
                          key={row.id}
                          draggable={editable}
                          onDragStart={(e) => {
                            setDraggingRowId(row.id);
                            e.dataTransfer.setData('text/plain', row.id);
                          }}
                          onDragEnd={() => setDraggingRowId(null)}
                          className={`rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 space-y-2 ${
                            draggingRowId === row.id ? 'opacity-50' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveRowId(row.id)}
                            className={`w-full text-left text-[12.5px] font-medium leading-snug hover:text-[var(--accent-primary)] transition-colors ${
                              row.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {row.text}
                          </button>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-[var(--text-muted)] min-w-0">
                              {row.priority && (
                                <span className={PRIORITY_META[row.priority].className}>
                                  {PRIORITY_META[row.priority].label}
                                </span>
                              )}
                              {row.date && (
                                <span
                                  className={`font-mono tabular-nums ${
                                    overdue ? 'text-rose-500 font-medium' : ''
                                  }`}
                                >
                                  {formatShortDateLabel(row.date)}
                                </span>
                              )}
                              {assignee && (
                                <span className="truncate">{assignee.name.split(' ')[0]}</span>
                              )}
                            </div>

                            {editable && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                {colIdx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => moveRowToStatus(row, statuses[colIdx - 1].id)}
                                    className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                                    aria-label="Move left"
                                  >
                                    <ArrowLeft className="h-3 w-3" />
                                  </button>
                                )}
                                {colIdx < statuses.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => moveRowToStatus(row, statuses[colIdx + 1].id)}
                                    className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                                    aria-label="Move right"
                                  >
                                    <ArrowRight className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {editable && (
                  <div className="p-2 border-t border-[var(--border-subtle)] flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setColumnDrafts((prev) => ({ ...prev, [status.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && draft.trim()) {
                          e.preventDefault();
                          addRow(draft, status.id);
                          setColumnDrafts((prev) => ({ ...prev, [status.id]: '' }));
                        }
                      }}
                      placeholder="Add card..."
                      className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                    />
                    <button
                      type="button"
                      disabled={!draft.trim()}
                      onClick={() => {
                        addRow(draft, status.id);
                        setColumnDrafts((prev) => ({ ...prev, [status.id]: '' }));
                      }}
                      className="h-7 w-7 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center disabled:opacity-40 shrink-0"
                      aria-label={`Add item to ${status.label}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'calendar' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {calMonthLabel}
            </h3>
            <div className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 0) {
                    setCalYear((y) => y - 1);
                    setCalMonth(11);
                  } else setCalMonth((m) => m - 1);
                }}
                className="h-7 w-7 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalYear(now.getFullYear());
                  setCalMonth(now.getMonth());
                }}
                className="h-7 px-2 text-[11px] font-medium border-x border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 11) {
                    setCalYear((y) => y + 1);
                    setCalMonth(0);
                  } else setCalMonth((m) => m + 1);
                }}
                className="h-7 w-7 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                aria-label="Next month"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] text-[10.5px] font-medium text-[var(--text-muted)] text-center py-1.5">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <div key={i}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]">
              {calCells.map((cell) => {
                const dayRows = filteredRows.filter((r) => r.date === cell.dateKey);
                return (
                  <div
                    key={cell.dateKey}
                    className={`min-h-[68px] p-1 space-y-1 ${
                      cell.inCurrentMonth ? 'bg-[var(--bg-canvas)]' : 'bg-[var(--bg-surface)]/50 opacity-60'
                    }`}
                  >
                    <div
                      className={`font-mono text-[10.5px] tabular-nums w-5 h-5 rounded-full flex items-center justify-center ${
                        cell.isToday
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] font-semibold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {cell.day}
                    </div>
                    {dayRows.slice(0, 2).map((row) => {
                      const status = statuses.find((s) => s.id === row.statusId) || statuses[0];
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => setActiveRowId(row.id)}
                          className={`w-full px-1 py-0.5 rounded text-[10px] font-medium truncate text-left ${
                            TONE_CLASSES[status.tone] || TONE_CLASSES.neutral
                          } ${row.done ? 'line-through opacity-65' : ''}`}
                        >
                          {row.text}
                        </button>
                      );
                    })}
                    {dayRows.length > 2 && (
                      <div className="text-[9.5px] font-mono text-[var(--text-muted)] px-1">
                        +{dayRows.length - 2}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {unscheduledRows.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Unscheduled ({unscheduledRows.length})
              </div>
              <div className="space-y-1.5">
                {unscheduledRows.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveRowId(row.id)}
                      className="truncate text-[var(--text-primary)] hover:text-[var(--accent-primary)] text-left flex-1"
                    >
                      {row.text}
                    </button>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => updateRow(row.id, { date: todayKey })}
                        className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[10.5px] font-medium whitespace-nowrap shrink-0"
                      >
                        Schedule today
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
