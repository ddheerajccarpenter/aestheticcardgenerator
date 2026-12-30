/**
 * Browser-native vector SVG generators for scannable ISO/IEC 18004 QR Codes (Byte mode, ECC-L, V1-V6)
 * and ISO/IEC 15417 Code-128B Barcodes. Zero external dependencies.
 */

import { sanitizeColor } from '../services/schemaValidator';

const MAX_BARCODE_CHARS = 80;
const MAX_QR_INPUT_CHARS = 512;

function escapeXml(unsafe: string): string {
  const safe = typeof unsafe === 'string' ? unsafe : '';
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeSvgFill(raw?: string): string {
  return escapeXml(sanitizeColor(raw || '#111417', '#111417'));
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. REAL QR CODE ENCODER (ISO/IEC 18004, Byte Mode, ECC Level L, Versions 1-6)
// ─────────────────────────────────────────────────────────────────────────────

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewordsPerBlock: number;
  ecCodewordsPerBlock: number;
  blocks: number;
  maxBytes: number;
  alignment: number[];
}

const QR_VERSIONS_L: QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewordsPerBlock: 19, ecCodewordsPerBlock: 7, blocks: 1, maxBytes: 17, alignment: [] },
  { version: 2, size: 25, dataCodewordsPerBlock: 34, ecCodewordsPerBlock: 10, blocks: 1, maxBytes: 32, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewordsPerBlock: 55, ecCodewordsPerBlock: 15, blocks: 1, maxBytes: 53, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewordsPerBlock: 80, ecCodewordsPerBlock: 20, blocks: 1, maxBytes: 78, alignment: [6, 26] },
  { version: 5, size: 37, dataCodewordsPerBlock: 108, ecCodewordsPerBlock: 26, blocks: 1, maxBytes: 106, alignment: [6, 30] },
  { version: 6, size: 41, dataCodewordsPerBlock: 68, ecCodewordsPerBlock: 18, blocks: 2, maxBytes: 134, alignment: [6, 34] },
];

// GF(256) log/exp tables with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

export function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(data.length + ecCount);
  rem.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = rem[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        rem[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return rem.slice(data.length);
}

// Format bits for ECC Level L (01) + mask (0..7), BCH(15,5) masked with 0x5412
function computeFormatBits(mask: number): number {
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function utf8Bytes(str: string): number[] {
  const safe = typeof str === 'string' ? str.slice(0, MAX_QR_INPUT_CHARS) : '';
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(safe));
  }
  const out: number[] = [];
  for (let i = 0; i < safe.length; i++) {
    out.push(safe.charCodeAt(i) & 0xff);
  }
  return out;
}

function buildDataCodewords(bytes: number[], spec: QrVersionSpec): Uint8Array {
  const totalData = spec.dataCodewordsPerBlock * spec.blocks;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, 8); // Char count indicator (8 bits for versions 1-9)
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalData);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let b = 0; b < 8; b++) cw = (cw << 1) | bits[i + b];
    codewords[idx++] = cw;
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (idx < totalData) {
    codewords[idx++] = pads[padIdx++ & 1];
  }
  return codewords;
}

function interleaveBlocks(data: Uint8Array, spec: QrVersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const start = b * spec.dataCodewordsPerBlock;
    const block = data.slice(start, start + spec.dataCodewordsPerBlock);
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEc(block, spec.ecCodewordsPerBlock));
  }
  const stream: number[] = [];
  for (let i = 0; i < spec.dataCodewordsPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) stream.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) stream.push(ecBlocks[b][i]);
  }
  return stream;
}

function applyMaskPredicate(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function placeFormatBits(matrix: boolean[][], size: number, mask: number): void {
  const bits = computeFormatBits(mask);
  const bitAt = (i: number) => ((bits >> i) & 1) === 1;
  // Around top-left finder
  for (let i = 0; i <= 5; i++) matrix[8][i] = bitAt(14 - i);
  matrix[8][7] = bitAt(8);
  matrix[8][8] = bitAt(7);
  matrix[7][8] = bitAt(6);
  for (let i = 9; i <= 14; i++) matrix[14 - i][8] = bitAt(14 - i);
  // Bottom-left and top-right
  for (let i = 0; i < 7; i++) matrix[size - 1 - i][8] = bitAt(14 - i);
  for (let i = 0; i < 8; i++) matrix[8][size - 8 + i] = bitAt(7 - i);
}

function penaltyScore(matrix: boolean[][], size: number): number {
  let score = 0;
  // Rule 1: runs of >= 5
  const scoreLine = (line: boolean[]) => {
    let run = 1;
    for (let i = 1; i < line.length; i++) {
      if (line[i] === line[i - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  };
  for (let r = 0; r < size; r++) scoreLine(matrix[r]);
  for (let c = 0; c < size; c++) {
    const col: boolean[] = [];
    for (let r = 0; r < size; r++) col.push(matrix[r][c]);
    scoreLine(col);
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = matrix[r][c];
      if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  // Rule 3: finder-like patterns
  const p1 = [true, false, true, true, true, false, true, false, false, false, false];
  const p2 = [false, false, false, false, true, false, true, true, true, false, true];
  const checkLinePat = (line: boolean[]) => {
    for (let i = 0; i <= line.length - 11; i++) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k++) {
        if (line[i + k] !== p1[k]) m1 = false;
        if (line[i + k] !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  };
  for (let r = 0; r < size; r++) checkLinePat(matrix[r]);
  for (let c = 0; c < size; c++) {
    const col: boolean[] = [];
    for (let r = 0; r < size; r++) col.push(matrix[r][c]);
    checkLinePat(col);
  }
  // Rule 4: dark module balance
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) if (matrix[r][c]) dark++;
  }
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function encodeQrMatrix(payload: string): boolean[][] {
  let bytes = utf8Bytes(payload);
  const spec = QR_VERSIONS_L.find((v) => bytes.length <= v.maxBytes) || QR_VERSIONS_L[QR_VERSIONS_L.length - 1];
  if (bytes.length > spec.maxBytes) {
    bytes = bytes.slice(0, spec.maxBytes);
  }
  const size = spec.size;
  const base: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFixed = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      base[r][c] = val;
      reserved[r][c] = true;
    }
  };

  const drawFinder = (sr: number, sc: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const isSep = r === -1 || r === 7 || c === -1 || c === 7;
        const isDark = !isSep && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(sr + r, sc + c, isDark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  for (const ar of spec.alignment) {
    for (const ac of spec.alignment) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFixed(ar + dr, ac + dc, isDark);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format info strips
  setFixed(4 * spec.version + 9, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) setFixed(8, i, false);
    if (!reserved[i][8]) setFixed(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][size - 1 - i]) setFixed(8, size - 1 - i, false);
    if (i < 7 && !reserved[size - 1 - i][8]) setFixed(size - 1 - i, 8, false);
  }

  // Place data + EC bits in zigzag order
  const stream = interleaveBlocks(buildDataCodewords(bytes, spec), spec);
  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = right - dc;
        if (reserved[r][c]) continue;
        const byte = stream[bitIdx >> 3] ?? 0;
        base[r][c] = ((byte >> (7 - (bitIdx & 7))) & 1) === 1;
        bitIdx++;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and choose lowest penalty
  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix: boolean[][] = base;
  for (let m = 0; m < 8; m++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) => (reserved[r][c] ? val : applyMaskPredicate(m, r, c) ? !val : val))
    );
    placeFormatBits(candidate, size, m);
    const s = penaltyScore(candidate, size);
    if (s < bestScore) {
      bestScore = s;
      bestMask = m;
      bestMatrix = candidate;
    }
  }
  placeFormatBits(bestMatrix, size, bestMask);
  return bestMatrix;
}

const MAX_SVG_CACHE_ENTRIES = 128;
const qrSvgCache = new Map<string, string>();
const barcodeSvgCache = new Map<string, string>();

function setBoundedCache(cache: Map<string, string>, key: string, value: string): string {
  if (cache.size >= MAX_SVG_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
  return value;
}

/**
 * Generates a scannable ISO/IEC 18004 QR code SVG data URL with a 4-module quiet zone.
 */
export function generateQrCodeSvg(
  payload: string = 'https://aestheticcardgenerator.pages.dev',
  options: { fill?: string; bg?: string; showLabel?: boolean } = {}
): string {
  const safePayload = typeof payload === 'string' ? payload : 'https://aestheticcardgenerator.pages.dev';
  const fill = safeSvgFill(options.fill);
  const bg = options.bg ? escapeXml(sanitizeColor(options.bg, '#ffffff')) : '#ffffff';
  const cacheKey = `${safePayload}\0${fill}\0${bg}\0${options.showLabel ? '1' : '0'}`;
  const cached = qrSvgCache.get(cacheKey);
  if (cached) return cached;
  const matrix = encodeQrMatrix(safePayload);
  const size = matrix.length;
  const quiet = 4;
  const vbW = size + quiet * 2;

  // Merge consecutive horizontal dark modules into one compact SVG path (~80-85% smaller than per-pixel <rect>s)
  const pathParts: string[] = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!matrix[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < size && matrix[r][c]) c++;
      pathParts.push(`M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`);
    }
  }

  const labelText = safePayload.length > 26 ? `${safePayload.slice(0, 25)}…` : safePayload;
  const labelSvg = options.showLabel
    ? `<text x="${vbW / 2}" y="${vbW + 1.8}" font-family="monospace" font-size="2.2" text-anchor="middle" fill="${fill}">${escapeXml(labelText)}</text>`
    : '';
  const vbH = options.showLabel ? vbW + 3.2 : vbW;

  return setBoundedCache(
    qrSvgCache,
    cacheKey,
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" shape-rendering="crispEdges"><rect width="${vbW}" height="${vbH}" fill="${bg}"/><path fill="${fill}" d="${pathParts.join('')}"/>${labelSvg}</svg>`
    )}`
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. REAL CODE-128B BARCODE ENCODER (ISO/IEC 15417)
// ─────────────────────────────────────────────────────────────────────────────

// Exact ISO/IEC 15417 module width strings (0..105 sum to 11 modules; 106 STOP sums to 13)
const CODE128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

export function encodeCode128BValues(payload: string): number[] {
  const safe = typeof payload === 'string' ? payload.slice(0, MAX_BARCODE_CHARS) : '';
  const values: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < safe.length; i++) {
    const code = safe.charCodeAt(i);
    // Code-128B supports printable ASCII 32..126; replace unsupported chars with '?' (31)
    const val = code >= 32 && code <= 126 ? code - 32 : 31;
    values.push(val);
    checksum += val * (i + 1);
  }
  values.push(checksum % 103);
  values.push(106); // Stop
  return values;
}

/**
 * Generates a scannable ISO/IEC 15417 Code-128B barcode SVG data URL.
 */
export function generateBarcodeSvg(
  payload: string = 'ACS-89420',
  options: { fill?: string; showLabel?: boolean } = {}
): string {
  const fill = safeSvgFill(options.fill);
  const rawPayload = typeof payload === 'string' && payload.length > 0 ? payload : 'ACS-89420';
  const safePayload = rawPayload.slice(0, MAX_BARCODE_CHARS);
  const showLabel = options.showLabel !== false;
  const cacheKey = `${safePayload}\0${fill}\0${showLabel ? '1' : '0'}`;
  const cached = barcodeSvgCache.get(cacheKey);
  if (cached) return cached;
  const values = encodeCode128BValues(safePayload);

  const quiet = 10;
  let currentX = quiet;
  const barPathParts: string[] = [];
  const barHeight = 44;

  for (const val of values) {
    const pattern = CODE128_PATTERNS[val];
    for (let i = 0; i < pattern.length; i++) {
      const barW = Number(pattern[i]);
      if (i % 2 === 0) {
        barPathParts.push(`M${currentX} 2h${barW}v${barHeight}h-${barW}z`);
      }
      currentX += barW;
    }
  }

  const totalWidth = currentX + quiet;
  const labelSvg = showLabel
    ? `<text x="${totalWidth / 2}" y="56" font-family="monospace" font-size="8" font-weight="bold" letter-spacing="1.5" text-anchor="middle" fill="${fill}">${escapeXml(safePayload)}</text>`
    : '';
  const totalHeight = showLabel ? 62 : 48;

  return setBoundedCache(
    barcodeSvgCache,
    cacheKey,
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" shape-rendering="crispEdges"><path fill="${fill}" d="${barPathParts.join('')}"/>${labelSvg}</svg>`
    )}`
  );
}
