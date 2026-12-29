import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  Clock,
  GripVertical,
  Hash,
  ListOrdered,
  Loader2,
  Lock,
  LockOpen,
  MessageSquare,
  MessageSquarePlus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { formatSidebarTimestamp, getConversationDisplay } from '../lib/appwriteConfig';
import type { ChatSortMode } from '../lib/productivity';
import type { ChatConversation, ChatMessage, ChatUser } from '../types/chat';

const EMPTY_ORDER: string[] = [];

function toTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

interface ThreadsDrawerProps {
  open: boolean;
  parentConversation: ChatConversation | null;
  activeConversationId: string | null;
  threads: ChatConversation[];
  messages: ChatMessage[];
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  followedThreadIds: Set<string>;
  sortMode?: ChatSortMode;
  customOrder?: string[];
  onChangeSortMode?: (parentConversationId: string, nextMode: ChatSortMode) => void;
  onChangeOrder?: (parentConversationId: string, nextIds: string[]) => void;
  onResetOrder?: (parentConversationId: string) => void;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onCreateThread: (parentConversationId: string, title: string, starterMessage?: string) => Promise<void>;
  onToggleFollowThread: (threadId: string) => void;
}

export function ThreadsDrawer({
  open,
  parentConversation,
  activeConversationId,
  threads,
  messages,
  currentUserId,
  profilesMap,
  followedThreadIds,
  sortMode = 'timestamp',
  customOrder,
  onChangeSortMode,
  onChangeOrder,
  onResetOrder,
  onClose,
  onSelectConversation,
  onCreateThread,
  onToggleFollowThread,
}: ThreadsDrawerProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'following'>('all');
  const [reorderUnlocked, setReorderUnlocked] = useState(false);
  const [draggingThreadId, setDraggingThreadId] = useState<string | null>(null);
  const [dragOverThreadId, setDragOverThreadId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [starterMessage, setStarterMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parentId = parentConversation?.id || '';
  const activeOrderList = customOrder ?? EMPTY_ORDER;
  const hasCustomOrder = activeOrderList.length > 0;
  const isCustomSortActive = sortMode === 'arranged';
  const isDragActive = isCustomSortActive && reorderUnlocked;

  useEffect(() => {
    setReorderUnlocked(false);
    setDraggingThreadId(null);
    setDragOverThreadId(null);
  }, [parentId, open]);

  const messageStats = useMemo(() => {
    const counts = new Map<string, number>();
    const unread = new Map<string, number>();
    const latestAt = new Map<string, { iso: string; ms: number }>();
    for (const m of messages) {
      if (m.deleted) continue;
      counts.set(m.conversationId, (counts.get(m.conversationId) || 0) + 1);
      if (m.senderId !== currentUserId && !m.readBy.includes(currentUserId)) {
        unread.set(m.conversationId, (unread.get(m.conversationId) || 0) + 1);
      }
      if (!m.attachment?.snap?.isSnap) {
        const ms = toTimestampMs(m.createdAt);
        const cur = latestAt.get(m.conversationId);
        if (!cur || ms > cur.ms) {
          latestAt.set(m.conversationId, { iso: m.createdAt, ms });
        }
      }
    }
    return { counts, unread, latestAt };
  }, [messages, currentUserId]);

  const getThreadTimestamp = (thread: ChatConversation): { iso: string; ms: number } => {
    const convIso = thread.lastMessageAt || thread.createdAt;
    const convMs = toTimestampMs(convIso);
    const msgMeta = messageStats.latestAt.get(thread.id);
    if (msgMeta && msgMeta.ms > convMs) return msgMeta;
    return { iso: convIso, ms: convMs };
  };

  const sortedAllThreads = useMemo(() => {
    const orderIndex =
      isCustomSortActive && activeOrderList.length > 0
        ? new Map(activeOrderList.map((id, idx) => [id, idx]))
        : null;
    return [...threads].sort((a, b) => {
      if (orderIndex && orderIndex.size > 0) {
        const ai = orderIndex.has(a.id) ? orderIndex.get(a.id)! : Number.MAX_SAFE_INTEGER;
        const bi = orderIndex.has(b.id) ? orderIndex.get(b.id)! : Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
      }
      return getThreadTimestamp(b).ms - getThreadTimestamp(a).ms;
    });
  }, [threads, isCustomSortActive, activeOrderList, messageStats.latestAt]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedAllThreads.filter((t) => {
      if (filterMode === 'following' && !followedThreadIds.has(t.id)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.lastMessageText.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [sortedAllThreads, search, filterMode, followedThreadIds]);

  const handleSelectSortMode = (nextMode: ChatSortMode) => {
    if (!parentId) return;
    onChangeSortMode?.(parentId, nextMode);
    setDraggingThreadId(null);
    setDragOverThreadId(null);
    if (nextMode === 'timestamp') {
      setReorderUnlocked(false);
    }
  };

  const moveThreadById = (fromId: string, toId: string) => {
    if (!parentId || fromId === toId) return;
    const ids = sortedAllThreads.map((t) => t.id);
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeOrder?.(parentId, next);
  };

  const nudgeThread = (threadId: string, delta: -1 | 1) => {
    const visibleIdx = filteredThreads.findIndex((t) => t.id === threadId);
    const neighbor = filteredThreads[visibleIdx + delta];
    if (visibleIdx === -1 || !neighbor) return;
    moveThreadById(threadId, neighbor.id);
  };

  const handleResetOrder = () => {
    if (!parentId) return;
    onResetOrder?.(parentId);
    setDraggingThreadId(null);
    setDragOverThreadId(null);
  };

  if (!open || !parentConversation) return null;

  const parentDisplay = getConversationDisplay(parentConversation, currentUserId, profilesMap);
  const showCreator = creating || threads.length === 0;
  const parentMessageCount = messageStats.counts.get(parentConversation.id) || 0;
  const parentUnread = messageStats.unread.get(parentConversation.id) || 0;
  const isMainActive = activeConversationId === parentConversation.id;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a name for the thread.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreateThread(parentConversation.id, cleanTitle, starterMessage.trim() || undefined);
      setTitle('');
      setStarterMessage('');
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create thread.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className="panel-enter w-full md:w-[340px] shrink-0 h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] dark:border-white/[0.08] flex flex-col absolute md:relative inset-0 z-20 md:z-auto">
      {/* Header */}
      <div className="h-[60px] px-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            aria-label="Close threads"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate leading-tight">
              Threads
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate leading-tight">
              {parentDisplay.title}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreating((v) => !v);
            setError(null);
          }}
          className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span>{creating ? 'Cancel' : 'New'}</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto relay-scroll p-3 space-y-3">
        {/* Main conversation shortcut */}
        <button
          type="button"
          onClick={() => {
            onSelectConversation(parentConversation.id);
            if (window.innerWidth < 768) onClose();
          }}
          className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
            isMainActive
              ? 'bg-[var(--accent-soft)] text-[#005C4B] dark:text-[#7CE8CC]'
              : 'bg-[#F6F7F8] dark:bg-[var(--bg-surface)] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <div
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
              isMainActive
                ? 'bg-[var(--accent-primary)] text-white dark:bg-[var(--accent-primary)] dark:text-[var(--accent-primary-ink)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">Main conversation</div>
            <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {parentMessageCount} {parentMessageCount === 1 ? 'message' : 'messages'}
            </div>
          </div>
          {parentUnread > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
              {parentUnread > 99 ? '99+' : parentUnread}
            </span>
          )}
        </button>

        {/* Inline Thread Creator */}
        {showCreator && (
          <form
            onSubmit={handleSubmit}
            className="panel-enter rounded-xl border border-[var(--border-subtle)] dark:border-[#2A3942] bg-[var(--bg-surface)] p-3 space-y-2.5"
          >
            <div className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              Start a new thread
            </div>
            <div>
              <label className="sr-only" htmlFor="relay-thread-title">
                Thread name
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] focus-within:border-[var(--accent-primary)] dark:focus-within:border-[#00F2FE]">
                <Hash className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                <input
                  id="relay-thread-title"
                  type="text"
                  autoFocus={creating}
                  maxLength={80}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Thread name (e.g. Weekend plans)"
                  className="w-full text-xs bg-transparent text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="sr-only" htmlFor="relay-thread-starter">
                First message (optional)
              </label>
              <textarea
                id="relay-thread-starter"
                rows={2}
                maxLength={1000}
                value={starterMessage}
                onChange={(e) => setStarterMessage(e.target.value)}
                placeholder="First message to kick off this thread (optional)"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none resize-none"
              />
            </div>

            {error && (
              <p className="text-[11px] text-red-600 dark:text-red-400 leading-snug">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="w-full h-9 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 disabled:opacity-50 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Hash className="h-3.5 w-3.5" />}
              <span>{submitting ? 'Creating thread...' : 'Create thread'}</span>
            </button>
          </form>
        )}

        {/* Search & Filter Threads */}
        {threads.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search threads"
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setReorderUnlocked(false);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filterMode === 'all'
                    ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                All ({threads.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterMode('following');
                  setReorderUnlocked(false);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filterMode === 'following'
                    ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                Following ({threads.filter((t) => followedThreadIds.has(t.id)).length})
              </button>
            </div>

            {/* Sort Filter: Timestamp vs Custom Arrangement (per chat) */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-black/[0.04] dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => handleSelectSortMode('timestamp')}
                  aria-pressed={!isCustomSortActive}
                  className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap ${
                    !isCustomSortActive
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Sort conversations by latest timestamp"
                >
                  <Clock className="h-3 w-3" strokeWidth={1.9} />
                  <span>Timestamp</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSortMode('arranged')}
                  aria-pressed={isCustomSortActive}
                  className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap ${
                    isCustomSortActive
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Use your custom conversation arrangement for this chat"
                >
                  <ListOrdered className="h-3 w-3" strokeWidth={1.9} />
                  <span>Arranged</span>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isCustomSortActive && hasCustomOrder && (
                  <button
                    type="button"
                    onClick={handleResetOrder}
                    className="h-6 px-1.5 rounded-md text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1 font-medium transition-colors"
                    title="Reset conversation arrangement to timestamp order"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!isCustomSortActive) {
                      handleSelectSortMode('arranged');
                      setReorderUnlocked(true);
                    } else {
                      setReorderUnlocked((v) => !v);
                    }
                    setDraggingThreadId(null);
                    setDragOverThreadId(null);
                  }}
                  aria-pressed={isDragActive}
                  title={
                    isDragActive
                      ? 'Lock conversation arrangement'
                      : 'Unlock to arrange conversations in this chat'
                  }
                  aria-label={isDragActive ? 'Lock conversation arrangement' : 'Unlock to arrange conversations'}
                  className={`h-6 px-2 rounded-md border inline-flex items-center gap-1 text-[10.5px] font-medium shrink-0 transition-colors ${
                    isDragActive
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-elevated)] border-transparent dark:border-white/[0.07] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isDragActive ? (
                    <>
                      <LockOpen className="h-3 w-3" strokeWidth={1.9} />
                      <span>Done</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" strokeWidth={1.9} />
                      <span>Arrange</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {isDragActive && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)]/70 border border-[var(--accent-primary)]/20 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[var(--text-primary)] font-medium truncate">
                  Drag or use arrows to arrange conversations
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] shrink-0">
                  Saved
                </span>
              </div>
            )}
          </div>
        )}

        {/* Thread List */}
        {threads.length > 0 && (
          <div className="space-y-1.5">
            <div className="px-1 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              <span>{filterMode === 'following' ? 'Followed threads' : 'Active threads'}</span>
              <span className="tabular-nums">{filteredThreads.length}</span>
            </div>

            {filteredThreads.length === 0 ? (
              <p className="px-1 py-4 text-xs text-center text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {filterMode === 'following' && !search
                  ? 'Not following any threads yet.'
                  : `No threads match "${search}".`}
              </p>
            ) : (
              filteredThreads.map((thread, threadIdx) => {
                const isSelected = thread.id === activeConversationId;
                const isFollowed = followedThreadIds.has(thread.id);
                const count = messageStats.counts.get(thread.id) || 0;
                const unread = messageStats.unread.get(thread.id) || 0;
                const isDragging = draggingThreadId === thread.id;
                const isDragTarget =
                  dragOverThreadId === thread.id &&
                  Boolean(draggingThreadId) &&
                  draggingThreadId !== thread.id;
                return (
                  <div
                    key={thread.id}
                    draggable={isDragActive}
                    onDragStart={(e) => {
                      if (!isDragActive) return;
                      setDraggingThreadId(thread.id);
                      e.dataTransfer.setData('text/plain', thread.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (!isDragActive || !draggingThreadId || draggingThreadId === thread.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setDragOverThreadId(thread.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverThreadId === thread.id) setDragOverThreadId(null);
                    }}
                    onDrop={(e) => {
                      if (!isDragActive) return;
                      e.preventDefault();
                      const fromId = e.dataTransfer.getData('text/plain') || draggingThreadId;
                      if (fromId) moveThreadById(fromId, thread.id);
                      setDraggingThreadId(null);
                      setDragOverThreadId(null);
                    }}
                    onDragEnd={() => {
                      setDraggingThreadId(null);
                      setDragOverThreadId(null);
                    }}
                    className={`w-full p-2.5 rounded-xl border transition-all ${
                      isDragging ? 'opacity-45' : ''
                    } ${
                      isDragTarget
                        ? 'ring-2 ring-[var(--accent-primary)]/60 border-[var(--accent-primary)]/50 bg-[var(--accent-soft)]/30'
                        : isSelected
                        ? 'bg-[var(--accent-primary)]/8 dark:bg-[var(--accent-soft)] border-[var(--accent-primary)]/30 dark:border-[var(--accent-primary)]/35'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] dark:border-white/[0.08] hover:bg-[#F6F7F8] dark:hover:bg-[var(--bg-elevated)]'
                    } ${isDragActive ? 'cursor-grab active:cursor-grabbing select-none' : ''}`}
                  >
                    <div className="flex items-start gap-2">
                      {isDragActive && (
                        <span
                          className="mt-2 text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                          aria-hidden="true"
                          title="Drag to reorder"
                        >
                          <GripVertical className="h-4 w-4" />
                        </span>
                      )}

                      <button
                        type="button"
                        draggable={false}
                        onClick={() => {
                          if (isDragActive) return;
                          onSelectConversation(thread.id);
                          if (window.innerWidth < 768) onClose();
                        }}
                        className={`flex-1 min-w-0 flex items-start gap-2.5 text-left ${
                          isDragActive ? 'pointer-events-none' : ''
                        }`}
                      >
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? 'bg-[var(--accent-primary)] text-white dark:bg-[var(--accent-primary)] dark:text-[var(--accent-primary-ink)]'
                              : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
                          }`}
                        >
                          <Hash className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                              {thread.title || 'Untitled thread'}
                            </span>
                            <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                              {formatSidebarTimestamp(getThreadTimestamp(thread).iso)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                            {thread.lastMessageText || 'No messages yet'}
                          </p>
                        </div>
                      </button>

                      {isDragActive && (
                        <div className="flex flex-col gap-0.5 shrink-0">
                          <button
                            type="button"
                            draggable={false}
                            disabled={threadIdx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              nudgeThread(thread.id, -1);
                            }}
                            className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            aria-label={`Move ${thread.title || 'thread'} up`}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            draggable={false}
                            disabled={threadIdx === filteredThreads.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              nudgeThread(thread.id, 1);
                            }}
                            className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            aria-label={`Move ${thread.title || 'thread'} down`}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {!isDragActive && (
                      <div className="mt-2 pl-[42px] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">
                            {count} {count === 1 ? 'message' : 'messages'}
                          </span>
                          {unread > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFollowThread(thread.id);
                          }}
                          className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                            isFollowed
                              ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90'
                              : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                          }`}
                        >
                          {isFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                          {isFollowed ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
