import React, { useState, useEffect, useRef, useCallback } from 'react';
import { isReducedMotion, useMotionPaused } from '../utils/motion';
import { safeLocalStorageGet, safeLocalStorageSet } from '../services/storageManager';

export type CharacterMood = 'idle' | 'happy' | 'surprised' | 'winking' | 'thinking' | 'celebrating';
export type CharacterType = 'mochi';

export interface CompanionMeta {
  id: CharacterType;
  name: string;
  badge: string;
  role: string;
  greeting: string;
}

export const COMPANION_ROSTER: CompanionMeta[] = [
  {
    id: 'mochi',
    name: 'Mochi',
    badge: 'Mochi',
    role: 'Studio pup',
    greeting: 'Warm tones keep cards readable on paper and dark backgrounds.',
  },
];

interface Position {
  x: number;
  y: number;
}

const FRAME_BUDGET_MS = 1000 / 60;
const EMOTE_LIST = ['Balanced', 'Crisp', 'Layered', 'Warm', 'Steady'];

export const StudioCompanion: React.FC = () => {
  const currentMeta = COMPANION_ROSTER[0];
  const [mood, setMood] = useState<CharacterMood>('idle');
  const [position, setPosition] = useState<Position | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [clickAnim, setClickAnim] = useState(false);
  const [wiggleAnim, setWiggleAnim] = useState(false);
  const [emote, setEmote] = useState<string | null>(null);
  const motionPaused = useMotionPaused();

  const companionRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const eyeLayerRef = useRef<SVGGElement>(null);
  const dragRafRef = useRef<number | null>(null);
  const latestDragPosRef = useRef<Position | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    hasMoved: boolean;
  } | null>(null);
  const lastInteractionTime = useRef(0);
  const lastScrollY = useRef(0);
  const lastScrollTs = useRef(0);
  const hasTriggeredEndScroll = useRef(false);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) cancelAnimationFrame(dragRafRef.current);
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, []);

  const getCompanionSize = useCallback(() => {
    if (typeof window === 'undefined') return 64;
    return window.innerWidth >= 768 ? 96 : 64;
  }, []);

  const clampCoordinates = useCallback((x: number, y: number): Position => {
    if (typeof window === 'undefined') return { x, y };
    const size = getCompanionSize();
    const minY = 72;
    const bottomSafety = window.innerWidth < 768 ? 84 : 20;
    const effectiveBottomSafety = window.location.pathname.startsWith('/canvas') && window.innerWidth < 1024 ? 84 : bottomSafety;
    const maxY = Math.max(minY, window.innerHeight - size - effectiveBottomSafety);
    const minX = 12;
    const maxX = Math.max(minX, window.innerWidth - size - 12);
    return {
      x: Math.min(Math.max(minX, x), maxX),
      y: Math.min(Math.max(minY, y), maxY),
    };
  }, [getCompanionSize]);

  // Restore saved pup position on mount (always renders only the tiny pup, no popover panel)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const size = getCompanionSize();
    const saved = safeLocalStorageGet('acg_companion_pos');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          setPosition(clampCoordinates(parsed.x, parsed.y));
          return;
        }
      } catch {
        // Ignore corrupt saved position
      }
    }
    const path = window.location.pathname;
    const isDesktopCanvas = path.startsWith('/canvas') && window.innerWidth >= 1024;
    const isMobileStudio = (path.startsWith('/canvas') || path.startsWith('/create')) && window.innerWidth < 1024;
    const initBottomSafety = window.innerWidth < 768 || (path.startsWith('/canvas') && window.innerWidth < 1024) ? 84 : 16;
    const defaultX = isDesktopCanvas
      ? 10
      : isMobileStudio
        ? 12
        : window.innerWidth - size - (window.innerWidth >= 768 ? 20 : 12);
    const defaultY = window.innerHeight - size - initBottomSafety;
    setPosition(clampCoordinates(defaultX, defaultY));
  }, [clampCoordinates, getCompanionSize]);

  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => (prev ? clampCoordinates(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, [clampCoordinates]);

  // Fine-pointer eye tracking capped at 60fps via direct DOM transforms (zero React re-renders, skips touch)
  useEffect(() => {
    if (motionPaused || mood === 'happy' || mood === 'celebrating') return;
    if (typeof window !== 'undefined' && !(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false)) {
      return;
    }

    let rafId: number | null = null;
    let lastTs = 0;
    let cachedCenterX = window.innerWidth - 60;
    let cachedCenterY = window.innerHeight - 80;
    let lastX = 0;
    let lastY = 0;

    const refreshBounds = () => {
      if (!companionRef.current) return;
      const rect = companionRef.current.getBoundingClientRect();
      cachedCenterX = rect.left + rect.width / 2;
      cachedCenterY = rect.top + rect.height / 2;
    };
    refreshBounds();

    const handlePointerMove = (e: MouseEvent) => {
      if (document.visibilityState === 'hidden') return;
      const now = performance.now();
      if (rafId !== null || now - lastTs < FRAME_BUDGET_MS) return;
      lastTs = now;
      const { clientX, clientY } = e;

      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!companionRef.current) return;
        const dx = clientX - cachedCenterX;
        const dy = clientY - cachedCenterY;
        const dist = Math.hypot(dx, dy) || 1;
        const clampDist = Math.min(dist, 320) / 320;
        const nextX = (dx / dist) * clampDist;
        const nextY = (dy / dist) * clampDist;
        if (Math.abs(lastX - nextX) < 0.03 && Math.abs(lastY - nextY) < 0.03) return;
        lastX = nextX;
        lastY = nextY;
        if (eyeLayerRef.current) {
          eyeLayerRef.current.style.transform = `translate3d(${(nextX * 4.2).toFixed(2)}px, ${(nextY * 3.6).toFixed(2)}px, 0)`;
        }
        if (avatarRef.current) {
          avatarRef.current.style.transform = `rotate(${(nextX * 0.08).toFixed(4)}rad)`;
        }
      });
    };

    window.addEventListener('mousemove', handlePointerMove, { passive: true });
    window.addEventListener('resize', refreshBounds, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('resize', refreshBounds);
    };
  }, [motionPaused, mood, position]);

  // Idle blink and gentle curiosity wiggle (paused when tab hidden or motion paused)
  useEffect(() => {
    if (motionPaused) return;
    const blinkInterval = setInterval(() => {
      if (document.visibilityState === 'hidden' || isReducedMotion()) return;
      if (mood === 'idle') {
        setMood('winking');
        schedule(() => setMood('idle'), 220);
      }
    }, 5200);
    const wiggleInterval = setInterval(() => {
      if (document.visibilityState === 'hidden' || isReducedMotion()) return;
      if (mood === 'idle' && !isDragging) {
        setWiggleAnim(true);
        schedule(() => setWiggleAnim(false), 480);
      }
    }, 10500);
    return () => {
      clearInterval(blinkInterval);
      clearInterval(wiggleInterval);
    };
  }, [mood, isDragging, motionPaused, schedule]);

  // 60fps-throttled scroll reaction with cached scrollHeight (zero forced reflow during scroll)
  useEffect(() => {
    let rafId: number | null = null;
    let totalHeight = document.documentElement.scrollHeight;
    const measureHeight = () => {
      totalHeight = document.documentElement.scrollHeight;
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureHeight) : null;
    ro?.observe(document.documentElement);

    const handleScroll = () => {
      if (document.visibilityState === 'hidden') return;
      const now = performance.now();
      if (rafId !== null || now - lastScrollTs.current < FRAME_BUDGET_MS) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const ts = performance.now();
        const dt = Math.max(FRAME_BUDGET_MS, ts - lastScrollTs.current);
        const y = window.scrollY;
        const speed = Math.abs(y - lastScrollY.current) / dt;
        lastScrollY.current = y;
        lastScrollTs.current = ts;

        const scrollBottom = window.innerHeight + y;
        if (totalHeight > window.innerHeight + 100 && scrollBottom >= totalHeight - 90) {
          if (!hasTriggeredEndScroll.current) {
            hasTriggeredEndScroll.current = true;
            setMood('celebrating');
            setEmote('Bottom');
            if (!isReducedMotion()) setClickAnim(true);
            schedule(() => {
              setClickAnim(false);
              setEmote(null);
              setMood('idle');
            }, 1400);
          }
          return;
        }
        if (scrollBottom < totalHeight - 240) {
          hasTriggeredEndScroll.current = false;
        }

        if (!motionPaused && !isReducedMotion() && speed > 1.8 && mood === 'idle') {
          setMood('surprised');
          schedule(() => setMood('idle'), 360);
        }
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', measureHeight, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', measureHeight);
    };
  }, [motionPaused, mood, schedule]);

  // Theme switch reaction
  useEffect(() => {
    const handleThemeSwitched = (e: Event) => {
      const nextTheme = (e as CustomEvent<{ theme?: string }>)?.detail?.theme;
      setMood('surprised');
      setEmote(nextTheme === 'light' ? 'Light' : 'Dark');
      if (!isReducedMotion()) setClickAnim(true);
      schedule(() => {
        setClickAnim(false);
        setEmote(null);
        setMood('happy');
        schedule(() => setMood('idle'), 900);
      }, 900);
    };

    window.addEventListener('acg:theme-switched', handleThemeSwitched);
    return () => window.removeEventListener('acg:theme-switched', handleThemeSwitched);
  }, [schedule]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const currentPos = position || { x: window.innerWidth - 100, y: window.innerHeight - 100 };
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: currentPos.x,
      origY: currentPos.y,
      hasMoved: false,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer
    }
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.hasMoved = true;
    latestDragPosRef.current = clampCoordinates(dragRef.current.origX + dx, dragRef.current.origY + dy);
    if (dragRafRef.current === null) {
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = null;
        const next = latestDragPosRef.current;
        if (next && companionRef.current) {
          companionRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
        }
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const wasMoved = drag.hasMoved;
    dragRef.current = null;
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    latestDragPosRef.current = null;
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Capture already released
    }
    if (wasMoved) {
      const finalPos = clampCoordinates(drag.origX + (e.clientX - drag.startX), drag.origY + (e.clientY - drag.startY));
      setPosition(finalPos);
      safeLocalStorageSet('acg_companion_pos', JSON.stringify(finalPos));
      return;
    }
    handleCharacterClick();
  };

  // Click/tap reacts in place with squash, expression cycle, and floating word (never opens a panel)
  const handleCharacterClick = () => {
    const now = Date.now();
    if (now - lastInteractionTime.current < 280) return;
    lastInteractionTime.current = now;

    if (!isReducedMotion()) {
      setClickAnim(true);
      schedule(() => setClickAnim(false), 320);
    }
    const nextEmote = EMOTE_LIST[Math.floor(Math.random() * EMOTE_LIST.length)];
    setEmote(nextEmote);
    schedule(() => setEmote(null), 860);

    setMood((prev) => {
      if (prev === 'idle') return 'happy';
      if (prev === 'happy') return 'winking';
      if (prev === 'winking') return 'surprised';
      if (prev === 'surprised') return 'thinking';
      return 'happy';
    });
    schedule(() => setMood('idle'), 1100);
  };

  return (
    <aside
      ref={companionRef}
      aria-label={`${currentMeta.name} companion`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'fixed',
        left: position ? 0 : undefined,
        top: position ? 0 : undefined,
        transform: position ? `translate3d(${position.x}px, ${position.y}px, 0)` : undefined,
        bottom: position ? undefined : '5rem',
        right: position ? undefined : '1rem',
        touchAction: 'none',
        transition: isDragging ? 'none' : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={`fixed z-40 select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      <div className="relative">
        {emote && (
          <div
            aria-hidden="true"
            className="absolute -top-7 left-1/2 -translate-x-1/2 rounded-md border border-[var(--app-border-subtle)] bg-[var(--app-surface)] px-2 py-0.5 text-[11px] font-mono text-[var(--app-text-primary)] pointer-events-none animate-float-emote z-30 whitespace-nowrap"
          >
            {emote}
          </div>
        )}

        <div
          ref={avatarRef}
          onClick={handleCharacterClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleCharacterClick();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label={`Play with ${currentMeta.name}. Drag to move.`}
          className={`relative w-16 h-16 md:w-24 md:h-24 rounded-2xl md:rounded-3xl border border-[var(--app-border-subtle)] bg-[var(--app-surface)] shadow-md hover:border-[var(--app-accent)] overflow-hidden transition-[border-color,transform] duration-150 flex items-center justify-center cursor-pointer select-none ${
            clickAnim
              ? 'animate-companion-squash'
              : wiggleAnim
              ? 'animate-companion-wiggle'
              : ''
          }`}
        >
          <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
            <rect width="100" height="100" fill="var(--app-surface-secondary, #241b22)" />
            <circle cx="34" cy="54" r="18" fill="#fdfaf6" />
            <circle cx="66" cy="54" r="18" fill="#fdfaf6" />
            <circle cx="44" cy="40" r="18" fill="#fdfaf6" />
            <circle cx="58" cy="40" r="16" fill="#fdfaf6" />
            <rect x="34" y="48" width="32" height="24" fill="#fdfaf6" />
            <g ref={eyeLayerRef}>
              {mood === 'happy' || mood === 'celebrating' ? (
                <>
                  <path d="M 35 48 Q 40 42 45 48" fill="none" stroke="#382732" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M 55 48 Q 60 42 65 48" fill="none" stroke="#382732" strokeWidth="2.5" strokeLinecap="round" />
                </>
              ) : mood === 'winking' ? (
                <>
                  <path d="M 35 48 Q 40 44 45 48" fill="none" stroke="#382732" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="62" cy="48" r="3.5" fill="#382732" />
                  <circle cx="63" cy="47" r="1.2" fill="#ffffff" />
                </>
              ) : mood === 'surprised' ? (
                <>
                  <circle cx="38" cy="47" r="4.4" fill="#382732" />
                  <circle cx="62" cy="47" r="4.4" fill="#382732" />
                  <circle cx="39.5" cy="45.5" r="1.5" fill="#ffffff" />
                  <circle cx="63.5" cy="45.5" r="1.5" fill="#ffffff" />
                </>
              ) : (
                <>
                  <circle cx="38" cy="48" r="3.5" fill="#382732" />
                  <circle cx="62" cy="48" r="3.5" fill="#382732" />
                  <circle cx="39" cy="47" r="1.2" fill="#ffffff" />
                  <circle cx="63" cy="47" r="1.2" fill="#ffffff" />
                </>
              )}
            </g>
            <circle cx="33" cy="57" r="5" fill="#f472b6" opacity="0.6" />
            <circle cx="67" cy="57" r="5" fill="#f472b6" opacity="0.6" />
            {mood === 'surprised' ? (
              <circle cx="50" cy="59" r="3.2" fill="#e11d48" />
            ) : (
              <path d="M 46 57 Q 50 63 54 57" fill="none" stroke="#e11d48" strokeWidth="2" strokeLinecap="round" />
            )}
            <polygon points="50,22 52,27 57,27 53,30 55,35 50,32 45,35 47,30 43,27 48,27" fill="#fbbf24" />
          </svg>
        </div>
      </div>
    </aside>
  );
};
