import {
  AlertTriangle,
  Lock,
  MessageSquare,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { RELATIONSHIPS } from '../data/indiaData';
import type {
  EmergencyContact,
  EmergencyContactSlot,
  EmergencyContactType,
} from '../types/safety';
import {
  PRIMARY_SLOT_CONFIG,
  buildEmergency112Payload,
  getContactTypeLabel,
  getEffectiveContactType,
  isEmergencyServiceContact,
  resolvePrimaryContactSlots,
} from '../utils/contactSlots';
import {
  FIELD_LIMITS,
  INDIA_EMERGENCY_HELPLINE,
  isValidEmail,
  toSmsHref,
  toTelHref,
  toWhatsAppHref,
  validateIndianPhone,
} from '../utils/validation';

interface ContactPickerEntry {
  name?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select?: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<ContactPickerEntry[]>;
  };
}

interface ContactsViewProps {
  contacts: EmergencyContact[];
  isSignedIn: boolean;
  isVerified: boolean;
  onSaveContact: (
    data: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAtMs'>,
    editingId?: string
  ) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
  onAssignToSlot: (contactId: string, slot: EmergencyContactSlot) => Promise<void>;
  onOpenAuth?: () => void;
  defaultShareText: string;
}

const TRUSTED_RELATIONSHIPS = RELATIONSHIPS.filter(
  (r) => r.toLowerCase() !== 'emergency service'
);

export function ContactsView({
  contacts,
  isSignedIn,
  isVerified,
  onSaveContact,
  onDeleteContact,
  onAssignToSlot,
  onOpenAuth,
  defaultShareText,
}: ContactsViewProps) {
  const { slotMap, secondaryContacts, configuredCount } = useMemo(
    () => resolvePrimaryContactSlots(contacts),
    [contacts]
  );

  // Add/Edit Form state
  const [formSlot, setFormSlot] = useState<EmergencyContactSlot | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slot3Mode, setSlot3Mode] = useState<'emergency_112' | 'trusted_person'>('emergency_112');
  const [contactType, setContactType] = useState<Exclude<EmergencyContactType, 'emergency_service'>>('family');
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState<string>(TRUSTED_RELATIONSHIPS[0]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Inline remove confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Device Contact Picker consent dialog
  const [pickerConsentOpen, setPickerConsentOpen] = useState(false);
  const [pickerMessage, setPickerMessage] = useState('');
  const [pickerBusy, setPickerBusy] = useState(false);

  const cloudProtected = isSignedIn && isVerified;

  const isContactPickerSupported = () => {
    if (typeof navigator === 'undefined') return false;
    const nav = navigator as NavigatorWithContacts;
    return typeof nav.contacts?.select === 'function';
  };

  const resetFormFields = () => {
    setEditingId(null);
    setContactType('family');
    setRelationship(TRUSTED_RELATIONSHIPS[0]);
    setName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setError('');
    setPickerMessage('');
  };

  const openSlotAdd = (slot: EmergencyContactSlot) => {
    resetFormFields();
    setStatusNotice('');
    setFormSlot(slot);
    setSlot3Mode(slot === 3 ? 'emergency_112' : 'trusted_person');
  };

  const openSlotEdit = (contact: EmergencyContact, slot: EmergencyContactSlot) => {
    setStatusNotice('');
    setError('');
    setPickerMessage('');
    setEditingId(contact.id);
    setFormSlot(slot);
    if (slot === 3 && isEmergencyServiceContact(contact)) {
      setSlot3Mode('emergency_112');
      setName(INDIA_EMERGENCY_HELPLINE.name);
      setRelationship(INDIA_EMERGENCY_HELPLINE.relationship);
      setPhone(INDIA_EMERGENCY_HELPLINE.number);
      setEmail('');
      setNotes(contact.notes || INDIA_EMERGENCY_HELPLINE.notes);
    } else {
      setSlot3Mode('trusted_person');
      const eff = getEffectiveContactType(contact);
      setContactType(eff === 'family' ? 'family' : 'trusted_person');
      setName(contact.name);
      setRelationship(
        TRUSTED_RELATIONSHIPS.includes(contact.relationship as (typeof TRUSTED_RELATIONSHIPS)[number])
          ? contact.relationship
          : 'Other'
      );
      setPhone(contact.phone);
      setEmail(contact.email);
      setNotes(contact.notes);
    }
  };

  const closeForm = () => {
    setFormSlot(null);
    resetFormFields();
  };

  const handleSaveEmergency112 = async () => {
    setError('');
    setSaving(true);
    try {
      const payload = buildEmergency112Payload();
      const targetEditId = editingId ?? slotMap[3]?.id;
      await onSaveContact(payload, targetEditId);
      setStatusNotice('Primary Contact 3 set to official India Emergency Helpline 112.');
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save emergency contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formSlot) return;
    setError('');
    setStatusNotice('');

    if (formSlot === 3 && slot3Mode === 'emergency_112') {
      await handleSaveEmergency112();
      return;
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Please enter the contact name (at least 2 characters).');
      return;
    }

    const phoneResult = validateIndianPhone(phone, { allowEmergency112: false });
    if (!phoneResult.valid) {
      setError(phoneResult.error || 'Please enter a valid Indian phone number.');
      return;
    }

    if (!isValidEmail(email, false)) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }

    // Prevent saving the exact same phone number in multiple primary slots
    const incomingDigits = phoneResult.normalized.replace(/\D/g, '');
    const duplicateSlot = ([1, 2, 3] as EmergencyContactSlot[]).find((s) => {
      const existing = slotMap[s];
      if (!existing || existing.id === editingId || s === formSlot) return false;
      return existing.phone.replace(/\D/g, '') === incomingDigits;
    });
    if (duplicateSlot) {
      setError(
        `This phone number is already assigned to Primary Contact ${duplicateSlot}. Please choose a different trusted contact.`
      );
      return;
    }

    setSaving(true);
    try {
      const targetEditId = editingId ?? slotMap[formSlot]?.id;
      await onSaveContact(
        {
          name: trimmedName,
          relationship,
          phone: phoneResult.normalized,
          email: email.trim(),
          isPrimary: true,
          priority: formSlot,
          notes: notes.trim(),
          contactType,
          slot: formSlot,
        },
        targetEditId
      );
      setStatusNotice(`Primary Contact ${formSlot} (${trimmedName}) saved.`);
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (id: string, label: string) => {
    setError('');
    try {
      await onDeleteContact(id);
      setConfirmDeleteId(null);
      setStatusNotice(`${label} removed.`);
      if (editingId === id) closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove contact.');
    }
  };

  const handleRequestDeviceContact = async () => {
    setPickerConsentOpen(false);
    setPickerMessage('');
    if (!isContactPickerSupported()) {
      setPickerMessage(
        'Device contact picker is not supported in this browser (it works in Chrome/Edge on Android and select mobile browsers). Please enter the name and Indian phone number manually.'
      );
      return;
    }
    setPickerBusy(true);
    try {
      const nav = navigator as NavigatorWithContacts;
      const results = await nav.contacts!.select!(['name', 'tel'], { multiple: false });
      if (!results || results.length === 0) {
        setPickerMessage('No contact was selected.');
        return;
      }
      const entry = results[0];
      const pickedName = entry.name?.[0]?.trim() || '';
      const pickedPhone = entry.tel?.[0]?.trim() || '';
      if (pickedName) setName(pickedName.slice(0, FIELD_LIMITS.contactName));
      if (pickedPhone) {
        const checked = validateIndianPhone(pickedPhone, { allowEmergency112: false });
        if (checked.valid) {
          setPhone(checked.normalized);
          setPickerMessage(
            'Contact imported. Please verify the name, relationship, and phone number before saving.'
          );
        } else {
          setPhone(pickedPhone.slice(0, FIELD_LIMITS.mobile));
          setError(checked.error || 'Imported number does not look like a valid Indian phone number.');
        }
      } else {
        setPickerMessage('Selected contact has no phone number. Please enter an Indian phone number.');
      }
    } catch {
      setPickerMessage(
        'Permission to access device contacts was cancelled or unavailable. You can enter the contact details manually.'
      );
    } finally {
      setPickerBusy(false);
    }
  };

  const livePhoneCheck =
    phone.trim().length > 0 && !(formSlot === 3 && slot3Mode === 'emergency_112')
      ? validateIndianPhone(phone, { allowEmergency112: false })
      : null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-semibold text-white">Trusted contacts</h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/8 border border-white/12 text-xs font-mono tabular-nums text-slate-200">
              {configuredCount} / 3 configured
            </span>
          </div>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            Configure exactly <strong className="text-slate-200 font-medium">3 Primary Emergency Contacts</strong>.
            Slots 1 and 2 are for trusted family members or friends. Slot 3 lets you choose either
            the official <strong className="text-red-300 font-medium">India Emergency Helpline 112</strong> or
            a third trusted person.
          </p>
        </div>

        {/* Account Protection Indicator */}
        <div
          className={`rounded-xl px-4 py-2.5 border text-xs flex items-center gap-2.5 shrink-0 ${
            cloudProtected
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-100'
              : 'bg-[#111A2E] border-white/12 text-slate-300'
          }`}
        >
          {cloudProtected ? (
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Lock className="w-4 h-4 text-violet-300 shrink-0" />
          )}
          <div className="leading-snug">
            {cloudProtected ? (
              <span>Saved privately to your account (owner-only access)</span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Saved on this device only</span>
                {onOpenAuth && !isSignedIn && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="text-violet-300 hover:text-violet-200 underline underline-offset-4 font-medium"
                  >
                    Sign in to sync securely
                  </button>
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {statusNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-sm text-emerald-100 flex items-center justify-between gap-3"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice('')}
            aria-label="Dismiss notice"
            className="text-emerald-200 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Legend distinguishing Trusted Persons vs Official Emergency Services */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
        <div className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-violet-400" aria-hidden="true" />
          <span>
            <strong className="text-slate-200 font-medium">Trusted Person</strong> — personal family member, friend, or guardian
          </span>
        </div>
        <div className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500" aria-hidden="true" />
          <span>
            <strong className="text-red-200 font-medium">Official Emergency Service</strong> — India ERSS 112 (never dialed automatically)
          </span>
        </div>
      </div>

      {/* Exactly 3 Primary Emergency Contact Slots */}
      <section aria-label="Primary emergency contact slots" className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {PRIMARY_SLOT_CONFIG.map((meta) => {
          const contact = slotMap[meta.slot];
          const isEmergency = isEmergencyServiceContact(contact);
          const typeLabel = contact ? getContactTypeLabel(getEffectiveContactType(contact)) : '';
          const isEditingThis = formSlot === meta.slot;

          return (
            <article
              key={meta.slot}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 transition-colors ${
                contact && isEmergency
                  ? 'bg-red-950/25 border-red-500/45'
                  : isEditingThis
                    ? 'bg-[#152039] border-violet-400/60'
                    : contact
                      ? 'abhaya-panel border-white/12'
                      : 'bg-[#0F172A]/70 border-dashed border-white/18'
              }`}
            >
              <div className="space-y-4">
                {/* Slot Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {meta.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
                  </div>

                  {contact ? (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 inline-flex items-center gap-1 ${
                        isEmergency
                          ? 'bg-red-600/25 text-red-200 border border-red-500/40'
                          : 'bg-violet-500/15 text-violet-200 border border-violet-400/30'
                      }`}
                    >
                      {isEmergency ? (
                        <ShieldAlert className="w-3 h-3" />
                      ) : (
                        <Users className="w-3 h-3" />
                      )}
                      <span>{isEmergency ? 'Official Service' : typeLabel}</span>
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-white/5 text-slate-400 border border-white/10 shrink-0">
                      Empty
                    </span>
                  )}
                </div>

                {/* Slot Body */}
                {contact ? (
                  <div className="space-y-2 pt-1">
                    <h2 className="text-lg font-semibold text-white leading-snug">
                      {contact.name}
                    </h2>
                    <p
                      className={`text-base font-mono tabular-nums font-medium ${
                        isEmergency ? 'text-red-200' : 'text-slate-200'
                      }`}
                    >
                      {contact.phone}
                    </p>
                    <p className="text-xs text-slate-400">
                      {isEmergency ? '24×7 Toll-free · Police, Fire & Ambulance' : contact.relationship}
                    </p>
                    {(contact.notes || contact.email) && (
                      <p className="text-xs text-slate-400 leading-relaxed pt-1 border-t border-white/8">
                        {[contact.notes, contact.email].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {isEmergency && (
                      <p className="text-[11px] text-red-200/90 leading-relaxed flex items-start gap-1.5 pt-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          ABHAYA never calls or messages 112 automatically. Tap Call 112 below when you need emergency services.
                        </span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="py-5 space-y-2">
                    <p className="text-sm font-medium text-slate-200">
                      {meta.slot === 3
                        ? 'Choose 112 or a trusted person'
                        : 'No contact assigned yet'}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {meta.slot === 3
                        ? 'Assign India Emergency Helpline 112 for quick access, or add a third trusted family member or friend.'
                        : 'Add a trusted Indian mobile or landline number you want ready during SOS alerts.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Slot Actions */}
              {contact ? (
                <div className="space-y-2.5 pt-3 border-t border-white/8">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={toTelHref(contact.phone)}
                      className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        isEmergency
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {isEmergency ? (
                        <PhoneCall className="w-3.5 h-3.5" />
                      ) : (
                        <Phone className="w-3.5 h-3.5" />
                      )}
                      <span>{isEmergency ? 'Call 112' : 'Call'}</span>
                    </a>
                    {!isEmergency && (
                      <>
                        <a
                          href={toSmsHref([contact.phone], defaultShareText)}
                          className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>SMS</span>
                        </a>
                        <a
                          href={toWhatsAppHref(contact.phone, defaultShareText)}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>WhatsApp</span>
                        </a>
                      </>
                    )}
                  </div>

                  {confirmDeleteId === contact.id ? (
                    <div className="rounded-lg bg-red-950/55 border border-red-500/40 p-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-red-100">Remove this contact?</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(contact.id, contact.name)}
                          className="px-2.5 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/15 text-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openSlotEdit(contact, meta.slot)}
                        className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 py-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isEmergency ? 'Change / Edit' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(contact.id)}
                        aria-label={`Remove ${contact.name}`}
                        className="text-xs text-slate-400 hover:text-red-300 inline-flex items-center gap-1.5 py-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2 pt-3 border-t border-white/8">
                  <button
                    type="button"
                    onClick={() => openSlotAdd(meta.slot)}
                    className="w-full min-h-[42px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {meta.slot === 3 ? 'Configure Contact 3' : `Add Contact ${meta.slot}`}
                    </span>
                  </button>
                  {meta.slot === 3 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setFormSlot(3);
                        setSlot3Mode('emergency_112');
                        void handleSaveEmergency112();
                      }}
                      className="w-full min-h-[40px] px-4 rounded-lg bg-red-950/50 hover:bg-red-900/50 border border-red-500/40 text-red-100 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Set to India 112 Helpline</span>
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* Inline Add / Edit Form Panel */}
      {formSlot !== null && (
        <section
          aria-label={editingId ? `Edit Primary Contact ${formSlot}` : `Add Primary Contact ${formSlot}`}
          className="abhaya-panel rounded-2xl p-6 sm:p-7 space-y-5 border border-violet-400/35"
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {editingId
                  ? `Edit Primary Contact ${formSlot}`
                  : `Add Primary Contact ${formSlot}`}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {formSlot === 3
                  ? 'Select either the official India Emergency Helpline 112 or an additional trusted person.'
                  : 'Enter a trusted family member or friend with a valid Indian phone number.'}
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close contact form"
              className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Slot 3 Mode Toggle */}
          {formSlot === 3 && (
            <div
              role="radiogroup"
              aria-label="Contact 3 type"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <button
                type="button"
                role="radio"
                aria-checked={slot3Mode === 'emergency_112'}
                onClick={() => {
                  setSlot3Mode('emergency_112');
                  setError('');
                }}
                className={`rounded-xl p-4 text-left border transition-colors ${
                  slot3Mode === 'emergency_112'
                    ? 'bg-red-950/40 border-red-500/60 text-white'
                    : 'bg-[#0B1120] border-white/12 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                  <span>India Emergency Helpline 112</span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Official 24×7 toll-free ERSS number (Police, Fire, Ambulance). Clearly tagged as an emergency service.
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={slot3Mode === 'trusted_person'}
                onClick={() => {
                  setSlot3Mode('trusted_person');
                  setError('');
                  if (name === INDIA_EMERGENCY_HELPLINE.name) setName('');
                  if (phone === INDIA_EMERGENCY_HELPLINE.number) setPhone('');
                  if (relationship === INDIA_EMERGENCY_HELPLINE.relationship) {
                    setRelationship(TRUSTED_RELATIONSHIPS[0]);
                  }
                  if (notes === INDIA_EMERGENCY_HELPLINE.notes) setNotes('');
                }}
                className={`rounded-xl p-4 text-left border transition-colors ${
                  slot3Mode === 'trusted_person'
                    ? 'bg-violet-950/40 border-violet-400/60 text-white'
                    : 'bg-[#0B1120] border-white/12 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <UserPlus className="w-4 h-4 text-violet-300" />
                  <span>Additional Trusted Person</span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Save a third family member, friend, guardian, or colleague with an Indian phone number.
                </p>
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/45 bg-red-950/45 px-4 py-2.5 text-sm text-red-100"
            >
              {error}
            </div>
          )}

          {pickerMessage && (
            <div
              role="status"
              className="rounded-lg border border-violet-400/35 bg-violet-950/35 px-4 py-2.5 text-xs text-violet-100"
            >
              {pickerMessage}
            </div>
          )}

          {formSlot === 3 && slot3Mode === 'emergency_112' ? (
            <div className="rounded-xl border border-red-500/40 bg-red-950/25 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-red-300">
                    Official National Emergency Service
                  </p>
                  <h3 className="text-xl font-semibold text-white mt-0.5">
                    {INDIA_EMERGENCY_HELPLINE.name}
                  </h3>
                  <p className="text-sm text-slate-300 mt-1">
                    {INDIA_EMERGENCY_HELPLINE.notes}
                  </p>
                </div>
                <span className="text-3xl font-mono font-bold text-red-200 tabular-nums">
                  112
                </span>
              </div>
              <p className="text-xs text-red-100/90 leading-relaxed">
                This slot will never trigger an automatic call or SMS during SOS. You must manually tap
                <strong> Call 112</strong> to open your phone dialer.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveEmergency112()}
                  className="min-h-[44px] px-6 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save 112 as Contact 3'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="min-h-[44px] px-5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-sm font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Device Contacts Permission Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#0B1120] border border-white/10 px-4 py-3">
                <div className="flex items-start gap-2.5 text-xs text-slate-300">
                  <Smartphone className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
                  <span>
                    Want to fill this from your phone? ABHAYA asks permission first and only reads the single contact you choose.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={pickerBusy}
                  onClick={() => setPickerConsentOpen(true)}
                  className="min-h-[38px] px-3.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                >
                  {pickerBusy ? 'Opening...' : 'Import from device'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cnt-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full name <span className="text-red-400">*</span>
                  </label>
                  <input
                    id="cnt-name"
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.contactName}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Kavita Rao"
                    className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="cnt-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Contact type <span className="text-red-400">*</span>
                  </label>
                  <select
                    id="cnt-type"
                    value={contactType}
                    onChange={(e) =>
                      setContactType(e.target.value as Exclude<EmergencyContactType, 'emergency_service'>)
                    }
                    className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
                  >
                    <option value="family">Family Member</option>
                    <option value="trusted_person">Trusted Person</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cnt-rel" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Relationship <span className="text-red-400">*</span>
                  </label>
                  <select
                    id="cnt-rel"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
                  >
                    {TRUSTED_RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cnt-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Indian phone number <span className="text-red-400">*</span>
                  </label>
                  <input
                    id="cnt-phone"
                    type="tel"
                    required
                    maxLength={FIELD_LIMITS.mobile}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 font-mono"
                  />
                  {livePhoneCheck && (
                    <p
                      className={`text-[11px] mt-1 ${
                        livePhoneCheck.valid ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {livePhoneCheck.valid
                        ? `Valid · will save as ${livePhoneCheck.normalized}`
                        : livePhoneCheck.error}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="cnt-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email (optional)
                  </label>
                  <input
                    id="cnt-email"
                    type="email"
                    maxLength={FIELD_LIMITS.email}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="cnt-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Alert note (optional)
                  </label>
                  <input
                    id="cnt-notes"
                    type="text"
                    maxLength={FIELD_LIMITS.contactNotes}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Lives 10 min away"
                    className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-6 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Save changes' : `Save to Contact ${formSlot}`}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="min-h-[44px] px-5 rounded-lg bg-white/8 hover:bg-white/12 text-slate-200 text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Additional / Legacy Saved Contacts (preserved so no user data is lost) */}
      {secondaryContacts.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="border-b border-white/10 pb-3">
            <h2 className="text-base font-semibold text-white">
              Additional saved contacts ({secondaryContacts.length})
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              ABHAYA keeps up to 3 Primary Emergency Contact slots active during SOS. You can assign any saved contact below into an open slot, edit, or remove it.
            </p>
          </div>
          <div className="divide-y divide-white/8 border-b border-white/8">
            {secondaryContacts.map((contact) => {
              const openSlot = ([1, 2, 3] as EmergencyContactSlot[]).find(
                (s) => slotMap[s] === null && !(s !== 3 && isEmergencyServiceContact(contact))
              );
              return (
                <div
                  key={contact.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{contact.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      {contact.phone} · {contact.relationship}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {openSlot && (
                      <button
                        type="button"
                        onClick={() => void onAssignToSlot(contact.id, openSlot)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/35 text-violet-100 text-xs font-medium"
                      >
                        Move to Contact {openSlot}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openSlotEdit(contact, openSlot ?? 3)}
                      aria-label={`Edit ${contact.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-white/12 text-slate-300 hover:text-white flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmDelete(contact.id, contact.name)}
                      aria-label={`Remove ${contact.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-white/12 text-slate-400 hover:text-red-300 hover:border-red-500/40 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Honest Device Contact Permission Consent Modal */}
      {pickerConsentOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-perm-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#111A2E] border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-violet-300 shrink-0" />
                <h3 id="contact-perm-title" className="text-base font-semibold text-white">
                  Permission to access contacts
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPickerConsentOpen(false)}
                aria-label="Close permission dialog"
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              ABHAYA only reads the <strong className="text-white">name and phone number</strong> of
              the single contact you select in your device picker. Your full contact list is never
              uploaded, stored, or shared.
            </p>
            {!isContactPickerSupported() && (
              <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/35 rounded-lg px-3.5 py-2.5 leading-relaxed">
                Note: Your current browser does not expose the Contact Picker API. Continuing will show manual entry guidance.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPickerConsentOpen(false)}
                className="min-h-[42px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRequestDeviceContact()}
                className="min-h-[42px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                Allow & choose contact
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
