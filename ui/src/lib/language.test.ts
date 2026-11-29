import i18n from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'

import { withZeroForms } from '@/i18n'
import { applyLanguage, systemLanguage } from './language'

describe('systemLanguage', () => {
  it('takes the first Windows language the app speaks', () => {
    expect(systemLanguage(['pt-BR', 'en-US'])).toBe('pt-BR')
    expect(systemLanguage(['pt-PT'])).toBe('pt-BR')
    expect(systemLanguage(['PT'])).toBe('pt-BR')
    expect(systemLanguage(['en-GB', 'pt-BR'])).toBe('en')
    expect(systemLanguage(['es-ES', 'pt-BR'])).toBe('pt-BR')
  })

  it('falls back to English', () => {
    expect(systemLanguage(['de-DE', 'fr'])).toBe('en')
    expect(systemLanguage([])).toBe('en')
  })
})

describe('applyLanguage', () => {
  afterEach(() => applyLanguage('en'))

  it('switches the strings and the page language', () => {
    applyLanguage('pt-BR')
    expect(i18n.language).toBe('pt-BR')
    expect(document.documentElement.lang).toBe('pt-BR')
    expect(i18n.t('nav.settings')).toBe('Configurações')
  })

  it('writes 0 in the plural in Portuguese', () => {
    applyLanguage('pt-BR')
    expect(i18n.t('results.files', { count: 0 })).toBe('0 arquivos')
    expect(i18n.t('results.files', { count: 1 })).toBe('1 arquivo')
    expect(i18n.t('results.files', { count: 1_000_000 })).toBe('1.000.000 arquivos')
    applyLanguage('en')
    expect(i18n.t('results.files', { count: 0 })).toBe('0 files')
  })
})

describe('withZeroForms', () => {
  it('adds a zero form to each plural, keeping any that exists', () => {
    expect(
      withZeroForms({
        a_one: 'one',
        a_other: 'many',
        b_zero: 'none',
        b_other: 'some',
        nested: { c_other: 'deep' },
        plain: 'text',
      }),
    ).toEqual({
      a_one: 'one',
      a_other: 'many',
      a_zero: 'many',
      b_zero: 'none',
      b_other: 'some',
      nested: { c_other: 'deep', c_zero: 'deep' },
      plain: 'text',
    })
  })
})
