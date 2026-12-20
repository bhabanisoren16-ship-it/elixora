import express from 'express';
import apiRouter from '../server/routes.js';
import { initDb } from '../server/db.js';
import { applySecurityMiddleware } from '../server/security.js';

const app = express();

applySecurityMiddleware(app);

try {
  initDb();
} catch (e) {
  // Silent fallback for read-only serverless filesystems
}

app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '6mb' }));

// Strip '/api' prefix if Vercel routes into /api directly, or mount at /api
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
