// src/services/imageSecurity.ts

/**
 * Maximum image size allowed for client-side uploads (10MB)
 */
export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024;

/**
 * Supported image MIME types
 */
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/svg+xml',
]);

/**
 * Fast, memory-safe conversion from Data URL to Blob without fetch()
 * Works synchronously and prevents WebKit/Safari fetch(dataUrl) length limits
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  if (typeof dataUrl !== 'string') {
    return new Blob([], { type: 'application/octet-stream' });
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([], { type: 'application/octet-stream' });
  }

  const header = dataUrl.slice(0, commaIdx);
  const data = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const isBase64 = header.includes(';base64');

  try {
    if (isBase64) {
      const binary = atob(data);
      const len = binary.length;
      const u8arr = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        u8arr[i] = binary.charCodeAt(i);
      }
      return new Blob([u8arr], { type: mime });
    }
    const text = decodeURIComponent(data);
    return new Blob([text], { type: mime });
  } catch {
    return new Blob([], { type: mime });
  }
}

/**
 * Validates binary image signatures (magic bytes) to prevent disguised files
 */
export function validateImageMagicBytes(buffer: ArrayBuffer): { valid: boolean; detectedMime?: string } {
  const bytes = new Uint8Array(buffer.slice(0, 16));
  if (bytes.length < 4) return { valid: false };

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { valid: true, detectedMime: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg' };
  }

  // GIF: GIF87a or GIF89a (47 49 46 38)
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { valid: true, detectedMime: 'image/gif' };
  }

  // WebP: RIFF .... WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp' };
  }

  // AVIF: ....ftyp followed by avif/avis/mif1/msf1 brand (rejects MP4/MOV/M4A)
  if (bytes.length >= 12) {
    const boxType = String.fromCharCode(...bytes.slice(4, 8));
    const brand = String.fromCharCode(...bytes.slice(8, 12)).toLowerCase();
    if (boxType === 'ftyp' && ['avif', 'avis', 'mif1', 'msf1'].includes(brand)) {
      return { valid: true, detectedMime: 'image/avif' };
    }
  }

  // SVG: Scan first 512 bytes so XML declarations or license comments don't falsely reject valid SVGs
  const scanLen = Math.min(buffer.byteLength, 512);
  const textHeader = new TextDecoder().decode(new Uint8Array(buffer.slice(0, scanLen))).trim().toLowerCase();
  if (textHeader.startsWith('<svg') || textHeader.startsWith('<?xml') || /<svg[\s>]/i.test(textHeader)) {
    return { valid: true, detectedMime: 'image/svg+xml' };
  }

  return { valid: false };
}

/**
 * Sanitizes SVG markup to eliminate XSS vectors (script tags, inline event handlers, javascript: hrefs)
 */
export function sanitizeSvgMarkup(svgText: string): string {
  if (!svgText || typeof svgText !== 'string') return '';

  let sanitized = svgText;
  let prev = '';
  let passes = 0;

  // Iterate until fixed point so nested tags like <scr<script></script>ipt> cannot re-form
  while (sanitized !== prev && passes < 5) {
    prev = sanitized;
    passes++;
    sanitized = sanitized.replace(/<!--[\s\S]*?-->/g, '');
    sanitized = sanitized.replace(/<\s*(script|foreignObject|iframe|object|feImage)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
    sanitized = sanitized.replace(/<\s*(script|foreignObject|iframe|embed|object|feImage)\b[^>]*\/?>/gi, '');
    sanitized = sanitized.replace(/<\s*style\b[^>]*>[\s\S]*?(?:@import|url\s*\(|expression\s*\()[\s\S]*?<\s*\/\s*style\s*>/gi, '');
    sanitized = sanitized.replace(/<\s*(animate|set)\b[^>]*(?:javascript:|vbscript:|data:text\/html)[^>]*\/?>/gi, '');
    sanitized = sanitized.replace(/\s+on[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    sanitized = sanitized.replace(
      /\s+(?:href|xlink:href|src|values)\s*=\s*(["']?)\s*(?:javascript|vbscript|data:text\/html):[\s\S]*?(?:\1|(?=\s|>))/gi,
      ' href=""'
    );
  }

  return sanitized.trim();
}

export interface SanitizedImageResult {
  safeDataUrl: string;
  width: number;
  height: number;
  mimeType: string;
}

/**
 * Validates, checks magic bytes, sanitizes SVGs, and verifies natural dimensions for uploaded image files.
 */
export async function validateAndSanitizeImageFile(file: File): Promise<SanitizedImageResult> {
  if (!file) {
    throw new Error('No file provided');
  }

  // 1. Size ceiling
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 10MB limit. Please upload a smaller image.');
  }

  // 2. Initial MIME check
  const declaredMime = file.type.toLowerCase();
  if (declaredMime && !ALLOWED_IMAGE_MIME_TYPES.has(declaredMime)) {
    throw new Error('Unsupported image format. Please use PNG, JPEG, WebP, AVIF, or SVG.');
  }

  // 3. Magic byte inspection
  const buffer = await file.arrayBuffer();
  const magic = validateImageMagicBytes(buffer);
  if (!magic.valid) {
    throw new Error('Corrupted or invalid image file signature.');
  }

  // 4. Handle SVG sanitization
  if (magic.detectedMime === 'image/svg+xml' || declaredMime === 'image/svg+xml') {
    const rawSvg = new TextDecoder('utf-8').decode(buffer);
    const cleanedSvg = sanitizeSvgMarkup(rawSvg);

    if (!/<\s*svg\b/i.test(cleanedSvg)) {
      throw new Error('Invalid SVG artwork structure.');
    }

    const safeDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(cleanedSvg)}`;

    // Measure dimensions via offscreen Image and guard SVG decompression bounds
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 400;
        if (w > 16384 || h > 16384 || w * h > 67108864) {
          reject(new Error('SVG dimensions exceed the 16,384px maximum resolution.'));
          return;
        }
        resolve({
          safeDataUrl,
          width: w,
          height: h,
          mimeType: 'image/svg+xml',
        });
      };
      img.onerror = () => {
        // Fallback for SVGs without intrinsic width/height attributes
        resolve({
          safeDataUrl,
          width: 400,
          height: 400,
          mimeType: 'image/svg+xml',
        });
      };
      img.src = safeDataUrl;
    });
  }

  // 5. Handle Raster Images (PNG, JPEG, WebP, AVIF, GIF)
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) {
        reject(new Error('Failed to read image data.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        // Check for decompression bombs (e.g. 50,000 x 50,000 px)
        const nw = img.naturalWidth || img.width;
        const nh = img.naturalHeight || img.height;
        if (nw > 16384 || nh > 16384 || nw * nh > 67108864) {
          reject(new Error('Image dimensions exceed the 16,384px maximum resolution.'));
          return;
        }

        resolve({
          safeDataUrl: dataUrl,
          width: nw,
          height: nh,
          mimeType: magic.detectedMime || file.type || 'image/png',
        });
      };
      img.onerror = () => {
        reject(new Error('Browser could not decode the image file.'));
      };
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
