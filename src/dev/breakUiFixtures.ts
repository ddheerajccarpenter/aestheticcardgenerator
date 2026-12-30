import { useEffect, useState } from 'react';
import type { CanvasDocument, CanvasObject, CardTemplate, CardTheme } from '../types/card';
import type { StoredCustomFont } from '../services/customFontManager';
import type { SavedProject } from '../services/localProjectStore';
import type { MediaResult } from '../components/MediaImportModal';

export type BreakUiDataMode = 'demo' | 'worst' | 'empty' | 'one' | 'huge';

export const BREAK_UI_EVENT = 'acg:break-ui-mode';

const VALID_MODES = new Set<BreakUiDataMode>(['demo', 'worst', 'empty', 'one', 'huge']);

export function getBreakUiMode(): BreakUiDataMode {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return 'demo';
  try {
    const raw = new URLSearchParams(window.location.search).get('data') as BreakUiDataMode | null;
    return raw && VALID_MODES.has(raw) ? raw : 'demo';
  } catch {
    return 'demo';
  }
}

export function setBreakUiMode(mode: BreakUiDataMode): void {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (mode === 'demo') {
      url.searchParams.delete('data');
    } else {
      url.searchParams.set('data', mode);
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // History API optional
  }
  window.dispatchEvent(new CustomEvent(BREAK_UI_EVENT, { detail: { mode } }));
}

export function useBreakUiMode(): BreakUiDataMode {
  // Start as 'demo' so initial client render matches SSR HTML (no hydration mismatch), then sync ?data= post-mount
  const [mode, setMode] = useState<BreakUiDataMode>('demo');

  useEffect(() => {
    if (!import.meta.env?.DEV) return;
    setMode(getBreakUiMode());
    const sync = () => setMode(getBreakUiMode());
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<{ mode?: BreakUiDataMode }>).detail?.mode;
      setMode(next && VALID_MODES.has(next) ? next : getBreakUiMode());
    };
    window.addEventListener(BREAK_UI_EVENT, onCustom);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener(BREAK_UI_EVENT, onCustom);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  return import.meta.env?.DEV ? mode : 'demo';
}

// Inline 4000x200 panorama SVG data URL (no external network needed, tests extreme aspect distortion)
const PANORAMA_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200" viewBox="0 0 4000 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#1e293b"/><stop offset="50%" stop-color="#c69d78"/><stop offset="100%" stop-color="#7c2d12"/></linearGradient></defs><rect width="4000" height="200" fill="url(#g)"/><circle cx="200" cy="100" r="70" fill="#fef3c7"/><circle cx="3800" cy="100" r="70" fill="#fef3c7"/></svg>'
  );

// Real 404 path in local dev server to exercise broken-image fallback without external network hangs
const BROKEN_AVATAR_URL = '/__break_ui_missing_avatar_404.png';

const WORST_PALETTES: CardTheme[] = [
  { id: 'worst-1', name: 'Aleksandra Wiśniewska-Kowalczyk Archival Linen', bg: '#f4ede4', ink: '#2c2825', category: 'editorial' },
  { id: 'worst-2', name: 'Benachrichtigungseinstellungen Obsidian', bg: '#18191c', ink: '#f5f5f7', category: 'minimal' },
  { id: 'worst-3', name: 'J', bg: '#181d26', ink: '#ffffff', category: 'editorial' },
  { id: 'worst-4', name: 'Paramètres de confidentialité et de sécurité', bg: '#4d0b1a', ink: '#ffdfdf', category: 'badge' },
  { id: 'worst-5', name: 'Đặng Thị Ngọc Hân • نور الهدى عبد الرحمن', bg: '#e2ecf9', ink: '#1e293b', category: 'pastel' },
  { id: 'worst-6', name: 'Q3 Board Deck — FINAL (revised) v12 [approved]', bg: '#f5edd6', ink: '#183c48', category: 'vintage' },
];

export function buildWorstTemplates(base: CardTemplate[]): CardTemplate[] {
  const sample = (idx: number) => base[idx % Math.max(1, base.length)];
  const longDesc =
    'Senior Product Design Engineer, Platform Infrastructure collaborating across multilingual typography reviews in Berlin, Ho Chi Minh City, Cairo, and Tokyo. '.repeat(14).trim();

  const rows: CardTemplate[] = [
    {
      ...sample(0),
      id: sample(0)?.id || 'st-germain-editorial',
      title: 'Aleksandra Wiśniewska-Kowalczyk — Senior Product Design Engineer, Platform Infrastructure',
      category: 'quote',
      categoryLabel: 'Paramètres de confidentialité et de sécurité',
      quote:
        'Good typography survives hyphenated compounds like Aleksandra Wiśniewska-Kowalczyk and Benachrichtigungseinstellungen without clipping Vietnamese diacritics (Đặng Thị Ngọc Hân) or breaking links like https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved across narrow cards.',
      author: 'Aleksandra Wiśniewska-Kowalczyk, Senior Product Design Engineer',
      tag: 'PARAMÈTRES DE CONFIDENTIALITÉ • VOL. 1,284',
      badge: 'INVITATION EXPIRED 12 DAYS AGO',
      description: longDesc,
      tags: [
        'design', 'frontend', 'q3', 'urgent', 'needs-review', 'accessibility',
        'i18n', 'rtl', 'typography', 'print-ready', 'customer-feedback-from-enterprise-onboarding', 'v12',
      ],
      theme: WORST_PALETTES[0],
    },
    {
      ...sample(1),
      id: sample(1)?.id || 'oxford-navy-journal',
      title: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
      category: 'id-card',
      categoryLabel: 'Benachrichtigungseinstellungen',
      quote: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com\nSenior Product Design Engineer, Platform Infrastructure\nhttps://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved',
      author: 'first.last+billing-notifications@example.com',
      tag: 'ops@sub.department.region.example.test',
      badge: '9F8E7D6C-5B4A-4C3D-8E2F-1A0B9C8D7E6F',
      hasPhotoArea: true,
      description: 'IMG_20250914_183022_HDR_portrait_edited_edited.HEIC — unbreakable email and URL stress row.',
      tags: ['customer-feedback-from-enterprise-onboarding', 'bartholomew.fitzgerald@northwind-industries-holdings.example.com'],
      theme: WORST_PALETTES[1],
      canvasDoc: sample(1)?.canvasDoc
        ? {
            ...sample(1).canvasDoc!,
            title: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
          }
        : undefined,
    },
    {
      ...sample(2),
      id: sample(2)?.id || 'camus-summer',
      title: 'J',
      category: 'minimal',
      categoryLabel: 'J',
      quote: 'J',
      author: '',
      tag: '',
      badge: '1',
      description: '',
      tags: [],
      theme: WORST_PALETTES[2],
    },
    {
      ...sample(3),
      id: sample(3)?.id || 'worst-diacritics-rtl-xss',
      title: 'Đặng Thị Ngọc Hân · نور الهدى عبد الرحمن · 王秀英 · <script>alert(1)</script>',
      category: 'poster',
      categoryLabel: 'نور الهدى عبد الرحمن',
      quote: 'Đặng Thị Ngọc Hân\nنور الهدى عبد الرحمن\n王秀英 · \u{1F469}\u{1F3FD}\u200D\u{1F4BB} Priya · <script>alert(1)</script> &amp; **bold**',
      author: "Seán O'Brien-Ó Súilleabháin · María José de la Cruz y Fernández",
      tag: 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
      badge: '🦊 Fox · \u{1F469}\u{1F3FD}\u200D\u{1F4BB}',
      description: '<script>alert(1)</script> &amp; **bold** — must render literally with zero HTML execution.',
      tags: ['نور الهدى عبد الرحمن', 'Đặng Thị Ngọc Hân', '王秀英', '<script>alert(1)</script>'],
      theme: WORST_PALETTES[3],
    },
    {
      ...sample(4),
      id: sample(4)?.id || 'worst-broken-avatar-panorama',
      title: 'Christopher Alexander Montgomery III — Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
      category: 'id-card',
      categoryLabel: 'Invitation expired 12 days ago',
      quote: 'Christopher Alexander Montgomery III\nÓlafur Darri Ólafsson\n  Sam   Lee ',
      author: 'dana',
      tag: '@thisisaverylongusernamethatisallowed',
      badge: '1,284 MEMBERS',
      hasPhotoArea: true,
      description: '4000x200 panorama + 404 avatar fallback + suffix initials edge case.',
      tags: ['1000000', '142%', '-3%'],
      theme: WORST_PALETTES[4],
      canvasDoc: {
        id: 'worst-doc-panorama',
        title: 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
        canvasWidth: 960,
        canvasHeight: 600,
        background: '#e2ecf9',
        createdAt: '2025-12-31T23:30:00-08:00',
        updatedAt: '2025-12-31T23:30:00-08:00',
        objects: [
          {
            id: 'w-img-404',
            type: 'image',
            name: 'Broken 404 Avatar',
            x: 32,
            y: 32,
            width: 120,
            height: 150,
            rotation: 0,
            locked: false,
            visible: true,
            zIndex: 2,
            src: BROKEN_AVATAR_URL,
            objectFit: 'cover',
            opacity: 1,
            borderRadius: 12,
          },
          {
            id: 'w-img-pano',
            type: 'image',
            name: '4000x200 Panorama Cover',
            x: 180,
            y: 32,
            width: 740,
            height: 120,
            rotation: 0,
            locked: false,
            visible: true,
            zIndex: 3,
            src: PANORAMA_DATA_URL,
            objectFit: 'cover',
            opacity: 1,
            borderRadius: 8,
          },
          {
            id: 'w-txt-name',
            type: 'text',
            name: 'Christopher Alexander Montgomery III',
            x: 180,
            y: 176,
            width: 740,
            height: 180,
            rotation: 0,
            locked: false,
            visible: true,
            zIndex: 4,
            text: 'Christopher Alexander Montgomery III\nĐặng Thị Ngọc Hân · نور الهدى عبد الرحمن\nbartholomew.fitzgerald@northwind-industries-holdings.example.com',
            fontFamily: "'Murecho', sans-serif",
            fontSize: 32,
            fontWeight: '700',
            fontStyle: 'normal',
            color: '#1e293b',
            align: 'left',
            lineHeight: 1.2,
            letterSpacing: 0,
          },
        ],
      },
    },
    {
      ...sample(5),
      id: sample(5)?.id || 'worst-blank-whitespace-title',
      title: '   ',
      category: 'vintage',
      categoryLabel: 'Untitled',
      quote: 'Line one\nLine two\n$12,345,678.90 · 0.30000000000000004 · 1970-01-01',
      author: 'Untitled',
      tag: '   ',
      badge: '0',
      description: 'Whitespace-only title and numeric/date boundary stress case.',
      tags: ['0', '1', '1284'],
      theme: WORST_PALETTES[5],
    },
  ];

  // Append a few more diverse templates so gallery grids fill multi-column rows cleanly
  return [...rows, ...base.slice(6, 12)];
}

export function getTemplatesForBreakUi(base: CardTemplate[], mode: BreakUiDataMode, force = false): CardTemplate[] {
  if ((!import.meta.env?.DEV && !force) || mode === 'demo') return base;
  if (mode === 'empty') return [];
  if (mode === 'one') {
    const first = base[0];
    return first
      ? [{ ...first, title: 'J', categoryLabel: 'Minimal', quote: 'J', author: 'Jo', tag: '1', badge: '1' }]
      : [];
  }
  if (mode === 'worst') return buildWorstTemplates(base);
  // huge: 1,080 unpaginated templates
  const source = base.length ? base : buildWorstTemplates([]);
  const out: CardTemplate[] = [];
  for (let i = 0; i < 1080; i++) {
    const tmpl = source[i % source.length];
    out.push({
      ...tmpl,
      id: `${tmpl.id}-bulk-${i + 1}`,
      title: i === 0 ? `Aleksandra Wiśniewska-Kowalczyk (#${i + 1})` : `${tmpl.title} #${i + 1}`,
    });
  }
  return out;
}

export function getPalettesForBreakUi(base: CardTheme[], mode: BreakUiDataMode, force = false): CardTheme[] {
  if ((!import.meta.env?.DEV && !force) || mode === 'demo') return base;
  if (mode === 'empty') return [];
  if (mode === 'one') return base.slice(0, 1);
  if (mode === 'worst') return WORST_PALETTES;
  const out: CardTheme[] = [];
  for (let i = 0; i < 1080; i++) {
    const p = base[i % base.length];
    out.push({ ...p, id: `${p.id}-${i + 1}`, name: `${p.name} #${i + 1}` });
  }
  return out;
}

export function getCreatorSeedForBreakUi(mode: BreakUiDataMode) {
  if (mode === 'demo') return null;
  if (mode === 'empty') {
    return {
      quote: '',
      author: '',
      tag: '',
      idName: '',
      idRole: '',
      idClearance: '',
      avatar: '',
      fontSize: 26,
    };
  }
  if (mode === 'one') {
    return {
      quote: 'J',
      author: 'Jo',
      tag: '1',
      idName: 'J',
      idRole: 'J',
      idClearance: '1',
      avatar: BROKEN_AVATAR_URL,
      fontSize: 26,
    };
  }
  // worst or huge
  return {
    quote:
      'Đặng Thị Ngọc Hân — Aleksandra Wiśniewska-Kowalczyk writes: نور الهدى عبد الرحمن · 王秀英 · ' +
      'bartholomew.fitzgerald@northwind-industries-holdings.example.com · ' +
      '<script>alert(1)</script> &amp; **bold**\n' +
      'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved',
    author: 'Christopher Alexander Montgomery III — Senior Product Design Engineer, Platform Infrastructure',
    tag: 'PARAMÈTRES DE CONFIDENTIALITÉ • BENACHRICHTIGUNGSEINSTELLUNGEN • 1,284',
    idName: 'Aleksandra Wiśniewska-Kowalczyk · Đặng Thị Ngọc Hân',
    idRole: 'Senior Product Design Engineer, Platform Infrastructure (Invitation expired 12 days ago)',
    idClearance: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
    avatar: BROKEN_AVATAR_URL,
    fontSize: 32,
  };
}

export function getCanvasDocForBreakUi(mode: BreakUiDataMode): CanvasDocument | null {
  if (mode === 'demo') return null;
  const now = '2025-12-31T23:30:00-08:00';
  if (mode === 'empty') {
    return {
      id: 'break-ui-empty-doc',
      title: '   ',
      canvasWidth: 960,
      canvasHeight: 600,
      background: '#191715',
      objects: [],
      createdAt: now,
      updatedAt: now,
    };
  }
  if (mode === 'one') {
    return {
      id: 'break-ui-one-doc',
      title: 'J',
      canvasWidth: 960,
      canvasHeight: 600,
      background: '#f4ede4',
      objects: [
        {
          id: 'one-text-1',
          type: 'text',
          name: 'J',
          x: 64,
          y: 64,
          width: 400,
          height: 100,
          rotation: 0,
          locked: false,
          visible: true,
          zIndex: 1,
          text: 'J',
          fontFamily: "'Newsreader', Georgia, serif",
          fontSize: 40,
          fontWeight: '600',
          fontStyle: 'normal',
          color: '#24211b',
          align: 'left',
          lineHeight: 1.2,
          letterSpacing: 0,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  }
  if (mode === 'huge') {
    const objects: CanvasObject[] = [];
    for (let i = 0; i < 480; i++) {
      objects.push({
        id: `huge-layer-${i}`,
        type: 'text',
        name: `Layer ${i + 1} — Aleksandra Wiśniewska-Kowalczyk`,
        x: (i % 12) * 75 + 20,
        y: Math.floor(i / 12) * 14 + 20,
        width: 140,
        height: 24,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: i + 1,
        text: `#${i + 1} Đặng Thị Ngọc Hân`,
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        fontSize: 12,
        fontWeight: '600',
        fontStyle: 'normal',
        color: '#efe6d8',
        align: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
      });
    }
    return {
      id: 'break-ui-huge-doc',
      title: '1,284 Studio Archive Batch — Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
      canvasWidth: 960,
      canvasHeight: 600,
      background: '#191715',
      objects,
      createdAt: now,
      updatedAt: now,
    };
  }

  // worst
  return {
    id: 'break-ui-worst-doc',
    title: 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf · Aleksandra Wiśniewska-Kowalczyk',
    canvasWidth: 960,
    canvasHeight: 600,
    background: '#191715',
    createdAt: now,
    updatedAt: now,
    objects: [
      {
        id: 'worst-avatar-404',
        type: 'image',
        name: 'Broken Avatar (404) — IMG_20250914_183022_HDR_portrait_edited_edited.HEIC',
        x: 36,
        y: 36,
        width: 160,
        height: 200,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: 1,
        src: BROKEN_AVATAR_URL,
        objectFit: 'cover',
        opacity: 1,
        borderRadius: 12,
      },
      {
        id: 'worst-panorama-img',
        type: 'image',
        name: '4000x200 Panorama Cover',
        x: 220,
        y: 36,
        width: 700,
        height: 110,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: 2,
        src: PANORAMA_DATA_URL,
        objectFit: 'cover',
        opacity: 1,
        borderRadius: 8,
      },
      {
        id: 'worst-text-name',
        type: 'text',
        name: 'Aleksandra Wiśniewska-Kowalczyk — Senior Product Design Engineer, Platform Infrastructure',
        x: 220,
        y: 168,
        width: 700,
        height: 120,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: 3,
        text: 'Aleksandra Wiśniewska-Kowalczyk · Đặng Thị Ngọc Hân\nنور الهدى عبد الرحمن · 王秀英 · \u{1F469}\u{1F3FD}\u200D\u{1F4BB} Priya',
        fontFamily: "'Murecho', sans-serif",
        fontSize: 28,
        fontWeight: '700',
        fontStyle: 'normal',
        color: '#efe6d8',
        align: 'left',
        lineHeight: 1.25,
        letterSpacing: 0,
      },
      {
        id: 'worst-text-email',
        type: 'text',
        name: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
        x: 36,
        y: 310,
        width: 884,
        height: 110,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: 4,
        text: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com\nhttps://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 20,
        fontWeight: '500',
        fontStyle: 'normal',
        color: '#c69d78',
        align: 'left',
        lineHeight: 1.35,
        letterSpacing: 0,
      },
      {
        id: 'worst-text-xss',
        type: 'text',
        name: '<script>alert(1)</script> &amp; **bold**',
        x: 36,
        y: 440,
        width: 884,
        height: 110,
        rotation: 0,
        locked: false,
        visible: true,
        zIndex: 5,
        text: 'Benachrichtigungseinstellungen · Paramètres de confidentialité et de sécurité · <script>alert(1)</script> &amp; **bold**',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        fontSize: 20,
        fontWeight: '600',
        fontStyle: 'normal',
        color: '#efe6d8',
        align: 'left',
        lineHeight: 1.3,
        letterSpacing: 0,
      },
    ],
  };
}

export function getSavedProjectsForBreakUi(mode: BreakUiDataMode): SavedProject[] {
  if (mode === 'empty') return [];
  if (mode === 'one') {
    const doc = getCanvasDocForBreakUi('one');
    return [{ id: 'proj-1', title: 'J', type: 'canvas', aspectRatio: '16:10', updatedAt: Date.now(), data: doc }];
  }
  const worstDoc = getCanvasDocForBreakUi('worst')!;
  if (mode === 'huge') {
    return Array.from({ length: 1020 }, (_, i) => ({
      id: `proj-bulk-${i + 1}`,
      title: `Saved Draft #${i + 1} — Aleksandra Wiśniewska-Kowalczyk`,
      type: 'canvas' as const,
      aspectRatio: '960:600',
      updatedAt: Date.now() - i * 86400000,
      data: worstDoc,
    }));
  }
  return [
    {
      id: 'proj-worst-1',
      title: 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
      type: 'canvas',
      aspectRatio: '960:600',
      updatedAt: Date.now(),
      data: worstDoc,
    },
    {
      id: 'proj-worst-2',
      title: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
      type: 'canvas',
      aspectRatio: '1080:1350',
      updatedAt: Date.now() - 12 * 86400000,
      data: worstDoc,
    },
    {
      id: 'proj-worst-3',
      title: 'J',
      type: 'canvas',
      aspectRatio: '1:1',
      updatedAt: 0,
      data: getCanvasDocForBreakUi('one'),
    },
  ];
}

export function getCustomFontsForBreakUi(mode: BreakUiDataMode): StoredCustomFont[] {
  if (mode === 'empty') return [];
  const makeFont = (id: string, familyName: string, fileName: string): StoredCustomFont => ({
    id,
    familyName,
    fileName,
    uploadedAt: Date.now(),
    buffer: new ArrayBuffer(0),
  });
  if (mode === 'one') {
    return [makeFont('f-one', 'Custom_J', 'J.woff2')];
  }
  const worstList: StoredCustomFont[] = [
    makeFont(
      'f-w1',
      'Custom_Aleksandra_Wisniewska_Kowalczyk_Display_Serif_Variable',
      'Q3_Board_Deck_FINAL_revised_v12_approved_by_legal_Benachrichtigungseinstellungen.woff2'
    ),
    makeFont('f-w2', 'Custom_Dang_Thi_Ngoc_Han_نور_الهدى_عبد_الرحمن_王秀英', 'bartholomew.fitzgerald@northwind.otf'),
    makeFont('f-w3', 'Custom_J', 'a.ttf'),
    makeFont('f-w4', 'Custom_👩‍💻_Priya_Mono_<script>alert(1)</script>', 'IMG_20250914_183022_HDR_portrait_edited_edited.woff'),
  ];
  if (mode === 'huge') {
    return Array.from({ length: 1040 }, (_, i) =>
      makeFont(`f-bulk-${i}`, `Custom_Archive_Font_${i + 1}_Benachrichtigungseinstellungen`, `font-${i + 1}.woff2`)
    );
  }
  return worstList;
}

export function getMediaResultsForBreakUi(mode: BreakUiDataMode): MediaResult[] {
  if (mode === 'empty') return [];
  if (mode === 'one') {
    return [{ type: 'book', title: 'J', author: 'Jo', year: '1', coverUrl: BROKEN_AVATAR_URL }];
  }
  const worstItems: MediaResult[] = [
    {
      type: 'book',
      title: 'Paramètres de confidentialité et de sécurité: Benachrichtigungseinstellungen & Long Hyphenated Edition (Vol. 1,284)',
      author: 'Aleksandra Wiśniewska-Kowalczyk & Christopher Alexander Montgomery III',
      year: '1970',
      coverUrl: BROKEN_AVATAR_URL,
      firstSentence: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved',
    },
    {
      type: 'book',
      title: 'Đặng Thị Ngọc Hân · نور الهدى عبد الرحمن · 王秀英 · <script>alert(1)</script>',
      author: "Seán O'Brien-Ó Súilleabháin · \u{1F469}\u{1F3FD}\u200D\u{1F4BB} Priya",
      year: '2026',
      coverUrl: PANORAMA_DATA_URL,
    },
    {
      type: 'song',
      title: 'J',
      artist: 'J',
      album: undefined,
      year: undefined,
      artworkUrl: undefined,
    },
    {
      type: 'song',
      title: 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf · Untitled',
      artist: 'María José de la Cruz y Fernández',
      album: 'customer-feedback-from-enterprise-onboarding-very-long-album-name',
      year: '2025',
      artworkUrl: BROKEN_AVATAR_URL,
    },
  ];
  if (mode === 'huge') {
    return Array.from({ length: 1020 }, (_, i) => ({
      ...worstItems[i % worstItems.length],
      title: `#${i + 1} ${worstItems[i % worstItems.length].title}`,
    }));
  }
  return worstItems;
}
