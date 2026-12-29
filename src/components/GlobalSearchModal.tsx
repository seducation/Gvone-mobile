import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bot,
  CalendarDays,
  CheckSquare,
  CornerDownLeft,
  FileText,
  Hash,
  Image as ImageIcon,
  Mic,
  Pin,
  Plus,
  Rss,
  Search,
  Table2,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getConversationDisplay,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import {
  extractDocTitle,
  formatShortDateLabel,
  isContentDocumentMessage,
} from '../lib/productivity';
import type { CalendarEvent, ChatConversation, ChatMessage, ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

type GlobalSearchFilter =
  | 'all'
  | 'messages'
  | 'docs'
  | 'tables'
  | 'events'
  | 'media'
  | 'polls'
  | 'pinned';

interface GlobalSearchModalProps {
  open: boolean;
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  calendarEvents?: CalendarEvent[];
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onOpenPageMessage?: (messageId: string) => void;
  onOpenCalendar?: () => void;
  onOpenNewEvent?: () => void;
  onEditEvent?: (event: CalendarEvent) => void;
  onOpenWorkspaceHub?: () => void;
  onOpenNewDatabase?: () => void;
}

type SearchResultItem =
  | {
      kind: 'action';
      id: string;
      title: string;
      subtitle: string;
      Icon: typeof Plus;
      run: () => void;
    }
  | {
      kind: 'event';
      id: string;
      event: CalendarEvent;
    }
  | {
      kind: 'conversation';
      id: string;
      conversation: ChatConversation;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'message';
      id: string;
      message: ChatMessage;
      conversation: ChatConversation;
      convTitle: string;
      snippet: string;
      isDoc: boolean;
      isTable: boolean;
    };

const FILTERS: { id: GlobalSearchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'docs', label: 'Docs' },
  { id: 'tables', label: 'Tables' },
  { id: 'events', label: 'Events' },
  { id: 'messages', label: 'Messages' },
  { id: 'media', label: 'Media' },
  { id: 'polls', label: 'Polls' },
  { id: 'pinned', label: 'Pinned' },
];

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q || !text) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let key = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push(
      <mark
        key={key++}
        className="rounded-[3px] bg-[var(--accent-primary)]/20 text-[var(--text-primary)] px-0.5"
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

function getMessageSearchText(m: ChatMessage): string {
  if (m.attachment?.database?.isDatabase) {
    const rowText = m.attachment.database.rows.map((r) => `${r.text} ${r.notes || ''}`).join(' ');
    return `${m.attachment.database.title} ${m.attachment.database.description || ''} ${rowText}`;
  }
  if (m.attachment?.poll?.isPoll) {
    const opts = m.attachment.poll.options.map((o) => o.text).join(' ');
    return `${m.attachment.poll.question} ${opts}`;
  }
  if (m.attachment?.rss?.isRss) {
    return `${m.attachment.rss.title} ${m.attachment.rss.summary} ${m.attachment.rss.sourceName}`;
  }
  return `${m.text} ${m.attachment?.name || ''}`;
}

function getMessageSnippet(m: ChatMessage): string {
  if (m.attachment?.database?.isDatabase) {
    const done = m.attachment.database.rows.filter((r) => r.done).length;
    return `${m.attachment.database.title} · ${done}/${m.attachment.database.rows.length} done`;
  }
  if (m.attachment?.poll?.isPoll) return `Poll: ${m.attachment.poll.question}`;
  if (m.attachment?.rss?.isRss) return m.attachment.rss.title;
  if (isContentDocumentMessage(m)) return extractDocTitle(m);
  if (m.text) return m.text;
  if (m.type === 'image') return m.attachment?.name || 'Photo';
  if (m.type === 'audio') return 'Voice message';
  if (m.type === 'file') return m.attachment?.name || 'File attachment';
  return 'Message';
}

export function GlobalSearchModal({
  open,
  currentUserId,
  conversations,
  messages,
  calendarEvents = [],
  profilesMap,
  onClose,
  onSelectConversation,
  onJumpToMessage,
  onOpenPageMessage,
  onOpenCalendar,
  onOpenNewEvent,
  onEditEvent,
  onOpenWorkspaceHub,
  onOpenNewDatabase,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GlobalSearchFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const conversationMap = useMemo(() => {
    const map = new Map<string, ChatConversation>();
    for (const c of conversations) {
      if (c.participantIds.includes(currentUserId)) {
        map.set(c.id, c);
      }
    }
    return map;
  }, [conversations, currentUserId]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const items: SearchResultItem[] = [];

    // Quick Actions in "All" tab
    if (filter === 'all') {
      const quickActions: Extract<SearchResultItem, { kind: 'action' }>[] = [
        ...(onOpenCalendar
          ? [
              {
                kind: 'action' as const,
                id: 'act-calendar',
                title: 'Open Calendar',
                subtitle: 'View events, task deadlines, and scheduled messages',
                Icon: CalendarDays,
                run: onOpenCalendar,
              },
            ]
          : []),
        ...(onOpenNewEvent
          ? [
              {
                kind: 'action' as const,
                id: 'act-new-event',
                title: 'New Calendar Event',
                subtitle: 'Schedule a meeting, deadline, or reminder',
                Icon: Plus,
                run: onOpenNewEvent,
              },
            ]
          : []),
        ...(onOpenWorkspaceHub
          ? [
              {
                kind: 'action' as const,
                id: 'act-tasks',
                title: 'Open Tasks & Docs',
                subtitle: 'All checklists, assignments, docs, and tables',
                Icon: CheckSquare,
                run: onOpenWorkspaceHub,
              },
            ]
          : []),
        ...(onOpenNewDatabase
          ? [
              {
                kind: 'action' as const,
                id: 'act-new-db',
                title: 'Create Database Table',
                subtitle: 'Start a tracker, sprint checklist, or Kanban board',
                Icon: Table2,
                run: onOpenNewDatabase,
              },
            ]
          : []),
      ];

      for (const act of quickActions) {
        if (!q || `${act.title} ${act.subtitle}`.toLowerCase().includes(q)) {
          items.push(act);
        }
      }
    }

    // Calendar Events
    if (filter === 'all' || filter === 'events') {
      const matchedEvents = calendarEvents
        .filter((ev) => {
          if (!q) return filter === 'events';
          return `${ev.title} ${ev.description || ''} ${ev.category} ${ev.date}`.toLowerCase().includes(q);
        })
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, filter === 'events' ? 30 : 5);
      for (const event of matchedEvents) {
        items.push({ kind: 'event', id: `ev-${event.id}`, event });
      }
    }

    // Conversations
    if (filter === 'all') {
      const convCandidates = Array.from(conversationMap.values())
        .filter((conv) => {
          if (!q) return true;
          const display = getConversationDisplay(conv, currentUserId, profilesMap);
          return (
            display.title.toLowerCase().includes(q) ||
            (conv.description || '').toLowerCase().includes(q) ||
            (conv.lastMessageText || '').toLowerCase().includes(q)
          );
        })
        .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt))
        .slice(0, q ? 8 : 4);

      for (const conv of convCandidates) {
        const display = getConversationDisplay(conv, currentUserId, profilesMap);
        items.push({
          kind: 'conversation',
          id: `conv-${conv.id}`,
          conversation: conv,
          title: display.title,
          subtitle: isThreadConversation(conv)
            ? 'Thread'
            : isBotConversation(conv)
            ? 'AI Bot'
            : isRssConversation(conv)
            ? 'RSS Feed'
            : conv.type === 'group'
            ? `${conv.participantIds.length} members`
            : display.peer?.email || display.peer?.phone || 'Direct message',
        });
      }
    }

    // Messages, Docs, and Database Tables
    if (filter !== 'events') {
      const msgCandidates = messages
        .filter((m) => {
          if (m.deleted || m.attachment?.snap?.isSnap) return false;
          if (!conversationMap.has(m.conversationId)) return false;

          const isTable = Boolean(m.attachment?.database?.isDatabase);
          const isDoc = isContentDocumentMessage(m);

          if (filter === 'tables') {
            if (!isTable) return false;
          } else if (filter === 'docs') {
            if (!isDoc) return false;
          } else if (filter === 'media') {
            if (m.type !== 'image' && m.type !== 'file' && m.type !== 'audio') return false;
          } else if (filter === 'polls') {
            if (!m.attachment?.poll?.isPoll) return false;
          } else if (filter === 'pinned') {
            if (!m.pinned) return false;
          }

          if (!q) {
            return filter !== 'all' || Boolean(m.pinned);
          }
          const hay = `${getMessageSearchText(m)} ${m.senderName}`.toLowerCase();
          return hay.includes(q);
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40);

      for (const message of msgCandidates) {
        const conv = conversationMap.get(message.conversationId)!;
        const display = getConversationDisplay(conv, currentUserId, profilesMap);
        items.push({
          kind: 'message',
          id: `msg-${message.id}`,
          message,
          conversation: conv,
          convTitle: display.title,
          snippet: getMessageSnippet(message),
          isDoc: isContentDocumentMessage(message),
          isTable: Boolean(message.attachment?.database?.isDatabase),
        });
      }
    }

    return items;
  }, [
    conversationMap,
    messages,
    calendarEvents,
    query,
    filter,
    currentUserId,
    profilesMap,
    onOpenCalendar,
    onOpenNewEvent,
    onOpenWorkspaceHub,
    onOpenNewDatabase,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filter, open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-search-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const activateItem = (item: SearchResultItem) => {
    onClose();
    if (item.kind === 'action') {
      item.run();
    } else if (item.kind === 'event') {
      if (onEditEvent) onEditEvent(item.event);
      else onOpenCalendar?.();
    } else if (item.kind === 'conversation') {
      onSelectConversation(item.conversation.id);
    } else if ((item.isTable || item.isDoc) && onOpenPageMessage) {
      onOpenPageMessage(item.message.id);
    } else {
      onJumpToMessage(item.conversation.id, item.message.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-sm px-4 pt-[7vh] sm:pt-[10vh] pb-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette and search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (results.length > 0) setActiveIndex((i) => (i + 1) % results.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (results.length > 0) setActiveIndex((i) => (i - 1 + results.length) % results.length);
          } else if (e.key === 'Enter' && results[activeIndex]) {
            e.preventDefault();
            activateItem(results[activeIndex]);
          }
        }}
        className="modal-enter w-full max-w-xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_24px_64px_rgba(0,0,0,0.38)] overflow-hidden flex flex-col max-h-[78vh]"
      >
        {/* Search input header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center gap-3 shrink-0">
          <Search className="h-4.5 w-4.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.9} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, docs, tables, events, or run an action..."
            className="flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              aria-label="Clear query"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-2 rounded-md border border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Filter tabs */}
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          {FILTERS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto relay-scroll p-2 space-y-0.5">
          {results.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {query.trim() ? 'No matching results' : 'Nothing here yet'}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                {query.trim()
                  ? 'Try a different keyword or switch filters.'
                  : 'Create docs, database tables, or calendar events to find them quickly.'}
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const selected = idx === activeIndex;

              if (item.kind === 'action') {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    data-search-idx={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateItem(item)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {highlightMatch(item.title, query)}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">Action</span>
                  </button>
                );
              }

              if (item.kind === 'event') {
                return (
                  <button
                    key={item.id}
                    data-search-idx={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateItem(item)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <CalendarDays className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {highlightMatch(item.event.title, query)}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate capitalize">
                        {item.event.category}
                        {item.event.time ? ` · ${item.event.time}` : ' · All day'}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                      {formatShortDateLabel(item.event.date)}
                    </span>
                  </button>
                );
              }

              if (item.kind === 'conversation') {
                const conv = item.conversation;
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                return (
                  <button
                    key={item.id}
                    data-search-idx={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateItem(item)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {isThreadConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Hash className="h-4 w-4" />
                      </span>
                    ) : isBotConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Bot className="h-4 w-4" />
                      </span>
                    ) : isRssConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <Rss className="h-4 w-4" />
                      </span>
                    ) : (
                      <Avatar
                        name={display.title}
                        seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                        src={display.avatarUrl}
                        size="sm"
                        isGroup={conv.type === 'group'}
                        isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUserId)}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {highlightMatch(item.title, query)}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                      {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                    </span>
                  </button>
                );
              }

              const m = item.message;
              return (
                <button
                  key={item.id}
                  data-search-idx={idx}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => activateItem(item)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-start gap-3 text-left transition-colors ${
                    selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <span className="mt-0.5 h-8 w-8 rounded-lg bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                    {item.isTable ? (
                      <Table2 className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : item.isDoc ? (
                      <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : m.attachment?.poll?.isPoll ? (
                      <BarChart3 className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : m.pinned ? (
                      <Pin className="h-4 w-4 text-[var(--accent-primary)]" />
                    ) : m.type === 'image' ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : m.type === 'audio' ? (
                      <Mic className="h-4 w-4" />
                    ) : m.type === 'file' ? (
                      <FileText className="h-4 w-4" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[var(--accent-primary)] truncate">
                        {item.convTitle}
                        <span className="font-normal text-[var(--text-muted)]">
                          {' '}· {item.isTable ? 'Database' : item.isDoc ? 'Doc' : m.senderId === currentUserId ? 'You' : m.senderName}
                        </span>
                      </span>
                      <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                        {formatSidebarTimestamp(m.createdAt)}
                      </span>
                    </div>
                    <div className="text-[13px] text-[var(--text-primary)] line-clamp-2 break-words mt-0.5">
                      {highlightMatch(item.snippet, query)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="px-4 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)] shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-[10px]">
                <CornerDownLeft className="h-2.5 w-2.5" />
              </kbd>
              Open
            </span>
          </div>
          <span className="tabular-nums font-mono text-[10.5px]">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
}
