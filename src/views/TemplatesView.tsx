import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { CardTemplate } from '../types/card';
import { PRESET_TEMPLATES } from '../data/templates';
import { PRODUCTION_DOMAIN, updatePageSEO } from '../utils/seo';
import {
  Search,
  X,
  ArrowRight,
  ChevronRight,
  FilePlus,
  FileQuestion,
  Layers,
  Sun,
} from '../components/icons/faIcons';
import { TemplateComparisonModal } from '../components/TemplateComparisonModal';
import { TemplateComparisonDock } from '../components/TemplateComparisonDock';
import { UnifiedCardThumbnail } from '../components/UnifiedCardThumbnail';
import { AdSlot } from '../components/AdSlot';
import { getTemplateAspectRatio } from '../utils/templateAspectRatio';
import { LazyTemplateCard } from '../components/LazyTemplateCard';
import { getTemplateAmbientTones } from '../utils/templateAmbient';
import { setAmbientTones, setAmbientEnabled, getAmbientState } from '../engines/ambientAtmosphere';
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

interface TemplatesViewProps {
  onNavigate?: (path: string) => void;
  onOpenEditorWithTemplate?: (template: CardTemplate) => void;
  theme?: 'dark' | 'light';
}

const CATEGORY_TABS = [
  { id: 'all', label: 'All', href: '/templates' },
  { id: 'poster', label: 'Posters', href: '/templates?cat=poster' },
  { id: 'id-card', label: 'ID Pass', href: '/templates/aesthetic-id-cards' },
  { id: 'pastel', label: 'Pastel', href: '/templates?cat=pastel' },
  { id: 'vintage', label: 'Vintage', href: '/templates/scrapbook-cards' },
  { id: 'fan', label: 'Fan', href: '/templates/social-text-cards' },
  { id: 'minimal', label: 'Minimal', href: '/templates/minimal-cards' },
  { id: 'school', label: 'Study', href: '/templates/study-note-cards' },
  { id: 'quote', label: 'Quotes', href: '/templates/quote-cards' },
];

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  const breakUiMode = useBreakUiMode();
  const activeTemplates = useMemo(
    () => (import.meta.env && import.meta.env.DEV ? getTemplatesForBreakUi(PRESET_TEMPLATES, breakUiMode) : PRESET_TEMPLATES),
    [breakUiMode]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  useEffect(() => {
    try {
      const cat = new URLSearchParams(window.location.search).get('cat');
      if (cat) setActiveCategory(cat);
    } catch {
      // URL query optional
    }
  }, []);
  const [selectedForCompare, setSelectedForCompare] = useState<CardTemplate[]>([]);
  const [comparisonModalOpen, setComparisonModalOpen] = useState(false);
  const [compareNotice, setCompareNotice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(96);
  const [ambientEnabled, setAmbientEnabledState] = useState<boolean>(() => getAmbientState().enabled);
  const headerRef = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const toggleAmbient = () => {
    const next = !ambientEnabled;
    setAmbientEnabledState(next);
    setAmbientEnabled(next);
  };

  const toggleCompareTemplate = (tmpl: CardTemplate, btnEl: HTMLButtonElement | null) => {
    animateSpringPop(btnEl, 'stamp');
    setSelectedForCompare((prev) => {
      const exists = prev.some((t) => t.id === tmpl.id);
      if (exists) {
        return prev.filter((t) => t.id !== tmpl.id);
      }
      if (prev.length >= 4) {
        const replaced = prev[0].title;
        setCompareNotice(`Replaced "${replaced}" (max 4).`);
        if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => setCompareNotice(null), 3000);
        return [prev[1], prev[2], prev[3], tmpl];
      }
      return [...prev, tmpl];
    });
  };

  useEffect(() => {
    updatePageSEO({
      title: 'Aesthetic Template Library - Editable Card Designs',
      description:
        'Explore editable card designs, including ID passes, pastel cards, vintage travel licenses, and minimalist credentials.',
      canonicalPath: '/templates',
      ogType: 'website',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${PRODUCTION_DOMAIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Templates', item: `${PRODUCTION_DOMAIN}/templates` },
        ],
      },
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    return onStageReady(() => revealPressWords(headerRef.current, 20));
  }, []);

  const filteredTemplates = useMemo(() => {
    return activeTemplates.filter((t) => {
      let matchesCat = false;
      if (activeCategory === 'all') {
        matchesCat = true;
      } else if (activeCategory === 'quote') {
        matchesCat = ['quote', 'reflection', 'notes', 'review', 'poetry'].includes(t.category);
      } else {
        matchesCat = t.category === activeCategory;
      }
      if (!matchesCat) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const tagsMatch = t.tags ? t.tags.some((tag) => tag.toLowerCase().includes(q)) : false;

      return (
        t.title.toLowerCase().includes(q) ||
        t.quote.toLowerCase().includes(q) ||
        t.author.toLowerCase().includes(q) ||
        t.tag.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q) ||
        (t.description && t.description.toLowerCase().includes(q)) ||
        tagsMatch
      );
    });
  }, [activeTemplates, activeCategory, searchQuery]);

  const visibleTemplates = useMemo(
    () => filteredTemplates.slice(0, visibleCount),
    [filteredTemplates, visibleCount]
  );

  useEffect(() => {
    setVisibleCount(96);
  }, [activeTemplates, activeCategory, searchQuery]);

  const templateById = useMemo(
    () => new Map(visibleTemplates.map((t) => [t.id, t])),
    [visibleTemplates]
  );
  const selectedCompareIds = useMemo(
    () => new Set(selectedForCompare.map((t) => t.id)),
    [selectedForCompare]
  );

  useEffect(() => {
    return observeScrollReveal(gridRef.current, '[data-reveal-card]', {
      staggerMs: 36,
      yOffset: 20,
    });
  }, [filteredTemplates]);

  useEffect(() => {
    if (typeof window === 'undefined' || !ambientEnabled) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length === 0) return;

        const viewportCenter = window.innerHeight / 2;
        let closest = visible[0];
        let minDiff = Infinity;

        for (const entry of visible) {
          const rect = entry.boundingClientRect;
          const cardCenter = rect.top + rect.height / 2;
          const diff = Math.abs(cardCenter - viewportCenter);
          if (diff < minDiff) {
            minDiff = diff;
            closest = entry;
          }
        }

        const templateId = closest.target.getAttribute('data-template-id');
        if (!templateId) return;

        const matched = templateById.get(templateId);
        if (!matched) return;

        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const tones = getTemplateAmbientTones(matched, isLight ? 'light' : 'dark');
          setAmbientTones(tones);
        }, 120);
      },
      {
        rootMargin: '-20% 0px -20% 0px',
        threshold: [0.15, 0.45, 0.75],
      }
    );

    const cards = document.querySelectorAll('.template-ambient-card');
    cards.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [templateById, isLight, ambientEnabled]);

  return (
    <div className="w-full pt-8 sm:pt-12 pb-28 md:pb-20 text-[var(--app-text-primary)] transition-colors duration-200">
      <div className="studio-container flex flex-col gap-6 sm:gap-8">
        <nav aria-label="Breadcrumb" className="studio-breadcrumb">
          <a href="/" className="cursor-pointer">
            Home
          </a>
          <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          <span className="active">Templates</span>
        </nav>

        <header ref={headerRef} className="grid gap-4 border-b border-[var(--app-border-subtle)] pb-5 lg:grid-cols-[1fr_auto] lg:items-end">
          <h1 className="text-balance font-heading text-4xl leading-[0.94] tracking-tight sm:text-6xl">
            <span className="press-word-clip">
              <span data-press-word className="press-word">Templates</span>
            </span>
          </h1>
          <a
            href="/canvas?blank=true"
            className="studio-btn-primary btn-sheen interactive-tactile min-h-11 w-fit px-5"
          >
            <FilePlus className="w-4 h-4" />
            <span>New blank card</span>
          </a>
        </header>

        {/* SEARCH & CATEGORY FILTER TABS */}
        <div className="studio-panel flex flex-col gap-4 p-3 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-xl">
              <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--app-text-muted)] pointer-events-none" />
              <input
                aria-label="Search templates"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="studio-input w-full !pl-10 !pr-9 rtl:!pl-9 rtl:!pr-10"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute end-3 top-1/2 -translate-y-1/2 p-0.5 text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleAmbient}
                className={`interactive-tactile inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  ambientEnabled
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)]/10 text-[var(--app-accent)] font-semibold'
                    : 'border-[var(--app-border-subtle)] bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
                title="Toggle scroll-reactive ambient lighting atmosphere"
                aria-pressed={ambientEnabled}
              >
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Atmosphere</span>
              </button>
              <div className="shrink-0 text-xs text-[var(--app-text-secondary)] font-mono tabular-nums" aria-live="polite" dir="ltr">
                {formatCount(filteredTemplates.length)} / {formatCount(activeTemplates.length)}
              </div>
            </div>
          </div>

          <nav aria-label="Filter templates by category" className="flex flex-wrap items-center gap-2 pb-1">
            {CATEGORY_TABS.map((tab) => {
              const count =
                tab.id === 'all'
                  ? activeTemplates.length
                  : tab.id === 'quote'
                  ? activeTemplates.filter((t) => ['quote', 'reflection', 'notes', 'review', 'poetry'].includes(t.category)).length
                  : activeTemplates.filter((t) => t.category === tab.id).length;

              return (
                <a
                  key={tab.id}
                  href={tab.href}
                  aria-current={activeCategory === tab.id ? 'page' : undefined}
                  className={`studio-pill ${activeCategory === tab.id ? 'active' : ''}`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-xs tabular-nums px-1.5 py-0.5 rounded-full font-mono ${
                      activeCategory === tab.id
                        ? 'bg-black/15 dark:bg-white/20'
                        : 'opacity-70'
                    }`}
                  >
                    {formatCount(count)}
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        {filteredTemplates.length === 0 ? (
          <div className="studio-panel flex flex-col items-center gap-3 p-10 text-center">
            <FileQuestion className="w-10 h-10 text-[var(--app-text-muted)]" />
            <h3 className="font-heading text-2xl text-[var(--app-text-primary)]">
              {activeTemplates.length === 0 ? 'No templates available' : 'No matches'}
            </h3>
            {(searchQuery.trim() !== '' || activeCategory !== 'all') && (
              <a
                href="/templates"
                className="studio-btn-primary mt-2"
              >
                Reset
              </a>
            )}
          </div>
        ) : (
          <>
          <div ref={gridRef} className="columns-1 md:columns-2 xl:columns-3 gap-5 [column-fill:_balance]">
            {visibleTemplates.map((template, index) => {
              const isSelected = selectedCompareIds.has(template.id);
              const safeTitle = displayTitle(template.title);

              return (
                <article
                  key={template.id}
                  data-template-id={template.id}
                  data-reveal-card
                  style={getCardGlowStyle(template)}
                  className="break-inside-avoid mb-5 template-ambient-card card-glow-frame group flex flex-col overflow-hidden rounded-[20px] bg-[var(--app-surface)] transition-colors"
                >
                  <a
                    href={`/card/${template.id}`}
                    aria-label={`View ${safeTitle}`}
                    onPointerMove={handleTiltPointerMove}
                    onPointerLeave={handleTiltPointerLeave}
                    className="card-tilt-surface block"
                  >
                    <div className="p-3 pb-0">
                      <LazyTemplateCard aspectRatio={getTemplateAspectRatio(template)} eager={index < 6} className="card-tilt-glint w-full overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 card-artwork-zoom">
                        <UnifiedCardThumbnail
                          template={template}
                          isLight={isLight}
                          className="h-full w-full"
                        />
                      </LazyTemplateCard>
                    </div>
                  </a>

                  <div className="flex flex-col gap-3 border-t border-[var(--app-border-subtle)] p-4 mt-3">
                    <div className="flex items-center justify-between gap-3">
                      <a href={`/card/${template.id}`} title={safeTitle} aria-label={safeTitle} className="min-w-0 flex-1">
                        <h3 className="min-h-[1.5rem] truncate text-base font-semibold text-[var(--app-text-primary)] group-hover:text-[var(--app-accent)] transition-colors">
                          {safeTitle}
                        </h3>
                      </a>
                      <button
                        onClick={(e) => toggleCompareTemplate(template, e.currentTarget)}
                        type="button"
                        aria-pressed={isSelected}
                        className={`min-h-[44px] shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors interactive-tactile cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--app-accent)] text-[var(--app-accent-ink)] border-[var(--app-accent)]'
                            : 'border-[var(--app-border-subtle)] text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:border-[var(--app-border-strong)]'
                        }`}
                      >
                        {isSelected ? 'Added' : 'Compare'}
                      </button>
                    </div>

                    <div className={`grid ${template.canvasDoc ? 'grid-cols-1' : 'grid-cols-2'} gap-2 pt-1`}>
                      <a
                        href={`/canvas?template=${template.id}`}
                        aria-label={`Edit ${safeTitle} in Canvas`}
                        className="studio-btn-primary btn-sheen min-h-[44px] !py-2 !text-[13px] !rounded-xl interactive-tactile"
                        title="Open in Freeform Canvas Studio"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Edit in Canvas</span>
                      </a>

                      {!template.canvasDoc && (
                        <a
                          href={`/create?template=${template.id}`}
                          aria-label={`Edit ${safeTitle} in Quick maker`}
                          className="studio-btn-secondary min-h-[44px] !py-2 !text-[13px] !rounded-xl interactive-tactile"
                          title="Open in quick card maker"
                        >
                          <span>Quick maker</span>
                          <ArrowRight className="w-3 h-3 rtl:rotate-180" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {filteredTemplates.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 96)}
                className="studio-btn-secondary min-h-[44px] px-6 text-xs font-semibold cursor-pointer"
              >
                Show 96 more ({formatCount(filteredTemplates.length - visibleCount)} remaining)
              </button>
            </div>
          )}
          </>
        )}

        <AdSlot slotId="templates-bottom-slot" format="horizontal" />
      </div>

      {compareNotice && (
        <div
          role="status"
          aria-live="polite"
          className="animate-lg-toast-in fixed bottom-24 left-1/2 -translate-x-1/2 z-50 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-text-primary)] shadow-lg"
        >
          {compareNotice}
        </div>
      )}

      <TemplateComparisonDock
        selectedTemplates={selectedForCompare}
        onRemoveTemplate={(id) => setSelectedForCompare((prev) => prev.filter((t) => t.id !== id))}
        onClear={() => setSelectedForCompare([])}
        onOpenModal={() => setComparisonModalOpen(true)}
        theme={theme}
      />

      <TemplateComparisonModal
        isOpen={comparisonModalOpen}
        onClose={() => setComparisonModalOpen(false)}
        templates={selectedForCompare}
        onOpenTemplate={(tmpl) => {
          window.location.href = `/card/${encodeURIComponent(tmpl.id)}`;
        }}
        theme={theme}
      />
    </div>
  );
};
