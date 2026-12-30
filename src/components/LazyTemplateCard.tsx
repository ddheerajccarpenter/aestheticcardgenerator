import React, { useEffect, useRef, useState } from 'react';
import { getStageInnerWidth } from '../utils/templateAspectRatio';

const observerCallbacks = new WeakMap<Element, () => void>();
const pendingReveals: Array<() => void> = [];
let revealRafId: number | null = null;
let sharedObserver: IntersectionObserver | null = null;

function flushPendingReveals() {
  revealRafId = null;
  const batch = pendingReveals.splice(0, pendingReveals.length);
  for (const reveal of batch) reveal();
}

function getSharedObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        let queued = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const reveal = observerCallbacks.get(entry.target);
          sharedObserver?.unobserve(entry.target);
          observerCallbacks.delete(entry.target);
          if (reveal) {
            pendingReveals.push(reveal);
            queued = true;
          }
        }
        if (queued && revealRafId === null) {
          revealRafId = window.requestAnimationFrame(flushPendingReveals);
        }
      },
      { rootMargin: '240px 0px', threshold: 0.05 }
    );
  }
  return sharedObserver;
}

const LazyTemplateCardInner: React.FC<{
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
    let cancelled = false;
    observerCallbacks.set(node, () => {
      if (!cancelled) setInView(true);
    });
    io.observe(node);
    return () => {
      cancelled = true;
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
          className="relative h-full w-full overflow-hidden bg-black/[0.04] dark:bg-white/[0.03] p-4 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="h-2.5 w-14 rounded bg-black/[0.08] dark:bg-white/[0.07]" />
            <div className="h-3 w-8 rounded bg-black/[0.06] dark:bg-white/[0.05]" />
          </div>
          <div className="flex flex-col gap-2 my-auto">
            <div className="h-4 w-4/5 rounded bg-black/[0.08] dark:bg-white/[0.08]" />
            <div className="h-3 w-3/5 rounded bg-black/[0.06] dark:bg-white/[0.05]" />
          </div>
          <div className="h-2 w-16 rounded bg-black/[0.06] dark:bg-white/[0.05]" />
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

export const LazyTemplateCard = React.memo(LazyTemplateCardInner);
