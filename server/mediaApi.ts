import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response, NextFunction } from 'express';
import { v2 as cloudinary } from 'cloudinary';
import sharp, { type Metadata, type OutputInfo } from 'sharp';

const ALLOWED_IMAGE_MIMES: Record<string, 'jpeg' | 'png' | 'webp' | 'gif'> = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB raw upload cap
const MAX_DIMENSION_PX = 1400; // Newsroom max width/height
const MAX_INPUT_PIXELS = 25_000_000; // Anti-decompression-bomb guard (e.g., 5000x5000)
const MAX_FIRESTORE_URL_LENGTH = 600; // Must match firestore.rules isValidMediaAsset()
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 min
const RATE_LIMIT_MAX_UPLOADS = 30;
const FETCH_TIMEOUT_MS = 10_000;
const CLOUDINARY_UPLOAD_TIMEOUT_MS = 30_000;

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const BOOTSTRAPPED_SUPER_ADMIN_EMAILS = new Set<string>(['bundelimenzo@gmail.com']);

const STAFF_ROLES = new Set<string>([
  'super_admin',
  'admin',
  'editor',
  'reporter',
  'content_manager',
]);

const DEFAULT_PROD_ORIGINS = [
  'https://bharatstate.com',
  'https://www.bharatstate.com',
  'https://bharatstate-28972.web.app',
  'https://bharatstate-28972.firebaseapp.com',
];

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
];

interface RateEntry {
  count: number;
  resetAt: number;
}

const ipRateMap = new Map<string, RateEntry>();
const uidRateMap = new Map<string, RateEntry>();

function checkRateLimit(map: Map<string, RateEntry>, key: string): boolean {
  const now = Date.now();
  // Prune stale entries lazily to bound memory usage on long-lived Render instances
  if (map.size > 500) {
    for (const [k, v] of map.entries()) {
      if (now > v.resetAt) map.delete(k);
    }
  }
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_UPLOADS) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function checkUploadRateLimit(ip: string, uid?: string): boolean {
  if (!checkRateLimit(ipRateMap, ip || 'unknown')) {
    return false;
  }
  if (uid && !checkRateLimit(uidRateMap, uid)) {
    return false;
  }
  return true;
}

function loadFirebaseRuntimeConfig(): { projectId: string; firestoreDatabaseId: string } {
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const envDatabaseId = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  if (envProjectId) {
    return {
      projectId: envProjectId,
      firestoreDatabaseId: envDatabaseId || '(default)',
    };
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId:
        parsed.projectId && typeof parsed.projectId === 'string'
          ? parsed.projectId.trim()
          : 'bharatstate-28972',
      firestoreDatabaseId:
        parsed.firestoreDatabaseId && typeof parsed.firestoreDatabaseId === 'string'
          ? parsed.firestoreDatabaseId.trim()
          : '(default)',
    };
  } catch {
    return { projectId: 'bharatstate-28972', firestoreDatabaseId: '(default)' };
  }
}

export function getFirebaseRuntimeConfig() {
  return loadFirebaseRuntimeConfig();
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

function getSanitizedCloudinaryFolder(): string {
  const raw = (process.env.CLOUDINARY_UPLOAD_FOLDER || 'bharatstate/media').trim();
  const cleaned = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/')
    .slice(0, 80);
  return cleaned || 'bharatstate/media';
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_PROD_ORIGINS);
  if (process.env.NODE_ENV !== 'production') {
    for (const devOrigin of DEFAULT_DEV_ORIGINS) {
      allowed.add(devOrigin);
    }
  }
  const extra = process.env.ALLOWED_ORIGINS || '';
  for (const candidate of extra.split(',')) {
    const normalized = normalizeOrigin(candidate);
    if (normalized) {
      allowed.add(normalized);
    }
  }
  return allowed;
}

export function createCorsMiddleware() {
  const allowedOrigins = buildAllowedOrigins();

  return (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.headers.origin;
    res.setHeader('Vary', 'Origin');

    if (typeof originHeader === 'string' && originHeader.length > 0) {
      if (!allowedOrigins.has(originHeader)) {
        if (req.method === 'OPTIONS' || req.method === 'POST') {
          res.status(403).json({ error: 'Origin is not allowed by CORS policy.' });
          return;
        }
        next();
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetchWithTimeout(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + Math.max(60_000, Math.min(maxAgeMs, 24 * 3600 * 1000)),
  };
  return certs;
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  role: string;
}

export type StaffAuthResult =
  | { ok: true; identity: VerifiedFirebaseIdentity }
  | { ok: false; status: 401 | 403; error: string };

export async function verifyFirebaseStaffRequest(authHeader?: string): Promise<StaffAuthResult> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Valid Firebase authentication token is required.' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length < 10)) {
    return { ok: false, status: 401, error: 'Malformed Firebase authentication token.' };
  }

  const { projectId, firestoreDatabaseId } = loadFirebaseRuntimeConfig();

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid || typeof header.kid !== 'string') {
      return { ok: false, status: 401, error: 'Unsupported Firebase token algorithm or key ID.' };
    }

    let certs = await getGooglePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      return { ok: false, status: 401, error: 'Unrecognized Firebase signing key.' };
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signatureValid = verifier.verify(certPem, Buffer.from(parts[2], 'base64url'));
    if (!signatureValid) {
      return { ok: false, status: 401, error: 'Invalid Firebase authentication token signature.' };
    }

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !payload.sub ||
      typeof payload.sub !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)
    ) {
      return { ok: false, status: 401, error: 'Invalid Firebase token subject.' };
    }
    if (payload.aud !== projectId) {
      return { ok: false, status: 401, error: 'Firebase token audience mismatch.' };
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { ok: false, status: 401, error: 'Firebase token issuer mismatch.' };
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      return { ok: false, status: 401, error: 'Firebase authentication token has expired.' };
    }
    if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
      return { ok: false, status: 401, error: 'Firebase authentication token issued in the future.' };
    }
    if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
      return { ok: false, status: 401, error: 'Firebase authentication time is invalid.' };
    }
    if (payload.email_verified !== true || typeof payload.email !== 'string') {
      return { ok: false, status: 403, error: 'Verified email address is required for CMS access.' };
    }

    const normalizedEmail = payload.email.toLowerCase();
    if (BOOTSTRAPPED_SUPER_ADMIN_EMAILS.has(normalizedEmail)) {
      return {
        ok: true,
        identity: { uid: payload.sub, email: normalizedEmail, role: 'super_admin' },
      };
    }

    // Verify active CMS role from Firestore using the caller's own verified ID token (no private keys)
    const userDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/users/${encodeURIComponent(
      payload.sub
    )}`;
    const userResp = await fetchWithTimeout(userDocUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!userResp.ok) {
      return {
        ok: false,
        status: 403,
        error: 'Unable to verify authorized CMS user role in Firestore.',
      };
    }
    const userDoc = (await userResp.json()) as {
      fields?: {
        role?: { stringValue?: string };
        isActive?: { booleanValue?: boolean };
        status?: { stringValue?: string };
      };
    };
    const role = userDoc.fields?.role?.stringValue || 'reader';
    const isActive = userDoc.fields?.isActive?.booleanValue === true;
    const status = userDoc.fields?.status?.stringValue;
    const statusOk = !status || status === 'active';
    if (!isActive || !statusOk || !STAFF_ROLES.has(role)) {
      return {
        ok: false,
        status: 403,
        error: 'Active Newsroom CMS staff or Super Admin role is required.',
      };
    }

    return {
      ok: true,
      identity: { uid: payload.sub, email: normalizedEmail, role },
    };
  } catch {
    return { ok: false, status: 401, error: 'Firebase authentication verification failed.' };
  }
}

export function matchesImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/gif') {
    const header = buffer.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface OptimizedImageResult {
  buffer: Buffer;
  format: 'webp' | 'png';
  ext: '.webp' | '.png';
  mimeType: 'image/webp' | 'image/png';
  width: number;
  height: number;
  originalSizeBytes: number;
  sizeBytes: number;
}

class MediaValidationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function validateAndOptimizeImage(dataUrl: string): Promise<OptimizedImageResult> {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new MediaValidationError(400, 'Invalid base64 image data format.');
  }

  const mimeType = match[1].toLowerCase();
  const expectedFormat = ALLOWED_IMAGE_MIMES[mimeType];
  if (!expectedFormat) {
    throw new MediaValidationError(400, 'Unsupported image type. Use JPEG, PNG, WebP, or GIF.');
  }

  const base64Payload = match[2];
  // Estimate decoded size before allocating Buffer to prevent memory abuse
  const paddingBytes = base64Payload.endsWith('==') ? 2 : base64Payload.endsWith('=') ? 1 : 0;
  const estimatedBytes = Math.floor((base64Payload.length * 3) / 4) - paddingBytes;
  if (estimatedBytes > MAX_UPLOAD_BYTES) {
    throw new MediaValidationError(413, 'File exceeds 5MB limit.');
  }

  const rawBuffer = Buffer.from(base64Payload, 'base64');
  if (rawBuffer.length < 12) {
    throw new MediaValidationError(400, 'Image file is empty or corrupted.');
  }
  if (rawBuffer.length > MAX_UPLOAD_BYTES) {
    throw new MediaValidationError(413, 'File exceeds 5MB limit.');
  }

  if (!matchesImageMagicBytes(rawBuffer, mimeType)) {
    throw new MediaValidationError(400, 'File content does not match declared image format.');
  }

  const isGif = expectedFormat === 'gif';
  let metadata: Metadata;
  try {
    metadata = await sharp(rawBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      sequentialRead: true,
      failOn: 'error',
      animated: isGif,
    }).metadata();
  } catch {
    throw new MediaValidationError(400, 'Invalid or corrupted image file.');
  }

  if (
    !metadata.format ||
    !(metadata.format === 'jpeg' || metadata.format === 'png' || metadata.format === 'webp' || metadata.format === 'gif')
  ) {
    throw new MediaValidationError(400, 'Decoded image format is not supported.');
  }
  if (!metadata.width || !metadata.height || metadata.width <= 0 || metadata.height <= 0) {
    throw new MediaValidationError(400, 'Invalid image dimensions.');
  }
  if (metadata.format !== expectedFormat) {
    throw new MediaValidationError(400, 'Image format does not match declared MIME type.');
  }

  const isAnimatedGif = isGif && (metadata.pages || 1) > 1;
  const keepPng = metadata.format === 'png' && metadata.hasAlpha === true;

  let outputBuffer: Buffer;
  let outputInfo: OutputInfo;
  let outFormat: 'webp' | 'png';
  let outMime: 'image/webp' | 'image/png';
  let outExt: '.webp' | '.png';

  try {
    // Re-encoding strips all EXIF, GPS, IPTC, XMP, and ICC metadata (withMetadata is never called).
    if (isAnimatedGif) {
      const pipeline = sharp(rawBuffer, {
        limitInputPixels: MAX_INPUT_PIXELS,
        sequentialRead: true,
        failOn: 'error',
        animated: true,
      })
        .resize({
          width: MAX_DIMENSION_PX,
          height: MAX_DIMENSION_PX,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 80, effort: 3 });

      const result = await pipeline.toBuffer({ resolveWithObject: true });
      outputBuffer = result.data;
      outputInfo = result.info;
      outFormat = 'webp';
      outMime = 'image/webp';
      outExt = '.webp';
    } else if (keepPng) {
      const result = await sharp(rawBuffer, {
        limitInputPixels: MAX_INPUT_PIXELS,
        sequentialRead: true,
        failOn: 'error',
      })
        .rotate()
        .resize({
          width: MAX_DIMENSION_PX,
          height: MAX_DIMENSION_PX,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .png({ compressionLevel: 9, adaptiveFiltering: true })
        .toBuffer({ resolveWithObject: true });
      outputBuffer = result.data;
      outputInfo = result.info;
      outFormat = 'png';
      outMime = 'image/png';
      outExt = '.png';
    } else {
      const result = await sharp(rawBuffer, {
        limitInputPixels: MAX_INPUT_PIXELS,
        sequentialRead: true,
        failOn: 'error',
      })
        .rotate()
        .resize({
          width: MAX_DIMENSION_PX,
          height: MAX_DIMENSION_PX,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 84, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      outputBuffer = result.data;
      outputInfo = result.info;
      outFormat = 'webp';
      outMime = 'image/webp';
      outExt = '.webp';
    }
  } catch {
    throw new MediaValidationError(400, 'Failed to optimize image safely.');
  }

  if (outputBuffer.length === 0) {
    throw new MediaValidationError(400, 'Optimized image output is empty.');
  }
  if (outputBuffer.length > MAX_UPLOAD_BYTES) {
    throw new MediaValidationError(413, 'Optimized image exceeds 5MB limit.');
  }

  return {
    buffer: outputBuffer,
    format: outFormat,
    ext: outExt,
    mimeType: outMime,
    width: outputInfo.width,
    height: isAnimatedGif && outputInfo.pageHeight ? outputInfo.pageHeight : outputInfo.height,
    originalSizeBytes: rawBuffer.length,
    sizeBytes: outputBuffer.length,
  };
}

function buildSafePublicStem(fileName?: string): string {
  return (
    (fileName || 'media')
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'media'
  );
}

interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
  bytes: number;
  width: number;
  height: number;
  format: string;
}

async function uploadBufferToCloudinary(
  optimized: OptimizedImageResult,
  fileName?: string
): Promise<CloudinaryUploadResult> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';

  if (!cloudName || !apiKey || !apiSecret) {
    throw new MediaValidationError(
      503,
      'Cloud image storage is not configured on the backend server.'
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  const folder = getSanitizedCloudinaryFolder();
  const safeStem = buildSafePublicStem(fileName);
  const publicId = `${safeStem}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        folder,
        public_id: publicId,
        format: optimized.format,
        overwrite: false,
        unique_filename: false,
        timeout: CLOUDINARY_UPLOAD_TIMEOUT_MS,
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(new Error('Cloudinary upload failed.'));
          return;
        }
        if (
          !result.secure_url.startsWith('https://res.cloudinary.com/') ||
          result.secure_url.length > MAX_FIRESTORE_URL_LENGTH
        ) {
          reject(new Error('Uploaded image URL failed validation.'));
          return;
        }
        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
          bytes: result.bytes,
          width: result.width,
          height: result.height,
          format: result.format,
        });
      }
    );

    stream.on('error', () => {
      reject(new Error('Cloudinary upload stream failed.'));
    });

    stream.end(optimized.buffer);
  });
}

export interface RegisterMediaRoutesOptions {
  serviceName: string;
  allowLocalFallback: boolean;
  localUploadDir?: string;
}

export function registerMediaRoutes(app: Express, options: RegisterMediaRoutesOptions) {
  const { serviceName, allowLocalFallback, localUploadDir } = options;

  // Non-sensitive health probe for Render and uptime monitors
  app.get('/api/health', (_req, res) => {
    const cloudinaryReady = isCloudinaryConfigured();
    const storageMode = cloudinaryReady
      ? 'cloudinary'
      : allowLocalFallback
      ? 'local-dev'
      : 'unconfigured';
    res.json({
      ok: true,
      service: serviceName,
      storage: storageMode,
    });
  });

  // Authenticated, validated, server-optimized media upload endpoint
  app.post('/api/media/upload', async (req, res) => {
    const authResult = await verifyFirebaseStaffRequest(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const clientIp = req.ip || 'unknown';
    if (!checkUploadRateLimit(clientIp, authResult.identity.uid)) {
      res.status(429).json({ error: 'Too many uploads. Please wait before trying again.' });
      return;
    }

    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Invalid upload request payload.' });
      return;
    }

    const { dataUrl, fileName } = req.body as { dataUrl?: unknown; fileName?: unknown };
    if (typeof dataUrl !== 'string' || dataUrl.length === 0) {
      res.status(400).json({ error: 'Missing image data payload.' });
      return;
    }
    const safeFileName = typeof fileName === 'string' ? fileName.slice(0, 160) : 'media';

    let optimized: OptimizedImageResult;
    try {
      optimized = await validateAndOptimizeImage(dataUrl);
    } catch (err) {
      if (err instanceof MediaValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: 'Failed to validate uploaded image.' });
      return;
    }

    // Production path: permanent storage in Cloudinary (never falls back to ephemeral disk)
    if (isCloudinaryConfigured()) {
      try {
        const uploaded = await uploadBufferToCloudinary(optimized, safeFileName);
        res.status(201).json({
          url: uploaded.secure_url,
          sizeBytes: uploaded.bytes || optimized.sizeBytes,
          originalSizeBytes: optimized.originalSizeBytes,
          mimeType: optimized.mimeType,
          width: uploaded.width || optimized.width,
          height: uploaded.height || optimized.height,
          storage: 'cloudinary',
        });
        return;
      } catch (err) {
        console.error('[media-upload] Cloudinary error:', err instanceof Error ? err.message : 'unknown');
        res.status(502).json({
          error: 'Failed to store image in cloud storage. Please try again.',
        });
        return;
      }
    }

    // Fail closed in production when Cloudinary credentials are not set
    if (!allowLocalFallback || !localUploadDir) {
      res.status(503).json({
        error:
          'Cloud image storage is not configured on the backend server. Set Cloudinary environment variables on Render.',
      });
      return;
    }

    // Local non-production development fallback only
    if (!fs.existsSync(localUploadDir)) {
      fs.mkdirSync(localUploadDir, { recursive: true });
    }
    const safeStem = buildSafePublicStem(safeFileName);
    const uniqueName = `${safeStem}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${optimized.ext}`;
    const targetPath = path.resolve(localUploadDir, uniqueName);
    if (!targetPath.startsWith(path.resolve(localUploadDir) + path.sep)) {
      res.status(400).json({ error: 'Invalid upload file path.' });
      return;
    }

    fs.writeFileSync(targetPath, optimized.buffer);
    res.status(201).json({
      url: `/uploads/${uniqueName}`,
      sizeBytes: optimized.sizeBytes,
      originalSizeBytes: optimized.originalSizeBytes,
      mimeType: optimized.mimeType,
      width: optimized.width,
      height: optimized.height,
      storage: 'local-dev',
    });
  });
}
