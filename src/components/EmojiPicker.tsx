import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  className?: string;
}

const CATEGORIES: { label: string; emojis: { char: string; keywords: string }[] }[] = [
  {
    label: 'Smileys',
    emojis: [
      { char: '😀', keywords: 'happy smile' },
      { char: '😂', keywords: 'laugh joy' },
      { char: '🥹', keywords: 'happy tear' },
      { char: '😊', keywords: 'warm blush' },
      { char: '😍', keywords: 'love heart eyes' },
      { char: '🥳', keywords: 'party celebrate' },
      { char: '😎', keywords: 'cool sunglasses' },
      { char: '🤔', keywords: 'think' },
      { char: '😅', keywords: 'sweat relief' },
      { char: '😴', keywords: 'sleep tired' },
      { char: '🙏', keywords: 'thanks please' },
      { char: '🫡', keywords: 'salute respect' },
      { char: '😭', keywords: 'cry sad' },
      { char: '😮', keywords: 'wow surprised' },
      { char: '🤗', keywords: 'hug' },
      { char: '😌', keywords: 'calm relaxed' },
    ],
  },
  {
    label: 'Gestures',
    emojis: [
      { char: '👍', keywords: 'thumbs up ok yes' },
      { char: '👎', keywords: 'thumbs down no' },
      { char: '👏', keywords: 'clap bravo' },
      { char: '🙌', keywords: 'hands celebrate' },
      { char: '🤝', keywords: 'handshake agree' },
      { char: '✌️', keywords: 'peace victory' },
      { char: '👌', keywords: 'ok perfect' },
      { char: '💪', keywords: 'strong muscle' },
      { char: '👋', keywords: 'wave hello bye' },
      { char: '🫶', keywords: 'heart hands love' },
    ],
  },
  {
    label: 'Hearts & Symbols',
    emojis: [
      { char: '❤️', keywords: 'red heart love' },
      { char: '💚', keywords: 'green heart' },
      { char: '💙', keywords: 'blue heart' },
      { char: '✨', keywords: 'sparkle stars' },
      { char: '🔥', keywords: 'fire lit hot' },
      { char: '🎉', keywords: 'confetti party' },
      { char: '⭐', keywords: 'star' },
      { char: '✅', keywords: 'check done' },
      { char: '🚀', keywords: 'rocket launch' },
      { char: '☕', keywords: 'coffee break' },
      { char: '📌', keywords: 'pin note' },
      { char: '💬', keywords: 'chat message' },
    ],
  },
];

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export function EmojiPicker({ onSelect, onClose, className = '' }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointer = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const trimmed = query.trim().toLowerCase();

  return (
    <div
      ref={ref}
      className={`panel-enter w-72 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] shadow-xl overflow-hidden ${className}`}
    >
      <div className="p-2.5 border-b border-[var(--border-subtle)] dark:border-white/[0.1]">
        <div className="relative">
          <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] dark:text-[var(--text-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emoji"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
          />
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto relay-scroll p-2.5 space-y-3">
        {CATEGORIES.map((cat) => {
          const items = trimmed
            ? cat.emojis.filter((e) => e.keywords.includes(trimmed) || e.char === trimmed)
            : cat.emojis;
          if (items.length === 0) return null;
          return (
            <div key={cat.label}>
              <div className="text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)] px-1 mb-1.5">
                {cat.label}
              </div>
              <div className="grid grid-cols-8 gap-0.5">
                {items.map((item) => (
                  <button
                    key={item.char}
                    type="button"
                    onClick={() => onSelect(item.char)}
                    className="h-8 w-8 flex items-center justify-center rounded-md text-lg hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                    title={item.keywords}
                  >
                    {item.char}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
