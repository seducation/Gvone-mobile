import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Database,
  Hash,
  MessageSquarePlus,
  Pin,
  Rss,
  Search,
  Star,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getAvatarColorClass,
  getConversationDisplay,
  getInitials,
  getThreadParentId,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type { ChatSortMode } from '../lib/productivity';
import type {
  ChatConversation,
  ChatFilterTab,
  ChatMessage,
  ChatUser,
  TransportMode,
  TypingState,
} from '../types/chat';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import type { ThemeId } from '../lib/themes';
import { Avatar } from './Avatar';
import { ProfileDrawer } from './ProfileDrawer';
import { ThemePickerButton } from './ThemePicker';
import { BACK_PRIORITY, useRegisterBackHandler } from '../hooks/useAndroidBackNavigation';

interface SidebarProps {
  currentUser: ChatUser;
  mode: TransportMode;
  projectId: string;
  connected: boolean;
  themeId: ThemeId;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilesMap: Map<string, ChatUser>;
  typingByConversation: Map<string, TypingState[]>;
  activeConversationId: string | null;
  starredMessages: ChatMessage[];
  savedProfiles: SavedProfileEntry[];
  switchingProfileId?: string | null;
  followedThreadIds?: Set<string>;
  threadSortModes?: Record<string, ChatSortMode>;
  threadOrders?: Record<string, string[]>;
  onToggleFollowThread?: (threadId: string) => void;
  onSelectConversation: (conversationId: string) => void;
  onOpenNewChat: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenSetup: () => void;
  onUpdateProfile: (name: string, about: string) => Promise<void>;
  onSwitchProfile: (profile: SavedProfileEntry) => Promise<void>;
  onAddAccount: () => Promise<void>;
  onRemoveSavedProfile: (profileId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onSnapProfile?: (conversation: ChatConversation) => void;
  onOpenGlobalSearch?: () => void;
  notificationsEnabled?: boolean;
  onToggleNotifications?: () => void;
  showNotificationPrompt?: boolean;
  onEnableSystemNotifications?: () => void;
  onDismissNotificationPrompt?: () => void;
  onSignOut: () => Promise<void>;
}

function ThreadSenderAvatar({
  src,
  name,
  seed,
}: {
  src?: string;
  name?: string;
  seed?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!name) {
    return (
      <span
        className="h-6 w-6 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <Hash className="h-3 w-3" strokeWidth={2} />
      </span>
    );
  }

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-6 w-6 rounded-full object-cover bg-[var(--bg-elevated)] shrink-0"
      />
    );
  }

  const colorClass = getAvatarColorClass(seed || name);
  return (
    <span
      className={`h-6 w-6 rounded-full flex items-center justify-center text-[9.5px] font-semibold shrink-0 ${colorClass}`}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
}

const FILTER_TABS: { id: ChatFilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'groups', label: 'Groups' },
  { id: 'archived', label: 'Archived' },
];

export function Sidebar({
  currentUser,
  mode,
  projectId,
  connected,
  themeId,
  conversations,
  messages,
  profilesMap,
  typingByConversation,
  activeConversationId,
  starredMessages,
  savedProfiles,
  switchingProfileId,
  followedThreadIds,
  threadSortModes,
  threadOrders,
  onToggleFollowThread,
  onSelectConversation,
  onOpenNewChat,
  onSelectTheme,
  onOpenSetup,
  onUpdateProfile,
  onSwitchProfile,
  onAddAccount,
  onRemoveSavedProfile,
  onJumpToMessage,
  onSnapProfile,
  onOpenGlobalSearch,
  notificationsEnabled = true,
  onToggleNotifications,
  showNotificationPrompt = false,
  onEnableSystemNotifications,
  onDismissNotificationPrompt,
  onSignOut,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ChatFilterTab>('all');
  const [drawer, setDrawer] = useState<'none' | 'profile' | 'starred'>('none');
  const [expandedUnfollowed, setExpandedUnfollowed] = useState<Set<string>>(() => new Set());
  const followedSet = followedThreadIds || new Set<string>();

  useRegisterBackHandler(
    'sidebar-drawer',
    drawer !== 'none',
    () => setDrawer('none'),
    BACK_PRIORITY.DRAWER
  );

  const toggleExpandUnfollowed = (parentId: string) => {
    setExpandedUnfollowed((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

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

  const threadMetaByParent = useMemo(() => {
    const map = new Map<string, { count: number; unread: number }>();
    for (const c of conversations) {
      const parentId = getThreadParentId(c);
      if (!parentId) continue;
      const cur = map.get(parentId) || { count: 0, unread: 0 };
      cur.count += 1;
      cur.unread += unreadByConv.get(c.id) || 0;
      map.set(parentId, cur);
    }
    return map;
  }, [conversations, unreadByConv]);

  const threadsByParent = useMemo(() => {
    const map = new Map<string, ChatConversation[]>();
    for (const c of conversations) {
      const parentId = getThreadParentId(c);
      if (!parentId) continue;
      const list = map.get(parentId) || [];
      list.push(c);
      map.set(parentId, list);
    }
    for (const [parentId, list] of map.entries()) {
      const sortMode = threadSortModes?.[parentId] || 'timestamp';
      const orderList = sortMode === 'arranged' ? threadOrders?.[parentId] || [] : [];
      const orderIndex =
        orderList.length > 0 ? new Map(orderList.map((id, idx) => [id, idx])) : null;
      list.sort((a, b) => {
        if (orderIndex && orderIndex.size > 0) {
          const ai = orderIndex.has(a.id) ? orderIndex.get(a.id)! : Number.MAX_SAFE_INTEGER;
          const bi = orderIndex.has(b.id) ? orderIndex.get(b.id)! : Number.MAX_SAFE_INTEGER;
          if (ai !== bi) return ai - bi;
        }
        const af = followedSet.has(a.id) ? 1 : 0;
        const bf = followedSet.has(b.id) ? 1 : 0;
        if (af !== bf) return bf - af;
        const au = (unreadByConv.get(a.id) || 0) > 0 ? 1 : 0;
        const bu = (unreadByConv.get(b.id) || 0) > 0 ? 1 : 0;
        if (au !== bu) return bu - au;
        return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
      });
    }
    return map;
  }, [conversations, followedSet, unreadByConv, threadSortModes, threadOrders]);

  const lastSenderByConv = useMemo(() => {
    const map = new Map<string, { senderId: string; senderName: string; createdAt: string }>();
    for (const m of messages) {
      if (m.deleted || m.attachment?.snap?.isSnap) continue;
      const cur = map.get(m.conversationId);
      if (!cur || m.createdAt.localeCompare(cur.createdAt) > 0) {
        map.set(m.conversationId, {
          senderId: m.senderId,
          senderName: m.senderName,
          createdAt: m.createdAt,
        });
      }
    }
    return map;
  }, [messages]);

  const snapStatusByConv = useMemo(() => {
    const map = new Map<string, 'unopened' | 'replay' | 'sent'>();
    for (const m of messages) {
      if (m.deleted) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
      if (m.senderId === currentUser.id) {
        if (!map.has(m.conversationId)) {
          map.set(m.conversationId, 'sent');
        }
        continue;
      }
      const views = snap.views[currentUser.id] || 0;
      const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
      if (views === 0) {
        map.set(m.conversationId, 'unopened');
      } else if (views === 1 && !replayed && map.get(m.conversationId) !== 'unopened') {
        map.set(m.conversationId, 'replay');
      }
    }
    return map;
  }, [messages, currentUser.id]);

  const normalizedQuery = search.trim().toLowerCase();

  const filteredConversations = useMemo(() => {
    return conversations
      .filter((conv) => {
        if (isThreadConversation(conv)) return false;
        const isArchived = conv.archivedBy.includes(currentUser.id);
        if (filter === 'archived') {
          if (!isArchived) return false;
        } else if (isArchived) {
          return false;
        }
        const childThreads = threadsByParent.get(conv.id) || [];
        if (filter === 'unread') {
          const parentUnread = unreadByConv.get(conv.id) || 0;
          const threadUnread = childThreads.some((t) => (unreadByConv.get(t.id) || 0) > 0);
          if (!parentUnread && !threadUnread) return false;
        }
        if (filter === 'groups' && conv.type !== 'group') return false;
        if (!normalizedQuery) return true;
        const display = getConversationDisplay(conv, currentUser.id, profilesMap);
        const parentMatch =
          display.title.toLowerCase().includes(normalizedQuery) ||
          conv.lastMessageText.toLowerCase().includes(normalizedQuery);
        const childMatch = childThreads.some(
          (t) =>
            t.title.toLowerCase().includes(normalizedQuery) ||
            t.lastMessageText.toLowerCase().includes(normalizedQuery)
        );
        return parentMatch || childMatch;
      })
      .sort((a, b) => {
        const aPinned = a.pinnedBy.includes(currentUser.id) ? 1 : 0;
        const bPinned = b.pinnedBy.includes(currentUser.id) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
      });
  }, [
    conversations,
    currentUser.id,
    filter,
    profilesMap,
    normalizedQuery,
    threadsByParent,
    unreadByConv,
  ]);

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const count of unreadByConv.values()) sum += count;
    return sum;
  }, [unreadByConv]);

  return (
    <aside className="relative w-full h-full bg-[var(--bg-surface)] border-r border-black/[0.07] dark:border-white/[0.07] flex flex-col">
      {/* Header */}
      <div className="pt-safe bg-[var(--bg-surface)] border-b border-black/[0.07] dark:border-white/[0.07] shrink-0">
      <div className="h-[56px] px-3.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDrawer('profile')}
          className="flex items-center gap-2.5 min-w-0 rounded-lg px-1.5 py-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] active:scale-[0.99] transition-all"
          title="Profile & account"
        >
          <Avatar
            name={currentUser.name}
            seed={currentUser.id}
            src={currentUser.avatarUrl}
            size="sm"
            isOnline={connected}
          />
          <span className="font-display font-semibold text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
            {currentUser.name}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNewChat}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title="New chat, group, or RSS feed"
            aria-label="New chat"
          >
            <MessageSquarePlus className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setDrawer('starred')}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title="Starred messages"
            aria-label="Starred messages"
          >
            <Star className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          {onToggleNotifications && (
            <button
              type="button"
              onClick={onToggleNotifications}
              className={`h-8 w-8 rounded-lg flex items-center justify-center active:scale-95 transition-all ${
                notificationsEnabled
                  ? 'text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
              title={notificationsEnabled ? 'Chat alerts on (click to silence)' : 'Chat alerts off (click to enable)'}
              aria-label={notificationsEnabled ? 'Silence chat message alerts' : 'Enable chat message alerts'}
              aria-pressed={notificationsEnabled}
            >
              {notificationsEnabled ? (
                <Bell className="h-[17px] w-[17px]" strokeWidth={1.75} />
              ) : (
                <BellOff className="h-[17px] w-[17px]" strokeWidth={1.75} />
              )}
            </button>
          )}
          <ThemePickerButton
            themeId={themeId}
            onSelectTheme={onSelectTheme}
            align="right"
            buttonClassName="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
          />
          <button
            type="button"
            onClick={onOpenSetup}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title={mode === 'appwrite' ? 'Appwrite settings' : 'Connect Appwrite'}
            aria-label="Appwrite settings"
          >
            <Database className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
        </div>
      </div>
      </div>

      {/* Search + Segmented Filter Bar */}
      <div className="px-3 pt-3 pb-2.5 space-y-2.5 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] dark:text-[var(--text-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter conversations..."
              className="w-full pl-8.5 pr-8 py-1.5 text-[13px] rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-transparent dark:border-white/[0.07] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none focus:border-[var(--accent-primary)]/60 dark:focus:border-[var(--accent-primary)]/50 focus:ring-2 focus:ring-[var(--accent-primary)]/15 dark:focus:ring-[var(--accent-primary)]/15 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="h-6 w-6 rounded-md flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              title="Global search (⌘K / Ctrl+K)"
              aria-label="Open global search"
              className="h-[34px] px-2 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-transparent dark:border-white/[0.07] hover:border-[var(--accent-primary)]/50 dark:hover:border-[#00F2FE]/40 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span className="hidden md:inline font-mono text-[10px]">⌘K</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-black/[0.04] dark:border-white/[0.05]">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`flex-1 min-h-[34px] py-1.5 px-1.5 rounded-md text-[11.5px] font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
                {tab.id === 'unread' && totalUnread > 0 ? ` (${totalUnread})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {showNotificationPrompt && onEnableSystemNotifications && (
        <div className="mx-2 mt-2 px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" strokeWidth={2} />
            <span className="text-[11.5px] font-medium text-[var(--text-primary)] truncate">
              Allow pop-up chat alerts
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onEnableSystemNotifications}
              className="h-6 px-2.5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-[11px] font-semibold hover:opacity-90 active:scale-95 transition-all"
            >
              Allow
            </button>
            {onDismissNotificationPrompt && (
              <button
                type="button"
                onClick={onDismissNotificationPrompt}
                className="h-6 w-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/10 dark:hover:bg-white/10"
                aria-label="Dismiss alert prompt"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto relay-scroll pt-1.5 pb-nav-safe md:pb-2 px-2 space-y-0.5">
        {filteredConversations.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              {filter === 'all' && !search
                ? 'No conversations yet'
                : 'No chats match this view'}
            </p>
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
              {filter === 'all' && !search
                ? 'Start a direct message, group chat, or RSS feed bot to begin.'
                : 'Try switching filters or clearing your search query.'}
            </p>
            {filter === 'all' && !search && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold transition-all active:scale-[0.98]"
              >
                New conversation
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const display = getConversationDisplay(conv, currentUser.id, profilesMap);
            const active = conv.id === activeConversationId;
            const unread = unreadByConv.get(conv.id) || 0;
            const isPinned = conv.pinnedBy.includes(currentUser.id);
            const isMuted = conv.mutedBy.includes(currentUser.id);
            const typing = typingByConversation.get(conv.id) || [];
            const lastByMe = conv.lastMessageSenderId === currentUser.id && Boolean(conv.lastMessageText);
            const snapStatus = snapStatusByConv.get(conv.id) || null;

            const allChildThreads = threadsByParent.get(conv.id) || [];
            const isParentExpanded = expandedUnfollowed.has(conv.id);
            const visibleThreads = allChildThreads.filter((t) => {
              const isFollowed = followedSet.has(t.id);
              const isThreadActive = t.id === activeConversationId;
              const threadUnread = unreadByConv.get(t.id) || 0;
              if (normalizedQuery) {
                return (
                  t.title.toLowerCase().includes(normalizedQuery) ||
                  t.lastMessageText.toLowerCase().includes(normalizedQuery) ||
                  isFollowed ||
                  isThreadActive
                );
              }
              if (filter === 'unread' && threadUnread > 0) return true;
              if (isParentExpanded) return true;
              return isFollowed || isThreadActive;
            });
            const hiddenUnfollowedCount = allChildThreads.length - visibleThreads.length;
            const hasUnfollowed = allChildThreads.some((t) => !followedSet.has(t.id));
            const showExpandRow = !normalizedQuery && (hiddenUnfollowedCount > 0 || (isParentExpanded && hasUnfollowed));
            const hasConnectorBranch = visibleThreads.length > 0 || showExpandRow;

            return (
              <div
                key={conv.id}
                className="w-full rounded-xl"
              >
                {/* Parent Chat / Group Row (36px circular avatar + downward vertical spine) */}
                <div
                  className={`relative w-full px-2.5 py-2 rounded-xl flex items-start gap-2.5 transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--accent-soft)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'hover:bg-[var(--bg-elevated)] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {hasConnectorBranch && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[28px] -translate-x-1/2 top-[44px] bottom-0 w-[1.5px] bg-[var(--thread-line)]"
                    />
                  )}

                  {isBotConversation(conv) ? (
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      aria-label={`Open AI bot ${display.title}`}
                      className="relative z-10 h-9 w-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary)]/20 flex items-center justify-center shrink-0 hover:opacity-90 transition-colors active:scale-95"
                    >
                      <Bot className="h-[17px] w-[17px]" strokeWidth={1.8} />
                    </button>
                  ) : isRssConversation(conv) ? (
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      aria-label={`Open RSS feed ${display.title}`}
                      className="relative z-10 h-9 w-9 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0 hover:bg-amber-500/20 transition-colors active:scale-95"
                    >
                      <Rss className="h-[16px] w-[16px]" strokeWidth={1.8} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSnapProfile) onSnapProfile(conv);
                        else onSelectConversation(conv.id);
                      }}
                      title={
                        snapStatus === 'unopened'
                          ? 'New Snap — tap to view'
                          : snapStatus === 'replay'
                          ? 'Tap to replay Snap (1 left)'
                          : snapStatus === 'sent'
                          ? 'Snap sent — tap to view'
                          : 'Tap to send a Snap'
                      }
                      aria-label={
                        snapStatus === 'unopened'
                          ? `Open Snap from ${display.title}`
                          : snapStatus === 'replay'
                          ? `Replay Snap from ${display.title}`
                          : snapStatus === 'sent'
                          ? `View your sent Snap to ${display.title}`
                          : `Send Snap to ${display.title}`
                      }
                      className={`relative z-10 rounded-full shrink-0 transition-transform active:scale-95 ${
                        snapStatus === 'unopened'
                          ? 'p-[2px] bg-gradient-to-tr from-[var(--accent-primary)] via-rose-500 to-amber-400'
                          : snapStatus === 'replay'
                          ? 'p-[2px] ring-2 ring-dashed ring-rose-400/90'
                          : snapStatus === 'sent'
                          ? 'p-[2px] bg-gradient-to-tr from-[var(--accent-primary)] to-[var(--accent-secondary)]'
                          : 'hover:ring-2 hover:ring-[var(--accent-primary)]/60'
                      }`}
                    >
                      <div
                        className={
                          snapStatus === 'unopened' || snapStatus === 'sent'
                            ? 'rounded-full ring-2 ring-[var(--bg-surface)]'
                            : ''
                        }
                      >
                        <Avatar
                          name={display.title}
                          seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                          src={display.avatarUrl}
                          size="sm"
                          isGroup={conv.type === 'group'}
                          isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                        />
                      </div>
                      {snapStatus && (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] flex items-center justify-center ${
                            snapStatus === 'unopened'
                              ? 'bg-rose-500'
                              : snapStatus === 'replay'
                              ? 'bg-rose-400'
                              : 'bg-[var(--accent-primary)]'
                          }`}
                        />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex-1 min-w-0 text-left pt-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                          {display.title}
                          {display.peer?.id === currentUser.id && conv.type === 'direct' ? ' (You)' : ''}
                        </span>
                        {snapStatus && (
                          <span
                            className={`text-[10px] font-medium shrink-0 ${
                              snapStatus === 'unopened'
                                ? 'text-rose-500 dark:text-rose-400'
                                : snapStatus === 'replay'
                                ? 'text-rose-400'
                                : 'text-[var(--accent-primary)]'
                            }`}
                          >
                            {snapStatus === 'unopened'
                              ? '· New Snap'
                              : snapStatus === 'replay'
                              ? '· Replay'
                              : '· Snap'}
                          </span>
                        )}
                      </span>
                      <span
                        className={`text-[10.5px] font-mono tabular-nums shrink-0 ${
                          unread > 0
                            ? 'text-[var(--accent-primary)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        {typing.length > 0 ? (
                          <span className="text-[12.5px] font-medium text-[#059669] dark:text-[#10B981] truncate">
                            {conv.type === 'group'
                              ? `${typing[0].userName} is typing...`
                              : 'typing...'}
                          </span>
                        ) : (
                          <>
                            {lastByMe && (
                              conv.lastMessageStatus === 'read' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                              ) : conv.lastMessageStatus === 'delivered' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                              )
                            )}
                            <span className="text-[12.5px] text-[var(--text-secondary)] truncate">
                              {conv.lastMessageText || 'No messages yet'}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(() => {
                          const meta = threadMetaByParent.get(conv.id);
                          if (!meta || meta.count === 0) return null;
                          return (
                            <span
                              title={`${meta.count} ${meta.count === 1 ? 'thread' : 'threads'}`}
                              className={`inline-flex items-center gap-0.5 text-[10.5px] font-mono tabular-nums ${
                                meta.unread > 0
                                  ? 'text-[#059669] dark:text-[#10B981] font-medium'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              <Hash className="h-2.5 w-2.5" />
                              {meta.count}
                            </span>
                          );
                        })()}
                        {isMuted && <VolumeX className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                        {isPinned && <Pin className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                        {unread > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10.5px] font-semibold tabular-nums flex items-center justify-center">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                </div>

                {/* Nested Secondary Threads (curved L-shaped connector -> 24px circular avatar) */}
                {visibleThreads.map((thread, idx) => {
                  const hasNext = idx < visibleThreads.length - 1 || showExpandRow;
                  const threadActive = thread.id === activeConversationId;
                  const threadUnread = unreadByConv.get(thread.id) || 0;
                  const isFollowed = followedSet.has(thread.id);
                  const lastMeta = lastSenderByConv.get(thread.id);
                  const senderId = lastMeta?.senderId || thread.lastMessageSenderId || '';
                  const senderProfile = senderId ? profilesMap.get(senderId) : undefined;
                  const senderName = senderProfile?.name || lastMeta?.senderName || '';
                  const senderAvatar = senderProfile?.avatarUrl || '';
                  const senderFirst = senderName ? senderName.split(' ')[0] : '';

                  return (
                    <div
                      key={thread.id}
                      className="group relative flex items-stretch"
                    >
                      {/* Connector Gutter: vertical spine + curved L-shaped elbow */}
                      <div className="w-[48px] shrink-0 relative" aria-hidden="true">
                        {hasNext && (
                          <span className="pointer-events-none absolute left-[28px] -translate-x-1/2 top-0 bottom-0 w-[1.5px] bg-[var(--thread-line)]" />
                        )}
                        <span className="pointer-events-none absolute left-[28px] -translate-x-[0.75px] top-0 h-[20.5px] w-[20px] border-l-[1.5px] border-b-[1.5px] border-[var(--thread-line)] rounded-bl-[12px]" />
                      </div>

                      {/* Nested Thread Row terminating at 24px circular avatar */}
                      <div
                        className={`flex-1 min-w-0 my-[1px] pl-1.5 pr-2.5 py-[7px] rounded-xl flex items-start gap-2.5 transition-colors duration-150 ${
                          threadActive
                            ? 'bg-[var(--accent-soft)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'hover:bg-[var(--bg-elevated)] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectConversation(thread.id)}
                          className="shrink-0 mt-[1px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                          aria-label={`Open thread ${thread.title}`}
                        >
                          <ThreadSenderAvatar
                            src={senderAvatar}
                            name={senderName || undefined}
                            seed={senderId || thread.id}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectConversation(thread.id)}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[13px] truncate leading-tight ${
                                threadUnread > 0 || threadActive
                                  ? 'font-medium text-[var(--text-primary)]'
                                  : isFollowed
                                  ? 'font-medium text-[var(--text-primary)]/90'
                                  : 'font-normal text-[var(--text-secondary)]'
                              }`}
                            >
                              {thread.title}
                            </span>
                            <span
                              className={`text-[10px] font-mono tabular-nums shrink-0 ${
                                threadUnread > 0
                                  ? 'text-[var(--accent-primary)] font-medium'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {formatSidebarTimestamp(thread.lastMessageAt || thread.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-[11.5px] text-[var(--text-secondary)] truncate leading-snug">
                              {thread.lastMessageText
                                ? senderFirst
                                  ? `${senderFirst} · ${thread.lastMessageText}`
                                  : thread.lastMessageText
                                : 'No messages yet'}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {threadUnread > 0 && (
                                <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[9.5px] font-semibold tabular-nums flex items-center justify-center">
                                  {threadUnread}
                                </span>
                              )}
                            </span>
                          </div>
                        </button>

                        {onToggleFollowThread && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFollowThread(thread.id);
                            }}
                            title={isFollowed ? 'Unfollow thread' : 'Follow thread'}
                            aria-label={isFollowed ? `Unfollow ${thread.title}` : `Follow ${thread.title}`}
                            aria-pressed={isFollowed}
                            className={`h-6 w-6 mt-0.5 rounded-full flex items-center justify-center shrink-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                              isFollowed
                                ? 'text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]'
                                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            <Bell className={`h-3.5 w-3.5 ${isFollowed ? 'fill-current' : ''}`} strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Quiet bottom branch link to expand / collapse unfollowed threads */}
                {showExpandRow && (
                  <div className="relative flex items-stretch">
                    <div className="w-[48px] shrink-0 relative" aria-hidden="true">
                      <span className="pointer-events-none absolute left-[28px] -translate-x-[0.75px] top-0 h-[16px] w-[20px] border-l-[1.5px] border-b-[1.5px] border-[var(--thread-line)] rounded-bl-[10px]" />
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleExpandUnfollowed(conv.id)}
                      className="flex-1 min-w-0 py-1.5 pl-1.5 pr-2.5 text-left inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      {hiddenUnfollowedCount > 0 ? (
                        <>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">
                            Show {hiddenUnfollowedCount}{' '}
                            {visibleThreads.length > 0 ? 'other ' : ''}
                            {hiddenUnfollowedCount === 1 ? 'thread' : 'threads'}
                          </span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">
                            Hide {allChildThreads.some((t) => followedSet.has(t.id)) ? 'other ' : ''}threads
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Quiet Workspace Footer */}
      <button
        type="button"
        onClick={onOpenSetup}
        className="h-9 px-3.5 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition-colors shrink-0"
      >
        <span className="truncate font-mono text-[10.5px]">
          {mode === 'appwrite'
            ? `Appwrite · ${projectId || 'Configure'}`
            : 'Local room · Configure Appwrite'}
        </span>
        <span
          className={`tabular-nums shrink-0 font-medium ${
            connected ? 'text-[#059669] dark:text-[#10B981]' : 'text-amber-500'
          }`}
        >
          {connected ? 'Synced' : 'Reconnecting'}
        </span>
      </button>

      {/* Slide-over Profile / Starred Drawer */}
      <ProfileDrawer
        open={drawer !== 'none'}
        view={drawer === 'starred' ? 'starred' : 'profile'}
        user={currentUser}
        mode={mode}
        projectId={projectId}
        starredMessages={starredMessages}
        savedProfiles={savedProfiles}
        switchingProfileId={switchingProfileId}
        onClose={() => setDrawer('none')}
        onUpdateProfile={onUpdateProfile}
        onSwitchProfile={onSwitchProfile}
        onAddAccount={onAddAccount}
        onRemoveSavedProfile={onRemoveSavedProfile}
        onJumpToMessage={onJumpToMessage}
        onOpenSetup={() => {
          setDrawer('none');
          onOpenSetup();
        }}
        onSignOut={onSignOut}
      />
    </aside>
  );
}
