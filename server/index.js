import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import apiRouter from './routes.js';
import { initDb } from './db.js';
import { applySecurityMiddleware } from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// Load environment variables from .env if present and not already loaded into process.env
try {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath)) {
    const envLines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of envLines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
} catch (e) {}

const app = express();
const PORT = process.env.PORT || 5000;

// Shared Security Headers & Whitelisted CORS
applySecurityMiddleware(app);

// Initialize persistence directory
initDb();

app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '6mb' }));

// Mount API routes
app.use('/api', apiRouter);

// Serve production frontend if built
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 ELIXORA 2.0 Real-Time Backend running on http://localhost:${PORT}`);
  console.log(`📡 Real-time API endpoints ready at http://localhost:${PORT}/api/registrations`);
  console.log(`⚡ Live Event Stream (SSE) ready at http://localhost:${PORT}/api/events`);
  console.log(`======================================================\n`);
});

export default app;
