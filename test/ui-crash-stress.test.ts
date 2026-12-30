import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  isPrototypePolluted,
  sanitizeAndValidateCanvasDocument,
  sanitizeCanvasObject,
  sanitizeUrl,
} from '../src/services/schemaValidator';
import { generateBarcodeSvg, generateQrCodeSvg, encodeCode128BValues } from '../src/utils/qrBarcodeGenerator';
import { dataUrlToBlob } from '../src/services/imageSecurity';
import {
  normalizeTemplateDimensions,
  autoAlignLayersInGrid,
} from '../src/engines/canvasGridAndDimensionEngine';
import { getDocumentColors, replaceDocumentColor } from '../src/utils/documentColors';
import { normalizeAmbientColor } from '../src/engines/ambientAtmosphere';
import { getDarkerColor } from '../src/engines/ambientStageEngine';
import { exportPureCardUltraHD } from '../src/engines/ultraHdExportEngine';
import { UnifiedCardThumbnail } from '../src/components/UnifiedCardThumbnail';
import { CardDetailView } from '../src/views/CardDetailView';
import { CreatorView } from '../src/views/CreatorView';
import { CanvasEditorView } from '../src/views/CanvasEditorView';
import { BingoView } from '../src/views/BingoView';
import { TemplateComparisonModal } from '../src/components/TemplateComparisonModal';
import { BlogDetailView } from '../src/views/BlogView';
import { BLOG_POSTS } from '../src/data/blog';
import { templateToCanvasDoc } from '../src/utils/canvasBuilder';

test('Deeply nested objects do not stack-overflow isPrototypePolluted', () => {
  const root: Record<string, unknown> = {};
  let cur = root;
  for (let i = 0; i < 15000; i++) {
    const next: Record<string, unknown> = {};
    cur.a = next;
    cur = next;
  }
  assert.equal(isPrototypePolluted(root), false);
  cur.constructor = { polluted: true };
  assert.equal(isPrototypePolluted(root), true);
});

test('sanitizeUrl rejects protocol-relative URLs and sanitizeCanvasObject allowlists shapes', () => {
  assert.equal(sanitizeUrl('//evil.example/a.png', ''), '');
  assert.equal(sanitizeUrl('/assets/local.png', ''), '/assets/local.png');

  const shape = sanitizeCanvasObject({
    id: 'bad-shape',
    type: 'shape',
    shape: 'arbitrary<script>',
    payload: 'A'.repeat(1000),
    x: NaN,
    y: Infinity,
    width: -50,
    height: 999999,
  });
  assert.ok(shape && shape.type === 'shape');
  assert.equal(shape.shape, 'rect');
  assert.equal(shape.payload?.length, 256);
  assert.equal(shape.x, 0);
  assert.equal(shape.y, 0);
  assert.equal(shape.width, 1);
  assert.equal(shape.height, 16384);

  assert.equal(sanitizeCanvasObject({ id: 'bad-img', type: 'image', src: undefined }), null);
  const badText = sanitizeCanvasObject({ id: 'bad-text', type: 'text', text: { nested: true } });
  assert.ok(badText && badText.type === 'text');
  assert.equal(badText.text, '');
});

test('QR and Barcode generators handle null/non-string and cap bloat payloads', () => {
  assert.ok(generateBarcodeSvg(null as unknown as string).startsWith('data:image/svg+xml'));
  assert.ok(generateBarcodeSvg(123 as unknown as string).startsWith('data:image/svg+xml'));
  assert.ok(generateQrCodeSvg(null as unknown as string).startsWith('data:image/svg+xml'));
  assert.ok(generateQrCodeSvg(123 as unknown as string).startsWith('data:image/svg+xml'));

  const hugeBarcode = generateBarcodeSvg('A'.repeat(10000));
  assert.ok(hugeBarcode.length < 20000, `Expected capped barcode SVG, got ${hugeBarcode.length} bytes`);
  assert.equal(encodeCode128BValues('A'.repeat(500)).length, 80 + 3);
  assert.ok(generateQrCodeSvg('👩‍🏽‍💻🦊 Đặng Thị Ngọc Hân').startsWith('data:image/svg+xml'));
});

test('dataUrlToBlob, documentColors, and ambient color helpers handle malformed values without throwing', () => {
  assert.equal(dataUrlToBlob(null as unknown as string).size, 0);
  assert.deepEqual(getDocumentColors({ background: null, objects: [{ type: 'text', color: null }] } as any), []);
  const replaced = replaceDocumentColor(
    { background: '#ffffff', objects: [{ type: 'text', color: null }] } as any,
    '#ffffff',
    '#000000'
  );
  assert.equal(replaced.background, '#000000');

  assert.equal(normalizeAmbientColor('#12', 'dark'), '#c69d78');
  assert.match(getDarkerColor('rgb(999,999,999)', 'dark'), /^#[0-9a-f]{6}$/);
});

test('Canvas geometry helpers never emit NaN or Infinity', () => {
  const normalized = normalizeTemplateDimensions(
    [{ x: NaN, y: 0, width: 100, height: 100, fontSize: NaN }],
    1000,
    1000,
    500,
    500
  );
  for (const k of ['x', 'y', 'width', 'height'] as const) {
    assert.ok(Number.isFinite(normalized[0][k]), `Expected finite ${k}, got ${normalized[0][k]}`);
  }
  assert.equal(normalized[0].fontSize, undefined);

  const aligned = autoAlignLayersInGrid(
    [{ x: NaN, y: Infinity, width: 100, height: 100, rotation: NaN }],
    960,
    600
  );
  assert.ok(Number.isFinite(aligned[0].x));
  assert.ok(Number.isFinite(aligned[0].y));
  assert.equal(aligned[0].rotation, 0);
});

test('exportPureCardUltraHD rejects zero/NaN logical dimensions cleanly', async () => {
  await assert.rejects(() => exportPureCardUltraHD(0, 600, '4K', 'image/png', () => {}));
  await assert.rejects(() => exportPureCardUltraHD(NaN, 600, '4K', 'image/png', () => {}));
});

test('Components survive null theme, null quote, zero canvas dimensions, and evil storage', () => {
  const nullThemeTemplate: any = {
    id: 'null-theme',
    title: 'Aleksandra Wiśniewska-Kowalczyk',
    quote: null,
    author: null,
    tag: null,
    badge: null,
    category: 'quote',
    categoryLabel: null,
    theme: null,
    font: 'editorial',
    fontSize: 24,
    align: 'left',
    padding: 32,
    borderRadius: 12,
    showGrain: false,
    showBorder: false,
    showIcon: false,
    iconName: 'sparkles',
  };

  for (const node of [
    React.createElement(UnifiedCardThumbnail, { template: nullThemeTemplate }),
    React.createElement(CardDetailView, { template: nullThemeTemplate }),
    React.createElement(CreatorView, { initialTemplate: nullThemeTemplate }),
    React.createElement(BingoView, { theme: 'dark' }),
    React.createElement(TemplateComparisonModal, { isOpen: true, onClose: () => {}, templates: [nullThemeTemplate], onOpenTemplate: () => {} }),
    React.createElement(BlogDetailView, { blog: { ...BLOG_POSTS[0], author: null as any, sections: [] } }),
  ]) {
    const html = renderToString(node);
    assert.ok(!html.includes('NaN') && !html.includes('Infinity'));
  }

  const badDocTemplate = templateToCanvasDoc({
    ...nullThemeTemplate,
    canvasDoc: { id: 'd', title: 'd', canvasWidth: 960, canvasHeight: 600, background: '#fff', objects: [null, undefined, { id: 'o1', type: 'text', text: 'ok' }] },
  });
  assert.equal(badDocTemplate.objects.length, 1);

  const zeroDimTemplate: any = {
    ...nullThemeTemplate,
    theme: { id: 't', name: 't', bg: '#fff', ink: '#000', category: 'minimal' },
    canvasDoc: {
      id: 'z',
      title: 'Zero',
      canvasWidth: 0,
      canvasHeight: 0,
      background: '#fff',
      objects: [{ id: 'i1', type: 'image', name: 'bad', x: 0, y: 0, width: 10, height: 10, rotation: 0, locked: false, visible: true, zIndex: 1, src: undefined, objectFit: 'cover', opacity: 1, borderRadius: 0 }],
    },
  };
  const zeroHtml = renderToString(React.createElement(UnifiedCardThumbnail, { template: zeroDimTemplate }));
  assert.ok(!zeroHtml.includes('NaN') && !zeroHtml.includes('Infinity'));

  // Simulate CanvasEditorView with 500 capped barcode layers — output must stay well under the old 14.2MB bloat
  const prevWin = (globalThis as any).window;
  const prevLS = (globalThis as any).localStorage;
  const stressDoc = sanitizeAndValidateCanvasDocument({
    id: 'stress',
    title: '500 Barcodes',
    canvasWidth: 1200,
    canvasHeight: 630,
    background: '#191715',
    objects: Array.from({ length: 500 }, (_, i) => ({
      id: `b${i}`,
      type: 'shape',
      name: `B${i}`,
      shape: 'barcode',
      x: i,
      y: i,
      width: 100,
      height: 40,
      payload: 'X'.repeat(500),
      visible: true,
      locked: false,
      zIndex: i,
      opacity: 1,
      fill: '#000000',
      stroke: 'transparent',
      strokeWidth: 0,
      borderRadius: 0,
    })),
  });
  assert.ok(stressDoc);
  (globalThis as any).window = {
    location: { search: '', pathname: '/canvas', href: 'http://127.0.0.1:4321/canvas' },
    innerWidth: 320,
    innerHeight: 640,
    localStorage: {
      getItem: (k: string) =>
        k === 'aesthetic_canvas_editor_draft_v2'
          ? JSON.stringify(stressDoc)
          : k === 'aesthetic_recycled_clips'
            ? JSON.stringify([
                { id: 'c1', type: 'image', name: null, x: 'bad', width: NaN, height: NaN, zIndex: null },
                { id: 'c2', type: 'text', name: 'Boom', text: { nested: true }, x: 0, y: 0, width: 100, height: 100, zIndex: 1 },
              ])
            : null,
      setItem: () => {},
      removeItem: () => {},
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as any).localStorage = (globalThis as any).window.localStorage;
  try {
    const canvasHtml = renderToString(React.createElement(CanvasEditorView, { theme: 'dark' }));
    assert.ok(!canvasHtml.includes('NaN') && !canvasHtml.includes('Infinity'));
    assert.ok(canvasHtml.length < 3_500_000, `Expected reduced barcode HTML bloat, got ${canvasHtml.length}`);
  } finally {
    (globalThis as any).window = prevWin;
    if (prevLS === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevLS;
  }
});
