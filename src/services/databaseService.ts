import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { LanguageCode } from '../i18n/languages';
import type {
  ActivityCategory,
  ActivityLogRecord,
  CheckinStatus,
  EmergencyContact,
  LocationShareRecord,
  LocationShareStatus,
  MedicalCard,
  SafetyCheckinRecord,
  SosAlertRecord,
  SosStatus,
  SosTriggerMethod,
  TransportMode,
  UserProfile,
} from '../types/safety';
import {
  FIELD_LIMITS,
  clampString,
  safeId,
  sanitizePhone,
} from '../utils/validation';
import { OperationType, db, handleFirestoreError } from './firebase';

function toMillis(value: unknown, fallback = Date.now()): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const seconds = Number((value as { seconds: unknown }).seconds);
    if (Number.isFinite(seconds)) return seconds * 1000;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// User Profile & Preferences
// ---------------------------------------------------------------------------
export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      fullName: String(data.fullName ?? ''),
      email: String(data.email ?? ''),
      mobile: String(data.mobile ?? ''),
      city: String(data.city ?? ''),
      district: typeof data.district === 'string' ? data.district : '',
      state: String(data.state ?? ''),
      preferredLanguage: (typeof data.preferredLanguage === 'string'
        ? data.preferredLanguage
        : 'en') as LanguageCode,
      role: 'user',
      shareLocationInSos: Boolean(data.shareLocationInSos ?? true),
      includeMedicalInSos: Boolean(data.includeMedicalInSos ?? true),
      autoSirenOnSos: Boolean(data.autoSirenOnSos ?? false),
      defaultCheckinMinutes: Number(data.defaultCheckinMinutes ?? 30),
      sosCountdownSeconds: Number(data.sosCountdownSeconds ?? 3),
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(input: {
  uid: string;
  fullName: string;
  email: string;
  mobile?: string;
  city?: string;
  district?: string;
  state?: string;
  preferredLanguage?: LanguageCode;
}): Promise<UserProfile> {
  const path = `users/${input.uid}`;
  const payload = {
    uid: input.uid,
    fullName: clampString(input.fullName || 'ABHAYA User', FIELD_LIMITS.fullName),
    email: clampString(input.email, FIELD_LIMITS.email),
    mobile: sanitizePhone(input.mobile ?? ''),
    city: clampString(input.city ?? '', FIELD_LIMITS.city),
    district: clampString(input.district ?? '', FIELD_LIMITS.city),
    state: clampString(input.state ?? '', FIELD_LIMITS.state),
    preferredLanguage: clampString(input.preferredLanguage ?? 'en', 10) as LanguageCode,
    role: 'user' as const,
    shareLocationInSos: true,
    includeMedicalInSos: true,
    autoSirenOnSos: false,
    defaultCheckinMinutes: 30,
    sosCountdownSeconds: 3,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', input.uid), payload);
    return { ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfileDetails(
  uid: string,
  details: { fullName: string; mobile: string; city: string; district: string; state: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: clampString(details.fullName || 'ABHAYA User', FIELD_LIMITS.fullName),
      mobile: sanitizePhone(details.mobile),
      city: clampString(details.city, FIELD_LIMITS.city),
      district: clampString(details.district, FIELD_LIMITS.city),
      state: clampString(details.state, FIELD_LIMITS.state),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPreferredLanguage(
  uid: string,
  preferredLanguage: LanguageCode
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredLanguage: clampString(preferredLanguage, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPrivacySettings(
  uid: string,
  settings: {
    shareLocationInSos: boolean;
    includeMedicalInSos: boolean;
    autoSirenOnSos: boolean;
    defaultCheckinMinutes: number;
    sosCountdownSeconds: number;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      shareLocationInSos: Boolean(settings.shareLocationInSos),
      includeMedicalInSos: Boolean(settings.includeMedicalInSos),
      autoSirenOnSos: Boolean(settings.autoSirenOnSos),
      defaultCheckinMinutes: Math.min(240, Math.max(5, Math.round(settings.defaultCheckinMinutes))),
      sosCountdownSeconds: Math.min(10, Math.max(0, Math.round(settings.sosCountdownSeconds))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Private Medical Card
// ---------------------------------------------------------------------------
export async function fetchMedicalCard(uid: string): Promise<MedicalCard | null> {
  const path = `users/${uid}/private/medical`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'medical'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ownerId: uid,
      bloodType: (data.bloodType ?? '') as MedicalCard['bloodType'],
      allergies: String(data.allergies ?? ''),
      medications: String(data.medications ?? ''),
      conditions: String(data.conditions ?? ''),
      homeAddress: String(data.homeAddress ?? ''),
      emergencyNote: String(data.emergencyNote ?? ''),
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveMedicalCard(uid: string, card: Omit<MedicalCard, 'ownerId' | 'updatedAt'>): Promise<void> {
  const path = `users/${uid}/private/medical`;
  const ref = doc(db, 'users', uid, 'private', 'medical');
  try {
    const existing = await getDoc(ref);
    const payload = {
      ownerId: uid,
      bloodType: card.bloodType,
      allergies: clampString(card.allergies, FIELD_LIMITS.medicalText),
      medications: clampString(card.medications, FIELD_LIMITS.medicalText),
      conditions: clampString(card.conditions, FIELD_LIMITS.medicalText),
      homeAddress: clampString(card.homeAddress, FIELD_LIMITS.medicalText),
      emergencyNote: clampString(card.emergencyNote, FIELD_LIMITS.emergencyNote),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, {
        bloodType: payload.bloodType,
        allergies: payload.allergies,
        medications: payload.medications,
        conditions: payload.conditions,
        homeAddress: payload.homeAddress,
        emergencyNote: payload.emergencyNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Trusted Emergency Contacts
// ---------------------------------------------------------------------------
export async function listContacts(uid: string): Promise<EmergencyContact[]> {
  const path = `users/${uid}/contacts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'contacts'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawSlot = Number(data.slot);
        const slot =
          rawSlot === 1 || rawSlot === 2 || rawSlot === 3
            ? (rawSlot as 1 | 2 | 3)
            : undefined;
        const rawType = data.contactType;
        const contactType =
          rawType === 'family' || rawType === 'trusted_person' || rawType === 'emergency_service'
            ? rawType
            : undefined;
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          name: String(data.name ?? ''),
          relationship: String(data.relationship ?? ''),
          phone: String(data.phone ?? ''),
          email: String(data.email ?? ''),
          isPrimary: Boolean(data.isPrimary),
          priority: Number(data.priority ?? 1),
          notes: String(data.notes ?? ''),
          ...(contactType ? { contactType } : {}),
          ...(slot ? { slot } : {}),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort(
        (a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) ||
          (a.slot ?? 99) - (b.slot ?? 99) ||
          a.priority - b.priority
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createContact(
  uid: string,
  input: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAtMs'>
): Promise<EmergencyContact> {
  const id = safeId('cnt');
  const path = `users/${uid}/contacts/${id}`;
  const isEmergency = input.contactType === 'emergency_service';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clampString(input.name, FIELD_LIMITS.contactName),
    relationship: clampString(
      input.relationship || (isEmergency ? 'Emergency Service' : 'Family'),
      FIELD_LIMITS.relationship
    ),
    phone: isEmergency ? '112' : sanitizePhone(input.phone),
    email: isEmergency ? '' : clampString(input.email, FIELD_LIMITS.email),
    isPrimary: Boolean(input.isPrimary),
    priority: Math.min(10, Math.max(1, Math.round(input.priority || 1))),
    notes: clampString(input.notes, FIELD_LIMITS.contactNotes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (
    input.contactType === 'family' ||
    input.contactType === 'trusted_person' ||
    input.contactType === 'emergency_service'
  ) {
    payload.contactType = input.contactType;
  }
  if (input.slot === 1 || input.slot === 2 || input.slot === 3) {
    payload.slot = input.slot;
  }
  try {
    await setDoc(doc(db, 'users', uid, 'contacts', id), payload);
    return {
      id,
      ownerId: uid,
      name: String(payload.name),
      relationship: String(payload.relationship),
      phone: String(payload.phone),
      email: String(payload.email),
      isPrimary: Boolean(payload.isPrimary),
      priority: Number(payload.priority),
      notes: String(payload.notes),
      ...(payload.contactType ? { contactType: payload.contactType as EmergencyContact['contactType'] } : {}),
      ...(payload.slot ? { slot: payload.slot as EmergencyContact['slot'] } : {}),
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContact(
  uid: string,
  contactId: string,
  input: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAtMs'>
): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  const isEmergency = input.contactType === 'emergency_service';
  const payload: Record<string, unknown> = {
    name: clampString(input.name, FIELD_LIMITS.contactName),
    relationship: clampString(
      input.relationship || (isEmergency ? 'Emergency Service' : 'Family'),
      FIELD_LIMITS.relationship
    ),
    phone: isEmergency ? '112' : sanitizePhone(input.phone),
    email: isEmergency ? '' : clampString(input.email, FIELD_LIMITS.email),
    isPrimary: Boolean(input.isPrimary),
    priority: Math.min(10, Math.max(1, Math.round(input.priority || 1))),
    notes: clampString(input.notes, FIELD_LIMITS.contactNotes),
    updatedAt: serverTimestamp(),
  };
  if (
    input.contactType === 'family' ||
    input.contactType === 'trusted_person' ||
    input.contactType === 'emergency_service'
  ) {
    payload.contactType = input.contactType;
  }
  if (input.slot === 1 || input.slot === 2 || input.slot === 3) {
    payload.slot = input.slot;
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'contacts', contactId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setContactPrimary(
  uid: string,
  contactId: string,
  isPrimary: boolean,
  slot?: 1 | 2 | 3
): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  const updateData: Record<string, unknown> = {
    isPrimary,
    updatedAt: serverTimestamp(),
  };
  if (slot === 1 || slot === 2 || slot === 3) {
    updateData.slot = slot;
    updateData.priority = slot;
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'contacts', contactId), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContact(uid: string, contactId: string): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'contacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// SOS Alerts
// ---------------------------------------------------------------------------
export async function listSosAlerts(uid: string): Promise<SosAlertRecord[]> {
  const path = `users/${uid}/sosAlerts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'sosAlerts'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          status: (data.status ?? 'active') as SosStatus,
          triggerMethod: (data.triggerMethod ?? 'button') as SosTriggerMethod,
          latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
          longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
          accuracy: typeof data.accuracy === 'number' ? data.accuracy : undefined,
          addressNote: String(data.addressNote ?? ''),
          messageSent: String(data.messageSent ?? ''),
          contactsNotifiedCount: Number(data.contactsNotifiedCount ?? 0),
          resolutionNote: String(data.resolutionNote ?? ''),
          createdAtMs: toMillis(data.createdAt),
          resolvedAtMs: data.resolvedAt ? toMillis(data.resolvedAt) : undefined,
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 30);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSosAlert(
  uid: string,
  input: {
    id?: string;
    triggerMethod: SosTriggerMethod;
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    addressNote: string;
    messageSent: string;
    contactsNotifiedCount: number;
  }
): Promise<SosAlertRecord> {
  const safeRequestedId =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id) ? input.id : safeId('sos');
  const id = safeRequestedId;
  const path = `users/${uid}/sosAlerts/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    status: 'active',
    triggerMethod: input.triggerMethod,
    addressNote: clampString(input.addressNote, FIELD_LIMITS.addressNote),
    messageSent: clampString(input.messageSent, FIELD_LIMITS.messageSent),
    contactsNotifiedCount: Math.min(50, Math.max(0, Math.round(input.contactsNotifiedCount))),
    resolutionNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof input.latitude === 'number' && Number.isFinite(input.latitude)) {
    payload.latitude = Math.max(-90, Math.min(90, input.latitude));
  }
  if (typeof input.longitude === 'number' && Number.isFinite(input.longitude)) {
    payload.longitude = Math.max(-180, Math.min(180, input.longitude));
  }
  if (typeof input.accuracy === 'number' && Number.isFinite(input.accuracy) && input.accuracy >= 0) {
    payload.accuracy = Math.min(100000, input.accuracy);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'sosAlerts', id), payload);
    return {
      id,
      ownerId: uid,
      status: 'active',
      triggerMethod: input.triggerMethod,
      latitude: payload.latitude as number | undefined,
      longitude: payload.longitude as number | undefined,
      accuracy: payload.accuracy as number | undefined,
      addressNote: String(payload.addressNote),
      messageSent: String(payload.messageSent),
      contactsNotifiedCount: Number(payload.contactsNotifiedCount),
      resolutionNote: '',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateActiveSosLocation(
  uid: string,
  alertId: string,
  coords: { latitude: number; longitude: number; accuracy?: number; messageSent: string }
): Promise<void> {
  const path = `users/${uid}/sosAlerts/${alertId}`;
  const updateData: Record<string, unknown> = {
    latitude: Math.max(-90, Math.min(90, coords.latitude)),
    longitude: Math.max(-180, Math.min(180, coords.longitude)),
    messageSent: clampString(coords.messageSent, FIELD_LIMITS.messageSent),
    updatedAt: serverTimestamp(),
  };
  if (typeof coords.accuracy === 'number' && Number.isFinite(coords.accuracy) && coords.accuracy >= 0) {
    updateData.accuracy = Math.min(100000, coords.accuracy);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'sosAlerts', alertId), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveSosAlert(
  uid: string,
  alertId: string,
  status: 'resolved' | 'false_alarm',
  resolutionNote: string
): Promise<void> {
  const path = `users/${uid}/sosAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'sosAlerts', alertId), {
      status,
      resolutionNote: clampString(resolutionNote, FIELD_LIMITS.resolutionNote),
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Timed Safety Check-ins
// ---------------------------------------------------------------------------
export async function listCheckins(uid: string): Promise<SafetyCheckinRecord[]> {
  const path = `users/${uid}/checkins`;
  try {
    const q = query(
      collection(db, 'users', uid, 'checkins'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          destination: String(data.destination ?? ''),
          transportMode: (data.transportMode ?? 'walking') as TransportMode,
          durationMinutes: Number(data.durationMinutes ?? 30),
          buddyContactName: String(data.buddyContactName ?? ''),
          buddyContactPhone: String(data.buddyContactPhone ?? ''),
          status: (data.status ?? 'active') as CheckinStatus,
          notes: String(data.notes ?? ''),
          dueAtMs: Number(data.dueAtMs ?? Date.now()),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 30);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCheckin(
  uid: string,
  input: {
    destination: string;
    transportMode: TransportMode;
    durationMinutes: number;
    buddyContactName: string;
    buddyContactPhone: string;
    notes: string;
  }
): Promise<SafetyCheckinRecord> {
  const id = safeId('chk');
  const path = `users/${uid}/checkins/${id}`;
  const durationMinutes = Math.min(240, Math.max(5, Math.round(input.durationMinutes)));
  const dueAtMs = Date.now() + durationMinutes * 60 * 1000;
  const payload = {
    ownerId: uid,
    destination: clampString(input.destination, FIELD_LIMITS.destination),
    transportMode: input.transportMode,
    durationMinutes,
    buddyContactName: clampString(input.buddyContactName, FIELD_LIMITS.contactName),
    buddyContactPhone: sanitizePhone(input.buddyContactPhone),
    status: 'active' as const,
    notes: clampString(input.notes, FIELD_LIMITS.checkinNotes),
    dueAtMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'checkins', id), payload);
    return {
      ...payload,
      id,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCheckinProgress(
  uid: string,
  checkinId: string,
  update: { status: 'active' | 'overdue'; dueAtMs: number; durationMinutes: number; notes: string }
): Promise<void> {
  const path = `users/${uid}/checkins/${checkinId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'checkins', checkinId), {
      status: update.status,
      dueAtMs: Math.max(1, Math.round(update.dueAtMs)),
      durationMinutes: Math.min(240, Math.max(5, Math.round(update.durationMinutes))),
      notes: clampString(update.notes, FIELD_LIMITS.checkinNotes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function finalizeCheckin(
  uid: string,
  checkinId: string,
  status: 'safe' | 'escalated' | 'cancelled',
  notes: string
): Promise<void> {
  const path = `users/${uid}/checkins/${checkinId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'checkins', checkinId), {
      status,
      notes: clampString(notes, FIELD_LIMITS.checkinNotes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Consent-Based Location Sharing Sessions
// ---------------------------------------------------------------------------
export async function listLocationShares(uid: string): Promise<LocationShareRecord[]> {
  const path = `users/${uid}/locationShares`;
  try {
    const q = query(
      collection(db, 'users', uid, 'locationShares'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          label: String(data.label ?? 'Location share'),
          status: (data.status ?? 'stopped') as LocationShareStatus,
          latitude: Number(data.latitude ?? 0),
          longitude: Number(data.longitude ?? 0),
          accuracy: Number(data.accuracy ?? 0),
          destinationName: String(data.destinationName ?? ''),
          destinationLat: typeof data.destinationLat === 'number' ? data.destinationLat : undefined,
          destinationLng: typeof data.destinationLng === 'number' ? data.destinationLng : undefined,
          sharedWithSummary: String(data.sharedWithSummary ?? ''),
          reminderMinutes: Number(data.reminderMinutes ?? 0),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
          endedAtMs: data.endedAt ? toMillis(data.endedAt) : undefined,
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 25);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createLocationShare(
  uid: string,
  input: {
    label: string;
    latitude: number;
    longitude: number;
    accuracy: number;
    destinationName: string;
    destinationLat?: number;
    destinationLng?: number;
    sharedWithSummary: string;
    reminderMinutes: number;
  }
): Promise<LocationShareRecord> {
  const id = safeId('loc');
  const path = `users/${uid}/locationShares/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    label: clampString(input.label || 'Live location session', 120),
    status: 'active',
    latitude: Math.max(-90, Math.min(90, input.latitude)),
    longitude: Math.max(-180, Math.min(180, input.longitude)),
    accuracy: Math.max(0, Math.min(100000, Math.round(input.accuracy))),
    destinationName: clampString(input.destinationName, 160),
    sharedWithSummary: clampString(input.sharedWithSummary, 300),
    reminderMinutes: Math.max(0, Math.min(120, Math.round(input.reminderMinutes))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof input.destinationLat === 'number' && Number.isFinite(input.destinationLat)) {
    payload.destinationLat = Math.max(-90, Math.min(90, input.destinationLat));
  }
  if (typeof input.destinationLng === 'number' && Number.isFinite(input.destinationLng)) {
    payload.destinationLng = Math.max(-180, Math.min(180, input.destinationLng));
  }
  try {
    await setDoc(doc(db, 'users', uid, 'locationShares', id), payload);
    const now = Date.now();
    return {
      id,
      ownerId: uid,
      label: String(payload.label),
      status: 'active',
      latitude: Number(payload.latitude),
      longitude: Number(payload.longitude),
      accuracy: Number(payload.accuracy),
      destinationName: String(payload.destinationName),
      destinationLat: payload.destinationLat as number | undefined,
      destinationLng: payload.destinationLng as number | undefined,
      sharedWithSummary: String(payload.sharedWithSummary),
      reminderMinutes: Number(payload.reminderMinutes),
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLocationShareCoords(
  uid: string,
  shareId: string,
  coords: { latitude: number; longitude: number; accuracy: number }
): Promise<void> {
  const path = `users/${uid}/locationShares/${shareId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'locationShares', shareId), {
      latitude: Math.max(-90, Math.min(90, coords.latitude)),
      longitude: Math.max(-180, Math.min(180, coords.longitude)),
      accuracy: Math.max(0, Math.min(100000, Math.round(coords.accuracy))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function endLocationShare(
  uid: string,
  shareId: string,
  status: 'stopped' | 'completed'
): Promise<void> {
  const path = `users/${uid}/locationShares/${shareId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'locationShares', shareId), {
      status,
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLocationShare(uid: string, shareId: string): Promise<void> {
  const path = `users/${uid}/locationShares/${shareId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'locationShares', shareId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Recent Activity Log (Append-only)
// ---------------------------------------------------------------------------
export async function listActivity(uid: string): Promise<ActivityLogRecord[]> {
  const path = `users/${uid}/activity`;
  try {
    const q = query(
      collection(db, 'users', uid, 'activity'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          category: (data.category ?? 'account') as ActivityCategory,
          title: String(data.title ?? ''),
          detail: String(data.detail ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 30);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logActivity(
  uid: string,
  category: ActivityCategory,
  title: string,
  detail: string
): Promise<ActivityLogRecord> {
  const id = safeId('act');
  const path = `users/${uid}/activity/${id}`;
  const payload = {
    ownerId: uid,
    category,
    title: clampString(title, FIELD_LIMITS.activityTitle),
    detail: clampString(detail, FIELD_LIMITS.activityDetail),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'activity', id), payload);
    return {
      id,
      ownerId: uid,
      category,
      title: payload.title,
      detail: payload.detail,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
