import React, { useEffect, useState, useMemo, useRef } from 'react';
import type { BlogPost, CardTemplate } from '../types/card';
import { BLOG_POSTS } from '../data/blog';
import { PRESET_TEMPLATES } from '../data/templates';
import { updatePageSEO } from '../utils/seo';
import { AdSlot } from '../components/AdSlot';
import {
  Calendar,
  Clock,
  ChevronRight,
  ArrowRight,
  PenTool,
  Sparkles,
} from '../components/icons/faIcons';
import { observeScrollReveal, onStageReady, revealPressWords } from '../utils/motion';

interface BlogViewBaseProps {
  theme?: 'dark' | 'light';
  onNavigate?: (path: string) => void;
}

// --------------------------------------------------------------------------
// 1. BLOG INDEX VIEW (/blog)
// --------------------------------------------------------------------------
export const BlogIndexView: React.FC<BlogViewBaseProps> = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    updatePageSEO({
      title: 'Studio Blog: Editorial Typography, Aesthetic ID Cards & Design Systems',
      description:
        'Articles on aesthetic ID card templates, vintage travel passes, literary typography, archival color palettes, and client-side design privacy.',
      canonicalPath: '/blog',
      ogType: 'website',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return onStageReady(() => revealPressWords(titleRef.current, 20));
  }, []);

  const categories = ['all', 'Design Trends', 'Typography Craft', 'Color Theory', 'Social Formats', 'Philosophy & Tech'];

  const featuredPost = BLOG_POSTS[0];

  const gridPosts = useMemo(() => {
    if (selectedCategory === 'all') {
      return BLOG_POSTS.filter((p) => p.slug !== featuredPost.slug);
    }
    return BLOG_POSTS.filter((p) => p.category === selectedCategory);
  }, [selectedCategory, featuredPost.slug]);

  useEffect(() => {
    return observeScrollReveal(gridRef.current, '[data-reveal-card]', { staggerMs: 45, yOffset: 16 });
  }, [selectedCategory]);

  return (
    <div className="w-full min-h-screen pt-8 sm:pt-12 pb-28 md:pb-20 bg-[var(--app-bg)] text-[var(--app-text)] transition-colors duration-200">
      <div className="studio-container flex flex-col gap-8">
        <nav aria-label="Breadcrumb" className="studio-breadcrumb">
          <a href="/" className="hover:text-[var(--app-text)] transition-colors">
            Home
          </a>
          <ChevronRight className="w-3.5 h-3.5 opacity-50" />
          <span className="text-[var(--app-text)] font-semibold">
            Blog
          </span>
        </nav>

        <header className="flex flex-col gap-3 border-b pb-5 border-[var(--app-border-subtle)]">
          <h1 ref={titleRef} className="font-heading text-3xl md:text-5xl font-medium tracking-tight text-[var(--app-text)]">
            <span className="press-word-clip">
              <span data-press-word className="press-word">Blog</span>
            </span>
          </h1>
        </header>

        {featuredPost && (
          <article className="studio-panel p-6 md:p-8 rounded-3xl relative overflow-hidden group">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex-1 flex flex-col gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="px-2.5 py-1 rounded-md font-subheading font-medium text-xs bg-[var(--app-surface-secondary)] text-[var(--app-accent)] border border-[var(--app-border-subtle)]">
                    Featured
                  </span>
                  <span className="text-[var(--app-text-muted)] font-medium">{featuredPost.category}</span>
                </div>

                <a href={featuredPost.path} className="group-hover:text-[var(--app-accent)] transition-colors">
                  <h2 className="font-heading text-2xl md:text-3xl font-medium tracking-tight text-[var(--app-text)]">
                    {featuredPost.title}
                  </h2>
                </a>

                <p className="font-body text-sm md:text-base leading-relaxed line-clamp-2 text-[var(--app-text-muted)]">
                  {featuredPost.description}
                </p>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--app-text-muted)] pt-1">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{featuredPost.publishedDate}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{featuredPost.readTime}</span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex items-center">
                <a
                  href={featuredPost.path}
                  className="studio-btn-primary btn-sheen interactive-tactile inline-flex min-h-[44px] items-center gap-2 px-6 py-3 cursor-pointer"
                >
                  <span>Read article</span>
                  <ArrowRight className="w-4 h-4 stroke-[1.5]" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        )}

        <div className="flex flex-wrap items-center gap-2 pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`studio-pill ${selectedCategory === cat ? 'active' : ''}`}
            >
              {cat === 'all' ? 'All' : cat}
            </button>
          ))}
        </div>

        <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
          {gridPosts.map((post: BlogPost) => (
            <article
              key={post.slug}
              data-reveal-card
              className="studio-panel flex flex-col justify-between p-5 sm:p-6 rounded-2xl group card-editorial-hover"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-subheading font-medium text-[13px] text-[var(--app-text-muted)]">
                    {post.category}
                  </span>
                  <div className="flex items-center gap-1 text-[13px] text-[var(--app-text-muted)] tabular-nums">
                    <Clock className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                    <span>{post.readTime}</span>
                  </div>
                </div>

                <a href={post.path} className="group-hover:text-[var(--app-accent)] transition-colors">
                  <h3 className="font-heading text-lg font-semibold tracking-tight line-clamp-2 text-[var(--app-text)]">
                    {post.title}
                  </h3>
                </a>

                <p className="font-body text-sm leading-relaxed line-clamp-2 text-[var(--app-text-muted)]">
                  {post.description}
                </p>
              </div>

              <div className="pt-5 border-t mt-5 flex items-center justify-between border-[var(--app-border-subtle)] text-[13px]">
                <span className="text-[13px] text-[var(--app-text-muted)]">{post.publishedDate}</span>
                <a
                  href={post.path}
                  className="editorial-link-underline inline-flex min-h-[44px] items-center gap-1 font-semibold text-[13px] text-[var(--app-text)] hover:text-[var(--app-accent)] transition-colors cursor-pointer"
                >
                  <span>Read article</span>
                  <ChevronRight className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </div>

        {/* Studio Promotion Banner */}
        <AdSlot slotId="blog-index-bottom" />
      </div>
    </div>
  );
};

// --------------------------------------------------------------------------
// 2. BLOG DETAIL VIEW (/blog/:slug)
// --------------------------------------------------------------------------
interface BlogDetailViewProps extends BlogViewBaseProps {
  blog: BlogPost;
  onOpenEditorWithTemplate?: (template: CardTemplate) => void;
}

export const BlogDetailView: React.FC<BlogDetailViewProps> = ({
  blog,
}) => {

  useEffect(() => {
    updatePageSEO({
      title: blog.metaTitle,
      description: blog.metaDescription,
      canonicalPath: blog.path,
      ogType: 'article',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: blog.title,
        description: blog.description,
        author: {
          '@type': 'Person',
          name: blog.author,
        },
        datePublished: blog.publishedDate,
        publisher: {
          '@type': 'Organization',
          name: 'Aesthetic Card Studio',
        },
      },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [blog]);

  const featuredTemplate = blog.featuredTemplateId
    ? PRESET_TEMPLATES.find((t) => t.id === blog.featuredTemplateId)
    : undefined;

  const otherPosts = BLOG_POSTS.filter((p) => p.slug !== blog.slug).slice(0, 4);

  return (
    <div className="w-full min-h-screen pt-8 sm:pt-12 pb-28 md:pb-20 bg-[var(--app-bg)] text-[var(--app-text)] transition-colors duration-200">
      <div className="studio-container-narrow flex flex-col gap-10">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="studio-breadcrumb">
          <a href="/" className="hover:text-[var(--app-text)] transition-colors">
            Home
          </a>
          <ChevronRight className="w-3.5 h-3.5 opacity-50" />
          <a href="/blog" className="hover:text-[var(--app-text)] transition-colors">
            Blog
          </a>
          <ChevronRight className="w-3.5 h-3.5 opacity-50" />
          <span className="text-[var(--app-text)] font-semibold line-clamp-1">
            {blog.title}
          </span>
        </nav>

        {/* Article Header */}
        <header className="flex flex-col gap-5 border-b pb-8 border-[var(--app-border-subtle)]">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md text-xs font-subheading font-medium bg-[var(--app-surface-secondary)] text-[var(--app-accent)] border border-[var(--app-border-subtle)]">
              {blog.category}
            </span>
          </div>

          <h1 className="font-heading text-3xl md:text-5xl font-medium tracking-tight leading-tight text-[var(--app-text)]">
            {blog.title}
          </h1>

          <p className="font-body text-base md:text-xl leading-relaxed text-[var(--app-text-muted)]">
            {blog.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--app-text-muted)] pt-3 border-t border-[var(--app-border-subtle)]">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>{blog.publishedDate}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>{blog.readTime}</span>
            </div>
          </div>
        </header>

        {/* Featured Template Interactive Callout (if paired with template) */}
        {featuredTemplate && (
          <div className="studio-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div
                style={{ backgroundColor: featuredTemplate.theme.bg }}
                className="w-14 h-14 rounded-xl border border-black/10 flex items-center justify-center shrink-0 shadow-inner"
              >
                <Sparkles style={{ color: featuredTemplate.theme.ink }} className="w-6 h-6" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-heading text-base font-semibold text-[var(--app-text)]">
                  {featuredTemplate.title}
                </h3>
              </div>
            </div>

            <div className="shrink-0">
              <a
                href={featuredTemplate.canvasDoc?.objects.length ? `/canvas?template=${featuredTemplate.id}` : `/create?template=${featuredTemplate.id}`}
                className="studio-btn-primary btn-sheen interactive-tactile min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[13px] cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                <span>Open template</span>
              </a>
            </div>
          </div>
        )}

        {/* Article Body Content */}
        <article className="flex flex-col gap-10 leading-relaxed text-sm md:text-base font-body">
          {blog.sections.map((section, idx) => (
            <section key={idx} className="flex flex-col gap-4">
              <h2 className="font-heading text-xl md:text-2xl font-semibold tracking-tight text-[var(--app-text)]">
                {section.heading}
              </h2>

              <p className="leading-relaxed text-[var(--app-text)] opacity-90">
                {section.body}
              </p>

              {section.callout && (
                <div className="p-5 rounded-xl border-l-4 my-2 text-sm flex flex-col gap-1.5 bg-[var(--app-surface-secondary)] border-[var(--app-accent)] text-[var(--app-text)]">
                  <span className="font-subheading font-semibold text-sm">{section.callout.title}</span>
                  <p className="leading-relaxed opacity-90">{section.callout.text}</p>
                </div>
              )}

              {section.bullets && (
                <ul className="flex flex-col gap-2 pl-4 list-disc text-sm text-[var(--app-text-muted)]">
                  {section.bullets.map((bullet, bIdx) => (
                    <li key={bIdx}>
                      {bullet}
                    </li>
                  ))}
                </ul>
              )}

              {section.templateId && (
                <div className="pt-2">
                  <a
                    href={
                      PRESET_TEMPLATES.some((t) => t.id === section.templateId && t.canvasDoc?.objects.length)
                        ? `/canvas?template=${section.templateId}`
                        : `/create?template=${section.templateId}`
                    }
                    className="studio-btn-primary btn-sheen interactive-tactile min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-[13px] cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                    <span>{(section.actionPrompt || 'Open preset in Studio').replace(/\s*→\s*$/, '')}</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                  </a>
                </div>
              )}
            </section>
          ))}
        </article>

        {/* Author Bio Box */}
        <section className="studio-panel p-6 rounded-2xl flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[var(--app-surface-secondary)] border border-[var(--app-border-subtle)] flex items-center justify-center text-[var(--app-accent)] font-semibold text-lg shrink-0">
            {Array.from(typeof blog.author === 'string' && blog.author.trim() ? blog.author.trim() : 'A')[0]}
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="font-heading text-sm font-semibold text-[var(--app-text)]">
              {blog.author}
            </span>
          </div>
        </section>

        {/* Related Articles */}
        {otherPosts.length > 0 && (
          <section className="flex flex-col gap-6 pt-10 border-t border-[var(--app-border-subtle)]">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-xl font-medium text-[var(--app-text)]">
                More articles
              </h3>
              <a href="/blog" className="editorial-link-underline text-[13px] font-semibold flex items-center gap-1 text-[var(--app-text-muted)] hover:text-[var(--app-accent)]">
                <span>Browse articles</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {otherPosts.map((post) => (
                <a
                  key={post.slug}
                  href={post.path}
                  className="studio-panel card-editorial-hover p-4 rounded-xl flex flex-col justify-between gap-3 transition-colors hover:border-[var(--app-border-strong)] group"
                >
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[13px] font-subheading font-medium text-[var(--app-text-muted)]">
                      {post.category}
                    </span>
                    <h4 className="font-heading text-[13px] font-semibold line-clamp-2 group-hover:text-[var(--app-accent)] transition-colors text-[var(--app-text)]">
                      {post.title}
                    </h4>
                  </div>
                  <span className="text-[13px] text-[var(--app-text-muted)]">{post.readTime}</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <AdSlot slotId="blog-detail-bottom" />
      </div>
    </div>
  );
};
