import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { translations } from './i18n-resources'

export const languages = {
  en: 'English', zh: '简体中文', es: 'Español', ja: '日本語',
  ar: 'العربية', fr: 'Français', de: 'Deutsch'
} as const
export type Language = keyof typeof languages
const preference = 'bestme.interfaceLanguage'

export function readLanguage(): Language {
  try {
    const value = window.localStorage.getItem(preference)
    if (value && Object.hasOwn(languages, value)) return value as Language
  } catch { /* Storage can be disabled. */ }
  return 'en'
}

export function translate(language: Language, english: string): string {
  if (language === 'en' || !Object.hasOwn(translations, english)) return english
  return translations[english][language]
}

const LanguageContext = createContext<{
  language: Language
  t: (english: string) => string
  setLanguage: (language: Language) => void
} | null>(null)

function usePreference(enabled = true) {
  const [language, update] = useState<Language>(() => enabled ? readLanguage() : 'en')
  return useMemo(() => ({
    language,
    t: (english: string) => translate(language, english),
    setLanguage(next: Language) {
      update(next)
      try { window.localStorage.setItem(preference, next) } catch { /* Keep session preference. */ }
    }
  }), [language])
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const value = usePreference()
  const { language } = value
  return <LanguageContext.Provider value={value}>
    <div style={{ display: 'contents' }} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>{children}</div>
  </LanguageContext.Provider>
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  // Screens may also be mounted independently of the workspace shell.
  const local = usePreference(!context)
  return context ?? local
}
