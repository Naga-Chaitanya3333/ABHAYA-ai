import { ENGLISH_STRINGS, TRANSLATIONS } from '../src/i18n/translations';
import { BN_TRANSLATIONS } from '../src/i18n/locales/bn';
import { GU_TRANSLATIONS } from '../src/i18n/locales/gu';
import { KN_TRANSLATIONS } from '../src/i18n/locales/kn';
import { ML_TRANSLATIONS } from '../src/i18n/locales/ml';
import { MR_TRANSLATIONS } from '../src/i18n/locales/mr';
import { OR_TRANSLATIONS } from '../src/i18n/locales/or';
import { PA_TRANSLATIONS } from '../src/i18n/locales/pa';
import { TA_TRANSLATIONS } from '../src/i18n/locales/ta';
import { UR_TRANSLATIONS } from '../src/i18n/locales/ur';

const baseKeys = Object.keys(ENGLISH_STRINGS) as Array<keyof typeof ENGLISH_STRINGS>;
const baseKeySet = new Set<string>(baseKeys);

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

const bundles: Record<string, Record<string, string | undefined>> = {
  hi: TRANSLATIONS.hi as Record<string, string | undefined>,
  te: TRANSLATIONS.te as Record<string, string | undefined>,
  bn: BN_TRANSLATIONS,
  gu: GU_TRANSLATIONS,
  kn: KN_TRANSLATIONS,
  ml: ML_TRANSLATIONS,
  mr: MR_TRANSLATIONS,
  or: OR_TRANSLATIONS,
  pa: PA_TRANSLATIONS,
  ta: TA_TRANSLATIONS,
  ur: UR_TRANSLATIONS,
};

let failures = 0;

for (const [lang, table] of Object.entries(bundles)) {
  const langKeys = Object.keys(table);
  const missing = baseKeys.filter((k) => typeof table[k] !== 'string' || table[k]!.trim().length === 0);
  const extra = langKeys.filter((k) => !baseKeySet.has(k));
  const placeholderMismatches: string[] = [];

  for (const k of baseKeys) {
    const val = table[k];
    if (typeof val !== 'string') continue;
    const expected = extractPlaceholders(ENGLISH_STRINGS[k]);
    const actual = extractPlaceholders(val);
    if (expected.join(',') !== actual.join(',')) {
      placeholderMismatches.push(`${k}: expected [${expected.join(', ')}], got [${actual.join(', ')}]`);
    }
  }

  if (missing.length > 0 || extra.length > 0 || placeholderMismatches.length > 0) {
    failures++;
    console.error(`\n[${lang}] FAILED`);
    if (missing.length > 0) console.error(`  Missing/empty (${missing.length}): ${missing.join(', ')}`);
    if (extra.length > 0) console.error(`  Extra (${extra.length}): ${extra.join(', ')}`);
    if (placeholderMismatches.length > 0) {
      console.error(`  Placeholder mismatches (${placeholderMismatches.length}):`);
      for (const m of placeholderMismatches) console.error(`    - ${m}`);
    }
  } else {
    console.log(`[${lang}] OK (${baseKeys.length} keys, placeholders verified)`);
  }
}

if (failures > 0) {
  console.error(`\ni18n parity check FAILED across ${failures} locale bundle(s).`);
  process.exit(1);
}

console.log(`\ni18n parity check PASSED: all 12 languages share ${baseKeys.length} keys with matching placeholders.`);
