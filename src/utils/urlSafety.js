/**
 * Shared URL & Upload Safety Utilities
 * Defends against javascript:/vbscript:/data:text/html XSS, SVG script uploads, and unsafe redirects.
 */

const ALLOWED_RASTER_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/bmp',
]);

const ALLOWED_RASTER_EXT_REGEX = /\.(jpe?g|png|webp|heic|heif|bmp|jfif)$/i;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_RECEIPT_PATH_REGEX = /^\/api\/receipts\/[a-zA-Z0-9._-]+$/;

/**
 * Validate an external navigation URL (allows HTTPS only; blocks javascript:, data:, vbscript:, etc.)
 */
export function safeExternalUrl(url, fallback = '') {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    return fallback;
  } catch (e) {
    return fallback;
  }
}

/**
 * Validate an image source URL (allows HTTPS URLs, local /api/receipts/* paths, and raster base64 data URIs).
 * Strictly blocks SVG, HTML, javascript:, and vbscript: URIs.
 */
export function safeImageUrl(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

  if (SAFE_RECEIPT_PATH_REGEX.test(trimmed)) return trimmed;
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (e) {}

  return null;
}

/**
 * Validate uploaded receipt File object (explicitly rejects SVG/HTML/XML masquerading as images).
 */
export function isValidRasterImageFile(file) {
  if (!file) return false;
  const fileName = String(file.name || '').toLowerCase();
  const mime = String(file.type || '').toLowerCase().trim();

  if (mime.includes('svg') || mime.includes('html') || mime.includes('xml') || /\.svgz?$/i.test(fileName)) {
    return false;
  }

  if (mime && ALLOWED_RASTER_MIME_TYPES.has(mime)) {
    return true;
  }

  if (!mime && ALLOWED_RASTER_EXT_REGEX.test(fileName)) {
    return true;
  }

  return false;
}
