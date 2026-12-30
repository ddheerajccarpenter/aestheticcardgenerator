// src/engines/brandedExportAndThreePng.ts
import type { StoredCustomFont } from '../services/customFontManager';

export type ExportFormat = 'png' | 'webp' | 'svg' | '3d-png';
export type ExportTier = '4K' | '8K' | '12K' | '16K';

const fontDataUrlCache = new Map<string, string>();
const MAX_FONT_CACHE_ENTRIES = 40;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchFontAsDataUri(url: string): Promise<string | null> {
  if (url.startsWith('data:')) return url;
  const cached = fontDataUrlCache.get(url);
  if (cached) return cached;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > 10 * 1024 * 1024) return null;
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim();
    const ext = url.split('?')[0].split('.').pop()?.toLowerCase();
    const mime =
      contentType ||
      (ext === 'woff2' ? 'font/woff2' : ext === 'woff' ? 'font/woff' : ext === 'otf' ? 'font/otf' : 'font/ttf');
    const dataUri = `data:${mime};base64,${arrayBufferToBase64(buffer)}`;
    if (fontDataUrlCache.size >= MAX_FONT_CACHE_ENTRIES) {
      const oldest = fontDataUrlCache.keys().next().value;
      if (oldest) fontDataUrlCache.delete(oldest);
    }
    fontDataUrlCache.set(url, dataUri);
    return dataUri;
  } catch {
    return null;
  }
}

function normalizeFontFamilyName(raw: string): string {
  return raw.replace(/['"]/g, '').trim().toLowerCase();
}

function extractCssFamilyName(cssText: string): string {
  const m = cssText.match(/font-family:\s*([^;]+)/i);
  return m ? normalizeFontFamilyName(m[1]) : '';
}

function unicodeRangeNeeded(cssText: string, docCodePoints: number[]): boolean {
  const match = cssText.match(/unicode-range:\s*([^;]+)/i);
  if (!match || docCodePoints.length === 0) return true;
  const tokens = match[1].split(',').map((t) => t.trim().toUpperCase());
  for (const token of tokens) {
    if (!token.startsWith('U+')) continue;
    const raw = token.slice(2);
    let start = 0;
    let end = 0;
    if (raw.includes('?')) {
      start = parseInt(raw.replace(/\?/g, '0'), 16);
      end = parseInt(raw.replace(/\?/g, 'F'), 16);
    } else if (raw.includes('-')) {
      const [a, b] = raw.split('-');
      start = parseInt(a, 16);
      end = parseInt(b, 16);
    } else {
      start = parseInt(raw, 16);
      end = start;
    }
    if (start <= 0x7f && end >= 0x20) return true;
    for (const cp of docCodePoints) {
      if (cp >= start && cp <= end) return true;
    }
  }
  return false;
}

async function inlineCssFontUrls(cssText: string, baseHref?: string): Promise<string> {
  const matches = Array.from(cssText.matchAll(/url\((['"]?)([^)'"]+)\1\)/g));
  let output = cssText;
  const replacements = await Promise.all(
    matches.map(async (match) => {
      const rawUrl = match[2];
      if (!rawUrl || rawUrl.startsWith('data:')) return null;
      let resolvedUrl = rawUrl;
      try {
        resolvedUrl = new URL(rawUrl, baseHref || window.location.href).href;
      } catch {
        return null;
      }
      const dataUri = await fetchFontAsDataUri(resolvedUrl);
      return dataUri ? { raw: match[0], dataUri } : null;
    })
  );
  for (const item of replacements) {
    if (item) {
      output = output.replace(item.raw, `url("${item.dataUri}")`);
    }
  }
  return output;
}

/**
 * Safely collects @font-face CSS from accessible stylesheets + IndexedDB custom fonts
 * without failing when third-party CDN stylesheets restrict CSSOM access or offline mode blocks fetches.
 */
export async function buildSafeFontEmbedCSS(
  customFonts: StoredCustomFont[] = [],
  preferredFamilies?: Iterable<string>,
  docText?: string
): Promise<string> {
  if (typeof document === 'undefined') return '';
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const familyFilter = preferredFamilies
    ? new Set(
        Array.from(preferredFamilies)
          .flatMap((entry) => entry.split(','))
          .map(normalizeFontFamilyName)
          .filter(Boolean)
      )
    : null;

  const docCodePoints = docText
    ? Array.from(new Set(Array.from(docText).map((ch) => ch.codePointAt(0) || 0)))
    : [];

  const matchedBlocks: Array<{ css: string; baseHref?: string }> = [];

  for (const sheet of Array.from(document.styleSheets)) {
    const baseHref = sheet.href || undefined;
    try {
      const rules = Array.from(sheet.cssRules || []);
      for (const rule of rules) {
        if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
        const family = extractCssFamilyName(rule.cssText);
        if (familyFilter && family && !familyFilter.has(family) && family !== 'starborn') continue;
        if (!unicodeRangeNeeded(rule.cssText, docCodePoints)) continue;
        matchedBlocks.push({ css: rule.cssText, baseHref });
      }
    } catch {
      if (baseHref && baseHref.startsWith('https://fonts.googleapis.com')) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          const resp = await fetch(baseHref, { signal: controller.signal });
          clearTimeout(timer);
          if (resp.ok) {
            const css = await resp.text();
            const blocks = css.match(/@font-face\s*\{[^}]+\}/g) || [];
            for (const block of blocks) {
              const family = extractCssFamilyName(block);
              if (familyFilter && family && !familyFilter.has(family)) continue;
              if (!unicodeRangeNeeded(block, docCodePoints)) continue;
              matchedBlocks.push({ css: block, baseHref });
            }
          }
        } catch {
          // Skip external stylesheet if offline or blocked
        }
      }
    }
  }

  const fontFaceBlocks = await Promise.all(
    matchedBlocks.map((item) => inlineCssFontUrls(item.css, item.baseHref))
  );

  for (const font of customFonts) {
    const family = normalizeFontFamilyName(font.familyName);
    if (familyFilter && !familyFilter.has(family)) continue;
    const ext = font.fileName.split('.').pop()?.toLowerCase();
    const mime =
      ext === 'woff2' ? 'font/woff2' : ext === 'woff' ? 'font/woff' : ext === 'otf' ? 'font/otf' : 'font/ttf';
    const dataUri = `data:${mime};base64,${arrayBufferToBase64(font.buffer)}`;
    const safeFamily = font.familyName.replace(/['"\\;\r\n]/g, '');
    fontFaceBlocks.push(
      `@font-face { font-family: '${safeFamily}'; src: url("${dataUri}"); font-style: normal; }`
    );
  }

  return fontFaceBlocks.join('\n');
}

/**
 * MANDATORY FILENAME RULE (Part VI & Part IX.1):
 * Always names downloaded files after the website: "aestheticcardgenerator.com.png"
 * (or with optional tier suffix if requested, never random template slugs).
 */
export function getBrandedExportFilename(
  ext: 'png' | 'jpeg' | 'webp' | 'svg' = 'png',
  mode: '2d' | '3d' = '2d',
  includeTier?: ExportTier
): string {
  if (mode === '3d') {
    return `aestheticcardgenerator.com-3D.${ext}`;
  }
  if (includeTier && includeTier !== '4K') {
    return `aestheticcardgenerator.com-${includeTier}.${ext}`;
  }
  return `aestheticcardgenerator.com.${ext}`;
}

export function triggerBrandedBlobDownload(blob: Blob, filename = 'aestheticcardgenerator.com.png'): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/**
 * Renders the user's card in Three.js 3D perspective with PBR surface materiality
 * (paper grain, PVC gloss, or holographic foil) and exports a high-res TRANSPARENT PNG.
 */
export async function exportThreeDimensionalCardPNG(
  source2DCanvas: HTMLCanvasElement,
  aspectWidth: number,
  aspectHeight: number,
  surfaceId: string,
  tiltAngles = { rotX: -0.14, rotY: 0.24, rotZ: -0.02 },
  resolutionPx = 3840
): Promise<void> {
  if (!source2DCanvas || source2DCanvas.width <= 0 || source2DCanvas.height <= 0) {
    throw new Error('3D PNG export requires a non-empty card canvas.');
  }
  const safeAspectW = Number.isFinite(aspectWidth) && aspectWidth > 0 ? aspectWidth : source2DCanvas.width;
  const safeAspectH = Number.isFinite(aspectHeight) && aspectHeight > 0 ? aspectHeight : source2DCanvas.height;
  const safeRes = Number.isFinite(resolutionPx) && resolutionPx > 0 ? Math.min(resolutionPx, 4096) : 3840;

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const THREE = await import('three');
  const offscreenContainer = document.createElement('div');
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'default',
  });

  let geom: { dispose: () => void } | null = null;
  let frontMat: { dispose: () => void } | null = null;
  let edgeMat: { dispose: () => void } | null = null;
  let cardTex: { dispose: () => void } | null = null;

  try {
    const maxTex = Math.min(renderer.capabilities.maxTextureSize || 4096, 4096);
    const clampedRes = Math.min(safeRes, maxTex);
    const aspect = Math.max(0.25, Math.min(4, safeAspectW / Math.max(1, safeAspectH)));
    const outW = Math.max(1, aspect >= 1 ? clampedRes : Math.round(clampedRes * Math.max(0.6, aspect)));
    const outH = Math.max(1, aspect >= 1 ? Math.round(clampedRes / Math.min(1.6, aspect)) : clampedRes);

    renderer.setSize(outW, outH, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0); // 100% transparent background
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    scene.background = null; // Pure alpha transparency

    const camera = new THREE.PerspectiveCamera(30, outW / outH, 0.1, 100);
    const maxDim = Math.max(safeAspectW, safeAspectH) || 1;
    const meshW = 1.75 * (safeAspectW / maxDim);
    const meshH = 1.75 * (safeAspectH / maxDim);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const radius = Math.hypot(meshW, meshH, 0.022) / 2;
    camera.position.set(0, 0, Math.max(4.0, (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.12));

    const tex = new THREE.CanvasTexture(source2DCanvas);
    cardTex = tex;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;

    const boxGeom = new THREE.BoxGeometry(meshW, meshH, 0.022);
    geom = boxGeom;
    const isHolo = surfaceId.includes('holo') || surfaceId.includes('rainbow') || surfaceId.includes('prismatic');
    const isGloss = surfaceId.includes('pvc') || surfaceId.includes('glossy') || surfaceId.includes('lanyard');

    const fMat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: isGloss ? 0.08 : isHolo ? 0.16 : 0.84,
      metalness: isHolo ? 0.35 : 0.02,
      clearcoat: isGloss || isHolo ? 1.0 : 0.0,
      clearcoatRoughness: 0.06,
      iridescence: isHolo ? 1.0 : 0.0,
      iridescenceIOR: 1.35,
    });
    frontMat = fMat;

    const eMat = new THREE.MeshStandardMaterial({ color: 0xf0e9dc, roughness: 0.85 });
    edgeMat = eMat;
    const cardMesh = new THREE.Mesh(boxGeom, [eMat, eMat, eMat, eMat, fMat, eMat]);
    cardMesh.rotation.set(tiltAngles.rotX, tiltAngles.rotY, tiltAngles.rotZ);
    scene.add(cardMesh);

    // Studio 3-point lighting for realistic card edge bevels and surface sheen
    scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.9);
    keyLight.position.set(2.8, 3.4, 4.2);
    const fillLight = new THREE.DirectionalLight(0xe5b84b, 0.6);
    fillLight.position.set(-2.8, -1.8, 2.5);
    scene.add(keyLight, fillLight);

    renderer.render(scene, camera);

    const blob = await new Promise<Blob>((resolve, reject) => {
      renderer.domElement.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('3D PNG export failed'))),
        'image/png',
        1.0
      );
    });

    triggerBrandedBlobDownload(blob, getBrandedExportFilename('png', '3d'));
  } finally {
    // Thoroughly release all WebGL resources and GPU memory buffers even if export fails
    geom?.dispose();
    frontMat?.dispose();
    edgeMat?.dispose();
    cardTex?.dispose();
    try { renderer.forceContextLoss(); } catch { /* ignore */ }
    renderer.dispose();
    offscreenContainer.remove();
  }
}
