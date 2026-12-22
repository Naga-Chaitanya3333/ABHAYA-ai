import { CheckCircle2, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { BLOOD_TYPES } from '../data/indiaData';
import type { BloodType, MedicalCard } from '../types/safety';
import { FIELD_LIMITS, formatFirestoreErrorForUser } from '../utils/validation';

interface MedicalCardViewProps {
  card: MedicalCard | null;
  fullName: string;
  onSave: (data: Omit<MedicalCard, 'ownerId' | 'updatedAt'>) => Promise<void>;
}

export function MedicalCardView({ card, fullName, onSave }: MedicalCardViewProps) {
  const [bloodType, setBloodType] = useState<BloodType>(card?.bloodType ?? '');
  const [allergies, setAllergies] = useState(card?.allergies ?? '');
  const [medications, setMedications] = useState(card?.medications ?? '');
  const [conditions, setConditions] = useState(card?.conditions ?? '');
  const [homeAddress, setHomeAddress] = useState(card?.homeAddress ?? '');
  const [emergencyNote, setEmergencyNote] = useState(card?.emergencyNote ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setBloodType(card?.bloodType ?? '');
    setAllergies(card?.allergies ?? '');
    setMedications(card?.medications ?? '');
    setConditions(card?.conditions ?? '');
    setHomeAddress(card?.homeAddress ?? '');
    setEmergencyNote(card?.emergencyNote ?? '');
  }, [card]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice(false);
    setSaving(true);
    try {
      await onSave({
        bloodType,
        allergies: allergies.trim(),
        medications: medications.trim(),
        conditions: conditions.trim(),
        homeAddress: homeAddress.trim(),
        emergencyNote: emergencyNote.trim(),
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(formatFirestoreErrorForUser(err, 'Could not save medical card.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-white/10 pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-white">Medical safety card</h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
          Stored privately under your account so first responders or trusted contacts can quickly
          check essential health details during an emergency.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 abhaya-panel rounded-2xl p-6 sm:p-8 space-y-5"
        >
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Medical safety card saved.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Blood group
              </label>
              <select
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value as BloodType)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                {BLOOD_TYPES.map((bt) => (
                  <option key={bt || 'none'} value={bt}>
                    {bt || 'Select blood group'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Known allergies
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g., Penicillin, peanuts"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Current medications
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                placeholder="e.g., Asthma inhaler"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Medical conditions
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder="e.g., Diabetes, asthma"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Home address / landmark
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.medicalText}
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              placeholder="Apartment, street, landmark, city, PIN code"
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Note for first responders
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.emergencyNote}
              value={emergencyNote}
              onChange={(e) => setEmergencyNote(e.target.value)}
              placeholder="Any essential instructions (preferred language, hospital preference, etc.)"
              className="w-full p-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] px-6 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save medical card'}</span>
          </button>
        </form>

        {/* Responder Preview Card */}
        <aside className="lg:col-span-5 abhaya-surface rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs text-red-300 font-medium">First responder preview</p>
              <h2 className="text-xl font-semibold text-white mt-1">
                {fullName || 'ABHAYA User'}
              </h2>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">Blood group</p>
              <p className="text-2xl font-mono font-semibold text-white">
                {bloodType || '—'}
              </p>
            </div>
          </div>

          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Allergies</dt>
              <dd className="text-slate-100 mt-0.5">{allergies || 'None listed'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Medications</dt>
              <dd className="text-slate-100 mt-0.5">{medications || 'None listed'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Conditions</dt>
              <dd className="text-slate-100 mt-0.5">{conditions || 'None listed'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Home landmark</dt>
              <dd className="text-slate-100 mt-0.5">{homeAddress || 'Not specified'}</dd>
            </div>
            {emergencyNote && (
              <div>
                <dt className="text-xs text-slate-400">Emergency note</dt>
                <dd className="text-slate-100 mt-0.5 leading-relaxed">{emergencyNote}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </div>
  );
}
