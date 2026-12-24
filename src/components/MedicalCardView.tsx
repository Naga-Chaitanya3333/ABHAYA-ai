import { CheckCircle2, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { BLOOD_TYPES } from '../data/indiaData';
import type { BloodType, MedicalCard } from '../types/safety';
import { FIELD_LIMITS, formatFirestoreErrorForUser } from '../utils/validation';

interface MedicalCardViewProps {
  card: MedicalCard | null;
  fullName: string;
  onSave: (data: Omit<MedicalCard, 'ownerId' | 'updatedAt'>) => Promise<void>;
}

export function MedicalCardView({ card, fullName, onSave }: MedicalCardViewProps) {
  const { t } = useLanguage();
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
        <h1 className="text-2xl sm:text-3xl font-semibold text-white">{t('medicalTitle')}</h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
          {t('medicalSubtitle')}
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
              <span>{t('medicalSavedNotice')}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('medicalBloodGroup')}
              </label>
              <select
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value as BloodType)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white"
              >
                {BLOOD_TYPES.map((bt) => (
                  <option key={bt || 'none'} value={bt}>
                    {bt || t('medicalSelectBlood')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('medicalAllergies')}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder={t('medicalAllergiesPlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('medicalMedications')}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                placeholder={t('medicalMedicationsPlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t('medicalConditions')}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.medicalText}
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder={t('medicalConditionsPlaceholder')}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('medicalHomeAddress')}
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.medicalText}
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              placeholder={t('medicalHomeAddressPlaceholder')}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t('medicalNoteLabel')}
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.emergencyNote}
              value={emergencyNote}
              onChange={(e) => setEmergencyNote(e.target.value)}
              placeholder={t('medicalNotePlaceholder')}
              className="w-full p-3.5 rounded-lg bg-[#0B1120] border border-white/15 text-sm text-white placeholder:text-slate-500 resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] px-6 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t('saving') : t('medicalSaveBtn')}</span>
          </button>
        </form>

        {/* Responder Preview Card */}
        <aside className="lg:col-span-5 abhaya-surface rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs text-red-300 font-medium">{t('medicalPreviewLabel')}</p>
              <h2 className="text-xl font-semibold text-white mt-1">
                {fullName || t('defaultUserName')}
              </h2>
            </div>
            <div className="text-end">
              <p className="text-xs text-slate-400">{t('medicalBloodGroup')}</p>
              <p className="text-2xl font-mono font-semibold text-white">
                {bloodType || '—'}
              </p>
            </div>
          </div>

          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-400">{t('medicalAllergies')}</dt>
              <dd className="text-slate-100 mt-0.5">{allergies || t('medicalNoneListed')}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">{t('medicalMedications')}</dt>
              <dd className="text-slate-100 mt-0.5">{medications || t('medicalNoneListed')}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">{t('medicalConditions')}</dt>
              <dd className="text-slate-100 mt-0.5">{conditions || t('medicalNoneListed')}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">{t('medicalHomeAddress')}</dt>
              <dd className="text-slate-100 mt-0.5">{homeAddress || t('medicalNotSpecified')}</dd>
            </div>
            {emergencyNote && (
              <div>
                <dt className="text-xs text-slate-400">{t('medicalNoteLabel')}</dt>
                <dd className="text-slate-100 mt-0.5 leading-relaxed">{emergencyNote}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </div>
  );
}
