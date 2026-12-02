import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { appConfig } from '../config/appConfig'
import en from './locales/en.json'
import ar from './locales/ar.json'
import type { Language } from '../types/dorm'

export function languageOf(value?: string): Language {
  return value === 'ar' ? 'ar' : 'en'
}

function applyLanguage(value: string) {
  const lang = languageOf(value)
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = appConfig.name[lang]
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (manifest) manifest.href = import.meta.env.BASE_URL + (lang === 'ar' ? 'manifest.ar.webmanifest' : 'manifest.webmanifest')
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', appConfig.name[lang])
  try { localStorage.setItem('just.language', lang) } catch { /* Storage is optional. */ }
}

let initial: Language = appConfig.defaultLanguage
try { initial = languageOf(localStorage.getItem('just.language') ?? initial) } catch { /* Use default. */ }
i18n.on('languageChanged', applyLanguage)
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: initial,
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
})
export default i18n
