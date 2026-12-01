import { supabase, supabaseAdmin, isSupabaseConfigured } from '../lib/supabase.js';

// Session cache of column names confirmed missing or present on public.registrations
// Prevents repeated HTTP 400 / PGRST204 / 42703 round-trips when optional schema columns haven't been migrated yet.
const knownMissingColumns = new Set();
let knownExistingColumns = null;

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
 * Maps database schema row to frontend camelCase registration object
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

  const roll = (
    row['ROLL NO'] ||
    row.roll_no ||
    row['REGISTRATION'] ||
    row.registration ||
    ''
  ).trim().toUpperCase();

  const fullName = (
    row['STUDENT NAME'] ||
    row.student_name ||
    row['FULL NAME'] ||
    row.full_name ||
    ''
  ).trim();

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

  const category =
    row['CATEGORY'] ||
    row.category ||
    (isSenior ? 'SENIOR VIP' : 'FRESHER');

  const ticketId =
    row['TICKET ID'] ||
    row.ticket_id ||
    `ELX-${isSenior ? 'SR' : '26'}-${roll ? roll.slice(-4) : (row.id ? String(row.id).slice(0, 4).toUpperCase() : 'PASS')}`;

  const photo =
    row['PHOTO'] ||
    row.photo ||
    row['SCREENSHOT'] ||
    row.screenshot ||
    row.screenshot_url ||
    null;

  const hasStatusCol = 'STATUS' in row || 'status' in row;
  const status = row['STATUS'] || row.status || 'VERIFIED';

  const regDate =
    row['REGISTRATION DATE'] ||
    row['DATE'] ||
    row.registration_date ||
    (row.created_at
      ? new Date(row.created_at).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : null);

  const regTime =
    row['REGISTRATION TIME'] ||
    row['TIME'] ||
    row.registration_time ||
    (row.created_at
      ? new Date(row.created_at).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : null);

  const regDateTime =
    row['REGISTRATION DATE & TIME'] ||
    (regDate && regTime ? `${regDate}, ${regTime}` : null);

  const hasFoodCol = 'FOOD' in row || 'food' in row || 'DIET' in row || 'diet' in row;
  const food =
    row['FOOD'] ||
    row.food ||
    row['DIET'] ||
    row.diet ||
    'Veg';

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
    phone: row['MOBILE NO.'] || row.phone || '',
    utrNumber: row['UTR NO.'] || row.utr_number || '',
    branch: row['BRANCH'] || row.branch || 'Biotechnology',
    batch: row['BATCH'] || row.batch || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"),
    role: isSenior ? 'Senior VIP Pass' : 'VIP Fresher Access',
    seniorQuote: row.senior_quote || '',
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
 * Maps frontend registration object to the Supabase table column schema
 */
export function mapRegistrationToRow(reg, screenshotUrl = null) {
  const cleanRoll = (
    reg.rollNo ||
    reg['ROLL NO'] ||
    reg.roll_no ||
    reg.REGISTRATION ||
    ''
  ).replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase();

  const utr = (
    reg.utrNumber ||
    reg['UTR NO.'] ||
    reg.utr_number ||
    ''
  ).replace(/[^a-zA-Z0-9]/g, '').trim();

  const fullName = (
    reg.fullName ||
    reg['STUDENT NAME'] ||
    reg.student_name ||
    reg['FULL NAME'] ||
    'VIP Attendee'
  ).trim();

  const isSenior = Boolean(reg.isSenior);
  const category = reg.category || reg['CATEGORY'] || (isSenior ? 'SENIOR VIP' : 'FRESHER');
  const ticketId = reg.ticketId || reg['TICKET ID'] || reg.ticket_id || `ELX-${isSenior ? 'SR' : '26'}-${cleanRoll ? cleanRoll.slice(-4) : 'PASS'}`;
  const photo = screenshotUrl || reg.photo || reg['PHOTO'] || reg.screenshot || reg['SCREENSHOT'] || reg.screenshotUrl || null;
  const status = reg.status || reg['STATUS'] || 'VERIFIED';
  const food = reg.food || reg.diet || reg['FOOD'] || reg['DIET'] || 'Veg';

  const now = new Date();
  const regDate =
    reg.registrationDate ||
    now.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  const regTime =
    reg.registrationTime ||
    now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  const regDateTime = reg.issuedAt || `${regDate}, ${regTime}`;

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
    senior_quote: reg.seniorQuote || null,
    attendance_marked: Boolean(reg.checkedIn || reg.attendanceMarked),
    attendance_marked_at: reg.checkedInAt || reg.attendanceMarkedAt || null,

    // Core base schema columns (guaranteed present)
    'FULL NAME': fullName,
    'REGISTRATION': cleanRoll || ('REG_' + Date.now()),
    'MOBILE NO.': reg.phone || reg['MOBILE NO.'] || null,
    'UTR NO.': utr || ('UTR_MANUAL_' + (ticketId || Date.now())),
    'BRANCH': reg.branch || reg['BRANCH'] || 'Biotechnology',
    'BATCH': reg.batch || reg['BATCH'] || (isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher"),
    is_senior: isSenior,
    ticket_price: Number(reg.ticketPrice) || (isSenior ? 600 : 399),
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
 * Upload payment screenshot receipt to Supabase Storage
 */
export async function uploadReceipt(fileOrDataUrl, ticketOrRoll) {
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin) || !fileOrDataUrl) {
    return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null;
  }

  // Already a remote URL -> skip re-upload
  if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('http')) {
    return fileOrDataUrl;
  }

  const client = supabaseAdmin || supabase;
  try {
    let blob = null;
    let contentType = 'image/jpeg';
    let ext = 'jpg';

    if (fileOrDataUrl instanceof File || fileOrDataUrl instanceof Blob) {
      blob = fileOrDataUrl;
      contentType = fileOrDataUrl.type || 'image/jpeg';
      ext = fileOrDataUrl.name ? fileOrDataUrl.name.split('.').pop().toLowerCase() : 'jpg';
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      blob = dataURItoBlob(fileOrDataUrl);
      const mimeMatch = fileOrDataUrl.match(/^data:([^;]+);/);
      if (mimeMatch && mimeMatch[1]) {
        contentType = mimeMatch[1].toLowerCase();
        ext = (contentType.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      }
    }

    if (!blob) {
      return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null;
    }

    // Normalize MIME & extension to match Supabase Storage bucket policy
    if (contentType === 'image/jpg') contentType = 'image/jpeg';
    if (ext === 'jpeg') ext = 'jpg';
    if (!['jpg', 'png', 'webp'].includes(ext)) {
      ext = 'jpg';
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
      contentType = 'image/jpeg';
    }

    // Enforce bucket 5MB limit cleanly before network call
    if (blob.size > 5 * 1024 * 1024) {
      console.warn('[ELIXORA Supabase] Receipt image exceeds 5MB Storage bucket limit.');
      return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null;
    }

    const safePrefix = String(ticketOrRoll || 'ticket').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
    const fileName = `${safePrefix}_${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from('receipts')
      .upload(fileName, blob, {
        contentType,
        cacheControl: '3600',
        upsert: true,
      });

    if (uploadError) {
      console.warn('[ELIXORA Supabase] Storage notice:', uploadError.message);
      return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null;
    }

    const { data: urlData } = client.storage
      .from('receipts')
      .getPublicUrl(fileName);

    return urlData?.publicUrl || (typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null);
  } catch (err) {
    console.error('[ELIXORA Supabase] Error during receipt upload:', err);
    return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : null;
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

  // Try by REGISTRATION (core column)
  const { data: byReg } = await client
    .from('registrations')
    .select('id')
    .eq('REGISTRATION', cleanRoll)
    .or('BRANCH.is.null,BRANCH.neq.DELETED')
    .order('created_at', { ascending: false })
    .limit(1);

  if (byReg && byReg.length > 0) return byReg[0].id;

  // Optional TICKET ID lookup if column exists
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
 * Automatically save attendee registration to Supabase database in real time
 */
export async function saveRegistrationToSupabase(registration, fileOrDataUrl = null) {
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return null;
  }

  const client = supabaseAdmin || supabase;
  try {
    // 1. Upload receipt to Storage if base64 dataUrl is provided
    let publicReceiptUrl = registration.screenshot;
    if (fileOrDataUrl && typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const uploadedUrl = await uploadReceipt(fileOrDataUrl, registration.rollNo || registration.ticketId);
      if (uploadedUrl) publicReceiptUrl = uploadedUrl;
    }

    // 2. Strict Input Sanitization & Mapping
    const cleanRoll = (registration.rollNo || registration.REGISTRATION || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .trim()
      .toUpperCase();
    const cleanUtr = (registration.utrNumber || registration['UTR NO.'] || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .trim();

    if (!cleanRoll || cleanRoll.length < 4) {
      throw new Error('Registration number must be at least 4 alphanumeric characters');
    }
    if (!cleanUtr || cleanUtr.length < 6) {
      throw new Error('UPI UTR / Reference number must be at least 6 characters');
    }

    // 3. Security: Check for UTR Replay / Hijacking across active registrations
    const { data: existingUtrRows } = await client
      .from('registrations')
      .select('id, REGISTRATION')
      .filter('"UTR NO."', 'eq', cleanUtr)
      .or('BRANCH.is.null,BRANCH.neq.DELETED')
      .limit(1);

    const existingWithUtr = existingUtrRows?.[0] || null;
    if (existingWithUtr && existingWithUtr.REGISTRATION && existingWithUtr.REGISTRATION !== cleanRoll) {
      console.error('[ELIXORA Security] Duplicate UTR detected for different roll number:', cleanUtr);
      throw new Error('This UPI Reference / UTR Number has already been registered with another student pass.');
    }

    const row = mapRegistrationToRow(registration, publicReceiptUrl);

    // 4. Find existing record by UUID or roll number to allow re-issues/updates without creating duplicate rows
    let existingId = (registration.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(registration.id)))
      ? registration.id
      : null;

    if (!existingId) {
      const { data: existingByRoll } = await client
        .from('registrations')
        .select('id')
        .eq('REGISTRATION', cleanRoll)
        .or('BRANCH.is.null,BRANCH.neq.DELETED')
        .order('created_at', { ascending: false })
        .limit(1);
      if (existingByRoll && existingByRoll.length > 0) {
        existingId = existingByRoll[0].id;
      }
    }

    // 5. Save with smart column filtering & fallback
    let resultData = null;
    if (existingId) {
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
      // If update matched 0 rows (e.g. stale UUID), insert cleanly
      if (!resultData) {
        resultData = await executeWithSchemaFallback(row, (payload) =>
          client
            .from('registrations')
            .insert([payload])
            .select()
            .limit(1)
        );
      }
    } else {
      resultData = await executeWithSchemaFallback(row, (payload) =>
        client
          .from('registrations')
          .insert([payload])
          .select()
          .limit(1)
      );
    }

    if (!resultData) {
      throw new Error('Supabase did not return saved registration data.');
    }

    console.info('[ELIXORA Supabase] Successfully synced to Supabase Cloud in real time:', registration.fullName, cleanRoll);
    return mapRowToRegistration(resultData);
  } catch (err) {
    console.error('[ELIXORA Supabase] Real-time sync notice:', err.message || err);
    throw err;
  }
}

/**
 * Batch sync all registrations to Supabase database
 */
export async function syncAllRegistrationsToSupabase(list = []) {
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
 * Fetch all active registrations from Supabase
 */
export async function fetchRegistrationsFromSupabase() {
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
      console.error('[ELIXORA Supabase] Fetch error:', error.message);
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
 * Update registration verification status
 */
export async function updateRegistrationStatusInSupabase(ticketOrRoll, status) {
  if (!isSupabaseConfigured() || !supabase || !ticketOrRoll) {
    return null;
  }

  try {
    const targetId = await findActiveRowId(supabase, ticketOrRoll);
    if (!targetId) return null;

    const updated = await executeWithSchemaFallback(
      {
        STATUS: status,
        status,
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
 * Toggle attendance marked status
 */
export async function updateAttendanceInSupabase(ticketOrRoll, attendanceMarked) {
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
 * Delete registration from Supabase (Hard Delete with verified RLS Soft-Delete Fallback)
 */
export async function deleteRegistrationFromSupabase(identifierOrTarget) {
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

    const targetUtr = isTargetObj
      ? (identifierOrTarget.utrNumber || identifierOrTarget['UTR NO.'] || identifierOrTarget.utr)
      : null;

    let hardDeleted = false;

    // 1. Attempt hard delete by primary key UUID in Supabase
    if (targetId) {
      const { data, error } = await client.from('registrations').delete().eq('id', targetId).select('id');
      if (!error && data && data.length > 0) {
        hardDeleted = true;
        console.info('[ELIXORA Supabase] Hard deleted registration row by UUID:', targetId);
      }
    }

    // 2. Attempt hard delete by REGISTRATION
    if (cleanRoll) {
      const { data, error } = await client.from('registrations').delete().eq('REGISTRATION', cleanRoll).select('id');
      if (!error && data && data.length > 0) {
        hardDeleted = true;
        console.info('[ELIXORA Supabase] Hard deleted registration row by REGISTRATION:', cleanRoll);
      }
    }

    // 3. Soft-delete fallback if RLS prevented hard delete (also clears any duplicate rows for same roll/UTR)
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
      if (!softSuccess && targetUtr) {
        const { error } = await client.from('registrations').update(softDeletePayload).eq('UTR NO.', String(targetUtr).trim());
        if (!error) softSuccess = true;
      }

      if (softSuccess) {
        console.info('[ELIXORA Supabase] Soft deleted registration row cleanly:', cleanRoll || targetId);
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
 * Clear all registrations from Supabase (Hard Delete with RLS Soft-Delete Fallback)
 */
export async function clearAllRegistrationsInSupabase() {
  if (!isSupabaseConfigured() || (!supabase && !supabaseAdmin)) {
    return false;
  }
  const client = supabaseAdmin || supabase;
  try {
    // 1. Attempt hard delete (works with service_role)
    await client.from('registrations').delete().neq('id', '00000000-0000-0000-0000-000000000000');

    // 2. Soft-delete all remaining active rows if RLS blocked hard delete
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
 * Subscribe to real-time changes on the registrations table
 */
export function subscribeToSupabaseRegistrations(onInsert, onUpdate, onDelete) {
  if (!isSupabaseConfigured() || !supabase) {
    return () => {};
  }

  // Remove existing channels with same topic to avoid duplicate channel conflicts
  try {
    const existingChannels = supabase.getChannels?.() || [];
    for (const ch of existingChannels) {
      if (ch.topic?.includes('elixora-registrations-live')) {
        supabase.removeChannel(ch);
      }
    }
  } catch (e) {}

  let isDisposed = false;

  const channel = supabase
    .channel('elixora-registrations-live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'registrations' },
      (payload) => {
        if (isDisposed) return;
        const item = mapRowToRegistration(payload.new);
        if (item && onInsert) onInsert(item);
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'registrations' },
      (payload) => {
        if (isDisposed) return;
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
        if (isDisposed) return;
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
