import React, { useState } from 'react';
import { getSafeInitials } from '../utils/textDisplay';

export interface FallbackImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'src'> {
  src?: string | null;
  fallbackLabel?: string;
  fallbackNode?: React.ReactNode;
  fallbackClassName?: string;
}

/** Renders an image with a resilient fallback placeholder when src is empty or 404s. */
export const FallbackImage: React.FC<FallbackImageProps> = ({
  src,
  alt = '',
  fallbackLabel,
  fallbackNode,
  className = '',
  fallbackClassName = '',
  style,
  ...rest
}) => {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!cleanSrc || failedSrc === cleanSrc) {
    const initials = getSafeInitials(fallbackLabel || alt, '');
    return (
      <div
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        style={style}
        className={`flex h-full w-full items-center justify-center overflow-hidden bg-black/15 dark:bg-white/10 text-current select-none ${fallbackClassName}`}
      >
        {fallbackNode ?? (
          <span className="font-mono text-xs font-bold tracking-wider opacity-75">
            {initials || 'IMG'}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      className={className}
      style={style}
      onError={() => setFailedSrc(cleanSrc)}
      {...rest}
    />
  );
};
