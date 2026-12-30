import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { displayTitle, formatCount, getSafeInitials, pluralize } from '../src/utils/textDisplay';
import {
  getCanvasDocForBreakUi,
  getCreatorSeedForBreakUi,
  getCustomFontsForBreakUi,
  getMediaResultsForBreakUi,
  getPalettesForBreakUi,
  getSavedProjectsForBreakUi,
  getTemplatesForBreakUi,
} from '../src/dev/breakUiFixtures';
import { PRESET_TEMPLATES, PALETTE_PRESETS } from '../src/data/templates';

const SRC_DIR = path.resolve(process.cwd(), 'src');

test('formatCount, pluralize, and displayTitle handle extremes and missing values', () => {
  assert.equal(formatCount(1008), '1,008');
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(-12), '0');
  assert.equal(formatCount(Number.NaN), '0');
  assert.equal(formatCount(null), '0');
  assert.equal(formatCount(undefined), '0');

  assert.equal(pluralize(0, 'Template'), '0 Templates');
  assert.equal(pluralize(1, 'Template'), '1 Template');
  assert.equal(pluralize(2, 'Template'), '2 Templates');
  assert.equal(pluralize(1008, 'Template'), '1,008 Templates');
  assert.equal(pluralize(0, 'match', 'matches'), '0 matches');
  assert.equal(pluralize(1, 'match', 'matches'), '1 match');
  assert.equal(pluralize(3, 'match', 'matches'), '3 matches');

  assert.equal(displayTitle('   '), 'Untitled');
  assert.equal(displayTitle(null), 'Untitled');
  assert.equal(displayTitle('', 'Untitled card'), 'Untitled card');
  assert.equal(displayTitle('  Poster Specimen  '), 'Poster Specimen');
});

test('getSafeInitials handles suffixes, leading emoji, CJK, RTL, and blanks', () => {
  assert.equal(getSafeInitials(''), '?');
  assert.equal(getSafeInitials('   ', 'ID'), 'ID');
  assert.equal(getSafeInitials('A. B. Montgomery III'), 'AM');
  assert.equal(getSafeInitials('Jane Doe Jr.'), 'JD');
  assert.equal(getSafeInitials('Dr. Smith PhD'), 'DS');
  assert.equal(getSafeInitials('✨ Ada Lovelace'), 'AL');
  assert.equal(getSafeInitials('✨Ada'), 'A');
  assert.equal(getSafeInitials('🔥 🎨'), '?');
  assert.equal(getSafeInitials('陈小龙'), '陈');
  assert.equal(getSafeInitials('محمد علي'), 'مع');
  assert.equal(getSafeInitials('Nguyễn Thị Hoa'), 'NH');
});

test('breakUiFixtures provide isolated demo, worst, empty, one, and 1,000+ states cleanly', () => {
  assert.equal(getTemplatesForBreakUi(PRESET_TEMPLATES, 'demo', true).length, PRESET_TEMPLATES.length);
  assert.equal(getTemplatesForBreakUi(PRESET_TEMPLATES, 'empty', true).length, 0);
  assert.equal(getTemplatesForBreakUi(PRESET_TEMPLATES, 'one', true).length, 1);
  assert.ok(getTemplatesForBreakUi(PRESET_TEMPLATES, 'huge', true).length >= 1000);
  assert.ok(getTemplatesForBreakUi(PRESET_TEMPLATES, 'worst', true).some((t) => !t.title.trim()));

  assert.equal(getPalettesForBreakUi(PALETTE_PRESETS, 'empty', true).length, 0);
  assert.equal(getPalettesForBreakUi(PALETTE_PRESETS, 'one', true).length, 1);
  assert.ok(getPalettesForBreakUi(PALETTE_PRESETS, 'huge', true).length >= 100);

  assert.equal(getCustomFontsForBreakUi('empty').length, 0);
  assert.equal(getCustomFontsForBreakUi('one').length, 1);
  assert.ok(getCustomFontsForBreakUi('huge').length >= 120);

  assert.equal(getMediaResultsForBreakUi('empty').length, 0);
  assert.equal(getMediaResultsForBreakUi('one').length, 1);
  assert.ok(getMediaResultsForBreakUi('huge').length >= 1000);

  assert.equal(getSavedProjectsForBreakUi('empty').length, 0);
  assert.equal(getSavedProjectsForBreakUi('one').length, 1);
  assert.ok(getSavedProjectsForBreakUi('huge').length >= 120);

  assert.equal(getCanvasDocForBreakUi('demo'), null);
  assert.ok(getCanvasDocForBreakUi('worst')?.objects.length);
  assert.equal(getCreatorSeedForBreakUi('demo'), null);
  assert.ok(getCreatorSeedForBreakUi('worst')?.quote.includes('\n'));
});

test('Break-UI fixes remain in place across typography, views, and modals', () => {
  const indexCss = fs.readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8');
  assert.ok(indexCss.includes('font-weight: 400 800;'), 'Starborn font-face should declare weight range 400 800');
  assert.ok(indexCss.includes("'Murecho'"), '--font-heading should include Murecho fallback for extended Latin diacritics');

  const header = fs.readFileSync(path.join(SRC_DIR, 'components', 'Header.tsx'), 'utf8');
  assert.ok(header.includes('overflow-x-auto') && header.includes('<kbd dir="ltr"'), 'Header nav must scroll at high zoom and lock kbd LTR');

  const dock = fs.readFileSync(path.join(SRC_DIR, 'components', 'TemplateComparisonDock.tsx'), 'utf8');
  assert.ok(dock.includes('z-50') && dock.includes('displayTitle('), 'Comparison dock must sit above StudioCompanion and guard blank titles');

  const modal = fs.readFileSync(path.join(SRC_DIR, 'components', 'TemplateComparisonModal.tsx'), 'utf8');
  assert.ok(modal.includes('maxLength={5000}') && modal.includes('mt-auto'), 'Comparison modal aligns maxLength and aligns CTA baselines');

  const fontsModal = fs.readFileSync(path.join(SRC_DIR, 'components', 'MyFontsModal.tsx'), 'utf8');
  assert.ok(fontsModal.includes('maxLength={500}') && fontsModal.includes('pluralize('), 'MyFontsModal aligns maxLength and pluralizes counts');

  const mediaModal = fs.readFileSync(path.join(SRC_DIR, 'components', 'MediaImportModal.tsx'), 'utf8');
  assert.ok(mediaModal.includes('<FallbackImage') && mediaModal.includes('rtl:rotate-180'), 'MediaImportModal uses FallbackImage and flips arrows in RTL');

  const thumb = fs.readFileSync(path.join(SRC_DIR, 'components', 'UnifiedCardThumbnail.tsx'), 'utf8');
  assert.ok(thumb.includes('dir="ltr"') && thumb.includes('<FallbackImage'), 'UnifiedCardThumbnail isolates artwork LTR and uses FallbackImage');

  const home = fs.readFileSync(path.join(SRC_DIR, 'views', 'HomeView.tsx'), 'utf8');
  assert.ok(home.includes("maxHeight: '100%'") && home.includes('pluralize('), 'HomeView bounds hero card slots and formats counts');

  const templates = fs.readFileSync(path.join(SRC_DIR, 'views', 'TemplatesView.tsx'), 'utf8');
  assert.ok(templates.includes('displayTitle(template.title)') && templates.includes('formatCount('), 'TemplatesView guards blank titles and paginates/formats counts');

  const cardDetail = fs.readFileSync(path.join(SRC_DIR, 'views', 'CardDetailView.tsx'), 'utf8');
  assert.ok(cardDetail.includes('[overflow-wrap:anywhere]') && cardDetail.includes('rtl:rotate-180'), 'CardDetailView wraps unbroken titles and flips directional icons');

  const creator = fs.readFileSync(path.join(SRC_DIR, 'views', 'CreatorView.tsx'), 'utf8');
  assert.ok(creator.includes('<FallbackImage') && creator.includes('maxLength={500}'), 'CreatorView uses FallbackImage for ID portrait and aligns header tag maxLength');

  const canvas = fs.readFileSync(path.join(SRC_DIR, 'views', 'CanvasEditorView.tsx'), 'utf8');
  assert.ok(
    canvas.includes('maxLength={10000}') &&
      canvas.includes('pluralize(doc.objects.length') &&
      canvas.includes('TEMPLATES_PAGE_SIZE') &&
      canvas.includes('<FallbackImage'),
    'CanvasEditorView aligns text maxLength, paginates template library, pluralizes layer count, and renders FallbackImage'
  );
});
