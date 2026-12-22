import type {
  EmergencyContact,
  EmergencyContactSlot,
  EmergencyContactType,
} from '../types/safety';
import { INDIA_EMERGENCY_HELPLINE, extractDigits } from './validation';

export interface PrimarySlotMeta {
  slot: EmergencyContactSlot;
  title: string;
  subtitle: string;
  allowsEmergency112: boolean;
}

export const PRIMARY_SLOT_CONFIG: readonly PrimarySlotMeta[] = [
  {
    slot: 1,
    title: 'Primary Contact 1',
    subtitle: 'Family / Trusted Person',
    allowsEmergency112: false,
  },
  {
    slot: 2,
    title: 'Primary Contact 2',
    subtitle: 'Family / Trusted Person',
    allowsEmergency112: false,
  },
  {
    slot: 3,
    title: 'Primary Contact 3',
    subtitle: 'Emergency Contact (112 or Trusted Person)',
    allowsEmergency112: true,
  },
] as const;

export function isEmergencyServiceContact(
  contact: Pick<EmergencyContact, 'contactType' | 'phone'> | null | undefined
): boolean {
  if (!contact) return false;
  if (contact.contactType === 'emergency_service') return true;
  return extractDigits(contact.phone) === INDIA_EMERGENCY_HELPLINE.number;
}

export function getEffectiveContactType(contact: EmergencyContact): EmergencyContactType {
  if (contact.contactType) return contact.contactType;
  if (extractDigits(contact.phone) === INDIA_EMERGENCY_HELPLINE.number) {
    return 'emergency_service';
  }
  const rel = contact.relationship.toLowerCase();
  if (
    rel.includes('mother') ||
    rel.includes('father') ||
    rel.includes('sister') ||
    rel.includes('brother') ||
    rel.includes('spouse') ||
    rel.includes('partner') ||
    rel.includes('family') ||
    rel.includes('guardian') ||
    rel.includes('parent')
  ) {
    return 'family';
  }
  return 'trusted_person';
}

export function getContactTypeLabel(type: EmergencyContactType): string {
  switch (type) {
    case 'emergency_service':
      return 'Official Emergency Service';
    case 'family':
      return 'Family Member';
    case 'trusted_person':
      return 'Trusted Person';
  }
}

export interface ResolvedContactSlots {
  slotMap: Record<EmergencyContactSlot, EmergencyContact | null>;
  primaryList: EmergencyContact[];
  trustedPrimaryList: EmergencyContact[];
  emergencyServiceContact: EmergencyContact | null;
  secondaryContacts: EmergencyContact[];
  configuredCount: number;
}

/**
 * Resolves any list of saved contacts (including legacy records without explicit `slot`)
 * into exactly 3 Primary Emergency Contact slots without dropping existing user records.
 */
export function resolvePrimaryContactSlots(contacts: EmergencyContact[]): ResolvedContactSlots {
  const slotMap: Record<EmergencyContactSlot, EmergencyContact | null> = {
    1: null,
    2: null,
    3: null,
  };
  const assignedIds = new Set<string>();

  const sorted = [...contacts].sort(
    (a, b) =>
      Number(b.isPrimary) - Number(a.isPrimary) ||
      (a.slot ?? 99) - (b.slot ?? 99) ||
      a.priority - b.priority ||
      (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0)
  );

  // Pass 1: honor explicit valid slots on primary contacts (emergency 112 always prefers slot 3)
  for (const contact of sorted) {
    if (!contact.isPrimary) continue;
    if (isEmergencyServiceContact(contact)) {
      if (!slotMap[3]) {
        slotMap[3] = contact;
        assignedIds.add(contact.id);
      }
      continue;
    }
    if (contact.slot === 1 || contact.slot === 2 || contact.slot === 3) {
      if (!slotMap[contact.slot]) {
        slotMap[contact.slot] = contact;
        assignedIds.add(contact.id);
      }
    }
  }

  // Pass 2: place remaining legacy primary contacts into open slots (1, 2, then 3)
  for (const contact of sorted) {
    if (!contact.isPrimary || assignedIds.has(contact.id)) continue;
    if (isEmergencyServiceContact(contact)) continue;
    const openSlot = ([1, 2, 3] as EmergencyContactSlot[]).find((s) => slotMap[s] === null);
    if (openSlot) {
      slotMap[openSlot] = contact;
      assignedIds.add(contact.id);
    }
  }

  const secondaryContacts = sorted.filter((c) => !assignedIds.has(c.id));
  const primaryList = ([1, 2, 3] as EmergencyContactSlot[])
    .map((s) => slotMap[s])
    .filter((c): c is EmergencyContact => c !== null);

  const trustedPrimaryList = primaryList.filter((c) => !isEmergencyServiceContact(c));
  const emergencyServiceContact =
    primaryList.find((c) => isEmergencyServiceContact(c)) ?? null;

  return {
    slotMap,
    primaryList,
    trustedPrimaryList,
    emergencyServiceContact,
    secondaryContacts,
    configuredCount: primaryList.length,
  };
}

export function buildEmergency112Payload(): Omit<
  EmergencyContact,
  'id' | 'ownerId' | 'createdAtMs'
> {
  return {
    name: INDIA_EMERGENCY_HELPLINE.name,
    relationship: INDIA_EMERGENCY_HELPLINE.relationship,
    phone: INDIA_EMERGENCY_HELPLINE.number,
    email: '',
    isPrimary: true,
    priority: 3,
    notes: INDIA_EMERGENCY_HELPLINE.notes,
    contactType: 'emergency_service',
    slot: 3,
  };
}
