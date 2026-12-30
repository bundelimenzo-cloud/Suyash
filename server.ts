import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  checkUploadRateLimit,
  createCorsMiddleware,
  registerMediaRoutes,
  verifyFirebaseStaffRequest,
} from './server/mediaApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const UPLOAD_DIR = path.resolve(__dirname, 'public', 'uploads');

if (!IS_PROD && !fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Live sitemap cache updated whenever newsroom publishes/refreshes articles
interface SitemapEntry {
  slug: string;
  title: string;
  publishedAt: string;
  updatedAt: string;
  categoryName?: string;
}

let cachedSitemapArticles: SitemapEntry[] = [];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api', createCorsMiddleware());
  app.use(express.json({ limit: '8mb' }));

  // Serve local-dev uploaded editorial media with nosniff header
  if (!IS_PROD) {
    app.use(
      '/uploads',
      (_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        next();
      },
      express.static(UPLOAD_DIR, { maxAge: '7d' })
    );
  }

  // Register shared /api/health and /api/media/upload routes (Cloudinary in production, local fallback only in dev)
  registerMediaRoutes(app, {
    serviceName: 'bharat-state-web',
    allowLocalFallback: !IS_PROD,
    localUploadDir: UPLOAD_DIR,
  });

  // Sync published article slugs for dynamic XML & Google News Sitemap generation (staff-authenticated)
  app.post('/api/seo/sitemap-sync', async (req, res) => {
    const authResult = await verifyFirebaseStaffRequest(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const clientIp = req.ip || 'unknown';
    if (!checkUploadRateLimit(clientIp, authResult.identity.uid)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const { articles } = req.body as { articles?: SitemapEntry[] };
    if (Array.isArray(articles)) {
      cachedSitemapArticles = articles
        .slice(0, 1000)
        .filter(
          (a) =>
            a &&
            typeof a.slug === 'string' &&
            /^[a-z0-9-]{1,180}$/.test(a.slug) &&
            typeof a.title === 'string' &&
            a.title.trim().length > 0 &&
            a.title.length <= 320
        );
    }
    res.json({ synced: cachedSitemapArticles.length });
  });

  // Standard XML Sitemap (serves dynamic cache or pre-generated static public/sitemap.xml)
  app.get('/sitemap.xml', (req, res) => {
    const staticSitemapPath = path.resolve(__dirname, 'public', 'sitemap.xml');
    if (cachedSitemapArticles.length === 0 && fs.existsSync(staticSitemapPath)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.sendFile(staticSitemapPath);
      return;
    }

    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const staticPaths = [
      '/',
      '/latest',
      '/trending',
      '/most-read',
      '/page/about-us',
      '/page/contact-us',
      '/page/editorial-policy',
      '/page/privacy-policy',
      '/page/terms-and-conditions',
      '/page/disclaimer',
      '/page/corrections-policy',
      '/page/ownership-and-management',
      '/page/advertise-with-us',
      '/page/grievance-redressal',
    ];

    const today = new Date().toISOString().split('T')[0];
    const staticUrls = staticPaths
      .map(
        (p) =>
          `  <url>\n    <loc>${escapeXml(baseUrl + p)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${p === '/' ? 'hourly' : 'weekly'}</changefreq>\n    <priority>${p === '/' ? '1.0' : '0.7'}</priority>\n  </url>`
      )
      .join('\n');

    const articleUrls = cachedSitemapArticles
      .map(
        (a) =>
          `  <url>\n    <loc>${escapeXml(`${baseUrl}/news/${a.slug}`)}</loc>\n    <lastmod>${escapeXml(a.updatedAt || today)}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
      )
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${staticUrls}\n${articleUrls}\n</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Google News Sitemap (serves dynamic cache or pre-generated static public/news-sitemap.xml)
  app.get('/news-sitemap.xml', (req, res) => {
    const staticNewsSitemapPath = path.resolve(__dirname, 'public', 'news-sitemap.xml');
    if (cachedSitemapArticles.length === 0 && fs.existsSync(staticNewsSitemapPath)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.sendFile(staticNewsSitemapPath);
      return;
    }

    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const items = cachedSitemapArticles
      .slice(0, 100)
      .map(
        (a) => `  <url>
    <loc>${escapeXml(`${baseUrl}/news/${a.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>BHARAT STATE</news:name>
        <news:language>hi</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(a.publishedAt || new Date().toISOString())}</news:publication_date>
      <news:title>${escapeXml(a.title)}</news:title>
    </news:news>
  </url>`
      )
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${items}\n</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    // HMR WebSocket is disabled in this preview environment; serve a WebSocket-free
    // /@vite/client module that preserves dev CSS injection and HMR context APIs
    // without triggering "WebSocket closed without opened." errors.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BHARAT STATE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
