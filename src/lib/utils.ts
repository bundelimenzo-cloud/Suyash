import type { Timestamp } from 'firebase/firestore';
import { SCHEMA_LIMITS } from '../types/news';

export const UP_BUNDELKHAND_DISTRICTS = [
  { id: 'all', hi: 'सभी जिले', en: 'All Districts', region: 'up' },
  { id: 'jhansi', hi: 'झाँसी', en: 'Jhansi', region: 'bundelkhand' },
  { id: 'banda', hi: 'बांदा', en: 'Banda', region: 'bundelkhand' },
  { id: 'chitrakoot', hi: 'चित्रकूट', en: 'Chitrakoot', region: 'bundelkhand' },
  { id: 'mahoba', hi: 'महोबा', en: 'Mahoba', region: 'bundelkhand' },
  { id: 'hamirpur', hi: 'हमीरपुर', en: 'Hamirpur', region: 'bundelkhand' },
  { id: 'jalaun', hi: 'जालौन', en: 'Jalaun', region: 'bundelkhand' },
  { id: 'lalitpur', hi: 'ललितपुर', en: 'Lalitpur', region: 'bundelkhand' },
  { id: 'lucknow', hi: 'लखनऊ', en: 'Lucknow', region: 'up' },
  { id: 'prayagraj', hi: 'प्रयागराज', en: 'Prayagraj', region: 'up' },
  { id: 'varanasi', hi: 'वाराणसी', en: 'Varanasi', region: 'up' },
  { id: 'kanpur', hi: 'कानपुर', en: 'Kanpur', region: 'up' },
  { id: 'ayodhya', hi: 'अयोध्या', en: 'Ayodhya', region: 'up' },
  { id: 'agra', hi: 'आगरा', en: 'Agra', region: 'up' },
  { id: 'noida', hi: 'नोएडा', en: 'Noida', region: 'up' },
] as const;

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`;
}

export function slugify(input: string, fallbackPrefix = 'news'): string {
  const ascii = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140);

  if (ascii.length >= 3) {
    return ascii;
  }
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${fallbackPrefix}-${Date.now().toString(36)}-${suffix}`;
}

export function clampString(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return val.trim().slice(0, maxLen);
}

export function calculateReadingTime(htmlOrText: string): number {
  const plain = htmlOrText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return 1;
  const words = plain.split(' ').length;
  // ~180 words per minute for Hindi/Devanagari editorial reading
  return Math.max(1, Math.min(120, Math.ceil(words / 180)));
}

export function formatHindiDate(dateInput?: Timestamp | Date | null, includeTime = false): string {
  if (!dateInput) return '';
  const d =
    dateInput instanceof Date
      ? dateInput
      : typeof (dateInput as Timestamp).toDate === 'function'
      ? (dateInput as Timestamp).toDate()
      : new Date();

  const dateStr = new Intl.DateTimeFormat('hi-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);

  if (!includeTime) return dateStr;

  const timeStr = new Intl.DateTimeFormat('hi-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);

  return `${dateStr}, ${timeStr} IST`;
}

export function formatHeaderMastheadDate(): { hi: string; en: string } {
  const now = new Date();
  const hi = new Intl.DateTimeFormat('hi-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const en = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(now);
  return { hi, en };
}

export function formatRelativeHindiTime(dateInput?: Timestamp | Date | null): string {
  if (!dateInput) return 'अभी';
  const d =
    dateInput instanceof Date
      ? dateInput
      : typeof (dateInput as Timestamp).toDate === 'function'
      ? (dateInput as Timestamp).toDate()
      : new Date();
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'अभी-अभी';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} मिनट पहले`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} घंटे पहले`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays} दिन पहले`;
  return formatHindiDate(d, false);
}

export function parseYouTubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
  }
  return null;
}

export function sanitizeTags(tags: string[]): string[] {
  return tags
    .map((t) => t.trim().slice(0, 48))
    .filter(Boolean)
    .slice(0, SCHEMA_LIMITS.TAGS_MAX);
}

/**
 * Optimizes an uploaded image file via HTML5 Canvas before uploading to /api/media/upload
 */
export async function optimizeImageToDataUrl(
  file: File,
  maxWidth = 1400,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/webp';
        resolve(canvas.toDataURL(outputMime, quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function sanitizeRichHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  let clean = rawHtml;
  // Strip executable / embedded / metadata / form block elements with their contents
  clean = clean.replace(
    /<(script|iframe|object|embed|applet|svg|math|style|template|noscript|form|textarea|button)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ''
  );
  // Strip any self-closing or unclosed dangerous elements
  clean = clean.replace(
    /<\/?(script|iframe|object|embed|applet|svg|math|style|meta|link|base|form|input|button|textarea)\b[^>]*>/gi,
    ''
  );
  // Strip HTML event handler attributes (double-quoted, single-quoted, or unquoted) and srcdoc
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript:, vbscript:, and HTML/SVG data: URI protocols in href/src/action attributes
  clean = clean.replace(
    /\b(href|src|action|xlink:href)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*(?:text\/html|image\/svg\+xml))[^"']*\2/gi,
    '$1="#"'
  );
  clean = clean.replace(
    /\b(href|src|action)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi,
    '$1="#"'
  );
  return clean;
}
