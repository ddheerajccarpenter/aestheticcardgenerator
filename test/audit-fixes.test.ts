import assert from 'node:assert/strict';
import {
  rsComputeEc,
  encodeQrMatrix,
  generateQrCodeSvg,
  encodeCode128BValues,
  generateBarcodeSvg,
} from '../src/utils/qrBarcodeGenerator';
import {
  dataUrlToBlob,
  validateImageMagicBytes,
  sanitizeSvgMarkup,
} from '../src/services/imageSecurity';
import {
  sanitizeUrl,
  sanitizeColor,
  sanitizeAndValidateCardState,
  sanitizeAndValidateCanvasDocument,
} from '../src/services/schemaValidator';
import {
  computeMagneticGridSnap,
  normalizeTemplateDimensions,
} from '../src/engines/canvasGridAndDimensionEngine';
import { getAmbientState, setAmbientEnabled } from '../src/engines/ambientAtmosphere';
import { templateToCanvasDoc } from '../src/utils/canvasBuilder';
import type { CardTemplate } from '../src/types/card';

// Independent GF(256) multiplier (poly 0x11d) to verify Reed-Solomon syndromes === 0
function gfMulTest(a: number, b: number): number {
  let res = 0;
  let x = a;
  let y = b;
  while (y > 0) {
    if (y & 1) res ^= x;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
    y >>= 1;
  }
  return res;
}

function gfPowAlpha(exp: number): number {
  let v = 1;
  for (let i = 0; i < exp; i++) {
    v = gfMulTest(v, 2);
  }
  return v;
}

function testQrAndBarcode() {
  // 1. RS syndrome === 0 for all generator roots
  const data = new Uint8Array([0x40, 0xd2, 0x75, 0x47, 0x76, 0x17, 0x32, 0x06, 0x27, 0x26, 0x96, 0xc6, 0xc6, 0x96, 0x70, 0xec, 0x11, 0xec, 0x11]);
  const ecCount = 7;
  const ec = rsComputeEc(data, ecCount);
  assert.equal(ec.length, ecCount, 'QR v1-L EC count must be 7');
  const full = new Uint8Array([...data, ...ec]);
  for (let rootExp = 0; rootExp < ecCount; rootExp++) {
    const alpha = gfPowAlpha(rootExp);
    let syndrome = 0;
    for (const byte of full) {
      syndrome = gfMulTest(syndrome, alpha) ^ byte;
    }
    assert.equal(syndrome, 0, `RS syndrome must be 0 for alpha^${rootExp}`);
  }

  // 2. QR matrix dimensions v1..v6, finder corners, dark module, over-limit safety
  const cases: Array<[number, number]> = [
    [10, 21],
    [25, 25],
    [45, 29],
    [70, 33],
    [100, 37],
    [130, 41],
    [200, 41], // truncated cleanly to maxBytes (134)
  ];
  for (const [len, expectedSize] of cases) {
    const m = encodeQrMatrix('A'.repeat(len));
    assert.equal(m.length, expectedSize, `QR matrix for ${len} bytes should be ${expectedSize}x${expectedSize}`);
    assert.equal(m[0].length, expectedSize);
    // Top-left finder core
    assert.equal(m[0][0], true);
    assert.equal(m[1][1], false);
    assert.equal(m[3][3], true);
    assert.equal(m[6][6], true);
    // Dark module (4*v + 9, 8)
    const v = (expectedSize - 17) / 4;
    assert.equal(m[4 * v + 9][8], true, `Dark module missing for v${v}`);
  }
  const qrSvg = decodeURIComponent(
    generateQrCodeSvg('<script>x</script>', { fill: 'red" onload="alert(1)', bg: 'url(evil)' })
  );
  assert.ok(!qrSvg.includes('onload='), 'QR fill must sanitize/escape attributes');
  assert.ok(!qrSvg.includes('<script>'), 'QR label/payload must escape XML');
  assert.ok(!qrSvg.includes('url(evil)'), 'QR bg must sanitize colors');

  // Verify run-length merged SVG <path> reconstructs the exact pixel-for-pixel QR matrix
  const qrPayload = 'https://aestheticcardgenerator.pages.dev';
  const expectedMatrix = encodeQrMatrix(qrPayload);
  const qrPathSvg = decodeURIComponent(generateQrCodeSvg(qrPayload));
  const pathMatch = qrPathSvg.match(/<path fill="[^"]+" d="([^"]+)"\/>/);
  assert.ok(pathMatch, 'QR SVG must contain merged <path>');
  const sz = expectedMatrix.length;
  const reconstructed: boolean[][] = Array.from({ length: sz }, () => Array(sz).fill(false));
  const quiet = 4;
  for (const m of pathMatch[1].matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const x = Number(m[1]) - quiet;
    const y = Number(m[2]) - quiet;
    const w = Number(m[3]);
    for (let dx = 0; dx < w; dx++) reconstructed[y][x + dx] = true;
  }
  assert.deepEqual(reconstructed, expectedMatrix, 'Merged QR <path> must match encodeQrMatrix pixel-for-pixel');

  // 3. Code-128B values, checksum, stop code, distinctness ('A' !== 'Q')
  const valsA = encodeCode128BValues('A');
  const valsQ = encodeCode128BValues('Q');
  assert.equal(valsA[0], 104, 'Code-128B must begin with Start B (104)');
  assert.equal(valsA[valsA.length - 1], 106, 'Code-128B must end with Stop (106)');
  assert.notDeepEqual(valsA, valsQ, 'Code-128B must encode A and Q differently');
  const expectedChecksum = (104 + ('A'.charCodeAt(0) - 32) * 1) % 103;
  assert.equal(valsA[valsA.length - 2], expectedChecksum, 'Code-128B mod-103 checksum mismatch');

  const barSvg = decodeURIComponent(generateBarcodeSvg('A', { fill: 'black" onclick="x' }));
  assert.ok(!barSvg.includes('onclick='), 'Barcode fill must sanitize/escape attributes');
  // ViewBox width for 1 char = 10 (quiet) + 11*3 (Start, 'A', Checksum) + 13 (Stop) + 10 (quiet) = 66
  assert.ok(barSvg.includes('viewBox="0 0 66 '), `Expected Code-128B width 66 for 'A', got: ${barSvg.slice(0, 120)}`);
}

function testImageSecurity() {
  // Comment-prefixed SVG (>32 bytes before <svg>)
  const svgWithComment = '<!-- license: MIT 2026 example header comment --><svg xmlns="http://www.w3.org/2000/svg"></svg>';
  const svgBytes = new TextEncoder().encode(svgWithComment).buffer;
  assert.deepEqual(validateImageMagicBytes(svgBytes), { valid: true, detectedMime: 'image/svg+xml' });

  // MP4 disguised as AVIF rejected; real AVIF accepted
  const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
  assert.equal(validateImageMagicBytes(mp4.buffer).valid, false, 'MP4 ftypisom must be rejected');
  const avif = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0]);
  assert.deepEqual(validateImageMagicBytes(avif.buffer), { valid: true, detectedMime: 'image/avif' });

  // Nested and active SVG XSS stripped
  const evilSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg">',
    '<scr<script></script>ipt>alert(1)</script>',
    '<style>@import url(https://evil.test/x.css);</style>',
    '<animate href="javascript:alert(1)" />',
    '<foreignObject><div>hi</div></foreignObject>',
    '<iframe src="https://evil.test"></iframe>',
    '<feImage href="https://evil.test/x.png" />',
    '<rect width="10" height="10" onclick="alert(1)" />',
    '</svg>',
  ].join('');
  const clean = sanitizeSvgMarkup(evilSvg);
  for (const forbidden of ['<script', '@import', 'javascript:', 'foreignObject', '<iframe', 'feImage', 'onclick=']) {
    assert.ok(!clean.toLowerCase().includes(forbidden.toLowerCase()), `SVG sanitizer leaked ${forbidden}: ${clean}`);
  }
  assert.ok(clean.includes('<rect width="10" height="10"'), 'SVG sanitizer must keep safe shapes');

  // Malformed dataUrlToBlob must not throw
  const badBase64 = dataUrlToBlob('data:image/png;base64,%%%not-base64%%%');
  assert.ok(badBase64 instanceof Blob && badBase64.size === 0);
  const badUri = dataUrlToBlob('data:image/svg+xml;utf8,%E0%A4%A');
  assert.ok(badUri instanceof Blob && badUri.size === 0);
}

function testSchemaValidator() {
  const card = sanitizeAndValidateCardState({
    docTitle: '<script>alert(1)</script>Editorial Notes',
    quote: 'Love < Hope > Peace',
    fontChoice: 'Custom_Inter; background:url(x){}',
  });
  assert.ok(card, 'CardState must validate');
  assert.equal(card.docTitle, 'alert(1)Editorial Notes');
  assert.equal(card.quote, 'Love < Hope > Peace', 'Plain angle brackets in prose must survive');
  assert.ok(!card.fontChoice.includes(';') && !card.fontChoice.includes('{') && !card.fontChoice.includes('('));

  assert.equal(sanitizeUrl('data:image/svg+xml;base64,PHN2Zz4='), '', 'Base64 SVG data URL must be rejected');
  assert.equal(sanitizeColor('rgb(---)', '#191715'), '#191715', 'Malformed rgb() must fall back');
  assert.equal(sanitizeColor('hsl(nope)', '#191715'), '#191715', 'Malformed hsl() must fall back');

  const doc = sanitizeAndValidateCanvasDocument({
    id: 'test-doc',
    title: 'Test',
    canvasWidth: 800,
    canvasHeight: 600,
    background: '#ffffff',
    objects: [
      {
        id: 'img-1',
        name: 'Photo',
        type: 'image',
        src: 'data:image/png;base64,AAAA',
        filteredSrc: 'javascript:alert(1)',
        filterPreset: 'evil-filter',
        clipMask: 'evil-mask',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        opacity: 1,
        objectFit: 'cover',
        borderRadius: 0,
        zIndex: 1,
        locked: false,
        visible: true,
      },
      {
        id: 'txt-1',
        name: 'Title',
        type: 'text',
        text: 'Hello',
        x: 0,
        y: 0,
        width: 100,
        height: 40,
        rotation: 0,
        opacity: 1,
        fontFamily: 'Inter; background:url(x){}',
        fontSize: 24,
        fontWeight: '400',
        lineHeight: 1.2,
        letterSpacing: 0,
        align: 'left',
        color: '#111111',
        zIndex: 2,
        locked: false,
        visible: true,
      },
    ],
  });
  assert.ok(doc && doc.objects.length === 2);
  const img = doc.objects[0];
  assert.equal(img.type, 'image');
  if (img.type === 'image') {
    assert.equal(img.filteredSrc, undefined, 'Bad filteredSrc must be stripped');
    assert.equal(img.filterPreset, undefined, 'Unknown filterPreset must be stripped');
    assert.equal(img.clipMask, undefined, 'Unknown clipMask must be stripped');
  }
  const txt = doc.objects[1];
  assert.equal(txt.type, 'text');
  if (txt.type === 'text') {
    assert.ok(!txt.fontFamily.includes(';') && !txt.fontFamily.includes('{') && !txt.fontFamily.includes('('), 'Text fontFamily must strip CSS chars');
  }
}

function testGridAndAtmosphereAndBuilder() {
  const sample = [{ x: 10, y: 20, width: 100, height: 50, fontSize: 16 }];
  const zeroRes = normalizeTemplateDimensions(sample, 0, 0, 800, 600);
  assert.equal(zeroRes[0].width, 100, 'Zero source dims must not produce NaN');
  const nanRes = normalizeTemplateDimensions(sample, 800, 600, Number.NaN, 600);
  assert.equal(nanRes[0].height, 50, 'NaN target dims must not corrupt objects');

  const snap = computeMagneticGridSnap(
    { x: 48, y: 50, width: 100, height: 100 },
    [
      { id: 'a', x: 50, y: 0, width: 10, height: 10 },
      { id: 'b', x: 52, y: 0, width: 10, height: 10 },
    ],
    400,
    400,
    6
  );
  assert.equal(snap.snappedX, 50, 'Must snap to closest X target (50 over 52)');
  assert.equal(snap.guides.filter((g) => g.axis === 'x').length, 1, 'At most one guide per axis');

  // Safe in Node without window/localStorage
  setAmbientEnabled(false);
  assert.equal(getAmbientState().enabled, false);
  setAmbientEnabled(true);

  const mockTemplate: CardTemplate = {
    id: 'mock-quote',
    title: 'Mock Quote',
    category: 'quote',
    categoryLabel: 'Quote',
    tag: 'NOTES',
    quote: 'Quiet work lasts.',
    author: '   ',
    badge: 'LIMITED ARCHIVAL EDITION 2026',
    theme: {
      id: 'warm',
      name: 'Warm',
      bg: '#f5eee3',
      ink: '#191715',
      surface: 'paper',
      category: 'minimal',
    },
    aspectRatio: '4:5',
  };
  const built = templateToCanvasDoc(mockTemplate);
  const authorLayer = built.objects.find((o) => o.name === 'Author Citation');
  assert.equal(authorLayer, undefined, 'Blank author must omit Author Citation layer');
  const badgeBox = built.objects.find((o) => o.name === 'Badge Box');
  assert.ok(badgeBox && badgeBox.width > 110, `Long badge must widen Badge Box beyond 110px (got ${badgeBox?.width})`);
}

testQrAndBarcode();
testImageSecurity();
testSchemaValidator();
testGridAndAtmosphereAndBuilder();
console.log('PASS: audit-fixes regression suite');
