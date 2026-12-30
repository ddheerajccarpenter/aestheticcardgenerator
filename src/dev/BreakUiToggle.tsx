import React from 'react';
import { setBreakUiMode, useBreakUiMode, type BreakUiDataMode } from './breakUiFixtures';

const MODES: Array<{ id: BreakUiDataMode; label: string }> = [
  { id: 'demo', label: 'Demo' },
  { id: 'worst', label: 'Worst case' },
  { id: 'empty', label: 'Empty' },
  { id: 'one', label: 'One' },
  { id: 'huge', label: '1,000+' },
];

/**
 * Dev-only stress fixture switcher (never bundled in production builds).
 * Kept intentionally plain: gray track, white active pill, system font, zero animation.
 */
export const BreakUiToggle: React.FC = () => {
  const mode = useBreakUiMode();

  if (!import.meta.env || !import.meta.env.DEV) return null;

  return (
    <div
      role="group"
      aria-label="Demo data / Worst case"
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 99999,
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: 'calc(100vw - 16px)',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        backgroundColor: '#e5e7eb',
        border: '1px solid #cbd5e1',
        borderRadius: '9999px',
        padding: '3px',
        display: 'flex',
        alignItems: 'center',
        gap: '2px',
        fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '11px',
        lineHeight: 1,
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)',
      }}
      className="bottom-[72px] md:bottom-14"
    >
      {MODES.map((item) => {
        const active = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => setBreakUiMode(item.id)}
            style={{
              minHeight: '30px',
              padding: '5px 7px',
              borderRadius: '9999px',
              border: 'none',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              cursor: 'pointer',
              transition: 'none',
              fontFamily: 'inherit',
              fontSize: '11px',
              fontWeight: active ? 600 : 500,
              backgroundColor: active ? '#ffffff' : 'transparent',
              color: active ? '#111827' : '#374151',
              boxShadow: active ? '0 1px 2px rgba(0, 0, 0, 0.12)' : 'none',
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};

export default BreakUiToggle;
