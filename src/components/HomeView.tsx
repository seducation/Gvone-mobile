import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckSquare,
  Copy,
  Database,
  FileText,
  Hash,
  ImagePlus,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  MoreHorizontal,
  Plus,
  Star,
  X,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  formatSidebarTimestamp,
  formatTimeShort,
  getConversationDisplay,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser, ProfilePost, UserStatus } from '../types/chat';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import {
  computeTruncatedText,
  formatRelativeAge,
  renderTextWithTimestamps,
  toHandle,
} from './commentText';
import type { ThemeId } from '../lib/themes';
import { FeedMediaImage, PostCard } from './PostCard';
import { ThemePickerButton } from './ThemePicker';
import { BACK_PRIORITY, useRegisterBackHandler } from '../hooks/useAndroidBackNavigation';

const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;

type FeedFilter = 'all' | 'messages' | 'posts' | 'photos';

type FeedItem =
  | { kind: 'post'; id: string; createdAt: string; post: ProfilePost }
  | { kind: 'message'; id: string; createdAt: string; message: ChatMessage; conversation: ChatConversation };

interface HomeViewProps {
  currentUser: ChatUser;
  themeId: ThemeId;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profiles: ChatUser[];
  profilesMap: Map<string, ChatUser>;
  posts?: ProfilePost[];
  statuses?: UserStatus[];
  onOpenChat: (conversationId: string) => void;
  onJumpToMessage?: (conversationId: string, messageId: string) => void;
  onStarMessage?: (messageId: string) => Promise<void>;
  onStartDirect?: (userId: string) => Promise<void>;
  onGoToChats: () => void;
  onGoToThreads?: () => void;
  onGoToProfile?: () => void;
  onOpenNewChat: () => void;
  onOpenSetup: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenPost?: (post: ProfilePost) => void;
  onToggleLikePost?: (postId: string) => void;
  onCreatePost?: (caption: string, file?: File) => Promise<void>;
  onOpenStatusComposer?: () => void;
  onOpenStatusViewer?: (authorId: string) => void;
  onOpenWorkspaceHub?: () => void;
  onOpenCalendar?: () => void;
  openTaskCount?: number;
}

export function HomeView({
  currentUser,
  themeId,
  conversations,
  messages,
  profiles,
  profilesMap,
  posts = [],
  statuses = [],
  onOpenChat,
  onJumpToMessage,
  onStarMessage,
  onStartDirect,
  onGoToChats,
  onGoToThreads,
  onGoToProfile,
  onOpenNewChat,
  onOpenSetup,
  onSelectTheme,
  onOpenPost,
  onToggleLikePost,
  onCreatePost,
  onOpenStatusComposer,
  onOpenStatusViewer,
  onOpenWorkspaceHub,
  onOpenCalendar,
  openTaskCount = 0,
}: HomeViewProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [burstId, setBurstId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useRegisterBackHandler(
    'home-post-composer',
    composerOpen,
    () => setComposerOpen(false),
    BACK_PRIORITY.COMPOSER
  );

  const handleCopyText = (id: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  };

  const triggerLikeBurst = (postId: string, alreadyLiked: boolean) => {
    if (!alreadyLiked) onToggleLikePost?.(postId);
    setBurstId(postId);
    setTimeout(() => setBurstId((cur) => (cur === postId ? null : cur)), 650);
  };

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const conversationsMap = useMemo(() => {
    const map = new Map<string, ChatConversation>();
    for (const c of conversations) map.set(c.id, c);
    return map;
  }, [conversations]);

  const unreadByConv = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of messages) {
      if (
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id)
      ) {
        map.set(m.conversationId, (map.get(m.conversationId) || 0) + 1);
      }
    }
    return map;
  }, [messages, currentUser.id]);

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const n of unreadByConv.values()) sum += n;
    return sum;
  }, [unreadByConv]);

  const starredCount = useMemo(
    () => messages.filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUser.id)).length,
    [messages, currentUser.id]
  );

  const mainConversations = useMemo(
    () => conversations.filter((c) => !isThreadConversation(c) && !c.archivedBy.includes(currentUser.id)),
    [conversations, currentUser.id]
  );

  const threadCount = useMemo(
    () => conversations.filter((c) => isThreadConversation(c)).length,
    [conversations]
  );

  // Unread conversations first, then most recently active (for desktop quick-jump rail)
  const orderedMessagesList = useMemo(() => {
    return [...mainConversations]
      .sort((a, b) => {
        const ua = unreadByConv.get(a.id) || 0;
        const ub = unreadByConv.get(b.id) || 0;
        if (ua > 0 && ub === 0) return -1;
        if (ub > 0 && ua === 0) return 1;
        return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
      })
      .slice(0, 6);
  }, [mainConversations, unreadByConv]);

  const authorsWithPosts = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) set.add(p.authorId);
    return set;
  }, [posts]);

  const activeStatusesByAuthor = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, UserStatus[]>();
    for (const s of statuses) {
      if (new Date(s.expiresAt).getTime() <= now) continue;
      const list = map.get(s.authorId) || [];
      list.push(s);
      map.set(s.authorId, list);
    }
    return map;
  }, [statuses]);

  const myHasActiveStatus = activeStatusesByAuthor.has(currentUser.id);

  const unseenStatusAuthors = useMemo(() => {
    const set = new Set<string>();
    for (const [authorId, list] of activeStatusesByAuthor.entries()) {
      if (authorId === currentUser.id) continue;
      if (list.some((s) => !s.viewedBy.includes(currentUser.id))) {
        set.add(authorId);
      }
    }
    return set;
  }, [activeStatusesByAuthor, currentUser.id]);

  const otherContacts = useMemo(() => {
    return [...profiles]
      .filter((p) => p.id !== currentUser.id)
      .sort((a, b) => {
        const aUnseen = unseenStatusAuthors.has(a.id) ? 1 : 0;
        const bUnseen = unseenStatusAuthors.has(b.id) ? 1 : 0;
        if (aUnseen !== bUnseen) return bUnseen - aUnseen;
        const aStatus = activeStatusesByAuthor.has(a.id) ? 1 : 0;
        const bStatus = activeStatusesByAuthor.has(b.id) ? 1 : 0;
        if (aStatus !== bStatus) return bStatus - aStatus;
        const aPost = authorsWithPosts.has(a.id) ? 1 : 0;
        const bPost = authorsWithPosts.has(b.id) ? 1 : 0;
        if (aPost !== bPost) return bPost - aPost;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 14);
  }, [profiles, currentUser.id, authorsWithPosts, activeStatusesByAuthor, unseenStatusAuthors]);

  // Build message card entries: newest non-deleted message per active conversation
  // plus any unread messages from others so important new messages show immediately as cards.
  const messageFeedItems = useMemo<FeedItem[]>(() => {
    const activeMessages = messages
      .filter((m) => !m.deleted && !m.attachment?.snap?.isSnap)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const seenConvLatest = new Set<string>();
    const picked: FeedItem[] = [];

    for (const msg of activeMessages) {
      const conv = conversationsMap.get(msg.conversationId);
      if (!conv || conv.archivedBy.includes(currentUser.id)) continue;

      const isUnreadFromOther = msg.senderId !== currentUser.id && !msg.readBy.includes(currentUser.id);
      const isLatestForConv = !seenConvLatest.has(msg.conversationId);

      if (isLatestForConv || isUnreadFromOther) {
        seenConvLatest.add(msg.conversationId);
        picked.push({
          kind: 'message',
          id: `msg-${msg.id}`,
          createdAt: msg.createdAt,
          message: msg,
          conversation: conv,
        });
      }
      if (picked.length >= 20) break;
    }
    return picked;
  }, [messages, conversationsMap, currentUser.id]);

  // Unified chronological stream combining Profile Posts + Message Cards
  const unifiedFeed = useMemo<FeedItem[]>(() => {
    const postItems: FeedItem[] = posts.map((post) => ({
      kind: 'post',
      id: `post-${post.id}`,
      createdAt: post.createdAt,
      post,
    }));

    let combined: FeedItem[];
    if (feedFilter === 'messages') {
      combined = messageFeedItems;
    } else if (feedFilter === 'posts') {
      combined = postItems;
    } else if (feedFilter === 'photos') {
      combined = [
        ...postItems.filter((item) => item.kind === 'post' && Boolean(item.post.media?.url)),
        ...messageFeedItems.filter(
          (item) => item.kind === 'message' && item.message.type === 'image' && Boolean(item.message.attachment?.url)
        ),
      ];
    } else {
      combined = [...postItems, ...messageFeedItems];
    }

    return combined.sort((a, b) => {
      // Slightly bubble unread incoming messages when viewing All/Messages
      if (feedFilter === 'all' || feedFilter === 'messages') {
        const aUnread =
          a.kind === 'message' &&
          a.message.senderId !== currentUser.id &&
          !a.message.readBy.includes(currentUser.id);
        const bUnread =
          b.kind === 'message' &&
          b.message.senderId !== currentUser.id &&
          !b.message.readBy.includes(currentUser.id);
        if (aUnread !== bUnread) return aUnread ? -1 : 1;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [posts, messageFeedItems, feedFilter, currentUser.id]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPostError('Please select an image file.');
      return;
    }
    if (file.size > MAX_POST_IMAGE_BYTES) {
      setPostError('Image must be 10 MB or smaller.');
      return;
    }
    setPostError(null);
    setSelectedFile(file);
  };

  const handleCloseComposer = () => {
    setComposerOpen(false);
    setCaption('');
    setSelectedFile(null);
    setPostError(null);
  };

  const handleSubmitPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreatePost) return;
    const trimmed = caption.trim();
    if (!trimmed && !selectedFile) {
      setPostError('Add a photo or write something to share.');
      return;
    }
    setPosting(true);
    setPostError(null);
    try {
      await onCreatePost(trimmed, selectedFile || undefined);
      setCaption('');
      setSelectedFile(null);
      setComposerOpen(false);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not share post.');
    } finally {
      setPosting(false);
    }
  };

  const handlePersonClick = (personId: string) => {
    if (onStartDirect) {
      onStartDirect(personId).catch(() => onOpenNewChat());
    } else {
      onOpenNewChat();
    }
  };

  const handleOpenMessageCard = (conversationId: string, messageId: string) => {
    if (onJumpToMessage) {
      onJumpToMessage(conversationId, messageId);
    } else {
      onOpenChat(conversationId);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)] font-['Roboto',system-ui,-apple-system,sans-serif] pt-safe pb-nav-safe">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8 space-y-6">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
              Gvone
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mt-0.5 truncate">
              {totalUnread > 0
                ? `${totalUnread} new ${totalUnread === 1 ? 'message' : 'messages'} waiting`
                : `Welcome back, ${currentUser.name.split(' ')[0]}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onCreatePost && (
              <button
                type="button"
                onClick={() => setComposerOpen((v) => !v)}
                className="h-9 px-3.5 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Post</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewChat}
              className="h-9 w-9 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
              aria-label="New chat"
              title="New chat"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            <PWAInstallButton compact />
            <ThemePickerButton
              themeId={themeId}
              onSelectTheme={onSelectTheme}
              buttonClassName="h-9 w-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-primary)] hover:opacity-85 transition-opacity"
            />
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-9 w-9 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
              aria-label="Appwrite settings"
              title="Appwrite settings"
            >
              <Database className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Instagram-style Status / Stories Ring Strip */}
        <section aria-label="Statuses">
          <div className="flex items-start gap-4 overflow-x-auto pb-2 pt-1 relay-scroll">
            <div className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (myHasActiveStatus && onOpenStatusViewer) {
                      onOpenStatusViewer(currentUser.id);
                    } else if (onOpenStatusComposer) {
                      onOpenStatusComposer();
                    } else if (onCreatePost) {
                      setComposerOpen(true);
                    } else {
                      onGoToProfile?.();
                    }
                  }}
                  aria-label={myHasActiveStatus ? 'View your status' : 'Add status'}
                  className={`block p-[2.5px] rounded-full transition-transform group-hover:scale-[1.03] ${
                    myHasActiveStatus
                      ? 'bg-gradient-to-tr from-[var(--accent-primary)] to-[var(--accent-secondary)]'
                      : 'bg-transparent'
                  }`}
                >
                  <div className={myHasActiveStatus ? 'rounded-full ring-2 ring-[var(--bg-canvas)]' : ''}>
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.id}
                      src={currentUser.avatarUrl}
                      size="lg"
                    />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenStatusComposer) onOpenStatusComposer();
                    else if (onCreatePost) setComposerOpen(true);
                  }}
                  aria-label="Add new status"
                  title="Add status"
                  className="absolute bottom-0 right-0 h-5 w-5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] ring-2 ring-[var(--bg-canvas)] flex items-center justify-center hover:scale-110 transition-transform"
                >
                  <Plus className="h-3 w-3 stroke-[2.5]" />
                </button>
              </div>
              <span className="text-[11px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate w-full text-center">
                Your status
              </span>
            </div>

            {otherContacts.map((person) => {
              const hasStatus = activeStatusesByAuthor.has(person.id);
              const hasUnseenStatus = unseenStatusAuthors.has(person.id);
              const hasPost = !hasStatus && authorsWithPosts.has(person.id);
              const ringClass = hasUnseenStatus
                ? 'bg-gradient-to-tr from-amber-400 via-rose-500 to-[#00F2FE]'
                : hasStatus
                  ? 'bg-[#D0D7DE] dark:bg-white/20'
                  : hasPost
                    ? 'bg-gradient-to-tr from-[var(--accent-primary)] to-[var(--accent-secondary)]'
                    : 'bg-transparent';
              const showRing = hasStatus || hasPost;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => {
                    if (hasStatus && onOpenStatusViewer) {
                      onOpenStatusViewer(person.id);
                    } else {
                      handlePersonClick(person.id);
                    }
                  }}
                  className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group"
                  title={hasStatus ? `View ${person.name}'s status` : `Message ${person.name}`}
                >
                  <div className={`p-[2.5px] rounded-full transition-transform group-hover:scale-[1.03] ${ringClass}`}>
                    <div className={showRing ? 'rounded-full ring-2 ring-[var(--bg-canvas)]' : ''}>
                      <Avatar
                        name={person.name}
                        seed={person.id}
                        src={person.avatarUrl}
                        size="lg"
                        isOnline={person.isOnline}
                      />
                    </div>
                  </div>
                  <span
                    className={`text-[11px] truncate w-full text-center transition-colors ${
                      hasUnseenStatus
                        ? 'font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] dark:group-hover:text-[#F1F1F1]'
                    }`}
                  >
                    {person.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Main Responsive Two-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 lg:gap-8 items-start">
          {/* Main Column: Unified Feed styled like dark-mode YouTube comment stream */}
          <main className="space-y-4 min-w-0">
            {/* Inline Quick Composer */}
            {composerOpen && onCreatePost && (
              <form
                onSubmit={handleSubmitPost}
                className="panel-enter rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.id}
                      src={currentUser.avatarUrl}
                      size="sm"
                    />
                    <span className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] font-medium">
                      {toHandle(currentUser.name)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseComposer}
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
                    aria-label="Close composer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {previewUrl && (
                  <div className="relative rounded-xl overflow-hidden bg-black/5 dark:bg-black/40 max-h-72 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-full max-h-72 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-black/70 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                      aria-label="Remove image"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <textarea
                  rows={3}
                  maxLength={1000}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Share a photo or thought with your contacts..."
                  className="w-full px-3.5 py-2.5 text-[14px] rounded-xl bg-[var(--bg-canvas)] border border-black/[0.08] dark:border-white/[0.1] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] dark:placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] resize-none"
                />

                {postError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{postError}</p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                      <span>{selectedFile ? 'Change photo' : 'Add photo'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || (!caption.trim() && !selectedFile)}
                    className="h-9 px-5 rounded-full bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-medium inline-flex items-center gap-1.5 transition-opacity disabled:opacity-45"
                  >
                    {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{posting ? 'Sharing...' : 'Post'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Feed Filter Tabs */}
            <div className="flex items-center justify-between gap-3 border-b border-black/[0.08] dark:border-white/[0.1]">
              <nav className="flex items-center gap-5 sm:gap-6 overflow-x-auto" aria-label="Feed filter">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'messages', label: totalUnread > 0 ? `Messages (${totalUnread})` : 'Messages' },
                    { id: 'posts', label: 'Posts' },
                    { id: 'photos', label: 'Photos' },
                  ] as const
                ).map(({ id, label }) => {
                  const active = feedFilter === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFeedFilter(id)}
                      className={`pb-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                        active
                          ? 'border-[var(--text-primary)] text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {unifiedFeed.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div className="mx-auto h-12 w-12 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  {feedFilter === 'messages'
                    ? 'No messages yet'
                    : feedFilter === 'posts'
                    ? 'No profile posts yet'
                    : feedFilter === 'photos'
                    ? 'No photos yet'
                    : 'Your feed is quiet'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
                  {feedFilter === 'messages'
                    ? 'Start a chat with someone above and new messages will appear here.'
                    : 'Share a photo or message to see updates appear right here.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {onCreatePost && !composerOpen && feedFilter !== 'messages' && (
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="h-9 px-4 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Share post</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewChat}
                    className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors inline-flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    <span>New chat</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {unifiedFeed.map((item) => {
                  if (item.kind === 'post') {
                    return (
                      <PostCard
                        key={item.id}
                        post={item.post}
                        author={profilesMap.get(item.post.authorId)}
                        currentUserId={currentUser.id}
                        isCopied={copiedId === item.post.id}
                        showBurst={burstId === item.post.id}
                        onCopy={handleCopyText}
                        onOpenPost={onOpenPost}
                        onToggleLike={onToggleLikePost}
                        onLikeBurst={triggerLikeBurst}
                        onGoToProfile={onGoToProfile}
                        onMessageAuthor={handlePersonClick}
                      />
                    );
                  }

                  return (
                    <FeedMessageRow
                      key={item.id}
                      message={item.message}
                      conversation={item.conversation}
                      currentUserId={currentUser.id}
                      profilesMap={profilesMap}
                      isCopied={copiedId === item.message.id}
                      onCopy={handleCopyText}
                      onOpenMessage={handleOpenMessageCard}
                      onOpenChat={onOpenChat}
                      onStarMessage={onStarMessage}
                    />
                  );
                })}
              </div>
            )}
          </main>

          {/* Desktop Right Rail: Quick-jump inbox + stats */}
          <aside className="hidden lg:block space-y-4 lg:sticky lg:top-6">
            <section className="rounded-2xl bg-[var(--bg-surface)] border border-black/[0.07] dark:border-white/[0.08] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                    Inbox
                  </h2>
                  {totalUnread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-medium tabular-nums flex items-center justify-center">
                      {totalUnread}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onGoToChats}
                  className="text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-80 inline-flex items-center gap-1 transition-opacity shrink-0"
                >
                  <span>All chats</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              {orderedMessagesList.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                    No conversations yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {orderedMessagesList.map((conv) => {
                    const display = getConversationDisplay(conv, currentUser.id, profilesMap);
                    const unread = unreadByConv.get(conv.id) || 0;
                    const isUnread = unread > 0;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => onOpenChat(conv.id)}
                        className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05] ${
                          isUnread ? 'bg-[var(--accent-primary)]/[0.05] dark:bg-[var(--accent-primary)]/[0.07]' : ''
                        }`}
                      >
                        <Avatar
                          name={display.title}
                          seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                          src={display.avatarUrl}
                          size="sm"
                          isGroup={conv.type === 'group'}
                          isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                isUnread
                                  ? 'font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                                  : 'font-normal text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                              }`}
                            >
                              {display.title}
                            </span>
                            <span
                              className={`text-[10.5px] tabular-nums shrink-0 ${
                                isUnread
                                  ? 'font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                                  : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
                              }`}
                            >
                              {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                              {conv.lastMessageText || 'No messages yet'}
                            </span>
                            {isUnread && (
                              <span className="min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[9px] font-medium tabular-nums flex items-center justify-center shrink-0">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {threadCount > 0 && onGoToThreads && (
                <button
                  type="button"
                  onClick={onGoToThreads}
                  className="w-full px-4 py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                    <span>
                      {threadCount} active {threadCount === 1 ? 'thread' : 'threads'}
                    </span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </section>

            {/* Workspace Quick Entry */}
            {(onOpenWorkspaceHub || onOpenCalendar) && (
              <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2 grid grid-cols-2 gap-1.5">
                {onOpenWorkspaceHub && (
                  <button
                    type="button"
                    onClick={onOpenWorkspaceHub}
                    className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center gap-2 text-left transition-colors"
                  >
                    <CheckSquare className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        Tasks &amp; Docs
                      </div>
                      <div className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)]">
                        {openTaskCount} open
                      </div>
                    </div>
                  </button>
                )}
                {onOpenCalendar && (
                  <button
                    type="button"
                    onClick={onOpenCalendar}
                    className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center gap-2 text-left transition-colors"
                  >
                    <CalendarDays className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        Calendar
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                        Events &amp; due
                      </div>
                    </div>
                  </button>
                )}
              </section>
            )}

            {/* Compact Overview Stats */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[var(--bg-surface)] border border-black/[0.07] dark:border-white/[0.08] py-3 text-center">
                <div className="text-lg font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  {mainConversations.length}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">Chats</div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] border border-black/[0.07] dark:border-white/[0.08] py-3 text-center">
                <div className="text-lg font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  {posts.length}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">Posts</div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] border border-black/[0.07] dark:border-white/[0.08] py-3 text-center">
                <div className="text-lg font-medium tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  {starredCount}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">Saved</div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function FeedMessageRow({
  message,
  conversation,
  currentUserId,
  profilesMap,
  isCopied,
  onCopy,
  onOpenMessage,
  onOpenChat,
  onStarMessage,
}: {
  message: ChatMessage;
  conversation: ChatConversation;
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  isCopied: boolean;
  onCopy: (id: string, text: string) => void;
  onOpenMessage: (conversationId: string, messageId: string) => void;
  onOpenChat: (conversationId: string) => void;
  onStarMessage?: (messageId: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useRegisterBackHandler(
    `home-msg-menu-${message.id}`,
    menuOpen,
    () => setMenuOpen(false),
    BACK_PRIORITY.MENU
  );

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const sender = profilesMap.get(message.senderId);
  const senderName = sender?.name || message.senderName || 'Gvone user';
  const senderHandle = toHandle(senderName);
  const relativeAge = formatRelativeAge(message.createdAt);
  const isMe = message.senderId === currentUserId;
  const isUnread = !isMe && !message.readBy.includes(currentUserId);
  const isStarred = message.starredBy.includes(currentUserId);
  const isThread = isThreadConversation(conversation);
  const convDisplay = getConversationDisplay(conversation, currentUserId, profilesMap);
  const contextLabel = isThread
    ? `# ${conversation.title}`
    : conversation.type === 'group'
    ? convDisplay.title
    : isMe
    ? `To ${convDisplay.title}`
    : 'Direct message';
  const hasImage = message.type === 'image' && Boolean(message.attachment?.url);
  const hasFile = message.type === 'file' && Boolean(message.attachment);
  const hasAudio = message.type === 'audio' && Boolean(message.attachment);
  const headingSplit = useMemo(() => {
    if (!message.text) {
      return { subjectText: '', bodyText: '' };
    }
    const normalized = message.text.replace(/\r\n/g, '\n').replace(/^\s*\n/, '');
    const lines = normalized.split('\n');
    const headingMatch = lines[0].trimStart().match(/^(#{1,6})\s+(.+)$/);
    if (!headingMatch) {
      return { subjectText: '', bodyText: message.text };
    }
    let bodyStart = 1;
    while (bodyStart < lines.length && lines[bodyStart].trim() === '') {
      bodyStart += 1;
    }
    return {
      subjectText: headingMatch[2].trim(),
      bodyText: lines.slice(bodyStart).join('\n'),
    };
  }, [message.text]);
  const hasSubjectHeading = Boolean(headingSplit.subjectText);
  const trunc = useMemo(
    () =>
      headingSplit.bodyText
        ? computeTruncatedText(headingSplit.bodyText)
        : { truncated: '', isTruncated: false },
    [headingSplit.bodyText]
  );

  return (
    <article className="py-3.5 flex flex-col gap-2 transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.015] -mx-2 px-2 rounded-lg">
      {/* Top Row: Avatar + @name header and optional # Heading subject line */}
      <div className={`flex gap-3 ${hasSubjectHeading || isUnread ? 'items-start' : 'items-center'}`}>
        <button
          type="button"
          onClick={() => onOpenMessage(conversation.id, message.id)}
          className={`${
            hasSubjectHeading || isUnread ? 'pt-0.5' : ''
          } shrink-0 block p-0 leading-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] dark:focus-visible:ring-[var(--accent-primary)]`}
          aria-label={`Open message from ${senderName}`}
        >
          <Avatar
            name={senderName}
            seed={message.senderId}
            src={sender?.avatarUrl || ''}
            size="sm"
            isOnline={Boolean(sender?.isOnline && !isMe)}
          />
        </button>

        {/* Right of Avatar: unread label, Author Header, optional # Heading */}
        <div className="flex-1 min-w-0">
          {isUnread && (
            <div className="mb-1 text-[11.5px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">
              New message • {contextLabel}
            </div>
          )}

          {/* Author Header */}
          <div className={`flex items-center justify-between gap-2 min-w-0 ${hasSubjectHeading ? 'mb-1' : ''}`}>
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span
              className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] leading-[1.4] font-medium max-w-full truncate"
              title={senderName}
            >
              {senderHandle}
            </span>
            <span
              className="text-[12px] leading-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums shrink-0"
              title={formatTimeShort(message.createdAt)}
            >
              • {relativeAge}
            </span>
            {!isUnread && (
              <span className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                • {contextLabel}
              </span>
            )}
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More message actions"
              aria-expanded={menuOpen}
              className="h-7 w-7 -mr-1.5 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-primary)]/80 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            >
              <MoreHorizontal className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="panel-enter absolute right-0 top-full mt-1 z-30 min-w-[168px] py-1.5 rounded-xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] shadow-xl text-[13px] text-[var(--text-primary)] dark:text-[var(--text-primary)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenMessage(conversation.id, message.id);
                    setMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                >
                  <MessageSquare className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Open in chat</span>
                </button>
                {onStarMessage && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onStarMessage(message.id).catch(() => {});
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        isStarred ? 'text-[#D97706] fill-current' : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span>{isStarred ? 'Unsave' : 'Save'}</span>
                  </button>
                )}
                {message.text && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCopy(message.id, message.text);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    {isCopied ? (
                      <Check className="h-4 w-4 text-[#10B981]" strokeWidth={2} />
                    ) : (
                      <Copy className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                    )}
                    <span>{isCopied ? 'Copied' : 'Copy text'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {hasSubjectHeading && (
          <div className="text-[14px] leading-[1.48] font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] whitespace-pre-wrap break-words text-left">
            {renderTextWithTimestamps(headingSplit.subjectText, `fm-${message.id}-subj`)}
          </div>
        )}
        </div>
      </div>

      {/* Message Body & Actions flush-left directly below profile photo left corner */}
      <div className="w-full min-w-0 pt-0.5 text-left">
        <div className="space-y-2 text-[14px] leading-[1.48] text-[var(--text-primary)] dark:text-[var(--text-primary)]">
          {message.replyPreview && (
            <button
              type="button"
              onClick={() => onOpenMessage(conversation.id, message.id)}
              className="w-full text-left px-3 py-2 rounded-lg bg-black/[0.035] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08]"
            >
              <div className="text-[11.5px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] truncate">
                Replying to {toHandle(message.replySenderName || 'message')}
              </div>
              <div className="text-[12.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                {message.replyPreview}
              </div>
            </button>
          )}

          {headingSplit.bodyText.trim().length > 0 && (
            <div className="w-full text-left whitespace-pre-wrap break-words">
              {trunc.isTruncated && !expanded ? (
                <>
                  {renderTextWithTimestamps(trunc.truncated, `fm-${message.id}-t`)}
                  <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="ml-1 text-[13.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                  >
                    ... Read more
                  </button>
                </>
              ) : (
                <>
                  {renderTextWithTimestamps(headingSplit.bodyText, `fm-${message.id}-f`)}
                  {trunc.isTruncated && (
                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      className="block mt-1 text-[13px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                    >
                      Show less
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {hasImage && (
            <button
              type="button"
              onClick={() => onOpenMessage(conversation.id, message.id)}
              className="block w-full rounded-xl overflow-hidden bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08]"
            >
              <FeedMediaImage
                src={message.attachment!.url}
                alt={message.text || message.attachment!.name || 'Shared photo'}
              />
            </button>
          )}

          {hasFile && (
            <button
              type="button"
              onClick={() => onOpenMessage(conversation.id, message.id)}
              className="w-full max-w-[420px] p-3 rounded-xl bg-black/[0.035] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] flex items-center gap-3 text-left"
            >
              <div className="h-10 w-10 rounded-lg bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                  {message.attachment!.name}
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums">
                  {formatFileSize(message.attachment!.size)}
                </div>
              </div>
            </button>
          )}

          {hasAudio && (
            <button
              type="button"
              onClick={() => onOpenMessage(conversation.id, message.id)}
              className="w-full max-w-[360px] p-3 rounded-xl bg-black/[0.035] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] flex items-center gap-3 text-left"
            >
              <div className="h-9 w-9 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] flex items-center justify-center shrink-0">
                <Mic className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                  Voice message
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums">
                  {formatDuration(message.attachment?.duration)}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Action Row */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => onOpenMessage(conversation.id, message.id)}
              aria-label="Reply to message"
              title="Reply"
              className="inline-flex items-center gap-1.5 py-1 pr-1 rounded-full text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white transition-colors"
            >
              <MessageSquare className="h-[15.5px] w-[15.5px]" strokeWidth={1.65} />
            </button>

            {onStarMessage && (
              <button
                type="button"
                onClick={() => {
                  onStarMessage(message.id).catch(() => {});
                }}
                aria-pressed={isStarred}
                aria-label={isStarred ? 'Unsave message' : 'Save message'}
                title={isStarred ? 'Saved' : 'Save'}
                className={`inline-flex items-center gap-1 py-1 px-0.5 rounded-full transition-colors ${
                  isStarred
                    ? 'text-[#D97706]'
                    : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                }`}
              >
                <Star className={`h-[15.5px] w-[15.5px] ${isStarred ? 'fill-current' : ''}`} strokeWidth={1.65} />
              </button>
            )}

            {message.text && (
              <button
                type="button"
                onClick={() => onCopy(message.id, message.text)}
                aria-label="Copy message text"
                title={isCopied ? 'Copied' : 'Copy text'}
                className="inline-flex items-center py-1 px-0.5 rounded-full text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
              >
                {isCopied ? (
                  <Check className="h-[15px] w-[15px] text-[#10B981]" strokeWidth={2} />
                ) : (
                  <Copy className="h-[15px] w-[15px]" strokeWidth={1.65} />
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenChat(conversation.id)}
            className="text-[12px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            {isUnread ? 'View unread' : 'Open chat'}
          </button>
        </div>
      </div>
    </article>
  );
}

