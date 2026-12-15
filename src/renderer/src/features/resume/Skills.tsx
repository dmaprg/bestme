import { useState } from 'react'
import { useLanguage } from '../../i18n'

const groups = [
  ['Programming', '#1856a2', /^(?:c|c\+\+|c#|java|python|javascript|typescript|js|ts|go|golang|ruby|rust|sql|php|swift|kotlin|scala|r|dart|bash|powershell|html|css)$/i],
  ['Database', '#087054', /postgres|mysql|mongo|redis|oracle|mariadb|sql\s*server|sqlite|dynamodb|cassandra|snowflake|数据库/i],
  ['CI/CD', '#a14312', /ci[ /-]*cd|jenkins|github actions|gitlab ci|circleci|travis ci|teamcity|bamboo|azure pipelines|argocd|持续集成/i],
  ['Infrastructure', '#6735a1', /aws|azure|gcp|docker|kubernetes|k8s|terraform|linux|ansible|google cloud/i],
  ['Frameworks', '#9b275e', /react|angular|vue|spring|django|node\.?js|\.net|laravel|flask|express|next\.js/i],
  ['Design', '#08667e', /figma|sketch|adobe|photoshop|illustrator|design|设计/i],
  ['Collaboration', '#774920', /leadership|communication|teamwork|scrum|agile|management|协作|管理|沟通/i]
] as const

export function mergeSkills(existing: string[], additions: string[]) {
  const seen = new Set(existing.map(name => name.trim().toLowerCase()))
  const merged = [...existing]
  for (const name of additions) {
    const value = name.trim()
    if (value && !seen.has(value.toLowerCase())) {
      seen.add(value.toLowerCase())
      merged.push(value)
    }
  }
  return merged
}

export function Skills({ skills, onChange }: { skills: string[]; onChange(skills: string[]): void }) {
  const [text, setText] = useState('')
  const { t } = useLanguage()
  function commit(value: string) {
    if (value.trim()) onChange(mergeSkills(skills, value.split(/[,;\n，；]+/)))
    setText('')
  }
  return <div className="resume-field">
    <label htmlFor="skill-entry">{t('Skills')}</label>
    <div className="skill-box">
      {skills.map((skill, index) => {
        const group = groups.find(([, , pattern]) => pattern.test(skill))
        return <span className="skill-tag" key={`${index}-${skill}`} title={group?.[0] ?? 'Other'}
          style={{ color: group?.[1] ?? '#495667' }}>
          {skill}
          <button type="button" aria-label={`${t('Remove')} ${skill}`}
            onClick={() => onChange(skills.filter((_, i) => i !== index))}>×</button>
        </span>
      })}
      <input id="skill-entry" value={text} placeholder={t('Add a skill')} aria-describedby="skill-help"
        onChange={event => setText(event.target.value)}
        onBlur={event => commit(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Enter' || (event.key === ' ' && !event.shiftKey)) {
            event.preventDefault()
            commit(text)
          }
        }}
        onPaste={event => {
          const data = event.clipboardData.getData('text')
          if (/[,;\n，；]/.test(data)) {
            event.preventDefault()
            const input = event.currentTarget
            commit(text.slice(0, input.selectionStart ?? 0) + data + text.slice(input.selectionEnd ?? text.length))
          }
        }} />
    </div>
    <small id="skill-help">{t('Space or Enter adds a skill. Shift+Space inserts a space in a name.')}</small>
  </div>
}
