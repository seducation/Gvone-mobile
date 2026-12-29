import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  FileText,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { formatSidebarTimestamp, getConversationDisplay } from '../lib/appwriteConfig';
import {
  extractDocTitle,
  formatShortDateLabel,
  isContentDocumentMessage,
  isDueSoonDate,
  isOverdueDate,
  parseChecklistTasksFromMessage,
} from '../lib/productivity';
import type { ChatConversation, ChatMessage, ChatUser, DatabaseRow } from '../types/chat';

type HubTab = 'mine' | 'soon' | 'overdue' | 'all' | 'docs';

interface WorkspaceHubModalProps {
  open: boolean;
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onToggleDatabaseRow: (messageId: string, rowId: string, done: boolean) => void;
  onToggleChecklistLine: (messageId: string, lineIndex: number, done: boolean) => void;
  onOpenPageMessage: (messageId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onOpenCalendar?: () => void;
}

type UnifiedTask =
  | {
      kind: 'db';
      key: string;
      messageId: string;
      conversationId: string;
      title: string;
      sourceTitle: string;
      done: boolean;
      date?: string;
      overdue: boolean;
      dueSoon: boolean;
      assignedToMe: boolean;
      priority?: DatabaseRow['priority'];
      rowId: string;
    }
  | {
      kind: 'checklist';
      key: string;
      messageId: string;
      conversationId: string;
      title: string;
      sourceTitle: string;
      done: boolean;
      date?: string;
      overdue: boolean;
      dueSoon: boolean;
      assignedToMe: boolean;
      lineIndex: number;
    };

const TABS: { id: HubTab; label: string }[] = [
  { id: 'mine', label: 'Assigned to me' },
  { id: 'soon', label: 'Due soon' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'all', label: 'All tasks' },
  { id: 'docs', label: 'Docs & Tables' },
];

export function WorkspaceHubModal({
  open,
  currentUserId,
  conversations,
  messages,
  profilesMap,
  onClose,
  onToggleDatabaseRow,
  onToggleChecklistLine,
  onOpenPageMessage,
  onJumpToMessage,
  onOpenCalendar,
}: WorkspaceHubModalProps) {
  const [tab, setTab] = useState<HubTab>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const convMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  const { tasks, docs } = useMemo(() => {
    const taskList: UnifiedTask[] = [];
    const docList: ChatMessage[] = [];

    for (const msg of messages) {
      if (msg.deleted || msg.attachment?.snap?.isSnap) continue;
      const conv = convMap.get(msg.conversationId);
      if (!conv || !conv.participantIds.includes(currentUserId)) continue;

      if (msg.attachment?.database?.isDatabase) {
        docList.push(msg);
        const db = msg.attachment.database;
        for (const row of db.rows) {
          taskList.push({
            kind: 'db',
            key: `db-${msg.id}-${row.id}`,
            messageId: msg.id,
            conversationId: msg.conversationId,
            title: row.text,
            sourceTitle: db.title || 'Untitled table',
            done: row.done,
            date: row.date,
            overdue: isOverdueDate(row.date, row.done),
            dueSoon: isDueSoonDate(row.date, row.done, 7),
            assignedToMe: row.assigneeId === currentUserId,
            priority: row.priority,
            rowId: row.id,
          });
        }
        continue;
      }

      if (isContentDocumentMessage(msg)) {
        docList.push(msg);
      }

      const parsedChecks = parseChecklistTasksFromMessage(msg);
      for (const chk of parsedChecks) {
        taskList.push({
          kind: 'checklist',
          key: chk.key,
          messageId: msg.id,
          conversationId: msg.conversationId,
          title: chk.text,
          sourceTitle: chk.sourceTitle,
          done: chk.done,
          overdue: false,
          dueSoon: false,
          assignedToMe: msg.senderId === currentUserId,
          lineIndex: chk.lineIndex,
        });
      }
    }

    taskList.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      if (a.date && b.date) return a.date.localeCompare(b.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return a.title.localeCompare(b.title);
    });

    docList.sort((a, b) =>
      (b.attachment?.database?.updatedAt || b.attachment?.notionBlock?.updatedAt || b.createdAt).localeCompare(
        a.attachment?.database?.updatedAt || a.attachment?.notionBlock?.updatedAt || a.createdAt
      )
    );

    return { tasks: taskList, docs: docList };
  }, [messages, convMap, currentUserId]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (tab === 'mine' && !t.assignedToMe) return false;
      if (tab === 'soon' && !t.dueSoon) return false;
      if (tab === 'overdue' && !t.overdue) return false;
      if (q) {
        const hay = `${t.title} ${t.sourceTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, tab, query]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (!q) return true;
      return `${extractDocTitle(d)} ${d.text}`.toLowerCase().includes(q);
    });
  }, [docs, query]);

  if (!open) return null;

  const getConvLabel = (convId: string) => {
    const conv = convMap.get(convId);
    if (!conv) return 'Chat';
    return getConversationDisplay(conv, currentUserId, profilesMap).title;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tasks & Docs workspace"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-2xl rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Tasks &amp; Docs
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {tasks.filter((t) => !t.done).length} open tasks · {docs.length} docs &amp; tables across your chats
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenCalendar && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCalendar();
                }}
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <CalendarDays className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Calendar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-[var(--border-subtle)] space-y-3 shrink-0 bg-[var(--bg-surface)]/50">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tasks, docs, or tables..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[var(--border-subtle)]">
          {tab === 'docs' ? (
            filteredDocs.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">
                No documents or database tables found yet. Use Content mode or create a database inside any chat.
              </div>
            ) : (
              filteredDocs.map((msg) => {
                const isDb = Boolean(msg.attachment?.database?.isDatabase);
                const db = msg.attachment?.database;
                const doneCount = db ? db.rows.filter((r) => r.done).length : 0;
                return (
                  <div
                    key={msg.id}
                    className="px-5 py-3.5 hover:bg-[var(--bg-surface)] transition-colors flex items-center gap-3"
                  >
                    <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      {isDb ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenPageMessage(msg.id);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {extractDocTitle(msg)}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {getConvLabel(msg.conversationId)} · {formatSidebarTimestamp(msg.createdAt)}
                        {db ? ` · ${doneCount}/${db.rows.length} done` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToMessage(msg.conversationId, msg.id);
                        onClose();
                      }}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] shrink-0"
                      title="Jump to chat"
                      aria-label="Jump to chat"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )
          ) : filteredTasks.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">No matching tasks</p>
              <p className="text-xs text-[var(--text-muted)]">
                Add checklists in Content mode or tasks inside a shared database table.
              </p>
            </div>
          ) : (
            filteredTasks.map((task) => (
              <div
                key={task.key}
                className="px-5 py-3 hover:bg-[var(--bg-surface)] transition-colors flex items-start gap-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (task.kind === 'db') {
                      onToggleDatabaseRow(task.messageId, task.rowId, !task.done);
                    } else {
                      onToggleChecklistLine(task.messageId, task.lineIndex, !task.done);
                    }
                  }}
                  className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    task.done
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                      : 'border-[var(--border-subtle)] hover:border-[var(--accent-primary)] bg-[var(--bg-canvas)]'
                  }`}
                  aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}
                >
                  {task.done && <Check className="h-3 w-3 stroke-[2.5]" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenPageMessage(task.messageId);
                    onClose();
                  }}
                  className="flex-1 min-w-0 text-left space-y-0.5"
                >
                  <div
                    className={`text-[13.5px] font-medium truncate ${
                      task.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {task.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-[var(--text-muted)]">
                    <span className="truncate">{task.sourceTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{getConvLabel(task.conversationId)}</span>
                    {task.date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono tabular-nums ${
                            task.overdue ? 'text-rose-500 font-medium' : ''
                          }`}
                        >
                          {formatShortDateLabel(task.date)}
                        </span>
                      </>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToMessage(task.conversationId, task.messageId);
                    onClose();
                  }}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] shrink-0"
                  title="Jump to message"
                  aria-label="Jump to message"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
