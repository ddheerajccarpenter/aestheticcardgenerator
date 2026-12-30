import React, { useEffect, useRef, useState } from 'react';
import { getStageInnerWidth } from '../utils/templateAspectRatio';

const observerCallbacks = new WeakMap<Element, () => void>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const reveal = observerCallbacks.get(entry.target);
          sharedObserver?.unobserve(entry.target);
          observerCallbacks.delete(entry.target);
          reveal?.();
        }
      },
      { rootMargin: '240px 0px', threshold: 0.05 }
    );
  }
  return sharedObserver;
}

export const LazyTemplateCard: React.FC<{
  aspectRatioClass?: string;
  aspectRatio?: number;
  stageRatio?: number;
  stageClassName?: string;
  className?: string;
  eager?: boolean;
  children: React.ReactNode;
}> = ({ aspectRatioClass = 'aspect-[4/5]', aspectRatio, stageRatio, stageClassName = '', className = '', eager = false, children }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Match SSR and initial client render deterministically to avoid dumping 1MB+ of hidden cards and hydration mismatches
  const [inView, setInView] = useState<boolean>(eager);

  useEffect(() => {
    if (inView) return;
    const node = hostRef.current;
    const io = getSharedObserver();
    if (!node || !io) {
      setInView(true);
      return;
    }
    observerCallbacks.set(node, () => setInView(true));
    io.observe(node);
    return () => {
      io.unobserve(node);
      observerCallbacks.delete(node);
    };
  }, [inView]);

  const cardFrame = (
    <div
      ref={hostRef}
      className={`relative w-full overflow-hidden ${aspectRatioClass} ${className}`}
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      {inView ? (
        <div className="h-full w-full">{children}</div>
      ) : (
        <div
          aria-hidden="true"
          className="relative h-full w-full overflow-hidden bg-black/[0.05] dark:bg-white/[0.04] p-4 flex flex-col justify-between"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-black/[0.06] dark:via-white/[0.08] to-transparent animate-shimmer-sweep pointer-events-none" />
          <div className="flex items-center justify-between relative z-10">
            <div className="h-2.5 w-14 rounded bg-black/[0.09] dark:bg-white/[0.08] animate-pulse" />
            <div className="h-3.5 w-8 rounded-full bg-black/[0.07] dark:bg-white/[0.06] animate-pulse" />
          </div>
          <div className="flex flex-col gap-2 my-auto relative z-10">
            <div className="h-4 w-4/5 rounded bg-black/[0.09] dark:bg-white/[0.09] animate-pulse" />
            <div className="h-3 w-3/5 rounded bg-black/[0.07] dark:bg-white/[0.06] animate-pulse" />
          </div>
          <div className="h-2 w-16 rounded bg-black/[0.07] dark:bg-white/[0.06] animate-pulse relative z-10" />
        </div>
      )}
    </div>
  );

  if (!stageRatio) return cardFrame;

  const resolvedRatio = aspectRatio ?? 4 / 5;
  return (
    <div className={stageClassName}>
      <div className="flex w-full items-center justify-center" style={{ aspectRatio: stageRatio }}>
        <div className="shrink-0" style={{ width: getStageInnerWidth(resolvedRatio, stageRatio) }}>
          {cardFrame}
        </div>
      </div>
    </div>
  );
};
