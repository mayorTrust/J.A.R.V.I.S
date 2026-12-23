import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './backend/routes/api.js';
import { startAutomationScheduler } from './backend/services/scheduler.js';
import { logActivity } from './database/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

export async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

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
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`J.A.R.V.I.S. Command Server listening on http://0.0.0.0:${PORT}`);
      startAutomationScheduler();
      logActivity({
        category: 'system',
        action: 'J.A.R.V.I.S. core server initialized',
        tier: 'read_only',
        target: `port:${PORT}`,
        status: 'completed',
      });
      resolve(server);
    });
  });
}

// Start directly when executed as entry script
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start J.A.R.V.I.S. server:', err);
    process.exit(1);
  });
}
