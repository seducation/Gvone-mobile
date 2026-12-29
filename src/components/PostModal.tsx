import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, ThumbsUp, Trash2, X } from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import type { ChatUser, ProfilePost } from '../types/chat';
import { Avatar } from './Avatar';
import {
  CreatorHeartBadge,
  formatRelativeAge,
  renderTextWithTimestamps,
  toHandle,
} from './commentText';

interface PostModalProps {
  post: ProfilePost | null;
  author?: ChatUser;
  currentUserId: string;
  onClose: () => void;
  onToggleLike: (postId: string) => void;
  onDelete: (postId: string) => Promise<void>;
}

export function PostModal({
  post,
  author,
  currentUserId,
  onClose,
  onToggleLike,
  onDelete,
}: PostModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setDeleting(false);
    setCopied(false);
  }, [post?.id]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post) return null;

  const isOwner = post.authorId === currentUserId;
  const liked = post.likes.includes(currentUserId);
  const likeCount = post.likes.length;
  const displayName = author?.name || post.authorName || 'Gvone user';
  const authorHandle = toHandle(displayName);
  const relativeAge = formatRelativeAge(post.createdAt);
  const hasMedia = Boolean(post.media?.url);

  const handleDeleteClick = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(post.id);
      onClose();
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleCopy = () => {
    if (!post.caption) return;
    navigator.clipboard?.writeText(post.caption).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 font-['Roboto',system-ui,-apple-system,sans-serif]"
      role="dialog"
      aria-modal="true"
      aria-label="Profile post"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="fixed top-4 right-4 z-10 h-10 w-10 rounded-full bg-black/70 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
        aria-label="Close post"
      >
        <X className="h-5 w-5" />
      </button>

      <div
        className={`panel-enter w-full rounded-2xl overflow-hidden bg-[var(--bg-canvas)] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl flex flex-col ${
          hasMedia ? 'max-w-4xl md:flex-row max-h-[88dvh]' : 'max-w-lg max-h-[82dvh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {hasMedia && (
          <div className="bg-black flex items-center justify-center md:flex-1 min-h-[260px] max-h-[55dvh] md:max-h-[88dvh] overflow-hidden">
            <img
              src={post.media!.url}
              alt={post.caption || post.media!.name || 'Profile post'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain max-h-[55dvh] md:max-h-[88dvh]"
            />
          </div>
        )}

        <div
          className={`flex flex-col min-h-0 ${
            hasMedia
              ? 'w-full md:w-[360px] shrink-0 border-t md:border-t-0 md:border-l border-black/[0.07] dark:border-white/[0.08]'
              : 'w-full'
          }`}
        >
          {/* Author header */}
          <div className="px-4 py-3.5 flex items-center gap-3 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
            <Avatar
              name={displayName}
              seed={post.authorId}
              src={author?.avatarUrl || ''}
              size="sm"
              isOnline={Boolean(author?.isOnline)}
            />
            <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
              <span
                className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] leading-[1.4] font-medium max-w-full truncate"
                title={displayName}
              >
                {authorHandle}
              </span>
              <span
                className="text-[12px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums shrink-0"
                title={formatTimeShort(post.createdAt)}
              >
                • {relativeAge}
              </span>
              {isOwner && (
                <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                  • You
                </span>
              )}
            </div>
          </div>

          {/* Caption / content */}
          <div className={`flex-1 overflow-y-auto relay-scroll ${hasMedia ? 'px-4 py-4' : 'px-5 py-6'}`}>
            {post.caption ? (
              <div
                className={`whitespace-pre-wrap break-words text-[var(--text-primary)] dark:text-[var(--text-primary)] ${
                  hasMedia ? 'text-[14px] leading-[1.52]' : 'text-[16px] leading-[1.55]'
                }`}
              >
                {renderTextWithTimestamps(post.caption, `post-modal-${post.id}`)}
              </div>
            ) : (
              <p className="text-xs italic text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">No caption</p>
            )}
          </div>

          {/* Actions footer */}
          <div className="px-4 py-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => onToggleLike(post.id)}
                aria-pressed={liked}
                aria-label={liked ? 'Unlike post' : 'Like post'}
                className={`inline-flex items-center gap-1.5 py-1 rounded-full text-[13px] tabular-nums transition-colors ${
                  liked
                    ? 'text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-primary)]/85 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white'
                }`}
              >
                <ThumbsUp
                  className={`h-[17px] w-[17px] ${liked ? 'fill-current' : ''}`}
                  strokeWidth={1.65}
                />
                {likeCount > 0 && <span>{likeCount}</span>}
              </button>

              <button
                type="button"
                onClick={() => onToggleLike(post.id)}
                aria-label={liked ? 'Remove heart' : 'Heart post'}
                aria-pressed={liked}
                className={`inline-flex items-center py-0.5 transition-opacity ${
                  liked || likeCount > 0 ? 'opacity-100' : 'opacity-60 hover:opacity-100'
                }`}
              >
                <CreatorHeartBadge
                  src={author?.avatarUrl}
                  name={displayName}
                  seed={post.authorId}
                  active={liked || likeCount > 0}
                />
              </button>

              {post.caption && (
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy post text"
                  title={copied ? 'Copied' : 'Copy text'}
                  className="inline-flex items-center gap-1 py-1 text-[12.5px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-[#10B981]" strokeWidth={2} />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.65} />
                  )}
                </button>
              )}
            </div>

            {isOwner && (
              <div className="flex items-center gap-1.5">
                {confirmDelete && !deleting && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 px-2.5 rounded-full text-[11.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  disabled={deleting}
                  className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                    confirmDelete
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                  }`}
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>{confirmDelete ? 'Confirm' : 'Delete'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
