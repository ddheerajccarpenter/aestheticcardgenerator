import React, { Suspense, lazy, useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import type { CardTemplate } from './types/card';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SkeletonLoader } from './components/SkeletonLoader';
import { HomeView } from './views/HomeView';
import { PremiumView } from './views/PremiumView';
import { TemplatesView } from './views/TemplatesView';
import { CategoryView } from './views/CategoryView';
import { GuideDetailView } from './views/GuideDetailView';
import { BlogIndexView, BlogDetailView } from './views/BlogView';
import { CardDetailView } from './views/CardDetailView';

const CreatorView = lazy(() => import('./views/CreatorView').then((m) => ({ default: m.CreatorView })));
const CanvasEditorView = lazy(() => import('./views/CanvasEditorView').then((m) => ({ default: m.CanvasEditorView })));
const BingoView = lazy(() => import('./views/BingoView').then((m) => ({ default: m.BingoView })));
const GuideIndexView = lazy(() => import('./views/GuideIndexView').then((m) => ({ default: m.GuideIndexView })));
const BreakUiToggle = import.meta.env && import.meta.env.DEV ? lazy(() => import('./dev/BreakUiToggle')) : null;

const RouteFallback: React.FC<{ fullHeight?: boolean }> = ({ fullHeight = false }) => (
  <div
    className={`w-full relative bg-[var(--app-bg)] ${fullHeight ? 'min-h-[100dvh]' : 'min-h-[50vh]'}`}
    aria-live="polite"
    aria-label="Loading page"
  >
    <SkeletonLoader durationMs={8000} />
  </div>
);
import {
  AboutView,
  ContactView,
  FaqView,
  PrivacyView,
  TermsView,
  CookieView,
  DisclaimerView,
  AccessibilityView,
  CreditsView,
  NotFoundView,
} from './views/TrustViews';
import { TEMPLATE_CATEGORIES } from './data/categories';
import { GUIDE_ARTICLES } from './data/guides';
import { BLOG_POSTS } from './data/blog';
import { PRESET_TEMPLATES } from './data/templates';
import {
  X,
  Search,
  BookOpen,
  PenTool,
  Layers,
  LayoutTemplate,
  Newspaper,
  Sun,
  Moon,
  Grid3X3,
  Award,
} from './components/icons/faIcons';
import { restoreSavedCustomFonts } from './services/customFontManager';
import { AmbientAtmosphereLayer } from './components/AmbientAtmosphereLayer';
import { StudioCompanion } from './components/StudioCompanion';
import { installContentProtection } from './utils/contentProtection';
import { safeSessionStorageSet } from './services/storageManager';
import { getTemplatesForBreakUi, useBreakUiMode } from './dev/breakUiFixtures';
import { displayTitle, formatCount } from './utils/textDisplay';

export interface AppProps {
  initialPath?: string;
}

export const App: React.FC<AppProps> = ({ initialPath = '/' }) => {
  // Current route path normalized without trailing slashes (SSR-safe)
  const currentPath =
    typeof window !== 'undefined'
      ? window.location.pathname || initialPath || '/'
      : initialPath || '/';
  const normalizedPath = currentPath === '/' ? '/' : currentPath.replace(/\/+$/, '') || '/';
  const isEditor = normalizedPath.startsWith('/create') || normalizedPath.startsWith('/canvas');

  // Active template state restored on client mount so SSR and frame-0 hydration always match
  const [activeTemplate, setActiveTemplate] = useState<CardTemplate | undefined>(undefined);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [isEditorSheetOpen, setIsEditorSheetOpen] = useState(false);
  const breakUiMode = useBreakUiMode();

  // Sync URL/session template after mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tmplId = params.get('template') || sessionStorage.getItem('aesthetic_card_studio_selected_template');
      if (tmplId) {
        sessionStorage.removeItem('aesthetic_card_studio_selected_template');
        const matched = PRESET_TEMPLATES.find((t) => t.id === tmplId);
        if (matched) setActiveTemplate(matched);
      }
    } catch {
      // Storage optional
    }
  }, []);

  // Workspace theme state (persisted locally; starts 'dark' to match SSR, syncs saved preference immediately on mount)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [themeHydrated, setThemeHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('aesthetic_card_studio_theme');
      if (saved === 'light') setTheme('light');
    } catch {
      // Storage optional
    }
    setThemeHydrated(true);
  }, []);

  const applyThemeToDom = useCallback((nextTheme: 'dark' | 'light') => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const body = document.body;
    root.setAttribute('data-theme', nextTheme);
    body.setAttribute('data-theme', nextTheme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextTheme === 'light' ? '#f1ebdd' : '#191715');
    if (nextTheme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
      body.classList.add('light');
      body.classList.remove('dark');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
      body.classList.remove('light');
      body.classList.add('dark');
    }
    try {
      localStorage.setItem('aesthetic_card_studio_theme', nextTheme);
    } catch {
      // Storage optional
    }
  }, []);

  // Apply theme class and data-theme to <html> and <body> once hydrated
  useEffect(() => {
    if (!themeHydrated) return;
    applyThemeToDom(theme);
  }, [theme, themeHydrated, applyThemeToDom]);

  // Apply route-editor class to body for mobile layout fixes (Screenshot 1 & 2)
  useEffect(() => {
    if (isEditor) {
      document.body.classList.add('route-editor', 'is-editor-route');
    } else {
      document.body.classList.remove('route-editor', 'is-editor-route');
    }
  }, [isEditor]);

  // Defer IndexedDB custom font restoration until idle so initial paint stays unblocked
  useEffect(() => {
    const run = () => {
      void restoreSavedCustomFonts();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(run, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(run, 400);
    return () => window.clearTimeout(timer);
  }, []);

  // Install capture-phase anti-inspect and anti-copy protections.
  useEffect(() => {
    return installContentProtection();
  }, []);

  const toggleTheme = (e?: React.MouseEvent | { clientX: number; clientY: number } | any) => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';

    const dispatchThemeEvent = (t: 'dark' | 'light') => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('acg:theme-switched', { detail: { theme: t } }));
      }
    };

    const root = typeof document !== 'undefined' ? document.documentElement : null;
    const isReduced =
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) ||
        root?.dataset?.motionPaused === 'true');
    // Skip full-viewport clip-path view transitions on constrained or ultra-high-pixel surfaces to prevent frame drops.
    const deviceMem = typeof navigator !== 'undefined' ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8) : 8;
    const pixelLoad =
      typeof window !== 'undefined'
        ? window.innerWidth * window.innerHeight * Math.min(window.devicePixelRatio || 1, 2)
        : 0;
    const isConstrainedDevice =
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(max-width: 767px), (pointer: coarse)').matches ?? false) ||
        (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4) ||
        deviceMem <= 4 ||
        pixelLoad > 4_500_000);

    const clearSwitching = () => {
      if (!root) return;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          root.classList.remove('theme-switching');
        });
      });
    };

    if (!root || !(document as any).startViewTransition || isReduced || isConstrainedDevice) {
      root?.classList.add('theme-switching');
      applyThemeToDom(nextTheme);
      setTheme(nextTheme);
      dispatchThemeEvent(nextTheme);
      clearSwitching();
      return;
    }

    let x = window.innerWidth - 60;
    let y = 30;
    if (e && typeof e.clientX === 'number' && e.clientX > 0) {
      x = e.clientX;
      y = e.clientY;
    } else if (e?.currentTarget?.getBoundingClientRect) {
      const rect = e.currentTarget.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }

    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    root.classList.add('theme-switching');
    const transition = (document as any).startViewTransition(() => {
      applyThemeToDom(nextTheme);
      flushSync(() => setTheme(nextTheme));
      dispatchThemeEvent(nextTheme);
    });

    transition.ready?.then(() => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 260,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    }).catch(() => {});
    if (transition.finished?.finally) {
      transition.finished.finally(clearSwitching);
    } else {
      window.setTimeout(clearSwitching, 320);
    }
  };

  // Full browser navigation: reloads on every navigation for multi-page behavior
  const navigate = (path: string) => {
    window.location.href = path;
  };

  // Global keyboard shortcuts (Cmd+K, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmd = e.metaKey || e.ctrlKey;
      if (isCmd && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleOpenEditorWithTemplate = (template: CardTemplate) => {
    safeSessionStorageSet('aesthetic_card_studio_selected_template', template.id);
    const targetPath = template.canvasDoc?.objects?.length ? '/canvas' : '/create';
    window.location.href = `${targetPath}?template=${encodeURIComponent(template.id)}`;
  };

  // Filter templates for ⌘K palette
  const commandTemplates = import.meta.env && import.meta.env.DEV
    ? getTemplatesForBreakUi(PRESET_TEMPLATES, breakUiMode)
    : PRESET_TEMPLATES;
  const matchingTemplatesInCommand = commandTemplates.filter((t) => {
    if (!commandQuery.trim()) return false;
    const q = commandQuery.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.categoryLabel.toLowerCase().includes(q) ||
      t.author.toLowerCase().includes(q)
    );
  });

  const isLight = theme === 'light';

  // Route Resolver
  const renderCurrentRoute = () => {
    const path = normalizedPath;

    // 1. Gallery Homepage
    if (path === '/') {
      return (
        <HomeView
          theme={theme}
          onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
          onNavigateToEditor={() => navigate('/create')}
          onNavigate={navigate}
        />
      );
    }

    // 2. Dedicated Creator Workspace
    if (path === '/create') {
      return (
        <Suspense fallback={<RouteFallback fullHeight />}>
          <CreatorView
            key={activeTemplate?.id || 'default'}
            theme={theme}
            onToggleTheme={toggleTheme}
            initialTemplate={activeTemplate}
            onNavigateHome={() => navigate('/')}
          />
        </Suspense>
      );
    }

    // 2b. Freeform Canvas Studio
    if (path === '/canvas') {
      return (
        <Suspense fallback={<RouteFallback fullHeight />}>
          <CanvasEditorView
            theme={theme}
            onNavigateHome={() => navigate('/')}
            onEditingSheetChange={setIsEditorSheetOpen}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      );
    }

    // 2c. Bingo Card Generator
    if (path === '/bingo') {
      return (
        <Suspense fallback={<RouteFallback />}>
          <BingoView theme={theme} />
        </Suspense>
      );
    }

    // 2d. Signature Free Editions (/premium)
    if (path === '/premium') {
      return (
        <PremiumView
          theme={theme}
          onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
          onNavigate={navigate}
        />
      );
    }

    // 3. Template Library Hub
    if (path === '/templates') {
      return (
        <TemplatesView
          theme={theme}
          onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
          onNavigate={navigate}
        />
      );
    }

    // 4. Distinct Category Landing Pages (/templates/:slug)
    if (path.startsWith('/templates/')) {
      const slug = path.replace('/templates/', '');
      const matchedCategory = TEMPLATE_CATEGORIES.find(
        (c) => c.slug === slug || c.path === path
      );
      if (matchedCategory) {
        return (
          <CategoryView
            category={matchedCategory}
            theme={theme}
            onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
            onNavigate={navigate}
          />
        );
      }
      return <NotFoundView theme={theme} onNavigate={navigate} />;
    }

    // 5. Guides Knowledge Hub
    if (path === '/guides') {
      return (
        <Suspense fallback={<RouteFallback />}>
          <GuideIndexView theme={theme} onNavigate={navigate} />
        </Suspense>
      );
    }

    // 6. Educational Guide Detail Pages (/guides/:slug)
    if (path.startsWith('/guides/')) {
      const slug = path.replace('/guides/', '');
      const matchedArticle = GUIDE_ARTICLES.find(
        (g) => g.slug === slug || g.path === path
      );
      if (matchedArticle) {
        return (
          <GuideDetailView
            guide={matchedArticle}
            theme={theme}
            onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
            onNavigate={navigate}
          />
        );
      }
      return <NotFoundView theme={theme} onNavigate={navigate} />;
    }

    // 7. Studio Blog & Thought Pieces Hub (/blog)
    if (path === '/blog') {
      return <BlogIndexView theme={theme} onNavigate={navigate} />;
    }

    // 8. Individual Blog Article Pages (/blog/:slug)
    if (path.startsWith('/blog/')) {
      const slug = path.replace('/blog/', '');
      const matchedPost = BLOG_POSTS.find(
        (p) => p.slug === slug || p.path === path
      );
      if (matchedPost) {
        return (
          <BlogDetailView
            blog={matchedPost}
            theme={theme}
            onOpenEditorWithTemplate={handleOpenEditorWithTemplate}
            onNavigate={navigate}
          />
        );
      }
      return <NotFoundView theme={theme} onNavigate={navigate} />;
    }

    // 8b. Dedicated Individual Card Detail Pages (/card/:slug)
    if (path.startsWith('/card/')) {
      const slug = path.replace('/card/', '');
      const matchedCard = PRESET_TEMPLATES.find((t) => t.id === slug);
      if (matchedCard) {
        return <CardDetailView template={matchedCard} theme={theme} />;
      }
      return <NotFoundView theme={theme} onNavigate={navigate} />;
    }

    // 9. Trust & Information Pages
    if (path === '/about') {
      return <AboutView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/contact') {
      return <ContactView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/faq') {
      return <FaqView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/privacy') {
      return <PrivacyView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/terms') {
      return <TermsView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/cookies') {
      return <CookieView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/disclaimer') {
      return <DisclaimerView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/accessibility') {
      return <AccessibilityView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/credits') {
      return <CreditsView theme={theme} onNavigate={navigate} />;
    }
    if (path === '/404') {
      return <NotFoundView theme={theme} onNavigate={navigate} />;
    }

    // Fallback: 404
    return <NotFoundView theme={theme} onNavigate={navigate} />;
  };

  return (
    <div
      className="app-shell min-h-screen flex flex-col font-sans relative text-[var(--app-text-primary)]"
    >
      {/* Background Ambient Atmosphere (Desktop only; hidden on mobile to prevent full-screen gradient overdraw) */}
      {!isEditor && <AmbientAtmosphereLayer theme={theme} />}
      {/* Global Header (shown across public marketing pages, hidden on standalone fullscreen studio) */}
      {!isEditor && (
        <Header
          currentPath={normalizedPath}
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigate={navigate}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}

      {/* Main Content Area */}
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {renderCurrentRoute()}
      </main>

      {/* Global Footer (shown on all public pages except fullscreen editors) */}
      {!isEditor && (
        <Footer
          theme={theme}
          onNavigate={navigate}
        />
      )}

      {/* 4-Item Mobile Bottom Navigation */}
      {!isEditor && (
        <MobileBottomNav
          currentPath={normalizedPath}
          theme={theme}
          onNavigate={navigate}
          hideWhenTyping={isEditorSheetOpen}
        />
      )}

      {/* Interactive Studio Companion Mascots */}
      <StudioCompanion />

      {/* Dev-only Demo / Worst-case stress toggle */}
      {import.meta.env && import.meta.env.DEV && BreakUiToggle && (
        <Suspense fallback={null}>
          <BreakUiToggle />
        </Suspense>
      )}

      {/* Command Palette (⌘K) Modal */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          className="fixed inset-0 bg-black/80 z-50 flex items-start justify-center pt-20 p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="animate-lg-dialog-in w-full max-w-lg rounded-2xl studio-panel shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Input Bar */}
            <div className="p-4 border-b border-[var(--app-border-subtle)] flex items-center gap-3">
              <Search className="w-4 h-4 text-[var(--app-text-muted)]" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Search"
                className="w-full text-sm bg-transparent focus:outline-none text-[var(--app-text)] placeholder-[var(--app-text-muted)] font-body"
              />
              <button
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close search"
                className="text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Actions List */}
            <div className="p-3 flex flex-col gap-1 max-h-96 overflow-y-auto overscroll-contain text-xs">
              {commandQuery.trim() && matchingTemplatesInCommand.length === 0 && (
                <div className="px-3 py-3 text-center text-xs text-[var(--app-text-muted)]">
                  No matching cards for &ldquo;{commandQuery.trim()}&rdquo;
                </div>
              )}

              {matchingTemplatesInCommand.length > 0 && (
                <div className="mb-2">
                  <span className="px-2 py-1 text-[13px] font-subheading font-medium text-[var(--app-text-muted)] block">
                    Cards ({formatCount(matchingTemplatesInCommand.length)})
                  </span>
                  {matchingTemplatesInCommand.slice(0, 12).map((tmpl) => (
                    <a
                      key={tmpl.id}
                      href={`/card/${tmpl.id}`}
                      onClick={() => setShortcutsOpen(false)}
                      className="w-full p-2 rounded-lg text-start flex items-center justify-between gap-2 transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] min-w-0"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          style={{ backgroundColor: tmpl.theme.bg }}
                          className="w-3.5 h-3.5 rounded border border-black/20 shrink-0"
                        ></span>
                        <span className="font-heading font-medium text-[var(--app-text)] truncate min-w-0">
                          {displayTitle(tmpl.title)}
                        </span>
                      </div>
                      <span className="text-xs text-[var(--app-accent)] font-medium shrink-0">Open card</span>
                    </a>
                  ))}
                </div>
              )}

              <a
                href="/create"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <PenTool className="w-4 h-4 text-[var(--app-accent)]" />
                  <span className="font-medium">Creator</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /create
                </span>
              </a>

              <a
                href="/canvas"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-[var(--app-accent)]" />
                  <span className="font-medium">Canvas</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /canvas
                </span>
              </a>

              <a
                href="/premium"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <Award className="w-4 h-4 text-[var(--app-accent)]" aria-hidden="true" />
                  <span className="font-medium">Signature</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /premium
                </span>
              </a>

              <a
                href="/bingo"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <Grid3X3 className="w-4 h-4 text-[var(--app-accent)]" />
                  <span className="font-medium">Bingo</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /bingo
                </span>
              </a>

              <a
                href="/templates"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <LayoutTemplate className="w-4 h-4 text-[var(--app-accent)]" />
                  <span className="font-medium">Templates</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /templates
                </span>
              </a>

              <a
                href="/guides"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[var(--app-text-secondary)]" />
                  <span className="font-medium">Guides</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /guides
                </span>
              </a>

              <a
                href="/blog"
                onClick={() => setShortcutsOpen(false)}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  <Newspaper className="w-4 h-4 text-[var(--app-text-secondary)]" />
                  <span className="font-medium">Blog</span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  /blog
                </span>
              </a>

              <button
                onClick={() => {
                  toggleTheme();
                  setShortcutsOpen(false);
                }}
                className="w-full p-2.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer hover:bg-[var(--app-surface-secondary)] text-[var(--app-text)]"
              >
                <div className="flex items-center gap-2.5">
                  {isLight ? (
                    <Moon className="w-4 h-4 text-[var(--app-accent)]" />
                  ) : (
                    <Sun className="w-4 h-4 text-[var(--app-accent)]" />
                  )}
                  <span className="font-medium">
                    {isLight ? 'Dark' : 'Light'} Mode
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-xs bg-[var(--app-surface-secondary)] text-[var(--app-text-muted)] border border-[var(--app-border-subtle)]">
                  Theme
                </span>
              </button>
            </div>

            <div className="p-2.5 border-t border-[var(--app-border-subtle)] text-[13px] text-[var(--app-text-muted)] text-center font-body">
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--app-border-subtle)] text-current">Esc</kbd>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Wrap with Error Boundary so crashes render the 500 page in the active theme
const AppWithBoundary: React.FC<AppProps> = ({ initialPath = '/' }) => {
  const [boundaryTheme, setBoundaryTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    try {
      if (localStorage.getItem('aesthetic_card_studio_theme') === 'light') {
        setBoundaryTheme('light');
      }
    } catch {
      // Storage optional
    }
    const onSwitch = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: 'dark' | 'light' }>).detail?.theme;
      if (next === 'light' || next === 'dark') setBoundaryTheme(next);
    };
    window.addEventListener('acg:theme-switched', onSwitch);
    return () => window.removeEventListener('acg:theme-switched', onSwitch);
  }, []);
  return (
    <ErrorBoundary theme={boundaryTheme}>
      <App initialPath={initialPath} />
    </ErrorBoundary>
  );
};

export default AppWithBoundary;
