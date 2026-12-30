import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PRESET_TEMPLATES } from '../src/data/templates';
import { STUDIO_TEMPLATES } from '../src/data/studioTemplates';
import { templateToCanvasDoc } from '../src/utils/canvasBuilder';
import {
  CARD_GLOW_EVENT,
  CARD_GLOW_STORAGE_KEY,
  getCardGlowColor,
  getCardGlowEnabled,
  getCardGlowStyle,
  setCardGlowEnabled,
} from '../src/utils/cardGlow';

const root = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function hexToRgb(h: string): [number, number, number] | null {
  const s = (h || '').trim().replace('#', '');
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)];
  }
  if (/^[0-9a-f]{6}$/i.test(s)) {
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  return null;
}

function lum(rgb: [number, number, number]): number {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

function contrastRatio(a: string, b: string): number | null {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  const la = lum(ra);
  const lb = lum(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// 1. cardGlow SSR safety & fuzz resilience
assert.equal(getCardGlowEnabled(), true, 'Glow must default to ON in SSR');
setCardGlowEnabled(false); // must no-op without throwing in Node
assert.equal(getCardGlowColor(null), 'var(--app-accent)');
assert.equal(getCardGlowColor(undefined), 'var(--app-accent)');
assert.equal(getCardGlowColor('#000000'), 'var(--app-accent)', 'Pure black falls back to visible studio accent');
assert.equal(getCardGlowColor('#ffffff'), 'var(--app-accent)', 'Pure white falls back to visible studio accent');
assert.equal(getCardGlowColor('#eee8dc'), 'var(--app-accent)', 'Low-saturation cream falls back instead of smudging light surfaces');
assert.equal(getCardGlowColor('#f4ede4'), 'var(--app-accent)', 'Archival paper cream falls back instead of smudging');
assert.equal(getCardGlowColor('red;background:url(javascript:alert(1))'), 'var(--app-accent)', 'Rejects CSS injection');
assert.equal(getCardGlowColor('#cc4223'), '#cc4223', 'Keeps chromatic card accent');
assert.equal((getCardGlowStyle({ theme: { bg: '#14181f', ink: '#00f5d4' } }) as Record<string, string>)['--card-glow-color'], '#00f5d4');
assert.equal(getCardGlowColor({ theme: { bg: '#cc4223', ink: '#ffffff' } }), '#cc4223');

// 1b. Studio templates geometry, alignment, and range punctuation checks
const afterHours = STUDIO_TEMPLATES.find((t) => t.id === 'studio-after-hours')!;
const perfs = afterHours.canvasDoc!.objects.filter((o) => o.name?.startsWith('Film perforation'));
assert.equal(perfs.length, 12);
const leftGap = perfs[0].x - 48;
const rightGap = (48 + 704) - (perfs[perfs.length - 1].x + perfs[perfs.length - 1].width);
assert.ok(Math.abs(leftGap - rightGap) <= 1, `After Hours perforations must be symmetric (${leftGap} vs ${rightGap})`);
const screenNo = afterHours.canvasDoc!.objects.find((o) => o.name === 'Screen number')!;
assert.equal(screenNo.type === 'text' ? screenNo.align : '', 'right');

const readingRoom = STUDIO_TEMPLATES.find((t) => t.id === 'studio-reading-room')!;
const issueLabel = readingRoom.canvasDoc!.objects.find((o) => o.name === 'Issue')!;
assert.ok(issueLabel.type === 'text' && !issueLabel.text.includes('   '), 'Reading Room must not use hardcoded multi-space alignment');
const issueNum = readingRoom.canvasDoc!.objects.find((o) => o.name === 'Issue number')!;
assert.equal(issueNum.type === 'text' ? issueNum.align : '', 'right');

const formStudy = STUDIO_TEMPLATES.find((t) => t.id === 'studio-form-study')!;
const formDates = formStudy.canvasDoc!.objects.find((o) => o.name === 'Exhibition date')!;
assert.ok(formDates.type === 'text' && formDates.text.includes('12–28') && !formDates.text.includes('—'), 'Form Study date range must use en dash');

const sideA = STUDIO_TEMPLATES.find((t) => t.id === 'studio-side-a')!;
const recCat = sideA.canvasDoc!.objects.find((o) => o.name === 'Record catalogue')!;
assert.ok(recCat.type === 'text' && recCat.align === 'center' && recCat.x + recCat.width / 2 === 400, 'Side A catalogue must center on spindle x=400');

// 1c. HomeView must not put hover shadow box on unboxed <article> wrappers
const homeSrc = read('src/views/HomeView.tsx');
assert.doesNotMatch(homeSrc, /<article[^>]*card-editorial-hover/, 'Unboxed HomeView article must not cast hover box-shadow around button');

// 2. cardGlow client toggle persistence & event dispatch (mocked window)
const store = new Map<string, string>();
const events: Array<{ type: string; detail: unknown }> = [];
const mockDoc = { documentElement: { dataset: {} as Record<string, string> } };
const mockWindow = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  },
  dispatchEvent: (ev: Event) => {
    const cev = ev as CustomEvent;
    events.push({ type: cev.type, detail: cev.detail });
    return true;
  },
};
const prevWindow = (globalThis as { window?: unknown }).window;
const prevDocument = (globalThis as { document?: unknown }).document;
(globalThis as { window?: unknown }).window = mockWindow;
(globalThis as { document?: unknown }).document = mockDoc;
try {
  assert.equal(getCardGlowEnabled(), true);
  setCardGlowEnabled(false);
  assert.equal(store.get(CARD_GLOW_STORAGE_KEY), 'false');
  assert.equal(mockDoc.documentElement.dataset.cardGlow, 'off');
  assert.equal(getCardGlowEnabled(), false);
  setCardGlowEnabled(true);
  assert.equal(store.get(CARD_GLOW_STORAGE_KEY), 'true');
  assert.equal(mockDoc.documentElement.dataset.cardGlow, 'on');
  assert.equal(getCardGlowEnabled(), true);
  assert.equal(events.length, 2);
  assert.equal(events[0].type, CARD_GLOW_EVENT);
  assert.deepEqual(events[0].detail, { enabled: false });
  assert.deepEqual(events[1].detail, { enabled: true });
} finally {
  (globalThis as { window?: unknown }).window = prevWindow;
  (globalThis as { document?: unknown }).document = prevDocument;
}

// 3. All 90 templates pass solid-background WCAG AA contrast, tiny-font, and bounds checks
const solidDefects: string[] = [];
const tinyFonts: string[] = [];
const oobItems: string[] = [];
for (const t of PRESET_TEMPLATES) {
  if (!t.canvasDoc && t.theme?.bg && t.theme?.ink) {
    const r = contrastRatio(t.theme.bg, t.theme.ink);
    if (r !== null && r < 4.5) solidDefects.push(`THEME ${t.id}: ${r.toFixed(2)}`);
  }
  const doc = t.canvasDoc || templateToCanvasDoc(t);
  for (const o of doc.objects) {
    if (o.type !== 'text') continue;
    const fs = o.fontSize ?? 16;
    if (fs < 9) tinyFonts.push(`${t.id} [${o.name}] fs=${fs}`);
    if (o.x + o.width < -100 || o.y + o.height < -100 || o.x > doc.width + 100 || o.y > doc.height + 100) {
      oobItems.push(`${t.id} [${o.name}]`);
    }
    const cx = o.x + o.width / 2;
    const cy = o.y + o.height / 2;
    const under = doc.objects
      .filter((u) => u.id !== o.id && (u.zIndex ?? 0) <= (o.zIndex ?? 0) && u.type !== 'text')
      .filter((u) => cx >= u.x && cx <= u.x + u.width && cy >= u.y && cy <= u.y + u.height)
      .sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0));
    let bg: string | null = doc.background || '#ffffff';
    let isImage = false;
    for (const u of under) {
      if (u.type === 'image') { isImage = true; break; }
      if (u.type === 'shape' && u.fill && u.fill !== 'transparent' && u.fill !== 'none') {
        bg = u.fill;
        break;
      }
    }
    if (!isImage && bg) {
      const r = contrastRatio(o.color || '#000000', bg);
      const isLarge = fs >= 24 || (fs >= 18.66 && Number(o.fontWeight) >= 700);
      const minR = isLarge ? 3.0 : 4.5;
      if (r !== null && r < minR) solidDefects.push(`${t.id} [${o.name}]: ${o.color} on ${bg} (${r.toFixed(2)} < ${minR})`);
    }
  }
}
assert.equal(PRESET_TEMPLATES.length, 90, 'Expected 90 preset templates');
assert.deepEqual(tinyFonts, [], `Tiny font defects: ${tinyFonts.join('; ')}`);
assert.deepEqual(oobItems, [], `OOB defects: ${oobItems.join('; ')}`);
assert.deepEqual(solidDefects, [], `Solid-bg WCAG contrast defects: ${solidDefects.join('; ')}`);

// 4. Wiring, CSS polish, forced-colors, hover gating, and overscroll containment
const layout = read('src/layouts/SiteLayout.astro');
assert.match(layout, /data-card-glow/, 'SiteLayout must set data-card-glow pre-hydration');
assert.match(layout, /acg_card_glow_enabled/, 'SiteLayout must read acg_card_glow_enabled');

const css = read('src/index.css');
assert.match(css, /\.card-glow-frame\s*\{/, 'index.css must define .card-glow-frame');
assert.match(css, /border:\s*1px solid transparent;/, '.card-glow-frame must keep transparent border for forced colors');
assert.match(css, /data-card-glow="off"/, 'index.css must disable glow when data-card-glow="off"');
assert.match(css, /@media\s*\(hover:\s*hover\)/, 'index.css must gate hover effects to hover-capable devices');
assert.match(css, /@media\s*\(forced-colors:\s*active\)/, 'index.css must handle forced-colors mode');
assert.match(css, /html\[data-motion-paused="true"\][\s\S]*?\.card-glow-frame/, 'Paused motion must stop glow transitions');
assert.doesNotMatch(css, /\.card-tilt-surface:hover\s*\{[^}]*box-shadow:/, 'Hover tilt must not clobber glow shadow');

for (const file of ['src/components/Header.tsx', 'src/views/CreatorView.tsx', 'src/views/CanvasEditorView.tsx']) {
  const src = read(file);
  assert.match(src, /setCardGlowEnabled/, `${file} must expose glow toggle`);
  assert.match(src, /aria-pressed=\{cardGlow\}/, `${file} must mark glow toggle with aria-pressed`);
}

for (const file of [
  'src/views/HomeView.tsx',
  'src/views/TemplatesView.tsx',
  'src/views/PremiumView.tsx',
  'src/views/CategoryView.tsx',
  'src/views/CardDetailView.tsx',
  'src/components/TemplateComparisonModal.tsx',
  'src/views/GuideIndexView.tsx',
  'src/views/BingoView.tsx',
  'src/views/CreatorView.tsx',
  'src/views/CanvasEditorView.tsx',
]) {
  assert.match(read(file), /card-glow-frame/, `${file} must apply card-glow-frame`);
}

for (const file of [
  'src/components/TemplateComparisonModal.tsx',
  'src/components/MediaImportModal.tsx',
  'src/components/MyFontsModal.tsx',
  'src/App.tsx',
  'src/views/CreatorView.tsx',
  'src/views/CanvasEditorView.tsx',
]) {
  assert.match(read(file), /overscroll-contain/, `${file} must contain overscroll inside scrollable overlays`);
}

// 5. Mobile performance & theme-switch optimization checks
const appSrc = read('src/App.tsx');
assert.match(appSrc, /theme-switching/, 'App must suppress transitions during theme switch');
assert.match(appSrc, /flushSync/, 'App must flush React state synchronously inside startViewTransition');
assert.match(appSrc, /pointer:\s*coarse/, 'App must bypass expensive clip-path view transition on phones/coarse pointers');
assert.doesNotMatch(appSrc, /showPageSkeleton/, 'App must not flash full-screen skeleton over SSR HTML on mount');
assert.match(css, /html\.theme-switching/, 'index.css must disable transitions while html.theme-switching is active');
assert.match(css, /@media\s*\(max-width:\s*767px\),\s*\(pointer:\s*coarse\)[\s\S]*?\.card-glow-frame/, 'index.css must lighten card glow blur passes on mobile/touch');
assert.match(read('src/components/AmbientAtmosphereLayer.tsx'), /hidden md:block/, 'AmbientAtmosphereLayer must skip full-screen gradient overdraw on mobile');
assert.doesNotMatch(read('src/components/StudioCompanion.tsx'), /addEventListener\('touchmove'/, 'StudioCompanion must not run eye tracking during mobile scroll');
assert.match(read('src/components/UnifiedCardThumbnail.tsx'), /React\.memo\(/, 'UnifiedCardThumbnail must be memoized to skip re-renders on theme flip');
assert.match(read('src/components/LazyTemplateCard.tsx'), /React\.memo\(/, 'LazyTemplateCard must be memoized to skip re-renders on theme flip');
assert.match(read('src/components/Header.tsx'), /let maxScroll/, 'Header must cache scrollHeight outside scroll frames');

// 6. 60fps mode, liquid-glass opening animations (no glass), and FA-only icons
assert.match(css, /scroll-behavior:\s*auto;/, 'index.css must use auto scroll-behavior in 60fps mode');
assert.doesNotMatch(css, /scroll-behavior:\s*smooth;/, 'index.css must not enable smooth scrolling globally');
assert.match(css, /@keyframes lg-dialog-in/, 'index.css must define liquid-glass dialog opening animation');
assert.match(css, /@keyframes lg-menu-in/, 'index.css must define liquid-glass menu opening animation');
assert.match(css, /@keyframes lg-toast-in/, 'index.css must define liquid-glass toast opening animation');
assert.match(css, /@keyframes lg-sheet-in/, 'index.css must define liquid-glass sheet opening animation');
assert.doesNotMatch(read('src/components/SquareDuotoneIcon.tsx'), /boxicon/, 'SquareDuotoneIcon must route 100% through Font Awesome');

console.log('cards-glow-and-polish: all assertions passed');
