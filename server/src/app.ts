import express from 'express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './lib/config';
import { errorHandler } from './lib/http';
import { authRouter } from './routes/auth';
import { settingsRouter } from './routes/settings';
import { syncRouter } from './routes/sync';
import { dashboardRouter } from './routes/dashboard';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // No origin: curl / server-to-server. Extension pages: chrome-extension://<id>.
        if (!origin || origin.startsWith('chrome-extension://') || config.corsOrigins.includes(origin)) cb(null, true);
        else cb(null, false);
      },
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Production: the same service serves the dashboard, so there is one URL and no CORS setup.
  if (config.dashboardDir && existsSync(join(config.dashboardDir, 'index.html'))) {
    const dir = resolve(config.dashboardDir);
    app.use(express.static(dir, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(join(dir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
