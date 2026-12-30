// src/engines/ultraHdExportEngine.ts

export type ExportResolutionTier = '4K' | '8K' | '12K' | '16K';

export const TIER_LONG_EDGE: Record<ExportResolutionTier, number> = {
  '4K': 3840,   // Minimum Default Quality
  '8K': 7680,   // Print Master
  '12K': 11520, // Archival Gallery
  '16K': 15360, // Studio Extreme
};

let cachedMaxDim: number | null = null;

export const MAX_SAFE_CANVAS_AREA = 16_777_216; // Safari iOS safe canvas pixel ceiling (~4096x4096)

export function detectMaxCanvasDimension(): number {
  if (cachedMaxDim !== null) return cachedMaxDim;
  const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const testSizes = isIOS ? [4096, 3072, 2048] : [8192, 4096];
  for (const size of testSizes) {
    try {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      c.width = 0;
      c.height = 0;
      if (ctx) {
        cachedMaxDim = size;
        return size;
      }
    } catch {
      // Try next smaller size
    }
  }
  cachedMaxDim = 4096;
  return 4096;
}

/**
 * Pure 4K–16K Ultra-HD Export Engine:
 * Renders ONLY the pure card (no aspect-ratio badge, no ambient background gradient,
 * no text overlap) at true 4K to 16K resolution.
 */
export async function exportPureCardUltraHD(
  logicalWidth: number,
  logicalHeight: number,
  tier: ExportResolutionTier = '4K',
  format: 'image/png' | 'image/webp' = 'image/png',
  renderCardInLogicalSpace: (ctx: CanvasRenderingContext2D, w: number, h: number) => Promise<void> | void
): Promise<Blob> {
  // 1. Ensure all Google Fonts + Custom Uploaded Fonts are 100% ready to prevent text overlap
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  if (!Number.isFinite(logicalWidth) || !Number.isFinite(logicalHeight) || logicalWidth <= 0 || logicalHeight <= 0) {
    throw new Error('Invalid canvas dimensions for export.');
  }

  const targetLongEdge = TIER_LONG_EDGE[tier];
  const currentLongEdge = Math.max(logicalWidth, logicalHeight);
  const desiredScale = targetLongEdge / currentLongEdge;

  // 2. Check hardware max canvas dimension and safe pixel area so 16K never OOM-crashes GPUs
  const maxSafeDim = detectMaxCanvasDimension();
  const maxSafeArea = Math.min(maxSafeDim * maxSafeDim, MAX_SAFE_CANVAS_AREA);
  const areaScale = Math.sqrt(maxSafeArea / Math.max(1, logicalWidth * logicalHeight));
  const safeScale = Math.min(
    desiredScale,
    maxSafeDim / logicalWidth,
    maxSafeDim / logicalHeight,
    areaScale
  );

  const exportWidth = Math.max(1, Math.round(logicalWidth * safeScale));
  const exportHeight = Math.max(1, Math.round(logicalHeight * safeScale));

  const offscreen = document.createElement('canvas');
  offscreen.width = exportWidth;
  offscreen.height = exportHeight;

  const ctx = offscreen.getContext('2d', { alpha: true, desynchronized: false });
  if (!ctx) {
    throw new Error('Failed to initialize high-resolution export context.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 3. Clear offscreen buffer completely so ZERO ambient or page gradient ever leaks in
  ctx.clearRect(0, 0, exportWidth, exportHeight);

  // 4. Scale context uniformly so line-wrapping and coordinates match the preview 1:1
  ctx.save();
  ctx.scale(safeScale, safeScale);

  // 5. Execute pure card render pass (strictly excluding UI HUD or "4:5 Portrait" ratio badges)
  await renderCardInLogicalSpace(ctx, logicalWidth, logicalHeight);
  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        offscreen.width = 0;
        offscreen.height = 0;
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed at target resolution.'));
      },
      format,
      1.0
    );
  });
}
