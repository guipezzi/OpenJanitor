// Rule names and descriptions in the app's language (D37). Scans report
// them in English; translations come from rules/locales through Rust, and
// each rule is looked up by id, so a language switch shows at once.
import { invoke, isTauri } from '@tauri-apps/api/core'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

/** oj_core::RuleText. */
export interface RuleText {
  name: string
  description: string
}

/** Language → rule id → text (oj_core::RuleTexts). */
export type RuleTexts = Record<string, Record<string, RuleText>>

let texts: RuleTexts = {}
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Replaces the translations, such as once they're loaded. */
export function setRuleTexts(next: RuleTexts): void {
  texts = next
  for (const listener of listeners) listener()
}

/** At startup. Until they arrive, or if they can't be read, rules show in English. */
export function loadRuleTexts(): void {
  if (!isTauri()) return
  invoke<RuleTexts>('rule_texts').then(setRuleTexts, () => {})
}

interface Rule {
  rule_id: string
  name: string
  description: string
}

/** A rule's name and description in the app's language, or as the scan gave them. */
export function useRuleText() {
  const { i18n } = useTranslation()
  const current = useSyncExternalStore(subscribe, () => texts)
  const translated = (id: string | undefined) => (id === undefined ? undefined : current[i18n.language]?.[id])
  return {
    /** The name of rule `id`, or `english` when it has no translation. */
    name: (id: string | undefined, english: string) => translated(id)?.name ?? english,
    describe: (rule: Rule): RuleText => translated(rule.rule_id) ?? rule,
  }
}
