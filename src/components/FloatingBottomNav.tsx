import { Camera, Hash, Home, MessageSquare, User } from 'lucide-react';

export type NavTab = 'home' | 'chat' | 'thread' | 'profile';

interface FloatingBottomNavProps {
  activeTab: NavTab;
  onChange: (tab: NavTab) => void;
  onOpenCamera?: () => void;
  unreadCount?: number;
  className?: string;
}

const LEFT_ITEMS: {
  id: NavTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'chat', label: 'Chats', Icon: MessageSquare },
];

const RIGHT_ITEMS: {
  id: NavTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: 'thread', label: 'Threads', Icon: Hash },
  { id: 'profile', label: 'Profile', Icon: User },
];

export function FloatingBottomNav({
  activeTab,
  onChange,
  onOpenCamera,
  unreadCount = 0,
  className = '',
}: FloatingBottomNavProps) {
  const renderNavItem = ({
    id,
    label,
    Icon,
  }: {
    id: NavTab;
    label: string;
    Icon: typeof Home;
  }) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-current={isActive ? 'page' : undefined}
        className="group min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40 transition-transform active:scale-95"
      >
        <span
          className={`relative flex items-center justify-center h-7 px-3.5 rounded-full transition-colors duration-150 ${
            isActive
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] group-hover:bg-black/[0.04] dark:group-hover:bg-white/[0.05]'
          }`}
        >
          <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
          {id === 'chat' && unreadCount > 0 && (
            <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        <span
          className={`text-[10.5px] leading-none tracking-[-0.01em] whitespace-nowrap transition-colors ${
            isActive
              ? 'font-semibold text-[var(--text-primary)]'
              : 'font-normal text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-safe-float z-40 flex justify-center px-3 sm:px-4 ${className}`}
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto w-full max-w-[420px] rounded-[28px] bg-[var(--bg-canvas)]/92 dark:bg-[var(--bg-surface)]/92 backdrop-blur-xl px-2 py-1 border border-[var(--border-subtle)] shadow-[0_10px_30px_rgba(0,0,0,0.18)]"
      >
        <div className="grid grid-cols-5 items-center">
          {LEFT_ITEMS.map(renderNavItem)}

          <button
            type="button"
            onClick={onOpenCamera}
            aria-label="Open Snap camera"
            title="Open Snap camera"
            className="group min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/50 transition-transform active:scale-95"
          >
            <span className="flex items-center justify-center h-10 w-10 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] ring-1 ring-black/10 dark:ring-[var(--accent-primary)]/30 shadow-sm group-hover:opacity-90 transition-opacity">
              <Camera className="h-[19px] w-[19px]" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="text-[10.5px] leading-none font-medium text-[var(--text-primary)] whitespace-nowrap">
              Snap
            </span>
          </button>

          {RIGHT_ITEMS.map(renderNavItem)}
        </div>
      </nav>
    </div>
  );
}
