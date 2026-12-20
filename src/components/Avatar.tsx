import { useState } from 'react';
import { getInitials } from '../shared/chatLogic';

interface SingleAvatarProps {
  name: string;
  src?: string;
  accentColor?: string;
  size?: 'xs' | 'group-sm' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<SingleAvatarProps['size']>, string> = {
  xs: 'h-5 w-5 text-[10px]',
  'group-sm': 'h-7 w-7 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

const DOT_CLASSES: Record<NonNullable<SingleAvatarProps['size']>, string> = {
  xs: 'h-1.5 w-1.5 ring-1',
  'group-sm': 'h-2 w-2 ring-2',
  sm: 'h-2.5 w-2.5 ring-2',
  md: 'h-3 w-3 ring-2',
  lg: 'h-3.5 w-3.5 ring-2',
  xl: 'h-4 w-4 ring-[3px]',
};

export function Avatar({
  name,
  src,
  accentColor = '#0084FF',
  size = 'md',
  isOnline = false,
}: SingleAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const showImage = Boolean(src && src.trim().length > 0 && src !== failedSrc);

  return (
    <span className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]}`}>
      {showImage ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className="h-full w-full rounded-full object-cover bg-slate-200 dark:bg-slate-700"
        />
      ) : (
        <span
          aria-hidden="true"
          style={{ backgroundColor: accentColor }}
          className="flex h-full w-full items-center justify-center rounded-full font-display font-semibold text-white select-none"
        >
          {getInitials(name)}
        </span>
      )}
      {isOnline && (
        <span
          aria-label="Active now"
          className={`absolute right-0 bottom-0 rounded-full bg-[#31A24C] ring-white dark:ring-[#242526] ${DOT_CLASSES[size]}`}
        />
      )}
    </span>
  );
}

interface GroupAvatarProps {
  participants: { name: string; avatarUrl?: string; accentColor?: string }[];
  size?: 'sm' | 'md' | 'lg';
  isOnline?: boolean;
}

export function GroupAvatar({
  participants,
  size = 'md',
  isOnline = false,
}: GroupAvatarProps) {
  const first = participants[0] ?? { name: 'Group' };
  const second = participants[1] ?? first;
  const containerClass =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  const subSize: SingleAvatarProps['size'] =
    size === 'sm' ? 'xs' : size === 'lg' ? 'sm' : 'group-sm';

  return (
    <span className={`relative inline-block shrink-0 ${containerClass}`}>
      <span className="absolute top-0 right-0">
        <Avatar
          name={second.name}
          src={second.avatarUrl}
          accentColor={second.accentColor}
          size={subSize}
        />
      </span>
      <span className="absolute bottom-0 left-0 rounded-full ring-2 ring-white dark:ring-[#242526]">
        <Avatar
          name={first.name}
          src={first.avatarUrl}
          accentColor={first.accentColor}
          size={subSize}
        />
      </span>
      {isOnline && (
        <span
          aria-label="Active members"
          className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-[#31A24C] ring-2 ring-white dark:ring-[#242526]"
        />
      )}
    </span>
  );
}
