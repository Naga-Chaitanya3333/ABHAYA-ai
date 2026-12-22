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
  return PHONE_REGEX.test(cleaned) && cleaned.length <= FIELD_LIMITS.mobile && digits.length >= 5;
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

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestampMs).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimestamp(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString('en-IN', {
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
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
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
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Use Google sign-in below, or enable Email/Password under Firebase Authentication > Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Check your internet connection.';
    default:
      return error instanceof Error ? error.message : 'Unable to complete authentication right now.';
  }
}
