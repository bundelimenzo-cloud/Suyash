import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import { createCorsMiddleware, registerMediaRoutes } from './mediaApi.ts';

const PORT = Number(process.env.PORT) || 10000;

function startMediaServer() {
  const app = express();

  app.disable('x-powered-by');
  // Trust Render's reverse proxy so req.ip reflects the true client IP for rate limiting
  app.set('trust proxy', 1);

  // Baseline security headers for API responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(createCorsMiddleware());
  app.use(express.json({ limit: '8mb' }));

  // Clean JSON responses for malformed or oversized request bodies
  app.use((err: Error & { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Upload request exceeds maximum allowed size.' });
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  registerMediaRoutes(app, {
    serviceName: 'bharat-state-media-api',
    // Standalone Render server NEVER writes to ephemeral local disk
    allowLocalFallback: false,
  });

  // Catch-all 404 for unknown routes
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  const server = http.createServer(app);

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Bharat State media server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BHARAT STATE media API listening on port ${PORT}`);
  });
}

startMediaServer();
