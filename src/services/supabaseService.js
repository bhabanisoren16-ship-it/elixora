import { supabase, supabaseAdmin, isSupabaseConfigured } from '../lib/supabase.js';

// Session cache of column names confirmed missing or present on public.registrations
// Prevents repeated HTTP 400 / PGRST204 / 42703 round-trips when optional schema columns haven't been migrated yet.
const knownMissingColumns = new Set();
let knownExistingColumns = null;
let knownAnonSelectBlocked = false;

function isClientAdminSession() {
  if (typeof window === 'undefined') return false;
  try {
    const auth =
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('elixora_admin_auth_v3')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('elixora_admin_auth_v3'));
    const token =
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('elixora_admin_token')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('elixora_admin_token'));
    if (auth !== 'AUTHORIZED_ADMIN' || !token) return false;

    const isRemembered =
      typeof localStorage !== 'undefined' && localStorage.getItem('elixora_admin_auth_v3') === 'AUTHORIZED_ADMIN';
    const loginAt = Number(
      (isRemembered
        ? (typeof localStorage !== 'undefined' && localStorage.getItem('elixora_admin_login_at'))
        : (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('elixora_admin_login_at'))) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('elixora_admin_login_at')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('elixora_admin_login_at')) ||
      0
    );
    const maxAgeMs = isRemembered ? 24 * 60 * 60 * 1000 : 4 * 60 * 60 * 1000;
    if (!loginAt || Date.now() - loginAt > maxAgeMs) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('elixora_admin_auth_v3');
        sessionStorage.removeItem('elixora_admin_token');
        sessionStorage.removeItem('elixora_admin_login_at');
      }
      if (isRemembered && typeof localStorage !== 'undefined') {
        localStorage.removeItem('elixora_admin_auth_v3');
        localStorage.removeItem('elixora_admin_token');
        localStorage.removeItem('elixora_admin_login_at');
      }
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function sanitizePlainText(val, maxLen = 200) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeImageSource(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  // Allow HTTPS URLs or local backend receipt path
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  if (/^\/api\/receipts\/[a-zA-Z0-9._-]+$/.test(trimmed)) return trimmed;
  // Allow ONLY raster image data URLs (strictly block SVG/HTML/JS XSS data URLs)
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function generateSecureId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

async function verifyImageMagicBytes(blob) {
  try {
    if (!blob || blob.size < 12) return false;
    const headerBuf = await blob.slice(0, 12).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    // JPEG: FF D8 FF
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    // WEBP: RIFF....WEBP
    const isWebp =
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;

    return isJpeg || isPng || isWebp;
  } catch (e) {
    return false;
  }
}

function recordExistingColumnsFromRow(row) {
  if (row && typeof row === 'object') {
    const keys = Object.keys(row);
    if (keys.length > 0) {
      knownExistingColumns = new Set(keys);
      for (const k of keys) {
        knownMissingColumns.delete(k);
      }
    }
  }
}

export function hasSupabaseColumn(colName) {
  if (knownExistingColumns) {
    return knownExistingColumns.has(colName);
  }
  return !knownMissingColumns.has(colName);
}

function extractMissingColumnFromError(err) {
  const msg = err?.message || '';
  const pgrstMatch = msg.match(/Could not find the '([^']+)' column/);
  if (pgrstMatch && pgrstMatch[1]) return pgrstMatch[1];

  const pgQuotedMatch = msg.match(/column\s+[^.]+\."([^"]+)"\s+does not exist/i);
  if (pgQuotedMatch && pgQuotedMatch[1]) return pgQuotedMatch[1];

  const pgUnquotedMatch = msg.match(/column\s+(?:[^.]+\.)?([^\s"]+)\s+does not exist/i);
  if (pgUnquotedMatch && pgUnquotedMatch[1]) return pgUnquotedMatch[1];

  return null;
}

function filterPayloadForSchema(payload) {
  const clean = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (knownMissingColumns.has(k)) continue;
    if (knownExistingColumns && !knownExistingColumns.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

/**
 * Convert base64 data URL to Blob for binary storage upload
 */
function dataURItoBlob(dataURI) {
  try {
    const parts = dataURI.split(',');
    if (parts.length < 2) return null;
    const byteString = atob(parts[1]);
    const mimeMatch = parts[0].match(/:([^;]+);/);
    const mimeString = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    return new Blob([ab], { type: mimeString });
  } catch (err) {
    console.error('[ELIXORA Supabase] Error converting dataURI to Blob:', err);
    return null;
  }
}

/**
 * Maps database schema row to frontend camelCase registration object (with XSS sanitization)
 */
export function mapRowToRegistration(row) {
  if (!row) return null;
  // Ignore deleted registrations
  if (
    row['BRANCH'] === 'DELETED' ||
    (row['FULL NAME'] && String(row['FULL NAME']).includes('[DELETED]')) ||
    (row['STUDENT NAME'] && String(row['STUDENT NAME']).includes('[DELETED]'))
  ) {
    return null;
  }

  const roll = sanitizePlainText(
    row['ROLL NO'] ||
    row.roll_no ||
    row['REGISTRATION'] ||
    row.registration ||
    '',
    20
  ).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  const fullName = sanitizePlainText(
    row['STUDENT NAME'] ||
    row.student_name ||
    row['FULL NAME'] ||
    row.full_name ||
    '',
    80
  );

  // Ignore empty ghost entries
  if (!roll && !fullName) {
    return null;
  }

  const isSenior = Boolean(
    row.is_senior ||
    (row['CATEGORY'] && String(row['CATEGORY']).toUpperCase().includes('SENIOR')) ||
    (row.category && String(row.category).toUpperCase().includes('SENIOR')) ||
    (row['BATCH'] && String(row['BATCH']).toLowerCase().includes('senior'))
  );

  const category = sanitizePlainText(
    row['CATEGORY'] ||
    row.category ||
    (isSenior ? 'SENIOR VIP' : 'FRESHER'),
    30
  );

  const ticketId = sanitizePlainText(
    row['TICKET ID'] ||
    row.ticket_id ||
    `ELX-${isSenior ? 'SR' : '26'}-${roll ? roll.slice(-4) : (row.id ? String(row.id).slice(0, 4).toUpperCase() : 'PASS')}`,
    30
  );

  const photo = sanitizeImageSource(
    row['PHOTO'] ||
    row.photo ||
    row['SCREENSHOT'] ||
    row.screenshot ||
    row.screenshot_url ||
    null
  );

  const hasStatusCol = 'STATUS' in row || 'status' in row;
  const rawStatus = sanitizePlainText(row['STATUS'] || row.status || 'VERIFIED', 20).toUpperCase();
  const status = ['VERIFIED', 'PENDING', 'REJECTED'].includes(rawStatus) ? rawStatus : 'VERIFIED';

  const regDate =
    sanitizePlainText(row['REGISTRATION DATE'] || row['DATE'] || row.registration_date || '', 40) ||
    (row.created_at
      ? new Date(row.created_at).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : null);

  const regTime =
    sanitizePlainText(row['REGISTRATION TIME'] || row['TIME'] || row.registration_time || '', 30) ||
    (row.created_at
      ? new Date(row.created_at).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : null);

  const regDateTime =
    sanitizePlainText(row['REGISTRATION DATE & TIME'] || '', 60) ||
    (regDate && regTime ? `${regDate}, ${regTime}` : null);

  const hasFoodCol = 'FOOD' in row || 'food' in row || 'DIET' in row || 'diet' in row;
  const rawFood = sanitizePlainText(row['FOOD'] || row.food || row['DIET'] || row.diet || 'Veg', 20);
  const food = rawFood === 'Non-Veg' ? 'Non-Veg' : 'Veg';

  const hasAttendanceCol = 'attendance_marked' in row || 'checked_in' in row;
  const checkedIn = Boolean(row.attendance_marked || row.checked_in);

  return {
    id: row.id,
    _id: row.id || (roll ? `reg_roll_${roll}` : `reg_${ticketId || Date.now()}`),
    ticketId,
    _hasRemoteTicketId: Boolean(row['TICKET ID'] || row.ticket_id),
    fullName,
    rollNo: roll,
    category,
    food,
    diet: food,
    _hasRemoteFood: hasFoodCol,
    phone: sanitizePlainText(row['MOBILE NO.'] || row.phone || '', 15).replace(/[^0-9+]/g, ''),
    utrNumber: sanitizePlainText(row['UTR NO.'] || row.utr_number || '', 40).replace(/[^a-zA-Z0-9_-]/g, ''),
    branch: sanitizePlainText(row['BRANCH'] || row.branch || 'Biotechnology', 50),
    batch: sanitizePlainText(row['BATCH'] || row.batch || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"), 50),
    role: isSenior ? 'Senior VIP Pass' : 'VIP Fresher Access',
    seniorQuote: sanitizePlainText(row.senior_quote || '', 300),
    _hasRemoteQuote: 'senior_quote' in row,
    isSenior,
    ticketPrice: Number(row.ticket_price) || (isSenior ? 600 : 399),
    screenshot: photo,
    screenshotUrl: photo,
    photo,
    status,
    _hasRemoteStatus: hasStatusCol,
    registrationDate: regDate,
    registrationTime: regTime,
    registrationDateTime: regDateTime,
    checkedIn,
    checkedInAt: row.attendance_marked_at || row.checked_in_at || null,
    _hasRemoteAttendance: hasAttendanceCol,
    attendanceMarked: checkedIn,
    attendanceMarkedAt: row.attendance_marked_at || row.checked_in_at || null,
    issuedAt: regDateTime || (row.created_at ? new Date(row.created_at).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) : new Date().toLocaleDateString('en-IN')),
    createdAt: row.registered_at || row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || null,
  };
}

/**
 * Maps frontend registration object to the Supabase table column schema with strict sanitization & price integrity
 */
export function mapRegistrationToRow(reg, screenshotUrl = null, options = {}) {
  const isAdmin = Boolean(options.isAdmin);
  const cleanRoll = sanitizePlainText(
    reg.rollNo ||
    reg['ROLL NO'] ||
    reg.roll_no ||
    reg.REGISTRATION ||
    '',
    20
  ).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  const utr = sanitizePlainText(
    reg.utrNumber ||
    reg['UTR NO.'] ||
    reg.utr_number ||
    '',
    30
  ).replace(/[^a-zA-Z0-9]/g, '');

  const fullName = sanitizePlainText(
    reg.fullName ||
    reg['STUDENT NAME'] ||
    reg.student_name ||
    reg['FULL NAME'] ||
    'VIP Attendee',
    80
  ) || 'VIP Attendee';

  const isSenior = Boolean(reg.isSenior);
  const canonicalPrice = isSenior ? 600 : 399;
  const ticketPrice = isAdmin && Number(reg.ticketPrice) > 0 ? Number(reg.ticketPrice) : canonicalPrice;

  const category = sanitizePlainText(reg.category || reg['CATEGORY'] || (isSenior ? 'SENIOR VIP' : 'FRESHER'), 30);
  const ticketId = sanitizePlainText(
    reg.ticketId || reg['TICKET ID'] || reg.ticket_id || `ELX-${isSenior ? 'SR' : '26'}-${cleanRoll ? cleanRoll.slice(-4) : 'PASS'}`,
    30
  );
  const photo = sanitizeImageSource(screenshotUrl || reg.photo || reg['PHOTO'] || reg.screenshot || reg['SCREENSHOT'] || reg.screenshotUrl || null);
  const rawStatus = sanitizePlainText(reg.status || reg['STATUS'] || 'VERIFIED', 20).toUpperCase();
  const status = isAdmin && ['VERIFIED', 'PENDING', 'REJECTED'].includes(rawStatus) ? rawStatus : 'VERIFIED';
  const food = (reg.food || reg.diet || reg['FOOD'] || reg['DIET']) === 'Non-Veg' ? 'Non-Veg' : 'Veg';
  const cleanPhone = sanitizePlainText(reg.phone || reg['MOBILE NO.'] || '', 15).replace(/[^0-9]/g, '').slice(0, 10) || null;
  const cleanBranch = sanitizePlainText(reg.branch || reg['BRANCH'] || 'Biotechnology', 50) || 'Biotechnology';
  const cleanBatch = sanitizePlainText(reg.batch || reg['BATCH'] || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"), 50);
  const cleanQuote = sanitizePlainText(reg.seniorQuote || '', 300) || null;

  const now = new Date();
  const regDate =
    sanitizePlainText(reg.registrationDate || '', 40) ||
    now.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  const regTime =
    sanitizePlainText(reg.registrationTime || '', 30) ||
    now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  const regDateTime = sanitizePlainText(reg.issuedAt || '', 60) || `${regDate}, ${regTime}`;

  return {
    // Extended schema columns (automatically stripped if not present on remote table)
    'STUDENT NAME': fullName,
    'ROLL NO': cleanRoll || ('REG_' + Date.now()),
    'CATEGORY': category,
    'TICKET ID': ticketId,
    'PHOTO': photo,
    'STATUS': status,
    'FOOD': food,
    'DIET': food,
    food,
    diet: food,

    // Time & Date of Registration Options
    'REGISTRATION DATE': regDate,
    'REGISTRATION TIME': regTime,
    'REGISTRATION DATE & TIME': regDateTime,
    'DATE': regDate,
    'TIME': regTime,
    registration_date: now.toISOString().split('T')[0],
    registration_time: regTime,
    registered_at: reg.createdAt || now.toISOString(),
    senior_quote: cleanQuote,
    attendance_marked: Boolean(reg.checkedIn || reg.attendanceMarked),
    attendance_marked_at: reg.checkedInAt || reg.attendanceMarkedAt || null,

    // Core base schema columns (guaranteed present)
    'FULL NAME': fullName,
    'REGISTRATION': cleanRoll || ('REG_' + Date.now()),
    'MOBILE NO.': cleanPhone,
    'UTR NO.': utr || ('UTR_MANUAL_' + (ticketId || Date.now())),
    'BRANCH': cleanBranch === 'DELETED' && !isAdmin ? 'Biotechnology' : cleanBranch,
    'BATCH': cleanBatch,
    is_senior: isSenior,
    ticket_price: ticketPrice,
    'SCREENSHOT': photo,
  };
}

/**
 * Dynamic Adaptive Mutation Helper:
 * Filters out columns cached as missing and safely handles PGRST204 / 42703 schema mismatches
 * without ever stopping prematurely before stripping all unknown columns.
 */
async function executeWithSchemaFallback(rawPayload, queryFn) {
  let currentPayload = filterPayloadForSchema(rawPayload);
  const maxAttempts = Object.keys(currentPayload).length + 5;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const { data, error } = await queryFn(currentPayload);
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row) recordExistingColumnsFromRow(row);
      return row || null;
    } catch (err) {
      const missingCol = extractMissingColumnFromError(err);
      if (missingCol) {
        knownMissingColumns.add(missingCol);
        if (knownExistingColumns) knownExistingColumns.delete(missingCol);
        if (missingCol in currentPayload) {
          delete currentPayload[missingCol];
          continue;
        }
      }
      throw err;
    }
  }
  return null;
}

/**
 * Upload payment screenshot receipt to Supabase Storage with Magic-Byte verification & unguessable UUID path
 */
export async function uploadReceipt(fileOrDataUrl, ticketOrRoll) {
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin) || !fileOrDataUrl) {
    return typeof fileOrDataUrl === 'string' ? sanitizeImageSource(fileOrDataUrl) : null;
  }

  // Already a validated remote HTTPS URL -> skip re-upload
  if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('https://')) {
    return sanitizeImageSource(fileOrDataUrl);
  }

  const client = supabaseAdmin || supabase;
  try {
    let blob = null;
    let contentType = 'image/jpeg';
    let ext = 'jpg';

    if (fileOrDataUrl instanceof File || fileOrDataUrl instanceof Blob) {
      blob = fileOrDataUrl;
      contentType = (fileOrDataUrl.type || 'image/jpeg').toLowerCase();
      ext = fileOrDataUrl.name ? fileOrDataUrl.name.split('.').pop().toLowerCase() : 'jpg';
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const safeDataUrl = sanitizeImageSource(fileOrDataUrl);
      if (!safeDataUrl) {
        console.warn('[ELIXORA Security] Blocked unsupported/unsafe receipt image data URI.');
        return null;
      }
      blob = dataURItoBlob(safeDataUrl);
      const mimeMatch = safeDataUrl.match(/^data:([^;]+);/);
      if (mimeMatch && mimeMatch[1]) {
        contentType = mimeMatch[1].toLowerCase();
        ext = (contentType.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      }
    }

    if (!blob) {
      return null;
    }

    // Normalize MIME & extension to match Supabase Storage bucket policy
    if (contentType === 'image/jpg') contentType = 'image/jpeg';
    if (ext === 'jpeg') ext = 'jpg';
    if (!['jpg', 'png', 'webp'].includes(ext)) {
      ext = 'jpg';
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
      console.warn('[ELIXORA Security] Rejected invalid receipt MIME type:', contentType);
      return null;
    }

    // Security: Verify actual binary magic bytes (blocks spoofed HTML/JS/SVG files renamed to .jpg)
    const validBinaryHeader = await verifyImageMagicBytes(blob);
    if (!validBinaryHeader) {
      console.warn('[ELIXORA Security] Rejected receipt upload with invalid image binary signature.');
      return null;
    }

    // Enforce bucket 5MB limit cleanly before network call
    if (blob.size > 5 * 1024 * 1024) {
      console.warn('[ELIXORA Supabase] Receipt image exceeds 5MB Storage bucket limit.');
      return typeof fileOrDataUrl === 'string' ? sanitizeImageSource(fileOrDataUrl) : null;
    }

    // Cryptographically random non-enumerable filename + upsert: false (prevents overwriting existing receipts)
    const safePrefix = String(ticketOrRoll || 'pass').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20);
    const fileName = `${safePrefix}_${generateSecureId()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from('receipts')
      .upload(fileName, blob, {
        contentType,
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) {
      console.warn('[ELIXORA Supabase] Storage notice:', uploadError.message);
      return typeof fileOrDataUrl === 'string' ? sanitizeImageSource(fileOrDataUrl) : null;
    }

    const { data: urlData } = client.storage
      .from('receipts')
      .getPublicUrl(fileName);

    return sanitizeImageSource(urlData?.publicUrl) || (typeof fileOrDataUrl === 'string' ? sanitizeImageSource(fileOrDataUrl) : null);
  } catch (err) {
    console.error('[ELIXORA Supabase] Error during receipt upload:', err);
    return typeof fileOrDataUrl === 'string' ? sanitizeImageSource(fileOrDataUrl) : null;
  }
}

/**
 * Safely locate an active Supabase registration row ID by UUID or Roll No (without crashing on duplicates or missing columns)
 */
async function findActiveRowId(client, identifier) {
  if (!identifier) return null;
  const strId = String(identifier).trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(strId);
  if (isUuid) return strId;

  const cleanRoll = strId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleanRoll) return null;

  if (knownAnonSelectBlocked) return null;

  const { data: byReg, error: regErr } = await client
    .from('registrations')
    .select('id')
    .eq('REGISTRATION', cleanRoll)
    .or('BRANCH.is.null,BRANCH.neq.DELETED')
    .order('created_at', { ascending: false })
    .limit(1);

  if (regErr) {
    if (regErr.code === '42501') {
      knownAnonSelectBlocked = true;
      return null;
    }
  } else if (byReg && byReg.length > 0) {
    return byReg[0].id;
  }

  if (hasSupabaseColumn('TICKET ID')) {
    const { data: byTicket, error } = await client
      .from('registrations')
      .select('id')
      .eq('TICKET ID', strId)
      .or('BRANCH.is.null,BRANCH.neq.DELETED')
      .order('created_at', { ascending: false })
      .limit(1);

    if (error && extractMissingColumnFromError(error)) {
      knownMissingColumns.add(extractMissingColumnFromError(error));
    } else if (byTicket && byTicket.length > 0) {
      return byTicket[0].id;
    }
  }

  return null;
}

/**
 * Check if UTR is available without exposing any student PII (uses RPC or backend endpoint if anon SELECT is disabled)
 */
export async function checkUtrAvailability(utrNumber, rollNo = '') {
  const cleanUtr = sanitizePlainText(utrNumber || '', 30).replace(/[^a-zA-Z0-9]/g, '');
  const cleanRoll = sanitizePlainText(rollNo || '', 20).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleanUtr || cleanUtr.length < 6) return true;

  try {
    // 1. Try secure backend check endpoint first (with 3.5s timeout so offline never hangs)
    if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
      try {
        const res = await fetch('/api/registrations/check-utr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ utrNumber: cleanUtr, rollNo: cleanRoll }),
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (res.ok) {
          const json = await res.json();
          if (typeof json.available === 'boolean') return json.available;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  } catch (e) {}

  if (!isSupabaseConfigured() || !supabase) return true;
  try {
    // 2. Try SECURITY DEFINER RPC (works even when anon SELECT is locked down!)
    const { data: rpcAvailable, error: rpcErr } = await supabase.rpc('check_utr_available', {
      p_utr: cleanUtr,
      p_roll: cleanRoll,
    });
    if (!rpcErr && typeof rpcAvailable === 'boolean') {
      return rpcAvailable;
    }

    // 3. Fallback query when anon SELECT is enabled
    if (!knownAnonSelectBlocked) {
      const { data: rows, error } = await supabase
        .from('registrations')
        .select('REGISTRATION')
        .eq('UTR NO.', cleanUtr)
        .or('BRANCH.is.null,BRANCH.neq.DELETED')
        .limit(1);

      if (error) {
        if (error.code === '42501') {
          knownAnonSelectBlocked = true;
        }
      } else if (Array.isArray(rows) && rows.length > 0) {
        return rows[0].REGISTRATION === cleanRoll;
      }
    }
  } catch (e) {}
  return true;
}

/**
 * Automatically save attendee registration to Supabase database in real time
 */
export async function saveRegistrationToSupabase(registration, fileOrDataUrl = null) {
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return null;
  }

  const client = supabaseAdmin || supabase;
  const isAdmin = isClientAdminSession();

  try {
    // 1. Upload receipt to Storage if base64 dataUrl is provided
    let publicReceiptUrl = sanitizeImageSource(registration.screenshot);
    if (fileOrDataUrl && typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const uploadedUrl = await uploadReceipt(fileOrDataUrl, registration.rollNo || registration.ticketId);
      if (uploadedUrl) publicReceiptUrl = uploadedUrl;
    }

    // 2. Strict Input Sanitization & Mapping
    const cleanRoll = (registration.rollNo || registration.REGISTRATION || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .trim()
      .toUpperCase();
    let cleanUtr = (registration.utrNumber || registration['UTR NO.'] || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .trim();

    if (!cleanRoll || cleanRoll.length < 4) {
      throw new Error('Registration number must be at least 4 alphanumeric characters');
    }
    if (!cleanUtr && isAdmin) {
      cleanUtr = `MANUAL${Date.now().toString().slice(-8)}`;
    }
    if (!cleanUtr || cleanUtr.length < 6) {
      throw new Error('UPI UTR / Reference number must be at least 6 characters');
    }

    // 3. Security: Check for UTR Replay / Hijacking across active registrations
    const utrAvailable = await checkUtrAvailability(cleanUtr, cleanRoll);
    if (!utrAvailable) {
      console.warn('[ELIXORA Security] Duplicate UTR rejected.');
      throw new Error('This UPI Reference / UTR Number has already been registered with another student pass.');
    }

    const row = mapRegistrationToRow({ ...registration, utrNumber: cleanUtr }, publicReceiptUrl, { isAdmin });

    // 4. Only authenticated admins may look up / update an existing row (prevents non-admin UUID overwrite attempts)
    let existingId = (isAdmin && registration.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(registration.id)))
      ? registration.id
      : null;

    if (isAdmin && !existingId && !knownAnonSelectBlocked) {
      const { data: existingByRoll, error: rollErr } = await client
        .from('registrations')
        .select('id')
        .eq('REGISTRATION', cleanRoll)
        .or('BRANCH.is.null,BRANCH.neq.DELETED')
        .order('created_at', { ascending: false })
        .limit(1);
      if (rollErr && rollErr.code === '42501') {
        knownAnonSelectBlocked = true;
      } else if (existingByRoll && existingByRoll.length > 0) {
        existingId = existingByRoll[0].id;
      }
    }

    // 5. Save with smart column filtering & fallback
    let resultData = null;
    if (existingId && isAdmin) {
      resultData = await executeWithSchemaFallback(
        { ...row, updated_at: new Date().toISOString() },
        (payload) =>
          client
            .from('registrations')
            .update(payload)
            .eq('id', existingId)
            .select()
            .limit(1)
      );
      if (!resultData) {
        resultData = await executeWithSchemaFallback(row, (payload) =>
          client
            .from('registrations')
            .insert([payload])
            .select()
            .limit(1)
        );
      }
    } else if (existingId) {
      try {
        resultData = await executeWithSchemaFallback(
          { ...row, updated_at: new Date().toISOString() },
          (payload) =>
            client
              .from('registrations')
              .update(payload)
              .eq('id', existingId)
              .select()
              .limit(1)
        );
      } catch (rlsUpdateErr) {
        resultData = null;
      }
      if (!resultData) {
        if (knownAnonSelectBlocked) {
          await executeWithSchemaFallback(row, (payload) =>
            client.from('registrations').insert([payload])
          );
        } else {
          try {
            resultData = await executeWithSchemaFallback(row, (payload) =>
              client
                .from('registrations')
                .insert([payload])
                .select()
                .limit(1)
            );
          } catch (selectPolicyErr) {
            const msg = String(selectPolicyErr?.message || '');
            if (selectPolicyErr?.code === '42501' || msg.includes('row-level security')) {
              knownAnonSelectBlocked = true;
              await executeWithSchemaFallback(row, (payload) =>
                client.from('registrations').insert([payload])
              );
            } else {
              throw selectPolicyErr;
            }
          }
        }
      }
    } else if (knownAnonSelectBlocked && !isAdmin) {
      await executeWithSchemaFallback(row, (payload) =>
        client.from('registrations').insert([payload])
      );
    } else {
      // Note: When anon SELECT RLS is restricted, insert() with .select() returns 42501 on RETURNING; handle cleanly
      try {
        resultData = await executeWithSchemaFallback(row, (payload) =>
          client
            .from('registrations')
            .insert([payload])
            .select()
            .limit(1)
        );
      } catch (selectPolicyErr) {
        const msg = String(selectPolicyErr?.message || '');
        if (selectPolicyErr?.code === '42501' || msg.includes('row-level security')) {
          knownAnonSelectBlocked = true;
          await executeWithSchemaFallback(row, (payload) =>
            client.from('registrations').insert([payload])
          );
          return mapRowToRegistration({
            ...row,
            id: registration.id || null,
            created_at: new Date().toISOString(),
          });
        }
        throw selectPolicyErr;
      }
    }

    if (!resultData) {
      return mapRowToRegistration({
        ...row,
        id: registration.id || null,
        created_at: new Date().toISOString(),
      });
    }

    console.info('[ELIXORA Supabase] Synced registration to cloud.');
    return mapRowToRegistration(resultData);
  } catch (err) {
    // Mask internal Postgres index/constraint names on unique-key conflicts
    if (err?.code === '23505') {
      const detail = String(err?.message || '').toLowerCase();
      if (detail.includes('utr')) {
        throw new Error('This UPI Reference / UTR Number has already been registered with another student pass.');
      }
      if (detail.includes('roll') || detail.includes('registration')) {
        throw new Error('A pass has already been registered for this Roll / Registration Number.');
      }
      throw new Error('A duplicate registration already exists.');
    }
    console.error('[ELIXORA Supabase] Real-time sync notice:', err.message || err);
    throw err;
  }
}

/**
 * Batch sync all registrations to Supabase database (Admin Only)
 */
export async function syncAllRegistrationsToSupabase(list = []) {
  if (!isClientAdminSession()) {
    return { success: false, synced: 0, error: 'Unauthorized: Admin authentication required' };
  }
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return { success: false, synced: 0, error: 'Supabase is not configured' };
  }
  let count = 0;
  for (const item of list) {
    if (!item) continue;
    try {
      const res = await saveRegistrationToSupabase(item, item.screenshot);
      if (res) count++;
    } catch (err) {
      console.warn('[ELIXORA Supabase] Batch sync item skipped:', item.rollNo || item.fullName, err.message);
    }
  }
  return { success: true, synced: count };
}

/**
 * Fetch all active registrations from Supabase (Admin Only)
 */
export async function fetchRegistrationsFromSupabase() {
  if (!isClientAdminSession()) {
    return null;
  }
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return null;
  }

  const client = supabaseAdmin || supabase;
  try {
    const { data, error } = await client
      .from('registrations')
      .select('*')
      .or('BRANCH.is.null,BRANCH.neq.DELETED')
      .order('created_at', { ascending: false });

    if (error) {
      // Expected if anon SELECT RLS is hardened and backend service_role handles reads
      if (error.code !== '42501') {
        console.warn('[ELIXORA Supabase] Direct fetch notice:', error.message);
      }
      return null;
    }

    if (Array.isArray(data) && data.length > 0) {
      recordExistingColumnsFromRow(data[0]);
    }

    return (data || []).map(mapRowToRegistration).filter(Boolean);
  } catch (err) {
    console.error('[ELIXORA Supabase] Unexpected error during fetch:', err);
    return null;
  }
}

/**
 * Update registration verification status (Admin Only)
 */
export async function updateRegistrationStatusInSupabase(ticketOrRoll, status) {
  if (!isClientAdminSession()) {
    return null;
  }
  if (!isSupabaseConfigured() || !supabase || !ticketOrRoll) {
    return null;
  }

  try {
    const targetId = await findActiveRowId(supabase, ticketOrRoll);
    if (!targetId) return null;

    const cleanStatus = ['VERIFIED', 'PENDING', 'REJECTED'].includes(String(status).toUpperCase())
      ? String(status).toUpperCase()
      : 'VERIFIED';

    const updated = await executeWithSchemaFallback(
      {
        STATUS: cleanStatus,
        status: cleanStatus,
        updated_at: new Date().toISOString(),
      },
      (payload) =>
        supabase
          .from('registrations')
          .update(payload)
          .eq('id', targetId)
          .select()
          .limit(1)
    );

    return mapRowToRegistration(updated);
  } catch (err) {
    console.error('[ELIXORA Supabase] Update status failed:', err);
    return null;
  }
}

/**
 * Toggle attendance marked status (Admin Only)
 */
export async function updateAttendanceInSupabase(ticketOrRoll, attendanceMarked) {
  if (!isClientAdminSession()) {
    return null;
  }
  if (!isSupabaseConfigured() || !supabase || !ticketOrRoll) {
    return null;
  }

  try {
    const targetId = await findActiveRowId(supabase, ticketOrRoll);
    if (!targetId) return null;

    const updated = await executeWithSchemaFallback(
      {
        attendance_marked: Boolean(attendanceMarked),
        attendance_marked_at: attendanceMarked ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      (payload) =>
        supabase
          .from('registrations')
          .update(payload)
          .eq('id', targetId)
          .select()
          .limit(1)
    );

    return mapRowToRegistration(updated);
  } catch (err) {
    console.error('[ELIXORA Supabase] Attendance update failed:', err);
    return null;
  }
}

/**
 * Delete registration from Supabase (Admin Only - Hard Delete with RLS Soft-Delete Fallback)
 */
export async function deleteRegistrationFromSupabase(identifierOrTarget) {
  if (!isClientAdminSession()) {
    return false;
  }
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin) || !identifierOrTarget) {
    return false;
  }
  const client = supabaseAdmin || supabase;
  try {
    const isTargetObj = typeof identifierOrTarget === 'object' && identifierOrTarget !== null;
    const rawId = isTargetObj
      ? identifierOrTarget.id
      : (typeof identifierOrTarget === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifierOrTarget)
        ? identifierOrTarget
        : null);
    const targetId = rawId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawId))
      ? String(rawId)
      : null;

    const rawRoll = isTargetObj
      ? (identifierOrTarget.rollNo || identifierOrTarget.roll_no || identifierOrTarget.REGISTRATION || identifierOrTarget.roll)
      : (!targetId && typeof identifierOrTarget === 'string' ? identifierOrTarget : null);
    const cleanRoll = rawRoll ? String(rawRoll).replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase() : null;

    const rawUtr = isTargetObj
      ? (identifierOrTarget.utrNumber || identifierOrTarget['UTR NO.'] || identifierOrTarget.utr)
      : null;
    const targetUtr = rawUtr ? String(rawUtr).replace(/[^a-zA-Z0-9]/g, '').trim() : null;

    let hardDeleted = false;

    if (targetId) {
      const { data, error } = await client.from('registrations').delete().eq('id', targetId).select('id');
      if (!error && data && data.length > 0) {
        hardDeleted = true;
        console.info('[ELIXORA Supabase] Hard deleted registration row by ID.');
      }
    }

    if (cleanRoll) {
      const { data, error } = await client.from('registrations').delete().eq('REGISTRATION', cleanRoll).select('id');
      if (!error && data && data.length > 0) {
        hardDeleted = true;
        console.info('[ELIXORA Supabase] Hard deleted registration row.');
      }
    }

    if (!hardDeleted) {
      const softDeletePayload = {
        BRANCH: 'DELETED',
        'FULL NAME': '[DELETED]',
        updated_at: new Date().toISOString(),
      };
      let softSuccess = false;

      if (targetId) {
        const { error } = await client.from('registrations').update(softDeletePayload).eq('id', targetId);
        if (!error) softSuccess = true;
      }
      if (cleanRoll) {
        const { error } = await client.from('registrations').update(softDeletePayload).eq('REGISTRATION', cleanRoll);
        if (!error) softSuccess = true;
      }
      if (!softSuccess && targetUtr && targetUtr.length >= 6) {
        const { error } = await client.from('registrations').update(softDeletePayload).eq('UTR NO.', targetUtr);
        if (!error) softSuccess = true;
      }

      if (softSuccess) {
        console.info('[ELIXORA Supabase] Soft deleted registration row cleanly.');
      }
      return softSuccess;
    }

    return true;
  } catch (err) {
    console.error('[ELIXORA Supabase] Real-time delete failed:', err);
    return false;
  }
}

/**
 * Clear all registrations from Supabase (Admin Only - Hard Delete with RLS Soft-Delete Fallback)
 */
export async function clearAllRegistrationsInSupabase() {
  if (!isClientAdminSession()) {
    return false;
  }
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return false;
  }
  const client = supabaseAdmin || supabase;
  try {
    await client.from('registrations').delete().neq('id', '00000000-0000-0000-0000-000000000000');

    const { error: softErr } = await client
      .from('registrations')
      .update({
        BRANCH: 'DELETED',
        'FULL NAME': '[DELETED]',
        updated_at: new Date().toISOString(),
      })
      .or('BRANCH.is.null,BRANCH.neq.DELETED');

    if (softErr) {
      console.warn('[ELIXORA Supabase] Clear all soft-delete notice:', softErr.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[ELIXORA Supabase] Clear all failed:', err);
    return false;
  }
}

/**
 * Subscribe to real-time changes on the registrations table (Admin Only)
 */
export function subscribeToSupabaseRegistrations(onInsert, onUpdate, onDelete) {
  if (!isClientAdminSession() || !isSupabaseConfigured() || !supabase) {
    return () => {};
  }

  try {
    const existingChannels = supabase.getChannels?.() || [];
    for (const ch of existingChannels) {
      if (ch.topic?.includes('elixora-registrations-live')) {
        supabase.removeChannel(ch);
      }
    }
  } catch (e) {}

  let isDisposed = false;

  const channelName = `elixora-registrations-live-${Date.now()}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'registrations' },
      (payload) => {
        if (isDisposed || !isClientAdminSession()) return;
        const item = mapRowToRegistration(payload.new);
        if (item && onInsert) onInsert(item);
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'registrations' },
      (payload) => {
        if (isDisposed || !isClientAdminSession()) return;
        const item = mapRowToRegistration(payload.new);
        if (item && onUpdate) {
          onUpdate(item);
        } else if (!item && onDelete) {
          const id = payload.new?.id || payload.old?.id;
          const roll = payload.new?.REGISTRATION || payload.old?.REGISTRATION;
          if (id || roll) onDelete(id || roll);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'registrations' },
      (payload) => {
        if (isDisposed || !isClientAdminSession()) return;
        const id = payload.old?.id;
        const roll = payload.old?.REGISTRATION;
        if (onDelete && (id || roll)) onDelete(id || roll);
      }
    )
    .subscribe((status, err) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn(`[ELIXORA Supabase] Realtime subscription status (${status}):`, err?.message || 'retrying via polling');
      }
    });

  return () => {
    isDisposed = true;
    try {
      supabase.removeChannel(channel);
    } catch (e) {}
  };
}
