import { ExternalLink } from 'lucide-react';
import { extractFirstSafeUrl } from '../shared/chatLogic';

interface RichMessageTextProps {
  text: string;
  isOwnBubble?: boolean;
  showLinkPreview?: boolean;
}

const TOKEN_SPLIT = /(https?:\/\/[^\s<>"{}|\\^`[\]]+|@[a-z0-9_.]{2,30})/gi;

export function RichMessageText({
  text,
  isOwnBubble = false,
  showLinkPreview = true,
}: RichMessageTextProps) {
  const safePreview = showLinkPreview ? extractFirstSafeUrl(text) : null;
  const parts = text.split(TOKEN_SPLIT);

  return (
    <>
      <span>
        {parts.map((part, idx) => {
          if (/^https?:\/\//i.test(part)) {
            const urlObj = extractFirstSafeUrl(part);
            if (urlObj) {
              return (
                <a
                  key={`${idx}-${part}`}
                  href={urlObj.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`underline underline-offset-2 ${
                    isOwnBubble
                      ? 'text-white/95 hover:text-white'
                      : 'text-[#0084FF] hover:text-[#006ACC] dark:text-[#4599FF]'
                  }`}
                >
                  {part}
                </a>
              );
            }
          }
          if (/^@[a-z0-9_.]{2,30}$/i.test(part)) {
            return (
              <span
                key={`${idx}-${part}`}
                className={`font-semibold ${
                  isOwnBubble
                    ? 'text-white underline decoration-white/40 underline-offset-2'
                    : 'text-[#0084FF] dark:text-[#4599FF]'
                }`}
              >
                {part}
              </span>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </span>

      {safePreview && (
        <a
          href={safePreview.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-2 flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
            isOwnBubble
              ? 'border-white/25 bg-black/15 text-white hover:bg-black/25'
              : 'border-slate-200 bg-[#F7F8FA] text-[#050505] hover:bg-slate-100 dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]/60'
          }`}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{safePreview.hostname}</p>
            <p
              className={`truncate text-[11px] ${
                isOwnBubble
                  ? 'text-white/80'
                  : 'text-[#65676B] dark:text-[#B0B3B8]'
              }`}
            >
              {safePreview.pathname || safePreview.href}
            </p>
          </div>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" />
        </a>
      )}
    </>
  );
}
