import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 md:top-auto md:bottom-4 md:left-4 md:translate-x-0 z-[60] flex items-center gap-2 rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg whitespace-nowrap"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline mode — showing cached content</span>
    </div>
  );
};
