import { useState } from 'react';
import { isRtlBook } from '../utils/isbn';

interface BookCoverProps {
  src?: string | null;
  title: string;
  author?: string | null;
  language?: string | null;
  script?: string | null;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const CLOTH_PALETTES = [
  'bg-[#1E3A5F] text-[#F5F1E8]', // deep archival navy
  'bg-[#2C4A3E] text-[#F4F2EB]', // forest bookcloth
  'bg-[#5B2C32] text-[#FAF5F0]', // oxblood linen
  'bg-[#3F3A36] text-[#F5F2EB]', // charcoal buckram
  'bg-[#4A3B59] text-[#F6F3F9]', // muted plum cloth
  'bg-[#6B4E2E] text-[#FAF6EE]', // ochre leatherette
];

function pickPalette(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CLOTH_PALETTES[hash % CLOTH_PALETTES.length];
}

export function BookCover({
  src,
  title,
  author,
  language,
  script,
  className = '',
  size = 'md',
}: BookCoverProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;
  const rtl = isRtlBook({ language, script, text: title });
  const palette = pickPalette(`${title}:${author ?? ''}`);

  const titleSizeClass =
    size === 'sm'
      ? 'text-xs leading-snug'
      : size === 'lg'
        ? 'text-xl leading-snug'
        : 'text-sm leading-snug';

  const authorSizeClass =
    size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs' : 'text-[11px]';

  if (showImage && src) {
    return (
      <div
        className={`relative aspect-[2/3] overflow-hidden rounded-md bg-[#EAE4DA] dark:bg-[#24201C] border border-black/10 dark:border-white/10 ${className}`}
      >
        <img
          src={src}
          alt={`Cover of ${title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth < 20 || img.naturalHeight < 20) {
              setFailed(true);
            }
          }}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  // Archival cloth-bound fallback cover with spine crease and original-script typography
  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className={`relative aspect-[2/3] overflow-hidden rounded-md border border-black/15 dark:border-white/15 flex flex-col justify-between p-3.5 select-none ${palette} ${className}`}
      aria-label={`Fallback book cover for ${title}`}
    >
      {/* Subtle vertical spine groove */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 w-2.5 bg-black/15 ${rtl ? 'right-0 border-l border-white/15' : 'left-0 border-r border-white/15'}`}
      />
      <div className={`relative z-10 ${rtl ? 'pr-2' : 'pl-2'}`}>
        <div className="h-px w-8 bg-current opacity-35 mb-2.5" />
        <p className={`font-editorial font-semibold line-clamp-4 ${titleSizeClass}`}>
          {title}
        </p>
      </div>
      {author ? (
        <p
          className={`relative z-10 opacity-80 truncate ${rtl ? 'pr-2' : 'pl-2'} ${authorSizeClass}`}
        >
          {author}
        </p>
      ) : null}
    </div>
  );
}
