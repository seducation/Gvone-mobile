import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellOff,
  Bot,
  Check,
  CheckSquare,
  Clock,
  CornerUpLeft,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Grid3X3,
  Hash,
  Heart,
  Image as ImageIcon,
  Info,
  KeyRound,
  LayoutGrid,
  Link2,
  MessageSquare,
  Mic,
  Pin,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Table2,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  formatLastSeen,
  formatSidebarTimestamp,
  getBotConfig,
  getBotHostLabel,
  getBotProviderLabel,
  getConversationDisplay,
  getRssFeedUrl,
  getRssHostLabel,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import { extractDocTitle, isContentDocumentMessage } from '../lib/productivity';
import type { ChatConversation, ChatMessage, ChatUser, McpToolSummary, ProfilePost } from '../types/chat';
import { Avatar } from './Avatar';

type InfoTab =
  | 'origin'
  | 'grid'
  | 'workspace'
  | 'media'
  | 'posts'
  | 'members'
  | 'files'
  | 'links'
  | 'audio'
  | 'starred'
  | 'threads'
  | 'settings';

interface ExtractedLinkItem {
  key: string;
  url: string;
  host: string;
  title: string;
  excerpt: string;
  senderName: string;
  createdAt: string;
  messageId: string;
  imageUrl?: string;
  isRss?: boolean;
}

type GridEntry =
  | {
      kind: 'post';
      key: string;
      createdAt: string;
      post: ProfilePost;
    }
  | {
      kind: 'media';
      key: string;
      createdAt: string;
      message: ChatMessage;
    };

interface InfoDrawerProps {
  open: boolean;
  conversation: ChatConversation | null;
  parentConversation?: ChatConversation | null;
  parentMessageCount?: number;
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  messages: ChatMessage[];
  posts?: ProfilePost[];
  childThreads?: ChatConversation[];
  threadMessageCounts?: Map<string, number>;
  isFollowed?: boolean;
  onToggleFollow?: () => void;
  onOpenPost?: (post: ProfilePost) => void;
  onOpenThread?: (threadId: string) => void;
  onOpenConversation?: (conversationId: string, openInfo?: boolean) => void;
  onStartDirect?: (userId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  onClose: () => void;
  onTogglePref: (field: 'pinnedBy' | 'mutedBy' | 'archivedBy', active: boolean) => void;
  onClearChat: () => void;
  onPreviewImage: (src: string, alt: string) => void;
  initialTab?: InfoTab;
  botApiKeyValue?: string;
  botKeyRemembered?: boolean;
  onSaveBotKey?: (apiKey: string, remember: boolean) => void;
  onRemoveBotKey?: () => void;
  mcpTools?: McpToolSummary[];
  onRefreshMcpTools?: () => void;
  onOpenPageMessage?: (messageId: string) => void;
}

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

function cleanUrl(raw: string): string {
  return raw.replace(/[.,);:!?'"]+$/g, '');
}

function formatFullDateTime(iso?: string): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function MediaTileImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center p-2 bg-[#ECEFF3] dark:bg-[var(--bg-elevated)] text-[var(--text-muted)] dark:text-[var(--text-secondary)] text-center gap-1">
        <ImageIcon className="h-5 w-5 opacity-60" />
        <span className="text-[10px] line-clamp-2 leading-tight">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

export function InfoDrawer({
  open,
  conversation,
  parentConversation = null,
  parentMessageCount = 0,
  currentUserId,
  profilesMap,
  messages,
  posts = [],
  childThreads = [],
  threadMessageCounts,
  isFollowed = false,
  onToggleFollow,
  onOpenPost,
  onOpenThread,
  onOpenConversation,
  onStartDirect,
  onJumpToMessage,
  onClose,
  onTogglePref,
  onClearChat,
  onPreviewImage,
  initialTab,
  botApiKeyValue = '',
  botKeyRemembered = false,
  onSaveBotKey,
  onRemoveBotKey,
  mcpTools = [],
  onRefreshMcpTools,
  onOpenPageMessage,
}: InfoDrawerProps) {
  const [activeTab, setActiveTab] = useState<InfoTab>(initialTab || 'grid');
  const [memberQuery, setMemberQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [botKeyDraft, setBotKeyDraft] = useState(botApiKeyValue);
  const [botRememberDraft, setBotRememberDraft] = useState(botKeyRemembered);
  const [showBotKey, setShowBotKey] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab || 'grid');
    setMemberQuery('');
    setConfirmClear(false);
    setBotKeyDraft(botApiKeyValue);
    setBotRememberDraft(botKeyRemembered);
    setShowBotKey(false);
  }, [conversation?.id, open, initialTab, botApiKeyValue, botKeyRemembered]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const mediaMessages = useMemo(
    () =>
      messages
        .filter((m) => !m.deleted && m.type === 'image' && Boolean(m.attachment?.url))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages]
  );

  const fileMessages = useMemo(
    () =>
      messages
        .filter((m) => !m.deleted && m.type === 'file' && Boolean(m.attachment?.url))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages]
  );

  const audioMessages = useMemo(
    () =>
      messages
        .filter((m) => !m.deleted && m.type === 'audio' && Boolean(m.attachment?.url))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages]
  );

  const starredMessages = useMemo(
    () =>
      messages
        .filter((m) => !m.deleted && m.starredBy.includes(currentUserId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages, currentUserId]
  );

  const workspaceItems = useMemo(
    () =>
      messages
        .filter(
          (m) =>
            !m.deleted &&
            (Boolean(m.attachment?.database?.isDatabase) || isContentDocumentMessage(m))
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages]
  );

  const linkItems = useMemo<ExtractedLinkItem[]>(() => {
    const items: ExtractedLinkItem[] = [];
    const sorted = [...messages]
      .filter((m) => !m.deleted)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    for (const m of sorted) {
      if (m.attachment?.rss?.isRss && m.attachment.rss.link) {
        items.push({
          key: `rss-${m.id}`,
          url: m.attachment.rss.link,
          host: extractHost(m.attachment.rss.link),
          title: m.attachment.rss.title || m.text || m.attachment.rss.link,
          excerpt: m.attachment.rss.summary || '',
          senderName: m.attachment.rss.sourceName || m.senderName,
          createdAt: m.createdAt,
          messageId: m.id,
          imageUrl: m.attachment.rss.imageUrl,
          isRss: true,
        });
        continue;
      }

      if (!m.text) continue;
      const matches = m.text.match(URL_REGEX);
      if (!matches) continue;
      const seenInMsg = new Set<string>();
      for (const raw of matches) {
        const cleaned = cleanUrl(raw);
        if (!cleaned || seenInMsg.has(cleaned)) continue;
        seenInMsg.add(cleaned);
        items.push({
          key: `${m.id}-${cleaned}`,
          url: cleaned,
          host: extractHost(cleaned),
          title: cleaned.replace(/^https?:\/\//i, ''),
          excerpt: m.text.trim(),
          senderName: m.senderId === currentUserId ? 'You' : m.senderName,
          createdAt: m.createdAt,
          messageId: m.id,
        });
      }
    }
    return items;
  }, [messages, currentUserId]);

  const sortedPosts = useMemo(
    () => [...posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [posts]
  );

  const combinedGrid = useMemo<GridEntry[]>(() => {
    const entries: GridEntry[] = [
      ...sortedPosts.map((post) => ({
        kind: 'post' as const,
        key: `post-${post.id}`,
        createdAt: post.createdAt,
        post,
      })),
      ...mediaMessages.map((message) => ({
        kind: 'media' as const,
        key: `media-${message.id}`,
        createdAt: message.createdAt,
        message,
      })),
    ];
    return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [sortedPosts, mediaMessages]);

  const members = useMemo(() => {
    if (!conversation) return [];
    return conversation.participantIds
      .map((id) => profilesMap.get(id))
      .filter((p): p is ChatUser => Boolean(p))
      .sort((a, b) => {
        if (a.id === currentUserId) return -1;
        if (b.id === currentUserId) return 1;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [conversation, profilesMap, currentUserId]);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.about || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q)
    );
  }, [members, memberQuery]);

  if (!open || !conversation) return null;

  const isGroup = conversation.type === 'group';
  const isRss = isRssConversation(conversation);
  const isBot = isBotConversation(conversation);
  const botConfig = isBot ? getBotConfig(conversation) : null;
  const isThread = isThreadConversation(conversation);
  const rssFeedUrl = isRss ? getRssFeedUrl(conversation) : '';
  const display = getConversationDisplay(conversation, currentUserId, profilesMap);
  const isPinned = conversation.pinnedBy.includes(currentUserId);
  const isMuted = conversation.mutedBy.includes(currentUserId);
  const isArchived = conversation.archivedBy.includes(currentUserId);
  const onlineCount = members.filter((m) => m.isOnline).length;

  const parentDisplay = parentConversation
    ? getConversationDisplay(parentConversation, currentUserId, profilesMap)
    : null;
  const parentIsGroup = Boolean(parentConversation && parentConversation.type === 'group');
  const parentIsRss = Boolean(parentConversation && isRssConversation(parentConversation));
  const parentMembers = parentConversation
    ? parentConversation.participantIds
        .map((id) => profilesMap.get(id))
        .filter((p): p is ChatUser => Boolean(p))
    : [];
  const parentOnlineCount = parentMembers.filter((m) => m.isOnline).length;
  const creator = conversation.createdBy ? profilesMap.get(conversation.createdBy) : undefined;
  const creatorName =
    conversation.createdBy === currentUserId
      ? 'You'
      : creator?.name || (messages[0]?.senderId === currentUserId ? 'You' : messages[0]?.senderName) || 'Unknown';
  const firstMessage = messages.find((m) => !m.deleted) || null;
  const siblingThreads = childThreads.filter((t) => t.id !== conversation.id);

  const headerTitle = isBot
    ? 'AI Bot info'
    : isRss
      ? 'RSS feed info'
      : isThread
        ? 'Thread info'
    : isGroup
    ? 'Group info'
    : 'Contact info';

  const followLabel = isRss ? 'RSS feed' : isThread ? 'thread' : isGroup ? 'group' : 'chat';

  const tabs: {
    id: InfoTab;
    label: string;
    icon: typeof Grid3X3;
    count?: number;
  }[] = [
    ...(isThread ? [{ id: 'origin' as const, label: 'Origin', icon: CornerUpLeft }] : []),
    { id: 'grid', label: 'All', icon: Grid3X3, count: combinedGrid.length },
    { id: 'workspace', label: 'Docs & Tasks', icon: CheckSquare, count: workspaceItems.length },
    { id: 'media', label: 'Media', icon: ImageIcon, count: mediaMessages.length },
    ...(!isRss ? [{ id: 'posts' as const, label: 'Posts', icon: LayoutGrid, count: sortedPosts.length }] : []),
    ...(isGroup && !isRss ? [{ id: 'members' as const, label: 'Members', icon: Users, count: members.length }] : []),
    { id: 'files', label: 'Files', icon: FileText, count: fileMessages.length },
    { id: 'links', label: 'Links', icon: Link2, count: linkItems.length },
    { id: 'audio', label: 'Audio', icon: Mic, count: audioMessages.length },
    { id: 'starred', label: 'Starred', icon: Star, count: starredMessages.length },
    ...((isThread ? siblingThreads.length : childThreads.length) > 0
      ? [
          {
            id: 'threads' as const,
            label: isThread ? 'More threads' : 'Threads',
            icon: Hash,
            count: isThread ? siblingThreads.length : childThreads.length,
          },
        ]
      : []),
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderPostTile = (post: ProfilePost, showKindIcon = false) => {
    const hasMedia = Boolean(post.media?.url);
    const liked = post.likes.includes(currentUserId);
    const author = profilesMap.get(post.authorId);

    return (
      <div
        key={`post-${post.id}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenPost?.(post)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenPost?.(post);
          }
        }}
        className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] dark:focus-visible:ring-[var(--accent-primary)]"
      >
        {hasMedia ? (
          <MediaTileImage
            src={post.media!.url}
            alt={post.caption || post.media!.name || 'Profile post'}
          />
        ) : (
          <div className="h-full w-full p-3 sm:p-4 flex flex-col items-center justify-center bg-[#EEF2F6] dark:bg-[var(--bg-surface)] text-center gap-1.5">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] line-clamp-5 leading-snug">
              {post.caption}
            </p>
            {isGroup && (
              <span className="text-[10px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate max-w-full">
                {author?.name || post.authorName}
              </span>
            )}
          </div>
        )}

        {showKindIcon && (
          <span
            className="pointer-events-none absolute top-2 right-2 h-6 w-6 rounded-md bg-black/50 backdrop-blur-sm text-white flex items-center justify-center"
            title="Profile post"
            aria-label="Profile post"
          >
            <LayoutGrid className="h-3 w-3" />
          </span>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center p-2 text-center gap-1">
          <div className="inline-flex items-center gap-1 text-white text-xs font-semibold tabular-nums">
            <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
            <span>{post.likes.length}</span>
          </div>
          {isGroup && (
            <span className="text-[10px] font-medium text-white/90 truncate max-w-full">
              {author?.name || post.authorName}
            </span>
          )}
          {hasMedia && post.caption && (
            <p className="text-[10px] text-white/80 line-clamp-2 max-w-full leading-tight">
              {post.caption}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderMediaTile = (message: ChatMessage) => {
    const senderLabel = message.senderId === currentUserId ? 'You' : message.senderName;
    const alt = message.attachment?.name || 'Shared photo';

    return (
      <div
        key={`media-${message.id}`}
        role="button"
        tabIndex={0}
        onClick={() => onPreviewImage(message.attachment!.url, alt)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPreviewImage(message.attachment!.url, alt);
          }
        }}
        className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] dark:focus-visible:ring-[var(--accent-primary)]"
      >
        <MediaTileImage src={message.attachment!.url} alt={alt} />

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-end p-2.5">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0 text-left">
              <div className="text-[11px] font-medium text-white truncate">{senderLabel}</div>
              <div className="text-[10px] text-white/75 tabular-nums">
                {formatSidebarTimestamp(message.createdAt)}
              </div>
            </div>
            {onJumpToMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToMessage(message.id);
                }}
                className="h-7 w-7 rounded-md bg-white/20 hover:bg-white/30 text-white flex items-center justify-center shrink-0 transition-colors"
                title="View in chat"
                aria-label="View in chat"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label={headerTitle}
      className="panel-enter absolute inset-0 z-20 flex flex-col bg-[var(--bg-canvas)] overflow-hidden"
    >
      {/* Top Bar */}
      <header className="h-[58px] px-3 sm:px-6 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)]/90 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors shrink-0"
            aria-label="Back to chat"
            title="Back to chat"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="font-display font-semibold text-sm sm:text-[15px] text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
            {headerTitle}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab((prev) => (prev === 'settings' ? 'grid' : 'settings'))}
          className={`h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'settings'
              ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
          }`}
          aria-label="Conversation settings"
        >
          <Settings className="h-4 w-4" />
          <span className="hidden sm:inline">Settings</span>
        </button>
      </header>

      {/* Scrollable Profile Body */}
      <div className="flex-1 overflow-y-auto relay-scroll pb-24 md:pb-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 pt-6 sm:pt-10 space-y-6">
          {/* Instagram-style Profile Header */}
          <div className="space-y-5">
            <div className="flex items-start sm:items-center gap-5 sm:gap-8">
              <div className="shrink-0">
                <div className="p-0.5 rounded-full bg-gradient-to-tr from-[#0284C7]/60 via-[#00F2FE]/50 to-[#10B981]/60">
                  <div className="p-0.5 rounded-full bg-[var(--bg-canvas)]">
                    <Avatar
                      name={display.title}
                      seed={isGroup ? conversation.id : display.peer?.id || conversation.id}
                      src={display.avatarUrl}
                      size="xl"
                      isGroup={isGroup}
                      isOnline={Boolean(display.peer?.isOnline)}
                      className="sm:scale-105"
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="min-w-0">
                  <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate tracking-tight">
                    {display.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] mt-0.5">
                    {isThread && parentConversation && parentDisplay ? (
                      <button
                        type="button"
                        onClick={() => onOpenConversation?.(parentConversation.id, true)}
                        className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)] dark:hover:text-[var(--accent-primary)] transition-colors text-left"
                      >
                        <CornerUpLeft className="h-3 w-3 shrink-0" />
                        <span>
                          Thread in{' '}
                          <span className="font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                            {parentDisplay.title}
                          </span>
                        </span>
                      </button>
                    ) : (
                      <span>
                        {isRss
                          ? 'RSS Bot'
                          : isThread
                          ? 'Thread'
                          : isGroup
                          ? 'Group chat'
                          : display.peer?.isOnline
                          ? 'Online'
                          : formatLastSeen(display.peer?.lastSeen)}
                      </span>
                    )}
                    {isRss && rssFeedUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{getRssHostLabel(rssFeedUrl)}</span>
                      </>
                    )}
                    {isGroup && !isRss && onlineCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-[#059669] dark:text-[#10B981]">
                          {onlineCount} online
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Clickable Inline Stats (Instagram-style) */}
                <div className="flex flex-wrap items-center gap-x-5 sm:gap-x-7 gap-y-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('media')}
                    className="text-left group focus-visible:outline-none focus-visible:underline"
                  >
                    <span className="font-display text-base font-semibold tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                      {mediaMessages.length}
                    </span>{' '}
                    <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">media</span>
                  </button>

                  {!isRss && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('posts')}
                      className="text-left group focus-visible:outline-none focus-visible:underline"
                    >
                      <span className="font-display text-base font-semibold tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                        {sortedPosts.length}
                      </span>{' '}
                      <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                        {sortedPosts.length === 1 ? 'post' : 'posts'}
                      </span>
                    </button>
                  )}

                  {isGroup && !isRss && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('members')}
                      className="text-left group focus-visible:outline-none focus-visible:underline"
                    >
                      <span className="font-display text-base font-semibold tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                        {members.length}
                      </span>{' '}
                      <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                        {members.length === 1 ? 'member' : 'members'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveTab('links')}
                    className="text-left group focus-visible:outline-none focus-visible:underline"
                  >
                    <span className="font-display text-base font-semibold tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                      {linkItems.length}
                    </span>{' '}
                    <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                      {linkItems.length === 1 ? 'link' : 'links'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bio / Description */}
            {(isGroup ? conversation.description : display.peer?.about) && (
              <div className="text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] leading-relaxed max-w-xl">
                {isBot && botConfig ? (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-primary)] dark:text-[var(--text-primary)] font-medium">
                      <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">
                        <Bot className="h-3.5 w-3.5" />
                        {getBotProviderLabel(botConfig.provider)}
                      </span>
                      {botConfig.model && (
                        <span className="font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                          {botConfig.model}
                        </span>
                      )}
                      {botConfig.endpoint && (
                        <span className="font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {getBotHostLabel(botConfig.endpoint)}
                        </span>
                      )}
                    </div>
                    {botConfig.systemPrompt && (
                      <p className="text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
                        {botConfig.systemPrompt}
                      </p>
                    )}
                  </div>
                ) : isRss && rssFeedUrl ? (
                  <a
                    href={rssFeedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline break-all"
                  >
                    <span>{rssFeedUrl}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ) : (
                  <p>{isGroup ? conversation.description : display.peer?.about}</p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {onToggleFollow && (
                <button
                  type="button"
                  onClick={onToggleFollow}
                  aria-label={isFollowed ? `Unfollow ${followLabel}` : `Follow ${followLabel}`}
                  className={`h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    isFollowed
                      ? 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                      : 'bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)]'
                  }`}
                >
                  {isFollowed ? <Check className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                  <span>{isFollowed ? 'Following' : 'Follow'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-semibold hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Message</span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePref('mutedBy', !isMuted)}
                className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isMuted
                    ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {isMuted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                <span>{isMuted ? 'Muted' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePref('pinnedBy', !isPinned)}
                className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isPinned
                    ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{isPinned ? 'Pinned' : 'Pin'}</span>
              </button>
            </div>
          </div>

          {/* Main Conversation / Group Info & Origin Card (for Threads) */}
          {isThread && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] dark:border-white/[0.06] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  <CornerUpLeft className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                  <span>
                    {parentConversation
                      ? parentIsRss
                        ? 'Main RSS feed'
                        : parentIsGroup
                        ? 'Main group'
                        : 'Main conversation'
                      : 'Thread origin'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('origin')}
                  className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  Origin details
                </button>
              </div>

              {parentConversation && parentDisplay && (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 border-b border-[var(--border-subtle)] dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onOpenConversation?.(parentConversation.id, true)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                  >
                    <Avatar
                      name={parentDisplay.title}
                      seed={parentIsGroup ? parentConversation.id : parentDisplay.peer?.id || parentConversation.id}
                      src={parentDisplay.avatarUrl}
                      size="md"
                      isGroup={parentIsGroup}
                      isOnline={Boolean(parentDisplay.peer?.isOnline)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-primary)] transition-colors">
                        {parentDisplay.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate tabular-nums mt-0.5">
                        {parentIsRss
                          ? 'RSS Bot'
                          : parentIsGroup
                          ? `${parentConversation.participantIds.length} members`
                          : parentDisplay.peer?.isOnline
                          ? 'Online'
                          : 'Direct chat'}
                        {parentIsGroup && parentOnlineCount > 0 ? ` · ${parentOnlineCount} online` : ''}
                        {parentMessageCount > 0
                          ? ` · ${parentMessageCount} ${parentMessageCount === 1 ? 'msg' : 'msgs'}`
                          : ''}
                      </div>
                      {(parentIsGroup ? parentConversation.description : parentDisplay.peer?.about) && (
                        <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                          {parentIsGroup ? parentConversation.description : parentDisplay.peer?.about}
                        </p>
                      )}
                    </div>
                  </button>

                  {onOpenConversation && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenConversation(parentConversation.id, false)}
                        className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        {parentIsGroup ? 'Open group' : 'Open chat'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenConversation(parentConversation.id, true)}
                        className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <Info className="h-3.5 w-3.5" />
                        <span>Info</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                <span>
                  Started by{' '}
                  <span className="font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">{creatorName}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 shrink-0" />
                  {formatFullDateTime(conversation.createdAt)}
                </span>
                {firstMessage && onJumpToMessage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onJumpToMessage(firstMessage.id)}
                      className="text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline font-medium"
                    >
                      Jump to opening message
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Member Highlights Strip (Instagram Story Highlights style) */}
          {isGroup && !isRss && members.length > 0 && (
            <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pt-1 pb-2">
              {members.slice(0, 12).map((member) => {
                const isSelf = member.id === currentUserId;
                const firstName = isSelf ? 'You' : member.name.split(/\s+/)[0] || member.name;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => {
                      if (!isSelf && onStartDirect) onStartDirect(member.id);
                      else setActiveTab('members');
                    }}
                    className="flex flex-col items-center gap-1.5 w-16 shrink-0 group focus-visible:outline-none"
                    title={isSelf ? member.name : `Message ${member.name}`}
                  >
                    <div
                      className={`p-0.5 rounded-full transition-colors ${
                        member.isOnline
                          ? 'bg-[#10B981]'
                          : 'bg-[#D0D7DE] dark:bg-white/15 group-hover:bg-[var(--accent-primary)] dark:group-hover:bg-[#00F2FE]'
                      }`}
                    >
                      <div className="p-0.5 rounded-full bg-[var(--bg-canvas)]">
                        <Avatar
                          name={member.name}
                          seed={member.id}
                          src={member.avatarUrl}
                          size="lg"
                        />
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate w-full text-center">
                      {firstName}
                    </span>
                  </button>
                );
              })}

              {members.length > 12 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('members')}
                  className="flex flex-col items-center gap-1.5 w-16 shrink-0 group"
                >
                  <div className="h-[56px] w-[56px] rounded-full border border-[#D0D7DE] dark:border-white/15 bg-[var(--bg-surface)] flex items-center justify-center text-xs font-semibold tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)] group-hover:border-[var(--accent-primary)] dark:group-hover:border-[#00F2FE] transition-colors">
                    +{members.length - 12}
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    All
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Category Underline Tabs */}
          <nav
            className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-[var(--border-subtle)] dark:border-white/[0.08]"
            role="tablist"
            aria-label="Info categories"
          >
            {tabs.map(({ id, label, icon: Icon, count }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`px-3 sm:px-3.5 py-3 inline-flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0D1117] dark:border-[var(--accent-primary)] text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                  {typeof count === 'number' && count > 0 && (
                    <span className="text-[11px] font-normal tabular-nums text-[var(--text-muted)]">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* ORIGIN TAB (Main conversation/group info & thread origin details) */}
          {activeTab === 'origin' && isThread && (
            <div className="space-y-4">
              {parentConversation && parentDisplay ? (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      {parentIsRss
                        ? 'Originating RSS feed'
                        : parentIsGroup
                        ? 'Originating group info'
                        : 'Originating conversation info'}
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                      {parentIsGroup ? `${parentConversation.participantIds.length} members` : 'Direct'}
                    </span>
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="flex items-start gap-4">
                      <Avatar
                        name={parentDisplay.title}
                        seed={parentIsGroup ? parentConversation.id : parentDisplay.peer?.id || parentConversation.id}
                        src={parentDisplay.avatarUrl}
                        size="lg"
                        isGroup={parentIsGroup}
                        isOnline={Boolean(parentDisplay.peer?.isOnline)}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="font-display text-base font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                          {parentDisplay.title}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
                          {parentIsRss
                            ? 'RSS Bot'
                            : parentIsGroup
                            ? `${parentConversation.participantIds.length} members${parentOnlineCount > 0 ? ` · ${parentOnlineCount} online` : ''}`
                            : parentDisplay.peer?.isOnline
                            ? 'Online'
                            : formatLastSeen(parentDisplay.peer?.lastSeen)}
                          {parentMessageCount > 0
                            ? ` · ${parentMessageCount} ${parentMessageCount === 1 ? 'message' : 'messages'}`
                            : ''}
                        </p>
                        {(parentIsGroup ? parentConversation.description : parentDisplay.peer?.about) && (
                          <p className="text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] leading-relaxed pt-1">
                            {parentIsGroup ? parentConversation.description : parentDisplay.peer?.about}
                          </p>
                        )}
                      </div>
                    </div>

                    {onOpenConversation && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenConversation(parentConversation.id, false)}
                          className="h-9 px-4 rounded-full bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{parentIsGroup ? 'Open main group' : 'Open main chat'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenConversation(parentConversation.id, true)}
                          className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Info className="h-3.5 w-3.5" />
                          <span>{parentIsGroup ? 'View full group info' : 'View contact info'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-5 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  The parent conversation for this thread is no longer available.
                </div>
              )}

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">Originator</span>
                  <div className="flex items-center gap-2 min-w-0">
                    {creator && (
                      <Avatar name={creator.name} seed={creator.id} src={creator.avatarUrl} size="xs" />
                    )}
                    <span className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {creatorName}
                    </span>
                    {creator && creator.id !== currentUserId && onStartDirect && (
                      <button
                        type="button"
                        onClick={() => onStartDirect(creator.id)}
                        className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline shrink-0"
                      >
                        Message
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">Created on</span>
                  <span className="text-xs font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    {formatFullDateTime(conversation.createdAt)}
                  </span>
                </div>

                <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">Messages in thread</span>
                  <span className="text-xs font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    {messages.filter((m) => !m.deleted).length}
                  </span>
                </div>

                {firstMessage && (
                  <div className="px-5 py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                        Opening message
                      </span>
                      {onJumpToMessage && (
                        <button
                          type="button"
                          onClick={() => onJumpToMessage(firstMessage.id)}
                          className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>View in thread</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] leading-relaxed line-clamp-3">
                      <span className="font-semibold">
                        {firstMessage.senderId === currentUserId ? 'You' : firstMessage.senderName}:{' '}
                      </span>
                      {firstMessage.text ||
                        firstMessage.attachment?.name ||
                        (firstMessage.type === 'audio' ? 'Voice message' : 'Photo')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ALL GRID (Posts + Shared Media combined) */}
          {activeTab === 'grid' && (
            <div className="space-y-4">
              {combinedGrid.length === 0 ? (
                <EmptyState
                  icon={Grid3X3}
                  title="No posts or media yet"
                  description={
                    isGroup
                      ? 'Photos shared in this group and posts from members will appear here in a grid.'
                      : 'Photos shared in this conversation and profile posts will appear here.'
                  }
                  actionLabel="Back to chat"
                  onAction={onClose}
                />
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                  {combinedGrid.map((entry) =>
                    entry.kind === 'post'
                      ? renderPostTile(entry.post, true)
                      : renderMediaTile(entry.message)
                  )}
                </div>
              )}
            </div>
          )}

          {/* SHARED MEDIA GRID */}
          {activeTab === 'media' && (
            <div>
              {mediaMessages.length === 0 ? (
                <EmptyState
                  icon={ImageIcon}
                  title="No shared media yet"
                  description="Photos shared in this chat will be collected here automatically."
                  actionLabel="Share a photo"
                  onAction={onClose}
                />
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                  {mediaMessages.map((m) => renderMediaTile(m))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE POSTS GRID */}
          {activeTab === 'posts' && (
            <div>
              {sortedPosts.length === 0 ? (
                <EmptyState
                  icon={LayoutGrid}
                  title="No profile posts yet"
                  description={
                    isGroup
                      ? 'When members share posts on their profiles, they will appear in this group grid.'
                      : 'Posts shared on this profile will appear here.'
                  }
                />
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                  {sortedPosts.map((post) => renderPostTile(post, false))}
                </div>
              )}
            </div>
          )}

          {/* MEMBERS */}
          {activeTab === 'members' && isGroup && (
            <div className="space-y-4">
              {members.length > 5 && (
                <div className="relative">
                  <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder="Search members..."
                    className="w-full h-10 pl-10 pr-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]/60 transition-colors"
                  />
                  {memberQuery && (
                    <button
                      type="button"
                      onClick={() => setMemberQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] dark:hover:text-white"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                {filteredMembers.length === 0 ? (
                  <p className="p-6 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    No members match "{memberQuery}".
                  </p>
                ) : (
                  filteredMembers.map((member) => {
                    const isSelf = member.id === currentUserId;
                    const memberPostCount = sortedPosts.filter((p) => p.authorId === member.id).length;
                    return (
                      <div
                        key={member.id}
                        className="px-4 py-3.5 flex items-center gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        <Avatar
                          name={member.name}
                          seed={member.id}
                          src={member.avatarUrl}
                          size="md"
                          isOnline={member.isOnline}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                              {member.name}
                            </span>
                            {isSelf && (
                              <span className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                                · You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                            {member.about || 'Available on Gvone'}
                            {memberPostCount > 0 && (
                              <span className="tabular-nums">
                                {' '}· {memberPostCount} {memberPostCount === 1 ? 'post' : 'posts'}
                              </span>
                            )}
                          </div>
                        </div>

                        {!isSelf && onStartDirect && (
                          <button
                            type="button"
                            onClick={() => onStartDirect(member.id)}
                            className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium transition-colors shrink-0"
                          >
                            Message
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* FILES */}
          {activeTab === 'files' && (
            <div>
              {fileMessages.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No files shared yet"
                  description="Documents, PDFs, and other attachments shared in this chat will be grouped here."
                />
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                  {fileMessages.map((m) => {
                    const senderLabel = m.senderId === currentUserId ? 'You' : m.senderName;
                    return (
                      <div
                        key={m.id}
                        className="px-4 py-3.5 flex items-center gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {m.attachment!.name}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate tabular-nums mt-0.5">
                            {formatFileSize(m.attachment!.size)} · {senderLabel} ·{' '}
                            {formatSidebarTimestamp(m.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onJumpToMessage && (
                            <button
                              type="button"
                              onClick={() => onJumpToMessage(m.id)}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                              title="View in chat"
                              aria-label="View in chat"
                            >
                              <ArrowUpRight className="h-4 w-4" />
                            </button>
                          )}
                          <a
                            href={m.attachment!.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={m.attachment!.name}
                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] dark:hover:bg-[#00F2FE]/10 transition-colors"
                            title="Download file"
                            aria-label={`Download ${m.attachment!.name}`}
                          >
                            <Download className="h-4 w-4" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* LINKS */}
          {activeTab === 'links' && (
            <div>
              {linkItems.length === 0 ? (
                <EmptyState
                  icon={Link2}
                  title="No links shared yet"
                  description="Web links and articles shared inside this chat will appear here."
                />
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                  {linkItems.map((item) => (
                    <div
                      key={item.key}
                      className="px-4 py-3.5 flex items-start gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-lg object-cover bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] shrink-0"
                        />
                      ) : (
                        <div className="h-10 w-10 rounded-xl bg-[#10B981]/10 text-[#059669] dark:text-[#10B981] flex items-center justify-center shrink-0 mt-0.5">
                          <Link2 className="h-4 w-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:text-[var(--accent-primary)] dark:hover:text-[var(--accent-primary)] line-clamp-2 transition-colors"
                        >
                          {item.title}
                        </a>
                        {item.excerpt && item.excerpt !== item.title && (
                          <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] line-clamp-2 mt-0.5">
                            {item.excerpt}
                          </p>
                        )}
                        <div className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                          {item.host} · {item.senderName} · {formatSidebarTimestamp(item.createdAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {onJumpToMessage && (
                          <button
                            type="button"
                            onClick={() => onJumpToMessage(item.messageId)}
                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                            title="View in chat"
                            aria-label="View in chat"
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </button>
                        )}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] dark:hover:bg-[#00F2FE]/10 transition-colors"
                          title="Open link"
                          aria-label="Open link"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AUDIO */}
          {activeTab === 'audio' && (
            <div>
              {audioMessages.length === 0 ? (
                <EmptyState
                  icon={Mic}
                  title="No voice messages yet"
                  description="Voice notes and audio clips shared in this chat will be listed here."
                />
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                  {audioMessages.map((m) => {
                    const senderLabel = m.senderId === currentUserId ? 'You' : m.senderName;
                    return (
                      <div key={m.id} className="px-4 py-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                              <Mic className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                                {senderLabel}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
                                {formatDuration(m.attachment?.duration)} ·{' '}
                                {formatSidebarTimestamp(m.createdAt)}
                              </div>
                            </div>
                          </div>
                          {onJumpToMessage && (
                            <button
                              type="button"
                              onClick={() => onJumpToMessage(m.id)}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
                              title="View in chat"
                              aria-label="View in chat"
                            >
                              <ArrowUpRight className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <audio
                          controls
                          preload="metadata"
                          src={m.attachment!.url}
                          className="w-full h-9"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STARRED */}
          {activeTab === 'starred' && (
            <div>
              {starredMessages.length === 0 ? (
                <EmptyState
                  icon={Star}
                  title="No starred messages"
                  description="Star important messages in this chat to keep them organized here."
                />
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
                  {starredMessages.map((m) => {
                    const senderLabel = m.senderId === currentUserId ? 'You' : m.senderName;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onJumpToMessage?.(m.id)}
                        className="w-full text-left px-4 py-3.5 flex items-start gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        {m.type === 'image' && m.attachment?.url ? (
                          <img
                            src={m.attachment.url}
                            alt={m.attachment.name}
                            referrerPolicy="no-referrer"
                            className="h-11 w-11 rounded-lg object-cover shrink-0 bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)]"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                            <Star className="h-4 w-4 fill-current" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                              {senderLabel}
                            </span>
                            <span className="text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                              {formatSidebarTimestamp(m.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-primary)] line-clamp-2 mt-0.5 leading-relaxed">
                            {m.text || m.attachment?.name || (m.type === 'audio' ? 'Voice message' : 'Photo')}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* THREADS */}
          {activeTab === 'threads' && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {(isThread ? siblingThreads : childThreads).map((thread) => {
                const count = threadMessageCounts?.get(thread.id) || 0;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => onOpenThread?.(thread.id)}
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <Hash className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                        {thread.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                        {thread.lastMessageText || 'No messages yet'}
                      </div>
                    </div>
                    <span className="text-xs tabular-nums text-[var(--text-muted)] shrink-0">
                      {count} {count === 1 ? 'msg' : 'msgs'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-4">
              {isBot && botConfig && (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      <KeyRound className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                      <span>{getBotProviderLabel(botConfig.provider)} API Key</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#059669] dark:text-[#10B981]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Device-only
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    Your key stays on this device and proxies through Gvone when you chat. Other group members never see it.
                  </p>
                  <div className="relative">
                    <input
                      type={showBotKey ? 'text' : 'password'}
                      value={botKeyDraft}
                      onChange={(e) => setBotKeyDraft(e.target.value)}
                      autoComplete="off"
                      placeholder={
                        botConfig.provider === 'mcp'
                          ? 'Optional Bearer token / API key'
                          : 'Paste your API key'
                      }
                      className="w-full pl-3 pr-9 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-[var(--border-subtle)] dark:border-white/[0.08] outline-none font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBotKey((v) => !v)}
                      aria-label={showBotKey ? 'Hide key' : 'Show key'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]"
                    >
                      {showBotKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={botRememberDraft}
                        onChange={(e) => setBotRememberDraft(e.target.checked)}
                        className="rounded accent-[#0284C7] dark:accent-[#00F2FE]"
                      />
                      <span>Remember on this device</span>
                    </label>
                    <div className="flex items-center gap-2">
                      {botApiKeyValue && onRemoveBotKey && (
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveBotKey();
                            setBotKeyDraft('');
                          }}
                          className="h-8 px-3 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                      {onSaveBotKey && (
                        <button
                          type="button"
                          onClick={() => onSaveBotKey(botKeyDraft, botRememberDraft)}
                          className="h-8 px-3.5 rounded-lg bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity"
                        >
                          Save key
                        </button>
                      )}
                    </div>
                  </div>
                  {botConfig.provider === 'mcp' && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] dark:border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <Wrench className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                          MCP Tools ({mcpTools.length})
                        </span>
                        {onRefreshMcpTools && (
                          <button
                            type="button"
                            onClick={onRefreshMcpTools}
                            className="text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                          >
                            Refresh
                          </button>
                        )}
                      </div>
                      {mcpTools.length > 0 && (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto relay-scroll">
                          {mcpTools.map((tool) => (
                            <div key={tool.name} className="text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)]">
                              <div className="font-mono text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">{tool.name}</div>
                              {tool.description && (
                                <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                                  {tool.description}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              <button
                type="button"
                onClick={() => onTogglePref('pinnedBy', !isPinned)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  <Pin className={`h-4 w-4 ${isPinned ? 'text-[var(--accent-primary)] dark:text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}`} />
                  <span>{isPinned ? 'Unpin conversation' : 'Pin conversation'}</span>
                </span>
                <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  {isPinned ? 'Pinned' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePref('mutedBy', !isMuted)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  {isMuted ? (
                    <BellOff className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                  ) : (
                    <Bell className="h-4 w-4 text-[var(--text-muted)]" />
                  )}
                  <span>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
                </span>
                <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  {isMuted ? 'Muted' : 'On'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePref('archivedBy', !isArchived)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  <Archive className="h-4 w-4 text-[var(--text-muted)]" />
                  <span>{isArchived ? 'Unarchive chat' : 'Archive chat'}</span>
                </span>
                <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                  {isArchived ? 'Archived' : 'Active'}
                </span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="w-full px-5 py-3.5 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/5 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Clear messages</span>
                </button>
              ) : (
                <div className="px-5 py-3.5 flex items-center justify-between gap-3 bg-red-500/5">
                  <span className="text-xs font-medium text-red-600 dark:text-red-400">
                    Clear all messages in this chat?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClear(false);
                        onClearChat();
                      }}
                      className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              </div>
            </div>
          )}

          {/* WORKSPACE TAB (Per-chat Content docs & Database tables) */}
          {activeTab === 'workspace' && (
            <div className="space-y-3">
              {workspaceItems.length === 0 ? (
                <EmptyState
                  icon={Table2}
                  title="No docs or tables yet"
                  description="Send Content blocks or create a database table in this conversation to collect them here."
                />
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                  {workspaceItems.map((msg) => {
                    const isDb = Boolean(msg.attachment?.database?.isDatabase);
                    const db = msg.attachment?.database;
                    const doneCount = db ? db.rows.filter((r) => r.done).length : 0;
                    return (
                      <div
                        key={msg.id}
                        className="px-4 py-3.5 hover:bg-[var(--bg-elevated)]/50 transition-colors flex items-center gap-3"
                      >
                        <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                          {isDb ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenPageMessage) {
                              onOpenPageMessage(msg.id);
                              onClose();
                            } else if (onJumpToMessage) {
                              onJumpToMessage(msg.id);
                            }
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                            {extractDocTitle(msg)}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                            {msg.senderName} · {formatSidebarTimestamp(msg.createdAt)}
                            {db ? ` · ${doneCount}/${db.rows.length} done` : ''}
                          </div>
                        </button>
                        {onJumpToMessage && (
                          <button
                            type="button"
                            onClick={() => onJumpToMessage(msg.id)}
                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] shrink-0"
                            title="Jump to message"
                            aria-label="Jump to message"
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: typeof Grid3X3;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] py-14 px-6 text-center space-y-3">
      <div className="mx-auto h-12 w-12 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">{title}</p>
      <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 h-9 px-4 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
        >
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
