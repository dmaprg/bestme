import { useState } from 'react'
import { useLanguage } from '../../i18n'

/**
 * Collapses a section to its heading. The section needs the returned class, and its first child the class "section-head".
 * Content stays mounted, so typed answers are kept.
 */
export function useCollapse() {
  const { t } = useLanguage()
  const [collapsed, setCollapsed] = useState(false)
  return {
    className: collapsed ? ' collapsed' : '',
    toggle: <button type="button" className="section-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
      <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span> {t(collapsed ? 'Expand' : 'Collapse')}
    </button>
  }
}
