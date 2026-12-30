import { auth } from './firebase';
import { optimizeImageToDataUrl } from './utils';

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB pre-compression safety cap
const MAX_UPLOAD_PAYLOAD_BYTES = 5 * 1024 * 1024; // 5 MB server cap
const MAX_STORED_URL_LENGTH = 600; // Matches firestore.rules isValidMediaAsset()
const UPLOAD_TIMEOUT_MS = 60_000; // Accommodates Render free-tier cold start

export interface MediaUploadResult {
  url: string;
  sizeBytes?: number;
  originalSizeBytes?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  storage?: 'cloudinary' | 'local-dev';
}

function resolveMediaApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_MEDIA_API_URL || '').trim().replace(/\/+$/, '');
  if (!configured) {
    // Empty base uses same-origin /api/media/upload (local dev server / preview)
    return '';
  }

  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error('Invalid VITE_MEDIA_API_URL configuration. Use a valid HTTPS backend URL.');
  }

  const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalHost)) {
    throw new Error('Media upload backend URL must use HTTPS to protect authentication tokens.');
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to encode image file.'));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

function isSafeReturnedMediaUrl(url: string): boolean {
  if (!url || url.length > MAX_STORED_URL_LENGTH) return false;
  if (url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function uploadMediaImage(
  file: File,
  options?: { maxWidth?: number; quality?: number }
): Promise<MediaUploadResult> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_UPLOAD_TYPES.has(mime)) {
    throw new Error('Unsupported image type. Please select a JPEG, PNG, WebP, or GIF image.');
  }
  if (file.size <= 0) {
    throw new Error('Selected image file is empty.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Selected image is too large (max 15 MB before optimization).');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in again before uploading images.');
  }

  const apiBase = resolveMediaApiBaseUrl();

  // Preserve animated GIFs directly; optimize JPEG/PNG/WebP on canvas before upload
  const maxWidth = options?.maxWidth ?? 1400;
  const quality = options?.quality ?? 0.84;
  const dataUrl =
    mime === 'image/gif'
      ? await readFileAsDataUrl(file)
      : await optimizeImageToDataUrl(file, maxWidth, quality);

  if (estimateBase64Bytes(dataUrl) > MAX_UPLOAD_PAYLOAD_BYTES) {
    throw new Error('Image exceeds the 5 MB upload limit even after compression.');
  }

  const token = await currentUser.getIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  let resp: Response;
  try {
    resp = await fetch(`${apiBase}/api/media/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dataUrl, fileName: file.name }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Upload timed out while connecting to the media server (it may be waking up). Please try again.'
      );
    }
    throw new Error(
      'Unable to reach the media upload server. Check your internet connection and VITE_MEDIA_API_URL / CORS settings.'
    );
  } finally {
    clearTimeout(timer);
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'डायरेक्ट फ़ाइल अपलोड सर्वर कॉन्फ़िगर नहीं है (VITE_MEDIA_API_URL सेट करें)। तब तक आप "Register URL" से सीधे HTTPS इमेज या YouTube URL जोड़ सकते हैं।'
    );
  }

  const json = (await resp.json()) as Partial<MediaUploadResult> & { error?: string };

  if (!resp.ok) {
    if (resp.status === 401) {
      throw new Error(json.error || 'Authentication expired. Please sign out and sign in again.');
    }
    if (resp.status === 403) {
      throw new Error(
        json.error || 'You do not have permission to upload media (active CMS staff role required).'
      );
    }
    if (resp.status === 413) {
      throw new Error(json.error || 'Image exceeds the 5 MB upload limit.');
    }
    if (resp.status === 429) {
      throw new Error(json.error || 'Too many uploads. Please wait a few minutes and retry.');
    }
    if (resp.status === 503 || resp.status === 502 || resp.status === 504) {
      throw new Error(
        json.error || 'Cloud media storage is temporarily unavailable. Please try again shortly.'
      );
    }
    throw new Error(json.error || `Upload failed (HTTP ${resp.status}).`);
  }

  if (!json.url || !isSafeReturnedMediaUrl(json.url)) {
    throw new Error('Media server returned an invalid image URL.');
  }

  return {
    url: json.url,
    sizeBytes: json.sizeBytes,
    originalSizeBytes: json.originalSizeBytes,
    mimeType: json.mimeType,
    width: json.width,
    height: json.height,
    storage: json.storage,
  };
}
