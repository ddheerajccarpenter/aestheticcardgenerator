const numberFormatter = new Intl.NumberFormat('en-US');
const pluralRules = new Intl.PluralRules('en-US');
const NAME_SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'v', 'phd', 'md']);

/** Formats counts cleanly with locale thousands separators (e.g. 1,080). */
export function formatCount(value: number | null | undefined): string {
  const safe = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
  return numberFormatter.format(safe);
}

/** Formats count + properly pluralized noun using Intl.PluralRules. */
export function pluralize(count: number | null | undefined, singular: string, plural = `${singular}s`): string {
  const safe = typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  const word = pluralRules.select(safe) === 'one' ? singular : plural;
  return `${formatCount(safe)} ${word}`;
}

/** Returns trimmed title or fallback so blank/whitespace titles never collapse to 0px height. */
export function displayTitle(raw: string | null | undefined, fallback = 'Untitled'): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || fallback;
}

/** Extracts grapheme-safe initials, skipping common suffixes and leading emoji. */
export function getSafeInitials(name: string | null | undefined, fallback = '?'): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) return fallback;

  const segmenter =
    typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
      ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' })
      : null;

  const firstGrapheme = (word: string): string => {
    const graphemes: string[] = segmenter
      ? Array.from(segmenter.segment(word), (s: any) => s.segment as string)
      : Array.from(word);
    for (const g of graphemes) {
      if (/[\p{L}\p{N}]/u.test(g)) return g.toUpperCase();
    }
    return '';
  };

  const words = trimmed.split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w, i) => !(i > 0 && NAME_SUFFIXES.has(w.toLowerCase())));
  const list = meaningful.length > 0 ? meaningful : words;
  const wordInitials = list.map(firstGrapheme).filter(Boolean);
  if (wordInitials.length === 0) return fallback;
  if (wordInitials.length === 1) return wordInitials[0];
  return `${wordInitials[0]}${wordInitials[wordInitials.length - 1]}`;
}
