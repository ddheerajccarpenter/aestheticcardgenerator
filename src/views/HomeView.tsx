import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CardTemplate } from '../types/card';
import { PALETTE_PRESETS, PRESET_TEMPLATES } from '../data/templates';
import { HOME_AEO_FAQ, PRODUCTION_DOMAIN, updatePageSEO } from '../utils/seo';
import { ArrowRight, ChevronLeft, ChevronRight, Search, Shuffle, X } from '../components/icons/faIcons';
import { UnifiedCardThumbnail } from '../components/UnifiedCardThumbnail';
import { LazyTemplateCard } from '../components/LazyTemplateCard';
import { getStageInnerWidth, getTemplateAspectRatio } from '../utils/templateAspectRatio';
import { AdSlot } from '../components/AdSlot';
import { getTemplateAmbientTones } from '../utils/templateAmbient';
import { setAmbientTones } from '../engines/ambientAtmosphere';
import { getCardGlowStyle } from '../utils/cardGlow';
import { getPalettesForBreakUi, getTemplatesForBreakUi, useBreakUiMode } from '../dev/breakUiFixtures';
import { displayTitle, formatCount, pluralize } from '../utils/textDisplay';
import {
  animateDeckAdvance,
  animateSpringPop,
  drawSvgPaths,
  handleMagneticPointerLeave,
  handleMagneticPointerMove,
  handleTiltPointerLeave,
  handleTiltPointerMove,
  isReducedMotion,
  observeScrollReveal,
  onStageReady,
  revealPressWords,
} from '../utils/motion';

export interface HomeViewProps {
  onOpenEditorWithTemplate?: (template: CardTemplate) => void;
  onNavigateToEditor?: () => void;
  onNavigate?: (path: string) => void;
  theme?: 'dark' | 'light';
  onOpenGuide?: () => void;
}

const CATEGORY_LINKS = [
  { label: 'All', href: '/', active: true },
  { label: 'Signature', href: '/premium', active: false },
  { label: 'Quotes', href: '/templates/quote-cards', active: false },
  { label: 'ID Pass', href: '/templates/aesthetic-id-cards', active: false },
  { label: 'Minimal', href: '/templates/minimal-cards', active: false },
  { label: 'Book Notes', href: '/templates/book-review-cards', active: false },
];

const HERO_SWATCHES = PALETTE_PRESETS.slice(0, 10);
const QUICK_SEARCH_TOPICS = ['all', 'quote', 'poster', 'id', 'minimal'] as const;

const getEditorHref = (template: CardTemplate) => {
  const base = template.canvasDoc?.objects?.length ? '/canvas' : '/create';
  return `${base}?template=${encodeURIComponent(template.id)}`;
};

const HomeGalleryGrid = React.memo<{
  cards: CardTemplate[];
  galleryLayout: 'roomy' | 'compact';
  theme: 'dark' | 'light';
  gridRef: React.RefObject<HTMLDivElement | null>;
}>(({ cards, galleryLayout, theme, gridRef }) => (
  <div
    ref={gridRef}
    className={`grid items-stretch ${galleryLayout === 'compact' ? 'grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1 gap-x-6 gap-y-8 min-[520px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'}`}
  >
    {cards.map((card, index) => {
      const safeTitle = displayTitle(card.title);
      return (
      <article
        key={card.id}
        data-reveal-card
        className="gpu-gallery-item group relative flex min-w-0 flex-col"
      >
        <a
          href={`/card/${card.id}`}
          aria-label={`View ${safeTitle}`}
          onPointerMove={handleTiltPointerMove}
          onPointerLeave={handleTiltPointerLeave}
          style={getCardGlowStyle(card)}
          className="card-tilt-surface relative block w-full rounded-2xl text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--app-accent)]"
        >
          <LazyTemplateCard
            aspectRatio={getTemplateAspectRatio(card)}
            stageRatio={1}
            eager={index < 8}
            stageClassName={`rounded-2xl border border-black/[0.07] dark:border-white/[0.08] bg-[var(--app-surface)] transition-colors group-hover:border-[var(--app-border-strong)] ${galleryLayout === 'compact' ? 'p-3.5' : 'p-5'}`}
            className="card-tilt-glint card-glow-frame overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 card-artwork-zoom"
          >
            <UnifiedCardThumbnail template={card} isLight={theme === 'light'} className="h-full w-full" />
          </LazyTemplateCard>
          <span className="pointer-events-none absolute end-2.5 bottom-2.5 z-30 max-w-[85%] truncate rounded-md border border-[var(--app-border-subtle)] bg-[var(--app-bg)]/95 px-2 py-0.5 text-[11px] font-medium text-[var(--app-text-secondary)] opacity-0 translate-y-1 transition-[opacity,transform] duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0">
            {card.categoryLabel || card.tag || 'Template'}
          </span>
        </a>

        <a
          href={`/card/${card.id}`}
          title={safeTitle}
          aria-label={safeTitle}
          className="mt-3 block min-h-[1.375rem] truncate text-start text-[15px] font-medium text-[var(--app-text-primary)] group-hover:text-[var(--app-accent)] transition-colors"
        >
          {safeTitle}
        </a>

        <div className="mt-2.5 flex items-center gap-2">
          <a
            href={getEditorHref(card)}
            aria-label={`Edit ${safeTitle}`}
            className="btn-sheen inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--app-border-subtle)] bg-[var(--app-surface)] px-3 text-[13px] font-medium text-[var(--app-text-primary)] transition-colors hover:bg-[var(--app-surface-secondary)] hover:border-[var(--app-border-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)] interactive-tactile"
          >
            <span>Edit card</span>
          </a>
        </div>
      </article>
      );
    })}
  </div>
));

export const HomeView: React.FC<HomeViewProps> = ({ theme = 'dark' }) => {
  const breakUiMode = useBreakUiMode();
  const activeTemplates = useMemo(
    () => (import.meta.env && import.meta.env.DEV ? getTemplatesForBreakUi(PRESET_TEMPLATES, breakUiMode) : PRESET_TEMPLATES),
    [breakUiMode]
  );
  const activeSwatches = useMemo(
    () => (import.meta.env && import.meta.env.DEV ? getPalettesForBreakUi(HERO_SWATCHES, breakUiMode) : HERO_SWATCHES),
    [breakUiMode]
  );
  const [galleryLayout, setGalleryLayout] = useState<'roomy' | 'compact'>('roomy');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickTopic, setQuickTopic] = useState<(typeof QUICK_SEARCH_TOPICS)[number]>('all');
  const [activeHeroIdx, setActiveHeroIdx] = useState(0);
  const [activeSwatchId, setActiveSwatchId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(96);
  const [visibleSwatches, setVisibleSwatches] = useState(24);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const heroFrontRef = useRef<HTMLDivElement | null>(null);
  const heroCropRef = useRef<SVGSVGElement | null>(null);
  const swatchStripRef = useRef<HTMLDivElement | null>(null);
  const galleryGridRef = useRef<HTMLDivElement | null>(null);
  const catNavRef = useRef<HTMLElement | null>(null);
  const catGliderRef = useRef<HTMLSpanElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);
  const dragRafRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const heroTemplates = useMemo(() => activeTemplates.slice(0, 4), [activeTemplates]);

  // Restore saved gallery density preference on mount (SSR-safe hydration without layout flash)
  useEffect(() => {
    try {
      if (window.localStorage.getItem('acg-gallery-layout') === 'compact') {
        setGalleryLayout('compact');
      }
    } catch {
      // Storage optional
    }
  }, []);

  // Keep hero immediately visible on SSR hydration while drawing registration crop marks smoothly
  useEffect(() => {
    const runEntrance = () => {
      revealPressWords(heroSectionRef.current, 10);
      drawSvgPaths(heroCropRef.current, '[data-draw-path]', 620, 55);
    };

    return onStageReady(runEntrance);
  }, []);

  // SEO + JSON-LD (kept intact for crawlers & AEO)
  useEffect(() => {
    updatePageSEO({
      title: 'Aesthetic Card Generator - Free Quote Cards, ID Passes & Posters',
      description: 'Browse quote cards, editorial designs, and ID passes. Customize and export watermark-free designs locally in your browser.',
      canonicalPath: '/',
      ogType: 'website',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'Aesthetic Card Generator',
          url: PRODUCTION_DOMAIN,
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: HOME_AEO_FAQ.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ],
    });
  }, []);

  const filteredCards = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return activeTemplates.filter((card) => {
      if (quickTopic !== 'all') {
        const hay = `${card.categoryLabel || ''} ${card.tag || ''} ${card.title} ${(card.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(quickTopic)) return false;
      }
      if (!query) return true;
      const searchText = [card.title, card.quote, card.author, card.tag, card.categoryLabel, card.description, ...(card.tags || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchText.includes(query);
    });
  }, [activeTemplates, searchQuery, quickTopic]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, visibleCount),
    [filteredCards, visibleCount]
  );

  useEffect(() => {
    setVisibleCount(96);
  }, [activeTemplates, searchQuery, quickTopic]);

  // Batched IntersectionObserver scroll reveal across the gallery grid
  useEffect(() => {
    return observeScrollReveal(galleryGridRef.current, '[data-reveal-card]', {
      staggerMs: 36,
      yOffset: 20,
    });
  }, [filteredCards, galleryLayout]);

  useEffect(() => {
    if (searchOpen) {
      const id = window.requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [searchOpen]);

  const cycleHeroCard = (nextIdx: number, direction?: 1 | -1) => {
    const normalized = ((nextIdx % heroTemplates.length) + heroTemplates.length) % heroTemplates.length;
    const resolvedDir: 1 | -1 = direction ?? (nextIdx < activeHeroIdx ? -1 : 1);
    setActiveHeroIdx(normalized);
    animateDeckAdvance(heroStageRef.current, resolvedDir);
    const chosen = heroTemplates[normalized];
    if (chosen) {
      setAmbientTones(getTemplateAmbientTones(chosen, theme));
    }
  };

  const shuffleHeroCard = () => {
    const step = heroTemplates.length > 1 ? 1 + (activeHeroIdx % (heroTemplates.length - 1)) : 0;
    cycleHeroCard(activeHeroIdx + step, 1);
  };

  const moveCategoryGlider = (el: HTMLElement | null) => {
    const glider = catGliderRef.current;
    if (!catNavRef.current || !glider || !el) return;
    glider.style.transform = `translate3d(${el.offsetLeft}px, 0, 0) scaleX(${el.offsetWidth / 100})`;
    glider.style.opacity = '1';
  };

  const hideCategoryGlider = () => {
    if (catGliderRef.current) catGliderRef.current.style.opacity = '0';
  };

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) cancelAnimationFrame(dragRafRef.current);
    };
  }, []);

  const safeHeroIdx = heroTemplates.length > 0 ? activeHeroIdx % heroTemplates.length : 0;
  const frontTemplate = heroTemplates[safeHeroIdx];
  const leftTemplate = heroTemplates.length > 1 ? heroTemplates[(safeHeroIdx + 1) % heroTemplates.length] : undefined;
  const rightTemplate = heroTemplates.length > 2 ? heroTemplates[(safeHeroIdx + 2) % heroTemplates.length] : undefined;
  const activeSwatchPreset = activeSwatches.find((pal) => pal.id === activeSwatchId);

  return (
    <div className="mx-auto w-full max-w-[1580px] px-4 pb-28 pt-4 sm:px-6 sm:pt-8 md:px-8 md:pb-16 text-[var(--app-text-primary)]">
      <section
        ref={heroSectionRef}
        aria-labelledby="home-title"
        className="home-hero grid min-h-[min(64vh,660px)] items-center gap-6 overflow-hidden rounded-2xl border border-[var(--app-border-subtle)] bg-[var(--app-surface)] px-5 py-8 sm:px-8 sm:py-10 md:px-12 lg:grid-cols-[0.86fr_1.14fr] lg:px-14 lg:py-12"
      >
        <div className="relative z-10 max-w-xl py-1 sm:py-2 lg:py-4">
          <h1 id="home-title" className="max-w-[14ch] text-balance text-[clamp(2.35rem,5.5vw,4.75rem)] font-heading leading-[0.98] tracking-tight">
            {['Card', 'and', 'poster'].map((word) => (
              <span key={word} className="press-word-clip me-[0.22em]">
                <span data-press-word className="press-word">{word}</span>
              </span>
            ))}
            <span className="press-word-clip">
              <span data-press-word className="press-word text-[var(--app-accent)]">
                studio
              </span>
            </span>
          </h1>
          <p className="mt-4 max-w-[44ch] text-sm font-medium tabular-nums text-[var(--app-text-secondary)]">
            <span dir="ltr">{pluralize(activeTemplates.length, 'editable template')}</span> · Free PNG, JPEG, and WebP export
          </p>

          <div className="mt-6 sm:mt-8 flex flex-wrap items-center gap-3">
            <a
              href="/canvas?blank=true"
              data-hero-cta
              onPointerMove={handleMagneticPointerMove}
              onPointerLeave={handleMagneticPointerLeave}
              className="btn-editorial-primary btn-magnetic btn-sheen interactive-tactile min-h-[44px] px-5"
            >
              <span>Open Canvas</span> <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </a>
            <a
              href="/templates"
              data-hero-cta
              onPointerMove={handleMagneticPointerMove}
              onPointerLeave={handleMagneticPointerLeave}
              className="btn-editorial-ghost btn-magnetic interactive-tactile min-h-[44px] px-4"
            >
              Browse templates
            </a>
          </div>
        </div>

        <div
          ref={heroStageRef}
          tabIndex={0}
          aria-label="Featured card designs. Use left and right arrows to switch cards."
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              cycleHeroCard(activeHeroIdx - 1, -1);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              cycleHeroCard(activeHeroIdx + 1, 1);
            }
          }}
          className="relative mx-auto min-h-[280px] pb-14 sm:pb-0 w-full max-w-[760px] sm:min-h-[420px] lg:min-h-[520px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)] rounded-xl"
        >
          {/* Press Registration Crop Marks drawn via Anime.js */}
          <svg
            ref={heroCropRef}
            viewBox="0 0 600 440"
            aria-hidden="true"
            className="pointer-events-none absolute inset-[3%] h-[94%] w-[94%] text-[var(--app-border-strong)] opacity-60"
          >
            <path data-draw-path d="M 24 6 L 6 6 L 6 24" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path data-draw-path d="M 576 6 L 594 6 L 594 24" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path data-draw-path d="M 6 416 L 6 434 L 24 434" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path data-draw-path d="M 594 416 L 594 434 L 576 434" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>

          <div
            style={activeSwatchPreset ? { borderColor: activeSwatchPreset.ink } : undefined}
            className="absolute inset-x-[4%] sm:inset-x-[8%] bottom-[7%] top-[7%] rounded-lg border border-[var(--app-border-subtle)] bg-[var(--app-bg)] transition-colors duration-200"
            aria-hidden="true"
          />

          {leftTemplate && (
            <div data-deck-wing className="pointer-events-none hidden sm:flex aspect-square items-center justify-center absolute left-[1%] top-[12%] z-10 w-[38%]">
              <button
                type="button"
                data-deck-card
                onClick={() => cycleHeroCard(activeHeroIdx + 1, -1)}
                aria-label={`Focus ${displayTitle(leftTemplate.title)}`}
                style={{
                  width: getStageInnerWidth(getTemplateAspectRatio(leftTemplate)),
                  maxWidth: '100%',
                  maxHeight: '100%',
                  transform: 'rotate(-6deg)',
                  ...getCardGlowStyle(leftTemplate),
                }}
                className="card-glow-frame pointer-events-auto cursor-pointer overflow-hidden rounded-xl transition-[border-color] duration-200 hover:border-[var(--app-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              >
                <LazyTemplateCard aspectRatio={getTemplateAspectRatio(leftTemplate)} eager className="max-h-full max-w-full">
                  <UnifiedCardThumbnail template={leftTemplate} isLight={theme === 'light'} className="h-full w-full pointer-events-none" />
                </LazyTemplateCard>
              </button>
            </div>
          )}

          {rightTemplate && (
            <div data-deck-wing className="pointer-events-none hidden sm:flex aspect-square items-center justify-center absolute right-[2%] bottom-[8%] z-20 w-[36%]">
              <button
                type="button"
                data-deck-card
                onClick={() => cycleHeroCard(activeHeroIdx + 2, 1)}
                aria-label={`Focus ${displayTitle(rightTemplate.title)}`}
                style={{
                  width: getStageInnerWidth(getTemplateAspectRatio(rightTemplate)),
                  maxWidth: '100%',
                  maxHeight: '100%',
                  transform: 'rotate(5deg)',
                  ...getCardGlowStyle(rightTemplate),
                }}
                className="card-glow-frame pointer-events-auto cursor-pointer overflow-hidden rounded-xl transition-[border-color] duration-200 hover:border-[var(--app-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              >
                <LazyTemplateCard aspectRatio={getTemplateAspectRatio(rightTemplate)} eager className="max-h-full max-w-full">
                  <UnifiedCardThumbnail template={rightTemplate} isLight={theme === 'light'} className="h-full w-full pointer-events-none" />
                </LazyTemplateCard>
              </button>
            </div>
          )}

          {frontTemplate ? (
            <div className="pointer-events-none relative sm:absolute mx-auto sm:left-[22%] sm:top-1/2 sm:-translate-y-1/2 z-20 flex aspect-square w-[86%] sm:w-[58%] items-center justify-center overflow-hidden">
              <div
                ref={heroFrontRef}
                data-deck-card
                data-deck-front
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  dragStartXRef.current = e.clientX;
                  dragOffsetRef.current = 0;
                  didSwipeRef.current = false;
                  try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
                }}
                onPointerMove={(e) => {
                  if (dragStartXRef.current === null) return;
                  const raw = e.clientX - dragStartXRef.current;
                  const delta = Math.max(-64, Math.min(64, raw));
                  dragOffsetRef.current = delta;
                  if (Math.abs(raw) > 12) didSwipeRef.current = true;
                  if (!isReducedMotion() && dragRafRef.current === null) {
                    dragRafRef.current = requestAnimationFrame(() => {
                      dragRafRef.current = null;
                      if (heroFrontRef.current) {
                        const d = dragOffsetRef.current;
                        heroFrontRef.current.style.transform =
                          d !== 0 ? `translate3d(${d}px, 0, 0) rotate(${(d * 0.06).toFixed(2)}deg)` : '';
                      }
                    });
                  }
                }}
                onPointerUp={(e) => {
                  if (dragStartXRef.current === null) return;
                  const delta = dragOffsetRef.current;
                  dragStartXRef.current = null;
                  dragOffsetRef.current = 0;
                  if (dragRafRef.current !== null) {
                    cancelAnimationFrame(dragRafRef.current);
                    dragRafRef.current = null;
                  }
                  if (heroFrontRef.current) heroFrontRef.current.style.transform = '';
                  try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* capture already released */ }
                  if (delta < -38) cycleHeroCard(activeHeroIdx + 1, 1);
                  else if (delta > 38) cycleHeroCard(activeHeroIdx - 1, -1);
                }}
                onPointerCancel={(e) => {
                  dragStartXRef.current = null;
                  dragOffsetRef.current = 0;
                  didSwipeRef.current = false;
                  if (dragRafRef.current !== null) {
                    cancelAnimationFrame(dragRafRef.current);
                    dragRafRef.current = null;
                  }
                  if (heroFrontRef.current) heroFrontRef.current.style.transform = '';
                  try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* capture already released */ }
                }}
                style={{
                  width: getStageInnerWidth(getTemplateAspectRatio(frontTemplate)),
                  maxWidth: '100%',
                  maxHeight: '100%',
                }}
                className="pointer-events-auto touch-pan-y transition-transform duration-150 ease-out"
              >
                <a
                  href={`/card/${frontTemplate.id}`}
                  aria-label={`View ${displayTitle(frontTemplate.title)}`}
                  onClick={(e) => {
                    if (didSwipeRef.current) {
                      e.preventDefault();
                      didSwipeRef.current = false;
                    }
                  }}
                  onPointerMove={handleTiltPointerMove}
                  onPointerLeave={handleTiltPointerLeave}
                  style={getCardGlowStyle(frontTemplate)}
                  className="card-tilt-surface card-glow-frame block max-h-full max-w-full overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
                >
                  <LazyTemplateCard aspectRatio={getTemplateAspectRatio(frontTemplate)} eager className="card-tilt-glint max-h-full max-w-full outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10">
                    <UnifiedCardThumbnail template={frontTemplate} isLight={theme === 'light'} className="h-full w-full" />
                  </LazyTemplateCard>
                </a>
              </div>
            </div>
          ) : (
            <div className="relative z-20 flex h-full min-h-[220px] flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm text-[var(--app-text-secondary)]">No templates in this dataset</p>
              <a href="/canvas?blank=true" className="btn-editorial-ghost min-h-[44px] px-4 text-xs">
                Start blank canvas
              </a>
            </div>
          )}

          {/* Interactive deck switcher */}
          {heroTemplates.length > 0 && (
          <div className="glass-surface absolute bottom-[3%] sm:bottom-[5%] left-1/2 sm:left-[6%] -translate-x-1/2 sm:translate-x-0 z-30 flex items-center gap-1 rounded-full px-2 py-1">
            <button
              type="button"
              onClick={() => cycleHeroCard(activeHeroIdx - 1, -1)}
              onPointerMove={handleMagneticPointerMove}
              onPointerLeave={handleMagneticPointerLeave}
              aria-label="Previous featured card"
              className="btn-magnetic inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-surface-secondary)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1.5 px-1" role="tablist" aria-label="Featured card selector">
              {heroTemplates.map((tmpl, i) => (
                <button
                  key={tmpl.id}
                  type="button"
                  role="tab"
                  aria-selected={i === safeHeroIdx}
                  aria-label={`Show ${displayTitle(tmpl.title)}`}
                  onClick={() => cycleHeroCard(i)}
                  className={`h-2 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                    i === safeHeroIdx
                      ? 'w-6 bg-[var(--app-accent)]'
                      : 'w-2 bg-[var(--app-border-strong)] hover:bg-[var(--app-text-secondary)]'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => cycleHeroCard(activeHeroIdx + 1, 1)}
              onPointerMove={handleMagneticPointerMove}
              onPointerLeave={handleMagneticPointerLeave}
              aria-label="Next featured card"
              className="btn-magnetic inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-surface-secondary)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={shuffleHeroCard}
              onPointerMove={handleMagneticPointerMove}
              onPointerLeave={handleMagneticPointerLeave}
              aria-label="Cycle featured card"
              title="Next preview card"
              className="btn-magnetic inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--app-text-secondary)] hover:text-[var(--app-accent)] hover:bg-[var(--app-surface-secondary)] cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          )}
        </div>
      </section>

      {/* Interactive Paper Palette Strip */}
      {activeSwatches.length > 0 && (
      <section aria-label="Paper palettes" className="relative border-b border-[var(--app-border-subtle)] py-4 sm:py-5">
        <div
          ref={swatchStripRef}
          onMouseLeave={() => setActiveSwatchId(null)}
          className="flex items-center gap-2 overflow-x-auto pb-1 pe-8 scrollbar-none"
        >
          {activeSwatches.slice(0, visibleSwatches).map((pal) => (
            <a
              key={pal.id}
              data-swatch
              href={`/create?palette=${encodeURIComponent(pal.id)}`}
              title={pal.name}
              onMouseEnter={() => {
                setActiveSwatchId(pal.id);
                setAmbientTones({
                  primary: pal.bg,
                  secondary: pal.ink,
                  neutral: pal.bg,
                });
              }}
              onFocus={() => {
                setActiveSwatchId(pal.id);
                setAmbientTones({
                  primary: pal.bg,
                  secondary: pal.ink,
                  neutral: pal.bg,
                });
              }}
              className={`group interactive-tactile inline-flex min-h-[44px] max-w-[260px] shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-[transform,border-color,background-color,color] duration-150 ${
                activeSwatchId === pal.id
                  ? '-translate-y-0.5 border-[var(--app-accent)] bg-[var(--app-surface-secondary)] text-[var(--app-text-primary)]'
                  : 'border-[var(--app-border-subtle)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:-translate-y-0.5 hover:border-[var(--app-accent)] hover:text-[var(--app-text-primary)]'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded border border-black/20"
                style={{ backgroundColor: pal.bg }}
              />
              <span className="truncate whitespace-nowrap">{pal.name}</span>
            </a>
          ))}
          {activeSwatches.length > visibleSwatches && (
            <button
              type="button"
              onClick={() => setVisibleSwatches((n) => n + 24)}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-[var(--app-border-subtle)] bg-[var(--app-surface)] px-3 text-xs font-medium text-[var(--app-accent)] hover:border-[var(--app-accent)] cursor-pointer"
            >
              +{formatCount(activeSwatches.length - visibleSwatches)} more
            </button>
          )}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute end-0 top-0 bottom-0 w-10 bg-gradient-to-l rtl:bg-gradient-to-r from-[var(--app-bg)] to-transparent"
        />
      </section>
      )}

      <section aria-labelledby="gallery-heading" className="pt-8 sm:pt-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <h2 id="gallery-heading" className="text-3xl font-heading font-medium leading-none sm:text-5xl">
            Gallery
          </h2>
          <a href="/templates" className="editorial-link-underline inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--app-border-strong)] px-4 text-[13px] font-medium text-[var(--app-text-primary)] transition-colors hover:bg-[var(--app-surface-secondary)] interactive-tactile">
            <span>Browse all</span> <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </a>
        </div>

        <section aria-label="Design gallery controls" className="mb-6 rounded-xl border border-[var(--app-border-subtle)] bg-[var(--app-surface)] p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <nav
              ref={catNavRef}
              aria-label="Category pages"
              onMouseLeave={hideCategoryGlider}
              className="relative flex min-w-0 flex-wrap items-center gap-2"
            >
              <span
                ref={catGliderRef}
                aria-hidden="true"
                style={{ width: '100px', transform: 'translate3d(0px, 0, 0) scaleX(0)', opacity: 0 }}
                className="nav-pill-glider top-0 bottom-0 left-0 z-0 border border-[var(--app-border-strong)]"
              />
              {CATEGORY_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onMouseEnter={(e) => moveCategoryGlider(e.currentTarget)}
                  onFocus={(e) => moveCategoryGlider(e.currentTarget)}
                  onBlur={hideCategoryGlider}
                  className={`relative z-10 min-h-[44px] inline-flex items-center shrink-0 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors interactive-tactile focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)] ${
                    item.active
                      ? 'bg-[var(--app-accent)] text-[var(--app-accent-ink)]'
                      : 'border border-[var(--app-border-subtle)] bg-[var(--app-bg)]/80 text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)]'
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--app-border-subtle)]">
              <div className="relative grid grid-cols-2 items-center rounded-lg border border-[var(--app-border-subtle)] bg-[var(--app-bg)] p-1" role="group" aria-label="Gallery density">
                <span
                  aria-hidden="true"
                  style={{
                    transform: galleryLayout === 'compact' ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="segmented-thumb pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-md bg-[var(--app-surface-secondary)]"
                />
                {(['roomy', 'compact'] as const).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    aria-pressed={galleryLayout === layout}
                    onClick={() => {
                      setGalleryLayout(layout);
                      try { window.localStorage.setItem('acg-gallery-layout', layout); } catch { /* Storage optional. */ }
                      if (galleryGridRef.current) animateSpringPop(galleryGridRef.current, 'settle');
                    }}
                    className={`relative z-10 min-h-[38px] rounded-md px-3 py-1 text-[13px] font-medium capitalize transition-colors cursor-pointer ${
                      galleryLayout === layout
                        ? 'text-[var(--app-text-primary)]'
                        : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                    }`}
                  >
                    {layout}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setSearchOpen((open) => !open)}
                aria-expanded={searchOpen}
                aria-label={searchOpen ? 'Close design search' : 'Search designs'}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)] cursor-pointer ${
                  searchOpen
                    ? 'border-[var(--app-accent)] bg-[var(--app-surface-secondary)] text-[var(--app-accent)]'
                    : 'border-[var(--app-border-subtle)] bg-[var(--app-bg)] text-[var(--app-text-secondary)] hover:bg-[var(--app-surface-secondary)] hover:text-[var(--app-text-primary)]'
                }`}
              >
                {searchOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {!searchOpen && (searchQuery.trim() !== '' || quickTopic !== 'all') && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border-subtle)] pt-3 text-xs text-[var(--app-text-secondary)]">
              <span className="tabular-nums">
                Showing {pluralize(filteredCards.length, 'filtered design')}
                {quickTopic !== 'all' ? ` · ${quickTopic === 'id' ? 'ID Pass' : quickTopic}` : ''}
                {searchQuery.trim() ? ` · “${searchQuery.trim()}”` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setQuickTopic('all');
                }}
                className="font-medium text-[var(--app-accent)] underline underline-offset-4 cursor-pointer"
              >
                Clear filter
              </button>
            </div>
          )}

          <div className="search-drawer-grid" data-open={searchOpen ? 'true' : 'false'}>
            <div className="search-drawer-inner">
              <div className="mt-3 flex flex-col gap-3 border-t border-[var(--app-border-subtle)] pt-3">
                <div className="relative max-w-lg">
                  <label htmlFor="gallery-search" className="sr-only">Search designs</label>
                  <input
                    ref={searchInputRef}
                    id="gallery-search"
                    type="search"
                    tabIndex={searchOpen ? 0 : -1}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search"
                    className="h-11 w-full rounded-lg border border-[var(--app-border-subtle)] bg-[var(--app-bg)] ps-4 pe-10 text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:border-[var(--app-accent)] focus:outline-none"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] cursor-pointer">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick topic filter">
                    {QUICK_SEARCH_TOPICS.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        tabIndex={searchOpen ? 0 : -1}
                        aria-pressed={quickTopic === topic}
                        onClick={() => {
                          setQuickTopic(topic);
                          if (galleryGridRef.current) animateSpringPop(galleryGridRef.current, 'settle');
                        }}
                        className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                          quickTopic === topic
                            ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-accent-ink)]'
                            : 'border-[var(--app-border-subtle)] bg-[var(--app-bg)] text-[var(--app-text-secondary)] hover:border-[var(--app-border-strong)] hover:text-[var(--app-text-primary)]'
                        }`}
                      >
                        {topic === 'id' ? 'ID Pass' : topic}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-medium tabular-nums text-[var(--app-text-muted)]">
                    {pluralize(filteredCards.length, 'design')}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {filteredCards.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-[var(--app-text-secondary)]">
              {activeTemplates.length === 0 ? 'No templates available' : 'No matches'}
            </p>
            {(searchQuery.trim() !== '' || quickTopic !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setQuickTopic('all');
                }}
                className="mt-3 rounded-lg px-3 py-2 text-xs underline underline-offset-4 hover:text-[var(--app-text-primary)] cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        ) : (
          <>
            <HomeGalleryGrid
              cards={visibleCards}
              galleryLayout={galleryLayout}
              theme={theme}
              gridRef={galleryGridRef}
            />
            {filteredCards.length > visibleCount && (
              <div className="mt-8 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((n) => n + 96)}
                  className="btn-editorial-ghost min-h-[44px] px-6 text-xs font-semibold cursor-pointer"
                >
                  Show 96 more ({formatCount(filteredCards.length - visibleCount)} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <AdSlot slotId="home-bottom-slot" format="horizontal" className="mt-10" />
    </div>
  );
};
