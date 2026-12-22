import {
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { RELATIONSHIPS } from '../data/indiaData';
import type { EmergencyContact } from '../types/safety';
import {
  FIELD_LIMITS,
  isValidEmail,
  isValidPhone,
  toSmsHref,
  toTelHref,
  toWhatsAppHref,
} from '../utils/validation';

const SAFE_CIRCLE_IMG = '/src/assets/images/haven_safe_circle_1797961084065.jpg';

interface ContactsViewProps {
  contacts: EmergencyContact[];
  onSaveContact: (
    data: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAtMs'>,
    editingId?: string
  ) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
  onTogglePrimary: (id: string, isPrimary: boolean) => Promise<void>;
  defaultShareText: string;
}

export function ContactsView({
  contacts,
  onSaveContact,
  onDeleteContact,
  onTogglePrimary,
  defaultShareText,
}: ContactsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState<string>(RELATIONSHIPS[0]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [priority, setPriority] = useState(1);
  const [notes, setNotes] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRelationship(RELATIONSHIPS[0]);
    setPhone('');
    setEmail('');
    setIsPrimary(contacts.length === 0);
    setPriority(Math.min(10, contacts.length + 1));
    setNotes('');
    setError('');
  };

  const openAdd = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEdit = (contact: EmergencyContact) => {
    setEditingId(contact.id);
    setName(contact.name);
    setRelationship(contact.relationship);
    setPhone(contact.phone);
    setEmail(contact.email);
    setIsPrimary(contact.isPrimary);
    setPriority(contact.priority);
    setNotes(contact.notes);
    setError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 1) {
      setError('Please enter the contact name.');
      return;
    }
    if (!isValidPhone(phone, true)) {
      setError('Please enter a valid mobile or phone number.');
      return;
    }
    if (!isValidEmail(email, false)) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }
    setSaving(true);
    try {
      await onSaveContact(
        {
          name: name.trim(),
          relationship,
          phone: phone.trim(),
          email: email.trim(),
          isPrimary,
          priority,
          notes: notes.trim(),
        },
        editingId ?? undefined
      );
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">Trusted contacts</h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-xl">
            Add family members, close friends, or guardians you want to reach instantly during an
            emergency. Primary contacts are pre-selected for SOS alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 shrink-0 self-start sm:self-auto transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add contact</span>
        </button>
      </div>

      {/* Add/Edit Inline Form Panel */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="abhaya-panel rounded-2xl p-6 space-y-5 relative"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              {editingId ? 'Edit trusted contact' : 'Add trusted contact'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Close contact form"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Full name</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.contactName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kavita Rao"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Relationship
              </label>
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Phone number
              </label>
              <input
                type="tel"
                required
                maxLength={FIELD_LIMITS.mobile}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email (optional)
              </label>
              <input
                type="email"
                maxLength={FIELD_LIMITS.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Priority order (1 = highest)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Alert note (optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.contactNotes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Lives 10 min away"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
              className="w-4 h-4 accent-violet-500 rounded"
            />
            <span>Designate as primary emergency contact</span>
          </label>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add contact'}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] px-5 rounded-lg bg-white/8 hover:bg-white/12 text-slate-200 text-sm font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Contacts List or Empty State */}
      {contacts.length === 0 ? (
        <div className="abhaya-surface rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[220px]">
            <img
              src={SAFE_CIRCLE_IMG}
              alt="Two women friends walking together peacefully on a city street"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="lg:col-span-7 p-8 flex flex-col justify-center gap-4">
            <h2 className="text-xl font-semibold text-white">Build your trusted circle</h2>
            <p className="text-sm text-slate-300 leading-relaxed max-w-lg">
              You have not added any emergency contacts yet. Adding at least two trusted family
              members or friends ensures SMS and WhatsApp SOS alerts can be launched immediately.
            </p>
            <div>
              <button
                type="button"
                onClick={openAdd}
                className="min-h-[44px] px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add your first contact</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-white/8 border-t border-b border-white/8">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-white">{contact.name}</h3>
                  <span className="text-xs text-slate-400">
                    {contact.relationship}
                    {contact.isPrimary ? ' · Primary' : ''}
                    {` · Priority ${contact.priority}`}
                  </span>
                </div>
                <p className="text-sm font-mono tabular-nums text-slate-300">{contact.phone}</p>
                {(contact.email || contact.notes) && (
                  <p className="text-xs text-slate-400">
                    {[contact.email, contact.notes].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={toTelHref(contact.phone)}
                  className="min-h-[42px] px-3.5 rounded-lg bg-white/8 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call</span>
                </a>
                <a
                  href={toSmsHref([contact.phone], defaultShareText)}
                  className="min-h-[42px] px-3.5 rounded-lg bg-white/8 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>SMS</span>
                </a>
                <a
                  href={toWhatsAppHref(contact.phone, defaultShareText)}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[42px] px-3.5 rounded-lg bg-white/8 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => void onTogglePrimary(contact.id, !contact.isPrimary)}
                  aria-label={
                    contact.isPrimary ? 'Remove primary status' : 'Set as primary contact'
                  }
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border transition-colors ${
                    contact.isPrimary
                      ? 'border-amber-400/50 text-amber-300 bg-amber-950/30'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Star className={`w-4 h-4 ${contact.isPrimary ? 'fill-amber-300' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(contact)}
                  aria-label={`Edit ${contact.name}`}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:text-white transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteContact(contact.id)}
                  aria-label={`Delete ${contact.name}`}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-red-300 hover:border-red-500/40 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
