export const FIELD_LIMITS = {
  fullName: 100,
  email: 160,
  mobile: 20,
  city: 80,
  state: 80,
  contactName: 100,
  relationship: 50,
  contactNotes: 240,
  medicalText: 300,
  emergencyNote: 500,
  addressNote: 300,
  messageSent: 1000,
  resolutionNote: 500,
  destination: 140,
  checkinNotes: 300,
  activityTitle: 120,
  activityDetail: 300,
} as const;

export const PHONE_REGEX = /^[+0-9\s\-()]+$/;
export const OPTIONAL_PHONE_REGEX = /^[+0-9\s\-()]*$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const INDIA_EMERGENCY_HELPLINE = {
  name: 'India Emergency Helpline (ERSS)',
  number: '112',
  relationship: 'Emergency Service',
  notes: 'Official 24×7 toll-free national number for Police, Fire, and Ambulance.',
} as const;

export const INDIAN_EMERGENCY_SHORTCODES = new Set([
  '100',
  '101',
  '102',
  '108',
  '109',
  '112',
  '139',
  '181',
  '1091',
  '1098',
  '1930',
  '14567',
]);

export function extractDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function isEmergencyShortcode(value: string): boolean {
  const digits = extractDigits(value);
  return INDIAN_EMERGENCY_SHORTCODES.has(digits);
}

export interface IndianPhoneValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validates Indian mobile numbers (+91 / 91 / 0 / 10-digit starting 6-9)
 * and standard Indian STD landline numbers (0 or +91 + 10 digits, e.g. 080-41234567).
 * Rejects emergency shortcodes for personal trusted contacts unless allowEmergency112 is true.
 */
export function validateIndianPhone(
  value: string,
  options: { allowEmergency112?: boolean } = {}
): IndianPhoneValidationResult {
  const cleaned = value.trim();
  if (!cleaned) {
    return { valid: false, normalized: '', error: 'Please enter a phone number.' };
  }
  if (!PHONE_REGEX.test(cleaned)) {
    return {
      valid: false,
      normalized: '',
      error: 'Phone number may only contain digits, +, spaces, hyphens, or parentheses.',
    };
  }
  const digits = extractDigits(cleaned);

  if (options.allowEmergency112 && digits === '112') {
    return { valid: true, normalized: '112' };
  }

  if (isEmergencyShortcode(cleaned)) {
    return {
      valid: false,
      normalized: '',
      error:
        'Official helpline numbers cannot be saved as a personal trusted contact. Use the Emergency Service (112) option in Contact 3 instead.',
    };
  }

  // Strip country prefix (+91 / 91) or trunk prefix (0)
  let national = digits;
  let hadPrefix = false;
  if (cleaned.startsWith('+')) {
    if (!digits.startsWith('91') || digits.length !== 12) {
      return {
        valid: false,
        normalized: '',
        error: 'Enter a valid Indian phone number with +91 followed by 10 digits.',
      };
    }
    national = digits.slice(2);
    hadPrefix = true;
  } else if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2);
    hadPrefix = true;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1);
    hadPrefix = true;
  }

  if (national.length !== 10) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid 10-digit Indian mobile number (e.g., +91 98765 43210).',
    };
  }

  // Indian mobile numbers start with 6, 7, 8, or 9
  const isMobile = /^[6-9]\d{9}$/.test(national);
  // Indian STD landline numbers start with 1-8 and have a trunk/country prefix (0xx / +91 xx)
  const isStdLandline = hadPrefix && /^[1-8]\d{9}$/.test(national) && !isMobile;

  if (!isMobile && !isStdLandline) {
    return {
      valid: false,
      normalized: '',
      error: 'Indian mobile numbers must start with 6, 7, 8, or 9 (e.g., +91 98765 43210).',
    };
  }

  const formatted = isMobile
    ? `+91 ${national.slice(0, 5)} ${national.slice(5)}`
    : `+91 ${national.slice(0, 2)} ${national.slice(2, 6)} ${national.slice(6)}`;

  return { valid: true, normalized: formatted };
}

/**
 * Returns a canonical digit key for duplicate detection across formatting variants
 * (e.g. "9876543210", "09876543210", and "+91 98765 43210" all yield "9876543210").
 */
export function getIndianPhoneComparisonKey(value: string): string {
  const digits = extractDigits(value);
  if (digits === '112') return '112';
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/**
 * Converts thrown Firestore JSON error envelopes or Error objects into concise,
 * user-safe messages without exposing internal UIDs, emails, or raw JSON.
 */
export function formatFirestoreErrorForUser(error: unknown, fallback: string): string {
  let rawMessage = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(rawMessage) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string') {
      rawMessage = parsed.error;
    }
  } catch {
    // Plain text error — inspect directly
  }
  const lower = rawMessage.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'You do not have permission to modify these records. Please sign in with a verified account and try again.';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return 'Cloud storage daily quota has been reached. Please try again tomorrow (resets midnight Pacific). Emergency SOS and 112 remain available.';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch')
  ) {
    return 'Unable to reach cloud storage right now. Check your internet connection and try again.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Your session expired. Please sign in again to manage synced data.';
  }
  if (lower.includes('not-found')) {
    return 'This record no longer exists in cloud storage. Please refresh and try again.';
  }
  if (!rawMessage.trim() || rawMessage.trim().startsWith('{')) {
    return fallback;
  }
  return rawMessage.length > 220 ? fallback : rawMessage;
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizePhone(value: string): string {
  return value.replace(/[^+0-9\s\-()]/g, '').trim().slice(0, FIELD_LIMITS.mobile);
}

export function isValidPhone(value: string, required = true): boolean {
  const cleaned = value.trim();
  if (!cleaned) return !required;
  const digits = cleaned.replace(/\D/g, '');
  return PHONE_REGEX.test(cleaned) && cleaned.length <= FIELD_LIMITS.mobile && digits.length >= 3;
}

export function isValidEmail(value: string, required = true): boolean {
  const cleaned = value.trim();
  if (!cleaned) return !required;
  return EMAIL_REGEX.test(cleaned) && cleaned.length <= FIELD_LIMITS.email;
}

export function toTelHref(phone: string): string {
  return `tel:${phone.replace(/[^+0-9]/g, '')}`;
}

export function toSmsHref(phones: string[], body: string): string {
  const recipients = phones
    .map((p) => p.replace(/[^+0-9]/g, ''))
    .filter(Boolean)
    .join(',');
  return `sms:${recipients}?body=${encodeURIComponent(body)}`;
}

export function toWhatsAppHref(phone: string, body: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(body)}`;
}

export function formatMapsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

export function formatOsmEmbedUrl(latitude: number, longitude: number): string {
  const delta = 0.008;
  const bbox = [
    (longitude - delta).toFixed(6),
    (latitude - delta).toFixed(6),
    (longitude + delta).toFixed(6),
    (latitude + delta).toFixed(6),
  ].join('%2C');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`;
}

export function formatRelativeTime(timestampMs: number, locale = 'en-IN'): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (diffSec < 60) return rtf.format(0, 'second');
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return rtf.format(-diffMin, 'minute');
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return rtf.format(-diffHr, 'hour');
  } catch {
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
  }
  return new Date(timestampMs).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimestamp(timestampMs: number, locale = 'en-IN'): string {
  return new Date(timestampMs).toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function safeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function getFirebaseAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const host =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';
  switch (code) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'Please enter a valid email address.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters with letters and numbers).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and retry.';
    case 'auth/unauthorized-domain':
      return `Sign-in is blocked because "${host}" is not listed under Firebase Console > Authentication > Settings > Authorized domains.`;
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return `Redirect URL for "${host}" is not authorized in Firebase Console > Authentication > Settings > Authorized domains.`;
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication > Sign-in method > Email/Password, or use Google sign-in below.';
    case 'auth/quota-exceeded':
      return 'Authentication quota has been temporarily exceeded. Please wait and try again later.';
    case 'auth/id-token-expired':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return 'Your session has expired. Please sign in again to continue.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Check your internet connection.';
    default:
      return error instanceof Error ? error.message : 'Unable to complete authentication right now.';
  }
}
