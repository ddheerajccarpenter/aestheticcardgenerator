import type React from 'react';
import { useEffect, useState } from 'react';
import { sanitizeColor } from '../services/schemaValidator';

export const CARD_GLOW_STORAGE_KEY = 'acg_card_glow_enabled';
export const CARD_GLOW_EVENT = 'acg:card-glow-toggled';

type GlowSource = {
  accentColor?: string;
  theme?: { bg?: string; ink?: string };
  canvasDoc?: { background?: string };
};

function parseHexMetrics(hex: string): { lum: number; sat: number } | null {
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3 && /^[0-9a-f]{3}$/i.test(clean)
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.length === 6 && /^[0-9a-f]{6}$/i.test(clean)
      ? clean
      : null;
  if (!full) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { lum, sat };
}

/**
 * Picks a safe, mid-range tint from a card so its soft glow stays visible
 * on both dark and light studio surfaces without washing out into neutral smudge.
 */
export function getCardGlowColor(source?: GlowSource | string | null): string {
  const fallback = 'var(--app-accent)';
  if (!source) return fallback;
  const candidates =
    typeof source === 'string'
      ? [source]
      : [source.accentColor, source.theme?.bg, source.canvasDoc?.background, source.theme?.ink];

  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const safe = sanitizeColor(raw, '');
    if (!safe) continue;
    const metrics = parseHexMetrics(safe);
    if (!metrics) return safe;
    const { lum, sat } = metrics;
    const isNearWhiteOrCream = lum > 0.72 || (lum > 0.55 && sat < 0.22);
    const isNearBlack = lum < 0.06;
    if (!isNearWhiteOrCream && !isNearBlack) return safe;
  }
  return fallback;
}

export function getCardGlowStyle(source?: GlowSource | string | null): React.CSSProperties {
  return { '--card-glow-color': getCardGlowColor(source) } as React.CSSProperties;
}

export function getCardGlowEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const attr = document.documentElement?.dataset?.cardGlow;
    if (attr === 'off') return false;
    if (attr === 'on') return true;
    return window.localStorage.getItem(CARD_GLOW_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setCardGlowEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CARD_GLOW_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Storage optional
  }
  if (document.documentElement) {
    document.documentElement.dataset.cardGlow = enabled ? 'on' : 'off';
  }
  window.dispatchEvent(new CustomEvent(CARD_GLOW_EVENT, { detail: { enabled } }));
}

export function useCardGlowEnabled(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => getCardGlowEnabled());

  useEffect(() => {
    const sync = () => setEnabled(getCardGlowEnabled());
    window.addEventListener(CARD_GLOW_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CARD_GLOW_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return enabled;
}
