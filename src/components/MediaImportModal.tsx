import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Search, Book, Music, X, Loader2, ArrowRight } from './icons/faIcons';
import { sanitizeUrl } from '../services/schemaValidator';
import { getMediaResultsForBreakUi, useBreakUiMode } from '../dev/breakUiFixtures';
import { FallbackImage } from './FallbackImage';
import { formatCount } from '../utils/textDisplay';

export interface BookResult {
  type: 'book';
  title: string;
  author: string;
  year?: string;
  coverUrl?: string;
  firstSentence?: string;
}

export interface SongResult {
  type: 'song';
  title: string;
  artist: string;
  album?: string;
  year?: string;
  artworkUrl?: string;
}

export type MediaResult = BookResult | SongResult;

interface MediaImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (item: MediaResult) => void;
  theme?: 'dark' | 'light';
}

export const MediaImportModal: React.FC<MediaImportModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  const [activeTab, setActiveTab] = useState<'book' | 'music'>('book');
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [results, setResults] = useState<MediaResult[]>([]);
  const [visibleCount, setVisibleCount] = useState(40);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const breakUiMode = useBreakUiMode();

  useEffect(() => {
    if (!import.meta.env || !import.meta.env.DEV || !isOpen) return;
    setVisibleCount(40);
    if (breakUiMode !== 'demo') {
      setResults(getMediaResultsForBreakUi(breakUiMode));
      setHasSearched(true);
      setError(null);
      setIsLoading(false);
    } else {
      setResults([]);
      setHasSearched(false);
    }
  }, [isOpen, breakUiMode]);

  // Cancel any active in-flight request
  const cancelActiveRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  // Cleanup on unmount or when modal closes
  useEffect(() => {
    return () => {
      cancelActiveRequest();
    };
  }, [cancelActiveRequest]);

  // Handle Escape key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelActiveRequest();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, cancelActiveRequest]);

  if (!isOpen) return null;

  const handleTabChange = (newTab: 'book' | 'music') => {
    if (newTab === activeTab) return;
    cancelActiveRequest();
    setActiveTab(newTab);
    setResults([]);
    setError(null);
    setHasSearched(false);
    setIsLoading(false);
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    cancelActiveRequest();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResults([]);
    setHasSearched(true);

    try {
      if (activeTab === 'book') {
        const res = await fetch(
          `https://openlibrary.org/search.json?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error('Failed to query Open Library API');
        const data = await res.json();
        const mapped: BookResult[] = (Array.isArray(data?.docs) ? data.docs : []).slice(0, 8).map((doc: any) => ({
          type: 'book',
          title: typeof doc?.title === 'string' && doc.title ? doc.title.slice(0, 200) : 'Untitled Book',
          author: Array.isArray(doc?.author_name) && typeof doc.author_name[0] === 'string'
            ? doc.author_name[0].slice(0, 120)
            : typeof doc?.author_name === 'string'
              ? doc.author_name.slice(0, 120)
              : 'Unknown Author',
          year: doc?.first_publish_year ? String(doc.first_publish_year).slice(0, 10) : undefined,
          coverUrl: typeof doc?.cover_i === 'number' || typeof doc?.cover_i === 'string'
            ? sanitizeUrl(`https://covers.openlibrary.org/b/id/${encodeURIComponent(String(doc.cover_i))}-M.jpg`, '') || undefined
            : undefined,
          firstSentence: Array.isArray(doc?.first_sentence) && typeof doc.first_sentence[0] === 'string'
            ? doc.first_sentence[0].slice(0, 500)
            : typeof doc?.first_sentence === 'string'
              ? doc.first_sentence.slice(0, 500)
              : undefined,
        }));
        setResults(mapped);
      } else {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=8`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error('Failed to query iTunes Search API');
        const data = await res.json();
        const mapped: SongResult[] = (Array.isArray(data?.results) ? data.results : []).slice(0, 8).map((track: any) => ({
          type: 'song',
          title: typeof track?.trackName === 'string' && track.trackName ? track.trackName.slice(0, 200) : 'Untitled Track',
          artist: typeof track?.artistName === 'string' && track.artistName ? track.artistName.slice(0, 120) : 'Unknown Artist',
          album: typeof track?.collectionName === 'string' ? track.collectionName.slice(0, 200) : undefined,
          year: typeof track?.releaseDate === 'string' ? track.releaseDate.slice(0, 4) : undefined,
          artworkUrl: typeof track?.artworkUrl100 === 'string'
            ? sanitizeUrl(track.artworkUrl100.replace('100x100bb', '600x600bb'), '') || undefined
            : undefined,
        }));
        setResults(mapped);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        // Request was cancelled intentionally, do not display error
        return;
      }
      console.error('Search error:', err);
      setError('Could not connect to metadata service. Please check connection and try again.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleCloseModal = () => {
    cancelActiveRequest();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="media-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
    >
      <div
        className={`animate-lg-dialog-in w-full max-w-lg rounded-2xl border shadow-lg flex flex-col overflow-hidden transition-colors ${
          isLight ? 'bg-white border-[#e2e8f0]' : 'bg-[#14171d] border-[#262c36]'
        }`}
      >
        {/* Header */}
        <div className={`p-4 border-b flex items-center justify-between ${isLight ? 'border-[#e2e8f0]' : 'border-[#262c36]'}`}>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#E2D9C8]" />
            <h2 id="media-import-title" className={`text-sm font-semibold tracking-tight ${isLight ? 'text-[#292620]' : 'text-[#efe6d8]'}`}>
              Import Book / Song Metadata
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close dialog"
            className="p-1 rounded-lg text-[#707a8a] hover:text-current hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher: Books vs Songs */}
        <div className={`p-3 border-b flex items-center gap-2 ${isLight ? 'bg-[#f8fafc] border-[#e2e8f0]' : 'bg-[#181d24] border-[#262c36]'}`}>
          <button
            type="button"
            onClick={() => handleTabChange('book')}
            className={`flex-1 min-w-0 py-2 px-2 sm:px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'book'
                ? isLight
                  ? 'bg-white text-[#0f172a] shadow-sm'
                  : 'bg-[#222730] text-white shadow-sm'
                : 'text-[#707a8a] hover:text-current'
            }`}
          >
            <Book className={`w-3.5 h-3.5 shrink-0 stroke-[1.5] ${isLight ? 'text-[#111417]' : 'text-[#E2D9C8]'}`} />
            <span className="truncate">Open Library books</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('music')}
            className={`flex-1 min-w-0 py-2 px-2 sm:px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'music'
                ? isLight
                  ? 'bg-white text-[#0f172a] shadow-sm'
                  : 'bg-[#222730] text-white shadow-sm'
                : 'text-[#707a8a] hover:text-current'
            }`}
          >
            <Music className={`w-3.5 h-3.5 shrink-0 stroke-[1.5] ${isLight ? 'text-[#111417]' : 'text-[#E2D9C8]'}`} />
            <span className="truncate">iTunes tracks</span>
          </button>
        </div>

        {/* Search input bar */}
        <form onSubmit={handleSearch} className="p-3">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 absolute left-3 text-[#707a8a] pointer-events-none" />
            <input
              type="text"
              aria-label={activeTab === 'book' ? 'Search Open Library books' : 'Search iTunes tracks'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={activeTab === 'book' ? 'Search books' : 'Search tracks'}
              className={`w-full pl-9 pr-20 py-2 rounded-xl text-xs border outline-none transition-colors ${
                isLight
                  ? 'bg-white border-[#cbd5e1] text-[#0f172a] focus:border-[#111417]'
                  : 'bg-[#181d24] border-[#262c36] text-white focus:border-[#E2D9C8]'
              }`}
              autoFocus
            />
            <button
              type="submit"
              disabled={isLoading || !query.trim()}
              className={`absolute right-1.5 px-3 py-1 rounded-lg text-xs font-medium ${
                isLight
                  ? 'bg-[#111417] text-white hover:bg-[#222731]'
                  : 'bg-[#E2D9C8] text-[#111417] hover:bg-[#d5cbba]'
              } disabled:opacity-40 transition-colors cursor-pointer`}
            >
              {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Search'}
            </button>
          </div>
        </form>

        {/* Results Area */}
        <div className="flex-1 max-h-72 overflow-y-auto overscroll-contain px-3 pb-3 flex flex-col gap-2">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
              {error}
            </div>
          )}

          {results.length === 0 && !isLoading && !error && !hasSearched && (
            <div className="p-6 text-center text-[13px] text-[var(--app-text-muted)] flex flex-col items-center gap-1">
              <span>Enter a book title, author, or track name</span>
              <span className="text-[13px] opacity-75">Fetched in your browser without analytics tracking</span>
            </div>
          )}

          {results.length === 0 && !isLoading && !error && hasSearched && (
            <div className="p-6 text-center text-[13px] text-[var(--app-text-muted)] flex flex-col items-center gap-1">
              <span>No matches for &ldquo;{query}&rdquo;</span>
              <span className="text-[13px] opacity-75">Try a different title, author, or artist</span>
            </div>
          )}

          {results.slice(0, visibleCount).map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                onSelect(item);
                handleCloseModal();
              }}
              className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-colors cursor-pointer group shrink-0 ${
                isLight
                  ? 'bg-white border-[#e2e8f0] hover:border-[#cbd5e1] hover:bg-[#f8fafc]'
                  : 'bg-[#181d24] border-[#262c36] hover:border-[#3a4250] hover:bg-[#1f252e]'
              }`}
            >
              {item.type === 'book' ? (
                <div className="w-10 h-14 rounded overflow-hidden shadow-sm shrink-0 border border-black/10 bg-black/10 dark:bg-white/5">
                  <FallbackImage
                    src={item.coverUrl}
                    alt={item.title}
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover"
                    fallbackNode={<Book className="w-4 h-4 text-[#707a8a]" aria-hidden="true" />}
                  />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-lg overflow-hidden shadow-sm shrink-0 border border-black/10 bg-black/10 dark:bg-white/5">
                  <FallbackImage
                    src={item.artworkUrl}
                    alt={item.title}
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover"
                    fallbackNode={<Music className="w-4 h-4 text-[#707a8a]" aria-hidden="true" />}
                  />
                </div>
              )}

              <div className="flex-1 min-w-0 flex flex-col">
                <span title={item.title} className={`text-sm font-semibold truncate ${isLight ? 'text-[#0f172a]' : 'text-white'}`}>
                  {item.title}
                </span>
                <span className="text-xs text-[#707a8a] truncate">
                  {item.type === 'book' ? item.author : `${item.artist} ${item.album ? `· ${item.album}` : ''}`}
                </span>
                {item.year && (
                  <span className="text-xs font-mono tabular-nums text-[#111417] dark:text-[#E2D9C8] mt-0.5">
                    {item.year}
                  </span>
                )}
              </div>

              <span
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                  isLight ? 'bg-[#111417] text-white' : 'bg-[#E2D9C8] text-[#111417]'
                } shrink-0 flex items-center gap-1`}
              >
                <span>Apply</span>
                <ArrowRight className="w-3 h-3 rtl:rotate-180" aria-hidden="true" />
              </span>
            </button>
          ))}
          {results.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 40)}
              className="min-h-[44px] w-full rounded-xl border border-current/20 py-2 text-xs font-semibold hover:bg-current/10 cursor-pointer shrink-0"
            >
              Show 40 more ({formatCount(results.length - visibleCount)} remaining)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
