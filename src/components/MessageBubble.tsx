import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BarChart3,
  Bot,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Forward,
  Link2,
  Lock,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Pencil,
  Phone,
  PhoneMissed,
  PhoneOff,
  Pin,
  Play,
  RotateCcw,
  Rss,
  SmilePlus,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Video,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  formatTimeShort,
} from '../lib/appwriteConfig';
import { normalizeWikiTitle, splitByWikiLinks } from '../lib/wikiLinks';
import type { ChatMessage, DatabaseMeta } from '../types/chat';
import { Avatar } from './Avatar';
import { DatabaseCard } from './DatabaseCard';
import { QUICK_REACTIONS } from './EmojiPicker';
import { NotionBlockRenderer, toggleChecklistLine } from './NotionBlockRenderer';
import {
  CreatorHeartBadge,
  computeTruncatedText,
  formatRelativeAge,
  renderTextWithTimestamps,
  toHandle,
} from './commentText';

function renderMessageText(
  text: string,
  keyPrefix: string,
  resolvedTitles?: Set<string>,
  resolvedIds?: Set<string>,
  onOpenWikiLink?: (target: { title: string; id?: string }) => void
) {
  if (!text.includes('[[')) {
    return renderTextWithTimestamps(text, keyPrefix);
  }
  return splitByWikiLinks(text).map((seg, idx) => {
    if (seg.type === 'text') {
      return (
        <span key={`${keyPrefix}-seg-${idx}`}>
          {renderTextWithTimestamps(seg.value, `${keyPrefix}-seg-${idx}`)}
        </span>
      );
    }
    const { targetTitle, targetId, displayLabel } = seg.token;
    const isResolved = Boolean(
      (targetId && resolvedIds?.has(targetId)) ||
        resolvedTitles?.has(normalizeWikiTitle(targetTitle))
    );
    return (
      <button
        key={`${keyPrefix}-wl-${idx}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenWikiLink?.({ title: targetTitle, id: targetId });
        }}
        title={isResolved ? `Open page "${targetTitle}"` : `Create page "${targetTitle}"`}
        className={`inline-flex items-center gap-0.5 align-baseline font-medium transition-colors cursor-pointer ${
          isResolved
            ? 'text-[var(--accent-primary)] underline decoration-[var(--accent-primary)]/40 hover:decoration-[var(--accent-primary)] underline-offset-2'
            : 'text-[var(--text-secondary)] border-b border-dashed border-[var(--border-subtle)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/60'
        }`}
      >
        <FileText className="h-[11.5px] w-[11.5px] shrink-0 opacity-75 inline" strokeWidth={1.85} />
        <span>{displayLabel}</span>
      </button>
    );
  });
}

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  isGroup: boolean;
  showSenderName: boolean;
  showTail: boolean;
  currentUserId: string;
  senderAvatarUrl?: string;
  senderIsOnline?: boolean;
  pinnedByName?: string;
  heartByAvatarUrl?: string;
  heartByName?: string;
  otherParticipantCount: number;
  isHighlighted: boolean;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onStar: (messageId: string) => void;
  onJumpTo: (messageId: string) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onOpenSnap?: (message: ChatMessage, isReplay: boolean) => void;
  onPin?: (message: ChatMessage) => void;
  onVotePoll?: (messageId: string, optionId: string) => void;
  onClosePoll?: (messageId: string) => void;
  onUpdateDatabase?: (messageId: string, database: DatabaseMeta) => void;
  onToggleChecklist?: (messageId: string, nextText: string) => void;
  onCallBack?: (callType: 'audio' | 'video') => void;
  onOpenPage?: (message: ChatMessage) => void;
  onForward?: (message: ChatMessage) => void;
  wikiResolvedTitles?: Set<string>;
  wikiResolvedIds?: Set<string>;
  backlinkCount?: number;
  onOpenWikiLink?: (target: { title: string; id?: string }) => void;
}

const ACTION_ROW_EMOJIS = new Set(['👍', '👎', '❤️']);

function AudioBubblePlayer({
  url,
  duration,
}: {
  url: string;
  duration?: number;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [total, setTotal] = useState(duration || 0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  return (
    <div className="flex items-center gap-3 w-full max-w-[360px] p-2.5 rounded-xl bg-black/[0.04] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08]">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = (e.currentTarget as HTMLAudioElement).duration;
          if (Number.isFinite(d) && d > 0) setTotal(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget as HTMLAudioElement;
          setCurrentTime(el.currentTime);
          if (el.duration && Number.isFinite(el.duration)) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] transition-transform active:scale-95"
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
          <div
            className="h-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] transition-all duration-100"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
        <div className="text-[11px] tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
          {formatDuration(playing ? currentTime : total)}
        </div>
      </div>
    </div>
  );
}

export function MessageBubble({
  message,
  isOwn,
  currentUserId,
  senderAvatarUrl,
  senderIsOnline,
  pinnedByName,
  heartByAvatarUrl,
  heartByName,
  otherParticipantCount,
  isHighlighted,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onStar,
  onJumpTo,
  onPreviewImage,
  onOpenSnap,
  onPin,
  onVotePoll,
  onClosePoll,
  onUpdateDatabase,
  onToggleChecklist,
  onCallBack,
  onOpenPage,
  onForward,
  wikiResolvedTitles,
  wikiResolvedIds,
  backlinkCount = 0,
  onOpenWikiLink,
}: MessageBubbleProps) {
  const [reactOpen, setReactOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const reactRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !reactOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (reactOpen && reactRef.current && !reactRef.current.contains(target)) {
        setReactOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setReactOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, reactOpen]);

  const isStarred = message.starredBy.includes(currentUserId);
  const readByOthersCount = message.readBy.filter((uid) => uid !== message.senderId).length;
  const isRead =
    otherParticipantCount > 0 ? readByOthersCount >= otherParticipantCount : message.readBy.length > 0;
  const isDelivered = readByOthersCount > 0 || !message.pending;

  const snapMeta = message.attachment?.snap?.isSnap ? message.attachment.snap : null;
  const rssMeta = message.attachment?.rss?.isRss ? message.attachment.rss : null;
  const botMeta = message.attachment?.bot?.isBot ? message.attachment.bot : null;
  const pollMeta = message.attachment?.poll?.isPoll ? message.attachment.poll : null;
  const databaseMeta = message.attachment?.database?.isDatabase ? message.attachment.database : null;
  const callMeta = message.attachment?.call?.isCall ? message.attachment.call : null;
  const isContentBlock = Boolean(message.attachment?.notionBlock?.isContent);
  const alignOwn = isOwn && !botMeta && !rssMeta;
  const isExpiredText = Boolean(message.deleted && message.expiredBy && message.expiredBy.length > 0);
  const isEphemeralText = Boolean(
    !message.deleted &&
      !snapMeta &&
      !rssMeta &&
      !botMeta &&
      !pollMeta &&
      !databaseMeta &&
      !callMeta &&
      message.type === 'text' &&
      message.deleteAfterViewing !== false
  );

  const displayName = botMeta
    ? botMeta.botName
    : rssMeta
    ? rssMeta.sourceName
    : message.senderName || 'Gvone user';
  const authorHandle = toHandle(displayName);
  const pinnedByHandle = toHandle(pinnedByName || displayName);
  const relativeAge = formatRelativeAge(message.createdAt);

  const likeIds = message.reactions['👍'] || [];
  const dislikeIds = message.reactions['👎'] || [];
  const heartIds = message.reactions['❤️'] || [];
  const iLiked = likeIds.includes(currentUserId);
  const iDisliked = dislikeIds.includes(currentUserId);
  const iHearted = heartIds.includes(currentUserId);
  const hasHeart = heartIds.length > 0;

  const extraReactions = useMemo(
    () =>
      Object.entries(message.reactions).filter(
        ([emoji, ids]) => ids.length > 0 && !ACTION_ROW_EMOJIS.has(emoji)
      ),
    [message.reactions]
  );

  const plainTrunc = useMemo(
    () => (message.text ? computeTruncatedText(message.text) : { truncated: '', isTruncated: false }),
    [message.text]
  );

  const contentHeadingSplit = useMemo(() => {
    if (!isContentBlock || !message.text || message.deleted) {
      return { subjectText: '', bodyText: message.text || '', bodyLineOffset: 0 };
    }
    const lines = message.text.split('\n');
    const headingMatch = lines[0].match(/^(#{1,6})\s+(.+)$/);
    if (!headingMatch) {
      return { subjectText: '', bodyText: message.text, bodyLineOffset: 0 };
    }
    let bodyStart = 1;
    while (bodyStart < lines.length && lines[bodyStart].trim() === '') {
      bodyStart += 1;
    }
    return {
      subjectText: headingMatch[2].trim(),
      bodyText: lines.slice(bodyStart).join('\n'),
      bodyLineOffset: bodyStart,
    };
  }, [isContentBlock, message.text, message.deleted]);

  const hasSubjectHeading = Boolean(isContentBlock && contentHeadingSplit.subjectText);

  const handleCopyText = () => {
    if (!message.text) return;
    navigator.clipboard?.writeText(message.text).catch(() => {});
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 1400);
  };

  return (
    <article
      id={`msg-${message.id}`}
      className={`group w-full border-b border-black/[0.06] dark:border-white/[0.08] font-['Roboto',system-ui,-apple-system,sans-serif] transition-colors ${
        isHighlighted ? 'message-flash' : ''
      } hover:bg-black/[0.015] dark:hover:bg-white/[0.02]`}
    >
      <div
        className={`w-full max-w-[720px] mx-auto px-4 sm:px-6 py-3.5 ${
          isContentBlock
            ? `grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 ${
                hasSubjectHeading ? 'items-start' : 'items-center'
              }`
            : 'flex items-start gap-3'
        }`}
      >
        {/* Left Column: 36px circular user avatar */}
        <div className={isContentBlock && !hasSubjectHeading ? 'shrink-0' : 'shrink-0 pt-0.5'}>
          {botMeta ? (
            <span
              className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${
                botMeta.isError
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
              }`}
              aria-label={displayName}
            >
              {botMeta.isError ? <AlertCircle className="h-4.5 w-4.5" /> : <Bot className="h-4.5 w-4.5" />}
            </span>
          ) : rssMeta ? (
            <span
              className="h-9 w-9 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0"
              aria-label={displayName}
            >
              <Rss className="h-4.5 w-4.5" />
            </span>
          ) : (
            <Avatar
              name={displayName}
              seed={message.senderId}
              src={senderAvatarUrl || ''}
              size="sm"
              isOnline={Boolean(senderIsOnline && !alignOwn)}
            />
          )}
        </div>

        {/* Main Content Area (on Content messages, body drops below avatar flush to left corner; Subject sits beside avatar) */}
        <div className={isContentBlock ? 'contents' : 'flex-1 min-w-0'}>
          <div className="min-w-0">
            {/* Pin Label */}
            {message.pinned && !message.deleted && (
              <div className="flex items-center gap-1.5 mb-1 text-[12px] leading-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                <Pin className="h-3 w-3 shrink-0 -rotate-45" strokeWidth={1.9} />
                <span className="truncate">Pinned by {pinnedByHandle}</span>
              </div>
            )}

            {/* Author Header */}
            <div
              className={`flex items-center justify-between gap-2 min-w-0 ${
                isContentBlock && !hasSubjectHeading ? '' : 'mb-1'
              }`}
            >
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span
                className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] leading-[1.4] font-medium max-w-full truncate"
                title={displayName}
              >
                {authorHandle}
              </span>
              <span
                className="text-[12px] leading-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums shrink-0"
                title={formatTimeShort(message.createdAt)}
              >
                • {relativeAge}
              </span>
              {alignOwn && (
                <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                  • You
                </span>
              )}
              {botMeta && (botMeta.toolName || botMeta.model) && (
                <span className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                  • {botMeta.toolName || botMeta.model}
                </span>
              )}
              {rssMeta && rssMeta.pubDate && (
                <span className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                  •{' '}
                  {(() => {
                    const d = new Date(rssMeta.pubDate);
                    return Number.isNaN(d.getTime())
                      ? ''
                      : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
                  })()}
                </span>
              )}
              {message.edited && !message.deleted && (
                <span className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                  (edited)
                </span>
              )}
              {isStarred && !message.deleted && (
                <Star className="h-3 w-3 fill-current text-[#D97706] shrink-0" aria-label="Starred" />
              )}
              {isEphemeralText && (
                <span title="Disappears after viewing" className="inline-flex items-center shrink-0">
                  <Flame className="h-3 w-3 text-rose-500/80 dark:text-rose-400/80" />
                </span>
              )}
              {isOwn && !message.deleted && (
                <span className="inline-flex items-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                  {message.pending ? (
                    <Clock className="h-3 w-3 opacity-75" aria-label="Sending" />
                  ) : isRead ? (
                    <CheckCheck className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" aria-label="Read" />
                  ) : isDelivered ? (
                    <CheckCheck className="h-3.5 w-3.5 opacity-80" aria-label="Delivered" />
                  ) : (
                    <Check className="h-3.5 w-3.5 opacity-80" aria-label="Sent" />
                  )}
                </span>
              )}
            </div>

            {/* Far-right Three-Dot Overflow Menu */}
            {!message.deleted && (
              <div ref={menuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setReactOpen(false);
                    setMenuOpen((v) => !v);
                  }}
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
                    {!snapMeta && onPin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onPin(message);
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                      >
                        <Pin className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                        <span>{message.pinned ? 'Unpin' : 'Pin'}</span>
                      </button>
                    )}
                    {!snapMeta && onForward && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onForward(message);
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                      >
                        <Forward className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                        <span>Forward</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onStar(message.id);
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
                      <span>{isStarred ? 'Unstar' : 'Star'}</span>
                    </button>
                    {message.text && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          handleCopyText();
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                      >
                        {copiedText ? (
                          <Check className="h-4 w-4 text-[#10B981]" strokeWidth={2} />
                        ) : (
                          <Copy className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                        )}
                        <span>{copiedText ? 'Copied' : 'Copy text'}</span>
                      </button>
                    )}
                    {isOwn && message.type === 'text' && !pollMeta && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onEdit(message);
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                      >
                        <Pencil className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                        <span>Edit</span>
                      </button>
                    )}
                    {isOwn && (
                      <>
                        <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onDelete(message);
                            setMenuOpen(false);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-left transition-colors"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          {hasSubjectHeading && (
            <div className="text-[14px] leading-[1.48] font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] whitespace-pre-wrap break-words">
              {renderTextWithTimestamps(contentHeadingSplit.subjectText, `msg-${message.id}-subj`)}
            </div>
          )}
          </div>

          <div className={isContentBlock ? 'col-span-2 min-w-0 w-full pt-0.5' : 'min-w-0'}>
          {/* Forwarded metadata */}
          {message.forwarded && !message.deleted && (
            <div className="flex items-center gap-1 text-[12px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1">
              <Forward className="h-3 w-3 shrink-0" />
              <span className="truncate">
                Forwarded{message.forwardedFromName ? ` from ${message.forwardedFromName}` : ''}
              </span>
            </div>
          )}

          {/* Comment Body */}
          <div className="text-[14px] leading-[1.48] text-[var(--text-primary)] dark:text-[var(--text-primary)]">
            {message.deleted ? (
              <div className="flex items-center gap-1.5 italic text-[var(--text-secondary)] dark:text-[var(--text-secondary)] text-[13.5px]">
                {isExpiredText ? (
                  <>
                    <Flame className="h-3.5 w-3.5 shrink-0 text-rose-500/80" />
                    <span>Disappeared after viewing</span>
                  </>
                ) : (
                  <>
                    <Ban className="h-3.5 w-3.5 shrink-0" />
                    <span>This message was deleted</span>
                  </>
                )}
              </div>
            ) : snapMeta ? (
              (() => {
                const isVideoSnap = snapMeta.mediaKind === 'video';
                const myViews = snapMeta.views[currentUserId] || 0;
                const myReplayed = Boolean(snapMeta.replayedBy?.includes(currentUserId));
                const hasUrl = Boolean(message.attachment?.url);
                const SnapIcon = isVideoSnap ? Video : Camera;

                if (isOwn) {
                  const otherViews = Object.entries(snapMeta.views).filter(
                    ([uid, count]) => uid !== currentUserId && count > 0
                  );
                  const anyReplayed = (snapMeta.replayedBy || []).some((uid) => uid !== currentUserId);
                  const statusLabel = anyReplayed
                    ? 'Replayed'
                    : otherViews.length > 0
                    ? 'Opened'
                    : 'Delivered';
                  return (
                    <button
                      type="button"
                      disabled={!hasUrl || !onOpenSnap}
                      onClick={() => hasUrl && onOpenSnap?.(message, false)}
                      className={`flex items-center gap-3 w-full max-w-[320px] p-2.5 rounded-xl bg-black/[0.04] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] text-left transition-opacity ${
                        hasUrl && onOpenSnap ? 'hover:opacity-85 cursor-pointer' : 'cursor-default opacity-80'
                      }`}
                    >
                      <div
                        className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                          otherViews.length > 0
                            ? 'border border-rose-500/50 text-rose-500 bg-rose-500/5'
                            : isVideoSnap
                            ? 'bg-purple-500 text-white'
                            : 'bg-rose-500 text-white'
                        }`}
                      >
                        <SnapIcon className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium leading-tight">
                          Sent Snap {isVideoSnap ? 'video' : 'photo'}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                          {statusLabel}
                          {hasUrl ? ' · Tap to preview' : ' · Expired'}
                        </div>
                      </div>
                    </button>
                  );
                }

                if (myViews === 0 && hasUrl) {
                  return (
                    <button
                      type="button"
                      onClick={() => onOpenSnap?.(message, false)}
                      className="flex items-center gap-3 w-full max-w-[320px] p-2.5 rounded-xl bg-black/[0.04] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] text-left hover:bg-black/[0.06] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                    >
                      <div
                        className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 text-white ${
                          isVideoSnap
                            ? 'bg-gradient-to-br from-purple-500 to-fuchsia-500'
                            : 'bg-gradient-to-br from-rose-500 to-pink-500'
                        }`}
                      >
                        <SnapIcon className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[13.5px] font-semibold leading-tight ${
                            isVideoSnap
                              ? 'text-purple-600 dark:text-purple-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          New Snap
                        </div>
                        <div className="text-[11.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                          {isVideoSnap ? 'Video' : 'Photo'} · Tap to view
                        </div>
                      </div>
                    </button>
                  );
                }

                if (myViews === 1 && !myReplayed && hasUrl) {
                  return (
                    <div className="flex items-center justify-between gap-3 w-full max-w-[340px] p-2.5 rounded-xl bg-black/[0.04] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg border border-dashed border-rose-400/70 text-rose-500 flex items-center justify-center shrink-0">
                          <SnapIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-tight">
                            Opened
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                            1 replay left
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSnap?.(message, true)}
                        className="h-7 px-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Replay</span>
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="flex items-center gap-2 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                    <Flame className="h-4 w-4 shrink-0 opacity-65" />
                    <span className="text-[13px] italic">Snap disappeared</span>
                  </div>
                );
              })()
            ) : rssMeta ? (
              <div className="space-y-2 pt-0.5">
                {rssMeta.imageUrl && (
                  <a
                    href={rssMeta.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-xl overflow-hidden bg-black/5 border border-black/[0.06] dark:border-white/[0.08]"
                  >
                    <img
                      src={rssMeta.imageUrl}
                      alt={rssMeta.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full max-h-64 object-cover"
                    />
                  </a>
                )}
                <a
                  href={rssMeta.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-[15px] font-medium leading-snug text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:text-[var(--accent-primary)] dark:hover:text-[var(--accent-primary)] transition-colors"
                >
                  {rssMeta.title}
                </a>
                {rssMeta.summary && (
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)] dark:text-[var(--text-secondary)] line-clamp-3">
                    {rssMeta.summary}
                  </p>
                )}
                <a
                  href={rssMeta.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  <span>Read article</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ) : botMeta ? (
              <div className="space-y-2 whitespace-pre-wrap break-words">
                {message.text.split(/(```[\s\S]*?```)/g).map((segment, idx) => {
                  if (segment.startsWith('```') && segment.endsWith('```')) {
                    const inner = segment.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
                    return (
                      <pre
                        key={idx}
                        className="p-3 rounded-xl bg-[#181818] text-[#F1F1F1] text-[12.5px] font-mono overflow-x-auto relay-scroll border border-white/[0.08]"
                      >
                        <code>{inner}</code>
                      </pre>
                    );
                  }
                  return <span key={idx}>{renderTextWithTimestamps(segment, `bot-${idx}`)}</span>;
                })}
              </div>
            ) : pollMeta ? (
              (() => {
                const voterIds = new Set<string>();
                let totalVotes = 0;
                for (const opt of pollMeta.options) {
                  totalVotes += opt.votes.length;
                  for (const uid of opt.votes) voterIds.add(uid);
                }
                const totalVoters = voterIds.size;
                return (
                  <div className="space-y-2.5 max-w-[520px] pt-0.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                        <span className="font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)]">Poll</span>
                        <span>• {pollMeta.allowMultiple ? 'Multiple answers' : 'Single choice'}</span>
                        {pollMeta.closed && (
                          <span className="inline-flex items-center gap-0.5">
                            • <Lock className="h-3 w-3" /> Closed
                          </span>
                        )}
                      </div>
                      <div className="text-[15px] font-medium leading-snug text-[var(--text-primary)] dark:text-[var(--text-primary)] break-words">
                        {pollMeta.question}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {pollMeta.options.map((opt) => {
                        const voted = opt.votes.includes(currentUserId);
                        const count = opt.votes.length;
                        const pct = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
                        const disabled = Boolean(pollMeta.closed || !onVotePoll);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => onVotePoll?.(message.id, opt.id)}
                            className={`relative w-full text-left rounded-xl px-3.5 py-2.5 border overflow-hidden transition-colors ${
                              voted
                                ? 'border-[var(--accent-primary)]/50 dark:border-[var(--accent-primary)]/50 bg-[var(--accent-soft)]/60 dark:bg-[var(--accent-soft)]/50'
                                : 'border-black/[0.08] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                            } ${disabled ? 'cursor-default' : 'cursor-pointer active:scale-[0.99]'}`}
                          >
                            <div
                              aria-hidden="true"
                              className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                voted
                                  ? 'bg-[var(--accent-primary)]/15 dark:bg-[var(--accent-primary)]/20'
                                  : 'bg-black/[0.05] dark:bg-white/[0.08]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`h-4 w-4 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                                    voted
                                      ? 'bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)]'
                                      : 'border-black/25 dark:border-white/30'
                                  }`}
                                >
                                  {voted && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                                </span>
                                <span className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                                  {opt.text}
                                </span>
                              </div>
                              <span className="text-[11.5px] tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                                {count} ({pct}%)
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[12px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        {totalVoters} {totalVoters === 1 ? 'voter' : 'voters'}
                        {pollMeta.allowMultiple && totalVotes !== totalVoters
                          ? ` • ${totalVotes} votes`
                          : ''}
                      </span>
                      {!pollMeta.closed && isOwn && onClosePoll && (
                        <button
                          type="button"
                          onClick={() => onClosePoll(message.id)}
                          className="font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Close poll
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : callMeta ? (
              (() => {
                const isMissed = callMeta.status === 'missed';
                const isDeclined = callMeta.status === 'declined' || callMeta.status === 'canceled';
                const isVideo = callMeta.callType === 'video';
                const title = isMissed
                  ? `Missed ${isVideo ? 'video' : 'voice'} call`
                  : callMeta.status === 'declined'
                  ? `Declined ${isVideo ? 'video' : 'voice'} call`
                  : callMeta.status === 'canceled'
                  ? `Canceled ${isVideo ? 'video' : 'voice'} call`
                  : isVideo
                  ? 'Video call'
                  : 'Voice call';
                const durationLabel =
                  callMeta.status === 'completed' && callMeta.durationSeconds
                    ? formatDuration(callMeta.durationSeconds)
                    : null;
                return (
                  <div className="flex items-center gap-3 w-full max-w-[340px] px-3 py-2.5 rounded-xl bg-black/[0.035] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08]">
                    <span
                      className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${
                        isMissed
                          ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400'
                          : isDeclined
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isMissed ? (
                        <PhoneMissed className="h-4.5 w-4.5" />
                      ) : isDeclined ? (
                        <PhoneOff className="h-4.5 w-4.5" />
                      ) : isVideo ? (
                        <Video className="h-4.5 w-4.5" />
                      ) : (
                        <Phone className="h-4.5 w-4.5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                        {title}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-mono tabular-nums">
                        {durationLabel || formatTimeShort(message.createdAt)}
                      </div>
                    </div>
                    {onCallBack && (
                      <button
                        type="button"
                        onClick={() => onCallBack(callMeta.callType)}
                        className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-85 transition-opacity shrink-0"
                      >
                        Call back
                      </button>
                    )}
                  </div>
                );
              })()
            ) : databaseMeta ? (
              <div className="pt-0.5">
                <DatabaseCard
                  database={databaseMeta}
                  editable={Boolean(onUpdateDatabase)}
                  onChange={
                    onUpdateDatabase
                      ? (nextDb) => onUpdateDatabase(message.id, nextDb)
                      : undefined
                  }
                  onOpenPage={onOpenPage ? () => onOpenPage(message) : undefined}
                />
              </div>
            ) : (
              <div className="space-y-2">
                {/* Reply quote block */}
                {message.replyToId && message.replyPreview && (
                  <button
                    type="button"
                    onClick={() => onJumpTo(message.replyToId!)}
                    className="w-full text-left px-3 py-2 rounded-lg bg-black/[0.035] dark:bg-white/[0.05] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] transition-colors"
                  >
                    <div className="text-[11.5px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] truncate">
                      Replying to {toHandle(message.replySenderName || 'message')}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                      {message.replyPreview}
                    </div>
                  </button>
                )}

                {/* Comment Text or left-aligned Notion Content Block */}
                {message.text && (
                  isContentBlock ? (
                    contentHeadingSplit.bodyText.trim().length > 0 && (
                      <div className="w-full text-left space-y-2">
                        <NotionBlockRenderer
                          text={contentHeadingSplit.bodyText}
                          resolvedTitles={wikiResolvedTitles}
                          resolvedIds={wikiResolvedIds}
                          onNavigateWikiLink={onOpenWikiLink}
                          onToggleChecklist={
                            onToggleChecklist
                              ? (lineIdx, checked) => {
                                  const nextText = toggleChecklistLine(
                                    message.text,
                                    lineIdx + contentHeadingSplit.bodyLineOffset,
                                    checked
                                  );
                                  if (nextText !== message.text) {
                                    onToggleChecklist(message.id, nextText);
                                  }
                                }
                              : undefined
                          }
                        />
                      </div>
                    )
                  ) : (
                    <div className="whitespace-pre-wrap break-words text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      {plainTrunc.isTruncated && !expanded ? (
                        <>
                          {renderMessageText(
                            plainTrunc.truncated,
                            `msg-${message.id}-t`,
                            wikiResolvedTitles,
                            wikiResolvedIds,
                            onOpenWikiLink
                          )}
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
                          {renderMessageText(
                            message.text,
                            `msg-${message.id}-f`,
                            wikiResolvedTitles,
                            wikiResolvedIds,
                            onOpenWikiLink
                          )}
                          {plainTrunc.isTruncated && (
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
                  )
                )}

                {/* Image attachment */}
                {message.type === 'image' && message.attachment?.url && (
                  <button
                    type="button"
                    onClick={() => onPreviewImage(message.attachment!.url, message.attachment!.name)}
                    className="block w-full max-w-[520px] rounded-xl overflow-hidden bg-black/5 border border-black/[0.06] dark:border-white/[0.08]"
                  >
                    <img
                      src={message.attachment.url}
                      alt={message.attachment.name}
                      referrerPolicy="no-referrer"
                      className="max-h-96 w-full object-cover"
                    />
                  </button>
                )}

                {/* Audio voice note */}
                {message.type === 'audio' && message.attachment?.url && (
                  <AudioBubblePlayer
                    url={message.attachment.url}
                    duration={message.attachment.duration}
                  />
                )}

                {/* Generic file attachment */}
                {message.type === 'file' && message.attachment?.url && (
                  <a
                    href={message.attachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={message.attachment.name}
                    className="flex items-center gap-3 p-3 rounded-xl bg-black/[0.035] dark:bg-[var(--bg-surface)] hover:bg-black/[0.06] dark:hover:bg-[var(--bg-elevated)] border border-black/[0.06] dark:border-white/[0.08] transition-colors max-w-[420px]"
                  >
                    <div className="h-10 w-10 rounded-lg bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium truncate">{message.attachment.name}</div>
                      <div className="text-[11.5px] tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        {formatFileSize(message.attachment.size)}
                      </div>
                    </div>
                    <Download className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Action Row: Like, Dislike, Comment/Reply, Creator Heart Badge, Emoji Picker */}
          {!message.deleted && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-nowrap">
                <div className="flex items-center gap-3.5 shrink-0">
                  {/* Like (toggles 👍 reaction) */}
                  <button
                    type="button"
                    onClick={() => onReact(message.id, '👍')}
                    aria-label="Like message"
                    aria-pressed={iLiked}
                    className={`inline-flex items-center gap-1.5 py-1 pr-1 rounded-full text-[12.5px] tabular-nums transition-colors ${
                      iLiked
                        ? 'text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                        : 'text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white'
                    }`}
                  >
                    <ThumbsUp
                      className={`h-[16px] w-[16px] ${iLiked ? 'fill-current' : ''}`}
                      strokeWidth={1.65}
                    />
                    {likeIds.length > 0 && <span className="font-normal">{likeIds.length}</span>}
                  </button>

                  {/* Dislike (toggles 👎 reaction) */}
                  <button
                    type="button"
                    onClick={() => onReact(message.id, '👎')}
                    aria-label="Dislike message"
                    aria-pressed={iDisliked}
                    className={`inline-flex items-center gap-1.5 py-1 px-0.5 rounded-full text-[12.5px] tabular-nums transition-colors ${
                      iDisliked
                        ? 'text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                        : 'text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white'
                    }`}
                  >
                    <ThumbsDown
                      className={`h-[16px] w-[16px] ${iDisliked ? 'fill-current' : ''}`}
                      strokeWidth={1.65}
                    />
                    {dislikeIds.length > 0 && <span className="font-normal">{dislikeIds.length}</span>}
                  </button>

                  {/* Comment / Reply */}
                  <button
                    type="button"
                    onClick={() => onReply(message)}
                    aria-label="Reply to message"
                    className="inline-flex items-center gap-1.5 py-1 px-0.5 rounded-full text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white transition-colors"
                    title="Reply"
                  >
                    <MessageSquare className="h-[15.5px] w-[15.5px]" strokeWidth={1.65} />
                  </button>

                  {/* Creator Heart Badge (mini circular avatar with red heart overlay) */}
                  <button
                    type="button"
                    onClick={() => onReact(message.id, '❤️')}
                    aria-label={hasHeart ? 'Toggle heart reaction' : 'Heart message'}
                    aria-pressed={iHearted}
                    title={hasHeart ? `${heartIds.length} heart${heartIds.length === 1 ? '' : 's'}` : 'Heart'}
                    className={`inline-flex items-center gap-1.5 py-0.5 px-0.5 rounded-full transition-opacity ${
                      hasHeart ? 'opacity-100' : 'opacity-55 hover:opacity-100'
                    }`}
                  >
                    <CreatorHeartBadge
                      src={heartByAvatarUrl || senderAvatarUrl}
                      name={heartByName || displayName}
                      seed={heartByName || message.senderId}
                      active={hasHeart}
                    />
                    {heartIds.length > 1 && (
                      <span className="text-[12px] tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        {heartIds.length}
                      </span>
                    )}
                  </button>

                  {/* Quick Emoji Picker */}
                  <div ref={reactRef} className="relative inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setReactOpen((v) => !v);
                      }}
                      aria-label="Add reaction"
                      title="Add reaction"
                      className="inline-flex items-center justify-center p-1 rounded-full text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                    >
                      <SmilePlus className="h-[15px] w-[15px]" strokeWidth={1.65} />
                    </button>
                    {reactOpen && (
                      <div className="panel-enter absolute bottom-full left-0 mb-1.5 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.12] shadow-xl">
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onReact(message.id, emoji);
                              setReactOpen(false);
                            }}
                            className="h-7 w-7 rounded-full text-base flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-transform hover:scale-110"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Icon-only Content actions & quiet backlink counter on the exact same line as Like */}
                {((isContentBlock && message.text) || backlinkCount > 0) && (
                  <div className="flex items-center gap-1 shrink-0">
                    {backlinkCount > 0 && onOpenPage && (
                      <button
                        type="button"
                        onClick={() => onOpenPage(message)}
                        aria-label={`${backlinkCount} backlink${backlinkCount === 1 ? '' : 's'}`}
                        title={`Referenced by ${backlinkCount} page${backlinkCount === 1 ? '' : 's'}`}
                        className="h-7 px-1.5 rounded-full inline-flex items-center gap-1 text-[11.5px] tabular-nums text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        <Link2 className="h-[13.5px] w-[13.5px]" strokeWidth={1.75} />
                        <span>{backlinkCount}</span>
                      </button>
                    )}
                    {isContentBlock && message.text && onOpenPage && (
                      <button
                        type="button"
                        onClick={() => onOpenPage(message)}
                        aria-label="Open as page"
                        title="Open as page"
                        className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        <Maximize2 className="h-[14.5px] w-[14.5px]" strokeWidth={1.7} />
                      </button>
                    )}
                    {isContentBlock && message.text && (
                      <button
                        type="button"
                        onClick={handleCopyText}
                        aria-label={copiedText ? 'Copied Markdown' : 'Copy Markdown'}
                        title={copiedText ? 'Copied!' : 'Copy Markdown'}
                        className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        {copiedText ? (
                          <Check className="h-[14.5px] w-[14.5px] text-emerald-500 dark:text-emerald-400" strokeWidth={2} />
                        ) : (
                          <Copy className="h-[14.5px] w-[14.5px]" strokeWidth={1.7} />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Additional emoji reactions wrap neatly underneath */}
              {extraReactions.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {extraReactions.map(([emoji, userIds]) => {
                    const mine = userIds.includes(currentUserId);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onReact(message.id, emoji)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] border transition-colors ${
                          mine
                            ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] border-[var(--accent-primary)]/35 dark:border-[var(--accent-primary)]/40 text-[var(--text-primary)] dark:text-[var(--text-primary)]'
                            : 'bg-black/[0.03] dark:bg-[var(--bg-elevated)] border-transparent text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <span>{emoji}</span>
                        <span className="text-[11.5px] tabular-nums">{userIds.length}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </article>
  );
}
