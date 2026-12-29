import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from 'react';
import { BACK_PRIORITY, useRegisterBackHandler } from '../hooks/useAndroidBackNavigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Flame,
  GripVertical,
  Hash,
  KeyRound,
  ListOrdered,
  Loader2,
  Lock,
  LockOpen,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Rss,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatDateDivider,
  formatLastSeen,
  formatTimeShort,
  getBotConfig,
  getBotHostLabel,
  getBotProviderLabel,
  getConversationDisplay,
  getRssFeedUrl,
  getRssHostLabel,
  isBotConversation,
  isRssConversation,
} from '../lib/appwriteConfig';
import {
  loadChatOrders,
  loadChatSortModes,
  saveChatOrders,
  saveChatSortModes,
  type ChatSortMode,
} from '../lib/productivity';
import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  DatabaseMeta,
  McpToolSummary,
  TransportMode,
  TypingState,
} from '../types/chat';
import { Avatar } from './Avatar';
import { MessageBubble } from './MessageBubble';
import { MessageComposer, type ComposerEntryKind, type ComposerMode, type WikiLinkOption } from './MessageComposer';

const EMPTY_ITEM_ORDER: string[] = [];

function toTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

interface ChatThreadProps {
  conversation: ChatConversation | null;
  parentConversation?: ChatConversation | null;
  childThreads?: ChatConversation[];
  threadCount?: number;
  threadsOpen?: boolean;
  threadMessageCounts?: Map<string, number>;
  threadUnreadCounts?: Map<string, number>;
  followedThreadIds?: Set<string>;
  currentUser: ChatUser;
  profilesMap: Map<string, ChatUser>;
  messages: ChatMessage[];
  typingUsers: TypingState[];
  highlightedMessageId: string | null;
  onBackMobile: () => void;
  onBackToParent?: () => void;
  onOpenNewChat: () => void;
  onToggleInfo: () => void;
  onToggleThreads: () => void;
  onOpenThread?: (threadId: string) => void;
  onToggleFollowThread?: (threadId: string) => void;
  onSendText: (
    text: string,
    replyTo?: ChatMessage,
    deleteAfterViewingOverride?: boolean,
    isContentBlock?: boolean
  ) => Promise<void>;
  onEditMessage: (messageId: string, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onReact: (messageId: string, emoji: string) => Promise<void>;
  onStar: (messageId: string) => Promise<void>;
  onUploadAndSend: (file: File, kind: 'image' | 'file' | 'audio', duration?: number, replyTo?: ChatMessage) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onNotify: (msg: string) => void;
  onOpenSnapProfile?: () => void;
  headerSnapStatus?: 'unopened' | 'replay' | 'sent' | null;
  onOpenSnapMessage?: (message: ChatMessage, isReplay: boolean) => void;
  onOpenSnapCamera?: () => void;
  deleteAfterViewing?: boolean;
  onToggleDeleteAfterViewing?: () => void;
  onSetDeleteAfterViewing?: (shouldDelete: boolean) => void;
  isRssSyncing?: boolean;
  onSyncRssFeed?: () => void;
  botThinking?: boolean;
  botHasKey?: boolean;
  mcpTools?: McpToolSummary[];
  onRefreshMcpTools?: () => void;
  onOpenBotSettings?: () => void;
  onPinMessage?: (message: ChatMessage) => Promise<void>;
  onVotePoll?: (messageId: string, optionId: string) => Promise<void>;
  onClosePoll?: (messageId: string) => Promise<void>;
  onOpenPollModal?: () => void;
  onOpenDatabaseModal?: () => void;
  onUpdateDatabase?: (messageId: string, database: DatabaseMeta) => Promise<void>;
  onToggleChecklist?: (messageId: string, nextText: string) => Promise<void>;
  onStartCall?: (callType: 'audio' | 'video') => void;
  callBusy?: boolean;
  onOpenPage?: (message: ChatMessage) => void;
  onOpenScheduleModal?: (draftText: string) => void;
  scheduledCountInChat?: number;
  onForwardMessage?: (message: ChatMessage) => void;
  wikiOpen?: boolean;
  onToggleWiki?: () => void;
  wikiResolvedTitles?: Set<string>;
  wikiResolvedIds?: Set<string>;
  backlinkCountsByMessageId?: Map<string, number>;
  wikiLinkOptions?: WikiLinkOption[];
  onOpenWikiLink?: (target: { title: string; id?: string }) => void;
  mode?: TransportMode;
}

export function ChatThread({
  conversation,
  parentConversation,
  childThreads = [],
  threadCount = 0,
  threadsOpen = false,
  threadMessageCounts,
  threadUnreadCounts,
  followedThreadIds,
  currentUser,
  profilesMap,
  messages,
  typingUsers,
  highlightedMessageId,
  onBackMobile,
  onBackToParent,
  onOpenNewChat,
  onToggleInfo,
  onToggleThreads,
  onOpenThread,
  onToggleFollowThread,
  onSendText,
  onEditMessage,
  onDeleteMessage,
  onReact,
  onStar,
  onUploadAndSend,
  onTypingChange,
  onPreviewImage,
  onJumpToMessage,
  onNotify,
  onOpenSnapProfile,
  headerSnapStatus: headerSnapStatusProp,
  onOpenSnapMessage,
  onOpenSnapCamera,
  deleteAfterViewing = true,
  onSetDeleteAfterViewing,
  isRssSyncing = false,
  onSyncRssFeed,
  botThinking = false,
  botHasKey = true,
  mcpTools = [],
  onRefreshMcpTools,
  onOpenBotSettings,
  onPinMessage,
  onVotePoll,
  onClosePoll,
  onOpenPollModal,
  onOpenDatabaseModal,
  onUpdateDatabase,
  onToggleChecklist,
  onStartCall,
  callBusy = false,
  onOpenPage,
  onOpenScheduleModal,
  scheduledCountInChat = 0,
  onForwardMessage,
  wikiOpen = false,
  onToggleWiki,
  wikiResolvedTitles,
  wikiResolvedIds,
  backlinkCountsByMessageId,
  wikiLinkOptions,
  onOpenWikiLink,
  mode = 'local',
}: ChatThreadProps) {
  const [subjectDraft, setSubjectDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [pinnedIndex, setPinnedIndex] = useState(0);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [composerMode, setComposerMode] = useState<ComposerMode>('default');
  const [entryKind, setEntryKind] = useState<ComposerEntryKind>('subject');
  const [sortModes, setSortModes] = useState<Record<string, ChatSortMode>>(() =>
    loadChatSortModes(mode, currentUser.id)
  );
  const [customOrders, setCustomOrders] = useState<Record<string, string[]>>(() =>
    loadChatOrders(mode, currentUser.id)
  );
  const [reorderUnlocked, setReorderUnlocked] = useState(false);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCanceledRef = useRef(false);
  const recordStartRef = useRef(0);
  const lastConvIdRef = useRef<string | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useRegisterBackHandler(
    'chat-emoji-picker',
    emojiOpen,
    () => setEmojiOpen(false),
    BACK_PRIORITY.PICKER
  );
  useRegisterBackHandler(
    'chat-search-bar',
    searchOpen,
    () => {
      setSearchOpen(false);
      setSearchQuery('');
    },
    BACK_PRIORITY.SEARCH
  );

  // Sync saved per-conversation sort modes & custom orders when account or transport changes
  useEffect(() => {
    setSortModes(loadChatSortModes(mode, currentUser.id));
    setCustomOrders(loadChatOrders(mode, currentUser.id));
  }, [mode, currentUser.id]);

  const convId = conversation?.id || '';
  const activeSortMode: ChatSortMode = convId ? sortModes[convId] || 'timestamp' : 'timestamp';
  const activeOrderList = convId ? customOrders[convId] || EMPTY_ITEM_ORDER : EMPTY_ITEM_ORDER;
  const hasCustomOrder = activeOrderList.length > 0;
  const isCustomSortActive = activeSortMode === 'arranged';
  const isDragActive = isCustomSortActive && reorderUnlocked;

  // Clear local draft/reply/edit/reorder state when switching conversations
  useEffect(() => {
    if (conversation?.id !== lastConvIdRef.current) {
      lastConvIdRef.current = conversation?.id || null;
      setSubjectDraft('');
      setContentDraft('');
      setEntryKind('subject');
      setReplyTo(null);
      setEditingMsg(null);
      setSearchOpen(false);
      setSearchQuery('');
      setPinnedIndex(0);
      setEmojiOpen(false);
      setComposerMode('default');
      setReorderUnlocked(false);
      setDraggingItemId(null);
      setDragOverItemId(null);
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }, [conversation?.id]);

  // Auto-scroll when new messages arrive and user is near bottom (timestamp view only)
  useEffect(() => {
    if (isCustomSortActive || isDragActive) return;
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isCustomSortActive, isDragActive]);

  // Auto-grow textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(120, ta.scrollHeight)}px`;
  }, [subjectDraft, contentDraft, entryKind, conversation?.id]);

  // Clean up media recorder on unmount
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !m.deleted && m.text.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  const pinnedMessages = useMemo(() => {
    return messages
      .filter((m) => !m.deleted && Boolean(m.pinned))
      .sort((a, b) => (b.pinnedAt || b.createdAt).localeCompare(a.pinnedAt || a.createdAt));
  }, [messages]);

  const activePinned =
    pinnedMessages.length > 0 ? pinnedMessages[pinnedIndex % pinnedMessages.length] : null;

  const timelineItems = useMemo(() => {
    type Item =
      | { kind: 'message'; id: string; createdAt: string; msg: ChatMessage }
      | { kind: 'thread'; id: string; createdAt: string; thread: ChatConversation };
    const items: Item[] = messages.map((msg) => ({
      kind: 'message',
      id: `m-${msg.id}`,
      createdAt: msg.createdAt,
      msg,
    }));
    if (!parentConversation && childThreads.length > 0) {
      for (const thread of childThreads) {
        items.push({
          kind: 'thread',
          id: `t-${thread.id}`,
          createdAt: thread.createdAt,
          thread,
        });
      }
    }
    const compareChronological = (a: Item, b: Item) => {
      const diff = toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    };
    if (isCustomSortActive && activeOrderList.length > 0) {
      const orderIndex = new Map<string, number>();
      activeOrderList.forEach((id, idx) => orderIndex.set(id, idx));
      return items.sort((a, b) => {
        const ai = orderIndex.get(a.id);
        const bi = orderIndex.get(b.id);
        if (ai !== undefined && bi !== undefined) return ai - bi;
        if (ai !== undefined) return -1;
        if (bi !== undefined) return 1;
        return compareChronological(a, b);
      });
    }
    return items.sort(compareChronological);
  }, [messages, parentConversation, childThreads, isCustomSortActive, activeOrderList]);

  const handleChangeSortMode = (nextMode: ChatSortMode) => {
    if (!convId) return;
    setSortModes((prev) => {
      const next = { ...prev, [convId]: nextMode };
      saveChatSortModes(mode, currentUser.id, next);
      return next;
    });
    if (nextMode === 'timestamp') {
      setReorderUnlocked(false);
      setDraggingItemId(null);
      setDragOverItemId(null);
    }
  };

  const persistItemOrder = (nextIds: string[]) => {
    if (!convId) return;
    setCustomOrders((prev) => {
      const next = { ...prev, [convId]: nextIds };
      saveChatOrders(mode, currentUser.id, next);
      return next;
    });
  };

  const handleResetOrder = () => {
    if (!convId) return;
    setCustomOrders((prev) => {
      if (!(convId in prev)) return prev;
      const next = { ...prev };
      delete next[convId];
      saveChatOrders(mode, currentUser.id, next);
      return next;
    });
    setSortModes((prev) => {
      const next: Record<string, ChatSortMode> = { ...prev, [convId]: 'timestamp' };
      saveChatSortModes(mode, currentUser.id, next);
      return next;
    });
    setReorderUnlocked(false);
    setDraggingItemId(null);
    setDragOverItemId(null);
    onNotify('Restored chronological timestamp order');
  };

  const moveTimelineItem = (fromId: string, toId: string) => {
    if (!convId || fromId === toId) return;
    const ids = timelineItems.map((it) => it.id);
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    persistItemOrder(ids);
  };

  const nudgeTimelineItem = (itemId: string, delta: -1 | 1) => {
    if (!convId) return;
    const ids = timelineItems.map((it) => it.id);
    const idx = ids.indexOf(itemId);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(targetIdx, 0, moved);
    persistItemOrder(ids);
  };

  const latestActiveThread = useMemo(() => {
    if (parentConversation || childThreads.length === 0) return null;
    return [...childThreads].sort((a, b) =>
      (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt)
    )[0];
  }, [parentConversation, childThreads]);

  const totalThreadUnread = useMemo(() => {
    if (parentConversation || !threadUnreadCounts) return 0;
    let sum = 0;
    for (const t of childThreads) {
      sum += threadUnreadCounts.get(t.id) || 0;
    }
    return sum;
  }, [parentConversation, childThreads, threadUnreadCounts]);

  const jumpToSearchHit = (idx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = (idx + searchMatches.length) % searchMatches.length;
    setSearchIndex(wrapped);
    onJumpToMessage(searchMatches[wrapped].id);
  };

  if (!conversation) {
    return (
      <main className="flex-1 hidden md:flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-8 text-center">
        <div className="max-w-sm space-y-5">
          <div className="h-14 w-14 mx-auto rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/15 dark:border-[var(--accent-primary)]/20 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center">
            <MessageSquare className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              Select a conversation
            </h2>
            <p className="text-[13.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
              Choose a thread from the sidebar or start a new direct message, group chat, or RSS feed bot.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold transition-all active:scale-[0.98]"
          >
            New conversation
          </button>
        </div>
      </main>
    );
  }

  const display = getConversationDisplay(conversation, currentUser.id, profilesMap);
  const isThread = Boolean(parentConversation);
  const parentDisplay = parentConversation
    ? getConversationDisplay(parentConversation, currentUser.id, profilesMap)
    : null;
  const otherParticipantCount = conversation.participantIds.filter((id) => id !== currentUser.id).length;
  const headerSnapStatus =
    headerSnapStatusProp !== undefined
      ? headerSnapStatusProp
      : (() => {
          let status: 'unopened' | 'replay' | 'sent' | null = null;
          for (const m of messages) {
            if (m.deleted) continue;
            const snap = m.attachment?.snap;
            if (!snap?.isSnap || !m.attachment?.url) continue;
            if (m.senderId === currentUser.id) {
              if (!status) status = 'sent';
              continue;
            }
            const views = snap.views[currentUser.id] || 0;
            const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
            if (views === 0) return 'unopened';
            if (views === 1 && !replayed) status = 'replay';
          }
          return status;
        })();

  const isRss = isRssConversation(conversation);
  const rssFeedUrl = isRss ? getRssFeedUrl(conversation) : '';
  const isBot = isBotConversation(conversation);
  const botConfig = isBot ? getBotConfig(conversation) : null;
  const isEphemeralActive =
    !isRss &&
    !isBot &&
    (composerMode === 'ephemeral'
      ? true
      : composerMode === 'keep'
      ? false
      : deleteAfterViewing);
  const handleComposerModeChange = (next: ComposerMode) => {
    setComposerMode(next);
    if (next === 'keep') {
      onSetDeleteAfterViewing?.(false);
    } else if (next === 'ephemeral') {
      onSetDeleteAfterViewing?.(true);
    }
  };
  const isContentMode = entryKind === 'content' && !isBot && !isRss;
  const activeDraft = isContentMode ? contentDraft : subjectDraft;
  const attachedSubject = isContentMode && !editingMsg ? subjectDraft.trim() : '';
  const attachedContent = !isContentMode && !isBot && !isRss && !editingMsg ? contentDraft.trim() : '';
  const attachedPreview = attachedSubject || attachedContent;
  const setActiveDraft = (value: string) => {
    if (isContentMode) {
      setContentDraft(value);
    } else {
      setSubjectDraft(value);
    }
  };
  const combineSubjectAndContent = (subject: string, content: string) => {
    const trimmedSubject = subject.trim();
    const trimmedContent = content.trim();
    if (!trimmedSubject) return trimmedContent;
    if (!trimmedContent) return trimmedSubject;
    const heading = /^#{1,6}\s/.test(trimmedSubject) ? trimmedSubject : `# ${trimmedSubject}`;
    return `${heading}\n\n${trimmedContent}`;
  };
  let presenceLine = '';
  if (botThinking) {
    presenceLine = `${botConfig?.botName || 'Bot'} is thinking...`;
  } else if (typingUsers.length > 0) {
    presenceLine =
      conversation.type === 'group'
        ? `${typingUsers.map((t) => t.userName).join(', ')} typing...`
        : 'typing...';
  } else if (isBot && botConfig) {
    const detail =
      botConfig.provider === 'mcp'
        ? getBotHostLabel(botConfig.endpoint)
        : botConfig.model || 'default';
    presenceLine = `${getBotProviderLabel(botConfig.provider)} · ${detail}`;
  } else if (isRss) {
    presenceLine = `RSS Bot · ${getRssHostLabel(rssFeedUrl)}`;
  } else if (isThread && parentDisplay) {
    presenceLine = `Thread in ${parentDisplay.title}`;
  } else if (conversation.type === 'group') {
    presenceLine = `${conversation.participantIds.length} members`;
  } else if (display.peer?.id === currentUser.id) {
    presenceLine = 'Message yourself';
  } else if (display.peer?.isOnline) {
    presenceLine = 'Online';
  } else {
    presenceLine = formatLastSeen(display.peer?.lastSeen);
  }

  const triggerTyping = () => {
    onTypingChange(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTypingChange(false), 2400);
  };

  const handleSubmit = async () => {
    onTypingChange(false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    if (editingMsg) {
      const trimmed = activeDraft.trim();
      if (!trimmed) return;
      const targetId = editingMsg.id;
      setActiveDraft('');
      setEditingMsg(null);
      await onEditMessage(targetId, trimmed);
      return;
    }

    const r = replyTo;
    const deleteOverride =
      composerMode === 'keep' ? false : composerMode === 'ephemeral' ? true : undefined;

    const trimmedContent = contentDraft.trim();
    const trimmedSubject = subjectDraft.trim();
    if (!trimmedContent && !trimmedSubject) return;
    setContentDraft('');
    setSubjectDraft('');
    setReplyTo(null);
    if (trimmedContent) {
      const payload = combineSubjectAndContent(trimmedSubject, trimmedContent);
      await onSendText(payload, r || undefined, deleteOverride, true);
    } else {
      await onSendText(trimmedSubject, r || undefined, deleteOverride, false);
    }

    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit().catch(() => {});
    } else if (e.key === 'Escape') {
      setReplyTo(null);
      setEditingMsg(null);
      setActiveDraft('');
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify('Files must be smaller than 10 MB.');
      return;
    }
    const kind = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('audio/')
      ? 'audio'
      : 'file';
    setUploading(true);
    try {
      const r = replyTo;
      setReplyTo(null);
      await onUploadAndSend(file, kind, undefined, r || undefined);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordCanceledRef.current = false;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        const canceled = recordCanceledRef.current;
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        setRecording(false);
        setRecordSeconds(0);
        if (canceled || recordChunksRef.current.length === 0) return;
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const ext = (recorder.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: blob.type || 'audio/webm',
        });
        setUploading(true);
        try {
          await onUploadAndSend(file, 'audio', duration);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Failed to send voice note.');
        } finally {
          setUploading(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      onNotify('Microphone permission denied.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    recordCanceledRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (threadsOpen || e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, select, button, pre, code, [contenteditable="true"], .overflow-x-auto'
      )
    ) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || threadsOpen || e.changedTouches.length !== 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;
    const isRightward = dx >= 65 || (dx >= 45 && dt < 280);
    if (isRightward && dx > Math.abs(dy) * 1.5 && dt < 700) {
      onToggleThreads();
    }
  };

  return (
    <main
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative flex-1 h-full flex flex-col min-w-0 overflow-hidden bg-[var(--bg-canvas)] font-['Roboto',system-ui,-apple-system,sans-serif]"
    >
      {/* Full-height ephemeral midnight-red ambient backdrop so the transparent header blends seamlessly */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-0 ephemeral-midnight-red transition-opacity duration-500 ${
          isEphemeralActive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Thread Header */}
      <header className="relative z-10 pt-safe min-h-[60px] px-3 sm:px-4 flex items-center justify-between gap-2 bg-transparent border-b border-transparent shrink-0">
        {/* Left: Back (mobile/thread) + Slate pill (#323941) + standalone Follow circle */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isThread && onBackToParent ? (
            <button
              type="button"
              onClick={onBackToParent}
              className="h-9 w-9 rounded-full bg-black/[0.07] hover:bg-black/[0.11] text-[#0f0f0f] dark:bg-[#262626] dark:hover:bg-[#303030] dark:text-white flex items-center justify-center shrink-0 transition-colors active:scale-95"
              title={`Back to ${parentDisplay?.title || 'chat'}`}
              aria-label="Back to parent conversation"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden h-9 w-9 rounded-full bg-black/[0.07] hover:bg-black/[0.11] text-[#0f0f0f] dark:bg-[#262626] dark:hover:bg-[#303030] dark:text-white flex items-center justify-center shrink-0 transition-colors active:scale-95"
              aria-label="Back to chats"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
            </button>
          )}

          {/* Standalone Profile Photo / Conversation Icon Circle */}
          {isThread ? (
            <button
              type="button"
              onClick={onToggleInfo}
              className="h-9 w-9 rounded-full bg-[#e8f0fe] hover:bg-[#dbe7fd] dark:bg-[#323941] dark:hover:bg-[#3a424c] text-[#2b5fb8] dark:text-[#5C8CE6] flex items-center justify-center shrink-0 transition-colors active:scale-95"
              aria-label="Thread details"
            >
              <Hash className="h-4 w-4" strokeWidth={2} />
            </button>
          ) : isBot ? (
            <button
              type="button"
              onClick={() => (onOpenBotSettings ? onOpenBotSettings() : onToggleInfo())}
              className="h-9 w-9 rounded-full bg-[#e8f0fe] hover:bg-[#dbe7fd] dark:bg-[#323941] dark:hover:bg-[#3a424c] text-[#2b5fb8] dark:text-[#5C8CE6] flex items-center justify-center shrink-0 transition-colors active:scale-95"
              aria-label="Configure AI bot"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.9} />
            </button>
          ) : isRss ? (
            <button
              type="button"
              onClick={() => (onSyncRssFeed ? onSyncRssFeed() : onToggleInfo())}
              disabled={isRssSyncing}
              className="h-9 w-9 rounded-full bg-[#e8f0fe] hover:bg-[#dbe7fd] dark:bg-[#323941] dark:hover:bg-[#3a424c] text-[#2b5fb8] dark:text-[#5C8CE6] flex items-center justify-center shrink-0 transition-colors active:scale-95 disabled:opacity-60"
              title="Fetch latest RSS articles"
              aria-label="Refresh RSS feed"
            >
              {isRssSyncing ? (
                <RefreshCw className="h-4 w-4 animate-spin" strokeWidth={2} />
              ) : (
                <Rss className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenSnapProfile ? onOpenSnapProfile() : onToggleInfo())}
              title={
                headerSnapStatus === 'unopened'
                  ? 'New Snap — tap to view'
                  : headerSnapStatus === 'replay'
                  ? 'Tap to replay Snap (1 left)'
                  : headerSnapStatus === 'sent'
                  ? 'Snap sent — tap to view'
                  : 'Tap to send a Snap'
              }
              aria-label={
                headerSnapStatus === 'unopened'
                  ? 'Open new Snap'
                  : headerSnapStatus === 'replay'
                  ? 'Replay Snap'
                  : headerSnapStatus === 'sent'
                  ? 'View sent Snap'
                  : 'Open Snap camera'
              }
              className={`relative rounded-full p-[2px] shrink-0 transition-transform active:scale-95 ${
                headerSnapStatus === 'unopened'
                  ? 'bg-gradient-to-tr from-[#00F2FE] via-rose-500 to-amber-400'
                  : headerSnapStatus === 'replay'
                  ? 'ring-2 ring-dashed ring-rose-400/90'
                  : headerSnapStatus === 'sent'
                  ? 'bg-gradient-to-tr from-[#5C8CE6] to-[#10B981]'
                  : 'hover:ring-2 hover:ring-[#5C8CE6]/50'
              }`}
            >
              <Avatar
                name={display.title}
                seed={conversation.type === 'group' ? conversation.id : display.peer?.id || conversation.id}
                src={display.avatarUrl}
                size="sm"
                isGroup={conversation.type === 'group'}
                isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
              />
              {headerSnapStatus && (
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-[1.5px] border-[var(--bg-canvas)] ${
                    headerSnapStatus === 'unopened'
                      ? 'bg-rose-500'
                      : headerSnapStatus === 'replay'
                      ? 'bg-rose-400'
                      : 'bg-[#00F2FE]'
                  }`}
                />
              )}
            </button>
          )}

          {/* Separate Pill-shaped dark slate name button (#323941) with light blue text (#5C8CE6) */}
          <button
            type="button"
            onClick={
              isBot && !botHasKey && botConfig?.provider !== 'mcp' && onOpenBotSettings
                ? onOpenBotSettings
                : onToggleInfo
            }
            className="h-9 max-w-full min-w-0 rounded-full bg-[#e8f0fe] hover:bg-[#dbe7fd] dark:bg-[#323941] dark:hover:bg-[#3a424c] px-3.5 inline-flex items-center gap-1.5 transition-colors active:scale-[0.98]"
            title={`${display.title}${presenceLine ? ` · ${presenceLine}` : ''}`}
          >
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-[#2b5fb8] dark:text-[#5C8CE6] truncate leading-none">
              {isBot && !botHasKey && botConfig?.provider !== 'mcp'
                ? 'Add Key'
                : isRss && isRssSyncing
                ? 'Syncing...'
                : display.title}
            </span>
            {(botThinking || typingUsers.length > 0) && (
              <span className="hidden sm:inline text-[11px] font-medium text-[#059669] dark:text-[#10B981] shrink-0 leading-none">
                {botThinking ? 'thinking…' : 'typing…'}
              </span>
            )}
          </button>

        </div>

        {/* Right: Search + Temporary chat capsule & Follow + Staggered menu capsule */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="h-9 rounded-full bg-black/[0.07] dark:bg-[#262626] p-0.5 inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQuery('');
              }}
              className={`h-8 w-8 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                searchOpen
                  ? 'bg-[#dbe7fd] text-[#2b5fb8] dark:bg-[#323941] dark:text-[#5C8CE6]'
                  : 'text-[#0f0f0f] hover:bg-black/[0.07] dark:text-white dark:hover:bg-white/[0.08]'
              }`}
              title="Search in conversation"
              aria-label="Search in conversation"
            >
              <Search className="h-[16px] w-[16px]" strokeWidth={1.85} />
            </button>

            {!isRss && !isBot && (
              <>
                <span
                  className="h-4 w-px bg-black/[0.1] dark:bg-white/[0.12] shrink-0"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => {
                    handleComposerModeChange(isEphemeralActive ? 'keep' : 'ephemeral');
                  }}
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                    isEphemeralActive
                      ? 'bg-[#dbe7fd] text-[#2b5fb8] dark:bg-[#323941] dark:text-[#5C8CE6]'
                      : 'text-[#0f0f0f] hover:bg-black/[0.07] dark:text-white dark:hover:bg-white/[0.08]'
                  }`}
                  title={
                    isEphemeralActive
                      ? 'Temporary chat is ON — tap to keep messages'
                      : 'Temporary chat is OFF — tap to delete after viewing'
                  }
                  aria-label={isEphemeralActive ? 'Turn off temporary chat' : 'Turn on temporary chat'}
                  aria-pressed={isEphemeralActive}
                >
                  <svg className="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 3.25C16.83 3.25 20.75 7.17 20.75 12C20.75 16.83 16.83 20.75 12 20.75C10.42 20.75 8.94 20.33 7.66 19.6L3.6 20.4L4.4 16.34C3.67 15.06 3.25 13.58 3.25 12C3.25 7.17 7.17 3.25 12 3.25Z"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="2.75 2.75"
                    />
                  </svg>
                </button>
              </>
            )}

            {onToggleWiki && (
              <>
                <span
                  className="h-4 w-px bg-black/[0.1] dark:bg-white/[0.12] shrink-0"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={onToggleWiki}
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                    wikiOpen
                      ? 'bg-[#dbe7fd] text-[#2b5fb8] dark:bg-[#323941] dark:text-[#5C8CE6]'
                      : 'text-[#0f0f0f] hover:bg-black/[0.07] dark:text-white dark:hover:bg-white/[0.08]'
                  }`}
                  title="Wiki tree"
                  aria-label="Toggle wiki tree"
                  aria-pressed={wikiOpen}
                >
                  <BookOpen className="h-[16px] w-[16px]" strokeWidth={1.85} />
                </button>
              </>
            )}
          </div>

          <div className="h-9 rounded-full bg-black/[0.07] dark:bg-[#262626] p-0.5 inline-flex items-center gap-0.5">
            {onToggleFollowThread && (() => {
              const isFollowed = Boolean(followedThreadIds?.has(conversation.id));
              const targetLabel = isRss
                ? 'RSS feed'
                : isThread
                ? 'thread'
                : conversation.type === 'group'
                ? 'group'
                : 'chat';
              return (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFollowThread(conversation.id);
                    }}
                    className={`h-8 w-8 rounded-full inline-flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                      isFollowed
                        ? 'bg-[#059669]/15 dark:bg-[#10B981]/20 text-[#059669] dark:text-[#10B981]'
                        : 'text-[#0f0f0f] hover:bg-black/[0.07] dark:text-white dark:hover:bg-white/[0.08]'
                    }`}
                    title={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
                    aria-label={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
                  >
                    {isFollowed ? (
                      <Check className="h-[16px] w-[16px]" strokeWidth={2.2} />
                    ) : (
                      <Plus className="h-[17px] w-[17px]" strokeWidth={1.95} />
                    )}
                  </button>
                  <span
                    className="h-4 w-px bg-black/[0.1] dark:bg-white/[0.12] shrink-0"
                    aria-hidden="true"
                  />
                </>
              );
            })()}

            <button
              type="button"
              onClick={onToggleThreads}
              className={`relative h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                threadsOpen
                  ? 'bg-[#dbe7fd] text-[#2b5fb8] dark:bg-[#323941] dark:text-[#5C8CE6]'
                  : 'text-[#0f0f0f] hover:bg-black/[0.07] dark:text-white dark:hover:bg-white/[0.08]'
              }`}
              title="Threads"
              aria-label="Open threads"
            >
              <svg className="h-[17px] w-[17px]" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3.5 7.25H16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M3.5 12.75H11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              {threadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#5C8CE6] text-[#0f0f0f] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {threadCount > 99 ? '99+' : threadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Pinned Messages Banner */}
      {activePinned && (
        <div className="relative z-10 px-3 sm:px-4 py-1.5 bg-[var(--bg-canvas)]/80 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onJumpToMessage(activePinned.id);
              if (pinnedMessages.length > 1) {
                setPinnedIndex((i) => (i + 1) % pinnedMessages.length);
              }
            }}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity"
          >
            <span className="h-6 w-6 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Pin className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">
                <span>Pinned message</span>
                {pinnedMessages.length > 1 && (
                  <span className="font-mono tabular-nums font-normal text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    {(pinnedIndex % pinnedMessages.length) + 1} / {pinnedMessages.length}
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-primary)] truncate">
                {activePinned.attachment?.poll?.isPoll
                  ? `Poll: ${activePinned.attachment.poll.question}`
                  : activePinned.attachment?.database?.isDatabase
                  ? `Database: ${activePinned.attachment.database.title}`
                  : activePinned.text ||
                    activePinned.attachment?.name ||
                    (activePinned.type === 'audio' ? 'Voice message' : 'Attachment')}
              </div>
            </div>
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            {pinnedMessages.length > 1 && (
              <button
                type="button"
                onClick={() => setPinnedIndex((i) => (i + 1) % pinnedMessages.length)}
                className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                title="Next pinned message"
                aria-label="Next pinned message"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            {onPinMessage && (
              <button
                type="button"
                onClick={() => {
                  onPinMessage(activePinned).catch(() => {});
                }}
                className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                title="Unpin message"
                aria-label="Unpin message"
              >
                <PinOff className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Threads Status Strip inside main conversation */}
      {!isThread && latestActiveThread && (
        <div className="relative z-10 px-3 sm:px-4 py-2 bg-[var(--bg-canvas)]/80 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleThreads}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity"
          >
            <span className="h-6 w-6 rounded-md bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Hash className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] shrink-0">
                {childThreads.length} active {childThreads.length === 1 ? 'thread' : 'threads'}
              </span>
              <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate hidden sm:inline">
                · Latest: {latestActiveThread.title || 'Untitled thread'}
              </span>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {totalThreadUnread > 0 && (
              <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {totalThreadUnread > 99 ? '99+' : totalThreadUnread} new
              </span>
            )}
            {onToggleFollowThread && (() => {
              const latestFollowed = Boolean(followedThreadIds?.has(latestActiveThread.id));
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFollowThread(latestActiveThread.id);
                  }}
                  className={`h-6 w-6 rounded-md inline-flex items-center justify-center transition-colors ${
                    latestFollowed
                      ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-90'
                  }`}
                  title={latestFollowed ? 'Unfollow latest thread' : 'Follow latest thread'}
                  aria-label={latestFollowed ? 'Unfollow latest thread' : 'Follow latest thread'}
                >
                  {latestFollowed ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  ) : (
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                </button>
              );
            })()}
            <button
              type="button"
              onClick={onToggleThreads}
              className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] inline-flex items-center gap-0.5 hover:opacity-80"
            >
              View
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* In-Chat Search Bar */}
      {searchOpen && (
        <div className="relative z-10 panel-enter px-4 py-2 bg-[var(--bg-canvas)]/80 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.08] flex items-center gap-2 shrink-0">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jumpToSearchHit(searchIndex + 1);
              if (e.key === 'Escape') {
                setSearchOpen(false);
                setSearchQuery('');
              }
            }}
            placeholder="Search messages in this chat"
            className="flex-1 text-sm bg-transparent text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none"
          />
          {searchQuery && (
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0">
              {searchMatches.length === 0 ? '0 results' : `${searchIndex + 1} / ${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex - 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            aria-label="Previous match"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex + 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            aria-label="Next match"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="h-7 w-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Conversation Sort & Arrange Bar */}
      {(timelineItems.length > 0 || hasCustomOrder || isCustomSortActive) && (
        <div className="relative z-10 px-3 sm:px-4 py-1.5 bg-[var(--bg-canvas)]/80 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.08] space-y-1.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-black/[0.04] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => handleChangeSortMode('timestamp')}
                aria-pressed={!isCustomSortActive}
                className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap ${
                  !isCustomSortActive
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Sort items chronologically by timestamp"
              >
                <Clock className="h-3 w-3" strokeWidth={1.9} />
                <span>Timestamp</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeSortMode('arranged')}
                aria-pressed={isCustomSortActive}
                className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap ${
                  isCustomSortActive
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Use your custom arrangement for this conversation"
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
                  title="Reset arrangement to timestamp order"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!isCustomSortActive) {
                    handleChangeSortMode('arranged');
                    setReorderUnlocked(true);
                  } else {
                    setReorderUnlocked((v) => !v);
                  }
                  setDraggingItemId(null);
                  setDragOverItemId(null);
                }}
                aria-pressed={isDragActive}
                title={
                  isDragActive
                    ? 'Lock arrangement'
                    : 'Unlock to arrange items in this conversation'
                }
                aria-label={isDragActive ? 'Lock arrangement' : 'Unlock to arrange items'}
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
                Drag or use arrows to arrange items in this conversation
              </span>
              <span className="text-[10px] text-[var(--text-secondary)] shrink-0">Saved</span>
            </div>
          )}
        </div>
      )}

      {/* Messages Canvas */}
      <div className="relative z-10 flex-1 min-h-0 overflow-hidden bg-transparent">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 260);
          }}
          className={`relative z-10 h-full overflow-y-auto relay-scroll pt-1 pb-24 md:pb-44 flex flex-col ${
            isEphemeralActive ? 'ephemeral-canvas bg-transparent' : 'bg-transparent'
          }`}
        >
          {timelineItems.length === 0 ? (
            <div className="m-auto px-6 py-10 text-center space-y-2">
              <div className="inline-block px-4 py-2.5 rounded-xl bg-black/[0.04] dark:bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                No messages yet. Say hello to start the conversation.
              </div>
              {isEphemeralActive && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  <Flame className="h-3 w-3 text-rose-500/80" />
                  <span>Text messages disappear after viewing and leaving this chat</span>
                </div>
              )}
            </div>
          ) : (
            timelineItems.map((item, idx) => {
              const prev = idx > 0 ? timelineItems[idx - 1] : null;
              const itemDateKey = new Date(item.createdAt).toDateString();
              const prevDateKey = prev ? new Date(prev.createdAt).toDateString() : '';
              const showDate = !isCustomSortActive && itemDateKey !== prevDateKey;
              const isDragging = isDragActive && draggingItemId === item.id;
              const isDragTarget =
                isDragActive && dragOverItemId === item.id && draggingItemId !== item.id;
              const isFirst = idx === 0;
              const isLast = idx === timelineItems.length - 1;

              const dragHandlers = isDragActive
                ? {
                    draggable: true,
                    onDragStart: (e: DragEvent<HTMLDivElement>) => {
                      setDraggingItemId(item.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', item.id);
                    },
                    onDragOver: (e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverItemId !== item.id) {
                        setDragOverItemId(item.id);
                      }
                    },
                    onDragLeave: () => {
                      if (dragOverItemId === item.id) {
                        setDragOverItemId(null);
                      }
                    },
                    onDrop: (e: DragEvent<HTMLDivElement>) => {
                      e.preventDefault();
                      const sourceId = draggingItemId || e.dataTransfer.getData('text/plain');
                      if (sourceId && sourceId !== item.id) {
                        moveTimelineItem(sourceId, item.id);
                      }
                      setDraggingItemId(null);
                      setDragOverItemId(null);
                    },
                    onDragEnd: () => {
                      setDraggingItemId(null);
                      setDragOverItemId(null);
                    },
                  }
                : {};

              const wrapWithReorderRow = (label: string, content: ReactNode) => {
                if (!isDragActive) return content;
                return (
                  <div className="flex items-center gap-2 px-2 sm:px-3">
                    <span
                      className="text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                      aria-hidden="true"
                      title="Drag to reorder"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <div className="flex-1 min-w-0 pointer-events-none select-none">{content}</div>
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        draggable={false}
                        disabled={isFirst}
                        onClick={(e) => {
                          e.stopPropagation();
                          nudgeTimelineItem(item.id, -1);
                        }}
                        className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        title="Move up"
                        aria-label={`Move ${label} up`}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        draggable={false}
                        disabled={isLast}
                        onClick={(e) => {
                          e.stopPropagation();
                          nudgeTimelineItem(item.id, 1);
                        }}
                        className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        title="Move down"
                        aria-label={`Move ${label} down`}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              };

              if (item.kind === 'thread') {
                const thread = item.thread;
                const creator = profilesMap.get(thread.createdBy);
                const creatorLabel =
                  thread.createdBy === currentUser.id ? 'You' : creator?.name || 'Someone';
                const tCount = threadMessageCounts?.get(thread.id) || 0;
                const tUnread = threadUnreadCounts?.get(thread.id) || 0;
                const isFollowed = Boolean(followedThreadIds?.has(thread.id));

                return (
                  <div
                    key={item.id}
                    {...dragHandlers}
                    className={`transition-all ${isDragActive ? 'cursor-grab active:cursor-grabbing select-none' : ''} ${
                      isDragging ? 'opacity-45' : ''
                    } ${
                      isDragTarget
                        ? 'ring-2 ring-[var(--accent-primary)]/60 ring-inset bg-[var(--accent-soft)]/30'
                        : ''
                    }`}
                  >
                    {showDate && (
                      <div className="flex justify-center py-2.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                        <span className="text-[11.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                          {formatDateDivider(item.createdAt)}
                        </span>
                      </div>
                    )}
                    {wrapWithReorderRow(
                      `Thread ${thread.title || 'Untitled'}`,
                      <div className="px-4 sm:px-6 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex justify-center">
                        <div className="w-full max-w-[440px] rounded-xl bg-[var(--bg-surface)] dark:bg-[#1A1A1A] border border-black/[0.07] dark:border-white/[0.08] hover:border-[var(--accent-primary)]/45 dark:hover:border-[#3EA6FF]/45 px-3.5 py-2.5 transition-colors">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] shrink-0" />
                              <span className="truncate">
                                <strong className="font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                                  {creatorLabel}
                                </strong>{' '}
                                started a thread
                              </span>
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {formatTimeShort(thread.createdAt)}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => (onOpenThread ? onOpenThread(thread.id) : onToggleThreads())}
                              className="flex-1 min-w-0 flex items-center gap-2.5 text-left group"
                            >
                              <div className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                                <Hash className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                                  {thread.title || 'Untitled thread'}
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                                  {tCount > 0
                                    ? `${tCount} ${tCount === 1 ? 'message' : 'messages'} · ${thread.lastMessageText}`
                                    : thread.description || 'Open thread to join the conversation'}
                                </div>
                              </div>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {tUnread > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                                  {tUnread > 99 ? '99+' : tUnread}
                                </span>
                              )}
                              {onToggleFollowThread && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleFollowThread(thread.id);
                                  }}
                                  className={`h-7 w-7 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
                                    isFollowed
                                      ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90'
                                      : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-90'
                                  }`}
                                  title={isFollowed ? 'Unfollow thread' : 'Follow thread'}
                                  aria-label={isFollowed ? 'Unfollow thread' : 'Follow thread'}
                                >
                                  {isFollowed ? (
                                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                  ) : (
                                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => (onOpenThread ? onOpenThread(thread.id) : onToggleThreads())}
                                className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)] dark:hover:text-[var(--accent-primary)] transition-colors"
                                aria-label="Open thread"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              const msg = item.msg;
              const prevMsg = prev && prev.kind === 'message' ? prev.msg : null;
              const isOwn = msg.senderId === currentUser.id;
              const senderProfile = profilesMap.get(msg.senderId);
              const pinnedByProfile = msg.pinnedBy ? profilesMap.get(msg.pinnedBy) : undefined;
              const pinnedByName = msg.pinnedBy
                ? msg.pinnedBy === currentUser.id
                  ? currentUser.name
                  : pinnedByProfile?.name || msg.senderName
                : undefined;
              const heartIds = msg.reactions['❤️'] || [];
              const firstHeartUserId = heartIds[0];
              const heartProfile = firstHeartUserId
                ? firstHeartUserId === currentUser.id
                  ? currentUser
                  : profilesMap.get(firstHeartUserId)
                : undefined;
              const sameSenderAsPrev =
                !isCustomSortActive &&
                !showDate &&
                prevMsg !== null &&
                prevMsg.senderId === msg.senderId &&
                new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() < 5 * 60 * 1000;
              const itemLabel = msg.attachment?.database?.isDatabase
                ? `Database ${msg.attachment.database.title || 'Untitled'}`
                : msg.attachment?.poll?.isPoll
                ? `Poll ${msg.attachment.poll.question || 'Untitled'}`
                : msg.attachment?.notionBlock?.isContent
                ? 'content block'
                : msg.type === 'audio'
                ? 'voice message'
                : msg.type === 'image'
                ? 'image'
                : msg.type === 'file'
                ? msg.attachment?.name || 'file'
                : 'message';

              return (
                <div
                  key={item.id}
                  {...dragHandlers}
                  className={`transition-all ${isDragActive ? 'cursor-grab active:cursor-grabbing select-none' : ''} ${
                    isDragging ? 'opacity-45' : ''
                  } ${
                    isDragTarget
                      ? 'ring-2 ring-[var(--accent-primary)]/60 ring-inset bg-[var(--accent-soft)]/30'
                      : ''
                  }`}
                >
                  {showDate && (
                    <div className="flex justify-center py-2.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        {formatDateDivider(msg.createdAt)}
                      </span>
                    </div>
                  )}
                  {wrapWithReorderRow(
                    itemLabel,
                    <MessageBubble
                      message={msg}
                      isOwn={isOwn}
                      isGroup={conversation.type === 'group'}
                      showSenderName={!sameSenderAsPrev}
                      showTail={!sameSenderAsPrev}
                      currentUserId={currentUser.id}
                      senderAvatarUrl={isOwn ? currentUser.avatarUrl : senderProfile?.avatarUrl}
                      senderIsOnline={Boolean(!isOwn && senderProfile?.isOnline)}
                      pinnedByName={pinnedByName}
                      heartByAvatarUrl={heartProfile?.avatarUrl || (isOwn ? currentUser.avatarUrl : senderProfile?.avatarUrl)}
                      heartByName={heartProfile?.name || msg.senderName}
                      otherParticipantCount={otherParticipantCount}
                      isHighlighted={highlightedMessageId === msg.id}
                      onReply={(m) => {
                        setEditingMsg(null);
                        setReplyTo(m);
                        textareaRef.current?.focus();
                      }}
                      onEdit={(m) => {
                        setReplyTo(null);
                        setEditingMsg(m);
                        if (m.attachment?.notionBlock?.isContent && !isBot && !isRss) {
                          setEntryKind('content');
                          setContentDraft(m.text);
                        } else {
                          setEntryKind('subject');
                          setSubjectDraft(m.text);
                        }
                        textareaRef.current?.focus();
                      }}
                      onDelete={(m) => onDeleteMessage(m.id)}
                      onReact={onReact}
                      onStar={onStar}
                      onJumpTo={onJumpToMessage}
                      onPreviewImage={onPreviewImage}
                      onOpenSnap={onOpenSnapMessage}
                      onPin={
                        onPinMessage
                          ? (m) => {
                              onPinMessage(m).catch(() => {});
                            }
                          : undefined
                      }
                      onVotePoll={
                        onVotePoll
                          ? (messageId, optionId) => {
                              onVotePoll(messageId, optionId).catch(() => {});
                            }
                          : undefined
                      }
                      onClosePoll={
                        onClosePoll
                          ? (messageId) => {
                              onClosePoll(messageId).catch(() => {});
                            }
                          : undefined
                      }
                      onUpdateDatabase={
                        onUpdateDatabase
                          ? (messageId, nextDb) => {
                              onUpdateDatabase(messageId, nextDb).catch(() => {});
                            }
                          : undefined
                      }
                      onToggleChecklist={
                        onToggleChecklist
                          ? (messageId, nextText) => {
                              onToggleChecklist(messageId, nextText).catch(() => {});
                            }
                          : undefined
                      }
                      onOpenPage={onOpenPage}
                      onForward={onForwardMessage}
                      onCallBack={!isRss && !isBot && onStartCall ? (callType) => onStartCall(callType) : undefined}
                      wikiResolvedTitles={wikiResolvedTitles}
                      wikiResolvedIds={wikiResolvedIds}
                      backlinkCount={backlinkCountsByMessageId?.get(msg.id) || 0}
                      onOpenWikiLink={onOpenWikiLink}
                    />
                  )}
                </div>
              );
            })
          )}
          {botThinking && (
            <div className="w-full border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="w-full max-w-[720px] mx-auto px-4 sm:px-6 py-3.5 flex items-center gap-3 text-[13px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                <span>{botConfig?.botName || 'AI Bot'} is thinking...</span>
              </div>
            </div>
          )}
          {isEphemeralActive && timelineItems.length > 0 && (
            <div className="flex justify-center mt-3 mb-1 px-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-surface)]/80 text-[10.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] shadow-[0_1px_0.5px_rgba(11,20,26,0.05)]">
                <Flame className="h-3 w-3 text-rose-500/80 shrink-0" />
                <span>Delete after viewing is on · viewed text disappears when you leave</span>
              </span>
            </div>
          )}
          <div className="h-3 shrink-0" />
        </div>

        {showScrollBtn && (
          <button
            type="button"
            onClick={() => {
              if (scrollRef.current) {
                scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
              }
            }}
            className={`h-10 w-10 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] shadow-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] absolute right-5 z-10 transition-colors ${
              replyTo || editingMsg || attachedPreview || (isBot && botConfig?.provider === 'mcp')
                ? 'bottom-36 md:bottom-56'
                : 'bottom-24 md:bottom-44'
            }`}
            aria-label="Scroll to latest messages"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}

        {/* Transparent Floating Bottom Dock */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 md:bottom-20 z-20 flex flex-col">
          {/* Reply / Edit Banner */}
          {(replyTo || editingMsg) && (
            <div className="pointer-events-auto panel-enter mx-3 sm:mx-4 mb-1.5 px-3 py-1.5 rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-md border border-black/[0.08] dark:border-[var(--border-subtle)] flex items-center justify-between gap-2.5 shrink-0">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-primary)] truncate">
                  {editingMsg ? 'Editing message' : `Replying to ${replyTo!.senderName}`}
                </div>
                <div className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                  {editingMsg
                    ? editingMsg.text
                    : replyTo!.text || replyTo!.attachment?.name || (replyTo!.type === 'audio' ? 'Voice message' : 'Photo')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  if (editingMsg) {
                    if (editingMsg.attachment?.notionBlock?.isContent && !isBot && !isRss) {
                      setContentDraft('');
                    } else {
                      setSubjectDraft('');
                    }
                    setEditingMsg(null);
                  }
                }}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                aria-label="Cancel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Attached Subject / Content Banner (shown above the input bar when switching modes) */}
          {(attachedSubject || attachedContent) && (
            <div className="pointer-events-auto panel-enter mx-3 sm:mx-4 mb-1.5 px-3 py-1.5 rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-md border border-black/[0.08] dark:border-[var(--border-subtle)] flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEntryKind(attachedSubject ? 'subject' : 'content');
                  textareaRef.current?.focus();
                }}
                className="min-w-0 flex-1 text-left group"
                title={attachedSubject ? 'Click to edit subject' : 'Click to edit content'}
              >
                <div className="text-[11px] font-semibold text-[var(--accent-primary)] truncate">
                  {attachedSubject ? 'Subject' : 'Content'}
                </div>
                <div className="text-[13px] font-medium text-[var(--text-primary)] truncate group-hover:underline decoration-[var(--border-subtle)] underline-offset-2">
                  {attachedSubject || attachedContent.replace(/\s+/g, ' ')}
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (attachedSubject) {
                    setSubjectDraft('');
                  } else {
                    setContentDraft('');
                  }
                  textareaRef.current?.focus();
                }}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                aria-label={attachedSubject ? 'Remove attached subject' : 'Remove attached content'}
                title={attachedSubject ? 'Remove subject' : 'Remove content'}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Missing API Key Banner for Gemini / OpenAI Bots */}
          {isBot && botConfig && botConfig.provider !== 'mcp' && !botHasKey && (
            <div className="pointer-events-auto mx-3 sm:mx-4 mb-1.5 px-3.5 py-2 rounded-2xl bg-amber-500/15 backdrop-blur-md border border-amber-500/25 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0 text-xs text-amber-800 dark:text-amber-300">
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Add your {getBotProviderLabel(botConfig.provider)} API key on this device to talk to this bot.
                </span>
              </div>
              {onOpenBotSettings && (
                <button
                  type="button"
                  onClick={onOpenBotSettings}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                >
                  Add key
                </button>
              )}
            </div>
          )}

          {/* MCP Tools Quick-Bar */}
          {isBot && botConfig?.provider === 'mcp' && (
            <div className="pointer-events-auto mx-3 sm:mx-4 mb-1.5 px-2.5 py-1.5 rounded-2xl bg-[var(--bg-surface)]/90 backdrop-blur-md border border-black/[0.08] dark:border-[var(--border-subtle)] flex items-center gap-1.5 overflow-x-auto relay-scroll shrink-0">
              <button
                type="button"
                onClick={() => onRefreshMcpTools?.()}
                title="Refresh MCP tools"
                className="h-6 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] text-[10.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--accent-primary)] dark:hover:text-[var(--accent-primary)] inline-flex items-center gap-1 shrink-0"
              >
                <Wrench className="h-3 w-3" />
                <span>Tools{mcpTools.length > 0 ? ` (${mcpTools.length})` : ''}</span>
              </button>
              {mcpTools.slice(0, 12).map((tool) => (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => {
                    const props = (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties || {};
                    const template: Record<string, string> = {};
                    for (const key of Object.keys(props).slice(0, 3)) {
                      template[key] = '';
                    }
                    setSubjectDraft(`/call ${tool.name} ${JSON.stringify(template)}`);
                    textareaRef.current?.focus();
                  }}
                  title={tool.description || tool.name}
                  className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90 text-[10.5px] font-mono shrink-0 transition-colors"
                >
                  /{tool.name}
                </button>
              ))}
            </div>
          )}

          {/* Hidden file input used by composer "+" menu */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileChange}
          />

          {/* Composer */}
          <MessageComposer
            draft={activeDraft}
            onDraftChange={(value) => {
              setActiveDraft(value);
              if (value.trim()) triggerTyping();
            }}
            onSubmit={() => {
              handleSubmit().catch(() => {});
            }}
            onKeyDown={handleKeyDown}
            textareaRef={textareaRef}
            placeholder={
              editingMsg
                ? 'Edit your message...'
                : isContentMode
                ? attachedSubject
                  ? 'Write content for this subject… Type / for commands'
                  : 'Write content blocks… Type / for commands, # heading, - [ ] checklist'
                : attachedContent
                ? 'Add a subject for this content…'
                : 'Write a message…'
            }
            uploading={uploading}
            recording={recording}
            recordSeconds={recordSeconds}
            emojiOpen={emojiOpen}
            onToggleEmoji={() => setEmojiOpen((v) => !v)}
            onCloseEmoji={() => setEmojiOpen(false)}
            onAttachFile={() => fileInputRef.current?.click()}
            onStartRecording={startRecording}
            onStopRecording={stopRecording}
            onOpenSnapCamera={onOpenSnapCamera}
            isBot={isBot}
            isMcpBot={Boolean(isBot && botConfig?.provider === 'mcp')}
            isRss={isRss}
            composerMode={composerMode}
            onComposerModeChange={handleComposerModeChange}
            entryKind={entryKind}
            onEntryKindChange={setEntryKind}
            hasAttachedSubject={Boolean(attachedPreview)}
            deleteAfterViewing={deleteAfterViewing}
            onOpenBotSettings={onOpenBotSettings}
            onRefreshMcpTools={onRefreshMcpTools}
            onOpenPollModal={onOpenPollModal}
            onOpenDatabaseModal={onOpenDatabaseModal}
            onOpenScheduleModal={
              onOpenScheduleModal
                ? (draftText) => {
                    if (isContentMode && attachedSubject) {
                      onOpenScheduleModal(combineSubjectAndContent(attachedSubject, draftText));
                    } else if (!isContentMode && attachedContent) {
                      onOpenScheduleModal(combineSubjectAndContent(draftText, attachedContent));
                    } else {
                      onOpenScheduleModal(draftText);
                    }
                  }
                : undefined
            }
            scheduledCount={scheduledCountInChat}
            onStartCall={!isRss && !isBot ? onStartCall : undefined}
            callBusy={callBusy}
            wikiLinkOptions={wikiLinkOptions}
          />
        </div>
      </div>
    </main>
  );
}
