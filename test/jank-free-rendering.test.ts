import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { generateBarcodeSvg, generateQrCodeSvg } from '../src/utils/qrBarcodeGenerator';

const root = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

test('QR and Code-128B SVG generators return identical memoized strings for repeated inputs', () => {
  const qr1 = generateQrCodeSvg('https://aestheticcardgenerator.pages.dev', { fill: '#111417' });
  const qr2 = generateQrCodeSvg('https://aestheticcardgenerator.pages.dev', { fill: '#111417' });
  const qrAlt = generateQrCodeSvg('https://aestheticcardgenerator.pages.dev', { fill: '#cc4223' });
  assert.equal(qr1, qr2);
  assert.notEqual(qr1, qrAlt);

  const bc1 = generateBarcodeSvg('ACG-001', { fill: '#111417', showLabel: true });
  const bc2 = generateBarcodeSvg('ACG-001', { fill: '#111417', showLabel: true });
  const bcAlt = generateBarcodeSvg('ACG-001', { fill: '#111417', showLabel: false });
  assert.equal(bc1, bc2);
  assert.notEqual(bc1, bcAlt);
});

test('Global CSS keeps shadows static, avoids idle preserve-3d on cards, and isolates masonry paints', () => {
  const css = read('src/index.css');
  assert.doesNotMatch(css, /\.card-tilt-surface\s*\{[^}]*transform-style:\s*preserve-3d/, 'card-tilt-surface must stay flat at rest');
  assert.doesNotMatch(css, /\.card-tilt-surface:hover\s*\{[^}]*will-change:\s*transform/, 'card-tilt-surface must not toggle will-change on hover');
  assert.doesNotMatch(css, /\.card-glow-frame\s*\{[^}]*box-shadow\s+\d+ms/, 'card-glow-frame must not animate box-shadow');
  assert.doesNotMatch(css, /\.nav-pill-glider\s*\{[^}]*will-change:\s*transform,\s*width/, 'nav-pill-glider must animate transform only');
  assert.match(css, /\.template-ambient-card\s*\{[^}]*contain:\s*layout style paint/, 'masonry cards must isolate paint');
});

test('Hot interactive paths coalesce rAF, avoid layout thrashing, and respect motion pause globally', () => {
  const header = read('src/components/Header.tsx');
  assert.ok(header.includes('navGliderRef'), 'Header glider must update via ref without re-rendering Header');
  assert.ok(!header.includes('performance.now() - lastTs < 1000 / 60'), 'Header scroll bar must align to vsync with no trailing-edge drop');

  const companion = read('src/components/StudioCompanion.tsx');
  assert.ok(companion.includes('eyeLayerRef'), 'StudioCompanion eye tracking must update DOM ref without React re-renders');
  assert.ok(companion.includes('ResizeObserver(measureHeight)'), 'StudioCompanion must cache scrollHeight outside scroll frames');
  assert.ok(companion.includes('dragRafRef'), 'StudioCompanion drag must coalesce pointermove with rAF');

  const canvas = read('src/views/CanvasEditorView.tsx');
  assert.ok(canvas.includes('flushPointerMove') && canvas.includes('latestMove'), 'CanvasEditorView must coalesce pointermove instead of cancelling in-flight rAF');
  assert.ok(canvas.includes("window.addEventListener('pointermove', handlePointerMove, { passive: true })"), 'Canvas pointermove listener must be passive');
  assert.ok(canvas.includes('sortedObjects = useMemo'), 'CanvasEditorView must memoize sorted layer order');

  const home = read('src/views/HomeView.tsx');
  assert.ok(home.includes('const HomeGalleryGrid = React.memo'), 'HomeView gallery grid must be memoized');
  assert.ok(home.includes('catGliderRef'), 'HomeView category glider must update via ref');

  const lazy = read('src/components/LazyTemplateCard.tsx');
  assert.ok(lazy.includes('flushPendingReveals'), 'LazyTemplateCard must batch reveals in rAF');

  const three = read('src/engines/threeCardStage.ts');
  assert.ok(three.includes('isInViewport') && three.includes('isTabVisible'), 'Three.js stage must separate viewport and tab visibility');

  const app = read('src/App.tsx');
  assert.ok(app.includes("root?.dataset?.motionPaused === 'true'"), 'App theme switch must respect paused motion toggle');
  assert.ok(app.includes('deviceMem <= 4') && app.includes('pixelLoad > 4_500_000'), 'App theme switch must skip heavy clip-path transition on constrained or high-pixel surfaces');

  const cat = read('src/views/CategoryView.tsx');
  assert.ok(cat.includes('gpu-gallery-item'), 'CategoryView must apply content-visibility culling to offscreen cards');
});
