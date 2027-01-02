import { useState } from 'react'
import { useLanguage } from '../../i18n'
import type { PromptChoice, PromptConflict } from '../../../../core/promptConflicts'

/** Shown when the user's own prompt file contradicts a built-in rule. Nothing is generated until they decide. */
export function PromptConflicts({ conflicts, onContinue, onCancel }: {
  conflicts: PromptConflict[]; onContinue: (choices: Record<string, PromptChoice>) => void; onCancel: () => void
}) {
  const { t } = useLanguage()
  const [choices, setChoices] = useState<Record<string, PromptChoice>>({})
  const open = conflicts.filter(item => !item.fixed)
  return <dialog className="studio-dialog prompt-conflicts" ref={node => { if (node && !node.open) node.showModal() }} onCancel={onCancel}>
    <h2>{t('Your prompt file conflicts with built-in rules')}</h2>
    <p>{t('Choose which one to follow for each conflict. Everything else in your file is used together with the built-in prompt.')}</p>
    <ol>{conflicts.map(item => <li key={item.id}>
      <p dir="auto">{item.reason}</p>
      {item.fixed ? <>
        <small dir="auto">{t('Your file')}: {item.instruction}</small>
        <small><strong>{t('BestMe keeps its rule here, because it protects facts, language or contact details:')}</strong> <span dir="ltr">{item.rule}</span></small>
      </> : <>
        <label className="check"><input type="radio" name={`conflict-${item.id}`} checked={choices[item.id] === 'mine'}
          onChange={() => setChoices({ ...choices, [item.id]: 'mine' })} /><span dir="auto"><strong>{t('Your file')}:</strong> {item.instruction}</span></label>
        <label className="check"><input type="radio" name={`conflict-${item.id}`} checked={choices[item.id] === 'builtin'}
          onChange={() => setChoices({ ...choices, [item.id]: 'builtin' })} /><span dir="auto"><strong>{t('Built-in rule')}:</strong> {item.rule}</span></label>
      </>}
    </li>)}</ol>
    <div className="actions">
      <button type="button" className="primary" disabled={open.some(item => !choices[item.id])} onClick={() => onContinue(choices)}>{t('Continue')}</button>
      <button type="button" onClick={onCancel}>{t('Cancel')}</button>
    </div>
  </dialog>
}
