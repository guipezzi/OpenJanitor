import { useTranslation } from 'react-i18next'

import en from '../locales/en.json'
import { formatDate } from './format'
import { useRuleText } from './rule-texts'
import type { NodeView } from './scan'

type CategoryId = keyof typeof en.categories

function isKnownCategory(id: string): id is CategoryId {
  return Object.hasOwn(en.categories, id)
}

/** A category's display name, from its id ("browser-caches"). */
export function useCategoryName() {
  const { t } = useTranslation()
  return (id: string): string => (isKnownCategory(id) ? t(`categories.${id}`) : id)
}

/**
 * A node's display name. Categories and rules have translated names, a
 * Recycle Bin is named after its drive, and quarantine batches after their
 * cleanup's date; folder and file names are shown as they are.
 */
export function useNodeLabel() {
  const { t, i18n } = useTranslation()
  const rules = useRuleText()
  return (node: NodeView): string => {
    if (node.kind === 'category' && isKnownCategory(node.name)) {
      return t(`categories.${node.name}`)
    }
    if (node.kind === 'rule') {
      return rules.name(node.rule_id, node.name)
    }
    if (node.kind === 'recycle_bin') {
      return t('results.binDrive', { drive: node.name })
    }
    if (node.kind === 'batch' && node.quarantined_at !== undefined) {
      return t('quarantine.batch', { date: formatDate(node.quarantined_at, i18n.language) })
    }
    return node.name
  }
}
