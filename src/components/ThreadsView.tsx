import { useEffect, useRef } from 'react';
import { Bell, CalendarDays, Check, Hash, Heart, Image as ImageIcon, Pin, Rss } from 'lucide-react';
import {
  formatSidebarTimestamp,
  getConversationDisplay,
  getThreadParentId,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import { toIsoDateKey } from '../lib/productivity';
import type {
  CalendarEvent,
  ChatConversation,
  ChatMessage,
  ChatUser,
  ScheduledMessage,
} from '../types/chat';
import { Avatar } from './Avatar';
import { ThreadsCalendar } from './ThreadsCalendar';

interface ThreadsViewProps {
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  scheduledMessages?: ScheduledMessage[];
  calendarEvents?: CalendarEvent[];
  profilesMap: Map<string, ChatUser>;
  followedThreadIds: Set<string>;
  subTabOverride?: 'threads' | 'calendar' | null;
  onSubTabOverrideHandled?: () => void;
  onToggleFollowThread: (threadId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onOpenChat: (conversationId: string) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onOpenNewEvent?: (dateKey: string) => void;
  onEditEvent?: (event: CalendarEvent) => void;
  onToggleTaskDone?: (messageId: string, rowId: string, done: boolean) => void;
  onOpenPageMessage?: (messageId: string) => void;
}

export function ThreadsView({
  currentUserId,
  conversations,
  messages,
  scheduledMessages = [],
  calendarEvents = [],
  profilesMap,
  followedThreadIds,
  subTabOverride = null,
  onSubTabOverrideHandled,
  onToggleFollowThread,
  onJumpToMessage,
  onOpenChat,
  onPreviewImage,
  onOpenNewEvent,
  onEditEvent,
  onToggleTaskDone,
  onOpenPageMessage,
}: ThreadsViewProps) {
  const calendarSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!subTabOverride) return;
    if (subTabOverride === 'calendar') {
      calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    onSubTabOverrideHandled?.();
  }, [subTabOverride, onSubTabOverrideHandled]);

  const todayKey = toIsoDateKey(new Date());
  const todayItemCount =
    calendarEvents.filter((e) => e.date === todayKey).length +
    scheduledMessages.filter((s) => {
      const d = new Date(s.sendAt);
      return !Number.isNaN(d.getTime()) && toIsoDateKey(d) === todayKey;
    }).length +
    messages.reduce((acc, m) => {
      if (m.deleted || !m.attachment?.database?.isDatabase) return acc;
      return acc + m.attachment.database.rows.filter((r) => r.date === todayKey && !r.done).length;
    }, 0);

  const convMap = new Map(conversations.map((c) => [c.id, c]));
  const activeThreads = conversations
    .filter((c) => isThreadConversation(c))
    .sort((a, b) => {
      const af = followedThreadIds.has(a.id) ? 1 : 0;
      const bf = followedThreadIds.has(b.id) ? 1 : 0;
      if (af !== bf) return bf - af;
      return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
    });
  const followedConversations = conversations
    .filter((c) => !isThreadConversation(c) && followedThreadIds.has(c.id))
    .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
  const pinnedConversations = conversations.filter(
    (c) => !isThreadConversation(c) && c.pinnedBy.includes(currentUserId)
  );
  const starredMessages = messages
    .filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUserId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sharedPhotos = messages
    .filter((m) => !m.deleted && !m.attachment?.snap?.isSnap && m.type === 'image' && m.attachment?.url)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12);

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)] pt-safe pb-nav-safe">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 pt-5 sm:pt-10 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Threads &amp; Calendar
            </h1>
            <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Schedule, events, active threads, pinned chats, starred messages, and shared photos in one place.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] font-mono tabular-nums shrink-0">
            <span>{activeThreads.length} threads</span>
            <span className="opacity-40">·</span>
            <span>{todayItemCount} today</span>
          </div>
        </header>

        {/* Calendar Section */}
        <section ref={calendarSectionRef} id="threads-calendar-section" className="space-y-3 scroll-mt-6">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.7} />
            Calendar &amp; upcoming
          </h2>
          <ThreadsCalendar
            currentUserId={currentUserId}
            conversations={conversations}
            messages={messages}
            scheduledMessages={scheduledMessages}
            calendarEvents={calendarEvents}
            profilesMap={profilesMap}
            onOpenNewEvent={(dateKey) => onOpenNewEvent?.(dateKey)}
            onEditEvent={(ev) => onEditEvent?.(ev)}
            onToggleTaskDone={(msgId, rowId, done) => onToggleTaskDone?.(msgId, rowId, done)}
            onOpenPageMessage={(msgId) => onOpenPageMessage?.(msgId)}
            onOpenChat={onOpenChat}
          />
        </section>

        <div className="h-px bg-[var(--border-subtle)] dark:bg-white/[0.08]" />

        {/* Threads & Saved Sections */}
        <div className="space-y-8">
        {/* Active Conversation Threads */}
        {activeThreads.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
              <Hash className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
              Active threads
            </h2>
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {activeThreads.map((thread) => {
                const parentId = getThreadParentId(thread);
                const parent = parentId ? convMap.get(parentId) : undefined;
                const parentDisplay = parent ? getConversationDisplay(parent, currentUserId, profilesMap) : null;
                const isFollowed = followedThreadIds.has(thread.id);
                return (
                  <div
                    key={thread.id}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChat(thread.id)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Hash className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {thread.title || 'Untitled thread'}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                            {formatSidebarTimestamp(thread.lastMessageAt || thread.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {parentDisplay ? `${parentDisplay.title} · ` : ''}
                          {thread.lastMessageText || 'No messages yet'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFollowThread(thread.id);
                      }}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                        isFollowed
                          ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90'
                          : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {isFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                      {isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Followed Chats, Groups & RSS Feeds */}
        {followedConversations.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" strokeWidth={1.6} />
              Following
            </h2>
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {followedConversations.map((conv) => {
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                const isRss = isRssConversation(conv);
                return (
                  <div
                    key={conv.id}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChat(conv.id)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      {isRss ? (
                        <div className="h-10 w-10 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <Rss className="h-4.5 w-4.5" />
                        </div>
                      ) : (
                        <Avatar
                          name={display.title}
                          seed={display.peer?.id || conv.id}
                          src={display.avatarUrl}
                          size="sm"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {display.title}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                            {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {isRss ? 'RSS Feed · ' : conv.type === 'group' ? 'Group · ' : ''}
                          {conv.lastMessageText || 'No messages yet'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFollowThread(conv.id);
                      }}
                      className="h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90"
                    >
                      <Check className="h-3 w-3" />
                      Following
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Pinned Chats */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <Pin className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Pinned chats
          </h2>
          {pinnedConversations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Pin any conversation from its info drawer to keep it here.
            </p>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {pinnedConversations.map((conv) => {
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onOpenChat(conv.id)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <Avatar
                      name={display.title}
                      seed={conv.id}
                      src={display.avatarUrl}
                      size="sm"
                      isGroup={conv.type === 'group'}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                        {display.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                        {conv.lastMessageText || 'No messages yet'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Starred Messages */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <Heart className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Starred messages
          </h2>
          {starredMessages.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-8 text-center">
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                Star messages inside any conversation to bookmark them here.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {starredMessages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onJumpToMessage(msg.conversationId, msg.id)}
                  className="w-full px-4 py-3.5 text-left hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {msg.senderName}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatSidebarTimestamp(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] dark:text-[var(--text-secondary)] line-clamp-2">
                    {msg.deleted
                      ? 'This message was deleted'
                      : msg.text || msg.attachment?.name || (msg.type === 'audio' ? 'Voice message' : 'Photo')}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Shared Photos */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Shared photos
          </h2>
          {sharedPhotos.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Images shared inside chats will collect here.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {sharedPhotos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPreviewImage(m.attachment!.url, m.attachment!.name)}
                  className="aspect-square rounded-xl overflow-hidden bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] hover:opacity-90 transition-opacity"
                >
                  <img
                    src={m.attachment!.url}
                    alt={m.attachment!.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
        </div>
      </div>
    </div>
  );
}
