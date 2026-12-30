import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type {
  CanvasDocument,
  CanvasObject,
  TextCanvasObject,
  CardTemplate,
} from '../types/card';
import { getDocumentColors, replaceDocumentColor } from '../utils/documentColors';
import { PRESET_TEMPLATES } from '../data/templates';
import { ASSET_AVATARS, ASSET_STICKERS } from '../data/canvasAssets';
import {
  createBlankCanvas,
  createTextObject,
  createImageObject,
  createShapeObject,
  createObjectId,
  templateToCanvasDoc,
  CANVAS_DIMENSION_PRESETS,
  DEFAULT_CANVAS_FONT_FAMILY,
  resolveCanvasFontFamily,
} from '../utils/canvasBuilder';
import {
  loadAllFontsFromIndexedDB,
  registerAndSaveCustomFont,
  type StoredCustomFont,
} from '../services/customFontManager';
import { MyFontsModal } from '../components/MyFontsModal';
import { UnifiedCardThumbnail } from '../components/UnifiedCardThumbnail';
import { FallbackImage } from '../components/FallbackImage';
import { displayTitle, formatCount, pluralize } from '../utils/textDisplay';
import { getCardGlowStyle, setCardGlowEnabled, useCardGlowEnabled } from '../utils/cardGlow';
import { pickColorWithEyedropper, extractPaletteFromImage } from '../utils/colorExtractor';
import { updatePageSEO } from '../utils/seo';
import {
  sanitizeAndValidateCanvasDocument,
  sanitizeCanvasObject,
  sanitizeColor,
  safeJsonParse,
} from '../services/schemaValidator';
import {
  validateAndSanitizeImageFile,
  dataUrlToBlob,
} from '../services/imageSecurity';
import {
  safeLocalStorageGet,
  safeLocalStorageSet,
  safeLocalStorageRemove,
} from '../services/storageManager';
import { toPng, toJpeg, toCanvas } from 'html-to-image';
import {
  Type,
  Image as ImageIcon,
  Square,
  Circle,
  Star,
  Heart,
  Minus,
  Layers,
  Lightbulb,
  Sliders,
  Undo2,
  Redo2,
  Download,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  Check,
  Grid,
  Upload,
  ChevronDown,
  LayoutTemplate,
  FilePlus,
  QrCode,
  Barcode,
  Award,
  BookOpen,
  Volume2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  Crop,
  Sun,
  Moon,
  Box,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
  X,
  Maximize2,
  Pipette,
  Smile,
} from '../components/icons/faIcons';
import { processImageFilter } from '../utils/imageFilters';
import { generateQrCodeSvg, generateBarcodeSvg } from '../utils/qrBarcodeGenerator';
import { MediaImportModal, type MediaResult } from '../components/MediaImportModal';
import { removeLayerBackgroundOffline } from '../engines/canvasPhotoOperations';
import {
  detectMaxCanvasDimension,
  MAX_SAFE_CANVAS_AREA,
} from '../engines/ultraHdExportEngine';
import {
  autoAlignLayersInGrid,
  normalizeTemplateDimensions,
} from '../engines/canvasGridAndDimensionEngine';
import {
  updateWorkspaceAmbientBackdrop,
} from '../engines/ambientStageEngine';
import type { ThreeCardPreviewController } from '../engines/threeCardStage';
import { ThreeDPreviewControls } from '../components/ThreeDPreviewControls';
import {
  buildSafeFontEmbedCSS,
  getBrandedExportFilename,
  exportThreeDimensionalCardPNG,
  triggerBrandedBlobDownload,
} from '../engines/brandedExportAndThreePng';
import {
  saveProjectLocally,
  loadAllProjectsLocally,
  deleteProjectLocally,
  type SavedProject,
} from '../services/localProjectStore';
import type { ImageFilterPreset, ImageClipMask } from '../types/card';
import {
  getCanvasDocForBreakUi,
  getCustomFontsForBreakUi,
  getSavedProjectsForBreakUi,
  getTemplatesForBreakUi,
  useBreakUiMode,
} from '../dev/breakUiFixtures';

interface CanvasEditorViewProps {
  theme?: 'dark' | 'light';
  onNavigateHome?: () => void;
  onEditingSheetChange?: (isOpen: boolean) => void;
  onToggleTheme?: () => void;
}

const STORAGE_KEY = 'aesthetic_canvas_editor_draft_v2';
const LEGACY_STORAGE_KEY = 'aesthetic_canvas_editor_draft_v1';
const MAX_HISTORY = 40;

const getCanvasDefaultTextColor = (background?: string, muted = false): string => {
  if (!background) return muted ? '#756d62' : '#24211b';

  const hex = background.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if (!hex) return muted ? '#756d62' : '#24211b';

  const normalized = hex.length === 3
    ? hex.split('').map((part) => `${part}${part}`).join('')
    : hex;
  const channels = [0, 2, 4].map((offset) => parseInt(normalized.slice(offset, offset + 2), 16) / 255);
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luminance > 0.45) return muted ? '#756d62' : '#24211b';
  return muted ? '#bcb5aa' : '#f4ede4';
};

const CANVAS_FONT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: DEFAULT_CANVAS_FONT_FAMILY, label: 'System Sans (Local)' },
  { value: "'Plus Jakarta Sans', sans-serif", label: 'Plus Jakarta Sans (Geometric)' },
  { value: "'Funnel Sans', sans-serif", label: 'Funnel Sans (Display Sans)' },
  { value: "'Space Grotesk', sans-serif", label: 'Space Grotesk (Modernist)' },
  { value: "'Syne', sans-serif", label: 'Syne (Avant-Garde)' },
  { value: "'Unbounded', sans-serif", label: 'Unbounded (Wide Display)' },
  { value: "'Murecho', sans-serif", label: 'Murecho (Japanese + Latin)' },
  { value: "'Newsreader', Georgia, serif", label: 'Newsreader (Editorial Serif)' },
  { value: "'Playfair Display', Georgia, serif", label: 'Playfair Display (Display Serif)' },
  { value: "'Instrument Serif', Georgia, serif", label: 'Instrument Serif (Condensed)' },
  { value: "'Cormorant Garamond', Georgia, serif", label: 'Cormorant Garamond (Classic Serif)' },
  { value: "'JetBrains Mono', monospace", label: 'JetBrains Mono (Technical)' },
  { value: "'Space Mono', monospace", label: 'Space Mono (Archival Mono)' },
  { value: "'VT323', monospace", label: 'VT323 (Pixel Terminal)' },
  { value: "'Caveat', cursive", label: 'Caveat (Handwritten)' },
  { value: "'Reenie Beanie', cursive", label: 'Reenie Beanie (Sketch)' },
  { value: "'Fredoka', sans-serif", label: 'Fredoka (Groovy Bubble)' },
  { value: "'Anton', sans-serif", label: 'Anton (Tall Condensed)' },
  { value: "'Noto Sans Devanagari', sans-serif", label: 'Devanagari Display' },
];

const isDocumentCollapsed = (d: CanvasDocument): boolean => {
  if (!d || !d.objects || d.objects.length === 0) return false;
  return d.objects.every((o) => o.width < 12 && o.height < 12);
};

const toHex6 = (value: string | undefined, fallback = '#191715'): string => {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
};

export const CanvasEditorView: React.FC<CanvasEditorViewProps> = ({
  theme = 'dark',
  onEditingSheetChange,
  onToggleTheme,
}) => {
  const [mobileAddSheetOpen, setMobileAddSheetOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const addMenuRef = useRef<HTMLDetailsElement>(null);
  const viewMenuRef = useRef<HTMLDetailsElement>(null);
  const moreMenuRef = useRef<HTMLDetailsElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const isLight = theme === 'light';
  const cardGlow = useCardGlowEnabled();

  // ───────────────────────────────────────────────────────────────────────────
  // STATE & DOCUMENT MODEL
  // ───────────────────────────────────────────────────────────────────────────

  // Initialize document from URL param (?template= or ?blank=true) or localStorage draft
  const [doc, setDoc] = useState<CanvasDocument>(() => {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const tmplId = params?.get('template') ?? null;
    const isBlank = params?.get('blank') === 'true';

    if (tmplId) {
      const found = PRESET_TEMPLATES.find((t) => t.id === tmplId);
      if (found) {
        return templateToCanvasDoc(found);
      }
    }

    if (isBlank) {
      return createBlankCanvas();
    }

    if (!isBlank) {
      const saved = safeLocalStorageGet(STORAGE_KEY) || safeLocalStorageGet(LEGACY_STORAGE_KEY);
      if (saved) {
        try {
          const parsed = safeJsonParse(saved);
          const sanitized = sanitizeAndValidateCanvasDocument(parsed);
          if (sanitized && sanitized.objects.length > 0) {
            // Check if draft was collapsed by the previous dimension compounding bug
            if (isDocumentCollapsed(sanitized)) {
              // Try to find the original template and restore it cleanly
              const matchedTemplate = PRESET_TEMPLATES.find(
                (t) =>
                  t.title.toLowerCase().trim() === sanitized.title?.toLowerCase().trim() ||
                  t.id === sanitized.id
              );
              if (matchedTemplate) {
                return templateToCanvasDoc(matchedTemplate);
              }
              // Keep custom compositions intact. The collapse heuristic is only safe
              // when we can restore a known template with its original geometry.
              return sanitized;
            }
            return sanitized;
          }
        } catch {
          // ignore corrupted draft
        }
      }
    }

    // Default to the first preset template or blank
    const defaultTmpl = PRESET_TEMPLATES[0];
    return defaultTmpl ? templateToCanvasDoc(defaultTmpl) : createBlankCanvas();
  });

  // Selection
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Undo / Redo history (ref-mirrored so rapid sequential commits stay atomic)
  const [history, setHistory] = useState<CanvasDocument[]>([doc]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const historyRef = useRef<CanvasDocument[]>([doc]);
  const historyIndexRef = useRef<number>(0);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);

  // Viewport / Zoom & Stage Toggles
  const [zoom, setZoom] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [ambientModeEnabled, setAmbientModeEnabled] = useState<boolean>(false);
  const [is3DMode, setIs3DMode] = useState<boolean>(false);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'inspector' | 'layers' | 'recycle' | 'templates'>('inspector');
  const [layerViewMode, setLayerViewMode] = useState<'folders' | 'flat'>('folders');
  const [folderOpen, setFolderOpen] = useState({
    photo: true,
    text: true,
    accents: true,
    frame: true,
  });

  // Natural-Language Quick Command Bar State (Leftover Item 5)
  const [quickCommandText, setQuickCommandText] = useState('');
  const [quickCommandOpen, setQuickCommandOpen] = useState(false);

  // Saved Clips & Recycle Drawer (Leftover Item 6)
  const [savedClips, setSavedClips] = useState<CanvasObject[]>(() => {
    try {
      const stored = safeLocalStorageGet('aesthetic_recycled_clips');
      if (stored) {
        const parsed = safeJsonParse<unknown[]>(stored);
        if (Array.isArray(parsed)) {
          return parsed
            .map((item, idx) => sanitizeCanvasObject(item, idx))
            .filter((o): o is CanvasObject => o !== null);
        }
      }
    } catch {
      // Fallback
    }
    return [
      {
        id: 'clip-star-seal',
        name: '★ Holographic Pass Seal',
        type: 'shape',
        shape: 'star',
        x: 40,
        y: 40,
        width: 64,
        height: 64,
        rotation: 0,
        opacity: 0.9,
        fill: '#fcd535',
        stroke: '#000000',
        strokeWidth: 2,
        borderRadius: 0,
        zIndex: 20,
        locked: false,
        visible: true,
      },
      {
        id: 'clip-barcode',
        name: 'Verified 90s Barcode Strip',
        type: 'image',
        src: generateBarcodeSvg('VERIFIED-ACCESS-2026', { fill: '#ffffff' }),
        x: 40,
        y: 40,
        width: 220,
        height: 48,
        naturalWidth: 220,
        naturalHeight: 48,
        rotation: 0,
        opacity: 0.85,
        objectFit: 'contain',
        borderRadius: 4,
        zIndex: 21,
        locked: false,
        visible: true,
      },
    ];
  });

  // Modals & Drawers
  const [templateDrawerOpen, setTemplateDrawerOpen] = useState(false);

  useEffect(() => {
    onEditingSheetChange?.(mobileAddSheetOpen || mobileInspectorOpen || templateDrawerOpen);
  }, [mobileAddSheetOpen, mobileInspectorOpen, templateDrawerOpen, onEditingSheetChange]);

  // BUG 8 FIX: Run zoomToFitViewport unconditionally on all devices and window resize
  const handleFitToScreen = useCallback(() => {
    if (!canvasContainerRef.current) return;
    const container = canvasContainerRef.current;
    const paddingX = window.innerWidth < 640 ? 20 : 64;
    const paddingY = window.innerWidth < 640 ? 36 : 64;
    const availableWidth = container.clientWidth - paddingX;
    const availableHeight = container.clientHeight - paddingY;
    if (availableWidth <= 0 || availableHeight <= 0) return;

    const safeW = Number.isFinite(doc.canvasWidth) && doc.canvasWidth > 0 ? doc.canvasWidth : 960;
    const safeH = Number.isFinite(doc.canvasHeight) && doc.canvasHeight > 0 ? doc.canvasHeight : 600;
    const scaleX = availableWidth / safeW;
    const scaleY = availableHeight / safeH;
    const fitScale = Math.min(scaleX, scaleY, 1.0);
    setZoom(Number(Math.max(0.18, fitScale).toFixed(2)));
  }, [doc.canvasWidth, doc.canvasHeight]);

  useEffect(() => {
    const timer = setTimeout(handleFitToScreen, 120);
    window.addEventListener('resize', handleFitToScreen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleFitToScreen);
    };
  }, [doc.canvasWidth, doc.canvasHeight, handleFitToScreen]);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Draft inputs for custom canvas dimensions so typing multi-digit values does not clamp mid-keystroke
  const [customWidthDraft, setCustomWidthDraft] = useState(String(doc.canvasWidth));
  const [customHeightDraft, setCustomHeightDraft] = useState(String(doc.canvasHeight));
  useEffect(() => {
    setCustomWidthDraft(String(doc.canvasWidth));
    setCustomHeightDraft(String(doc.canvasHeight));
  }, [doc.canvasWidth, doc.canvasHeight]);

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (addMenuRef.current && addMenuRef.current.hasAttribute('open') && !addMenuRef.current.contains(target)) {
        addMenuRef.current.removeAttribute('open');
      }
      if (viewMenuRef.current && viewMenuRef.current.hasAttribute('open') && !viewMenuRef.current.contains(target)) {
        viewMenuRef.current.removeAttribute('open');
      }
      if (moreMenuRef.current && moreMenuRef.current.hasAttribute('open') && !moreMenuRef.current.contains(target)) {
        moreMenuRef.current.removeAttribute('open');
      }
      if (exportDropdownOpen && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setExportDropdownOpen(false);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, [exportDropdownOpen]);

  const [customFonts, setCustomFonts] = useState<StoredCustomFont[]>([]);
  const [fontModalOpen, setFontModalOpen] = useState(false);
  const [extractedImageColors, setExtractedImageColors] = useState<string[]>([]);
  const fontUploadInputRef = useRef<HTMLInputElement>(null);
  const breakUiMode = useBreakUiMode();
  const demoDocRef = useRef<CanvasDocument | null>(null);
  const prevBreakUiModeRef = useRef(breakUiMode);
  const activeTemplates = useMemo(
    () => (import.meta.env && import.meta.env.DEV ? getTemplatesForBreakUi(PRESET_TEMPLATES, breakUiMode) : PRESET_TEMPLATES),
    [breakUiMode]
  );

  useEffect(() => {
    loadAllFontsFromIndexedDB().then(setCustomFonts);
  }, [fontModalOpen]);

  useEffect(() => {
    if (!import.meta.env || !import.meta.env.DEV) return;
    if (!demoDocRef.current) {
      demoDocRef.current = docRef.current;
    }
    if (breakUiMode === 'demo' && prevBreakUiModeRef.current === 'demo') return;
    prevBreakUiModeRef.current = breakUiMode;
    setSelectedId(null);
    if (breakUiMode === 'demo') {
      const demoDoc = demoDocRef.current;
      setDoc(demoDoc);
      docRef.current = demoDoc;
      historyRef.current = [demoDoc];
      historyIndexRef.current = 0;
      setHistory([demoDoc]);
      setHistoryIndex(0);
      loadAllProjectsLocally().then(setSavedProjects).catch(() => setSavedProjects([]));
      loadAllFontsFromIndexedDB().then(setCustomFonts);
      return;
    }
    const nextDoc = getCanvasDocForBreakUi(breakUiMode);
    if (!nextDoc) return;
    setDoc(nextDoc);
    docRef.current = nextDoc;
    historyRef.current = [nextDoc];
    historyIndexRef.current = 0;
    setHistory([nextDoc]);
    setHistoryIndex(0);
    setSavedProjects(getSavedProjectsForBreakUi(breakUiMode));
    setCustomFonts(getCustomFontsForBreakUi(breakUiMode));
  }, [breakUiMode]);

  const handleCustomFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const meta = await registerAndSaveCustomFont(file);
      setCustomFonts((prev) => [meta, ...prev.filter((f) => f.familyName !== meta.familyName)]);
      if (selectedId) {
        updateObject(selectedId, { fontFamily: meta.familyName });
      }
      setToastMessage(`Font "${meta.familyName.replace('Custom_', '').replace(/_/g, ' ')}" registered`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err: any) {
      setToastMessage(err?.message || 'Failed to upload font');
      setTimeout(() => setToastMessage(null), 3000);
    }
    e.target.value = '';
  };

  // Template Picker Search & Filter State
  const [templateSearchQuery, setTemplateSearchQuery] = useState('');
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState<
    'all' | 'pinterest' | 'id-card' | 'poster' | 'vintage' | 'minimal'
  >('all');
  const TEMPLATES_PAGE_SIZE = 36;
  const SAVED_EDITS_PAGE_SIZE = 24;
  const [visibleTemplatesCount, setVisibleTemplatesCount] = useState(TEMPLATES_PAGE_SIZE);
  const [visibleSavedCount, setVisibleSavedCount] = useState(SAVED_EDITS_PAGE_SIZE);
  useEffect(() => {
    setVisibleTemplatesCount(TEMPLATES_PAGE_SIZE);
  }, [templateCategoryFilter, templateSearchQuery, breakUiMode]);
  useEffect(() => {
    setVisibleSavedCount(SAVED_EDITS_PAGE_SIZE);
  }, [breakUiMode]);

  // Filtered Templates for Template Library Modal
  const isPinterestTemplate = useCallback((tmpl: CardTemplate) => {
    return Boolean(
      tmpl.tags?.includes('pinterest') ||
      tmpl.id.includes('pinterest') ||
      tmpl.tag?.toLowerCase().includes('pinterest') ||
      tmpl.categoryLabel?.toLowerCase().includes('pinterest')
    );
  }, []);

  const templateCategoryCounts = useMemo(() => {
    let pinterest = 0;
    let idCard = 0;
    let poster = 0;
    let vintage = 0;
    let minimal = 0;

    for (const tmpl of activeTemplates) {
      if (isPinterestTemplate(tmpl)) pinterest++;
      if (tmpl.category === 'id-card' || tmpl.tags?.includes('id-card') || tmpl.tags?.includes('badge') || tmpl.tags?.includes('passport')) idCard++;
      if (tmpl.category === 'poster' || tmpl.tags?.includes('poster')) poster++;
      if (tmpl.category === 'vintage' || tmpl.theme.category === 'vintage' || tmpl.tags?.includes('vintage') || tmpl.tags?.includes('retro')) vintage++;
      if (tmpl.theme.category === 'minimal' || tmpl.tags?.includes('minimal') || tmpl.tags?.includes('modern')) minimal++;
    }

    return { all: activeTemplates.length, pinterest, idCard, poster, vintage, minimal };
  }, [activeTemplates, isPinterestTemplate]);

  const filteredTemplates = useMemo(() => {
    return activeTemplates.filter((tmpl) => {
      if (templateCategoryFilter === 'pinterest' && !isPinterestTemplate(tmpl)) return false;
      if (templateCategoryFilter === 'id-card') {
        const isId = tmpl.category === 'id-card' || tmpl.tags?.includes('id-card') || tmpl.tags?.includes('badge') || tmpl.tags?.includes('passport');
        if (!isId) return false;
      }
      if (templateCategoryFilter === 'poster') {
        const isPoster = tmpl.category === 'poster' || tmpl.tags?.includes('poster');
        if (!isPoster) return false;
      }
      if (templateCategoryFilter === 'vintage') {
        const isVintage = tmpl.category === 'vintage' || tmpl.theme.category === 'vintage' || tmpl.tags?.includes('vintage') || tmpl.tags?.includes('retro');
        if (!isVintage) return false;
      }
      if (templateCategoryFilter === 'minimal') {
        const isMinimal = tmpl.theme.category === 'minimal' || tmpl.tags?.includes('minimal') || tmpl.tags?.includes('modern');
        if (!isMinimal) return false;
      }

      if (templateSearchQuery.trim()) {
        const q = templateSearchQuery.toLowerCase().trim();
        const matchTitle = tmpl.title.toLowerCase().includes(q);
        const matchTag = tmpl.tag.toLowerCase().includes(q);
        const matchBadge = tmpl.badge.toLowerCase().includes(q);
        const matchCategory = tmpl.categoryLabel.toLowerCase().includes(q);
        const matchQuote = tmpl.quote?.toLowerCase().includes(q);
        const matchTags = tmpl.tags?.some((t) => t.toLowerCase().includes(q));
        const matchDesc = tmpl.description?.toLowerCase().includes(q);
        if (!matchTitle && !matchTag && !matchBadge && !matchCategory && !matchQuote && !matchTags && !matchDesc) {
          return false;
        }
      }

      return true;
    });
  }, [activeTemplates, templateCategoryFilter, templateSearchQuery, isPinterestTemplate]);

  // Direct Inline Text Editing state (Canva-style)
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const pendingReplaceLayerIdRef = useRef<string | null>(null);

  // Synchronous document ref to eradicate stale closures and coordinate drift during drag
  const docRef = useRef<CanvasDocument>(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  // Snap guides overlay state
  const [snapGuides, setSnapGuides] = useState<Array<{ orientation: 'x' | 'y'; pos: number }>>([]);

  // Stamps & Accents drawer state
  const [stampsDrawerOpen, setStampsDrawerOpen] = useState(false);

  // Book & Music import modal
  const [mediaModalOpen, setMediaModalOpen] = useState(false);

  // References
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const canvasElementRef = useRef<HTMLDivElement>(null);
  const threeMountRef = useRef<HTMLDivElement>(null);
  const threeCleanupRef = useRef<ThreeCardPreviewController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);

  // Mandatory separation: the canvas workspace background NEVER changes with the artwork palette.
  // It remains strictly pinned to the application UI color tokens (--app-bg / #101114).
  useEffect(() => {
    updateWorkspaceAmbientBackdrop(
      canvasContainerRef.current,
      ambientModeEnabled,
      isLight
    );
  }, [ambientModeEnabled, isLight]);

  // Sync 3D physical card stage (Three.js) with debouncing and in-place texture reuse
  useEffect(() => {
    if (!is3DMode || !threeMountRef.current || !canvasElementRef.current) {
      if (threeCleanupRef.current) {
        threeCleanupRef.current();
        threeCleanupRef.current = null;
      }
      return;
    }

    let isMounted = true;
    const timer = setTimeout(async () => {
      const safeW = Number.isFinite(doc.canvasWidth) && doc.canvasWidth > 0 ? doc.canvasWidth : 960;
      const safeH = Number.isFinite(doc.canvasHeight) && doc.canvasHeight > 0 ? doc.canvasHeight : 600;
      const previewPixelRatio = Math.max(
        0.25,
        Math.min(1.5, Math.sqrt(MAX_SAFE_CANVAS_AREA / Math.max(1, safeW * safeH)))
      );
      try {
        if (!canvasElementRef.current) return;
        const textObjs = doc.objects.filter((o): o is TextCanvasObject => o.type === 'text');
        const usedFamilies = textObjs.map((o) => resolveCanvasFontFamily(o.fontFamily));
        const docText = textObjs.map((o) => o.text).join('');
        const fontEmbedCSS = await buildSafeFontEmbedCSS(customFonts, usedFamilies, docText);
        const rawDataUrl = await toPng(canvasElementRef.current, { pixelRatio: previewPixelRatio, fontEmbedCSS });
        if (!isMounted) return;
        const img = new Image();
        img.onerror = () => {
          if (isMounted) {
            setIs3DMode(false);
            showToast('3D preview could not render this card.');
          }
        };
        img.onload = async () => {
          if (!isMounted || !threeMountRef.current) return;
          try {
            const offCanvas = document.createElement('canvas');
            offCanvas.width = Math.max(1, img.width);
            offCanvas.height = Math.max(1, img.height);
            const ctx = offCanvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0);

            if (threeCleanupRef.current) {
              threeCleanupRef.current.updateTexture(offCanvas, 'cotton-rag-300gsm');
            } else {
              const { createThreeCardPreviewScene } = await import('../engines/threeCardStage');
              if (!isMounted || !threeMountRef.current) return;
              threeCleanupRef.current = createThreeCardPreviewScene(
                threeMountRef.current,
                offCanvas,
                safeW,
                safeH,
                'cotton-rag-300gsm'
              );
            }
          } catch (threeErr) {
            console.error('Three.js scene init failed:', threeErr);
            if (isMounted) {
              setIs3DMode(false);
              showToast('3D preview is unavailable in this browser.');
            }
          }
        };
        img.src = rawDataUrl;
      } catch (err) {
        console.error('Three.js canvas init fallback', err);
        if (!isMounted || !threeMountRef.current) return;
        try {
          const offCanvas = document.createElement('canvas');
          offCanvas.width = 600;
          offCanvas.height = Math.max(100, Math.min(2000, Math.round(600 * (safeH / safeW))));
          const ctx = offCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = sanitizeColor(doc.background, '#191715');
            ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);
            ctx.strokeStyle = '#c69d78';
            ctx.lineWidth = 4;
            ctx.strokeRect(16, 16, offCanvas.width - 32, offCanvas.height - 32);
          }
          if (threeCleanupRef.current) {
            threeCleanupRef.current.updateTexture(offCanvas, 'cotton-rag-300gsm');
          } else {
            const { createThreeCardPreviewScene } = await import('../engines/threeCardStage');
            if (!isMounted || !threeMountRef.current) return;
            threeCleanupRef.current = createThreeCardPreviewScene(
              threeMountRef.current,
              offCanvas,
              safeW,
              safeH,
              'cotton-rag-300gsm'
            );
          }
        } catch (threeErr) {
          console.error('Three.js fallback failed:', threeErr);
          if (isMounted) {
            setIs3DMode(false);
            showToast('3D preview is unavailable in this browser.');
          }
        }
      }
    }, 180);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [is3DMode, doc.canvasWidth, doc.canvasHeight, doc.objects, doc.background, customFonts]);

  useEffect(() => {
    return () => {
      if (threeCleanupRef.current) {
        threeCleanupRef.current();
        threeCleanupRef.current = null;
      }
    };
  }, []);

  // Offline AI Background Removal state
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgProgress, setBgProgress] = useState(0);

  // Drag & Transform Tracking state
  const dragRef = useRef<{
    isDragging: boolean;
    isResizing: boolean;
    isRotating: boolean;
    targetId: string | null;
    handle: string | null;
    startX: number;
    startY: number;
    startObjX: number;
    startObjY: number;
    startWidth: number;
    startHeight: number;
    startRotation: number;
    centerX: number;
    centerY: number;
  }>({
    isDragging: false,
    isResizing: false,
    isRotating: false,
    targetId: null,
    handle: null,
    startX: 0,
    startY: 0,
    startObjX: 0,
    startObjY: 0,
    startWidth: 0,
    startHeight: 0,
    startRotation: 0,
    centerX: 0,
    centerY: 0,
  });

  // Selected Object helper
  const selectedObject = useMemo(() => {
    return doc.objects.find((o) => o.id === selectedId) || null;
  }, [doc.objects, selectedId]);

  const sortedObjects = useMemo(() => {
    return doc.objects.slice().sort((a, b) => a.zIndex - b.zIndex);
  }, [doc.objects]);

  // Toast notifier
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // SEO
  useEffect(() => {
    updatePageSEO({
      title: 'Canvas Studio: Multi-Layer Card & ID Pass Editor - ACG',
      description:
        'Multi-layer canvas editor for custom aesthetic ID cards, travel licenses, scrapbook notes, and badges. Arrange layers and export locally.',
      canonicalPath: '/canvas',
      ogType: 'website',
    });
  }, []);

  // Persist draft to localStorage (debounced; skipped when dev break-ui stress fixture is active)
  useEffect(() => {
    if (import.meta.env && import.meta.env.DEV && breakUiMode !== 'demo') return;
    const timeout = setTimeout(() => {
      const res = safeLocalStorageSet(STORAGE_KEY, JSON.stringify(doc));
      if (res.quotaExceeded) {
        showToast('Storage quota reached. Consider removing high-res photos.');
      }
    }, 500);
    return () => clearTimeout(timeout);
  }, [doc, breakUiMode]);

  // ───────────────────────────────────────────────────────────────────────────
  // HISTORY & STATE MANAGEMENT
  // ───────────────────────────────────────────────────────────────────────────

  const commitDocumentChange = useCallback((newDoc: CanvasDocument) => {
    setDoc(newDoc);
    docRef.current = newDoc;
    const truncated = historyRef.current.slice(0, historyIndexRef.current + 1);
    const nextHistory = [...truncated, newDoc];
    if (nextHistory.length > MAX_HISTORY) {
      nextHistory.shift();
    }
    const nextIndex = nextHistory.length - 1;
    historyRef.current = nextHistory;
    historyIndexRef.current = nextIndex;
    setHistory(nextHistory);
    setHistoryIndex(nextIndex);
  }, []);

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      const nextIndex = historyIndexRef.current - 1;
      const targetDoc = historyRef.current[nextIndex];
      if (!targetDoc) return;
      historyIndexRef.current = nextIndex;
      setHistoryIndex(nextIndex);
      setDoc(targetDoc);
      docRef.current = targetDoc;
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      const nextIndex = historyIndexRef.current + 1;
      const targetDoc = historyRef.current[nextIndex];
      if (!targetDoc) return;
      historyIndexRef.current = nextIndex;
      setHistoryIndex(nextIndex);
      setDoc(targetDoc);
      docRef.current = targetDoc;
    }
  }, []);

  // Load saved projects + support ?project=<id> reopening
  useEffect(() => {
    loadAllProjectsLocally()
      .then((projects) => {
        setSavedProjects(projects);
        const params = new URLSearchParams(window.location.search);
        const projId = params.get('project');
        if (projId) {
          const match = projects.find((p) => p.id === projId && p.type === 'canvas');
          const restored = match ? sanitizeAndValidateCanvasDocument(match.data) : null;
          if (restored) {
            commitDocumentChange(restored);
          }
        }
      })
      .catch(() => {
        setSavedProjects([]);
      });
  }, [commitDocumentChange]);

  const handleSaveCurrentProject = useCallback(async () => {
    const current = docRef.current;
    try {
      await saveProjectLocally({
        id: current.id,
        title: current.title || 'Untitled Card',
        type: 'canvas',
        aspectRatio: `${current.canvasWidth}:${current.canvasHeight}`,
        updatedAt: Date.now(),
        data: current,
      });
      const updated = await loadAllProjectsLocally();
      setSavedProjects(updated);
      showToast(`Saved "${current.title || 'Untitled Card'}" to Saved Edits`);
    } catch (err: any) {
      showToast(err?.message || 'Could not save card locally');
    }
  }, []);

  // ───────────────────────────────────────────────────────────────────────────
  // OBJECT ACTIONS
  // ───────────────────────────────────────────────────────────────────────────

  const updateObject = useCallback(
    (id: string, updates: Partial<CanvasObject>, commit = true) => {
      const currentDoc = docRef.current;
      const nextDoc: CanvasDocument = {
        ...currentDoc,
        updatedAt: new Date().toISOString(),
        objects: currentDoc.objects.map((obj) => {
          if (obj.id === id) {
            return { ...obj, ...updates } as CanvasObject;
          }
          return obj;
        }),
      };
      docRef.current = nextDoc;

      if (commit) {
        commitDocumentChange(nextDoc);
      } else {
        setDoc(nextDoc); // intermediate drag update
      }
    },
    [commitDocumentChange]
  );

  const addObject = useCallback(
    (newObj: CanvasObject) => {
      const currentDoc = docRef.current;
      if (currentDoc.objects.length >= 500) {
        showToast('Layer limit reached (500). Delete unused layers first.');
        return;
      }
      // Set zIndex to top
      const maxZ = currentDoc.objects.reduce((max, o) => Math.max(max, o.zIndex), 0);
      newObj.zIndex = maxZ + 1;

      const nextDoc: CanvasDocument = {
        ...currentDoc,
        updatedAt: new Date().toISOString(),
        objects: [...currentDoc.objects, newObj],
      };
      commitDocumentChange(nextDoc);
      setSelectedId(newObj.id);
      setActiveSidebarTab('inspector');
    },
    [commitDocumentChange]
  );

  const deleteObject = useCallback(
    (id: string) => {
      const currentDoc = docRef.current;
      const nextDoc: CanvasDocument = {
        ...currentDoc,
        updatedAt: new Date().toISOString(),
        objects: currentDoc.objects.filter((o) => o.id !== id),
      };
      commitDocumentChange(nextDoc);
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId, commitDocumentChange]
  );

  const duplicateObject = useCallback(
    (id: string) => {
      const currentDoc = docRef.current;
      if (currentDoc.objects.length >= 500) {
        showToast('Layer limit reached (500). Delete unused layers first.');
        return;
      }
      const target = currentDoc.objects.find((o) => o.id === id);
      if (!target) return;

      const maxZ = currentDoc.objects.reduce((max, o) => Math.max(max, o.zIndex), 0);
      const clone: CanvasObject = {
        ...JSON.parse(JSON.stringify(target)),
        id: createObjectId(target.type),
        name: `${target.name} Copy`,
        x: target.x + 24,
        y: target.y + 24,
        zIndex: maxZ + 1,
      };

      const nextDoc: CanvasDocument = {
        ...currentDoc,
        updatedAt: new Date().toISOString(),
        objects: [...currentDoc.objects, clone],
      };
      commitDocumentChange(nextDoc);
      setSelectedId(clone.id);
    },
    [commitDocumentChange]
  );

  // Layer ordering (clones objects so history snapshots stay immutable and normalizes zIndex)
  const reorderObject = useCallback(
    (id: string, direction: 'front' | 'back' | 'up' | 'down') => {
      const currentDoc = docRef.current;
      const sorted = currentDoc.objects
        .map((o) => ({ ...o }))
        .sort((a, b) => a.zIndex - b.zIndex);
      const index = sorted.findIndex((o) => o.id === id);
      if (index === -1) return;

      const [moved] = sorted.splice(index, 1);
      let targetIndex = index;
      if (direction === 'up') targetIndex = Math.min(sorted.length, index + 1);
      else if (direction === 'down') targetIndex = Math.max(0, index - 1);
      else if (direction === 'front') targetIndex = sorted.length;
      else if (direction === 'back') targetIndex = 0;

      sorted.splice(targetIndex, 0, moved);
      const normalized = sorted.map((obj, idx) => ({ ...obj, zIndex: idx + 1 }));

      const nextDoc: CanvasDocument = {
        ...currentDoc,
        updatedAt: new Date().toISOString(),
        objects: normalized,
      };
      commitDocumentChange(nextDoc);
    },
    [commitDocumentChange]
  );

  // ───────────────────────────────────────────────────────────────────────────
  // POINTER COORDINATES & DRAG / RESIZE / ROTATE
  // ───────────────────────────────────────────────────────────────────────────

  const getCanvasCoords = useCallback(
    (e: React.PointerEvent | PointerEvent) => {
      if (!canvasElementRef.current) return { x: 0, y: 0 };
      const rect = canvasElementRef.current.getBoundingClientRect();
      const safeZoom = Number.isFinite(zoom) && zoom > 0.05 ? zoom : 1;
      return {
        x: (e.clientX - rect.left) / safeZoom,
        y: (e.clientY - rect.top) / safeZoom,
      };
    },
    [zoom]
  );

  const handleObjectPointerDown = (e: React.PointerEvent, obj: CanvasObject) => {
    e.stopPropagation();
    if (e.isPrimary === false) return;
    if (obj.locked) {
      setSelectedId(obj.id);
      return;
    }

    try {
      (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    setSelectedId(obj.id);
    const coords = getCanvasCoords(e);

    dragRef.current = {
      isDragging: true,
      isResizing: false,
      isRotating: false,
      targetId: obj.id,
      handle: null,
      startX: coords.x,
      startY: coords.y,
      startObjX: obj.x,
      startObjY: obj.y,
      startWidth: obj.width,
      startHeight: obj.height,
      startRotation: obj.rotation || 0,
      centerX: obj.x + obj.width / 2,
      centerY: obj.y + obj.height / 2,
    };
  };

  const handleResizeHandlePointerDown = (
    e: React.PointerEvent,
    handle: string,
    obj: CanvasObject
  ) => {
    e.stopPropagation();
    if (e.isPrimary === false || obj.locked) return;

    try {
      (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    const coords = getCanvasCoords(e);
    dragRef.current = {
      isDragging: false,
      isResizing: true,
      isRotating: false,
      targetId: obj.id,
      handle,
      startX: coords.x,
      startY: coords.y,
      startObjX: obj.x,
      startObjY: obj.y,
      startWidth: obj.width,
      startHeight: obj.height,
      startRotation: obj.rotation || 0,
      centerX: obj.x + obj.width / 2,
      centerY: obj.y + obj.height / 2,
    };
  };

  const handleRotateHandlePointerDown = (e: React.PointerEvent, obj: CanvasObject) => {
    e.stopPropagation();
    if (e.isPrimary === false || obj.locked) return;

    try {
      (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    const coords = getCanvasCoords(e);
    const centerX = obj.x + obj.width / 2;
    const centerY = obj.y + obj.height / 2;

    dragRef.current = {
      isDragging: false,
      isResizing: false,
      isRotating: true,
      targetId: obj.id,
      handle: 'rotate',
      startX: coords.x,
      startY: coords.y,
      startObjX: obj.x,
      startObjY: obj.y,
      startWidth: obj.width,
      startHeight: obj.height,
      startRotation: obj.rotation || 0,
      centerX,
      centerY,
    };
  };

  // 6-Button Quick Alignment Handlers
  const handleAlign = (alignment: 'left' | 'hcenter' | 'right' | 'top' | 'vmiddle' | 'bottom') => {
    if (!selectedId || !selectedObject) return;
    const w = selectedObject.width;
    const h = selectedObject.height;

    switch (alignment) {
      case 'left':
        updateObject(selectedId, { x: 0 });
        showToast('Aligned layer left');
        break;
      case 'hcenter':
        updateObject(selectedId, { x: Math.round((doc.canvasWidth - w) / 2) });
        showToast('Centered layer horizontally');
        break;
      case 'right':
        updateObject(selectedId, { x: doc.canvasWidth - w });
        showToast('Aligned layer right');
        break;
      case 'top':
        updateObject(selectedId, { y: 0 });
        showToast('Aligned layer top');
        break;
      case 'vmiddle':
        updateObject(selectedId, { y: Math.round((doc.canvasHeight - h) / 2) });
        showToast('Centered layer vertically');
        break;
      case 'bottom':
        updateObject(selectedId, { y: doc.canvasHeight - h });
        showToast('Aligned layer bottom');
        break;
    }
  };

  // Media auto-fill handler for /canvas
  const handleMediaImport = (item: MediaResult) => {
    const imgUrl = item.type === 'book' ? item.coverUrl : item.artworkUrl;
    if (imgUrl) {
      addObject(
        createImageObject(imgUrl, {
          name: `${item.title} Cover`,
          width: 220,
          height: 220,
          x: Math.round(doc.canvasWidth / 2 - 240),
          y: Math.round(doc.canvasHeight / 2 - 110),
          borderRadius: 12,
        })
      );
    }

    addObject(
      createTextObject({
        text: item.title,
        fontSize: 26,
        fontWeight: '700',
        x: Math.round(doc.canvasWidth / 2),
        y: Math.round(doc.canvasHeight / 2 - 80),
        width: 360,
        height: 60,
        color: getCanvasDefaultTextColor(doc.background),
      })
    );

    addObject(
      createTextObject({
        text: item.type === 'book' ? item.author : item.artist,
        fontSize: 16,
        fontWeight: '500',
        x: Math.round(doc.canvasWidth / 2),
        y: Math.round(doc.canvasHeight / 2 - 20),
        width: 360,
        height: 40,
        color: getCanvasDefaultTextColor(doc.background, true),
      })
    );

    if (item.year) {
      addObject(
        createShapeObject('rounded-rect', {
          name: 'Year Pill',
          fill: '#fcd535',
          x: Math.round(doc.canvasWidth / 2),
          y: Math.round(doc.canvasHeight / 2 + 30),
          width: 90,
          height: 26,
          borderRadius: 13,
        })
      );
      addObject(
        createTextObject({
          text: `EST. ${item.year}`,
          fontSize: 11,
          fontWeight: '700',
          x: Math.round(doc.canvasWidth / 2),
          y: Math.round(doc.canvasHeight / 2 + 30),
          width: 90,
          height: 26,
          align: 'center',
          color: '#000000',
        })
      );
    }

    showToast(`Imported ${item.title} onto canvas`);
  };

  // Listen for companion "Add to Card" event from StudioCompanion or staged sticker
  useEffect(() => {
    const handleAddMascotSticker = () => {
      const size = 120;
      addObject(
        createImageObject(ASSET_STICKERS.mochiCloud, {
          name: 'Mochi Cloud Sticker',
          width: size,
          height: size,
          x: Math.round(doc.canvasWidth / 2 - size / 2),
          y: Math.round(doc.canvasHeight / 2 - size / 2),
        })
      );
      showToast('Added Mochi Cloud to card');
    };

    window.addEventListener('acg:add-mascot-sticker', handleAddMascotSticker);

    // Also check if user staged a companion sticker before navigating to canvas
    const staged = safeLocalStorageGet('acg_staged_sticker');
    if (staged) {
      safeLocalStorageRemove('acg_staged_sticker');
      addObject(
        createImageObject(ASSET_STICKERS.mochiCloud, {
          name: 'Mochi Cloud Sticker',
          width: 120,
          height: 120,
          x: Math.round(doc.canvasWidth / 2 - 60),
          y: Math.round(doc.canvasHeight / 2 - 60),
        })
      );
      showToast('Pasted companion sticker onto card');
    }

    return () => window.removeEventListener('acg:add-mascot-sticker', handleAddMascotSticker);
  }, [doc.canvasWidth, doc.canvasHeight]);

  // Global pointer move & up handlers (Supports mouse, touch, and stylus)
  useEffect(() => {
    let animFrameId: number | null = null;
    let latestMove: { x: number; y: number; shiftKey: boolean } | null = null;

    const flushPointerMove = () => {
      animFrameId = null;
      const move = latestMove;
      const drag = dragRef.current;
      if (!move || (!drag.isDragging && !drag.isResizing && !drag.isRotating)) return;
      const activeId = drag.targetId || selectedId;
      if (!activeId) return;

      const deltaX = move.x - drag.startX;
      const deltaY = move.y - drag.startY;

      if (drag.isDragging) {
        let newX = drag.startObjX + deltaX;
        let newY = drag.startObjY + deltaY;

        // Snapping if grid enabled
        if (showGrid) {
          newX = Math.round(newX / 20) * 20;
          newY = Math.round(newY / 20) * 20;
        }

        // Magnetic Smart Snapping (Proximity <= 6px to canvas center & bounding edges)
        const SNAP_PROXIMITY = 6;
        const guides: Array<{ orientation: 'x' | 'y'; pos: number }> = [];

        const objW = drag.startWidth;
        const objH = drag.startHeight;

        // Proximity to Canvas Centers
        const canvasCenterX = Math.round(docRef.current.canvasWidth / 2);
        const canvasCenterY = Math.round(docRef.current.canvasHeight / 2);
        const objCenterX = newX + objW / 2;
        const objCenterY = newY + objH / 2;

        if (Math.abs(objCenterX - canvasCenterX) <= SNAP_PROXIMITY) {
          newX = canvasCenterX - objW / 2;
          guides.push({ orientation: 'x', pos: canvasCenterX });
        }
        if (Math.abs(objCenterY - canvasCenterY) <= SNAP_PROXIMITY) {
          newY = canvasCenterY - objH / 2;
          guides.push({ orientation: 'y', pos: canvasCenterY });
        }

        // Proximity to other visible layers
        for (const other of docRef.current.objects) {
          if (other.id === activeId || !other.visible) continue;

          if (Math.abs(newX - other.x) <= SNAP_PROXIMITY) {
            newX = other.x;
            guides.push({ orientation: 'x', pos: other.x });
          }
          if (Math.abs((newX + objW) - (other.x + other.width)) <= SNAP_PROXIMITY) {
            newX = other.x + other.width - objW;
            guides.push({ orientation: 'x', pos: other.x + other.width });
          }
          if (Math.abs(newY - other.y) <= SNAP_PROXIMITY) {
            newY = other.y;
            guides.push({ orientation: 'y', pos: other.y });
          }
          if (Math.abs((newY + objH) - (other.y + other.height)) <= SNAP_PROXIMITY) {
            newY = other.y + other.height - objH;
            guides.push({ orientation: 'y', pos: other.y + other.height });
          }
        }

        setSnapGuides((prev) => {
          if (
            prev.length === guides.length &&
            prev.every((g, i) => g.orientation === guides[i].orientation && g.pos === guides[i].pos)
          ) {
            return prev;
          }
          return guides;
        });
        updateObject(activeId, { x: Math.round(newX), y: Math.round(newY) }, false);
      } else if (drag.isResizing && drag.handle) {
        const h = drag.handle;
        const isCorner = h.length === 2;
        const currentObj = docRef.current.objects.find((o) => o.id === activeId);
        const isImage = currentObj?.type === 'image';
        const isShift = move.shiftKey;

        // Rotation-aware local transform
        const rad = ((drag.startRotation || 0) * Math.PI) / 180;
        const cos = Math.cos(-rad);
        const sin = Math.sin(-rad);
        const localDx = deltaX * cos - deltaY * sin;
        const localDy = deltaX * sin + deltaY * cos;

        let newWidth = drag.startWidth;
        let newHeight = drag.startHeight;

        if (h.includes('e')) newWidth = Math.max(20, Math.min(4096, drag.startWidth + localDx));
        if (h.includes('w')) newWidth = Math.max(20, Math.min(4096, drag.startWidth - localDx));
        if (h.includes('s')) newHeight = Math.max(20, Math.min(4096, drag.startHeight + localDy));
        if (h.includes('n')) newHeight = Math.max(20, Math.min(4096, drag.startHeight - localDy));

        // Lock aspect ratio for images or if shift is held on corner handle
        if (isCorner && (isImage || isShift) && drag.startWidth > 0 && drag.startHeight > 0) {
          const origRatio = drag.startWidth / drag.startHeight;
          if (Math.abs(localDx) > Math.abs(localDy)) {
            newHeight = Math.max(20, Math.min(4096, Math.round(newWidth / origRatio)));
          } else {
            newWidth = Math.max(20, Math.min(4096, Math.round(newHeight * origRatio)));
          }
        }

        // Center anchor shift in local coordinates
        const localCenterDx = (newWidth - drag.startWidth) * (h.includes('w') ? -0.5 : h.includes('e') ? 0.5 : 0);
        const localCenterDy = (newHeight - drag.startHeight) * (h.includes('n') ? -0.5 : h.includes('s') ? 0.5 : 0);

        // Transform center shift back to world space
        const cosW = Math.cos(rad);
        const sinW = Math.sin(rad);
        const worldCenterDx = localCenterDx * cosW - localCenterDy * sinW;
        const worldCenterDy = localCenterDx * sinW + localCenterDy * cosW;

        const newCenterX = drag.centerX + worldCenterDx;
        const newCenterY = drag.centerY + worldCenterDy;
        const newX = newCenterX - newWidth / 2;
        const newY = newCenterY - newHeight / 2;

        updateObject(
          activeId,
          {
            x: Math.round(newX),
            y: Math.round(newY),
            width: Math.round(newWidth),
            height: Math.round(newHeight),
          },
          false
        );
      } else if (drag.isRotating) {
        const rad = Math.atan2(move.y - drag.centerY, move.x - drag.centerX);
        let deg = Math.round((rad * 180) / Math.PI) - 90;
        if (deg < 0) deg += 360;
        // Snap to 15 degrees if shift key pressed
        if (move.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        }
        updateObject(activeId, { rotation: deg }, false);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag.isDragging && !drag.isResizing && !drag.isRotating) return;
      const coords = getCanvasCoords(e);
      latestMove = { x: coords.x, y: coords.y, shiftKey: e.shiftKey };
      if (animFrameId === null) {
        animFrameId = requestAnimationFrame(flushPointerMove);
      }
    };

    const finishPointerDrag = () => {
      latestMove = null;
      const drag = dragRef.current;
      if (drag.isDragging || drag.isResizing || drag.isRotating) {
        const targetObj = drag.targetId
          ? docRef.current.objects.find((o) => o.id === drag.targetId)
          : undefined;
        const didChange =
          !targetObj ||
          targetObj.x !== drag.startObjX ||
          targetObj.y !== drag.startObjY ||
          targetObj.width !== drag.startWidth ||
          targetObj.height !== drag.startHeight ||
          (targetObj.rotation || 0) !== drag.startRotation;

        drag.isDragging = false;
        drag.isResizing = false;
        drag.isRotating = false;
        drag.targetId = null;
        drag.handle = null;
        setSnapGuides((prev) => (prev.length === 0 ? prev : []));
        if (didChange) {
          commitDocumentChange(docRef.current);
        }
      }
    };

    const handlePointerUp = () => {
      if (animFrameId !== null) {
        cancelAnimationFrame(animFrameId);
        flushPointerMove();
      }
      finishPointerDrag();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      if (animFrameId !== null) cancelAnimationFrame(animFrameId);
      finishPointerDrag();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [showGrid, getCanvasCoords, updateObject, commitDocumentChange]);

  // Global Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmd = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement;
      if (
        editingTextId ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }

      if (isCmd && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (isCmd && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (isCmd && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedId) duplicateObject(selectedId);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          deleteObject(selectedId);
        }
      } else if (e.key === 'Escape') {
        setTemplateDrawerOpen(false);
        setStampsDrawerOpen(false);
        setExportDropdownOpen(false);
        setMobileAddSheetOpen(false);
        setMobileInspectorOpen(false);
        setQuickCommandOpen(false);
        setSelectedId(null);
      } else if (selectedId && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const targetObj = doc.objects.find((o) => o.id === selectedId);
        if (!targetObj || targetObj.locked) return;

        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -step;
        if (e.key === 'ArrowRight') dx = step;
        if (e.key === 'ArrowUp') dy = -step;
        if (e.key === 'ArrowDown') dy = step;

        updateObject(selectedId, { x: targetObj.x + dx, y: targetObj.y + dy });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingTextId, selectedId, doc.objects, handleUndo, handleRedo, duplicateObject, deleteObject, updateObject]);

  // ───────────────────────────────────────────────────────────────────────────
  // IMAGE UPLOAD HANDLER
  // ───────────────────────────────────────────────────────────────────────────

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;

    try {
      const sanitized = await validateAndSanitizeImageFile(file);
      const maxWidth = Math.min(docRef.current.canvasWidth * 0.45, 360);
      const maxHeight = Math.min(docRef.current.canvasHeight * 0.6, 360);
      const scale = Math.min(1, maxWidth / sanitized.width, maxHeight / sanitized.height);
      const w = Math.max(1, Math.round(sanitized.width * scale));
      const h = Math.max(1, Math.round(sanitized.height * scale));

      const newImgObj = createImageObject(sanitized.safeDataUrl, {
        name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20) || 'Uploaded Photo',
        width: w,
        height: h,
        x: Math.round(docRef.current.canvasWidth / 2 - w / 2),
        y: Math.round(docRef.current.canvasHeight / 2 - h / 2),
        borderRadius: 12,
      });

      addObject(newImgObj);
      showToast('Photo added to canvas.');
    } catch (err: any) {
      showToast(err?.message || 'Could not process image file.');
    }
  };

  // In-Place Photo Replacement: Preserves all position coordinates, dimensions, rotation, clip masks, and z-index
  const handleReplacePhotoInPlace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = pendingReplaceLayerIdRef.current || selectedId;
    pendingReplaceLayerIdRef.current = null;
    e.currentTarget.value = '';
    if (!file || !targetId) return;

    const currentObj = docRef.current.objects.find((o) => o.id === targetId);
    if (!currentObj || currentObj.type !== 'image') return;

    try {
      const sanitized = await validateAndSanitizeImageFile(file);
      updateObject(targetId, {
        src: sanitized.safeDataUrl,
        filteredSrc: undefined,
        naturalWidth: sanitized.width,
        naturalHeight: sanitized.height,
        name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20) || currentObj.name,
      });
      showToast('Photo replaced while keeping layout intact.');
    } catch (err: any) {
      showToast(err?.message || 'Could not process image file.');
    }
  };

  // Offline AI Background Removal: Runs 100% locally via WASM/WebGPU with client-side chroma fallback
  const handleRemoveBackground = async (targetId?: string) => {
    const targetObj = targetId
      ? docRef.current.objects.find((o) => o.id === targetId)
      : selectedObject;
    if (!targetObj || targetObj.type !== 'image') return;
    try {
      setIsRemovingBg(true);
      setBgProgress(10);
      showToast('Removing background locally in browser...');

      const result = await removeLayerBackgroundOffline(
        targetObj.filteredSrc || targetObj.src,
        (pct) => setBgProgress(pct)
      );

      updateObject(targetObj.id, {
        src: result.updatedSrc,
        filteredSrc: undefined,
      });
      showToast(
        result.usedFallback
          ? 'Removed background using edge fallback (AI model unavailable).'
          : 'Background removed.'
      );
    } catch (err: any) {
      console.error('BG removal failed:', err);
      showToast(err?.message || 'Failed to remove background.');
    } finally {
      setIsRemovingBg(false);
      setBgProgress(0);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // EXPORT ENGINE (Standard 2x Retina & Ultra-HD 4K / 8K / 16K Pure Card Isolation)
  // ───────────────────────────────────────────────────────────────────────────

  const handleExport = async (format: 'png' | 'jpeg' | 'webp' | '4k' | '8k' | '16k' | '3d-4k' | '3d-8k') => {
    if (!canvasElementRef.current) return;
    if (editingTextId) {
      setEditingTextId(null);
      commitDocumentChange(docRef.current);
    }
    setExporting(true);
    setExportDropdownOpen(false);

    // Wait for selection controls and inline editor chrome to hide before capturing.
    await new Promise((resolve) => setTimeout(resolve, 80));

    try {
      const node = canvasElementRef.current;
      const currentDoc = docRef.current;
      const textObjs = currentDoc.objects.filter((o): o is TextCanvasObject => o.type === 'text');
      const usedFamilies = textObjs.map((o) => resolveCanvasFontFamily(o.fontFamily));
      const docText = textObjs.map((o) => o.text).join('');
      const fontEmbedCSS = await buildSafeFontEmbedCSS(customFonts, usedFamilies, docText);

      const longEdge = Math.max(1, currentDoc.canvasWidth, currentDoc.canvasHeight);
      const area = Math.max(1, currentDoc.canvasWidth * currentDoc.canvasHeight);
      const maxDim = detectMaxCanvasDimension();
      const maxAllowedScale = Math.max(0.25, Math.min(maxDim / longEdge, Math.sqrt(MAX_SAFE_CANVAS_AREA / area)));

      // Handle 3D Transparent PNG Export (Part V.2 & Part IX.1)
      if (format === '3d-4k' || format === '3d-8k') {
        const safe3dSourceRatio = Math.min(2, maxAllowedScale);
        const rawUrl = await toPng(node, { pixelRatio: safe3dSourceRatio, cacheBust: true, fontEmbedCSS });
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = rawUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        if (!img.naturalWidth || !img.naturalHeight) {
          throw new Error('Could not rasterize card for 3D export.');
        }
        const offCanvas = document.createElement('canvas');
        offCanvas.width = img.naturalWidth;
        offCanvas.height = img.naturalHeight;
        try {
          const oCtx = offCanvas.getContext('2d');
          if (!oCtx) throw new Error('2D export context unavailable.');
          oCtx.drawImage(img, 0, 0);
          const resolution = format === '3d-8k' ? 4096 : 3840;
          await exportThreeDimensionalCardPNG(
            offCanvas,
            currentDoc.canvasWidth,
            currentDoc.canvasHeight,
            'pvc-clearcoat',
            { rotX: -0.14, rotY: 0.24, rotZ: -0.02 },
            resolution
          );
          showToast(`Exported 3D card (${resolution}px transparent PNG).`);
        } finally {
          offCanvas.width = 0;
          offCanvas.height = 0;
        }
        return;
      }

      let scale = 2; // Default 2x Retina
      if (format === '4k') {
        scale = Math.max(2, 3840 / longEdge);
      } else if (format === '8k') {
        scale = Math.max(3, 7680 / longEdge);
      } else if (format === '16k') {
        scale = Math.max(4, 15360 / longEdge);
      }
      scale = Math.min(scale, maxAllowedScale);

      const options = {
        quality: 0.98,
        pixelRatio: scale,
        canvasWidth: currentDoc.canvasWidth,
        canvasHeight: currentDoc.canvasHeight,
        fontEmbedCSS,
      };

      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      let exportBlob: Blob;
      const isUltra = format === '4k' || format === '8k' || format === '16k';
      const actualFormat = isUltra ? 'png' : format;

      if (actualFormat === 'png') {
        const dataUrl = await toPng(node, options);
        exportBlob = dataUrlToBlob(dataUrl);
      } else if (actualFormat === 'jpeg') {
        const jpegBg = currentDoc.background && currentDoc.background !== 'transparent' ? currentDoc.background : '#ffffff';
        const dataUrl = await toJpeg(node, { ...options, backgroundColor: jpegBg });
        exportBlob = dataUrlToBlob(dataUrl);
      } else if (actualFormat === 'webp') {
        // html-to-image toBlob ignores type options and always emits PNG; render to canvas and encode WebP directly
        const webpCanvas = await toCanvas(node, options);
        try {
          const blob = await new Promise<Blob>((resolve, reject) => {
            webpCanvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error('WebP blob creation failed'))),
              'image/webp', // type: 'image/webp'
              0.98
            );
          });
          exportBlob = blob;
        } finally {
          webpCanvas.width = 0;
          webpCanvas.height = 0;
        }
      } else {
        const dataUrl = await toPng(node, options);
        exportBlob = dataUrlToBlob(dataUrl);
      }

      // MANDATORY FILENAME RULE: Always starts with aestheticcardgenerator.com
      const filename = getBrandedExportFilename(
        actualFormat as 'png' | 'jpeg' | 'webp',
        '2d',
        isUltra ? (format.toUpperCase() as '4K' | '8K' | '16K') : undefined
      );

      triggerBrandedBlobDownload(exportBlob, filename);

      showToast(`Exported ${currentDoc.title} (${Math.round(currentDoc.canvasWidth * scale)}×${Math.round(currentDoc.canvasHeight * scale)}px ${actualFormat.toUpperCase()}).`);
    } catch (err: any) {
      console.error('Export failed:', err);
      const msg = err?.message || String(err);
      if (msg.includes('tainted') || msg.includes('CORS') || msg.includes('SecurityError')) {
        showToast('Export blocked by cross-origin image. Try replacing external photos with uploaded files.');
      } else if (msg.includes('memory') || msg.includes('allocation') || msg.includes('canvas')) {
        showToast('Export exceeded browser memory limits. Try exporting at 2x or 4K instead.');
      } else {
        showToast('Export failed. Please try again.');
      }
    } finally {
      setExporting(false);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // TEMPLATE SWITCHING & NEW CARD
  // ───────────────────────────────────────────────────────────────────────────

  const handleApplyTemplate = (template: CardTemplate) => {
    const nextDoc = templateToCanvasDoc(template);
    if (template.theme?.bg && (!nextDoc.background || nextDoc.background === '#ffffff')) {
      nextDoc.background = template.theme.bg;
    }
    commitDocumentChange(nextDoc);
    setTemplateDrawerOpen(false);
    setSelectedId(null);
    showToast(`Loaded template: ${template.title}`);
  };

  const handleCreateBlank = (presetId?: string) => {
    const preset = CANVAS_DIMENSION_PRESETS.find((p) => p.id === presetId) || CANVAS_DIMENSION_PRESETS[0];
    const newDoc = createBlankCanvas(preset.width, preset.height, '#ffffff', 'Custom Card');
    commitDocumentChange(newDoc);
    setSelectedId(null);
    showToast(`Created blank canvas (${preset.width}×${preset.height}px)`);
  };

  // Smart "Fit Card Content to Canvas" - scales and reflows elements to fill canvas with clean margins
  const handleFitCardToCanvas = useCallback(() => {
    const currentDoc = docRef.current;
    const expanded = normalizeTemplateDimensions(
      currentDoc.objects as any,
      currentDoc.canvasWidth,
      currentDoc.canvasHeight,
      currentDoc.canvasWidth,
      currentDoc.canvasHeight
    );
    commitDocumentChange({
      ...currentDoc,
      objects: expanded as any,
    });
    showToast('Fitted card elements to canvas');
  }, [commitDocumentChange]);

  // Quick Command Execution (Leftover Item 5)
  const handleExecuteQuickCommand = useCallback((cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();

    // 1. Rename / text update: "change name to Sarah" or "name Dr. Alex"
    const nameMatch = trimmed.match(/(?:change\s+name\s+to|rename\s+to|name\s+is|name)\s+([^,;\n]+)/i);
    if (nameMatch && nameMatch[1]) {
      const newName = nameMatch[1].trim();
      const targetObj = doc.objects.find(
        (o) => o.type === 'text' && ((o.name || '').toLowerCase().includes('name') || (o.name || '').toLowerCase().includes('title') || (o.name || '').toLowerCase().includes('holder'))
      ) || doc.objects.find((o) => o.type === 'text');

      if (targetObj) {
        updateObject(targetObj.id, { text: newName } as any);
        showToast(`Quick Edit: Set name to "${newName}"`);
        setQuickCommandText('');
        return;
      }
    }

    // 2. Palette / color updates
    if (lower.includes('pink') || lower.includes('cyber')) {
      commitDocumentChange({ ...doc, background: '#1c0f1d' });
      showToast('Quick Edit: Switched to Cyber Pink palette');
      setQuickCommandText('');
      return;
    }
    if (lower.includes('dark') || lower.includes('black') || lower.includes('obsidian')) {
      commitDocumentChange({ ...doc, background: '#121417' });
      showToast('Quick Edit: Switched to Obsidian Dark palette');
      setQuickCommandText('');
      return;
    }
    if (lower.includes('vintage') || lower.includes('sepia') || lower.includes('cream')) {
      commitDocumentChange({ ...doc, background: '#f5eee3' });
      showToast('Quick Edit: Switched to Vintage Paper palette');
      setQuickCommandText('');
      return;
    }

    // 3. Auto-align
    if (lower.includes('align') || lower.includes('center') || lower.includes('grid')) {
      const aligned = autoAlignLayersInGrid(doc.objects as any, doc.canvasWidth, doc.canvasHeight);
      commitDocumentChange({ ...doc, objects: aligned as any });
      showToast('Quick Edit: Auto-aligned layers to 8px grid');
      setQuickCommandText('');
      return;
    }

    // 4. Photo mask
    if (lower.includes('circle') || lower.includes('circular') || lower.includes('round')) {
      const photoObj = doc.objects.find((o) => o.type === 'image');
      if (photoObj) {
        updateObject(photoObj.id, { clipMask: 'circle' } as any);
        showToast('Quick Edit: Made photo mask circular');
        setQuickCommandText('');
        return;
      }
    }
    if (lower.includes('star')) {
      const photoObj = doc.objects.find((o) => o.type === 'image');
      if (photoObj) {
        updateObject(photoObj.id, { clipMask: 'star' } as any);
        showToast('Quick Edit: Made photo mask star-shaped');
        setQuickCommandText('');
        return;
      }
    }

    showToast('Try "name Alex", "dark", "align", "circle", or "star".');
  }, [doc, commitDocumentChange, updateObject]);

  // Saved Clips & Recycle Drawer Handlers (Leftover Item 6)
  const handleSaveToRecycleClips = useCallback((obj: CanvasObject) => {
    const newClip: CanvasObject = {
      ...obj,
      id: `recycled-${Date.now()}`,
    };
    const updated = [newClip, ...savedClips.slice(0, 19)];
    setSavedClips(updated);
    const res = safeLocalStorageSet('aesthetic_recycled_clips', JSON.stringify(updated));
    if (!res.success) {
      showToast(res.quotaExceeded ? 'Storage full. Clip kept for this session only' : 'Saved for this session only');
      return;
    }
    showToast(`Saved "${obj.name}" to Recycle Tray`);
  }, [savedClips]);

  const handleInsertRecycledClip = useCallback((clip: CanvasObject) => {
    if (doc.objects.length >= 500) {
      showToast('Layer limit reached (500). Delete unused layers first.');
      return;
    }
    const validated = sanitizeCanvasObject(clip);
    if (!validated) {
      showToast('This saved clip is corrupted and cannot be inserted.');
      return;
    }
    const maxZ = doc.objects.reduce((max, o) => Math.max(max, Number.isFinite(o.zIndex) ? o.zIndex : 0), 0);
    const inserted: CanvasObject = {
      ...validated,
      id: createObjectId(validated.type),
      x: Math.round(doc.canvasWidth / 2 - validated.width / 2),
      y: Math.round(doc.canvasHeight / 2 - validated.height / 2),
      zIndex: maxZ + 1,
    };
    commitDocumentChange({
      ...doc,
      objects: [...doc.objects, inserted],
    });
    setSelectedId(inserted.id);
    showToast(`Recycled "${validated.name}" onto active canvas`);
  }, [doc, commitDocumentChange]);

  // ───────────────────────────────────────────────────────────────────────────
  // RENDER HELPERS
  // ───────────────────────────────────────────────────────────────────────────

  return (
    <div className="canvas-editor w-full h-dvh min-h-0 overflow-hidden flex flex-col pt-0 transition-colors duration-200 bg-[var(--app-bg)] text-[var(--app-text)]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="animate-lg-toast-in fixed bottom-20 lg:bottom-6 end-4 lg:end-6 z-50 px-4 py-2.5 rounded-xl studio-panel shadow-lg flex items-center gap-2 text-xs font-medium text-[var(--app-text)]">
          <Check className="w-4 h-4 text-[var(--app-text-secondary)]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hidden File Input (New Image Layer) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        aria-label="Upload new image layer"
        onChange={handleImageUpload}
        className="hidden"
      />

      {/* Hidden File Input (In-Place Photo Replacement) */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/*"
        aria-label="Replace selected photo layer"
        onChange={handleReplacePhotoInPlace}
        className="hidden"
      />

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TOP STUDIO TOOLBAR                                                    */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      <header className="editor-top-toolbar min-h-13 sm:min-h-14 h-auto flex-wrap gap-y-1 py-1 border-b border-[var(--app-border-subtle)] px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 transition-colors z-30 pt-[env(safe-area-inset-top,0px)] bg-[var(--app-surface)] text-[var(--app-text)]">
        {/* Left: Back & Title */}
        <div className="flex items-center gap-1 sm:gap-2.5 flex-1 min-w-0">
          <a
            href="/templates"
            className="p-2 rounded-lg border border-[var(--app-border-subtle)] bg-[var(--app-surface-secondary)] hover:border-[var(--app-accent)]/40 text-[var(--app-text)] transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
            title="Return to Studio Home / Templates"
            aria-label="Return to Templates"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </a>

          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <input
              type="text"
              maxLength={200}
              aria-label="Document title"
              value={doc.title}
              onChange={(e) => setDoc((prev) => ({ ...prev, title: e.target.value }))}
              onBlur={(e) => commitDocumentChange({ ...doc, title: e.target.value })}
              className={`doc-title-input w-full min-w-0 text-xs sm:text-sm font-semibold tracking-tight bg-transparent border-b border-transparent hover:border-[#81786d] focus:border-[#24211b] dark:focus:border-[#E2D9C8] focus:outline-none px-1 py-0.5 rounded transition-colors max-w-[74px] sm:max-w-[140px] lg:max-w-[190px] xl:max-w-xs truncate ${
                isLight ? 'text-[var(--app-accent)]' : 'text-white'
              }`}
              title="Click to rename document"
            />
            <span dir="ltr" className="hidden 2xl:inline-block text-[11px] font-mono px-2 py-0.5 rounded bg-[#81786d]/10 text-[#81786d] shrink-0 tabular-nums">
              {formatCount(doc.canvasWidth)} × {formatCount(doc.canvasHeight)} px
            </span>
          </div>
        </div>

        {/* Center: Undo/Redo & Zoom Controls */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
              isLight ? 'hover:bg-[#f0ede7] text-slate-700' : 'hover:bg-[#211e19] text-slate-300'
            }`}
            title="Undo (⌘Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
              isLight ? 'hover:bg-[#f0ede7] text-slate-700' : 'hover:bg-[#211e19] text-slate-300'
            }`}
            title="Redo (⌘⇧Z)"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-[#39342d]/40 mx-1 hidden lg:block" />

          {/* Zoom Controls (Desktop >=lg; mobile & tablet use Fit on bottom bar and View menu) */}
          <div className="hidden lg:flex items-center gap-1">
            <button
              onClick={() => setZoom((z) => Math.max(0.2, Number((z - 0.1).toFixed(2))))}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#211e19]'
              }`}
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span dir="ltr" className="text-xs font-mono w-12 text-center text-[#81786d] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.1).toFixed(2))))}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#211e19]'
              }`}
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleFitToScreen}
              className={`p-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#211e19]'
              }`}
              title="Fit Viewport to Screen"
            >
              Fit
            </button>
          </div>

          <div className="h-4 w-px bg-[#39342d]/40 mx-0.5 hidden sm:block" />

          <details ref={viewMenuRef} className="relative">
            <summary className={`list-none p-1.5 sm:p-2 rounded-lg flex items-center gap-1 text-xs font-semibold cursor-pointer transition-colors ${
              isLight ? 'hover:bg-[#f0ede7] text-[#81786d]' : 'hover:bg-[#211e19] text-[#a0a5ad]'
            }`}>
              <Eye className="w-4 h-4" />
              <span className="hidden md:inline">View</span>
              <ChevronDown className="w-3 h-3" />
            </summary>
            <div className={`absolute end-0 top-full mt-2 w-52 max-w-[calc(100vw-16px)] rounded-xl border p-2 shadow-2xl z-50 flex flex-col gap-1 canvas-utility-popover ${
              isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
            }`}>
              <button
                onClick={(e) => {
                  setShowGrid((shown) => !shown);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center justify-between cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                aria-pressed={showGrid}
              >
                <span className="flex items-center gap-2"><Grid className="w-3.5 h-3.5" /> Alignment grid</span>
                <span className="text-[var(--app-text-muted)]">{showGrid ? 'On' : 'Off'}</span>
              </button>
              <button
                onClick={(e) => {
                  setZoom(1);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
              >
                <ZoomIn className="w-3.5 h-3.5" /> Actual size (100%)
              </button>
              <button
                onClick={(e) => {
                  handleFitCardToCanvas();
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                title="Scale and reflow the layers to fit the canvas"
              >
                <Maximize2 className="w-3.5 h-3.5" /> Fit layers to canvas
              </button>
              <div className="h-px w-full bg-[var(--app-border-subtle)] my-1" />
              <button
                onClick={(e) => {
                  const aligned = autoAlignLayersInGrid(doc.objects as any, doc.canvasWidth, doc.canvasHeight);
                  commitDocumentChange({ ...doc, objects: aligned as any });
                  showToast('Layers aligned to grid');
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                title="Align layers to an 8px baseline grid"
              >
                <AlignCenter className="w-3.5 h-3.5" /> Align layers
              </button>
              <button
                onClick={(e) => {
                  setAmbientModeEnabled((enabled) => !enabled);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center justify-between cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                aria-pressed={ambientModeEnabled}
              >
                <span className="flex items-center gap-2"><Sun className="w-3.5 h-3.5" /> Stage tone</span>
                <span className="text-[var(--app-text-muted)]">{ambientModeEnabled ? 'Soft' : 'Plain'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setCardGlowEnabled(!cardGlow);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center justify-between cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                aria-pressed={cardGlow}
              >
                <span className="flex items-center gap-2"><Lightbulb className="w-3.5 h-3.5" aria-hidden="true" /> Card glow</span>
                <span className="text-[var(--app-text-muted)]">{cardGlow ? 'On' : 'Off'}</span>
              </button>
              <button
                onClick={(e) => {
                  handleSaveCurrentProject();
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                title="Save editable copy to Saved Edits"
              >
                <BookOpen className="w-3.5 h-3.5" /> Save edit locally
              </button>
              <button
                onClick={(e) => {
                  setSelectedId(null);
                  setIs3DMode((enabled) => !enabled);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full px-2 py-2 text-start text-xs flex items-center justify-between cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ede7]' : 'hover:bg-[#29251f]'
                }`}
                aria-pressed={is3DMode}
              >
                <span className="flex items-center gap-2"><Box className="w-3.5 h-3.5" /> 3D preview</span>
                <span className="text-[var(--app-text-muted)]">{is3DMode ? 'On' : 'Off'}</span>
              </button>
            </div>
          </details>
        </div>

        {/* Right: Common options and export */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            onClick={() => setTemplateDrawerOpen(true)}
            className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isLight
                ? 'bg-white border-[#e3ddd3] text-[var(--app-accent)] hover:bg-[#f8f5ef]'
                : 'bg-[#211e19] border-[#39342d] text-white hover:bg-[#29251f]'
            }`}
          >
            <LayoutTemplate className={`w-3.5 h-3.5 ${isLight ? 'text-[#24211b]' : 'text-[#E2D9C8]'}`} />
            <span>Templates</span>
          </button>

          <details ref={moreMenuRef} className="relative">
            <summary className={`list-none inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isLight
                ? 'bg-white border-[#e3ddd3] text-[var(--app-accent)] hover:bg-[#f8f5ef]'
                : 'bg-[#211e19] border-[#39342d] text-white hover:bg-[#29251f]'
            }`}>
              <span>More</span>
              <ChevronDown className="w-3 h-3" />
            </summary>
            <div className={`absolute end-0 top-full mt-2 w-52 max-w-[calc(100vw-16px)] rounded-xl border p-1 shadow-2xl z-50 flex flex-col gap-0.5 canvas-utility-popover ${
              isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
            }`}>
              <button
                onClick={(e) => {
                  setTemplateDrawerOpen(true);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`xl:hidden w-full text-start px-3 py-2 text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                }`}
              >
                <LayoutTemplate className="w-3.5 h-3.5" /> Templates
              </button>
              {onToggleTheme && (
                <button
                  onClick={(e) => {
                    onToggleTheme();
                    e.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className={`w-full text-start px-3 py-2 text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  Switch to {isLight ? 'dark' : 'light'} theme
                </button>
              )}
              <div className="h-px w-full bg-[var(--app-border-subtle)] my-1" />
              <button
                onClick={(e) => {
                  setMediaModalOpen(true);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                }`}
                title="Search and import book or song cover & metadata"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Book / song</span>
              </button>
              <button
                onClick={(e) => {
                  handleCreateBlank();
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                }`}
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>Blank canvas</span>
              </button>
              <button
                onClick={(e) => {
                  setQuickCommandOpen((open) => !open);
                  e.currentTarget.closest('details')?.removeAttribute('open');
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{quickCommandOpen ? 'Close quick edit' : 'Quick edit'}</span>
              </button>
            </div>
          </details>

          {/* Export Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
              disabled={exporting}
              className={`inline-flex items-center gap-1 px-2 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-md cursor-pointer shrink-0 ${
                isLight
                  ? 'bg-[#24211b] text-white hover:bg-[#2a2620]'
                  : 'bg-[#E2D9C8] text-[#24211b] hover:bg-[#d3cabc]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'Rendering...' : 'Export'}</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {exportDropdownOpen && (
              <div
                className={`absolute end-0 top-full mt-2 w-52 max-w-[calc(100vw-16px)] rounded-xl border p-1 shadow-2xl z-50 flex flex-col gap-0.5 canvas-utility-popover ${
                  isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
                }`}
              >
                <button
                  onClick={() => handleExport('png')}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>PNG (2x Retina)</span>
                  <span className="text-[10px] opacity-60 font-mono">Crisp</span>
                </button>
                <button
                  onClick={() => handleExport('webp')}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>WebP (Lossless)</span>
                  <span className="text-[10px] opacity-60 font-mono">Modern</span>
                </button>
                <button
                  onClick={() => handleExport('jpeg')}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>JPEG (Social)</span>
                  <span className="text-[10px] opacity-60 font-mono">Small</span>
                </button>
                <div className={`h-px my-1 ${isLight ? 'bg-[#e3ddd3]' : 'bg-[#39342d]'}`} />
                <div className="px-3 py-1 text-[11px] font-medium text-[var(--app-text-muted)]">
                  High resolution
                </div>
                <button
                  onClick={() => handleExport('4k')}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>Ultra-HD 4K</span>
                  <span className="text-[10px] text-[var(--app-text-secondary)] font-mono">3840px</span>
                </button>
                <button
                  onClick={() => handleExport('8k')}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>Ultra-HD 8K</span>
                  <span className="text-[10px] text-[var(--app-text-secondary)] font-mono">7680px</span>
                </button>
                <button
                  onClick={() => handleExport('16k')}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>Ultra-HD 16K</span>
                  <span className="text-[10px] text-[var(--app-text-secondary)] font-mono">15360px</span>
                </button>
                <div className={`h-px my-1 ${isLight ? 'bg-[#e3ddd3]' : 'bg-[#39342d]'}`} />
                <div className="px-3 py-1 text-[11px] font-medium text-[var(--app-text-muted)]">
                  Transparent 3D
                </div>
                <button
                  onClick={() => handleExport('3d-4k')}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>3D card (4K, transparent)</span>
                  <span className="text-[10px] text-[var(--app-accent)] font-mono">3840px</span>
                </button>
                <button
                  onClick={() => handleExport('3d-8k')}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    isLight ? 'hover:bg-[#f0ece4]' : 'hover:bg-[#29251f]'
                  }`}
                >
                  <span>3D card (8K, transparent)</span>
                  <span className="text-[10px] text-[var(--app-accent)] font-mono">7680px</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* QUICK COMMAND BAR ("TELL STUDIO WHAT TO CHANGE" - Leftover Item 5)    */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {quickCommandOpen && (
      <div
        className={`px-4 py-2 border-b flex items-center gap-3 transition-colors shrink-0 z-20 ${
          isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#171513] border-[#29251f]'
        }`}
      >
        <div className="flex items-center gap-1.5 text-xs text-[#24211b] dark:text-[#E2D9C8] font-mono shrink-0">
          <Sliders className="w-4 h-4" />
          <span className="hidden sm:inline font-bold">Quick edit</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExecuteQuickCommand(quickCommandText);
            setQuickCommandOpen(false);
          }}
          className="flex-1 flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={500}
            aria-label="Quick command prompt"
            value={quickCommandText}
            onChange={(e) => setQuickCommandText(e.target.value)}
            placeholder="Describe a small change to this design"
            className={`flex-1 px-3 py-1.5 rounded-lg text-xs border outline-none transition-colors ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] text-[var(--app-accent)] focus:border-[#24211b]'
                : 'bg-[#211e19] border-[#3b352e] text-white focus:border-[#E2D9C8]'
            }`}
          />
          <button
            type="submit"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              isLight
                ? 'bg-[#24211b] text-white hover:bg-[#2a2620]'
                : 'bg-[#E2D9C8] text-[#24211b] hover:bg-[#d3cabc]'
            }`}
          >
            Apply
          </button>
        </form>
      </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MAIN WORKSPACE BODY                                                   */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* LEFT TOOLBAR: Add Elements (Desktop) */}
        <aside
          className={`hidden lg:flex w-16 border-e flex-col items-center py-4 gap-2 shrink-0 transition-colors z-20 ${
            isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#171513] border-[#29251f]'
          }`}
        >
          <details
            ref={addMenuRef}
            className="relative"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button[data-close-add-menu]')) {
                addMenuRef.current?.removeAttribute('open');
              }
            }}
          >
            <summary className={`list-none w-11 h-11 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-xs font-semibold cursor-pointer ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:bg-[#f0ece4]'
                : 'bg-[#211e19] border-[#39342d] hover:bg-[#29251f]'
            }`}>
              <FilePlus className="w-4 h-4" />
              <span>Add</span>
            </summary>
            <div className={`absolute start-full top-0 ms-2 z-50 w-72 max-w-[calc(100vw-6rem)] rounded-2xl border p-3 shadow-2xl canvas-utility-popover canvas-add-menu ${
              isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#171513] border-[#39342d]'
            }`}>
              <h4 className="px-1 pb-2 text-xs font-semibold">Add to canvas</h4>
              <div className="grid grid-cols-2 gap-1">
          {/* Add Text */}
          <button
            onClick={() =>
              addObject(
                createTextObject({
                  text: 'Your text here',
                  fontSize: 28,
                  x: Math.round(doc.canvasWidth / 2 - 160),
                  y: Math.round(doc.canvasHeight / 2 - 30),
                  color: getCanvasDefaultTextColor(doc.background),
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf] hover:bg-[#f0ece4]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748] hover:bg-[#29251f]'
            }`}
            aria-label="Add text layer"
            data-close-add-menu
            title="Add independent Text layer"
          >
            <Type className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Text</span>
          </button>

          {/* Add Image */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf] hover:bg-[#f0ece4]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748] hover:bg-[#29251f]'
            }`}
            aria-label="Upload an image"
            data-close-add-menu
            title="Upload Photo / Avatar from your device"
          >
            <Upload className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Upload</span>
          </button>

          {/* Sample Avatars Picker */}
          <button
            onClick={() => {
              const avatars = Object.values(ASSET_AVATARS);
              const randomAvatar = avatars[Math.floor(Math.random() * avatars.length)];
              addObject(
                createImageObject(randomAvatar, {
                  name: 'Sample Avatar',
                  x: Math.round(doc.canvasWidth / 2 - 130),
                  y: Math.round(doc.canvasHeight / 2 - 160),
                  width: 260,
                  height: 320,
                  borderRadius: 14,
                })
              );
              showToast('Vector portrait added');
            }}
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf] hover:bg-[#f0ece4]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748] hover:bg-[#29251f]'
            }`}
            aria-label="Add a sample avatar"
            data-close-add-menu
            title="Add preset vector portrait"
          >
            <ImageIcon className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Avatar</span>
          </button>

          <div className="col-span-2 w-full h-px bg-[#39342d]/40" />

          {/* Add Shapes */}
          <button
            onClick={() =>
              addObject(
                createShapeObject('rounded-rect', {
                  name: 'Card Container',
                  x: Math.round(doc.canvasWidth / 2 - 180),
                  y: Math.round(doc.canvasHeight / 2 - 120),
                  width: 360,
                  height: 240,
                  fill: '#e4ddcf',
                  stroke: '#a7a197',
                  strokeWidth: 2,
                  borderRadius: 16,
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
            }`}
            aria-label="Add a rounded rectangle"
            data-close-add-menu
            title="Add Rounded Box"
          >
            <Square className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Box</span>
          </button>

          <button
            onClick={() =>
              addObject(
                createShapeObject('circle', {
                  name: 'Circle Stamp',
                  x: Math.round(doc.canvasWidth / 2 - 60),
                  y: Math.round(doc.canvasHeight / 2 - 60),
                  width: 120,
                  height: 120,
                  fill: '#e4ddcf',
                  stroke: '#a7a197',
                  strokeWidth: 2,
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
            }`}
            aria-label="Add a circle"
            data-close-add-menu
            title="Add Circle"
          >
            <Circle className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Circle</span>
          </button>

          <button
            onClick={() =>
              addObject(
                createShapeObject('star', {
                  name: 'Decorative Star',
                  x: Math.round(doc.canvasWidth / 2 - 25),
                  y: Math.round(doc.canvasHeight / 2 - 25),
                  width: 50,
                  height: 50,
                  fill: '#d8cfbd',
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
            }`}
            aria-label="Add a star"
            data-close-add-menu
            title="Add Star"
          >
            <Star className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Star</span>
          </button>

          <button
            onClick={() =>
              addObject(
                createShapeObject('heart', {
                  name: 'Heart Stamp',
                  x: Math.round(doc.canvasWidth / 2 - 25),
                  y: Math.round(doc.canvasHeight / 2 - 25),
                  width: 50,
                  height: 50,
                  fill: '#d8cfbd',
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
            }`}
            aria-label="Add a heart"
            data-close-add-menu
            title="Add Heart"
          >
            <Heart className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Heart</span>
          </button>

          <button
            onClick={() =>
              addObject(
                createShapeObject('line', {
                  name: 'Divider Line',
                  x: Math.round(doc.canvasWidth / 2 - 150),
                  y: Math.round(doc.canvasHeight / 2),
                  width: 300,
                  height: 2,
                  fill: '#a7a197',
                })
              )
            }
            className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
              isLight
                ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
            }`}
            aria-label="Add a divider line"
            data-close-add-menu
            title="Add Divider Line"
          >
            <Minus className="w-4 h-4 text-[var(--app-text-secondary)]" />
            <span className="text-xs font-medium text-[#81786d]">Line</span>
          </button>

          <div className="col-span-2 w-full h-px bg-[#39342d]/40" />

          {/* Stamps & Accents Popover Drawer Trigger */}
          <div className="relative">
            <button
              onClick={() => setStampsDrawerOpen(!stampsDrawerOpen)}
              className={`w-full h-9 rounded-none flex flex-row items-center justify-start gap-2 px-2 border transition-colors cursor-pointer group ${
                stampsDrawerOpen
                  ? isLight
                    ? 'bg-[#24211b] text-white border-[#24211b] font-semibold shadow-sm'
                    : 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8] font-semibold shadow-sm'
                  : isLight
                  ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:border-[#d4cdbf]'
                  : 'bg-[#211e19] border-[#39342d] hover:border-[#444748]'
              }`}
              aria-label="Browse stamps and accents"
              title="Open Curated Stamps, Badges & Accents Drawer"
            >
              <Award className="w-4 h-4 text-[var(--app-text-secondary)]" />
              <span className="text-[9px] font-medium">Stamps</span>
            </button>

            {/* Stamps Popover Menu */}
            {stampsDrawerOpen && (
              <div
                className={`absolute start-full top-0 ms-2 w-64 max-w-[calc(100vw-6rem)] rounded-2xl border p-2.5 shadow-2xl z-50 canvas-utility-popover flex flex-col gap-2 ${
                  isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
                }`}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-current/10">
                  <span className="text-xs font-semibold text-[#81786d]">
                    Stamps & accents
                  </span>
                  <button
                    onClick={() => setStampsDrawerOpen(false)}
                    className="text-xs text-[#81786d] hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto overscroll-contain pe-1">
                  {/* Rubber Stamp */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('rubber-stamp', {
                          name: 'Rubber Stamp',
                          fill: '#dc2626',
                          stampText: 'APPROVED',
                          width: 140,
                          height: 48,
                          x: Math.round(doc.canvasWidth / 2 - 70),
                          y: Math.round(doc.canvasHeight / 2 - 24),
                          rotation: -8,
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add approved stamp"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)] font-mono tracking-wider">APPROVED</span>
                      <span className="text-[10px] text-[#81786d]">Distressed Rubber Ink</span>
                    </div>
                    <span className="text-xs font-mono opacity-50">STAMP</span>
                  </button>

                  {/* Holographic Security Seal */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('security-seal', {
                          name: 'Security Rosette Seal',
                          fill: '#fcd535',
                          width: 90,
                          height: 90,
                          x: Math.round(doc.canvasWidth / 2 - 45),
                          y: Math.round(doc.canvasHeight / 2 - 45),
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add security seal"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Security Rosette</span>
                      <span className="text-[10px] text-[#81786d]">Holographic metallic seal</span>
                    </div>
                    <span className="text-xs font-mono opacity-50">FOIL</span>
                  </button>

                  {/* Washi Masking Tape */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('washi-tape', {
                          name: 'Washi Tape',
                          fill: '#fef08a',
                          opacity: 0.8,
                          width: 180,
                          height: 34,
                          x: Math.round(doc.canvasWidth / 2 - 90),
                          y: Math.round(doc.canvasHeight / 2 - 80),
                          rotation: -4,
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add washi tape strip"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Washi Tape Strip</span>
                      <span className="text-[10px] text-[#81786d]">Translucent torn-edge tape</span>
                    </div>
                    <span className="text-xs font-mono opacity-50">TAPE</span>
                  </button>

                  {/* 5-Star Rating Bar */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('rating-stars', {
                          name: '5-Star Rating',
                          fill: '#fcd535',
                          starRating: 5.0,
                          width: 140,
                          height: 32,
                          x: Math.round(doc.canvasWidth / 2 - 70),
                          y: Math.round(doc.canvasHeight / 2 + 60),
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add five-star rating"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">★★★★★ Review Bar</span>
                      <span className="text-[10px] text-[#81786d]">0.5 to 5.0 star selector</span>
                    </div>
                    <span className="text-xs font-mono opacity-50">STARS</span>
                  </button>

                  {/* Audio Waveform */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('audio-waveform', {
                          name: 'Music Waveform',
                          fill: '#10b981',
                          width: 220,
                          height: 48,
                          x: Math.round(doc.canvasWidth / 2 - 110),
                          y: Math.round(doc.canvasHeight / 2 + 100),
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add audio waveform"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Audio Track Player</span>
                      <span className="text-[10px] text-[#81786d]">Scannable waveform bars</span>
                    </div>
                    <Volume2 className="w-4 h-4 text-[var(--app-text-secondary)]" />
                  </button>

                  {/* Dynamic Code-128 Barcode */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('barcode', {
                          name: 'Dynamic Barcode',
                          fill: '#24211b',
                          payload: 'ACS-98420',
                          showTextLabel: true,
                          width: 240,
                          height: 60,
                          x: Math.round(doc.canvasWidth / 2 - 120),
                          y: doc.canvasHeight - 90,
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add dynamic barcode"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Dynamic Barcode</span>
                      <span className="text-[10px] text-[#81786d]">Code-128 SVG with live payload</span>
                    </div>
                    <Barcode className="w-4 h-4 text-[var(--app-text-secondary)]" />
                  </button>

                  {/* Dynamic QR Code */}
                  <button
                    onClick={() => {
                      addObject(
                        createShapeObject('qr-code', {
                          name: 'Dynamic QR Code',
                          fill: '#24211b',
                          payload: 'https://aestheticcardgenerator.pages.dev',
                          showTextLabel: false,
                          width: 90,
                          height: 90,
                          x: Math.round(doc.canvasWidth / 2 - 45),
                          y: Math.round(doc.canvasHeight / 2 - 45),
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add dynamic QR code"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Dynamic QR Matrix</span>
                      <span className="text-[10px] text-[#81786d]">Live URL / Spotify binding</span>
                    </div>
                    <QrCode className="w-4 h-4 text-[var(--app-text-secondary)]" />
                  </button>

                  <button
                    onClick={() => {
                      addObject(
                        createImageObject(ASSET_STICKERS.mochiCloud, {
                          name: 'Mochi Cloud',
                          width: 90,
                          height: 90,
                          x: Math.round(doc.canvasWidth / 2 - 45),
                          y: Math.round(doc.canvasHeight / 2 - 45),
                        })
                      );
                      setStampsDrawerOpen(false);
                    }}
                    aria-label="Add Mochi Cloud Mascot"
                    data-close-add-menu
                    className={`p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#f0ede7] border-[#e3ddd3]' : 'hover:bg-[#29251f] border-[#39342d]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--app-text-primary)]">Mochi Cloud</span>
                      <span className="text-[10px] text-[#81786d]">Warm, uplifting pastel cloud</span>
                    </div>
                    <Smile className="w-4 h-4 text-[var(--app-accent)]" />
                  </button>
                </div>
              </div>
            )}
          </div>

              </div>
            </div>
          </details>
        </aside>

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* CENTER: THE INTERACTIVE CANVAS VIEWPORT                             */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        <main
          id="canvas-scroll-container"
          ref={canvasContainerRef}
          onClick={() => setSelectedId(null)}
          className="editor-ambient-stage editor-canvas-stage-mobile flex-1 overflow-auto flex items-center justify-center p-3 pb-16 sm:p-8 select-none relative transition-colors duration-300"
          style={{
            backgroundColor: isLight ? '#f8f5ef' : '#101114',
            backgroundImage: showGrid
              ? isLight
                ? 'radial-gradient(rgba(0,0,0,0.18) 1px, transparent 0)'
                : 'radial-gradient(rgba(255,255,255,0.15) 1px, transparent 0)'
              : 'none',
            backgroundSize: '24px 24px',
          }}
        >
          {is3DMode && (
            <div
              className="relative flex items-center justify-center w-full max-w-xl aspect-[4/3] sm:aspect-square rounded-2xl overflow-hidden border border-[var(--app-border-strong)] bg-black/35 p-2 sm:p-4 my-auto"
            >
              <div ref={threeMountRef} className="h-full w-full" />
              <ThreeDPreviewControls controllerRef={threeCleanupRef} onExit={() => setIs3DMode(false)} />
            </div>
          )}
          <div
            aria-hidden={is3DMode}
            className={is3DMode ? 'pointer-events-none absolute opacity-0 -z-10' : ''}
          >
            {/* Zoom Wrapper */}
            <div
              style={{
                transform: `scale(${is3DMode ? 1 : zoom})`,
                transformOrigin: 'center center',
                transition: 'transform 0.1s ease-out',
                ...getCardGlowStyle({ canvasDoc: doc }),
              }}
              className="card-glow-frame relative"
            >
              {/* The Actual Scaled Canvas */}
              <div
                ref={canvasElementRef}
                id="aesthetic-card-canvas"
                dir="ltr"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId(null);
              }}
              style={{
                width: `${doc.canvasWidth}px`,
                height: `${doc.canvasHeight}px`,
                backgroundColor: sanitizeColor(doc.background, '#ffffff'),
                boxShadow: isLight
                  ? '0 8px 18px -14px rgba(41, 39, 34, 0.28), 0 0 0 1px rgba(41, 39, 34, 0.12)'
                  : '0 14px 28px -18px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(226, 217, 200, 0.08)',
              }}
              className="relative overflow-hidden shrink-0 transition-colors"
            >
              {/* Magnetic Smart Snap Guide Lines */}
              {snapGuides.map((guide, idx) => (
                <div
                  key={idx}
                  style={{
                    position: 'absolute',
                    ...(guide.orientation === 'x'
                      ? { left: `${guide.pos}px`, top: 0, bottom: 0, width: 1 }
                      : { top: `${guide.pos}px`, left: 0, right: 0, height: 1 }),
                    backgroundColor: 'var(--app-accent)',
                    zIndex: 99999,
                    pointerEvents: 'none',
                    opacity: 0.8,
                  }}
                />
              ))}

              {/* Objects in Z-order */}
              {sortedObjects
                .map((obj) => {
                  if (!obj.visible) return null;
                  const isSelected = obj.id === selectedId && !exporting;
                  const toolbarHalfWidth = Math.min(204, Math.max(0, doc.canvasWidth / 2 - 8));
                  const toolbarCenterX = Math.min(
                    doc.canvasWidth - toolbarHalfWidth - 8,
                    Math.max(toolbarHalfWidth + 8, obj.x + obj.width / 2)
                  );

                  return (
                    <div
                      key={obj.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(obj.id);
                      }}
                      onPointerDown={(e) => handleObjectPointerDown(e, obj)}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        width: `${obj.width}px`,
                        height: `${obj.height}px`,
                        transform: `translate3d(${obj.x}px, ${obj.y}px, 0) rotate(${obj.rotation || 0}deg)`,
                        transformOrigin: 'center center',
                        zIndex: obj.zIndex,
                        cursor: obj.locked ? 'default' : editingTextId === obj.id ? 'text' : 'move',
                        touchAction: 'none',
                        willChange: isSelected ? 'transform' : undefined,
                      }}
                      className="group"
                    >
                      {/* 1. TEXT OBJECT */}
                      {obj.type === 'text' && (
                        editingTextId === obj.id && !exporting ? (
                          <textarea
                            autoFocus
                            maxLength={10000}
                            aria-label={`Edit ${obj.name}`}
                            value={obj.text}
                            onChange={(e) => updateObject(obj.id, { text: e.target.value }, false)}
                            onBlur={() => {
                              setEditingTextId(null);
                              commitDocumentChange(docRef.current);
                            }}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
                                e.preventDefault();
                                setEditingTextId(null);
                                commitDocumentChange(docRef.current);
                              }
                            }}
                            style={{
                              width: '100%',
                              height: '100%',
                              fontFamily: resolveCanvasFontFamily(obj.fontFamily),
                              fontSize: `${obj.fontSize}px`,
                              fontWeight: obj.fontWeight,
                              fontStyle: obj.fontStyle,
                              color: obj.color,
                              textAlign: obj.align,
                              lineHeight: obj.lineHeight,
                              letterSpacing: `${obj.letterSpacing}px`,
                              background: 'transparent',
                              border: 'none',
                              outline: `2px dashed ${isLight ? '#24211b' : '#E2D9C8'}`,
                              borderRadius: '4px',
                              resize: 'none',
                              padding: 0,
                              margin: 0,
                              boxSizing: 'border-box',
                            }}
                          />
                        ) : (
                          <div
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (!obj.locked) setEditingTextId(obj.id);
                            }}
                            style={{
                              width: '100%',
                              height: '100%',
                              fontFamily: resolveCanvasFontFamily(obj.fontFamily),
                              fontSize: `${obj.fontSize}px`,
                              fontWeight: obj.fontWeight,
                              fontStyle: obj.fontStyle,
                              color: obj.color,
                              textAlign: obj.align,
                              lineHeight: obj.lineHeight,
                              letterSpacing: `${obj.letterSpacing}px`,
                              userSelect: 'none',
                            }}
                            className="flex items-center"
                            title="Double-click to edit text"
                          >
                            <span
                              className="w-full whitespace-pre-wrap break-words"
                              style={{ fontFamily: 'inherit', fontWeight: 'inherit', fontStyle: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit' }}
                            >
                              {obj.text}
                            </span>
                          </div>
                        )
                      )}

                      {/* 2. IMAGE OBJECT WITH PHOTO TREATMENT & CLIPPING MASKS */}
                      {obj.type === 'image' && (() => {
                        const imgZoom = obj.zoomScale && obj.zoomScale > 1 ? obj.zoomScale : 1;
                        const posX = 50 + (obj.panX || 0);
                        const posY = 50 + (obj.panY || 0);
                        return (
                          <div
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (!obj.locked) {
                                pendingReplaceLayerIdRef.current = obj.id;
                                replaceFileInputRef.current?.click();
                              }
                            }}
                            title="Double-click to replace photo in-place"
                            style={{
                              width: '100%',
                              height: '100%',
                              opacity: obj.opacity,
                              borderRadius: obj.clipMask === 'circle' ? '50%' : `${obj.borderRadius}px`,
                              overflow: 'hidden',
                              ...(obj.clipMask === 'circle'
                                ? { clipPath: 'circle(50% at 50% 50%)' }
                                : obj.clipMask === 'oval'
                                ? { clipPath: 'ellipse(50% 50% at 50% 50%)' }
                                : obj.clipMask === 'star'
                                ? { clipPath: 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' }
                                : obj.clipMask === 'heart'
                                ? { clipPath: 'polygon(50% 15%, 65% 0%, 85% 0%, 100% 15%, 100% 35%, 50% 85%, 0% 35%, 0% 15%, 15% 0%, 35% 0%)' }
                                : obj.clipMask === 'id-frame'
                                ? {
                                    border: '1px solid rgba(0,0,0,0.3)',
                                    borderRadius: '6px',
                                    boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.25), 0 2px 5px rgba(0,0,0,0.15)',
                                  }
                                : {}),
                            }}
                          >
                            <FallbackImage
                              src={typeof obj.filteredSrc === 'string' && obj.filteredSrc ? obj.filteredSrc : typeof obj.src === 'string' ? obj.src : ''}
                              alt={obj.name}
                              fallbackLabel={obj.name || 'Photo'}
                              fallbackClassName="bg-black/15 text-current text-xs pointer-events-none"
                              crossOrigin={
                                (typeof obj.filteredSrc === 'string' && obj.filteredSrc
                                  ? obj.filteredSrc
                                  : typeof obj.src === 'string'
                                    ? obj.src
                                    : ''
                                ).startsWith('http')
                                  ? 'anonymous'
                                  : undefined
                              }
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: obj.objectFit,
                                objectPosition: `${posX}% ${posY}%`,
                                transform: imgZoom !== 1 ? `scale(${imgZoom})` : undefined,
                                transformOrigin: `${posX}% ${posY}%`,
                                pointerEvents: 'none',
                              }}
                            />
                          </div>
                        );
                      })()}

                      {/* 3. SHAPE & ACCENT STAMP OBJECTS */}
                      {obj.type === 'shape' && (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            opacity: obj.opacity,
                          }}
                        >
                          {/* Rectangle / Rounded Rect */}
                          {(obj.shape === 'rect' || obj.shape === 'rounded-rect') && (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                backgroundColor: obj.fill,
                                border: obj.strokeWidth
                                  ? `${obj.strokeWidth}px solid ${obj.stroke}`
                                  : 'none',
                                borderRadius:
                                  obj.shape === 'rounded-rect'
                                    ? `${obj.borderRadius ?? 16}px`
                                    : `${obj.borderRadius ?? 0}px`,
                              }}
                            />
                          )}

                          {/* Circle / Ellipse */}
                          {(obj.shape === 'circle' || obj.shape === 'ellipse') && (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                backgroundColor: obj.fill,
                                border: obj.strokeWidth
                                  ? `${obj.strokeWidth}px solid ${obj.stroke}`
                                  : 'none',
                                borderRadius: '50%',
                              }}
                            />
                          )}

                          {/* Diamond SVG */}
                          {obj.shape === 'diamond' && (
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                              <polygon
                                points="50,3 97,50 50,97 3,50"
                                fill={obj.fill}
                                stroke={obj.strokeWidth ? obj.stroke : 'none'}
                                strokeWidth={obj.strokeWidth}
                              />
                            </svg>
                          )}

                          {/* Line / Divider */}
                          {obj.shape === 'line' && (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                backgroundColor: obj.fill,
                              }}
                            />
                          )}

                          {/* Star SVG */}
                          {obj.shape === 'star' && (
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                              <polygon
                                points="50,5 64,36 98,36 70,57 81,91 50,70 19,91 30,57 2,36 36,36"
                                fill={obj.fill}
                                stroke={obj.strokeWidth ? obj.stroke : 'none'}
                                strokeWidth={obj.strokeWidth}
                              />
                            </svg>
                          )}

                          {/* Heart SVG */}
                          {obj.shape === 'heart' && (
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                              <path
                                d="M 50,85 C 20,60 5,40 5,25 C 5,10 20,5 35,5 C 43,5 50,15 50,15 C 50,15 57,5 65,5 C 80,5 95,10 95,25 C 95,40 80,60 50,85 Z"
                                fill={obj.fill}
                                stroke={obj.strokeWidth ? obj.stroke : 'none'}
                                strokeWidth={obj.strokeWidth}
                              />
                            </svg>
                          )}

                          {/* Rubber Stamp */}
                          {obj.shape === 'rubber-stamp' && (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                color: obj.fill || '#dc2626',
                                border: '3px dashed currentColor',
                                borderRadius: `${obj.borderRadius ?? 8}px`,
                              }}
                              className="flex items-center justify-center p-1.5 select-none"
                            >
                              <span className="font-mono font-black text-xs uppercase tracking-widest border-2 border-current px-2 py-0.5 text-center truncate">
                                {obj.stampText || 'APPROVED'}
                              </span>
                            </div>
                          )}

                          {/* Holographic Security Seal */}
                          {obj.shape === 'security-seal' && (
                            <div
                              className="w-full h-full relative flex items-center justify-center select-none holographic-foil rounded-full shadow-lg p-2"
                              style={{ color: obj.fill && obj.fill !== '#312c27' ? obj.fill : '#1a1a1a' }}
                            >
                              <svg viewBox="0 0 100 100" className="w-full h-full">
                                <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 2" />
                                <circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" strokeWidth="1" />
                                <text x="50" y="44" textAnchor="middle" fontSize="8" fontWeight="bold" fill="currentColor">
                                  OFFICIAL
                                </text>
                                <text x="50" y="56" textAnchor="middle" fontSize="6" fontWeight="600" fill="currentColor" letterSpacing="1">
                                  SECURE PASS
                                </text>
                                <circle cx="50" cy="50" r="49" fill="none" stroke="currentColor" strokeWidth="1.5" />
                              </svg>
                            </div>
                          )}

                          {/* Washi Masking Tape */}
                          {obj.shape === 'washi-tape' && (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                backgroundColor: obj.fill || '#fef08a',
                                opacity: obj.opacity ?? 0.8,
                                boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                                clipPath: 'polygon(0% 12%, 3% 0%, 6% 14%, 9% 0%, 91% 0%, 94% 12%, 97% 0%, 100% 12%, 100% 88%, 97% 100%, 94% 86%, 91% 100%, 9% 100%, 6% 86%, 3% 100%, 0% 88%)',
                              }}
                            />
                          )}

                          {/* 5-Star Rating Bar */}
                          {obj.shape === 'rating-stars' && (
                            <div className="w-full h-full flex items-center justify-center gap-1 select-none">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <svg
                                  key={star}
                                  viewBox="0 0 24 24"
                                  className="h-full flex-1 max-h-full"
                                  fill={(obj.starRating ?? 5) >= star ? (obj.fill || '#fcd535') : 'none'}
                                  stroke={obj.fill || '#fcd535'}
                                  strokeWidth="2"
                                >
                                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                </svg>
                              ))}
                            </div>
                          )}

                          {/* Audio Waveform Bar */}
                          {obj.shape === 'audio-waveform' && (
                            <div
                              style={{ color: obj.fill || '#10b981' }}
                              className="w-full h-full p-2 rounded-xl bg-black/10 border border-current/20 flex items-center gap-2 select-none"
                            >
                              <div className="w-6 h-6 rounded-full bg-current/20 flex items-center justify-center shrink-0">
                                <div className="w-0 h-0 border-y-4 border-y-transparent border-l-6 border-l-current ml-0.5" />
                              </div>
                              <div className="flex-1 flex items-center justify-around h-3/4">
                                {[28, 44, 20, 54, 34, 48, 24, 60, 38, 54, 28, 44, 20, 38, 54, 34, 24, 48, 38].map((h, i) => (
                                  <div
                                    key={i}
                                    style={{ height: `${h}%` }}
                                    className="w-1 bg-current rounded-full"
                                  />
                                ))}
                              </div>
                              <span className="text-[10px] font-mono opacity-80 shrink-0">02:40</span>
                            </div>
                          )}

                          {/* Live Dynamic Barcode */}
                          {obj.shape === 'barcode' && (
                            <div className="w-full h-full flex items-center justify-center overflow-hidden">
                              <img
                                src={generateBarcodeSvg(obj.payload || 'ACS-94820', {
                                  fill: obj.fill,
                                  showLabel: obj.showTextLabel !== false,
                                })}
                                alt="Dynamic Barcode"
                                className="w-full h-full object-contain pointer-events-none"
                              />
                            </div>
                          )}

                          {/* Live Dynamic QR Code */}
                          {obj.shape === 'qr-code' && (
                            <div className="w-full h-full flex items-center justify-center overflow-hidden">
                              <img
                                src={generateQrCodeSvg(obj.payload || 'https://aestheticcardgenerator.pages.dev', {
                                  fill: obj.fill,
                                  showLabel: obj.showTextLabel,
                                })}
                                alt="Dynamic QR Code"
                                className="w-full h-full object-contain pointer-events-none"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {/* ─────────────────────────────────────────────────── */}
                      {/* SELECTION OVERLAY & RESIZE/ROTATE HANDLES          */}
                      {/* ─────────────────────────────────────────────────── */}
                      {isSelected && !obj.locked && (() => {
                        const invScale = 1 / Math.max(zoom, 0.25);
                        const handleSize = Math.round(11 * invScale);
                        const handleOffset = -handleSize / 2;
                        const stemHeight = Math.round(14 * invScale);
                        const rotateSize = Math.round(14 * invScale);
                        return (
                        <div
                          style={{
                            position: 'absolute',
                            inset: -3,
                            border: `${Math.max(1.5, 2 * invScale)}px solid ${isLight ? '#24211b' : '#E2D9C8'}`,
                            pointerEvents: 'none',
                            zIndex: 9999,
                          }}
                        >
                          {/* Floating Contextual Quick Actions Toolbar (counter-scaled so buttons stay tappable at low zoom) */}
                          <div
                            onMouseDown={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                            style={{
                              left: `${toolbarCenterX - obj.x}px`,
                              top: obj.y >= 56
                                ? undefined
                                : obj.y + obj.height + 48 <= doc.canvasHeight
                                  ? 'calc(100% + 10px)'
                                  : 4,
                              transform: `translateX(-50%) scale(${invScale})`,
                              transformOrigin: obj.y >= 56 ? 'center bottom' : 'center top',
                            }}
                            className="absolute -top-12 left-1/2 flex items-center gap-0.5 px-2 py-1 rounded-xl bg-[#171513] border border-[#39342d] shadow-lg z-[10000] pointer-events-auto select-none"
                          >
                            {obj.type === 'text' && (
                              <>
                                <button
                                  onClick={() => setEditingTextId(obj.id)}
                                  title="Edit text inline (or double-click text)"
                                  className="p-1 rounded-lg text-[var(--app-accent)] hover:text-[var(--app-text-primary)] hover:bg-white/10 transition-colors flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                                >
                                  <Type className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <div className="w-px h-3 bg-white/20 mx-0.5" />
                              </>
                            )}
                            <button
                              onClick={() => duplicateObject(obj.id)}
                              title="Duplicate layer"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteObject(obj.id)}
                              aria-label={`Delete ${obj.name}`}
                              title="Delete layer"
                              className="px-1.5 py-1 rounded-lg text-red-400 hover:text-red-300 hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1 text-[10px] font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                            <button
                              onClick={() => updateObject(obj.id, { locked: true })}
                              title="Lock layer"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                            <div className="w-px h-3 bg-white/20 mx-0.5" />
                            <button
                              onClick={() => reorderObject(obj.id, 'up')}
                              title="Bring layer forward"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5 rotate-180" />
                            </button>
                            <button
                              onClick={() => reorderObject(obj.id, 'down')}
                              title="Send layer backward"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                            <div className="w-px h-3 bg-white/20 mx-0.5" />
                            <button
                              onClick={() => handleAlign('hcenter')}
                              title="Center horizontally on canvas"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <AlignCenter className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleAlign('vmiddle')}
                              title="Center vertically on canvas"
                              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />
                            </button>
                            {obj.type === 'image' && (
                              <>
                                <div className="w-px h-3 bg-white/20 mx-0.5" />
                                <button
                                  onClick={() => {
                                    pendingReplaceLayerIdRef.current = obj.id;
                                    replaceFileInputRef.current?.click();
                                  }}
                                  title="Replace photo in-place"
                                  className="p-1 rounded-lg text-[var(--app-text-secondary)] hover:bg-white/10 transition-colors flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>Replace</span>
                                </button>
                                <button
                                  onClick={() => handleRemoveBackground(obj.id)}
                                  disabled={isRemovingBg}
                                  title="Remove background locally"
                                  className="p-1 rounded-lg text-[#24211b] dark:text-[#E2D9C8] hover:bg-white/10 transition-colors flex items-center gap-1 text-[11px] font-medium disabled:opacity-50 cursor-pointer"
                                >
                                  <Crop className="w-3 h-3" aria-hidden="true" />
                                  <span>{isRemovingBg ? `${bgProgress}%` : 'BG'}</span>
                                </button>
                              </>
                            )}
                          </div>

                          {/* Rotation handle protruding above */}
                          <div
                            onPointerDown={(e) => handleRotateHandlePointerDown(e, obj)}
                            style={{
                              position: 'absolute',
                              top: -(stemHeight + rotateSize),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: rotateSize,
                              height: rotateSize,
                              borderRadius: '50%',
                              backgroundColor: '#ffffff',
                              border: `${Math.max(1.5, 2 * invScale)}px solid ${isLight ? '#24211b' : '#E2D9C8'}`,
                              pointerEvents: 'auto',
                              cursor: 'grab',
                              touchAction: 'none',
                            }}
                            title="Rotate layer"
                          />
                          <div
                            style={{
                              position: 'absolute',
                              top: -stemHeight,
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: Math.max(1, invScale),
                              height: stemHeight,
                              backgroundColor: isLight ? '#24211b' : '#E2D9C8',
                            }}
                          />

                          {/* 8 Resize Handles */}
                          {[
                            { pos: 'nw', top: handleOffset, left: handleOffset, cursor: 'nwse-resize' },
                            { pos: 'n', top: handleOffset, left: '50%', cursor: 'ns-resize', transform: 'translateX(-50%)' },
                            { pos: 'ne', top: handleOffset, right: handleOffset, cursor: 'nesw-resize' },
                            { pos: 'e', top: '50%', right: handleOffset, cursor: 'ew-resize', transform: 'translateY(-50%)' },
                            { pos: 'se', bottom: handleOffset, right: handleOffset, cursor: 'nwse-resize' },
                            { pos: 's', bottom: handleOffset, left: '50%', cursor: 'ns-resize', transform: 'translateX(-50%)' },
                            { pos: 'sw', bottom: handleOffset, left: handleOffset, cursor: 'nesw-resize' },
                            { pos: 'w', top: '50%', left: handleOffset, cursor: 'ew-resize', transform: 'translateY(-50%)' },
                          ].map((handle) => (
                            <div
                              key={handle.pos}
                              onPointerDown={(e) => handleResizeHandlePointerDown(e, handle.pos, obj)}
                              style={{
                                position: 'absolute',
                                width: handleSize,
                                height: handleSize,
                                backgroundColor: '#ffffff',
                                border: `${Math.max(1.5, 2 * invScale)}px solid ${isLight ? '#24211b' : '#E2D9C8'}`,
                                borderRadius: 2,
                                pointerEvents: 'auto',
                                touchAction: 'none',
                                ...handle,
                              }}
                            />
                          ))}
                        </div>
                        );
                      })()}

                      {/* If locked, display lock badge & quick unlock button */}
                      {isSelected && obj.locked && (
                        <div
                          onMouseDown={(e) => e.stopPropagation()}
                          className="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#171513] border border-[#39342d] shadow-lg z-[10000] pointer-events-auto select-none"
                        >
                          <span className="text-[10px] text-amber-400 font-semibold flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                          <button
                            onClick={() => updateObject(obj.id, { locked: false })}
                            className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
                          >
                            Unlock
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
          </div>
        </main>

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* RIGHT SIDEBAR: Inspector & Layers (Desktop)                         */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        <aside
          className={`hidden lg:flex min-h-0 w-80 border-s flex-col shrink-0 transition-colors z-20 ${
            isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#171513] border-[#29251f]'
          }`}
        >
          {/* Sidebar Tabs */}
          <div className="flex border-b border-[#39342d]/40 p-1">
            <button
              onClick={() => setActiveSidebarTab('inspector')}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeSidebarTab === 'inspector'
                  ? isLight
                    ? 'bg-[var(--app-accent)] text-white shadow-sm'
                    : 'bg-[#29251f] text-white shadow-sm border border-[#444748]'
                  : 'text-[#81786d] hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Inspector</span>
            </button>
            <button
              onClick={() => setActiveSidebarTab('layers')}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeSidebarTab === 'layers'
                  ? isLight
                    ? 'bg-[var(--app-accent)] text-white shadow-sm'
                    : 'bg-[#29251f] text-white shadow-sm border border-[#444748]'
                  : 'text-[#81786d] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="tabular-nums">Layers ({formatCount(doc.objects.length)})</span>
            </button>
            <button
              onClick={() => setActiveSidebarTab('recycle')}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeSidebarTab === 'recycle'
                  ? isLight
                    ? 'bg-[var(--app-accent)] text-white shadow-sm'
                    : 'bg-[#29251f] text-white shadow-sm border border-[#444748]'
                  : 'text-[#81786d] hover:text-white'
              }`}
              title="Saved Clips & Recycle Tray (Notebook Page 3)"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--app-accent)]" />
              <span>Clips</span>
            </button>
          </div>

          {/* TAB 1: PROPERTIES INSPECTOR */}
          {activeSidebarTab === 'inspector' && (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-6">
              {/* A. If Object is Selected: Object Properties */}
              {selectedObject ? (
                <>
                  {/* Object Header: Name & Quick Actions */}
                  <div className="sticky top-0 z-10 -mx-4 px-4 py-2 flex items-center justify-between gap-2 border-b border-[#39342d]/30 bg-[var(--app-surface)]">
                    <div className="min-w-0 flex-1 me-2">
                      <span className="text-xs font-mono text-[#81786d] capitalize block">
                        {selectedObject.type} layer
                      </span>
                      <h4 className="text-sm font-semibold truncate [overflow-wrap:anywhere]" title={selectedObject.name}>
                        {selectedObject.name}
                      </h4>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() =>
                          updateObject(selectedObject.id, { locked: !selectedObject.locked })
                        }
                        aria-label={selectedObject.locked ? `Unlock ${selectedObject.name}` : `Lock ${selectedObject.name}`}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          selectedObject.locked
                            ? isLight
                              ? 'bg-[#24211b] text-white border-[#24211b]'
                              : 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8]'
                            : isLight
                            ? 'border-[#e3ddd3] text-[#81786d] hover:bg-[#f0ece4]'
                            : 'border-[#39342d] text-[#81786d] hover:bg-[#211e19]'
                        }`}
                        title={selectedObject.locked ? 'Unlock' : 'Lock position'}
                      >
                        {selectedObject.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => duplicateObject(selectedObject.id)}
                        aria-label={`Duplicate ${selectedObject.name}`}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isLight
                            ? 'border-[#e3ddd3] text-[#81786d] hover:bg-[#f0ece4]'
                            : 'border-[#39342d] text-[#81786d] hover:bg-[#211e19]'
                        }`}
                        title="Duplicate layer (⌘D)"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteObject(selectedObject.id)}
                        aria-label={`Delete ${selectedObject.name}`}
                        className={`px-2 py-1.5 rounded-lg border text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer flex items-center gap-1.5 text-xs shrink-0 ${
                          isLight ? 'border-[#e3ddd3]' : 'border-[#39342d]'
                        }`}
                        title="Delete layer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Alignment Toolbar */}
                  <div className="flex flex-col gap-1.5 pb-2 border-b border-[#39342d]/20">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#81786d]">Alignment</span>
                      <span className="text-[10px] font-mono opacity-50">Canvas Snap</span>
                    </div>
                    <div className={`grid grid-cols-6 gap-1 p-1 rounded-xl border ${isLight ? 'bg-[#f8f5ef] border-[#e3ddd3]' : 'bg-black/20 border-white/10'}`}>
                      <button onClick={() => handleAlign('left')} title="Align Left" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignLeft className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleAlign('hcenter')} title="Align Horizontal Center" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignCenter className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleAlign('right')} title="Align Right" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignRight className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleAlign('top')} title="Align Top" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignVerticalJustifyStart className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleAlign('vmiddle')} title="Align Vertical Middle" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignVerticalJustifyCenter className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleAlign('bottom')} title="Align Bottom" className="p-1.5 rounded-lg flex items-center justify-center hover:bg-black/10 text-[#81786d] hover:text-white cursor-pointer"><AlignVerticalJustifyEnd className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>

                  {/* Transform Grid (X, Y, W, H, Rotate) */}
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold text-[#81786d]">Transform & Dimensions</span>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">X</span>
                        <input
                          type="number"
                          aria-label="X coordinate"
                          min={-10000}
                          max={10000}
                          value={selectedObject.x}
                          onChange={(e) =>
                            updateObject(selectedObject.id, {
                              x: Math.max(-10000, Math.min(10000, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">Y</span>
                        <input
                          type="number"
                          aria-label="Y coordinate"
                          min={-10000}
                          max={10000}
                          value={selectedObject.y}
                          onChange={(e) =>
                            updateObject(selectedObject.id, {
                              y: Math.max(-10000, Math.min(10000, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">W</span>
                        <input
                          type="number"
                          aria-label="Layer width"
                          min={1}
                          max={16384}
                          value={selectedObject.width}
                          onChange={(e) =>
                            updateObject(selectedObject.id, {
                              width: Math.max(1, Math.min(16384, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">H</span>
                        <input
                          type="number"
                          aria-label="Layer height"
                          min={1}
                          max={16384}
                          value={selectedObject.height}
                          onChange={(e) =>
                            updateObject(selectedObject.id, {
                              height: Math.max(1, Math.min(16384, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs p-2 rounded-lg border border-[#39342d]/40">
                      <span className="text-[#81786d]">Rotation Angle</span>
                      <div className="flex items-center gap-1 font-mono">
                        <input
                          type="number"
                          aria-label="Rotation angle"
                          value={selectedObject.rotation || 0}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            const safeRot = Number.isFinite(raw) ? ((Math.round(raw) % 360) + 360) % 360 : 0;
                            updateObject(selectedObject.id, { rotation: safeRot });
                          }}
                          className="w-12 text-right bg-transparent focus:outline-none"
                        />
                        <span>°</span>
                      </div>
                    </div>
                  </div>

                  {/* ──────────────────────────────────────────────────────── */}
                  {/* TYPE-SPECIFIC CONTROLS                                   */}
                  {/* ──────────────────────────────────────────────────────── */}

                  {/* TEXT INSPECTOR */}
                  {selectedObject.type === 'text' && (
                    <div className="flex flex-col gap-3">
                      <span className="text-xs font-semibold text-[#81786d]">Typography & Content</span>
                      {/* Text content textarea */}
                      <textarea
                        maxLength={10000}
                        aria-label="Text layer content"
                        value={selectedObject.text}
                        onChange={(e) => updateObject(selectedObject.id, { text: e.target.value })}
                        rows={3}
                        className={`w-full p-2.5 rounded-xl text-xs border focus:outline-none focus:border-[var(--app-accent)] leading-relaxed ${
                          isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                        }`}
                        placeholder="Type text here..."
                      />

                      {/* Font Family */}
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <label htmlFor="desktop-font-family" className="text-[11px] text-[#81786d]">Font Family</label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setFontModalOpen(true)}
                              className="text-[10px] font-mono text-[var(--app-accent)] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Type className="w-2.5 h-2.5" /> Library
                            </button>
                            <button
                              type="button"
                              onClick={() => fontUploadInputRef.current?.click()}
                              className="text-[10px] font-mono text-[var(--app-accent)] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Upload className="w-2.5 h-2.5" /> + Upload
                            </button>
                          </div>
                          <input
                            ref={fontUploadInputRef}
                            type="file"
                            accept=".woff2,.woff,.ttf,.otf"
                            aria-label="Upload custom font file"
                            onChange={handleCustomFontUpload}
                            className="hidden"
                          />
                        </div>
                        <select
                          id="desktop-font-family"
                          value={resolveCanvasFontFamily(selectedObject.fontFamily)}
                          onChange={(e) => updateObject(selectedObject.id, { fontFamily: e.target.value })}
                          className={`w-full p-2 rounded-lg text-xs border focus:outline-none ${
                            isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                          }`}
                        >
                          {CANVAS_FONT_OPTIONS.map((font) => (
                            <option key={font.value} value={font.value}>
                              {font.label}
                            </option>
                          ))}
                          {customFonts.length > 0 && (
                            <optgroup label="Uploaded Custom Fonts">
                              {customFonts.map((f) => (
                                <option key={f.familyName} value={f.familyName}>
                                  {f.familyName.replace('Custom_', '').replace(/_/g, ' ')}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>

                      {/* Font Size & Weight */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="desktop-font-size" className="text-[11px] text-[#81786d]">Size ({selectedObject.fontSize}px)</label>
                          <input
                            id="desktop-font-size"
                            type="range"
                            min={10}
                            max={96}
                            value={selectedObject.fontSize}
                            onChange={(e) => updateObject(selectedObject.id, { fontSize: Number(e.target.value) })}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="desktop-font-weight" className="text-[11px] text-[#81786d]">Weight</label>
                          <select
                            id="desktop-font-weight"
                            value={selectedObject.fontWeight}
                            onChange={(e) =>
                              updateObject(selectedObject.id, {
                                fontWeight: e.target.value as TextCanvasObject['fontWeight'],
                              })
                            }
                            className={`w-full p-1.5 rounded-lg text-xs border focus:outline-none ${
                              isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                            }`}
                          >
                            <option value="400">Regular (400)</option>
                            <option value="500">Medium (500)</option>
                            <option value="600">Semibold (600)</option>
                            <option value="700">Bold (700)</option>
                            <option value="800">Extra Bold (800)</option>
                            <option value="900">Black (900)</option>
                          </select>
                        </div>
                      </div>

                      {/* Line Height & Letter Spacing */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="desktop-line-height" className="text-[11px] text-[#81786d]">Line Height ({selectedObject.lineHeight || 1.3})</label>
                          <input
                            id="desktop-line-height"
                            type="range"
                            min={0.9}
                            max={2.5}
                            step={0.05}
                            value={selectedObject.lineHeight || 1.3}
                            onChange={(e) => updateObject(selectedObject.id, { lineHeight: Number(e.target.value) })}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="desktop-letter-spacing" className="text-[11px] text-[#81786d]">Letter Spacing ({selectedObject.letterSpacing || 0}px)</label>
                          <input
                            id="desktop-letter-spacing"
                            type="range"
                            min={-2}
                            max={12}
                            step={0.5}
                            value={selectedObject.letterSpacing || 0}
                            onChange={(e) => updateObject(selectedObject.id, { letterSpacing: Number(e.target.value) })}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>
                      </div>

                      {/* Color & Alignment */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <label htmlFor="desktop-text-color" className="text-[11px] text-[#81786d]">Color</label>
                          <input
                            id="desktop-text-color"
                            type="color"
                            value={toHex6(selectedObject.color, '#191715')}
                            onChange={(e) => updateObject(selectedObject.id, { color: e.target.value })}
                            className="w-7 h-7 rounded-lg border border-transparent cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const picked = await pickColorWithEyedropper();
                              if (picked) updateObject(selectedObject.id, { color: picked });
                            }}
                            className="p-1.5 rounded border border-current/15 hover:bg-current/10 cursor-pointer"
                            title="Sample screen color with eyedropper"
                          >
                            <Pipette className="w-3 h-3 text-[#81786d]" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1 border rounded-lg p-0.5 border-[#39342d]/40">
                          {(['left', 'center', 'right'] as const).map((align) => (
                            <button
                              key={align}
                              onClick={() => updateObject(selectedObject.id, { align })}
                              className={`px-2 py-1 rounded text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                                selectedObject.align === align
                                    ? isLight
                                    ? 'bg-[var(--app-accent)] text-white'
                                    : 'bg-[#29251f] text-white'
                                  : 'text-[#81786d]'
                              }`}
                            >
                              {align}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Text Case & Italic */}
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-current/10">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-[#81786d] me-1">Case:</span>
                          {(['normal', 'uppercase', 'lowercase'] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => {
                                let newText = selectedObject.text;
                                if (c === 'uppercase') newText = selectedObject.text.toUpperCase();
                                else if (c === 'lowercase') newText = selectedObject.text.toLowerCase();
                                updateObject(selectedObject.id, { text: newText });
                              }}
                              className="px-1.5 py-0.5 rounded border border-current/15 text-[10px] font-mono hover:bg-current/10 cursor-pointer"
                            >
                              {c === 'normal' ? 'Aa' : c === 'uppercase' ? 'AA' : 'aa'}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateObject(selectedObject.id, {
                              fontStyle: selectedObject.fontStyle === 'italic' ? 'normal' : 'italic',
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                            selectedObject.fontStyle === 'italic'
                              ? 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8]'
                              : isLight
                              ? 'border-[#e3ddd3]'
                              : 'border-[#39342d]'
                          }`}
                        >
                          {selectedObject.fontStyle === 'italic' ? 'Italic' : 'Normal'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* IMAGE INSPECTOR */}
                  {selectedObject.type === 'image' && (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#81786d]">Photo Treatment</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleRemoveBackground(selectedObject.id)}
                            disabled={isRemovingBg}
                            className="text-[11px] font-semibold text-[#24211b] dark:text-[#E2D9C8] hover:underline cursor-pointer flex items-center gap-1 disabled:opacity-50"
                            title="Remove background locally"
                          >
                            <Crop className="w-3 h-3" aria-hidden="true" />
                            <span>{isRemovingBg ? `${bgProgress}%` : 'Remove BG'}</span>
                          </button>
                          <button
                            onClick={() => {
                              pendingReplaceLayerIdRef.current = selectedObject.id;
                              replaceFileInputRef.current?.click();
                            }}
                            className="text-[11px] font-semibold text-[var(--app-text-secondary)] hover:underline cursor-pointer flex items-center gap-1"
                            title="Replace image in-place keeping layout and crop"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Replace</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const { palette } = await extractPaletteFromImage(selectedObject.src, 5);
                                setExtractedImageColors(palette);
                                setToastMessage(`Extracted ${palette.length} colors from photo`);
                                setTimeout(() => setToastMessage(null), 3000);
                              } catch {
                                setToastMessage('Could not extract colors');
                                setTimeout(() => setToastMessage(null), 3000);
                              }
                            }}
                            className="text-[11px] font-semibold text-[var(--app-text-secondary)] hover:underline cursor-pointer flex items-center gap-1"
                            title="Extract 5 colors from this photo to apply to canvas"
                          >
                            <Pipette className="w-3 h-3" />
                            <span>Palette</span>
                          </button>
                        </div>
                      </div>

                      {extractedImageColors.length > 0 && (
                        <div className="p-2.5 rounded-xl border border-current/15 bg-current/5 flex flex-col gap-1.5">
                          <span className="text-xs font-mono opacity-75">
                            Extracted photo colors
                          </span>
                          <div className="flex items-center gap-1.5">
                            {extractedImageColors.map((col, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  commitDocumentChange({ ...doc, background: col });
                                  setToastMessage(`Background updated to ${col}`);
                                  setTimeout(() => setToastMessage(null), 3000);
                                }}
                                className="h-6 flex-1 rounded border border-current/20 hover:border-[var(--app-accent)] transition-colors cursor-pointer"
                                style={{ backgroundColor: col }}
                                title={`Set canvas background to ${col}`}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* One-Click Aesthetic Filters */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#81786d]">Filters</span>
                          <Sliders className="w-3 h-3 text-[#24211b] dark:text-[#E2D9C8]" aria-hidden="true" />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { id: 'original' as ImageFilterPreset, name: 'Original' },
                            { id: 'dither' as ImageFilterPreset, name: '1-Bit Dither' },
                            { id: 'photocopy' as ImageFilterPreset, name: 'Photocopy' },
                            { id: 'duotone' as ImageFilterPreset, name: 'Duotone' },
                            { id: 'warm90s' as ImageFilterPreset, name: 'Warm 90s Film' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              onClick={async () => {
                                if (f.id === 'original') {
                                  updateObject(selectedObject.id, { filterPreset: 'original', filteredSrc: undefined });
                                  showToast('Restored original photo');
                                  return;
                                }
                                try {
                                  const processed = await processImageFilter(selectedObject.src, f.id);
                                  updateObject(selectedObject.id, { filterPreset: f.id, filteredSrc: processed });
                                  showToast(`Applied ${f.name} filter`);
                                } catch (err) {
                                  showToast(err instanceof Error ? err.message : 'Could not apply filter to this image.');
                                }
                              }}
                              className={`p-2 rounded-xl text-left border text-xs font-semibold cursor-pointer transition-colors ${
                                selectedObject.filterPreset === f.id || (!selectedObject.filterPreset && f.id === 'original')
                                  ? isLight
                                    ? 'border-[#24211b] bg-[#24211b]/5 text-[#24211b] ring-1 ring-[#24211b]'
                                    : 'border-[#E2D9C8] bg-[#E2D9C8]/10 text-[#E2D9C8] ring-1 ring-[#E2D9C8]'
                                  : isLight ? 'border-[#e3ddd3] hover:bg-[#f8f5ef]' : 'border-[#39342d] hover:bg-[#211e19]'
                              }`}
                            >
                              <span className="truncate block">{f.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Shape Clipping Masks */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#81786d]">Shape Clipping Mask</span>
                          <Crop className="w-3 h-3 text-[var(--app-text-secondary)]" />
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {[
                            { id: 'none' as ImageClipMask, label: 'None' },
                            { id: 'circle' as ImageClipMask, label: 'Circle' },
                            { id: 'oval' as ImageClipMask, label: 'Oval' },
                            { id: 'star' as ImageClipMask, label: 'Star' },
                            { id: 'heart' as ImageClipMask, label: 'Heart' },
                            { id: 'id-frame' as ImageClipMask, label: 'ID Frame' },
                          ].map((mask) => (
                            <button
                              key={mask.id}
                              onClick={() => updateObject(selectedObject.id, { clipMask: mask.id })}
                              className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold border text-center cursor-pointer transition-colors ${
                                (selectedObject.clipMask || 'none') === mask.id
                                  ? isLight
                                    ? 'border-[#24211b] bg-[#24211b]/5 text-[#24211b] ring-1 ring-[#24211b]'
                                    : 'border-[#E2D9C8] bg-[#E2D9C8]/10 text-[#E2D9C8] ring-1 ring-[#E2D9C8]'
                                  : isLight ? 'border-[#e3ddd3] text-[#473f36] hover:bg-[#f8f5ef]' : 'border-[#39342d] text-[#81786d] hover:bg-[#211e19]'
                              }`}
                            >
                              {mask.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Fit Mode */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] text-[#81786d]">Fit Mode</label>
                        <div className="flex gap-1">
                          {(['cover', 'contain', 'fill'] as const).map((fit) => (
                            <button
                              key={fit}
                              onClick={() => updateObject(selectedObject.id, { objectFit: fit })}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                                selectedObject.objectFit === fit
                                  ? 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8]'
                                  : isLight
                                  ? 'border-[#e3ddd3] text-[#81786d]'
                                  : 'border-[#39342d] text-[#81786d]'
                              }`}
                            >
                              {fit}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Photo Crop, Zoom & Pan (Bug 10 Fix) */}
                      <div className="flex flex-col gap-2 p-2.5 rounded-xl border border-current/10 bg-black/5 dark:bg-white/5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#81786d]">Crop & Pan Alignment</span>
                          <span className="text-[10px] font-mono opacity-65">{((selectedObject as any).zoomScale || 1).toFixed(1)}x</span>
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[10px] text-[#81786d]">
                            <span>Zoom ({((selectedObject as any).zoomScale || 1).toFixed(1)}x)</span>
                            <button
                              onClick={() => updateObject(selectedObject.id, { zoomScale: 1, panX: 0, panY: 0 } as any)}
                              className="text-[#24211b] dark:text-[#E2D9C8] hover:underline cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                          <input
                            type="range"
                            aria-label="Image zoom"
                            min={1}
                            max={3}
                            step={0.05}
                            value={(selectedObject as any).zoomScale || 1}
                            onChange={(e) => updateObject(selectedObject.id, { zoomScale: Number(e.target.value) } as any)}
                            className="w-full accent-[#24211b] dark:accent-[#E2D9C8]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-0.5">
                            <label htmlFor="desktop-image-pan-x" className="text-[10px] text-[#81786d]">Pan X ({(selectedObject as any).panX || 0}%)</label>
                            <input
                              id="desktop-image-pan-x"
                              type="range"
                              min={-50}
                              max={50}
                              value={(selectedObject as any).panX || 0}
                              onChange={(e) => updateObject(selectedObject.id, { panX: Number(e.target.value) } as any)}
                              className="w-full accent-[var(--app-accent)]"
                            />
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <label htmlFor="desktop-image-pan-y" className="text-[10px] text-[#81786d]">Pan Y ({(selectedObject as any).panY || 0}%)</label>
                            <input
                              id="desktop-image-pan-y"
                              type="range"
                              min={-50}
                              max={50}
                              value={(selectedObject as any).panY || 0}
                              onChange={(e) => updateObject(selectedObject.id, { panY: Number(e.target.value) } as any)}
                              className="w-full accent-[var(--app-accent)]"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Corner Radius & Opacity */}
                      <div className="flex flex-col gap-1">
                        <label htmlFor="desktop-image-radius" className="text-[11px] text-[#81786d]">
                          Corner Radius ({selectedObject.borderRadius}px)
                        </label>
                        <input
                          id="desktop-image-radius"
                          type="range"
                          min={0}
                          max={100}
                          value={selectedObject.borderRadius}
                          onChange={(e) => updateObject(selectedObject.id, { borderRadius: Number(e.target.value) })}
                          className="w-full accent-[var(--app-accent)]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor="desktop-image-opacity" className="text-[11px] text-[#81786d]">
                          Opacity ({Math.round(selectedObject.opacity * 100)}%)
                        </label>
                        <input
                          id="desktop-image-opacity"
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={selectedObject.opacity}
                          onChange={(e) => updateObject(selectedObject.id, { opacity: Number(e.target.value) })}
                          className="w-full accent-[var(--app-accent)]"
                        />
                      </div>
                    </div>
                  )}

                  {/* SHAPE INSPECTOR */}
                  {selectedObject.type === 'shape' && (
                    <div className="flex flex-col gap-3">
                      <span className="text-xs font-semibold text-[#81786d]">Shape & Colors</span>
                      {/* Fill & Stroke */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="flex items-center gap-2">
                          <label htmlFor="desktop-shape-fill" className="text-[11px] text-[#81786d]">Fill</label>
                          <input
                            id="desktop-shape-fill"
                            type="color"
                            value={toHex6(selectedObject.fill, '#191715')}
                            onChange={(e) => updateObject(selectedObject.id, { fill: e.target.value })}
                            className="w-7 h-7 rounded-lg cursor-pointer"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label htmlFor="desktop-shape-border" className="text-[11px] text-[#81786d]">Border</label>
                          <input
                            id="desktop-shape-border"
                            type="color"
                            value={toHex6(selectedObject.stroke, '#000000')}
                            onChange={(e) => updateObject(selectedObject.id, { stroke: e.target.value })}
                            className="w-7 h-7 rounded-lg cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor="desktop-shape-border-width" className="text-[11px] text-[#81786d]">
                          Border Width ({selectedObject.strokeWidth}px)
                        </label>
                        <input
                          id="desktop-shape-border-width"
                          type="range"
                          min={0}
                          max={20}
                          value={selectedObject.strokeWidth}
                          onChange={(e) => updateObject(selectedObject.id, { strokeWidth: Number(e.target.value) })}
                          className="w-full accent-[var(--app-accent)]"
                        />
                      </div>

                      {selectedObject.shape === 'rounded-rect' && (
                        <div className="flex flex-col gap-1">
                          <label htmlFor="desktop-shape-radius" className="text-[11px] text-[#81786d]">
                            Corner Radius ({selectedObject.borderRadius}px)
                          </label>
                          <input
                            id="desktop-shape-radius"
                            type="range"
                            min={0}
                            max={60}
                            value={selectedObject.borderRadius}
                            onChange={(e) => updateObject(selectedObject.id, { borderRadius: Number(e.target.value) })}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>
                      )}

                      {/* Rubber Stamp Text Control */}
                      {selectedObject.shape === 'rubber-stamp' && (
                        <div className="flex flex-col gap-1 pt-1">
                          <label htmlFor="desktop-stamp-text" className="text-[11px] text-[#81786d]">Rubber Stamp Text</label>
                          <input
                            id="desktop-stamp-text"
                            type="text"
                            maxLength={50}
                            value={selectedObject.stampText || 'APPROVED'}
                            onChange={(e) => updateObject(selectedObject.id, { stampText: e.target.value.toUpperCase() })}
                            className={`w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border focus:outline-none ${
                              isLight ? 'bg-white border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                            }`}
                            placeholder="e.g. APPROVED / VIP / REJECTED"
                          />
                        </div>
                      )}

                      {/* 5-Star Rating Control */}
                      {selectedObject.shape === 'rating-stars' && (
                        <div className="flex flex-col gap-1 pt-1">
                          <label htmlFor="desktop-star-rating" className="flex items-center justify-between text-xs text-[#81786d]">
                            <span>Star Rating ({selectedObject.starRating ?? 5.0} / 5.0)</span>
                          </label>
                          <input
                            id="desktop-star-rating"
                            type="range"
                            min="0.5"
                            max="5.0"
                            step="0.5"
                            value={selectedObject.starRating ?? 5.0}
                            onChange={(e) => updateObject(selectedObject.id, { starRating: Number(e.target.value) })}
                            className="w-full accent-[#24211b] dark:accent-[#E2D9C8] cursor-pointer"
                          />
                        </div>
                      )}

                      {/* Live Barcode / QR Code Payload Binding */}
                      {(selectedObject.shape === 'barcode' || selectedObject.shape === 'qr-code') && (
                        <div className="flex flex-col gap-2 p-2.5 rounded-xl border border-current/15 bg-black/10 pt-2">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <label htmlFor="desktop-code-payload">{selectedObject.shape === 'qr-code' ? 'Live QR Payload' : 'Live Barcode Payload'}</label>
                            <span className="text-[10px] text-[#24211b] dark:text-[#E2D9C8] font-mono">Real-time SVG</span>
                          </div>
                          <input
                            id="desktop-code-payload"
                            type="text"
                            maxLength={selectedObject.shape === 'qr-code' ? 134 : 80}
                            value={selectedObject.payload || ''}
                            onChange={(e) => updateObject(selectedObject.id, { payload: e.target.value })}
                            className={`w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border focus:outline-none ${
                              isLight ? 'bg-white border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                            }`}
                            placeholder={selectedObject.shape === 'qr-code' ? 'Enter URL or text...' : 'e.g. ACS-94820'}
                          />
                          <label className="flex items-center gap-2 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={selectedObject.showTextLabel ?? (selectedObject.shape === 'barcode')}
                              onChange={(e) => updateObject(selectedObject.id, { showTextLabel: e.target.checked })}
                              className="accent-[#24211b] dark:accent-[#E2D9C8] w-3.5 h-3.5 cursor-pointer"
                            />
                            <span className="text-[11px] text-[#81786d]">Show human-readable text label underneath</span>
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Stacking Order buttons */}
                  <div className="flex flex-col gap-2 pt-3 border-t border-[#39342d]/30">
                    <span className="text-xs font-semibold text-[#81786d]">Stacking Order</span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        onClick={() => reorderObject(selectedObject.id, 'front')}
                        className={`p-2 rounded-lg border font-medium cursor-pointer ${
                          isLight ? 'border-[#e3ddd3] hover:bg-[#f0ece4]' : 'border-[#39342d] hover:bg-[#211e19]'
                        }`}
                      >
                        Bring to Front
                      </button>
                      <button
                        onClick={() => reorderObject(selectedObject.id, 'back')}
                        className={`p-2 rounded-lg border font-medium cursor-pointer ${
                          isLight ? 'border-[#e3ddd3] hover:bg-[#f0ece4]' : 'border-[#39342d] hover:bg-[#211e19]'
                        }`}
                      >
                        Send to Back
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                /* B. Nothing Selected: CANVAS & DOCUMENT PROPERTIES */
                <div className="flex flex-col gap-5">
                  <div className={`border p-3 ${isLight ? 'border-[#e3ddd3] bg-[#f8f5ef]' : 'border-[#39342d] bg-[#211e19]'}`}>
                    <h4 className="text-sm font-semibold text-[var(--app-text-primary)]">Quick start</h4>
                    <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--app-text-secondary)] ps-1">
                      <li><span dir="ltr" className="font-semibold text-[var(--app-text-primary)]">1.</span> Choose <strong>Add</strong> to place text, a photo, or a shape.</li>
                      <li><span dir="ltr" className="font-semibold text-[var(--app-text-primary)]">2.</span> Select an item to edit it here or on the canvas.</li>
                      <li><span dir="ltr" className="font-semibold text-[var(--app-text-primary)]">3.</span> Use <strong>Delete</strong> to remove it, or Undo to restore it.</li>
                    </ol>
                  </div>
                  <div className="pb-3 border-b border-[#39342d]/30">
                    <h4 className="text-base font-semibold">Canvas</h4>
                  </div>

                  {/* Canvas Presets */}
                  <details>
                    <summary className={`list-none flex items-center justify-between py-2 text-xs font-semibold cursor-pointer ${
                      isLight ? 'text-[#6b6257]' : 'text-[#a0a5ad]'
                    }`}>
                      <span>Canvas size</span>
                      <span dir="ltr" className="font-mono text-[11px] tabular-nums">{formatCount(doc.canvasWidth)} × {formatCount(doc.canvasHeight)}</span>
                    </summary>
                    <div className="flex flex-col gap-1.5 mt-1">
                      {CANVAS_DIMENSION_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          onClick={() => {
                            const resizedLayers = normalizeTemplateDimensions(
                              doc.objects as any,
                              doc.canvasWidth,
                              doc.canvasHeight,
                              preset.width,
                              preset.height
                            );
                            commitDocumentChange({
                              ...doc,
                              canvasWidth: preset.width,
                              canvasHeight: preset.height,
                              objects: resizedLayers as any,
                            });
                            showToast(`Resized canvas to ${preset.label} (${preset.width}×${preset.height}px).`);
                          }}
                          className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                            doc.canvasWidth === preset.width && doc.canvasHeight === preset.height
                              ? isLight
                                ? 'border-[#24211b] bg-[#24211b]/5 text-[#24211b] font-semibold'
                                : 'border-[#E2D9C8] bg-[#E2D9C8]/10 text-[#E2D9C8] font-semibold'
                              : isLight
                              ? 'border-[#e3ddd3] hover:bg-[#f8f5ef]'
                              : 'border-[#39342d] hover:bg-[#211e19]'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold">{preset.label}</div>
                            <div className="text-[10px] text-[#81786d]">{preset.description}</div>
                          </div>
                          <span dir="ltr" className="text-[10px] font-mono text-[#81786d] shrink-0">
                            {preset.width}×{preset.height}
                          </span>
                        </button>
                      ))}
                      <button
                        onClick={handleFitCardToCanvas}
                        className={`w-full mt-2 p-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          isLight
                            ? 'border-[#24211b]/30 bg-[#24211b]/5 text-[#24211b] hover:bg-[#24211b]/10'
                            : 'border-[#E2D9C8]/30 bg-[#E2D9C8]/5 text-[#E2D9C8] hover:bg-[#E2D9C8]/10'
                        }`}
                        title="Fit all card elements to fill current canvas dimensions"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Fit Content to Canvas</span>
                      </button>
                    </div>
                  </details>

                  {/* Custom Canvas Width & Height */}
                  <details>
                    <summary className={`py-2 text-xs font-semibold cursor-pointer ${
                      isLight ? 'text-[#6b6257]' : 'text-[#a0a5ad]'
                    }`}>Custom dimensions</summary>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono mt-1">
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">W</span>
                        <input
                          type="number"
                          aria-label="Canvas width"
                          min={300}
                          max={3840}
                          value={customWidthDraft}
                          onChange={(e) => setCustomWidthDraft(e.target.value)}
                          onBlur={() => {
                            const nextW = Math.max(300, Math.min(3840, Number(customWidthDraft) || doc.canvasWidth));
                            setCustomWidthDraft(String(nextW));
                            if (nextW !== doc.canvasWidth) commitDocumentChange({ ...doc, canvasWidth: nextW });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#39342d]/40">
                        <span className="text-[#81786d]">H</span>
                        <input
                          type="number"
                          aria-label="Canvas height"
                          min={300}
                          max={3840}
                          value={customHeightDraft}
                          onChange={(e) => setCustomHeightDraft(e.target.value)}
                          onBlur={() => {
                            const nextH = Math.max(300, Math.min(3840, Number(customHeightDraft) || doc.canvasHeight));
                            setCustomHeightDraft(String(nextH));
                            if (nextH !== doc.canvasHeight) commitDocumentChange({ ...doc, canvasHeight: nextH });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          className="w-full bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>
                  </details>

                  <section className="flex flex-col gap-3" aria-label="Design colors">
                    <div>
                      <h3 className="text-xs font-semibold text-[var(--app-text-primary)]">Design colors</h3>
                      <p className="mt-1 text-xs text-[var(--app-text-secondary)]">Replace a color across all layers. Photos stay as they are.</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {getDocumentColors(doc).map(color => (
                        <label key={color} className="flex items-center gap-2 rounded-md border border-[var(--app-border-subtle)] p-2">
                          <input type="color" value={toHex6(color, '#191715')} aria-label={`Replace ${color} throughout design`}
                            onChange={e => {
                              if (e.currentTarget.value !== color) commitDocumentChange(replaceDocumentColor(doc, color, e.currentTarget.value));
                            }}
                            className="h-8 w-8 shrink-0 cursor-pointer" />
                          <span dir="ltr" className="font-mono text-[10px] text-[var(--app-text-secondary)]">{color}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-[10px] text-[var(--app-text-muted)]">Choose a color to update matching layers. Undo restores it.</p>
                  </section>

                  {/* Background Color */}
                  <div className="flex flex-col gap-2">
                    <label htmlFor="canvas-bg-hex" className="text-xs font-semibold text-[#81786d]">Canvas Background</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        aria-label="Canvas background color picker"
                        value={toHex6(doc.background, '#ffffff')}
                        onChange={(e) => commitDocumentChange({ ...doc, background: e.target.value })}
                        className="w-8 h-8 rounded-lg cursor-pointer"
                      />
                      <input
                        id="canvas-bg-hex"
                        type="text"
                        maxLength={40}
                        value={doc.background}
                        onChange={(e) => commitDocumentChange({ ...doc, background: e.target.value })}
                        onBlur={() => {
                          const safe = sanitizeColor(doc.background, '#ffffff');
                          if (safe !== doc.background) {
                            commitDocumentChange({ ...doc, background: safe });
                            showToast('Invalid color reset to #ffffff.');
                          }
                        }}
                        className={`flex-1 p-2 rounded-lg text-xs font-mono border focus:outline-none ${
                          isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Quick Color Presets */}
                  <details>
                    <summary className={`py-2 text-xs font-semibold cursor-pointer ${
                      isLight ? 'text-[#6b6257]' : 'text-[#a0a5ad]'
                    }`}>Color presets</summary>
                    <div className="grid grid-cols-6 gap-1.5 mt-1">
                    {[
                      '#ffffff',
                      '#f4ede4',
                      '#f8f8f8',
                      '#fff0f3',
                      '#f2effe',
                      '#111111',
                      '#171513',
                      '#e4ff37',
                      '#efe5cb',
                      '#f2f8f4',
                      '#2563eb',
                      '#0a0a0a',
                    ].map((c) => (
                      <button
                        key={c}
                        onClick={() => commitDocumentChange({ ...doc, background: c })}
                        style={{ backgroundColor: c }}
                        className="w-8 h-8 rounded-lg border border-black/20 hover:border-[var(--app-accent)] transition-colors cursor-pointer"
                        title={c}
                      />
                    ))}
                    </div>
                  </details>

                </div>
              )}
            </div>
          )}

          {/* TAB 2: LAYERS PANEL (Grouped Folders & Flat View - Leftover Item 5) */}
          {activeSidebarTab === 'layers' && (
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              {/* Header with View Toggle */}
              <div className="flex items-center justify-between px-1 py-1 text-xs">
                <div className="flex items-center gap-1 bg-black/10 dark:bg-white/10 p-0.5 rounded-lg">
                  <button
                    onClick={() => setLayerViewMode('folders')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                      layerViewMode === 'folders'
                        ? 'bg-[#E2D9C8] text-[#24211b] shadow-sm'
                        : 'text-[#81786d] hover:text-white'
                    }`}
                  >
                    Folders (4)
                  </button>
                  <button
                    onClick={() => setLayerViewMode('flat')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                      layerViewMode === 'flat'
                        ? 'bg-[#E2D9C8] text-[#24211b] shadow-sm'
                        : 'text-[#81786d] hover:text-white'
                    }`}
                  >
                    Stacking
                  </button>
                </div>
                <span className="text-[11px] font-mono text-[#81786d] tabular-nums">
                  {pluralize(doc.objects.length, 'Layer')}
                </span>
              </div>

              {doc.objects.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#81786d]">
                  No layers on canvas yet. Choose Add on the toolbar to place your first text, photo, or shape.
                </div>
              ) : layerViewMode === 'folders' ? (
                /* Grouped 4-Folder Architecture */
                <div className="flex flex-col gap-2">
                  {/* Folder 1: Profile Photo & Avatar */}
                  {(() => {
                    const photos = doc.objects.filter(
                      (o) => o.type === 'image' && !(o.name || '').toLowerCase().includes('barcode') && !(o.name || '').toLowerCase().includes('qr')
                    );
                    return (
                      <div className="border border-current/10 rounded-2xl overflow-hidden bg-black/5 dark:bg-black/20">
                        <button
                          onClick={() => setFolderOpen((f) => ({ ...f, photo: !f.photo }))}
                          className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <div className="flex items-center gap-2">
                            {folderOpen.photo ? <FolderOpen className="w-4 h-4 text-[var(--app-text-secondary)]" /> : <Folder className="w-4 h-4 text-[var(--app-text-secondary)]" />}
                            <span>1. Profile photo &amp; avatar</span>
                          </div>
                          <span className="text-[10px] opacity-60 font-mono">{photos.length}</span>
                        </button>
                        {folderOpen.photo && (
                          <div className="p-2 pt-0 flex flex-col gap-1.5">
                            {photos.length === 0 ? (
                              <div className="p-2 text-[11px] opacity-60 italic text-center">No photos on canvas. Click Photo on left toolbar.</div>
                            ) : (
                              photos.map((obj) => (
                                <div
                                  key={obj.id}
                                  onClick={() => setSelectedId(obj.id)}
                                  className={`p-2 rounded-xl border flex flex-col gap-2 cursor-pointer transition-colors ${
                                    obj.id === selectedId
                                      ? 'border-[var(--app-accent)] bg-[var(--color-accent-soft)]'
                                      : 'border-current/10 hover:bg-black/5 dark:hover:bg-white/5'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold truncate max-w-[140px]">{obj.name}</span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedId(obj.id);
                                          pendingReplaceLayerIdRef.current = obj.id;
                                          replaceFileInputRef.current?.click();
                                        }}
                                        className="text-[10px] font-bold text-[var(--app-text-secondary)] hover:underline cursor-pointer"
                                      >
                                        Replace
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedId(obj.id);
                                          handleRemoveBackground(obj.id);
                                        }}
                                        className="text-[10px] font-bold text-[#24211b] dark:text-[#E2D9C8] hover:underline cursor-pointer"
                                      >
                                        Remove BG
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Folder 2: Editable Text Fields */}
                  {(() => {
                    const texts = doc.objects.filter((o) => o.type === 'text') as TextCanvasObject[];
                    return (
                      <div className="border border-current/10 rounded-2xl overflow-hidden bg-black/5 dark:bg-black/20">
                        <button
                          onClick={() => setFolderOpen((f) => ({ ...f, text: !f.text }))}
                          className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <div className="flex items-center gap-2">
                            {folderOpen.text ? <FolderOpen className="w-4 h-4 text-[var(--app-text-secondary)]" /> : <Folder className="w-4 h-4 text-[var(--app-text-secondary)]" />}
                            <span>2. Editable text fields</span>
                          </div>
                          <span className="text-[10px] opacity-60 font-mono">{texts.length}</span>
                        </button>
                        {folderOpen.text && (
                          <div className="p-2 pt-0 flex flex-col gap-2">
                            {texts.map((obj) => (
                              <div
                                key={obj.id}
                                onClick={() => setSelectedId(obj.id)}
                                className={`p-2 rounded-xl border flex flex-col gap-1 cursor-pointer transition-colors ${
                                  obj.id === selectedId
                                    ? 'border-[var(--app-accent)] bg-[var(--color-accent-soft)]'
                                    : 'border-current/10 hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-semibold opacity-75">{obj.name}</span>
                                  <span className="text-[9px] font-mono opacity-50">{obj.fontSize}px</span>
                                </div>
                                <textarea
                                  rows={obj.text.includes('\n') ? 2 : 1}
                                  maxLength={10000}
                                  aria-label={`Edit ${obj.name}`}
                                  value={obj.text}
                                  onChange={(e) => updateObject(obj.id, { text: e.target.value })}
                                  className={`w-full px-2 py-1 rounded text-xs border outline-none font-medium resize-y ${
                                    isLight
                                      ? 'bg-white border-[#d4cdbf] text-[#292620] focus:border-[var(--app-accent)]'
                                      : 'bg-[#211e19] border-[#3b352e] text-white focus:border-[var(--app-accent)]'
                                  }`}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Folder 3: Stamps, Barcodes & Accents */}
                  {(() => {
                    const accents = doc.objects.filter(
                      (o) =>
                        (o.type === 'image' && ((o.name || '').toLowerCase().includes('barcode') || (o.name || '').toLowerCase().includes('qr'))) ||
                        (o.type === 'shape' && !o.isBackground && o.width < doc.canvasWidth * 0.9)
                    );
                    return (
                      <div className="border border-current/10 rounded-2xl overflow-hidden bg-black/5 dark:bg-black/20">
                        <button
                          onClick={() => setFolderOpen((f) => ({ ...f, accents: !f.accents }))}
                          className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <div className="flex items-center gap-2">
                            {folderOpen.accents ? <FolderOpen className="w-4 h-4 text-[#24211b] dark:text-[#E2D9C8]" /> : <Folder className="w-4 h-4 text-[#24211b] dark:text-[#E2D9C8]" />}
                            <span>3. Stamps, barcodes &amp; accents</span>
                          </div>
                          <span className="text-[10px] opacity-60 font-mono">{accents.length}</span>
                        </button>
                        {folderOpen.accents && (
                          <div className="p-2 pt-0 flex flex-col gap-1.5">
                            {accents.map((obj) => (
                              <div
                                key={obj.id}
                                onClick={() => setSelectedId(obj.id)}
                                className={`p-2 rounded-xl border flex items-center justify-between text-xs cursor-pointer ${
                                  obj.id === selectedId
                                    ? 'border-[#E2D9C8] bg-[#E2D9C8]/10'
                                    : 'border-current/10 hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <span className="font-semibold truncate max-w-[150px]">{obj.name}</span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSaveToRecycleClips(obj);
                                  }}
                                  className="text-[10px] font-bold text-[var(--app-accent)] hover:underline cursor-pointer"
                                  title="Save to Recycle Tray"
                                >
                                  + Save Clip
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Folder 4: Card Frame & Background */}
                  {(() => {
                    const frames = doc.objects.filter(
                      (o) =>
                        o.isBackground ||
                        (o.type === 'shape' && o.width >= doc.canvasWidth * 0.9) ||
                        (o.name || '').toLowerCase().includes('border') ||
                        (o.name || '').toLowerCase().includes('frame') ||
                        (o.name || '').toLowerCase().includes('background')
                    );
                    return (
                      <div className="border border-current/10 rounded-2xl overflow-hidden bg-black/5 dark:bg-black/20">
                        <button
                          onClick={() => setFolderOpen((f) => ({ ...f, frame: !f.frame }))}
                          className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <div className="flex items-center gap-2">
                            {folderOpen.frame ? <FolderOpen className="w-4 h-4 text-[var(--app-text-secondary)]" /> : <Folder className="w-4 h-4 text-[var(--app-text-secondary)]" />}
                            <span>4. Card frame &amp; background</span>
                          </div>
                          <span className="text-[10px] opacity-60 font-mono">{frames.length}</span>
                        </button>
                        {folderOpen.frame && (
                          <div className="p-2 pt-0 flex flex-col gap-1.5">
                            {frames.map((obj) => (
                              <div
                                key={obj.id}
                                onClick={() => setSelectedId(obj.id)}
                                className={`p-2 rounded-xl border flex items-center justify-between text-xs cursor-pointer ${
                                  obj.id === selectedId
                                    ? 'border-[var(--app-accent)] bg-[var(--color-accent-soft)]'
                                    : 'border-current/10 hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <span className="font-semibold truncate max-w-[150px]">{obj.name}</span>
                                <span className="text-[10px] opacity-60 font-mono">{obj.width}×{obj.height}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* Flat Stacking Order */
                [...doc.objects]
                  .sort((a, b) => b.zIndex - a.zIndex)
                  .map((obj) => {
                    const isSelected = obj.id === selectedId;
                    return (
                      <div
                        key={obj.id}
                        onClick={() => setSelectedId(obj.id)}
                        className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer group ${
                          isSelected
                            ? 'bg-[var(--color-accent-soft)] border-[var(--app-accent)] text-[var(--app-accent)] font-semibold'
                            : isLight
                            ? 'bg-[#f8f5ef] border-[#e3ddd3] hover:bg-[#f0ece4]'
                            : 'bg-[#211e19] border-[#39342d] hover:bg-[#29251f]'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {obj.type === 'text' && <Type className="w-3.5 h-3.5 text-[var(--app-text-secondary)] shrink-0" />}
                          {obj.type === 'image' && <ImageIcon className="w-3.5 h-3.5 text-[var(--app-text-secondary)] shrink-0" />}
                          {obj.type === 'shape' && <Square className="w-3.5 h-3.5 text-[var(--app-text-secondary)] shrink-0" />}
                          <span className="text-xs truncate max-w-[140px]">{obj.name}</span>
                        </div>
                        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateObject(obj.id, { visible: !obj.visible });
                            }}
                            className="p-1 hover:text-white"
                            title={obj.visible ? 'Hide layer' : 'Show layer'}
                            aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
                          >
                            {obj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#81786d]" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateObject(obj.id, { locked: !obj.locked });
                            }}
                            className="p-1 hover:text-white"
                            title={obj.locked ? 'Unlock' : 'Lock'}
                            aria-label={obj.locked ? `Unlock ${obj.name}` : `Lock ${obj.name}`}
                          >
                            {obj.locked ? <Lock className="w-3.5 h-3.5 text-[#24211b] dark:text-[#E2D9C8]" /> : <Unlock className="w-3.5 h-3.5 text-[#81786d]" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteObject(obj.id);
                            }}
                            className="p-1 text-red-500 hover:text-red-400"
                            title="Delete"
                            aria-label={`Delete ${obj.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          )}

          {/* TAB 3: RECYCLE TRAY & SAVED CLIPS (Leftover Item 6) */}
          {activeSidebarTab === 'recycle' && (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--app-accent)] font-mono">
                    <RefreshCw className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
                    <span>Recycle drawer</span>
                  </span>
                  <span className="text-[11px] tabular-nums text-[#81786d]">{savedClips.length} Clips</span>
                </div>
                <p className="text-[11px] text-[#81786d] leading-relaxed">
                  Recycle any custom-styled text, cutout photo, or stamp across cards.
                </p>
              </div>

              {selectedObject && (
                <button
                  onClick={() => handleSaveToRecycleClips(selectedObject)}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer ${
                    isLight
                      ? 'bg-[var(--app-accent)] text-[var(--app-accent-ink)] hover:bg-[var(--app-accent-hover)]'
                      : 'bg-[var(--app-accent)] text-[var(--app-accent-ink)] hover:bg-[var(--app-accent-hover)]'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Save "{selectedObject.name}" to Clips</span>
                </button>
              )}

              <div className="flex flex-col gap-2 pt-2">
                <span className="text-xs font-medium text-[#81786d]">
                  Reusable clips
                </span>
                {savedClips.map((clip) => (
                  <div
                    key={clip.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 shadow-sm ${
                      isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <div className="w-8 h-8 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0">
                        {clip.type === 'image' ? (
                          <ImageIcon className="w-4 h-4 text-[var(--app-text-secondary)]" />
                        ) : clip.type === 'text' ? (
                          <Type className="w-4 h-4 text-[var(--app-text-secondary)]" />
                        ) : (
                          <Layers className="w-4 h-4 text-[#24211b] dark:text-[#E2D9C8]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="truncate">
                        <span className="text-xs font-bold truncate block">{clip.name}</span>
                        <span className="text-[10px] font-mono text-[#81786d]">{clip.width}×{clip.height}px</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleInsertRecycledClip(clip)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                        isLight
                          ? 'bg-[#f0ede7] hover:bg-[#e3ddd3] text-[#292620]'
                          : 'bg-[#29251f] hover:bg-[#3b352e] text-[#E2D9C8]'
                      }`}
                    >
                      + Use
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MOBILE BOTTOM DOCKED CANVAS ACTION BAR (< lg)                         */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      <div
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] transition-colors ${
          isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#24211b] border-[#39342d]'
        }`}
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          <button
            onClick={() => {
              setMobileAddSheetOpen(true);
              setMobileInspectorOpen(false);
            }}
            className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              mobileAddSheetOpen
                ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b] shadow-sm'
                : isLight ? 'text-[#6b6257] hover:bg-[#f0ece4]' : 'text-[#c7c0b5] hover:bg-[#211e19]'
            }`}
          >
            <FilePlus className="w-4 h-4" />
            <span>+ Add</span>
          </button>

          <button
            onClick={() => {
              setActiveSidebarTab('inspector');
              setMobileInspectorOpen(true);
              setMobileAddSheetOpen(false);
            }}
            className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              mobileInspectorOpen && activeSidebarTab === 'inspector'
                ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b] shadow-sm'
                : isLight ? 'text-[#6b6257] hover:bg-[#f0ece4]' : 'text-[#c7c0b5] hover:bg-[#211e19]'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>{selectedObject ? 'Edit' : 'Inspector'}</span>
          </button>

          <button
            onClick={() => {
              setActiveSidebarTab('layers');
              setMobileInspectorOpen(true);
              setMobileAddSheetOpen(false);
            }}
            className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              mobileInspectorOpen && activeSidebarTab === 'layers'
                ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b] shadow-sm'
                : isLight ? 'text-[#6b6257] hover:bg-[#f0ece4]' : 'text-[#c7c0b5] hover:bg-[#211e19]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Layers ({doc.objects.length})</span>
          </button>

          <button
            onClick={handleFitToScreen}
            className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              isLight ? 'text-[#6b6257] hover:bg-[#f0ece4]' : 'text-[#c7c0b5] hover:bg-[#211e19]'
            }`}
            title="Fit canvas to phone screen"
          >
            <ZoomIn className="w-4 h-4" />
            <span>Fit {Math.round(zoom * 100)}%</span>
          </button>
        </div>
      </div>

      {/* MOBILE ADD ELEMENT SHEET */}
      {mobileAddSheetOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 bg-black/70 z-50 animate-fade-in"
            onClick={() => setMobileAddSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            className={`lg:hidden fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t shadow-2xl p-4 flex flex-col max-h-[75vh] animate-lg-sheet-in transition-colors ${
              isLight ? 'bg-white border-[#e3ddd3] text-[var(--app-accent)]' : 'bg-[#24211b] border-[#39342d] text-[#e1e2e7]'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-current/10 shrink-0">
              <h3 className="text-[13px] font-semibold">Add elements</h3>
              <button
                onClick={() => setMobileAddSheetOpen(false)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)]"
              >
                Done
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <button
                onClick={() => {
                  setTemplateDrawerOpen(true);
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[var(--app-accent)]"
              >
                <LayoutTemplate className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">Templates</span>
              </button>

              <button
                onClick={() => {
                  setMediaModalOpen(true);
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[var(--app-accent)]"
              >
                <BookOpen className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">Book / Song</span>
              </button>

              <button
                onClick={() => {
                  addObject(createTextObject({ text: 'Your text here', fontSize: 24, color: getCanvasDefaultTextColor(doc.background) }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Type className="w-5 h-5 text-[var(--app-text-secondary)]" />
                <span className="text-xs font-medium">Text</span>
              </button>

              <button
                onClick={() => {
                  fileInputRef.current?.click();
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Upload className="w-5 h-5 text-[var(--app-text-secondary)]" />
                <span className="text-xs font-medium">Upload Photo</span>
              </button>

              <button
                onClick={() => {
                  addObject(createImageObject(ASSET_AVATARS.jenniePretty, { name: 'Illustrated Avatar', width: 140, height: 140 }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Smile className="w-5 h-5 text-[var(--app-text-secondary)]" aria-hidden="true" />
                <span className="text-xs font-medium">Avatar</span>
              </button>

              <button
                onClick={() => {
                  addObject(createShapeObject('rect', { name: 'Card Box', width: 200, height: 120, fill: '#e4ddcf' }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Square className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">Box</span>
              </button>

              <button
                onClick={() => {
                  addObject(createShapeObject('circle', { name: 'Circle Badge', width: 100, height: 100, fill: '#e4ddcf' }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Circle className="w-5 h-5 text-[var(--app-text-secondary)]" />
                <span className="text-xs font-medium">Circle</span>
              </button>

              <button
                onClick={() => {
                  addObject(createShapeObject('star', { name: 'Star Badge', width: 80, height: 80, fill: '#d8cfbd' }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Star className="w-5 h-5 text-[var(--app-text-secondary)]" />
                <span className="text-xs font-medium">Star</span>
              </button>

              <button
                onClick={() => {
                  addObject(createShapeObject('heart', { name: 'Heart Stamp', width: 80, height: 80, fill: '#d8cfbd' }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Heart className="w-5 h-5 text-[var(--app-text-secondary)]" />
                <span className="text-xs font-medium">Heart</span>
              </button>

              <button
                onClick={() => {
                  addObject(createImageObject(ASSET_STICKERS.barcode, { name: 'Barcode Sticker', width: 200, height: 50 }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Barcode className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">Barcode</span>
              </button>

              <button
                onClick={() => {
                  addObject(createImageObject(ASSET_STICKERS.qrCode, { name: 'QR Code Sticker', width: 80, height: 80 }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <QrCode className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">QR Code</span>
              </button>

              <button
                onClick={() => {
                  addObject(createImageObject(ASSET_STICKERS.mochiCloud, { name: 'Mochi Cloud', width: 80, height: 80 }));
                  setMobileAddSheetOpen(false);
                }}
                className="p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer hover:border-[#24211b] dark:hover:border-[#E2D9C8]"
              >
                <Smile className="w-5 h-5 text-[var(--app-accent)]" />
                <span className="text-xs font-medium">Mochi Cloud</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* MOBILE INSPECTOR & LAYERS SHEET */}
      {mobileInspectorOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 bg-black/70 z-50 animate-fade-in"
            onClick={() => setMobileInspectorOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Layer inspector"
            className={`lg:hidden fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t shadow-2xl flex flex-col max-h-[75vh] animate-lg-sheet-in transition-colors ${
              isLight ? 'bg-white border-[#e3ddd3] text-[#24211b]' : 'bg-[#24211b] border-[#39342d] text-[#e1e2e7]'
            }`}
          >
            {/* Sheet Tabs Header */}
            <div className={`p-2 border-b flex items-center justify-between shrink-0 ${isLight ? 'border-[#e3ddd3]' : 'border-[#39342d]'}`}>
              <div className="flex gap-1">
                <button
                  onClick={() => setActiveSidebarTab('inspector')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeSidebarTab === 'inspector'
                      ? isLight ? 'bg-[#24211b] text-white' : 'bg-[#E2D9C8] text-[#24211b]'
                      : 'text-[#81786d]'
                  }`}
                >
                  Inspector
                </button>
                <button
                  onClick={() => setActiveSidebarTab('layers')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeSidebarTab === 'layers'
                      ? isLight ? 'bg-[#24211b] text-white' : 'bg-[#E2D9C8] text-[#24211b]'
                      : 'text-[#81786d]'
                  }`}
                >
                  Layers ({formatCount(doc.objects.length)})
                </button>
              </div>
              <button
                onClick={() => setMobileInspectorOpen(false)}
                className="px-2.5 py-1 text-xs font-semibold text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)]"
              >
                Done
              </button>
            </div>

            {/* Content Container */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-12">
              {activeSidebarTab === 'inspector' ? (
                selectedObject ? (
                  <div className="flex flex-col gap-4">
                    {/* Mobile Inspector Header with Quick Layer Switcher */}
                    <div className="sticky top-0 z-10 -mx-4 px-4 py-2 flex items-center justify-between border-b border-current/10 bg-[var(--app-surface)]">
                      <div className="flex items-center gap-2 min-w-0 flex-1 me-2">
                        <select
                          value={selectedObject.id}
                          onChange={(e) => setSelectedId(e.target.value)}
                          className={`text-xs font-semibold rounded-lg px-2 py-1.5 border max-w-[170px] truncate cursor-pointer ${
                            isLight ? 'bg-white border-[#d4cdbf] text-[var(--app-accent)]' : 'bg-[#1a1713] border-[#39342d] text-white'
                          }`}
                          aria-label="Switch selected layer"
                        >
                          {doc.objects.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} ({o.type})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => updateObject(selectedObject.id, { locked: !selectedObject.locked })}
                          aria-label={selectedObject.locked ? `Unlock ${selectedObject.name}` : `Lock ${selectedObject.name}`}
                          className={`p-2 rounded-lg border transition-colors cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center ${
                            selectedObject.locked
                              ? isLight ? 'bg-[#24211b] text-white border-[#24211b]' : 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8]'
                              : isLight ? 'border-[#e3ddd3] text-[#81786d]' : 'border-[#39342d] text-[#81786d]'
                          }`}
                          title={selectedObject.locked ? 'Unlock' : 'Lock position'}
                        >
                          {selectedObject.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => duplicateObject(selectedObject.id)}
                          aria-label={`Duplicate ${selectedObject.name}`}
                          className={`p-2 rounded-lg border transition-colors cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center ${
                            isLight ? 'border-[#e3ddd3] text-[#81786d]' : 'border-[#39342d] text-[#81786d]'
                          }`}
                          title="Duplicate layer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteObject(selectedObject.id)}
                          aria-label={`Delete ${selectedObject.name}`}
                          className="p-2 rounded-lg text-red-400 hover:bg-red-500/10 min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
                          title="Delete layer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* TEXT EDITING CONTROLS */}
                    {selectedObject.type === 'text' && (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="mobile-text-content" className="text-xs font-semibold">Text Content</label>
                          <textarea
                            id="mobile-text-content"
                            maxLength={10000}
                            value={(selectedObject as TextCanvasObject).text}
                            onChange={(e) => updateObject(selectedObject.id, { text: e.target.value })}
                            rows={2}
                            className={`w-full rounded-xl p-2.5 text-xs border focus:outline-none ${
                              isLight ? 'bg-white border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                            }`}
                          />
                        </div>

                        {/* Font Family */}
                        <div className="flex flex-col gap-1">
                          <label htmlFor="mobile-font-family" className="text-[11px] font-semibold text-[#81786d]">Font Family</label>
                          <select
                            id="mobile-font-family"
                            value={resolveCanvasFontFamily((selectedObject as TextCanvasObject).fontFamily)}
                            onChange={(e) => updateObject(selectedObject.id, { fontFamily: e.target.value })}
                            className={`w-full p-2 rounded-lg text-xs border focus:outline-none ${
                              isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                            }`}
                          >
                            {CANVAS_FONT_OPTIONS.map((font) => (
                              <option key={font.value} value={font.value}>
                                {font.label}
                              </option>
                            ))}
                            {customFonts.length > 0 && (
                              <optgroup label="Uploaded Custom Fonts">
                                {customFonts.map((f) => (
                                  <option key={f.familyName} value={f.familyName}>
                                    {f.familyName.replace('Custom_', '').replace(/_/g, ' ')}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>

                        {/* Size & Weight */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-font-size" className="text-[11px] text-[#81786d]">Size ({(selectedObject as TextCanvasObject).fontSize}px)</label>
                            <input
                              id="mobile-font-size"
                              type="range"
                              min={10}
                              max={96}
                              value={(selectedObject as TextCanvasObject).fontSize}
                              onChange={(e) => updateObject(selectedObject.id, { fontSize: Number(e.target.value) })}
                              className="w-full accent-[var(--app-accent)]"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-font-weight" className="text-[11px] text-[#81786d]">Weight</label>
                            <select
                              id="mobile-font-weight"
                              value={(selectedObject as TextCanvasObject).fontWeight}
                              onChange={(e) =>
                                updateObject(selectedObject.id, {
                                  fontWeight: e.target.value as TextCanvasObject['fontWeight'],
                                })
                              }
                              className={`w-full p-1.5 rounded-lg text-xs border focus:outline-none ${
                                isLight ? 'bg-[#f8f5ef] border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                              }`}
                            >
                              <option value="400">Regular (400)</option>
                              <option value="500">Medium (500)</option>
                              <option value="600">Semibold (600)</option>
                              <option value="700">Bold (700)</option>
                              <option value="800">Extra Bold (800)</option>
                              <option value="900">Black (900)</option>
                            </select>
                          </div>
                        </div>

                        {/* Color & Alignment */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1.5">
                            <label htmlFor="mobile-text-color" className="text-[11px] text-[#81786d]">Color</label>
                            <input
                              id="mobile-text-color"
                              type="color"
                              value={toHex6((selectedObject as TextCanvasObject).color, '#191715')}
                              onChange={(e) => updateObject(selectedObject.id, { color: e.target.value })}
                              className="w-7 h-7 rounded-lg border border-transparent cursor-pointer"
                            />
                          </div>

                          <div className="flex items-center gap-1 border rounded-lg p-0.5 border-current/20">
                            {(['left', 'center', 'right'] as const).map((align) => (
                              <button
                                key={align}
                                onClick={() => updateObject(selectedObject.id, { align })}
                                className={`px-2 py-1 rounded text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                                  (selectedObject as TextCanvasObject).align === align
                                    ? isLight ? 'bg-[var(--app-accent)] text-white' : 'bg-[#29251f] text-white'
                                    : 'text-[#81786d]'
                                }`}
                              >
                                {align}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SHAPE EDITING CONTROLS */}
                    {selectedObject.type === 'shape' && (
                      <div className="flex flex-col gap-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex items-center gap-2">
                            <label htmlFor="mobile-shape-fill" className="text-[11px] text-[#81786d]">Fill Color</label>
                            <input
                              id="mobile-shape-fill"
                              type="color"
                              value={toHex6((selectedObject as any).fill, '#ffffff')}
                              onChange={(e) => updateObject(selectedObject.id, { fill: e.target.value } as any)}
                              className="w-7 h-7 rounded-lg cursor-pointer"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <label htmlFor="mobile-shape-border" className="text-[11px] text-[#81786d]">Border Color</label>
                            <input
                              id="mobile-shape-border"
                              type="color"
                              value={toHex6((selectedObject as any).stroke, '#000000')}
                              onChange={(e) => updateObject(selectedObject.id, { stroke: e.target.value } as any)}
                              className="w-7 h-7 rounded-lg cursor-pointer"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor="mobile-shape-border-width" className="text-[11px] text-[#81786d]">
                            Border Width ({(selectedObject as any).strokeWidth || 0}px)
                          </label>
                          <input
                            id="mobile-shape-border-width"
                            type="range"
                            min={0}
                            max={20}
                            value={(selectedObject as any).strokeWidth || 0}
                            onChange={(e) => updateObject(selectedObject.id, { strokeWidth: Number(e.target.value) } as any)}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>

                        {((selectedObject as any).shape === 'rect' || (selectedObject as any).shape === 'rounded-rect') && (
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-shape-radius" className="text-[11px] text-[#81786d]">
                              Corner Radius ({(selectedObject as any).borderRadius || 0}px)
                            </label>
                            <input
                              id="mobile-shape-radius"
                              type="range"
                              min={0}
                              max={60}
                              value={(selectedObject as any).borderRadius || 0}
                              onChange={(e) => updateObject(selectedObject.id, { borderRadius: Number(e.target.value) } as any)}
                              className="w-full accent-[var(--app-accent)]"
                            />
                          </div>
                        )}

                        {selectedObject.shape === 'rubber-stamp' && (
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-stamp-text" className="text-[11px] text-[#81786d]">Stamp Text</label>
                            <input
                              id="mobile-stamp-text"
                              type="text"
                              maxLength={50}
                              value={selectedObject.stampText || 'APPROVED'}
                              onChange={(e) => updateObject(selectedObject.id, { stampText: e.target.value.toUpperCase() })}
                              className={`w-full px-2.5 py-2 text-xs font-mono font-bold rounded-lg border focus:outline-none ${
                                isLight ? 'bg-white border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                              }`}
                            />
                          </div>
                        )}

                        {selectedObject.shape === 'rating-stars' && (
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-star-rating" className="text-[11px] text-[#81786d]">
                              Star Rating ({selectedObject.starRating ?? 5.0} / 5.0)
                            </label>
                            <input
                              id="mobile-star-rating"
                              type="range"
                              min="0.5"
                              max="5.0"
                              step="0.5"
                              value={selectedObject.starRating ?? 5.0}
                              onChange={(e) => updateObject(selectedObject.id, { starRating: Number(e.target.value) })}
                              className="w-full accent-[var(--app-accent)]"
                            />
                          </div>
                        )}

                        {(selectedObject.shape === 'barcode' || selectedObject.shape === 'qr-code') && (
                          <div className="flex flex-col gap-1">
                            <label htmlFor="mobile-code-payload" className="text-[11px] text-[#81786d]">
                              {selectedObject.shape === 'qr-code' ? 'QR Payload' : 'Barcode Payload'}
                            </label>
                            <input
                              id="mobile-code-payload"
                              type="text"
                              maxLength={selectedObject.shape === 'qr-code' ? 134 : 80}
                              value={selectedObject.payload || ''}
                              onChange={(e) => updateObject(selectedObject.id, { payload: e.target.value })}
                              className={`w-full px-2.5 py-2 text-xs font-mono rounded-lg border focus:outline-none ${
                                isLight ? 'bg-white border-[#d4cdbf]' : 'bg-[#211e19] border-[#39342d]'
                              }`}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* IMAGE EDITING CONTROLS */}
                    {selectedObject.type === 'image' && (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#81786d]">Image Layer</span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleRemoveBackground(selectedObject.id)}
                              disabled={isRemovingBg}
                              className="text-xs font-semibold text-[var(--app-text-primary)] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{isRemovingBg ? `${bgProgress}%` : 'Remove BG'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                pendingReplaceLayerIdRef.current = selectedObject.id;
                                replaceFileInputRef.current?.click();
                              }}
                              className="text-xs font-semibold text-[var(--app-accent)] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Replace Photo</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-[#81786d]">Filters</span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {([
                              { id: 'original', name: 'Original' },
                              { id: 'dither', name: 'Dither' },
                              { id: 'photocopy', name: 'Photocopy' },
                              { id: 'duotone', name: 'Duotone' },
                              { id: 'warm90s', name: '90s Film' },
                            ] as Array<{ id: ImageFilterPreset; name: string }>).map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={async () => {
                                  if (f.id === 'original') {
                                    updateObject(selectedObject.id, { filterPreset: 'original', filteredSrc: undefined });
                                    showToast('Restored original photo');
                                    return;
                                  }
                                  try {
                                    const processed = await processImageFilter(selectedObject.src, f.id);
                                    updateObject(selectedObject.id, { filterPreset: f.id, filteredSrc: processed });
                                    showToast(`Applied ${f.name} filter`);
                                  } catch (err) {
                                    showToast(err instanceof Error ? err.message : 'Could not apply filter.');
                                  }
                                }}
                                className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  selectedObject.filterPreset === f.id || (!selectedObject.filterPreset && f.id === 'original')
                                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)]/15 text-[var(--app-text-primary)]'
                                    : 'border-current/15 text-[#81786d]'
                                }`}
                              >
                                {f.name}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-[#81786d]">Clip Mask</span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {([
                              { id: 'none', label: 'None' },
                              { id: 'circle', label: 'Circle' },
                              { id: 'oval', label: 'Oval' },
                              { id: 'star', label: 'Star' },
                              { id: 'heart', label: 'Heart' },
                              { id: 'id-frame', label: 'ID Frame' },
                            ] as Array<{ id: ImageClipMask; label: string }>).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => updateObject(selectedObject.id, { clipMask: m.id })}
                                className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  (selectedObject.clipMask || 'none') === m.id
                                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)]/15 text-[var(--app-text-primary)]'
                                    : 'border-current/15 text-[#81786d]'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor="mobile-image-opacity" className="text-[11px] text-[#81786d]">
                            Opacity ({Math.round(((selectedObject as any).opacity ?? 1) * 100)}%)
                          </label>
                          <input
                            id="mobile-image-opacity"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={(selectedObject as any).opacity ?? 1}
                            onChange={(e) => updateObject(selectedObject.id, { opacity: Number(e.target.value) } as any)}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor="mobile-image-radius" className="text-[11px] text-[#81786d]">
                            Corner Radius ({(selectedObject as any).borderRadius || 0}px)
                          </label>
                          <input
                            id="mobile-image-radius"
                            type="range"
                            min={0}
                            max={60}
                            value={(selectedObject as any).borderRadius || 0}
                            onChange={(e) => updateObject(selectedObject.id, { borderRadius: Number(e.target.value) } as any)}
                            className="w-full accent-[var(--app-accent)]"
                          />
                        </div>
                      </div>
                    )}

                    {/* EDITABLE TRANSFORM & DIMENSIONS */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-current/10">
                      <span className="text-xs font-semibold text-[#81786d]">Position & Size</span>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="flex items-center gap-2 p-2 rounded-lg border border-current/15">
                          <span className="text-[#81786d]">X</span>
                          <input
                            type="number"
                            min={-10000}
                            max={10000}
                            value={selectedObject.x}
                            onChange={(e) =>
                              updateObject(selectedObject.id, {
                                x: Math.max(-10000, Math.min(10000, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full bg-transparent focus:outline-none"
                            aria-label="X coordinate"
                          />
                        </div>
                        <div className="flex items-center gap-2 p-2 rounded-lg border border-current/15">
                          <span className="text-[#81786d]">Y</span>
                          <input
                            type="number"
                            min={-10000}
                            max={10000}
                            value={selectedObject.y}
                            onChange={(e) =>
                              updateObject(selectedObject.id, {
                                y: Math.max(-10000, Math.min(10000, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full bg-transparent focus:outline-none"
                            aria-label="Y coordinate"
                          />
                        </div>
                        <div className="flex items-center gap-2 p-2 rounded-lg border border-current/15">
                          <span className="text-[#81786d]">W</span>
                          <input
                            type="number"
                            min={1}
                            max={16384}
                            value={selectedObject.width}
                            onChange={(e) =>
                              updateObject(selectedObject.id, {
                                width: Math.max(1, Math.min(16384, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full bg-transparent focus:outline-none"
                            aria-label="Layer width"
                          />
                        </div>
                        <div className="flex items-center gap-2 p-2 rounded-lg border border-current/15">
                          <span className="text-[#81786d]">H</span>
                          <input
                            type="number"
                            min={1}
                            max={16384}
                            value={selectedObject.height}
                            onChange={(e) =>
                              updateObject(selectedObject.id, {
                                height: Math.max(1, Math.min(16384, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full bg-transparent focus:outline-none"
                            aria-label="Layer height"
                          />
                        </div>
                      </div>

                      {/* Rotation Slider */}
                      <div className="flex items-center justify-between gap-3 text-xs pt-1">
                        <span className="text-[#81786d]">Rotate</span>
                        <div className="flex items-center gap-2 flex-1 max-w-[200px]">
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            value={selectedObject.rotation || 0}
                            onChange={(e) => updateObject(selectedObject.id, { rotation: Number(e.target.value) })}
                            className="w-full accent-[var(--app-accent)]"
                            aria-label="Rotation angle"
                          />
                          <span className="font-mono text-[11px] w-10 text-right">{selectedObject.rotation || 0}°</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 py-2">
                    <div className="flex items-center justify-between gap-3 pb-2 border-b border-current/10">
                      <label htmlFor="mobile-canvas-bg" className="text-xs font-semibold text-[#81786d]">Canvas Background</label>
                      <div className="flex items-center gap-2">
                        <input
                          id="mobile-canvas-bg"
                          type="color"
                          aria-label="Canvas background color"
                          value={toHex6(doc.background, '#ffffff')}
                          onChange={(e) => commitDocumentChange({ ...doc, background: e.target.value })}
                          className="w-8 h-8 rounded-lg cursor-pointer"
                        />
                        <span className="font-mono text-[11px] text-[#81786d]">{doc.background || '#ffffff'}</span>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#81786d]">
                      Select a layer to inspect &amp; edit:
                    </span>
                    <div className="flex flex-col gap-1.5 max-h-[50vh] overflow-y-auto overscroll-contain">
                      {doc.objects.map((obj) => (
                        <button
                          key={obj.id}
                          onClick={() => setSelectedId(obj.id)}
                          className={`p-2.5 rounded-xl border text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            isLight ? 'bg-white hover:bg-[#f8f5ef] border-[#e3ddd3]' : 'bg-[#211e19] hover:bg-[#2b2721] border-[#39342d]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-[var(--app-accent)]" />
                            <span className="font-medium truncate max-w-[200px]">{obj.name}</span>
                          </div>
                          <span className="text-[10px] font-mono text-[#81786d] uppercase">{obj.type}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              ) : (
                <div className="flex flex-col gap-2">
                  {[...doc.objects]
                    .sort((a, b) => b.zIndex - a.zIndex)
                    .map((obj) => (
                      <div
                        key={obj.id}
                        onClick={() => setSelectedId(obj.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                          obj.id === selectedId
                            ? isLight ? 'bg-[#f0ece4] border-[var(--app-accent)]' : 'bg-[#211e19] border-[#E2D9C8]'
                            : isLight ? 'bg-white border-[#e3ddd3]' : 'bg-[#171513] border-[#39342d]'
                        }`}
                      >
                        <span className="text-xs font-medium truncate max-w-[160px]">{obj.name}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateObject(obj.id, { locked: !obj.locked });
                            }}
                            aria-label={obj.locked ? `Unlock layer ${obj.name}` : `Lock layer ${obj.name}`}
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#81786d] hover:bg-black/10 cursor-pointer"
                            title={obj.locked ? 'Unlock' : 'Lock'}
                          >
                            {obj.locked ? <Lock className="w-4 h-4 text-[var(--app-accent)]" /> : <Unlock className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateObject(obj.id, { visible: !obj.visible });
                            }}
                            aria-label={obj.visible ? `Hide layer ${obj.name}` : `Show layer ${obj.name}`}
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#81786d] hover:bg-black/10 cursor-pointer"
                            title={obj.visible ? 'Hide' : 'Show'}
                          >
                            {obj.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteObject(obj.id);
                            }}
                            aria-label={`Delete layer ${obj.name}`}
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* Book & Music Metadata Auto-Fill Modal */}
      <MediaImportModal
        isOpen={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelect={handleMediaImport}
      />

      {/* TEMPLATE PICKER DRAWER / MODAL                                        */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {templateDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          onClick={() => setTemplateDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Template library"
            onClick={(e) => e.stopPropagation()}
            className={`animate-lg-dialog-in w-full max-w-5xl max-h-[90vh] rounded-3xl border flex flex-col overflow-hidden shadow-2xl transition-colors ${
              isLight ? 'bg-white border-[#d4cdbf] text-[var(--app-accent)]' : 'bg-[#171513] border-[#39342d] text-[#e1e2e7]'
            }`}
          >
            {/* Modal Header */}
            <div className={`p-5 sm:p-6 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 ${
              isLight ? 'border-[#e3ddd3] bg-[#f8f5ef]' : 'border-[#39342d]/70 bg-[#1c1914]'
            }`}>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg sm:text-xl font-semibold tracking-tight">Template Library</h3>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium tabular-nums ${
                    isLight ? 'bg-[#e3ddd3] text-[var(--app-accent)]' : 'bg-[#E2D9C8]/10 text-[#E2D9C8] border border-[#E2D9C8]/25'
                  }`}>
                    {pluralize(filteredTemplates.length, 'Template')}
                  </span>
                </div>
                <p className="text-[13px] text-[#81786d] mt-1">
                  Pick from ID passes, travel tickets, vinyl records, and posters
                </p>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={handleSaveCurrentProject}
                  className={`px-3 py-2 rounded-xl border flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-[#24211b] text-white border-[#24211b] hover:opacity-90'
                      : 'bg-[#E2D9C8] text-[#24211b] border-[#E2D9C8] hover:opacity-90'
                  }`}
                  title="Save current card so you can reopen it anytime"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Save Current Edit</span>
                </button>
                <button
                  onClick={() => setTemplateDrawerOpen(false)}
                  className={`p-2 rounded-xl border flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    isLight
                      ? 'border-[#d4cdbf] hover:bg-[#e3ddd3] text-[#6b6257]'
                      : 'border-[#39342d] hover:bg-white/10 text-[#a0aec0]'
                  }`}
                  title="Close library (Esc)"
                  aria-label="Close template library"
                >
                  <X className="w-4 h-4" />
                  <span className="hidden sm:inline">Close</span>
                </button>
              </div>
            </div>

            {/* Search Bar & Category Filters Bar */}
            <div className={`p-4 sm:px-6 border-b flex flex-col gap-3 shrink-0 ${
              isLight ? 'border-[#e3ddd3] bg-white' : 'border-[#39342d]/50 bg-[#171513]'
            }`}>
              {/* Search Bar */}
              <div className="relative w-full">
                <Search className="w-4 h-4 text-[#81786d] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search templates"
                  value={templateSearchQuery}
                  onChange={(e) => setTemplateSearchQuery(e.target.value)}
                  placeholder="Search templates"
                  className={`w-full ps-10 pe-9 py-2.5 rounded-xl text-xs sm:text-sm border transition-colors focus:outline-none ${
                    isLight
                      ? 'bg-[#f0ece4] border-[#d4cdbf] text-[var(--app-accent)] focus:border-[#24211b] focus:bg-white'
                      : 'bg-[#181d26] border-[#39342d] text-white focus:border-[#E2D9C8] focus:bg-[#2a2620]'
                  }`}
                />
                {templateSearchQuery && (
                  <button
                    onClick={() => setTemplateSearchQuery('')}
                    aria-label="Clear template search"
                    className="absolute end-3 top-1/2 -translate-y-1/2 p-1 text-[#81786d] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                <button
                  onClick={() => setTemplateCategoryFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    templateCategoryFilter === 'all'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  All ({formatCount(templateCategoryCounts.all)})
                </button>

                <button
                  onClick={() => setTemplateCategoryFilter('pinterest')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 tabular-nums ${
                    templateCategoryFilter === 'pinterest'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  <span className="whitespace-nowrap">Pinterest ({formatCount(templateCategoryCounts.pinterest)})</span>
                </button>

                <button
                  onClick={() => setTemplateCategoryFilter('id-card')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    templateCategoryFilter === 'id-card'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  Aesthetic IDs & Badges ({formatCount(templateCategoryCounts.idCard)})
                </button>

                <button
                  onClick={() => setTemplateCategoryFilter('poster')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    templateCategoryFilter === 'poster'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  Wall Art & Posters ({formatCount(templateCategoryCounts.poster)})
                </button>

                <button
                  onClick={() => setTemplateCategoryFilter('vintage')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    templateCategoryFilter === 'vintage'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  Vintage & Receipts ({formatCount(templateCategoryCounts.vintage)})
                </button>

                <button
                  onClick={() => setTemplateCategoryFilter('minimal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                    templateCategoryFilter === 'minimal'
                      ? isLight ? 'bg-[#24211b] text-white shadow-sm' : 'bg-[#E2D9C8] text-[#24211b]'
                      : isLight ? 'bg-[#f0ede7] text-[#6b6257] hover:bg-[#e3ddd3]' : 'bg-[#211e19] text-[#a7a197] hover:text-white hover:bg-[#2b2721]'
                  }`}
                >
                  Minimalist ({formatCount(templateCategoryCounts.minimal)})
                </button>
              </div>
            </div>

            {/* Grid of Templates & Saved Edits */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
              {(() => {
                const canvasSaved = savedProjects.filter((p) => p.type === 'canvas');
                if (canvasSaved.length === 0) return null;
                return (
                  <div className="mb-6">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-[13px] font-medium text-[#81786d] tabular-nums">
                        Saved edits ({formatCount(canvasSaved.length)})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {canvasSaved.slice(0, visibleSavedCount).map((proj) => (
                        <div
                          key={proj.id}
                          className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                            isLight ? 'bg-[#f8f5ef] border-[#e3ddd3]' : 'bg-[#211e19] border-[#39342d]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              const restored = sanitizeAndValidateCanvasDocument(proj.data);
                              if (restored) {
                                commitDocumentChange(restored);
                                setSelectedId(null);
                                setTemplateDrawerOpen(false);
                                showToast(`Reopened "${displayTitle(proj.title)}"`);
                              }
                            }}
                            className="flex-1 text-start cursor-pointer min-w-0"
                          >
                            <div className="text-xs font-bold truncate" title={displayTitle(proj.title)}>{displayTitle(proj.title)}</div>
                            <div dir="ltr" className="text-[10px] font-mono text-[#81786d] inline-block">{proj.aspectRatio}</div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete saved ${displayTitle(proj.title)}`}
                            onClick={async () => {
                              if (!window.confirm(`Delete saved edit "${displayTitle(proj.title)}"?`)) return;
                              try {
                                await deleteProjectLocally(proj.id);
                                setSavedProjects(await loadAllProjectsLocally());
                              } catch {
                                showToast('Could not delete saved edit.');
                              }
                            }}
                            className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    {canvasSaved.length > visibleSavedCount && (
                      <div className="mt-3 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setVisibleSavedCount((c) => c + SAVED_EDITS_PAGE_SIZE)}
                          className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                            isLight
                              ? 'border-[#d4cdbf] hover:bg-[#f0ede7] text-[#24211b]'
                              : 'border-[#39342d] hover:bg-[#211e19] text-[#E2D9C8]'
                          }`}
                        >
                          Show {formatCount(Math.min(SAVED_EDITS_PAGE_SIZE, canvasSaved.length - visibleSavedCount))} more saved edits ({formatCount(canvasSaved.length - visibleSavedCount)} remaining)
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
              {filteredTemplates.length > 0 ? (
                <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredTemplates.slice(0, visibleTemplatesCount).map((tmpl) => {
                    const isPinterest = isPinterestTemplate(tmpl);
                    const safeTitle = displayTitle(tmpl.title);
                    const previewAspect = tmpl.canvasDoc
                      ? `${tmpl.canvasDoc.canvasWidth} / ${tmpl.canvasDoc.canvasHeight}`
                      : tmpl.layoutHint === 'square'
                      ? '1 / 1'
                      : tmpl.layoutHint === 'vertical'
                      ? '2 / 3'
                      : '16 / 10';
                    return (
                      <div
                        key={tmpl.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Select template: ${safeTitle}`}
                        onClick={() => handleApplyTemplate(tmpl)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleApplyTemplate(tmpl);
                          }
                        }}
                        style={getCardGlowStyle(tmpl)}
                        className={`card-glow-frame group rounded-[24px] p-4 flex flex-col justify-between transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 cursor-pointer relative overflow-hidden focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:outline-none ${
                          isLight
                            ? 'bg-[#f8f5ef] hover:bg-white'
                            : 'bg-[#1a1713] hover:bg-[#211e19]'
                        }`}
                      >
                        {/* Real Visual Artwork Preview */}
                        <div className="relative h-36 mb-3.5 rounded-lg overflow-hidden outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 select-none bg-black/10 flex items-center justify-center p-2">
                          {/* Pinterest Pick Floating Badge */}
                          {isPinterest && (
                            <div className="absolute top-2.5 end-2.5 z-20 px-2 py-0.5 rounded-md text-xs font-medium bg-black/80 text-[#E2D9C8] border border-[#E2D9C8]/30">
                              Pinterest
                            </div>
                          )}

                          <div
                            style={{ aspectRatio: previewAspect, maxHeight: '100%', maxWidth: '100%' }}
                            className="h-full max-w-full rounded overflow-hidden"
                          >
                            <UnifiedCardThumbnail
                              template={tmpl}
                              isLight={isLight}
                              className="w-full h-full"
                            />
                          </div>

                          {/* Hover Overlay Button */}
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center z-10">
                            <span className={`px-3.5 py-1.5 rounded-lg font-medium text-xs shadow-lg flex items-center gap-1.5 ${
                              isLight ? 'bg-[#24211b] text-white' : 'bg-[#E2D9C8] text-[#24211b]'
                            }`}>
                              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Load template</span>
                            </span>
                          </div>
                        </div>

                        {/* Bottom Metadata & Description */}
                        <div className="flex flex-col gap-1.5 min-w-0">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <h5 className="text-xs sm:text-sm font-bold truncate min-w-0" title={safeTitle}>{safeTitle}</h5>
                            <span dir="ltr" className="text-[10px] font-mono text-[#81786d] shrink-0">
                              {tmpl.canvasDoc
                                ? `${tmpl.canvasDoc.canvasWidth}×${tmpl.canvasDoc.canvasHeight}`
                                : tmpl.layoutHint === 'square'
                                ? '1080×1080'
                                : tmpl.layoutHint === 'vertical'
                                ? '640×960'
                                : '960×600'}
                            </span>
                          </div>

                          <p className="text-[11px] text-[#81786d] line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">
                            {tmpl.description || `High-resolution ${tmpl.categoryLabel.toLowerCase()} with pre-configured editable layers.`}
                          </p>

                          {/* Tag chips */}
                          {tmpl.tags && tmpl.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1 pt-1.5 border-t border-current/10 min-w-0">
                              {tmpl.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={tag}
                                  title={tag}
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono max-w-full truncate ${
                                    isLight ? 'bg-[#e3ddd3]/60 text-[#6b6257]' : 'bg-[#2b2721] text-[#a7a197]'
                                  }`}
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {filteredTemplates.length > visibleTemplatesCount && (
                  <div className="mt-5 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleTemplatesCount((c) => c + TEMPLATES_PAGE_SIZE)}
                      className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        isLight
                          ? 'border-[#d4cdbf] hover:bg-[#f0ede7] text-[#24211b]'
                          : 'border-[#39342d] hover:bg-[#211e19] text-[#E2D9C8]'
                      }`}
                    >
                      Show {formatCount(Math.min(TEMPLATES_PAGE_SIZE, filteredTemplates.length - visibleTemplatesCount))} more ({formatCount(filteredTemplates.length - visibleTemplatesCount)} remaining)
                    </button>
                  </div>
                )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
                    isLight ? 'bg-[#f0ede7] text-[#81786d]' : 'bg-[#211e19] text-[#81786d]'
                  }`}>
                    <Search className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold mb-1">
                    {activeTemplates.length === 0 ? 'No templates available' : 'No templates found'}
                  </h4>
                  <p className="text-xs text-[#81786d] max-w-sm mb-4">
                    {activeTemplates.length === 0
                      ? 'Switch data mode or reset to browse curated starter cards.'
                      : `We couldn't find any templates matching "${templateSearchQuery}". Try searching for "polaroid", "vinyl", or "matcha".`}
                  </p>
                  {(templateSearchQuery || templateCategoryFilter !== 'all') && (
                    <button
                      onClick={() => {
                        setTemplateSearchQuery('');
                        setTemplateCategoryFilter('all');
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        isLight ? 'bg-[#24211b] text-white' : 'bg-[#E2D9C8] text-[#24211b]'
                      }`}
                    >
                      Reset Search & Filters
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <MyFontsModal
        isOpen={fontModalOpen}
        onClose={() => setFontModalOpen(false)}
        onSelectFont={(fam) => {
          if (selectedId) {
            updateObject(selectedId, { fontFamily: fam });
            setToastMessage('Applied custom font to layer');
            setTimeout(() => setToastMessage(null), 3000);
          }
        }}
        selectedFontFamily={selectedObject?.type === 'text' ? selectedObject.fontFamily : undefined}
        theme={isLight ? 'light' : 'dark'}
      />
    </div>
  );
};
