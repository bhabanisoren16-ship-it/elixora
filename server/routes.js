import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  getRegistrations,
  addRegistration,
  updateRegistration,
  deleteRegistration,
  getStats,
  addSSEClient,
  removeSSEClient,
  saveRegistrations,
} from './db.js';
import { isAllowedOrigin } from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isVercel = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = isVercel ? path.join('/tmp', 'elixora_data') : path.resolve(__dirname, '..', 'data');
const RECEIPTS_DIR = path.join(DATA_DIR, 'receipts');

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

const router = express.Router();

// =========================================================================
// SECURITY: SLIDING WINDOW RATE LIMITER & BRUTE-FORCE LOCKOUT
// =========================================================================
const rateLimitBuckets = new Map();
const MAX_RATE_LIMIT_BUCKETS = 5000;

function createRateLimiter({ windowMs, maxRequests, message }) {
  return function rateLimitMiddleware(req, res, next) {
    const rawIp = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const clientIp = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : '127.0.0.1';
    const now = Date.now();
    const key = `${req.baseUrl || ''}${req.path}_${clientIp}`;

    let bucket = rateLimitBuckets.get(key);
    if (!bucket || now - bucket.resetTime > windowMs) {
      if (!bucket && rateLimitBuckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = rateLimitBuckets.keys().next().value;
        if (oldestKey !== undefined) rateLimitBuckets.delete(oldestKey);
      }
      bucket = { count: 0, resetTime: now };
      rateLimitBuckets.set(key, bucket);
    }

    bucket.count += 1;
    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - bucket.count));
    res.setHeader('X-RateLimit-Reset', Math.ceil((bucket.resetTime + windowMs) / 1000));

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.ceil((bucket.resetTime + windowMs - now) / 1000);
      res.setHeader('Retry-After', retryAfterSec);
      return res.status(429).json({
        success: false,
        error: message || 'Too many requests. Please slow down and try again later.',
        retryAfter: retryAfterSec,
      });
    }
    next();
  };
}

// Clean up stale rate limiter buckets every 5 minutes (unref'd to prevent blocking process exit / serverless freeze)
const rateLimiterCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateLimitBuckets.entries()) {
    if (now - bucket.resetTime > 15 * 60 * 1000) {
      rateLimitBuckets.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (typeof rateLimiterCleanupTimer.unref === 'function') {
  rateLimiterCleanupTimer.unref();
}

// Rate Limiters
export const registrationSubmitLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  maxRequests: 20,           // Max 20 submissions per IP
  message: 'Security threshold reached: too many pass registration attempts from this IP. Please wait 10 minutes.',
});

export const ticketLookupLimiter = createRateLimiter({
  windowMs: 60 * 1000,      // 1 minute
  maxRequests: 60,           // Max 60 lookups per minute
  message: 'Rate limit exceeded on ticket lookup. Please wait a minute before querying again.',
});

export const seniorVerifyLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  maxRequests: 15,           // Max 15 attempts per 10 mins to prevent roll-number enumeration
  message: 'Security rate limit reached on senior portal verification. Please wait 10 minutes before retrying.',
});

export const utrCheckLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  maxRequests: 25,           // Max 25 UTR probes per 10 mins
  message: 'Rate limit exceeded on UTR verification. Please wait a few minutes before retrying.',
});

// Admin failed attempt tracking & brute-force lockout
const adminAuthFailures = new Map();
const MAX_ADMIN_FAILURES = 8;
const MAX_AUTH_FAILURE_BUCKETS = 2000;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minute lockout
const ADMIN_SESSION_COOKIE = 'elx_admin_session';
const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
let warnedDefaultAdminKeys = false;

function getSessionSecret() {
  return process.env.SESSION_SECRET || process.env.ADMIN_SECRET_KEY || process.env.ADMIN_PIN || crypto.createHash('sha256').update(process.cwd() + '_elx_fallback_secret').digest('hex');
}

function timingSafeCheck(userKey, validKey) {
  if (typeof userKey !== 'string' || typeof validKey !== 'string') return false;
  // Hash both values to fixed 32-byte digests so length differences never leak via timing
  const userHash = crypto.createHash('sha256').update(userKey).digest();
  const validHash = crypto.createHash('sha256').update(validKey).digest();
  return crypto.timingSafeEqual(userHash, validHash);
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch (e) {
      out[k] = v;
    }
  }
  return out;
}

function signAdminSessionCookie(ttlMs = ADMIN_SESSION_TTL_MS) {
  const expiresAt = Date.now() + ttlMs;
  const payload = String(expiresAt);
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminSessionCookie(cookieVal) {
  if (!cookieVal || typeof cookieVal !== 'string') return false;
  const parts = cookieVal.split('.');
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(expStr).digest('hex');
  return timingSafeCheck(sigHex, expectedSig);
}

function getConfiguredAdminKeys() {
  const envKeys = [
    process.env.ADMIN_SECRET_KEY,
    process.env.ADMIN_PIN,
    process.env.BACKUP_PIN,
  ].filter((k) => typeof k === 'string' && k.trim().length > 0);

  if (envKeys.length > 0) {
    return envKeys;
  }

  if (!warnedDefaultAdminKeys) {
    warnedDefaultAdminKeys = true;
    console.warn('[ELIXORA Security] WARNING: No ADMIN_SECRET_KEY / ADMIN_PIN configured in environment. Using temporary fallback defaults — configure env vars immediately for production.');
  }
  return ['ELIXORA2026', 'ADMIN@ELX26'];
}

function isRequestAdminAuthorized(req) {
  // 1. Check explicit Authorization / X-Admin-Key headers (never URL query strings)
  const providedKey =
    req.headers['x-admin-key'] ||
    (req.headers['authorization'] ? req.headers['authorization'].replace(/^Bearer\s+/i, '') : null);
  const cleanInput = (providedKey || '').trim();
  if (cleanInput) {
    return getConfiguredAdminKeys().some((k) => timingSafeCheck(cleanInput, k.trim()));
  }

  // 2. Check HttpOnly HMAC-signed admin session cookie (used safely by SSE EventSource & same-origin fetches)
  const cookies = parseCookies(req.headers.cookie);
  const sessionCookie = cookies[ADMIN_SESSION_COOKIE];
  if (sessionCookie && verifyAdminSessionCookie(sessionCookie)) {
    return true;
  }

  return false;
}

/**
 * Admin Authentication Middleware with Timing-Safe Verification & Brute-Force Lockout
 */
export function requireAdminAuth(req, res, next) {
  const rawIp = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const clientIp = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : '127.0.0.1';
  const now = Date.now();

  const failRecord = adminAuthFailures.get(clientIp);
  if (failRecord && failRecord.count >= MAX_ADMIN_FAILURES) {
    if (now - failRecord.lockoutStart < ADMIN_LOCKOUT_MS) {
      const waitMinutes = Math.ceil((ADMIN_LOCKOUT_MS - (now - failRecord.lockoutStart)) / 60000);
      return res.status(403).json({
        success: false,
        error: `Security Lockout: Too many failed administrator authentication attempts. IP temporarily restricted. Try again in ${waitMinutes} minute(s).`,
      });
    } else {
      adminAuthFailures.delete(clientIp);
    }
  }

  if (!isRequestAdminAuthorized(req)) {
    if (!failRecord && adminAuthFailures.size >= MAX_AUTH_FAILURE_BUCKETS) {
      const oldestKey = adminAuthFailures.keys().next().value;
      if (oldestKey !== undefined) adminAuthFailures.delete(oldestKey);
    }
    const currentFails = failRecord ? failRecord.count + 1 : 1;
    adminAuthFailures.set(clientIp, {
      count: currentFails,
      lockoutStart: currentFails >= MAX_ADMIN_FAILURES ? now : (failRecord?.lockoutStart || now),
    });

    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid administrator credentials required.',
      remainingAttempts: Math.max(0, MAX_ADMIN_FAILURES - currentFails),
    });
  }

  // Clear failures on successful authentication
  adminAuthFailures.delete(clientIp);
  next();
}

/**
 * Health check
 */
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'ELIXORA 2.0 Real-Time Backend API',
  });
});

/**
 * Official authorized roster of registered seniors (Protected server-side verification)
 */
const SENIOR_ROSTER = {
  '25110039': { name: 'Anandita Mohanty', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110040': { name: 'Ankita Priyadarshini', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110041': { name: 'Anwesha Mishra', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110042': { name: 'Arpita Sahoo', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110043': { name: 'Astha Agrawalla', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110044': { name: 'Ayushman Mahapatra', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110045': { name: 'Barenya Ranjan Acharya', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110046': { name: 'Bhabani Shankar Soren', branch: 'Biotechnology', batch: "Batch of '25 • Senior Lead" },
  '25110047': { name: 'Bishnupriya Sahu', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110048': { name: 'Biswaranjan Sahoo', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110049': { name: 'D Niharika Patra', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110050': { name: 'Deepsikha Biswal', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110051': { name: 'Devika Tripathy', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110052': { name: 'Dipesh Behera', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110053': { name: 'Ipsita Bhol', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110054': { name: 'Jayasmita Rout', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110055': { name: 'Jigyansha Mishra', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110056': { name: 'Lipsita Dash', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110057': { name: 'Lokesh Kumar Nayak', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110058': { name: 'Mahek Habib', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110059': { name: 'Manas Pritam Sahoo', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110060': { name: 'Manoswani Lenka', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110061': { name: 'Nirup Sundar Muduli', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110062': { name: 'Paurnamashi Samal', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110063': { name: 'Prateek Sahu', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110064': { name: 'Priyadarshani Malik', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110065': { name: 'S Saiman Satyajit', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110066': { name: 'S Shubhashree Swain', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110067': { name: 'Sai Sourav Khandual', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110068': { name: 'Samikshya Padhy', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110069': { name: 'Sangram Kumar Sahu', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110070': { name: 'Shradhashine Parida', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110071': { name: 'Soumyajeet Panda', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110072': { name: 'Soyal Parija', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110073': { name: 'Swagat Panda', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110074': { name: 'Swatiprava Sahoo', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110075': { name: 'Turvi Bhuyan', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110076': { name: 'Bhaswati Mishra', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '25110077': { name: 'Prabhuprasad Jena', branch: 'Biotechnology', batch: "Batch of '25 • Senior" },
  '24110033': { name: 'Subrat Dhal', branch: 'Biotechnology', batch: "Batch of '24 • Senior" }
};

/**
 * Server-Side Admin Login Verification (Timing-Safe + Brute-Force Lockout + HttpOnly Session Cookie)
 */
router.post('/admin/login', requireAdminAuth, (req, res) => {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const remember = Boolean(req.body?.remember);
  const ttlMs = remember ? 24 * 60 * 60 * 1000 : ADMIN_SESSION_TTL_MS;
  const maxAgeSec = Math.floor(ttlMs / 1000);
  const cookieVal = signAdminSessionCookie(ttlMs);
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(cookieVal)}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`
  );
  res.json({
    success: true,
    message: 'Administrator authenticated.',
  });
});

/**
 * Clear Admin HttpOnly Session Cookie
 */
router.post('/admin/logout', (req, res) => {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${isHttps ? '; Secure' : ''}`
  );
  res.json({ success: true, message: 'Administrator signed out.' });
});

/**
 * Verify Senior Registration Access (Strict Rate Limit to Prevent Enumeration)
 */
router.post('/seniors/verify', seniorVerifyLimiter, (req, res) => {
  try {
    const rawRoll = req.body?.rollNo || req.body?.accessPass || '';
    const cleanRoll = String(rawRoll).trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 20);

    if (!cleanRoll) {
      return res.status(400).json({ success: false, error: 'Registration number is required' });
    }

    const match = SENIOR_ROSTER[cleanRoll];
    if (!match) {
      return res.status(404).json({
        success: false,
        error: `Registration number "${cleanRoll}" is not on the authorized senior roster.`,
      });
    }

    res.json({
      success: true,
      data: {
        name: match.name,
        branch: match.branch,
        batch: match.batch,
        role: 'Senior VIP Pass (Full Access + Red Carpet)',
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Get all registrations (Protected: Admin Only - Merges Supabase Cloud & local DB)
 */
router.get('/registrations', requireAdminAuth, async (req, res) => {
  try {
    const localList = getRegistrations();
    const cloudList = await fetchRegistrationsFromSupabaseServer();

    if (Array.isArray(cloudList)) {
      const merged = [...cloudList];
      for (const localItem of localList) {
        const cleanRoll = (localItem.rollNo || '').trim().toUpperCase();
        const matchIdx = merged.findIndex(
          (c) =>
            (c.id && localItem.id && c.id === localItem.id) ||
            (cleanRoll && c.rollNo && c.rollNo.trim().toUpperCase() === cleanRoll) ||
            (c.ticketId && localItem.ticketId && c.ticketId === localItem.ticketId)
        );
        if (matchIdx === -1) {
          merged.push(localItem);
        } else {
          merged[matchIdx] = {
            ...localItem,
            ...merged[matchIdx],
            ticketId: localItem.ticketId || merged[matchIdx].ticketId,
            status: localItem.status || merged[matchIdx].status,
            checkedIn: Boolean(localItem.checkedIn || merged[matchIdx].checkedIn),
            checkedInAt: localItem.checkedInAt || merged[matchIdx].checkedInAt || null,
            diet: localItem.diet || merged[matchIdx].diet || 'Veg',
            seniorQuote: localItem.seniorQuote || merged[matchIdx].seniorQuote || '',
            email: localItem.email || merged[matchIdx].email || '',
            screenshot: merged[matchIdx].screenshot || localItem.screenshot || null,
          };
        }
      }
      return res.json({
        success: true,
        count: merged.length,
        data: merged,
      });
    }

    res.json({
      success: true,
      count: localList.length,
      data: localList,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Public UTR Availability Check (Strict Rate Limit, returns boolean ONLY - zero student PII exposed)
 */
router.post('/registrations/check-utr', utrCheckLimiter, async (req, res) => {
  try {
    const cleanUtr = String(req.body?.utrNumber || '').replace(/[^a-zA-Z0-9]/g, '').trim();
    const cleanRoll = String(req.body?.rollNo || '').replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase();
    if (!cleanUtr || cleanUtr.length < 6) {
      return res.json({ success: true, available: true });
    }

    const localList = getRegistrations();
    const localDup = localList.some(
      (r) =>
        r.utrNumber &&
        r.utrNumber.toLowerCase() === cleanUtr.toLowerCase() &&
        (!cleanRoll || (r.rollNo || '').toUpperCase() !== cleanRoll)
    );
    if (localDup) {
      return res.json({ success: true, available: false });
    }

    const cloudAvailable = await checkUtrInSupabaseServer(cleanUtr, cleanRoll);
    return res.json({ success: true, available: cloudAvailable });
  } catch (err) {
    res.json({ success: true, available: true });
  }
});

/**
 * Get single registration (Public ticket verification by ID or Roll - Rate Limited)
 */
router.get('/registrations/:ticketId', ticketLookupLimiter, (req, res) => {
  try {
    const list = getRegistrations();
    const query = String(req.params.ticketId || '').trim().toUpperCase().slice(0, 30);
    if (!query || query.length < 3) {
      return res.status(400).json({ success: false, error: 'Invalid ticket or roll identifier' });
    }
    const found = list.find((r) => (r.ticketId && r.ticketId.toUpperCase() === query) || (r.rollNo && r.rollNo.toUpperCase() === query));
    if (!found) {
      return res.status(404).json({ success: false, error: 'Registration not found' });
    }
    // Security: Mask sensitive internal details on public verification lookup
    const safePublicBadge = {
      ticketId: found.ticketId,
      fullName: found.fullName,
      rollNo: found.rollNo,
      branch: found.branch,
      batch: found.batch,
      role: found.role,
      status: found.status,
      isSenior: found.isSenior,
      tier: found.tier,
      issuedAt: found.issuedAt,
    };
    res.json({ success: true, data: safePublicBadge });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Create or save new registration in real time (Rate Limited + Validated)
 */

// =========================================================================
// REAL-TIME SERVER-SIDE SUPABASE CLOUD SYNCHRONIZATION
// =========================================================================
// REAL-TIME SERVER-SIDE SUPABASE CLOUD SYNCHRONIZATION & SECURITY PROXY
// =========================================================================
function getSupabaseServerConfig() {
  const supaUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://wpipjvudqumqwltrtrct.supabase.co';
  // Never read a service role key from a VITE_* env var (VITE_* values are bundled into public client JS)
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndwaXBqdnVkcXVtcXdsdHJ0cmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0NzI4NTgsImV4cCI6MjEwODA0ODg1OH0.4MoZiaJIdXfMm48FTWawQ2T7m0UNri0WB4dPNILBZbM';
  return {
    supaUrl,
    serviceKey,
    supaKey: serviceKey || anonKey,
    hasServiceRole: Boolean(serviceKey),
  };
}

function sanitizeServerText(val, maxLen = 200) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeServerImage(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  if (/^\/api\/receipts\/[a-zA-Z0-9._-]+$/.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return null;
}

function mapSupabaseServerRow(row) {
  if (!row) return null;
  if (
    row['BRANCH'] === 'DELETED' ||
    (row['FULL NAME'] && String(row['FULL NAME']).includes('[DELETED]')) ||
    (row['STUDENT NAME'] && String(row['STUDENT NAME']).includes('[DELETED]'))
  ) {
    return null;
  }
  const roll = sanitizeServerText(row['ROLL NO'] || row.roll_no || row['REGISTRATION'] || row.registration || '', 20)
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const fullName = sanitizeServerText(row['STUDENT NAME'] || row.student_name || row['FULL NAME'] || row.full_name || '', 80);
  if (!roll && !fullName) return null;

  const isSenior = Boolean(
    row.is_senior ||
    (row['CATEGORY'] && String(row['CATEGORY']).toUpperCase().includes('SENIOR')) ||
    (row['BATCH'] && String(row['BATCH']).toLowerCase().includes('senior'))
  );
  const ticketId = sanitizeServerText(
    row['TICKET ID'] || row.ticket_id || `ELX-${isSenior ? 'SR' : '26'}-${roll ? roll.slice(-4) : String(row.id || 'PASS').slice(0, 4).toUpperCase()}`,
    30
  );
  const food = (row['FOOD'] || row.food || row['DIET'] || row.diet) === 'Non-Veg' ? 'Non-Veg' : 'Veg';
  const rawStatus = sanitizeServerText(row['STATUS'] || row.status || 'VERIFIED', 20).toUpperCase();
  const status = ['VERIFIED', 'PENDING', 'REJECTED'].includes(rawStatus) ? rawStatus : 'VERIFIED';

  return {
    id: row.id,
    _id: row.id || (roll ? `reg_roll_${roll}` : `reg_${ticketId}`),
    ticketId,
    fullName,
    rollNo: roll,
    phone: sanitizeServerText(row['MOBILE NO.'] || row.phone || '', 15).replace(/[^0-9+]/g, ''),
    utrNumber: sanitizeServerText(row['UTR NO.'] || row.utr_number || '', 40),
    branch: sanitizeServerText(row['BRANCH'] || row.branch || 'Biotechnology', 50),
    batch: sanitizeServerText(row['BATCH'] || row.batch || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"), 50),
    role: isSenior ? 'Senior VIP Pass' : 'VIP Fresher Access',
    isSenior,
    ticketPrice: Number(row.ticket_price) || (isSenior ? 600 : 399),
    screenshot: sanitizeServerImage(row['PHOTO'] || row.photo || row['SCREENSHOT'] || row.screenshot || null),
    status,
    diet: food,
    food,
    seniorQuote: sanitizeServerText(row.senior_quote || '', 300),
    checkedIn: Boolean(row.attendance_marked || row.checked_in),
    checkedInAt: row.attendance_marked_at || row.checked_in_at || null,
    issuedAt:
      row['REGISTRATION DATE & TIME'] ||
      (row.created_at
        ? new Date(row.created_at).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : new Date().toLocaleDateString('en-IN')),
    createdAt: row.registered_at || row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || null,
  };
}

async function fetchRegistrationsFromSupabaseServer() {
  try {
    const { supaUrl, supaKey } = getSupabaseServerConfig();
    if (!supaUrl || !supaKey) return null;
    const res = await fetch(
      `${supaUrl}/rest/v1/registrations?or=(BRANCH.is.null,BRANCH.neq.DELETED)&select=*&order=created_at.desc`,
      {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    return rows.map(mapSupabaseServerRow).filter(Boolean);
  } catch (err) {
    return null;
  }
}

async function checkUtrInSupabaseServer(cleanUtr, cleanRoll = '') {
  try {
    const { supaUrl, supaKey } = getSupabaseServerConfig();
    if (!supaUrl || !supaKey || !cleanUtr) return true;

    // 1. Call zero-PII SECURITY DEFINER RPC first (works under locked-down RLS)
    const rpcRes = await fetch(`${supaUrl}/rest/v1/rpc/check_utr_available`, {
      method: 'POST',
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_utr: cleanUtr, p_roll: cleanRoll }),
    });
    if (rpcRes.ok) {
      const rpcAvailable = await rpcRes.json();
      if (typeof rpcAvailable === 'boolean') return rpcAvailable;
    }

    // 2. Fallback PostgREST query (no extra double quotes around column name)
    const res = await fetch(
      `${supaUrl}/rest/v1/registrations?${encodeURIComponent('UTR NO.')}=eq.${encodeURIComponent(cleanUtr)}&or=(BRANCH.is.null,BRANCH.neq.DELETED)&select=REGISTRATION&limit=1`,
      {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
      }
    );
    if (!res.ok) return true;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return Boolean(cleanRoll && rows[0].REGISTRATION === cleanRoll);
    }
    return true;
  } catch (err) {
    return true;
  }
}

async function deleteRegistrationInSupabaseServer(targetIdOrRoll, existingRecord = null) {
  try {
    const { supaUrl, supaKey, hasServiceRole } = getSupabaseServerConfig();
    if (!supaUrl || !supaKey) return false;

    const cleanRoll = existingRecord?.rollNo
      ? String(existingRecord.rollNo).trim().toUpperCase()
      : (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetIdOrRoll)
        ? null
        : String(targetIdOrRoll || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase());

    const uuid = existingRecord?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existingRecord.id)
      ? existingRecord.id
      : (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetIdOrRoll) ? targetIdOrRoll : null);

    const queryParam = uuid
      ? `id=eq.${encodeURIComponent(uuid)}`
      : (cleanRoll ? `REGISTRATION=eq.${encodeURIComponent(cleanRoll)}` : null);
    if (!queryParam) return false;

    if (hasServiceRole) {
      const delRes = await fetch(`${supaUrl}/rest/v1/registrations?${queryParam}`, {
        method: 'DELETE',
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (delRes.ok) return true;
    }

    // Soft-delete fallback
    const patchRes = await fetch(`${supaUrl}/rest/v1/registrations?${queryParam}`, {
      method: 'PATCH',
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        BRANCH: 'DELETED',
        'FULL NAME': '[DELETED]',
        updated_at: new Date().toISOString(),
      }),
    });
    return patchRes.ok;
  } catch (err) {
    return false;
  }
}

async function clearRegistrationsInSupabaseServer() {
  try {
    const { supaUrl, supaKey, hasServiceRole } = getSupabaseServerConfig();
    if (!supaUrl || !supaKey) return false;
    if (hasServiceRole) {
      const delRes = await fetch(`${supaUrl}/rest/v1/registrations?id=neq.00000000-0000-0000-0000-000000000000`, {
        method: 'DELETE',
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (delRes.ok) return true;
    }
    const patchRes = await fetch(`${supaUrl}/rest/v1/registrations?or=(BRANCH.is.null,BRANCH.neq.DELETED)`, {
      method: 'PATCH',
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        BRANCH: 'DELETED',
        'FULL NAME': '[DELETED]',
        updated_at: new Date().toISOString(),
      }),
    });
    return patchRes.ok;
  } catch (err) {
    return false;
  }
}

const serverMissingSupaColumns = new Set();

function extractServerMissingCol(errText = '') {
  const m1 = errText.match(/Could not find the '([^']+)' column/);
  if (m1 && m1[1]) return m1[1];
  const m2 = errText.match(/column\s+(?:[^.]+\.)?"?([^\s"]+)"?\s+does not exist/i);
  if (m2 && m2[1]) return m2[1];
  return null;
}

async function sendSupabaseWithFallback(url, method, headers, rawPayload, isArray = false) {
  const payload = {};
  for (const [k, v] of Object.entries(rawPayload)) {
    if (!serverMissingSupaColumns.has(k)) payload[k] = v;
  }
  const maxAttempts = Object.keys(payload).length + 3;
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(url, {
      method,
      headers,
      body: JSON.stringify(isArray ? [payload] : payload),
    });
    if (res.ok) return { ok: true, status: res.status };
    const errText = await res.text();
    const missingCol = extractServerMissingCol(errText);
    if (missingCol && missingCol in payload) {
      serverMissingSupaColumns.add(missingCol);
      delete payload[missingCol];
      continue;
    }
    return { ok: false, status: res.status, errText };
  }
  return { ok: false, status: 400, errText: 'Exhausted schema fallback attempts' };
}

async function syncToSupabaseDirect(record) {
  try {
    const { supaUrl, supaKey } = getSupabaseServerConfig();
    if (!supaUrl || !supaKey || !record) return false;

    const cleanRoll = sanitizeServerText(record.rollNo || '', 20).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!cleanRoll) return false;

    const isSenior = Boolean(record.isSenior);
    const food = record.diet === 'Non-Veg' || record.food === 'Non-Veg' ? 'Non-Veg' : 'Veg';
    const rawStatus = sanitizeServerText(record.status || 'VERIFIED', 20).toUpperCase();
    const status = ['VERIFIED', 'PENDING', 'REJECTED'].includes(rawStatus) ? rawStatus : 'VERIFIED';

    const row = {
      'FULL NAME': sanitizeServerText(record.fullName || 'VIP Attendee', 80) || 'VIP Attendee',
      'REGISTRATION': cleanRoll,
      'MOBILE NO.': sanitizeServerText(record.phone || '', 15).replace(/[^0-9]/g, '').slice(0, 10) || null,
      'UTR NO.': sanitizeServerText(record.utrNumber || '', 30).replace(/[^a-zA-Z0-9]/g, '') || null,
      'BRANCH': sanitizeServerText(record.branch || 'Biotechnology', 50) || 'Biotechnology',
      'BATCH': sanitizeServerText(record.batch || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"), 50),
      'is_senior': isSenior,
      'ticket_price': Number(record.ticketPrice) || (isSenior ? 600 : 399),
      // Optional extended columns (auto-stripped if not migrated on Supabase yet)
      'STUDENT NAME': sanitizeServerText(record.fullName || 'VIP Attendee', 80) || 'VIP Attendee',
      'ROLL NO': cleanRoll,
      'TICKET ID': sanitizeServerText(record.ticketId || '', 30) || null,
      'STATUS': status,
      status,
      'FOOD': food,
      food,
      senior_quote: sanitizeServerText(record.seniorQuote || '', 300) || null,
      attendance_marked: Boolean(record.checkedIn),
      attendance_marked_at: record.checkedInAt || null,
    };
    const safeScreenshot = sanitizeServerImage(record.screenshot);
    if (safeScreenshot) {
      row['SCREENSHOT'] = safeScreenshot;
      row['PHOTO'] = safeScreenshot;
    }

    // Check existing active registration by roll number (including NULL BRANCH)
    const checkRes = await fetch(`${supaUrl}/rest/v1/registrations?REGISTRATION=eq.${encodeURIComponent(cleanRoll)}&or=(BRANCH.is.null,BRANCH.neq.DELETED)&select=id,SCREENSHOT&order=created_at.desc&limit=1`, {
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
      },
    });

    if (checkRes.ok) {
      const existing = await checkRes.json();
      if (Array.isArray(existing) && existing.length > 0) {
        const targetId = existing[0].id;
        // Preserve existing HTTPS Storage URL instead of overwriting with raw base64
        const existingPhoto = existing[0].SCREENSHOT;
        if (existingPhoto && existingPhoto.startsWith('https://') && row['SCREENSHOT'] && row['SCREENSHOT'].startsWith('data:')) {
          row['SCREENSHOT'] = existingPhoto;
          row['PHOTO'] = existingPhoto;
        }
        const patchResult = await sendSupabaseWithFallback(
          `${supaUrl}/rest/v1/registrations?id=eq.${encodeURIComponent(targetId)}`,
          'PATCH',
          {
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          { ...row, updated_at: new Date().toISOString() },
          false
        );
        if (patchResult.ok) {
          console.log(`[ELIXORA Server] Successfully synced registration update to Supabase: ${cleanRoll}`);
          return true;
        } else {
          console.warn(`[ELIXORA Server] Supabase PATCH notice (${patchResult.status}):`, patchResult.errText);
          return false;
        }
      }
    }

    // Insert new registration
    const insertResult = await sendSupabaseWithFallback(
      `${supaUrl}/rest/v1/registrations`,
      'POST',
      {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      row,
      true
    );

    if (insertResult.ok) {
      console.log(`[ELIXORA Server] Successfully synced new registration to Supabase: ${cleanRoll}`);
      return true;
    } else {
      console.warn(`[ELIXORA Server] Supabase cloud sync notice (${insertResult.status}):`, insertResult.errText);
    }
  } catch (err) {
    console.warn('[ELIXORA Server] Supabase cloud sync notice:', err.message);
  }
  return false;
}

router.post('/registrations', registrationSubmitLimiter, async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || !payload.fullName || !payload.rollNo || !payload.utrNumber) {
      return res.status(400).json({
        success: false,
        error: 'Missing required registration fields (fullName, rollNo, and utrNumber are mandatory)',
      });
    }

    const isCallerAdmin = isRequestAdminAuthorized(req);

    // Strict Input Sanitation
    const cleanFullName = sanitizeServerText(payload.fullName, 80);
    const cleanRollNo = sanitizeServerText(payload.rollNo, 20).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cleanUtr = sanitizeServerText(payload.utrNumber, 30).replace(/[^a-zA-Z0-9]/g, '');
    const cleanPhone = sanitizeServerText(payload.phone || '', 15).replace(/[^0-9]/g, '').slice(0, 10);

    if (cleanFullName.length < 2) {
      return res.status(400).json({ success: false, error: 'Invalid student name provided' });
    }
    if (cleanRollNo.length < 4) {
      return res.status(400).json({ success: false, error: 'Invalid registration/roll number provided' });
    }
    if (cleanUtr.length < 6) {
      return res.status(400).json({ success: false, error: 'Invalid UPI Transaction / UTR reference number' });
    }

    // Security: Prevent forged Senior VIP passes & enforce canonical pricing for non-admin requests
    let requestedSenior = Boolean(payload.isSenior);
    if (requestedSenior && !isCallerAdmin && !SENIOR_ROSTER[cleanRollNo]) {
      return res.status(403).json({
        success: false,
        error: 'Access Denied: Senior VIP passes require an authorized senior registration number.',
      });
    }
    const canonicalPrice = requestedSenior ? 600 : 399;
    const enforcedPrice = isCallerAdmin && Number(payload.ticketPrice) > 0 ? Number(payload.ticketPrice) : canonicalPrice;

    // Security: Prevent overwriting another attendee's existing registration by roll number (non-admin)
    if (!isCallerAdmin) {
      const existingList = getRegistrations();
      const existingByRoll = existingList.find((r) => (r.rollNo || '').trim().toUpperCase() === cleanRollNo);
      if (existingByRoll) {
        return res.status(409).json({
          success: false,
          error: 'A pass has already been registered for this Roll / Registration Number.',
        });
      }
    }

    // Security: Enforce UTR replay protection against Supabase cloud if client didn't just upload
    const skipSupabaseSync = Boolean(payload.skipSupabaseSync);
    if (!skipSupabaseSync) {
      const utrAvailable = await checkUtrInSupabaseServer(cleanUtr, cleanRollNo);
      if (!utrAvailable) {
        return res.status(409).json({
          success: false,
          error: 'This UPI Transaction / UTR number has already been registered with another student.',
        });
      }
    }

    const safeScreenshot = sanitizeServerImage(payload.screenshot);
    const cleanDiet = payload.diet === 'Non-Veg' || payload.food === 'Non-Veg' ? 'Non-Veg' : 'Veg';
    const rawAdminStatus = sanitizeServerText(payload.status || 'VERIFIED', 20).toUpperCase();
    const safeStatus = isCallerAdmin && ['VERIFIED', 'PENDING', 'REJECTED'].includes(rawAdminStatus) ? rawAdminStatus : 'VERIFIED';

    // Strict field whitelist (prevents mass assignment of checkedIn, tier, role, ticketId, etc.)
    const sanitizedPayload = {
      fullName: cleanFullName,
      rollNo: cleanRollNo,
      utrNumber: cleanUtr,
      phone: cleanPhone,
      email: sanitizeServerText(payload.email || '', 100),
      branch: sanitizeServerText(payload.branch || 'Biotechnology', 50) || 'Biotechnology',
      batch: sanitizeServerText(payload.batch || (requestedSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"), 50),
      diet: cleanDiet,
      food: cleanDiet,
      isSenior: requestedSenior,
      ticketPrice: enforcedPrice,
      status: safeStatus,
      screenshot: safeScreenshot,
      seniorQuote: payload.seniorQuote ? sanitizeServerText(payload.seniorQuote, 300) : '',
      ...(isCallerAdmin && payload.ticketId ? { ticketId: sanitizeServerText(payload.ticketId, 30) } : {}),
      ...(isCallerAdmin && typeof payload.checkedIn === 'boolean' ? { checkedIn: payload.checkedIn } : {}),
      ...(isCallerAdmin && payload.checkedInAt ? { checkedInAt: sanitizeServerText(payload.checkedInAt, 60) } : {}),
    };

    const savedRecord = addRegistration(sanitizedPayload, { allowOverwrite: isCallerAdmin });
    // Real-time server-side synchronization to Supabase Cloud (only if client didn't already confirm sync)
    if (!skipSupabaseSync) {
      syncToSupabaseDirect(savedRecord).catch((supaErr) => {
        console.warn('[ELIXORA Server] Background Supabase sync notice:', supaErr.message);
      });
    }
    console.log(`[ELIXORA API] Saved registration securely [${savedRecord.isSenior ? 'SENIOR' : 'FRESHER'}]`);

    res.status(201).json({
      success: true,
      message: 'Registration successfully saved in real time',
      data: savedRecord,
    });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    if (statusCode !== 500) {
      return res.status(statusCode).json({ success: false, error: err.message });
    }
    console.error('[ELIXORA API] Error saving registration:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

const ALLOWED_ADMIN_UPDATE_FIELDS = new Set([
  'fullName', 'rollNo', 'phone', 'email', 'diet', 'food', 'utrNumber',
  'branch', 'batch', 'role', 'tier', 'entryGate', 'tableZone',
  'isSenior', 'ticketPrice', 'status', 'rejectionReason', 'reviewedAt',
  'checkedIn', 'checkedInAt', 'checkedInGate', 'seniorQuote', 'screenshot',
]);

/**
 * Update registration (status, check-in, etc. - Protected: Admin Only)
 */
router.put('/registrations/:ticketId', requireAdminAuth, (req, res) => {
  try {
    const { ticketId } = req.params;
    const rawBody = req.body || {};
    const { skipSupabaseSync } = rawBody;

    // Whitelist & sanitize mutable fields to prevent prototype pollution, XSS, or arbitrary field injection
    const safeUpdates = {};
    for (const key of Object.keys(rawBody)) {
      if (!ALLOWED_ADMIN_UPDATE_FIELDS.has(key)) continue;
      const val = rawBody[key];
      if (key === 'screenshot') {
        safeUpdates.screenshot = sanitizeServerImage(val);
      } else if (key === 'status') {
        const s = sanitizeServerText(val, 20).toUpperCase();
        if (['VERIFIED', 'PENDING', 'REJECTED'].includes(s)) safeUpdates.status = s;
      } else if (key === 'diet' || key === 'food') {
        const f = val === 'Non-Veg' ? 'Non-Veg' : 'Veg';
        safeUpdates.diet = f;
        safeUpdates.food = f;
      } else if (key === 'isSenior' || key === 'checkedIn') {
        safeUpdates[key] = Boolean(val);
      } else if (key === 'ticketPrice') {
        const price = Number(val);
        if (Number.isFinite(price) && price >= 0 && price <= 100000) safeUpdates.ticketPrice = price;
      } else if (key === 'rollNo') {
        safeUpdates.rollNo = sanitizeServerText(val, 20).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      } else if (key === 'utrNumber') {
        safeUpdates.utrNumber = sanitizeServerText(val, 40).replace(/[^a-zA-Z0-9]/g, '');
      } else if (key === 'phone') {
        safeUpdates.phone = sanitizeServerText(val, 15).replace(/[^0-9+]/g, '');
      } else if (val === null) {
        safeUpdates[key] = null;
      } else {
        safeUpdates[key] = sanitizeServerText(val, key === 'seniorQuote' || key === 'rejectionReason' ? 300 : 100);
      }
    }

    const updated = updateRegistration(ticketId, safeUpdates);
    if (updated && !skipSupabaseSync) {
      syncToSupabaseDirect(updated).catch(() => {});
    }

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Registration not found' });
    }

    res.json({
      success: true,
      message: 'Registration updated in real time',
      data: updated,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Delete all registrations (Protected: Admin Only)
 */
router.delete('/registrations', requireAdminAuth, async (req, res) => {
  try {
    saveRegistrations([]);
    await clearRegistrationsInSupabaseServer();
    res.json({ success: true, message: 'All registrations cleared in real time' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Delete registration in real time from local DB and Supabase (Protected: Admin Only)
 */
router.delete('/registrations/:ticketId', requireAdminAuth, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const existingList = getRegistrations();
    const cleanId = (ticketId || '').trim().toUpperCase();
    const existingRecord = existingList.find(
      (r) => r.ticketId === ticketId || (r.rollNo || '').trim().toUpperCase() === cleanId || r.id === ticketId
    ) || null;

    const ok = deleteRegistration(ticketId);
    const supaOk = await deleteRegistrationInSupabaseServer(ticketId, existingRecord);

    if (!ok && !supaOk) {
      return res.status(404).json({ success: false, error: 'Registration not found' });
    }
    res.json({
      success: true,
      message: 'Registration deleted in real time from backend and Supabase',
      ticketId,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Live Stats & Analytics (Financial & internal metrics masked unless Admin authenticated)
 */
router.get('/stats', (req, res) => {
  try {
    const stats = getStats();
    if (isRequestAdminAuthorized(req)) {
      return res.json({ success: true, data: stats });
    }
    res.json({
      success: true,
      data: {
        total: stats.total,
        seniors: stats.seniors,
        freshers: stats.freshers,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Real-Time Server-Sent Events (SSE) Stream (Protected: Admin Only to prevent PII leakage)
 */
router.get('/events', requireAdminAuth, (req, res) => {
  const origin = req.headers.origin;
  const headers = {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Vary'] = 'Origin';
  }
  res.writeHead(200, headers);

  addSSEClient(res);

  // Send initial ping
  res.write(`event: init\ndata: ${JSON.stringify({ message: 'Connected to ELIXORA live event stream' })}\n\n`);

  req.on('close', () => {
    removeSSEClient(res);
  });
});

/**
 * Serve receipt images safely (Protected: Admin Only)
 */
router.get('/receipts/:fileName', requireAdminAuth, (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ''));
  if (!/^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(safeName)) {
    return res.status(400).json({ success: false, error: 'Invalid receipt filename' });
  }
  const resolvedReceiptsDir = path.resolve(RECEIPTS_DIR);
  const filePath = path.resolve(resolvedReceiptsDir, safeName);
  if (!filePath.startsWith(resolvedReceiptsDir + path.sep)) {
    return res.status(403).json({ success: false, error: 'Forbidden path' });
  }

  try {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.sendFile(filePath);
    }
  } catch (e) {}
  return res.status(404).json({ success: false, error: 'Receipt image not found' });
});

/**
 * CSV Manifest Export (Protected: Admin Only with Formula Injection Prevention)
 */
function sanitizeCsvCell(val) {
  if (val === null || val === undefined) return '""';
  const str = String(val);
  // Security: Prepend single quote if cell begins (even after leading whitespace) with =, +, -, @, tab, or CR
  const safeStr = /^\s*[=\+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safeStr.replace(/"/g, '""')}"`;
}

router.get('/export/csv', requireAdminAuth, (req, res) => {
  try {
    const list = getRegistrations();
    const headers = [
      'Payment Time / Date',
      'Name of the Student',
      'Registration / Roll Number',
      'Pass Category',
      'Amount Paid (INR)',
      'Phone Number',
      'Refreshment Preference',
      'UPI UTR / Transaction ID',
      'Ticket ID',
      'Verification Status',
      'Gate Check-In Status',
      'Gate Check-In Time',
      'Senior Quote / Advice',
    ];

    const rows = list.map((item) => [
      sanitizeCsvCell(item.issuedAt || item.createdAt || 'N/A'),
      sanitizeCsvCell(item.fullName || ''),
      sanitizeCsvCell(item.rollNo || ''),
      sanitizeCsvCell(item.isSenior ? 'Senior VIP' : 'VIP Fresher'),
      item.ticketPrice || (item.isSenior ? 600 : 399),
      sanitizeCsvCell(item.phone || ''),
      sanitizeCsvCell(item.diet || 'Veg'),
      sanitizeCsvCell(item.utrNumber || ''),
      sanitizeCsvCell(item.ticketId || ''),
      sanitizeCsvCell(item.status || 'VERIFIED'),
      sanitizeCsvCell(item.checkedIn ? 'YES' : 'NO'),
      sanitizeCsvCell(item.checkedInAt || 'N/A'),
      sanitizeCsvCell(item.seniorQuote || ''),
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ELIXORA_2.0_Attendees_${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
