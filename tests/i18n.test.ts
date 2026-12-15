import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { LanguageProvider, languages, readLanguage, translate, useLanguage } from '../src/renderer/src/i18n'
import { translations } from '../src/renderer/src/i18n-resources'

afterEach(() => { vi.unstubAllGlobals() })

it('covers every interface locale and preserves unrecognized strings', () => {
  expect(Object.keys(languages)).toEqual(['en', 'zh', 'es', 'ja', 'ar', 'fr', 'de'])
  for (const entry of Object.values(translations)) {
    expect(Object.values(entry).every(s => s.trim())).toBe(true)
  }
  for (const key of ['Software language', 'AI status', 'Connected', 'Disconnected', 'Checking',
    'Rename', 'Delete', 'Export Word', 'Save', 'Cancel', 'Version name', 'Job archive',
    'Evaluate match', 'Generate snapshot', 'Professional summary']) {
    expect(translate('en', key)).toBe(key)
    expect(translate('ar', key)).not.toBe(key)
  }
  expect(translate('es', 'constructor')).toBe('constructor')
})

it('persists only the interface preference and renders Arabic RTL without touching content', () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('window', { localStorage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) } })
  let change!: ReturnType<typeof useLanguage>['setLanguage']
  function Probe() {
    const { t, setLanguage } = useLanguage()
    change = setLanguage
    return createElement('span', null, t('Save'), ' · ', 'Save')
  }
  const render = () => renderToStaticMarkup(createElement(LanguageProvider, { children: createElement(Probe) }))
  expect(render()).toContain('dir="ltr"')
  change('ar')
  expect([...storage]).toEqual([['bestme.interfaceLanguage', 'ar']])
  expect(render()).toContain('lang="ar" dir="rtl"')
  expect(render()).toContain('حفظ · Save')
})

it('defaults to English when storage is invalid or blocked', () => {
  vi.stubGlobal('window', { localStorage: { getItem: () => '__proto__' } })
  expect(readLanguage()).toBe('en')
  vi.stubGlobal('window', { get localStorage() { throw new Error('blocked') } })
  expect(readLanguage()).toBe('en')
})
