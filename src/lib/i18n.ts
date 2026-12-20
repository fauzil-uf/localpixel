import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import id from '../locales/id.json';

const LANG_KEY = 'localpixel-lang';

function detectInitialLang(): 'en' | 'id' {
  try {
    if (typeof window !== 'undefined') {
      if (window.location.pathname.startsWith('/id')) return 'id';
      const stored = localStorage.getItem(LANG_KEY);
      if (stored === 'en' || stored === 'id') return stored;
      if (navigator.language.toLowerCase().startsWith('id')) return 'id';
    }
  } catch {
    // ignore
  }
  return 'en';
}

export function setAppLanguage(lang: 'en' | 'id'): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
  document.documentElement.lang = lang;
  void i18n.changeLanguage(lang);
}

const initialLang = detectInitialLang();
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLang;
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    id: { translation: id },
  },
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
