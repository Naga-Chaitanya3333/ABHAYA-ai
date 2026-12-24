import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearCrashEvents,
  createSanitizedCrashEvent,
  getRecentCrashEvents,
  redactSensitiveText,
  reportCrash,
} from '../src/utils/crashReporter';
import {
  classifyHttpStatus,
  isRetryableHttpStatus,
  resilientFetch,
} from '../src/utils/network';
import {
  canClaimDelivered,
  createSosRequestId,
  isTransientCloudError,
  shouldAllowSosTrigger,
} from '../src/utils/sosReliability';
import {
  classifyLocationAccuracy,
  getGeoErrorInfo,
  validateCoordinates,
} from '../src/utils/locationHelpers';
import {
  getFirebaseAuthErrorMessage,
  getIndianPhoneComparisonKey,
  toSmsHref,
  toTelHref,
  toWhatsAppHref,
  validateIndianPhone,
} from '../src/utils/validation';
import { buildEmergency112Payload, isEmergencyServiceContact } from '../src/utils/contactSlots';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from '../src/i18n/languages';
import { ENGLISH_STRINGS, translate } from '../src/i18n/translations';
import { BN_TRANSLATIONS } from '../src/i18n/locales/bn';
import { GU_TRANSLATIONS } from '../src/i18n/locales/gu';
import { KN_TRANSLATIONS } from '../src/i18n/locales/kn';
import { ML_TRANSLATIONS } from '../src/i18n/locales/ml';
import { MR_TRANSLATIONS } from '../src/i18n/locales/mr';
import { OR_TRANSLATIONS } from '../src/i18n/locales/or';
import { PA_TRANSLATIONS } from '../src/i18n/locales/pa';
import { TA_TRANSLATIONS } from '../src/i18n/locales/ta';
import { UR_TRANSLATIONS } from '../src/i18n/locales/ur';

// ---------------------------------------------------------------------------
// 1. Crash Monitoring & PII/Secret Redaction
// ---------------------------------------------------------------------------
test('redactSensitiveText removes passwords, tokens, keys, emails, phones, coords, and query strings', () => {
  const raw =
    'Auth failed for user@example.com phone=+91 9876543210 password=SuperSecret123 Bearer abcdefghij1234567890 api_key:AIzaSyDummyKeyValue1234567890 at 17.38504, 78.48667 https://example.com/api?token=secret';
  const cleaned = redactSensitiveText(raw, 600);
  assert.ok(!cleaned.includes('user@example.com'));
  assert.ok(!cleaned.includes('9876543210'));
  assert.ok(!cleaned.includes('SuperSecret123'));
  assert.ok(!cleaned.includes('abcdefghij1234567890'));
  assert.ok(!cleaned.includes('AIzaSyDummyKeyValue1234567890'));
  assert.ok(!cleaned.includes('17.38504'));
  assert.ok(!cleaned.includes('token=secret'));
  assert.ok(cleaned.includes('[EMAIL_REDACTED]'));
  assert.ok(cleaned.includes('[PHONE_REDACTED]'));
  assert.ok(cleaned.includes('[COORDS_REDACTED]'));
  assert.ok(cleaned.includes('[REDACTED]'));
});

test('crash reporter caps ring buffer at 25 sanitized events', () => {
  clearCrashEvents();
  for (let i = 0; i < 32; i++) {
    reportCrash('warn', 'test', new Error(`Sample error ${i} email=person${i}@test.com`));
  }
  const events = getRecentCrashEvents();
  assert.equal(events.length, 25);
  assert.ok(events[0].message.includes('[EMAIL_REDACTED]'));
  assert.ok(!events[0].message.includes('person31@test.com'));

  const evt = createSanitizedCrashEvent('error', 'unit', new Error('Boom password="abc"'));
  assert.ok(!evt.message.includes('abc'));
  clearCrashEvents();
});

// ---------------------------------------------------------------------------
// 2. Network Reliability & Safe Retry
// ---------------------------------------------------------------------------
test('classifyHttpStatus and isRetryableHttpStatus distinguish error categories accurately', () => {
  assert.equal(classifyHttpStatus(401), 'unauthorized');
  assert.equal(classifyHttpStatus(403), 'forbidden');
  assert.equal(classifyHttpStatus(404), 'not_found');
  assert.equal(classifyHttpStatus(429), 'rate_limited');
  assert.equal(classifyHttpStatus(503), 'unavailable');
  assert.equal(classifyHttpStatus(500), 'server_error');
  assert.equal(isRetryableHttpStatus(503), true);
  assert.equal(isRetryableHttpStatus(429), true);
  assert.equal(isRetryableHttpStatus(400), false);
  assert.equal(isRetryableHttpStatus(401), false);
  assert.equal(isRetryableHttpStatus(403), false);
});

test('resilientFetch retries transient 503 on GET and recovers', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) return new Response(JSON.stringify({ ok: false }), { status: 503 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await resilientFetch('https://example.test/health', {
      method: 'GET',
      retries: 2,
      retryDelayMs: 5,
      timeoutMs: 1000,
    });
    assert.equal(res.status, 200);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resilientFetch never retries non-retryable 401 or non-idempotent POST by default', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }) as typeof fetch;
  try {
    const res = await resilientFetch('https://example.test/private', {
      method: 'GET',
      retries: 3,
      retryDelayMs: 5,
    });
    assert.equal(res.status, 401);
    assert.equal(calls, 1);

    calls = 0;
    await resilientFetch('https://example.test/mutate', {
      method: 'POST',
      retries: 3,
      retryDelayMs: 5,
    });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ---------------------------------------------------------------------------
// 3. SOS Reliability (Simulated only — NEVER real emergency calls)
// ---------------------------------------------------------------------------
test('createSosRequestId produces unique Firestore-safe idempotent IDs', () => {
  const id1 = createSosRequestId(1700000000000, 'abc123');
  const id2 = createSosRequestId(1700000000000, 'xyz789');
  assert.match(id1, /^sos_[0-9]+_[a-zA-Z0-9]+$/);
  assert.notEqual(id1, id2);
});

test('shouldAllowSosTrigger blocks duplicates, active countdown, in-flight, and rapid double-taps', () => {
  assert.deepEqual(
    shouldAllowSosTrigger({
      hasActiveSos: true,
      countdownActive: false,
      isActivating: false,
      lastTriggerAtMs: 0,
      nowMs: 10_000,
    }),
    { allowed: false, reason: 'already_active' }
  );
  assert.deepEqual(
    shouldAllowSosTrigger({
      hasActiveSos: false,
      countdownActive: true,
      isActivating: false,
      lastTriggerAtMs: 0,
      nowMs: 10_000,
    }),
    { allowed: false, reason: 'countdown_active' }
  );
  assert.deepEqual(
    shouldAllowSosTrigger({
      hasActiveSos: false,
      countdownActive: false,
      isActivating: true,
      lastTriggerAtMs: 0,
      nowMs: 10_000,
    }),
    { allowed: false, reason: 'in_flight' }
  );
  assert.deepEqual(
    shouldAllowSosTrigger({
      hasActiveSos: false,
      countdownActive: false,
      isActivating: false,
      lastTriggerAtMs: 9_000,
      nowMs: 10_000,
    }),
    { allowed: false, reason: 'debounced' }
  );
  assert.deepEqual(
    shouldAllowSosTrigger({
      hasActiveSos: false,
      countdownActive: false,
      isActivating: false,
      lastTriggerAtMs: 5_000,
      nowMs: 10_000,
    }),
    { allowed: true }
  );
});

test('canClaimDelivered strictly requires explicit user confirmation', () => {
  assert.equal(canClaimDelivered(undefined), false);
  assert.equal(canClaimDelivered('not_initiated'), false);
  assert.equal(canClaimDelivered('dialer_opened'), false);
  assert.equal(canClaimDelivered('sms_draft_opened'), false);
  assert.equal(canClaimDelivered('whatsapp_opened'), false);
  assert.equal(canClaimDelivered('user_confirmed'), true);
});

test('isTransientCloudError distinguishes retryable network errors from permission errors', () => {
  assert.equal(isTransientCloudError({ code: 'unavailable' }), true);
  assert.equal(isTransientCloudError({ code: 'deadline-exceeded' }), true);
  assert.equal(isTransientCloudError({ code: 'permission-denied' }), false);
  assert.equal(isTransientCloudError({ code: 'unauthenticated' }), false);
});

// ---------------------------------------------------------------------------
// 4. Auth & Session Error Handling
// ---------------------------------------------------------------------------
test('getFirebaseAuthErrorMessage handles expired sessions, weak passwords, and invalid credentials', () => {
  assert.match(getFirebaseAuthErrorMessage({ code: 'auth/id-token-expired' }), /session has expired/i);
  assert.match(getFirebaseAuthErrorMessage({ code: 'auth/user-token-expired' }), /session has expired/i);
  assert.match(getFirebaseAuthErrorMessage({ code: 'auth/requires-recent-login' }), /session has expired/i);
  assert.match(getFirebaseAuthErrorMessage({ code: 'auth/weak-password' }), /stronger password/i);
  assert.match(getFirebaseAuthErrorMessage({ code: 'auth/invalid-credential' }), /Incorrect email or password/i);
});

// ---------------------------------------------------------------------------
// 5. Location Reliability
// ---------------------------------------------------------------------------
test('validateCoordinates rejects out-of-range and NaN coordinates', () => {
  assert.equal(validateCoordinates(17.385, 78.4867, 25.4).valid, true);
  assert.equal(validateCoordinates(17.385, 78.4867, 25.4).accuracy, 25);
  assert.equal(validateCoordinates(95, 78.4867).valid, false);
  assert.equal(validateCoordinates(17.385, 200).valid, false);
  assert.equal(validateCoordinates(Number.NaN, 78.4867).valid, false);
});

test('classifyLocationAccuracy and getGeoErrorInfo flag poor accuracy and error codes', () => {
  assert.equal(classifyLocationAccuracy(18), 'good');
  assert.equal(classifyLocationAccuracy(90), 'fair');
  assert.equal(classifyLocationAccuracy(220), 'poor');
  assert.equal(classifyLocationAccuracy(0), 'unknown');
  assert.equal(getGeoErrorInfo(1).status, 'denied');
  assert.equal(getGeoErrorInfo(2).status, 'unavailable');
  assert.equal(getGeoErrorInfo(3).status, 'error');
});

// ---------------------------------------------------------------------------
// 6. Trusted Contacts & Emergency Handoff URI Safety
// ---------------------------------------------------------------------------
test('trusted contact validation enforces Indian numbers and keeps 112 isolated as emergency service', () => {
  assert.equal(validateIndianPhone('9876543210').valid, true);
  assert.equal(validateIndianPhone('+91 98765 43210').valid, true);
  assert.equal(validateIndianPhone('12345').valid, false);
  assert.equal(getIndianPhoneComparisonKey('+91 98765 43210'), getIndianPhoneComparisonKey('09876543210'));

  const payload = buildEmergency112Payload();
  assert.equal(payload.phone, '112');
  assert.equal(payload.slot, 3);
  assert.equal(payload.contactType, 'emergency_service');
  assert.equal(
    isEmergencyServiceContact({
      phone: payload.phone,
      contactType: 'emergency_service',
    }),
    true
  );

  assert.equal(toTelHref('112'), 'tel:112');
  assert.ok(toSmsHref(['+919876543210'], 'Test alert').startsWith('sms:+919876543210?body='));
  assert.ok(toWhatsAppHref('9876543210', 'Test alert').includes('https://wa.me/919876543210?text='));
});

// ---------------------------------------------------------------------------
// 7. Language Switching & 12-Locale Coverage
// ---------------------------------------------------------------------------
test('all 12 full languages are supported, Urdu is RTL, and key flows are translated', () => {
  assert.ok(SUPPORTED_LANGUAGES.length >= 12);
  const codes = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));
  for (const required of ['en', 'hi', 'te', 'ta', 'kn', 'ml', 'mr', 'bn', 'gu', 'pa', 'or', 'ur']) {
    assert.ok(codes.has(required as never), `Missing language code: ${required}`);
  }
  assert.equal(getLanguageMeta('ur').dir, 'rtl');
  assert.equal(getLanguageMeta('en').dir, 'ltr');

  const keyCount = Object.keys(ENGLISH_STRINGS).length;
  const externalBundles = [
    BN_TRANSLATIONS,
    GU_TRANSLATIONS,
    KN_TRANSLATIONS,
    ML_TRANSLATIONS,
    MR_TRANSLATIONS,
    OR_TRANSLATIONS,
    PA_TRANSLATIONS,
    TA_TRANSLATIONS,
    UR_TRANSLATIONS,
  ];
  for (const bundle of externalBundles) {
    assert.equal(Object.keys(bundle).length, keyCount);
  }

  assert.notEqual(translate('te', 'sosButtonLabel'), '');
  assert.notEqual(translate('hi', 'sosButtonLabel'), '');
  assert.notEqual(translate('en', 'adminTabHealth'), '');
});
