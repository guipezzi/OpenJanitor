import { describe, expect, it } from 'vitest'

import en from './en.json'
import ptBR from './pt-BR.json'

type Strings = { [key: string]: string | Strings }

/** Every string, by its full key ("settings.about.title"). */
function flatten(strings: Strings, prefix = ''): Map<string, string> {
  const result = new Map<string, string>()
  for (const [key, value] of Object.entries(strings)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') result.set(path, value)
    else for (const [inner, text] of flatten(value, path)) result.set(inner, text)
  }
  return result
}

/** The names a string interpolates, such as count and size. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*([\w.]+)/g)].map((match) => match[1]).sort()
}

describe('translations', () => {
  const english = flatten(en)
  const portuguese = flatten(ptBR)

  it('pt-BR has exactly the keys of en', () => {
    expect([...portuguese.keys()].sort()).toEqual([...english.keys()].sort())
  })

  it('fill in the same values', () => {
    for (const [key, text] of english) {
      expect(placeholders(portuguese.get(key) ?? ''), key).toEqual(placeholders(text))
    }
  })

  it('are never empty', () => {
    for (const [key, text] of portuguese) expect(text.trim(), key).not.toBe('')
  })
})
