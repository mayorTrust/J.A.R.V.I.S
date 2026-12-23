import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './backend/routes/api.js';
import { startAutomationScheduler } from './backend/services/scheduler.js';
import { startAutonomousMindLoop } from './core/mindLoop.js';
import { logActivity } from './database/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.JARVIS_HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

export async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.use('/api', apiRouter);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return new Promise((resolve) => {
    const server = app.listen(PORT, HOST, () => {
      console.log(`J.A.R.V.I.S. MK-VII Command Server listening on http://${HOST}:${PORT}`);
      startAutomationScheduler();
      startAutonomousMindLoop();
      logActivity({
        category: 'system',
        action: 'J.A.R.V.I.S. MK-VII Neural Core initialized',
        tier: 'read_only',
        target: `port:${PORT}`,
        status: 'completed',
      });
      resolve(server);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start J.A.R.V.I.S. server:', err);
    process.exit(1);
  });
}
