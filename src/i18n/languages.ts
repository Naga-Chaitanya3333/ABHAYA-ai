export type LanguageCode =
  | 'en'
  | 'hi'
  | 'te'
  | 'ta'
  | 'kn'
  | 'ml'
  | 'bn'
  | 'mr'
  | 'gu'
  | 'pa'
  | 'or'
  | 'as'
  | 'ur'
  | 'sa'
  | 'ks'
  | 'kok'
  | 'mni'
  | 'ne'
  | 'brx'
  | 'doi'
  | 'mai'
  | 'sat'
  | 'sd';

export interface LanguageMeta {
  code: LanguageCode;
  englishName: string;
  nativeName: string;
  script: string;
  dir: 'ltr' | 'rtl';
  bcp47: string;
  note?: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', englishName: 'English', nativeName: 'English', script: 'Latin', dir: 'ltr', bcp47: 'en-IN' },
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', script: 'Devanagari', dir: 'ltr', bcp47: 'hi-IN' },
  { code: 'te', englishName: 'Telugu', nativeName: 'తెలుగు', script: 'Telugu', dir: 'ltr', bcp47: 'te-IN' },
  { code: 'ta', englishName: 'Tamil', nativeName: 'தமிழ்', script: 'Tamil', dir: 'ltr', bcp47: 'ta-IN' },
  { code: 'kn', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ', script: 'Kannada', dir: 'ltr', bcp47: 'kn-IN' },
  { code: 'ml', englishName: 'Malayalam', nativeName: 'മലയാളം', script: 'Malayalam', dir: 'ltr', bcp47: 'ml-IN' },
  { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', script: 'Bengali', dir: 'ltr', bcp47: 'bn-IN' },
  { code: 'mr', englishName: 'Marathi', nativeName: 'मराठी', script: 'Devanagari', dir: 'ltr', bcp47: 'mr-IN' },
  { code: 'gu', englishName: 'Gujarati', nativeName: 'ગુજરાતી', script: 'Gujarati', dir: 'ltr', bcp47: 'gu-IN' },
  { code: 'pa', englishName: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', script: 'Gurmukhi', dir: 'ltr', bcp47: 'pa-IN' },
  { code: 'or', englishName: 'Odia', nativeName: 'ଓଡ଼ିଆ', script: 'Odia', dir: 'ltr', bcp47: 'or-IN' },
  { code: 'as', englishName: 'Assamese', nativeName: 'অসমীয়া', script: 'Bengali-Assamese', dir: 'ltr', bcp47: 'as-IN' },
  { code: 'ur', englishName: 'Urdu', nativeName: 'اردو', script: 'Perso-Arabic', dir: 'rtl', bcp47: 'ur-IN' },
  { code: 'sa', englishName: 'Sanskrit', nativeName: 'संस्कृतम्', script: 'Devanagari', dir: 'ltr', bcp47: 'sa-IN' },
  { code: 'ks', englishName: 'Kashmiri', nativeName: 'کٲشُر', script: 'Perso-Arabic', dir: 'rtl', bcp47: 'ks-IN' },
  { code: 'kok', englishName: 'Konkani', nativeName: 'कोंकणी', script: 'Devanagari', dir: 'ltr', bcp47: 'kok-IN' },
  { code: 'mni', englishName: 'Manipuri (Meitei)', nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ', script: 'Meetei Mayek', dir: 'ltr', bcp47: 'mni-IN' },
  { code: 'ne', englishName: 'Nepali', nativeName: 'नेपाली', script: 'Devanagari', dir: 'ltr', bcp47: 'ne-IN' },
  { code: 'brx', englishName: 'Bodo', nativeName: 'बड़ो', script: 'Devanagari', dir: 'ltr', bcp47: 'brx-IN' },
  { code: 'doi', englishName: 'Dogri', nativeName: 'डोगरी', script: 'Devanagari', dir: 'ltr', bcp47: 'doi-IN' },
  { code: 'mai', englishName: 'Maithili', nativeName: 'मैथिली', script: 'Devanagari', dir: 'ltr', bcp47: 'mai-IN' },
  { code: 'sat', englishName: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', script: 'Ol Chiki', dir: 'ltr', bcp47: 'sat-IN' },
  { code: 'sd', englishName: 'Sindhi', nativeName: 'سنڌي', script: 'Perso-Arabic', dir: 'rtl', bcp47: 'sd-IN' },
];

export function getLanguageMeta(code: string | undefined | null): LanguageMeta {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code) ?? SUPPORTED_LANGUAGES[0]
  );
}
