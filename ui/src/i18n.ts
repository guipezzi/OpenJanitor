// Every UI string goes through a translation key (PLANNING.md section 7.7):
// English in locales/en.json, Brazilian Portuguese in locales/pt-BR.json
// (D37). Rule names and descriptions come from rules/locales through Rust.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import { systemLanguage } from './lib/language'
import en from './locales/en.json'
import ptBR from './locales/pt-BR.json'

type Strings = { [key: string]: string | Strings }

/**
 * Portuguese counts 0 like 1 ("0 arquivo"), but a count of nothing reads
 * better in the plural ("0 arquivos"). i18next looks for a `_zero` form when
 * the count is 0, so each plural gets one, copied from its `_other` form.
 */
export function withZeroForms(strings: Strings): Strings {
  const result: Strings = {}
  for (const [key, value] of Object.entries(strings)) {
    result[key] = typeof value === 'string' ? value : withZeroForms(value)
    const plural = key.match(/^(.*)_other$/)
    if (plural && typeof value === 'string' && !(`${plural[1]}_zero` in strings)) {
      result[`${plural[1]}_zero`] = value
    }
  }
  return result
}

export const defaultNS = 'translation'
export const resources = {
  en: { translation: en },
  'pt-BR': { translation: withZeroForms(ptBR) },
} as const

void i18n.use(initReactI18next).init({
  resources,
  // The saved choice, if it differs, follows once the settings are read.
  lng: systemLanguage(),
  fallbackLng: 'en',
  supportedLngs: ['en', 'pt-BR'],
  defaultNS,
  // The strings are bundled, so there's nothing to wait for.
  initAsync: false,
  // React already escapes what it renders.
  interpolation: { escapeValue: false },
})
document.documentElement.lang = i18n.language

export default i18n
