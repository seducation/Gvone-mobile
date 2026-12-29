import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bot,
  Check,
  FileText,
  Forward,
  Hash,
  Image as ImageIcon,
  Loader2,
  Mic,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  getConversationDisplay,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

const MAX_FORWARD_TARGETS = 5;

export interface ForwardTarget {
  kind: 'conversation' | 'user';
  id: string;
  label: string;
}

interface ForwardMessageModalProps {
  message: ChatMessage | null;
  currentUserId: string;
  conversations: ChatConversation[];
  profiles: ChatUser[];
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onForward: (message: ChatMessage, targets: ForwardTarget[], note: string) => Promise<void>;
}

function getPreviewSummary(m: ChatMessage): string {
  if (m.attachment?.poll?.isPoll) return `Poll: ${m.attachment.poll.question}`;
  if (m.attachment?.rss?.isRss) return m.attachment.rss.title;
  if (m.text) return m.text;
  if (m.type === 'image') return m.attachment?.name || 'Photo';
  if (m.type === 'audio') return 'Voice message';
  if (m.type === 'file') return m.attachment?.name || 'File attachment';
  return 'Message';
}

export function ForwardMessageModal({
  message,
  currentUserId,
  conversations,
  profiles,
  profilesMap,
  onClose,
  onForward,
}: ForwardMessageModalProps) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ForwardTarget[]>([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    setSearch('');
    setSelected([]);
    setNote('');
    setError(null);
  }, [message?.id]);

  const { convOptions, contactOptions } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const existingDirectPeerIds = new Set<string>();

    const convs = conversations
      .filter((c) => c.participantIds.includes(currentUserId) && !isRssConversation(c))
      .map((conv) => {
        const display = getConversationDisplay(conv, currentUserId, profilesMap);
        if (conv.type === 'direct' && display.peer) {
          existingDirectPeerIds.add(display.peer.id);
        }
        return { conv, display };
      })
      .filter(({ display }) => !q || display.title.toLowerCase().includes(q))
      .sort((a, b) =>
        (b.conv.lastMessageAt || b.conv.createdAt).localeCompare(a.conv.lastMessageAt || a.conv.createdAt)
      );

    const contacts = profiles
      .filter((u) => u.id !== currentUserId && !existingDirectPeerIds.has(u.id))
      .filter((u) => !q || u.name.toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q));

    return { convOptions: convs, contactOptions: contacts };
  }, [conversations, profiles, profilesMap, currentUserId, search]);

  if (!message) return null;

  const isTargetSelected = (kind: 'conversation' | 'user', id: string) =>
    selected.some((t) => t.kind === kind && t.id === id);

  const toggleTarget = (target: ForwardTarget) => {
    setError(null);
    setSelected((prev) => {
      if (prev.some((t) => t.kind === target.kind && t.id === target.id)) {
        return prev.filter((t) => !(t.kind === target.kind && t.id === target.id));
      }
      if (prev.length >= MAX_FORWARD_TARGETS) {
        setError(`You can forward to up to ${MAX_FORWARD_TARGETS} chats at once.`);
        return prev;
      }
      return [...prev, target];
    });
  };

  const handleConfirm = async () => {
    if (selected.length === 0) {
      setError('Select at least one chat or contact.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onForward(message, selected, note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not forward message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Forward message"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Forward className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
              Forward message
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Message Preview */}
        <div className="px-5 pt-3.5 pb-2 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.06] dark:border-[var(--border-subtle)] flex items-start gap-2.5">
            <span className="mt-0.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0">
              {message.attachment?.poll?.isPoll ? (
                <BarChart3 className="h-4 w-4" />
              ) : message.type === 'image' ? (
                <ImageIcon className="h-4 w-4" />
              ) : message.type === 'audio' ? (
                <Mic className="h-4 w-4" />
              ) : message.type === 'file' ? (
                <FileText className="h-4 w-4" />
              ) : (
                <Forward className="h-3.5 w-3.5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                From {message.senderName}
              </div>
              <div className="text-[13px] text-[var(--text-primary)] dark:text-[var(--text-primary)] line-clamp-2 break-words">
                {getPreviewSummary(message)}
              </div>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="px-5 py-2 shrink-0">
          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats or people..."
              className="w-full pl-8.5 pr-3 py-2 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
            />
          </div>
        </div>

        {/* Destinations list */}
        <div className="flex-1 overflow-y-auto relay-scroll px-3 pb-2 space-y-0.5 min-h-[160px]">
          {convOptions.length === 0 && contactOptions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              No matching chats or contacts.
            </div>
          ) : (
            <>
              {convOptions.map(({ conv, display }) => {
                const checked = isTargetSelected('conversation', conv.id);
                return (
                  <button
                    key={`conv-${conv.id}`}
                    type="button"
                    onClick={() =>
                      toggleTarget({ kind: 'conversation', id: conv.id, label: display.title })
                    }
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      checked
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {isThreadConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Hash className="h-4 w-4" />
                      </span>
                    ) : isBotConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Bot className="h-4 w-4" />
                      </span>
                    ) : (
                      <Avatar
                        name={display.title}
                        seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                        src={display.avatarUrl}
                        size="sm"
                        isGroup={conv.type === 'group'}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                        {display.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                        {isThreadConversation(conv)
                          ? 'Thread'
                          : conv.type === 'group'
                          ? `${conv.participantIds.length} members`
                          : 'Direct chat'}
                      </div>
                    </div>
                    <span
                      className={`h-5 w-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        checked
                          ? 'bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)]'
                          : 'border-black/20 dark:border-white/25'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}

              {contactOptions.length > 0 && (
                <>
                  <div className="px-2.5 pt-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    Other contacts
                  </div>
                  {contactOptions.map((user) => {
                    const checked = isTargetSelected('user', user.id);
                    return (
                      <button
                        key={`user-${user.id}`}
                        type="button"
                        onClick={() => toggleTarget({ kind: 'user', id: user.id, label: user.name })}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors ${
                          checked
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {user.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                            {user.email || user.phone || 'Start direct chat'}
                          </div>
                        </div>
                        <span
                          className={`h-5 w-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                            checked
                              ? 'bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)]'
                              : 'border-black/20 dark:border-white/25'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </>
          )}
        </div>

        {/* Optional note + footer actions */}
        <div className="px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2.5 shrink-0">
          <input
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add an optional note..."
            className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] dark:bg-[var(--bg-elevated)] border border-black/[0.08] dark:border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] outline-none focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)]"
          />
          {error && <p className="text-xs text-rose-500">{error}</p>}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {selected.length > 0
                ? `${selected.length} / ${MAX_FORWARD_TARGETS} selected`
                : 'Select destinations'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || selected.length === 0}
                onClick={() => {
                  handleConfirm().catch(() => {});
                }}
                className="px-4 py-2 rounded-xl bg-[#0D1117] dark:bg-white text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-45 transition-opacity"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Forwarding...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>Forward</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
