import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowRight, ChevronRight, Layers } from '../components/icons/faIcons';
import type { CardTemplate } from '../types/card';
import { PRESET_TEMPLATES } from '../data/templates';
import { UnifiedCardThumbnail } from '../components/UnifiedCardThumbnail';
import { LazyTemplateCard } from '../components/LazyTemplateCard';
import { getTemplateAspectRatio } from '../utils/templateAspectRatio';
import { PRODUCTION_DOMAIN, updatePageSEO } from '../utils/seo';
import { AdSlot } from '../components/AdSlot';
import { getCardGlowStyle } from '../utils/cardGlow';
import { getTemplatesForBreakUi, useBreakUiMode } from '../dev/breakUiFixtures';
import { displayTitle, formatCount } from '../utils/textDisplay';
import {
  animateSpringPop,
  handleTiltPointerLeave,
  handleTiltPointerMove,
  observeScrollReveal,
  onStageReady,
  revealPressWords,
} from '../utils/motion';

interface CardDetailViewProps {
  template: CardTemplate;
  theme?: 'dark' | 'light';
}

export const CardDetailView: React.FC<CardDetailViewProps> = ({ template, theme = 'dark' }) => {
  const breakUiMode = useBreakUiMode();
  const activePool = useMemo(
    () => (import.meta.env && import.meta.env.DEV ? getTemplatesForBreakUi(PRESET_TEMPLATES, breakUiMode) : PRESET_TEMPLATES),
    [breakUiMode]
  );
  const activeTemplate = useMemo(() => {
    if (!import.meta.env || !import.meta.env.DEV || breakUiMode === 'demo') return template;
    return activePool[0] ? { ...activePool[0], id: template.id } : template;
  }, [activePool, breakUiMode, template]);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const heroCardRef = useRef<HTMLDivElement | null>(null);
  const relatedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    updatePageSEO({
      title: `${activeTemplate.title} - Free Editable Template | ACG`,
      description:
        activeTemplate.description ||
        `Customize "${activeTemplate.title}" (${activeTemplate.categoryLabel}) in your browser and export watermark-free PNG, JPEG, or WebP.`,
      canonicalPath: `/card/${activeTemplate.id}`,
      ogType: 'website',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${PRODUCTION_DOMAIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Templates', item: `${PRODUCTION_DOMAIN}/templates` },
            { '@type': 'ListItem', position: 3, name: activeTemplate.title, item: `${PRODUCTION_DOMAIN}/card/${activeTemplate.id}` },
          ],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'CreativeWork',
          name: activeTemplate.title,
          description: activeTemplate.description || `${activeTemplate.categoryLabel} template`,
          url: `${PRODUCTION_DOMAIN}/card/${activeTemplate.id}`,
          isAccessibleForFree: true,
        },
      ],
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    return onStageReady(() => {
      revealPressWords(titleRef.current, 20);
      if (heroCardRef.current) animateSpringPop(heroCardRef.current, 'settle');
    });
  }, [activeTemplate]);

  const related = useMemo(() => {
    const sameCat = activePool.filter((t) => t.id !== activeTemplate.id && t.category === activeTemplate.category);
    const pool = sameCat.length >= 4
      ? sameCat
      : [...sameCat, ...activePool.filter((t) => t.id !== activeTemplate.id && t.category !== activeTemplate.category)];
    return pool.slice(0, 4);
  }, [activePool, activeTemplate]);

  useEffect(() => {
    return observeScrollReveal(relatedRef.current, '[data-reveal-card]', { staggerMs: 45, yOffset: 16 });
  }, [activeTemplate.id]);

  const width = activeTemplate.canvasDoc?.canvasWidth ?? (activeTemplate.layoutHint === 'square' ? 1080 : activeTemplate.layoutHint === 'vertical' ? 640 : 960);
  const height = activeTemplate.canvasDoc?.canvasHeight ?? (activeTemplate.layoutHint === 'square' ? 1080 : activeTemplate.layoutHint === 'vertical' ? 960 : 600);
  const canvasHref = `/canvas?template=${encodeURIComponent(activeTemplate.id)}`;
  const quickHref = `/create?template=${encodeURIComponent(activeTemplate.id)}`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 sm:pt-10 md:pb-16 text-[var(--app-text-primary)]">
      <nav aria-label="Breadcrumb" className="studio-breadcrumb mb-5 flex-wrap">
        <a href="/">Gallery</a>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
        <a href={activeTemplate.isSignature ? '/premium' : '/templates'}>
          {activeTemplate.isSignature ? 'Signature' : 'Templates'}
        </a>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
        <span
          className="active truncate min-w-0 max-w-full"
          title={displayTitle(activeTemplate.title)}
        >
          {displayTitle(activeTemplate.title)}
        </span>
      </nav>

      <section className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7 flex justify-center rounded-2xl border border-[var(--app-border-subtle)] bg-[var(--app-surface)] p-4 sm:p-8">
          <div
            ref={heroCardRef}
            onPointerMove={handleTiltPointerMove}
            onPointerLeave={handleTiltPointerLeave}
            style={getCardGlowStyle(activeTemplate)}
            className="card-tilt-surface card-glow-frame w-full max-w-[440px] rounded-xl"
          >
            <LazyTemplateCard
              aspectRatio={getTemplateAspectRatio(activeTemplate)}
              eager
              className="card-tilt-glint overflow-hidden rounded-xl outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            >
              <UnifiedCardThumbnail template={activeTemplate} isLight={theme === 'light'} className="h-full w-full" />
            </LazyTemplateCard>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-5">
          <div>
            <span dir="ltr" className="inline-block font-mono text-xs tabular-nums text-[var(--app-accent)]">
              {formatCount(width)} × {formatCount(height)} px
            </span>
            <h1 ref={titleRef} className="mt-2 text-balance text-3xl sm:text-4xl font-heading tracking-tight leading-snug [overflow-wrap:anywhere]">
              {displayTitle(activeTemplate.title).split(/\s+/).filter(Boolean).map((word, idx) => (
                <span key={idx} className="press-word-clip me-[0.22em] max-w-full pt-[0.06em] -mt-[0.06em]">
                  <span data-press-word className="press-word max-w-full [overflow-wrap:anywhere]">{word}</span>
                </span>
              ))}
            </h1>
          </div>

          <div className="flex flex-col gap-2.5">
            <a
              href={canvasHref}
              className="btn-editorial-primary btn-sheen interactive-tactile min-h-[48px] w-full justify-center text-sm"
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Open in Canvas</span>
              <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
            </a>

            {!activeTemplate.canvasDoc && (
              <a
                href={quickHref}
                className="btn-editorial-ghost interactive-tactile min-h-[44px] w-full justify-center text-[13px]"
              >
                <span>Open Quick Maker</span>
              </a>
            )}
          </div>
        </div>
      </section>

      <AdSlot slotId="card-detail-slot" format="horizontal" />

      <section aria-labelledby="related-cards-heading" className="mt-10 border-t border-[var(--app-border-subtle)] pt-8">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="related-cards-heading" className="text-xl sm:text-2xl font-heading">
            Related cards
          </h2>
          <a href="/templates" className="editorial-link-underline text-[13px] font-semibold text-[var(--app-accent)]">
            Browse templates
          </a>
        </div>
        <div ref={relatedRef} className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
          {related.map((item) => (
            <a
              key={item.id}
              data-reveal-card
              href={`/card/${item.id}`}
              onPointerMove={handleTiltPointerMove}
              onPointerLeave={handleTiltPointerLeave}
              style={getCardGlowStyle(item)}
              className="card-tilt-surface group block min-w-0 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--app-accent)]"
            >
              <LazyTemplateCard
                aspectRatio={getTemplateAspectRatio(item)}
                stageRatio={1}
                eager
                stageClassName="rounded-2xl border border-black/[0.07] dark:border-white/[0.08] bg-[var(--app-surface)] p-3.5 transition-colors group-hover:border-[var(--app-border-strong)]"
                className="card-tilt-glint card-glow-frame overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 card-artwork-zoom"
              >
                <UnifiedCardThumbnail template={item} isLight={theme === 'light'} className="h-full w-full" />
              </LazyTemplateCard>
              <span
                className="mt-2 block line-clamp-2 [overflow-wrap:anywhere] text-[13px] sm:text-sm font-medium group-hover:text-[var(--app-accent)] transition-colors"
                title={displayTitle(item.title)}
              >
                {displayTitle(item.title)}
              </span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
