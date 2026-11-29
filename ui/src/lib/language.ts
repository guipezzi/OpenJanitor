// The app's language (PLANNING.md section 7.7 and D37): the Windows display
// language by default, or the choice made in Settings. It switches at once,
// results already on screen included.
import i18n from 'i18next'

/** The languages OpenJanitor speaks. */
export const LANGUAGES = ['en', 'pt-BR'] as const
export type Language = (typeof LANGUAGES)[number]

/** oj_core::Language: a language, or "system" to follow Windows. */
export type LanguageChoice = 'system' | Language

/** Each language's name in itself, the same in every language. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
}

/**
 * The first of the user's languages that OpenJanitor speaks, in the order
 * Windows lists them (WebView2 passes them on). Portuguese of any kind is
 * Brazilian Portuguese; when none matches, English.
 */
export function systemLanguage(preferred: readonly string[] = navigator.languages): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0]
    if (base === 'pt') return 'pt-BR'
    if (base === 'en') return 'en'
  }
  return 'en'
}

export function resolveLanguage(choice: LanguageChoice): Language {
  return choice === 'system' ? systemLanguage() : choice
}

/** Shows the app in the chosen language. */
export function applyLanguage(choice: LanguageChoice): void {
  const language = resolveLanguage(choice)
  document.documentElement.lang = language
  if (i18n.language !== language) void i18n.changeLanguage(language)
}
