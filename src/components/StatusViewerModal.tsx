import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  ImageOff,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatUser, UserStatus } from '../types/chat';
import { Avatar } from './Avatar';
import { STATUS_BG_MAP } from './StatusComposerModal';

export interface StatusAuthorGroup {
  authorId: string;
  authorName: string;
  avatarUrl: string;
  statuses: UserStatus[];
}

interface StatusViewerModalProps {
  groups: StatusAuthorGroup[];
  initialAuthorId: string | null;
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onMarkViewed: (statusId: string) => void;
  onToggleLike: (statusId: string) => void;
  onDeleteStatus: (statusId: string) => Promise<void>;
  onReplyToStatus: (authorId: string, status: UserStatus, text: string) => Promise<void>;
  onAddStatus: () => void;
}

const IMAGE_DURATION_MS = 6000;
const TICK_MS = 50;

function formatShortAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

export function StatusViewerModal({
  groups,
  initialAuthorId,
  currentUserId,
  profilesMap,
  onClose,
  onMarkViewed,
  onToggleLike,
  onDeleteStatus,
  onReplyToStatus,
  onAddStatus,
}: StatusViewerModalProps) {
  const [groupIdx, setGroupIdx] = useState(0);
  const [itemIdx, setItemIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyFocused, setReplyFocused] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [likePop, setLikePop] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const prevInitialRef = useRef<string | null>(null);
  const elapsedRef = useRef(0);
  const pointerDownAtRef = useRef<number>(0);

  // Initialize starting group & first unseen slide when opened for a new author
  useEffect(() => {
    if (!initialAuthorId) {
      prevInitialRef.current = null;
      return;
    }
    if (prevInitialRef.current === initialAuthorId) return;
    prevInitialRef.current = initialAuthorId;

    const idx = groups.findIndex((g) => g.authorId === initialAuthorId);
    if (idx === -1) return;
    const targetGroup = groups[idx];
    const firstUnseen =
      targetGroup.authorId === currentUserId
        ? 0
        : targetGroup.statuses.findIndex((s) => !s.viewedBy.includes(currentUserId));
    setGroupIdx(idx);
    setItemIdx(firstUnseen >= 0 ? firstUnseen : 0);
    setProgress(0);
    elapsedRef.current = 0;
    setPaused(false);
    setViewersOpen(false);
    setConfirmDelete(false);
    setReplyText('');
  }, [initialAuthorId, groups, currentUserId]);

  const activeGroup = groups[groupIdx] || null;
  const activeStatus = activeGroup ? activeGroup.statuses[itemIdx] || activeGroup.statuses[0] || null : null;

  // Keep indices valid if statuses are deleted in real time
  useEffect(() => {
    if (!initialAuthorId) return;
    if (groups.length === 0) {
      onClose();
      return;
    }
    if (groupIdx >= groups.length) {
      setGroupIdx(Math.max(0, groups.length - 1));
      setItemIdx(0);
      return;
    }
    const cur = groups[groupIdx];
    if (cur && itemIdx >= cur.statuses.length) {
      setItemIdx(Math.max(0, cur.statuses.length - 1));
    }
  }, [initialAuthorId, groups, groupIdx, itemIdx, onClose]);

  const isVideo = Boolean(activeStatus?.media?.mimeType?.startsWith('video/'));
  const isOwner = Boolean(activeStatus && activeStatus.authorId === currentUserId);
  const isLiked = Boolean(activeStatus && activeStatus.likes.includes(currentUserId));
  const effectivelyPaused = paused || holding || replyFocused || viewersOpen || confirmDelete || sendingReply;

  // Reset per-slide transient state when slide changes
  useEffect(() => {
    setProgress(0);
    elapsedRef.current = 0;
    setMediaError(false);
    setConfirmDelete(false);
  }, [activeStatus?.id]);

  // Mark status as viewed when displayed for another user
  useEffect(() => {
    if (!initialAuthorId || !activeStatus) return;
    if (activeStatus.authorId === currentUserId) return;
    if (activeStatus.viewedBy.includes(currentUserId)) return;
    if (viewedIdsRef.current.has(activeStatus.id)) return;
    viewedIdsRef.current.add(activeStatus.id);
    onMarkViewed(activeStatus.id);
  }, [initialAuthorId, activeStatus, currentUserId, onMarkViewed]);

  const goNext = useCallback(() => {
    if (!activeGroup) {
      onClose();
      return;
    }
    if (itemIdx < activeGroup.statuses.length - 1) {
      setItemIdx((i) => i + 1);
      setViewersOpen(false);
      return;
    }
    if (groupIdx < groups.length - 1) {
      const nextGroup = groups[groupIdx + 1];
      const nextUnseen =
        nextGroup.authorId === currentUserId
          ? 0
          : nextGroup.statuses.findIndex((s) => !s.viewedBy.includes(currentUserId));
      setGroupIdx((g) => g + 1);
      setItemIdx(nextUnseen >= 0 ? nextUnseen : 0);
      setViewersOpen(false);
      return;
    }
    onClose();
  }, [activeGroup, itemIdx, groupIdx, groups, currentUserId, onClose]);

  const goPrev = useCallback(() => {
    if (!activeGroup) return;
    if (itemIdx > 0) {
      setItemIdx((i) => i - 1);
      setViewersOpen(false);
      return;
    }
    if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setItemIdx(Math.max(0, prevGroup.statuses.length - 1));
      setViewersOpen(false);
      return;
    }
    elapsedRef.current = 0;
    setProgress(0);
  }, [activeGroup, itemIdx, groupIdx, groups]);

  // Auto-advance timer for image & text statuses
  useEffect(() => {
    if (!initialAuthorId || !activeStatus || effectivelyPaused) return;
    if (isVideo && !mediaError) return;

    const timer = window.setInterval(() => {
      elapsedRef.current += TICK_MS;
      const pct = Math.min(100, (elapsedRef.current / IMAGE_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsedRef.current >= IMAGE_DURATION_MS) {
        window.clearInterval(timer);
        goNext();
      }
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [initialAuthorId, activeStatus, effectivelyPaused, isVideo, mediaError, goNext]);

  // Sync video playback with pause/mute state
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !isVideo || !initialAuthorId) return;
    vid.muted = muted;
    if (effectivelyPaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [effectivelyPaused, muted, isVideo, initialAuthorId, activeStatus?.id]);

  // Keyboard navigation
  useEffect(() => {
    if (!initialAuthorId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') {
        if (viewersOpen) setViewersOpen(false);
        else if (confirmDelete) setConfirmDelete(false);
        else onClose();
        return;
      }
      if (typing) return;
      if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [initialAuthorId, viewersOpen, confirmDelete, onClose, goNext, goPrev]);

  const viewersList = useMemo(() => {
    if (!activeStatus) return [];
    const unique = new Set([
      ...activeStatus.viewedBy.filter((id) => id !== activeStatus.authorId),
      ...activeStatus.likes.filter((id) => id !== activeStatus.authorId),
    ]);
    return Array.from(unique).map((id) => {
      const user = profilesMap.get(id);
      return {
        id,
        name: user?.name || 'Member',
        avatarUrl: user?.avatarUrl || '',
        liked: activeStatus.likes.includes(id),
      };
    });
  }, [activeStatus, profilesMap]);

  if (!initialAuthorId || !activeGroup || !activeStatus) return null;

  const uniqueViewCount = activeStatus.viewedBy.filter((id) => id !== activeStatus.authorId).length;
  const hasPrev = groupIdx > 0 || itemIdx > 0;
  const hasNext = groupIdx < groups.length - 1 || itemIdx < activeGroup.statuses.length - 1;

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewersOpen) {
      setViewersOpen(false);
      return;
    }
    const heldMs = Date.now() - pointerDownAtRef.current;
    if (heldMs > 260) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    if (ratio < 0.35) goPrev();
    else goNext();
  };

  const handleToggleLikeClick = () => {
    onToggleLike(activeStatus.id);
    if (!isLiked) {
      setLikePop(true);
      setTimeout(() => setLikePop(false), 380);
    }
  };

  const handleReplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || sendingReply) return;
    setSendingReply(true);
    try {
      await onReplyToStatus(activeStatus.authorId, activeStatus, trimmed);
      setReplyText('');
      replyInputRef.current?.blur();
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteStatus(activeStatus.id);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const bgClass = STATUS_BG_MAP[activeStatus.bgColor || 'obsidian'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`${activeGroup.authorName}'s status`}
    >
      {/* Desktop previous author/slide button */}
      {hasPrev && (
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous status"
          className="hidden sm:flex absolute left-4 lg:left-8 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center transition-colors z-20"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}

      {/* Main 9:16 Viewer Card */}
      <div className="relative w-full max-w-[420px] h-dvh sm:h-[86dvh] sm:rounded-2xl overflow-hidden bg-[#0D1117] sm:border sm:border-white/10 shadow-2xl flex flex-col select-none">
        {/* Progress Bars + Header Overlay */}
        <div className="absolute inset-x-0 top-0 z-20 px-3 pt-3 pb-6 bg-gradient-to-b from-black/75 via-black/35 to-transparent pointer-events-none">
          <div className="flex items-center gap-1 mb-2.5">
            {activeGroup.statuses.map((st, idx) => {
              const fill = idx < itemIdx ? 100 : idx === itemIdx ? progress : 0;
              return (
                <div
                  key={st.id}
                  className="h-[2.5px] flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-white transition-[width] duration-75 ease-linear"
                    style={{ width: `${fill}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pointer-events-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                name={activeGroup.authorName}
                seed={activeGroup.authorId}
                src={activeGroup.avatarUrl}
                size="sm"
              />
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="text-sm font-semibold text-white truncate drop-shadow-sm">
                  {activeGroup.authorId === currentUserId ? 'Your status' : activeGroup.authorName}
                </span>
                <span className="text-xs text-white/75 shrink-0 tabular-nums">
                  {formatShortAge(activeStatus.createdAt)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume' : 'Pause'}
                className="h-8 w-8 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors"
              >
                {paused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4" />}
              </button>
              {isVideo && !mediaError && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="h-8 w-8 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close status viewer"
                className="h-8 w-8 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Media / Text Stage */}
        <div
          className={`flex-1 relative flex items-center justify-center overflow-hidden ${
            activeStatus.media?.url && !mediaError ? 'bg-black' : bgClass
          }`}
          onClick={handleSurfaceClick}
          onPointerDown={() => {
            pointerDownAtRef.current = Date.now();
            setHolding(true);
          }}
          onPointerUp={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
        >
          {activeStatus.media?.url ? (
            mediaError ? (
              <div className="flex flex-col items-center gap-2 text-white/65 px-6 text-center">
                <ImageOff className="h-8 w-8" />
                <p className="text-xs">Unable to load this status media.</p>
              </div>
            ) : isVideo ? (
              <video
                ref={videoRef}
                key={activeStatus.id}
                src={activeStatus.media.url}
                className="w-full h-full object-contain"
                playsInline
                autoPlay
                muted={muted}
                onError={() => setMediaError(true)}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (vid.duration && Number.isFinite(vid.duration)) {
                    setProgress(Math.min(100, (vid.currentTime / vid.duration) * 100));
                  }
                }}
                onEnded={goNext}
              />
            ) : (
              <img
                key={activeStatus.id}
                src={activeStatus.media.url}
                alt={activeStatus.caption || `${activeGroup.authorName}'s status`}
                referrerPolicy="no-referrer"
                onError={() => setMediaError(true)}
                className="w-full h-full object-contain"
              />
            )
          ) : (
            <div className="px-8 py-16 text-center max-w-full">
              <p
                className={`font-semibold text-white whitespace-pre-wrap break-words drop-shadow-sm ${
                  activeStatus.caption.length > 180
                    ? 'text-lg leading-relaxed'
                    : activeStatus.caption.length > 90
                      ? 'text-xl leading-snug'
                      : 'text-2xl sm:text-[26px] leading-snug'
                }`}
              >
                {activeStatus.caption}
              </p>
            </div>
          )}

          {/* Caption overlay for media statuses */}
          {activeStatus.media?.url && activeStatus.caption && (
            <div className="absolute inset-x-0 bottom-0 pb-20 pt-10 px-5 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none">
              <p className="text-sm text-white text-center leading-relaxed whitespace-pre-wrap break-words drop-shadow-sm">
                {activeStatus.caption}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-3 pt-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
          {isOwner ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setViewersOpen((v) => !v)}
                className="h-10 px-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs font-medium inline-flex items-center gap-3 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Eye className="h-4 w-4 text-white/85" />
                  {uniqueViewCount}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Heart className={`h-3.5 w-3.5 ${activeStatus.likes.length > 0 ? 'fill-rose-500 text-rose-500' : 'text-white/85'}`} />
                  {activeStatus.likes.length}
                </span>
              </button>

              <div className="flex items-center gap-2">
                {confirmDelete ? (
                  <div className="flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-md p-1 border border-white/15">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="h-8 px-3 rounded-full text-xs text-white/80 hover:bg-white/10 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteConfirm}
                      disabled={deleting}
                      className="h-8 px-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                      Delete
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onAddStatus();
                      }}
                      className="h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete status"
                      className="h-10 w-10 rounded-full bg-white/15 hover:bg-rose-600/80 backdrop-blur-md text-white flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
              <div className="flex-1 flex items-center rounded-full bg-white/15 backdrop-blur-md border border-white/20 focus-within:border-[#00F2FE]/80 px-3.5 h-10 transition-colors">
                <input
                  ref={replyInputRef}
                  type="text"
                  value={replyText}
                  onFocus={() => setReplyFocused(true)}
                  onBlur={() => setReplyFocused(false)}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeGroup.authorName.split(' ')[0]}...`}
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/65 focus:outline-none"
                />
                {replyText.trim() && (
                  <button
                    type="submit"
                    disabled={sendingReply}
                    aria-label="Send reply"
                    className="ml-2 text-[#00F2FE] hover:text-white transition-colors disabled:opacity-50"
                  >
                    {sendingReply ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleToggleLikeClick}
                aria-label={isLiked ? 'Unlike status' : 'Like status'}
                className={`h-10 w-10 rounded-full flex items-center justify-center bg-white/15 backdrop-blur-md hover:bg-white/25 transition-transform ${
                  likePop ? 'scale-125' : 'scale-100'
                }`}
              >
                <Heart
                  className={`h-5 w-5 transition-colors ${
                    isLiked ? 'fill-rose-500 text-rose-500' : 'text-white'
                  }`}
                />
              </button>
            </form>
          )}
        </div>

        {/* Owner Viewers & Likes Sheet */}
        {isOwner && viewersOpen && (
          <div className="absolute inset-x-0 bottom-0 z-30 max-h-[58%] rounded-t-2xl bg-[#161B22]/98 backdrop-blur-xl border-t border-white/10 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-3 text-xs font-semibold text-[#F0F6FC]">
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-4 w-4 text-[#00F2FE]" />
                  {uniqueViewCount} {uniqueViewCount === 1 ? 'viewer' : 'viewers'}
                </span>
                {activeStatus.likes.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                    {activeStatus.likes.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewersOpen(false)}
                aria-label="Close viewers"
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-white/10 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto relay-scroll p-3 space-y-1.5">
              {viewersList.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No views yet. Share updates with your contacts.
                </p>
              ) : (
                viewersList.map((viewer) => (
                  <div
                    key={viewer.id}
                    className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-white/[0.04]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={viewer.name}
                        seed={viewer.id}
                        src={viewer.avatarUrl}
                        size="sm"
                      />
                      <span className="text-sm text-[#F0F6FC] truncate">{viewer.name}</span>
                    </div>
                    {viewer.liked && (
                      <Heart className="h-4 w-4 fill-rose-500 text-rose-500 shrink-0" />
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Desktop next author/slide button */}
      {hasNext && (
        <button
          type="button"
          onClick={goNext}
          aria-label="Next status"
          className="hidden sm:flex absolute right-4 lg:right-8 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center transition-colors z-20"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}
