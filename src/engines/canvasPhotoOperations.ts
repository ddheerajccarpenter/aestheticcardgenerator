// src/engines/canvasPhotoOperations.ts

import { validateAndSanitizeImageFile } from '../services/imageSecurity';

export interface CanvasImageLayer {
  id: string;
  type: 'image';
  name: string;
  src: string;
  imageElement?: HTMLImageElement;
  x: number;
  y: number;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  rotation: number;
  opacity: number;
  clipMask: 'none' | 'rounded' | 'circle' | 'star' | 'heart' | 'id-frame';
  filterPreset: 'original' | 'dither-1bit' | 'photocopy' | 'duotone' | 'film-90s';
  zIndex: number;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode processed image.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Replaces the photo of an existing image layer IN-PLACE while preserving
 * all template coordinates, dimensions, rotation, mask, and z-index.
 */
export async function replaceLayerPhotoInPlace(
  layers: CanvasImageLayer[],
  targetLayerId: string,
  newFile: File
): Promise<CanvasImageLayer[]> {
  const sanitized = await validateAndSanitizeImageFile(newFile);
  const img = await loadImageElement(sanitized.safeDataUrl);

  return layers.map((layer) => {
    if (layer.id !== targetLayerId) return layer;
    return {
      ...layer,
      src: sanitized.safeDataUrl,
      imageElement: img,
      naturalWidth: sanitized.width,
      naturalHeight: sanitized.height,
    };
  });
}

/**
 * Runs background removal locally via WASM/WebGPU segmentation and returns a persistent PNG data URL
 * so drafts survive page reloads. Falls back to corner-chroma alpha matte if model assets cannot load.
 */
export async function removeLayerBackgroundOffline(
  src: string,
  onProgress?: (percent: number) => void
): Promise<{ updatedSrc: string; updatedImg: HTMLImageElement; usedFallback: boolean }> {
  try {
    const { removeBackground } = await import('@imgly/background-removal');
    const resultBlob = await removeBackground(src, {
      model: 'isnet_fp16',
      output: { format: 'image/png', quality: 1.0 },
      progress: (_key: string, current: number, total: number) => {
        if (total > 0 && onProgress) {
          onProgress(Math.round((current / total) * 100));
        }
      },
    });

    const updatedSrc = await blobToDataUrl(resultBlob);
    const updatedImg = await loadImageElement(updatedSrc);
    return { updatedSrc, updatedImg, usedFallback: false };
  } catch (err) {
    console.warn('WASM background removal failed, using client-side edge chroma fallback:', err);
    const fallbackBlob = await localCanvasChromaRemove(src);
    const updatedSrc = await blobToDataUrl(fallbackBlob);
    const updatedImg = await loadImageElement(updatedSrc);
    return { updatedSrc, updatedImg, usedFallback: true };
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Client-side edge/corner chroma segmentation fallback
 */
async function localCanvasChromaRemove(src: string): Promise<Blob> {
  const img = await loadImageElement(src);
  const canvas = document.createElement('canvas');
  const maxDim = 2048;
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  canvas.width = Math.max(1, Math.round(nw * scale));
  canvas.height = Math.max(1, Math.round(nh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context failed');

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    throw new Error('This external photo blocks background removal. Upload the image file directly instead.');
  }
  const data = imgData.data;

  // Sample corner background color
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
    if (dist < 42) {
      data[i + 3] = 0; // Transparent
    } else if (dist < 70) {
      data[i + 3] = Math.round(((dist - 42) / 28) * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      canvas.width = 0;
      canvas.height = 0;
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode fallback PNG'));
    }, 'image/png');
  });
}
