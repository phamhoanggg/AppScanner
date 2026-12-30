import { useState } from 'react';
import { iconUrl } from '../lib/iconUrl';

const SIZES = {
  36: 'w-9 h-9 rounded-xl',
  40: 'w-10 h-10 rounded-xl',
  48: 'w-12 h-12 rounded-xl',
  64: 'w-16 h-16 rounded-2xl border border-slate-700',
} as const;

/** Decorative: the game title is always printed next to it, so the alt text stays empty. */
export function GameIcon({ src, size }: { src: string; size: keyof typeof SIZES }) {
  // The URL that failed last; falls back from the small version to the original, then to a blank tile.
  const [failed, setFailed] = useState<string | null>(null);
  const small = iconUrl(src, size);
  const url = failed === src ? '' : failed === small ? src : small;

  if (!url) return <div className={`${SIZES[size]} bg-slate-800 shrink-0`} />;
  return (
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(url)}
      className={`${SIZES[size]} object-cover bg-slate-800 shrink-0`}
    />
  );
}
