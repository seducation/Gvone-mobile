import { Users } from 'lucide-react';
import { getAvatarColorClass, getInitials } from '../lib/appwriteConfig';

interface AvatarProps {
  name: string;
  seed?: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isGroup?: boolean;
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

const DOT_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-2 w-2 border',
  sm: 'h-2.5 w-2.5 border-[1.5px]',
  md: 'h-3 w-3 border-2',
  lg: 'h-3 w-3 border-2',
  xl: 'h-4 w-4 border-2',
};

export function Avatar({
  name,
  seed,
  src,
  size = 'md',
  isGroup = false,
  isOnline = false,
  className = '',
}: AvatarProps) {
  const colorClass = getAvatarColorClass(seed || name);
  const sizeClass = SIZE_CLASSES[size];

  return (
    <div className={`relative shrink-0 select-none ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          className={`${sizeClass} rounded-full object-cover bg-[#E9EDEF] dark:bg-[#202C33]`}
        />
      ) : (
        <div
          className={`${sizeClass} ${colorClass} rounded-full flex items-center justify-center font-display font-semibold tracking-tight`}
          aria-label={name}
        >
          {isGroup ? (
            <Users className={size === 'xl' ? 'h-8 w-8' : size === 'xs' ? 'h-3.5 w-3.5' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
          ) : (
            getInitials(name)
          )}
        </div>
      )}
      {isOnline && !isGroup && (
        <span
          className={`absolute bottom-0 right-0 rounded-full bg-[#10B981] border-white dark:border-[var(--bg-surface)] ${DOT_CLASSES[size]}`}
          title="Online"
          aria-label="Online"
        />
      )}
    </div>
  );
}
