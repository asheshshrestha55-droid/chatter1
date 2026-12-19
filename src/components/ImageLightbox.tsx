import { Download, X } from 'lucide-react';
import { formatDividerTimestamp } from '../shared/chatLogic';
import type { Message, UserProfile } from '../shared/types';
import { Avatar } from './Avatar';

interface ImageLightboxProps {
  message: Message;
  sender?: UserProfile;
  onClose: () => void;
}

export function ImageLightbox({
  message,
  sender,
  onClose,
}: ImageLightboxProps) {
  if (!message.imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full resolution image viewer"
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="z-10 flex shrink-0 items-center justify-between px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+1rem)] text-white"
      >
        <div className="flex items-center gap-3 min-w-0">
          {sender && (
            <Avatar
              name={sender.name}
              src={sender.avatarUrl}
              accentColor={sender.accentColor}
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {sender?.name ?? 'Shared photo'}
            </p>
            <p className="text-xs text-white/70 tabular-nums">
              {formatDividerTimestamp(message.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={message.imageUrl}
            download
            aria-label="Download photo"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Download className="h-4.5 w-4.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8"
        onClick={onClose}
      >
        <img
          src={message.imageUrl}
          alt={message.imageCaption || 'Shared image'}
          referrerPolicy="no-referrer"
          onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
        />
      </div>

      {message.imageCaption && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-black/60 px-6 py-3 text-center text-sm text-white"
        >
          {message.imageCaption}
        </div>
      )}
    </div>
  );
}
