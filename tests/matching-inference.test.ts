import { describe, expect, it } from 'vitest'
import type { Job } from '../src/core/jobs'
import { evaluateMatch } from '../src/core/matching'
import { emptyResume } from '../src/core/resume'

type Source = { id: string; text: string; path?: string }
type Decide = (requirement: { id: string; quote: string }, resume: Source[]) => { status: string; basis?: string; evidence: { sourceId: string; quote: string }[] } | undefined

const posting: Job = { id: 'job', title: 'Automation Engineer', company: 'Example', location: 'Seattle, WA', country: 'US', url: 'https://example.com/job', source: 'web', description: '' }
const career = {
  ...emptyResume(), skills: ['Docker', 'Terraform', 'Python'],
  experience: [
    { role: 'DevOps Engineer', company: 'Acme', location: '', startDate: 'Aug 2023', endDate: 'Jan 2026',
      highlights: ['Built Terraform modules and Docker images for release services.', 'Set up Splunk alerts and resolved production incidents for automation jobs.'] },
    { role: 'Build Engineer', company: 'Beta', location: '', startDate: 'Nov 2010', endDate: 'Oct 2015', highlights: ['Maintained Jenkins jobs for the developers.'] }
  ]
}

/** Runs the matcher with one requirement per line. The model misses everything unless told otherwise. */
async function match(lines: string[], options: { job?: Partial<Job>; resume?: object; profile?: object; decide?: Decide; category?: string } = {}) {
  const payloads: string[] = []
  const result = await evaluateMatch({ job: { ...posting, ...options.job, description: lines.join('\n') }, resume: options.resume ?? career, language: 'en', profile: options.profile },
    async (_system, raw) => {
      payloads.push(JSON.stringify(raw))
      const { jobSources, requirements, resumeSources } = raw as { jobSources?: Source[]; requirements: { id: string; quote: string }[]; resumeSources: Source[] }
      if (jobSources) return { requirements: jobSources.map(({ id, text }) => ({ sourceId: id, quote: text, label: text.slice(0, 110).trim(), priority: 'required', category: options.category ?? 'experience' })) }
      return { decisions: requirements.map(requirement => ({ requirementId: requirement.id, status: 'missing', evidence: [], ...options.decide?.(requirement, resumeSources) })) }
    })
  return { items: result.items, payloads }
}
const teamwork = 'Ability to work independently and collaborate as part of a team'
const communication = 'Effective written and verbal communication skills'
const infrastructure = 'Experience with infrastructure as code and containerized deployment of automation services'
const production = '2+ years of recent experience monitoring and supporting automations in production, including logging, alerting, root-cause analysis and runbooks'
const authorization = 'Must be legally authorized to work in the United States without the need for employer sponsorship, now or at any time in the future'

describe('inferred support', () => {
  it('accepts generic teamwork and communication when the resume describes real work', async () => {
    const { items } = await match([teamwork, communication])
    expect(items.map(item => [item.status, item.basis])).toEqual([['met', ['work']], ['met', ['work']]])
    expect(items[0].resumeEvidence[0].path).toMatch(/^experience\[/)
    const empty = await match([teamwork], { resume: { ...emptyResume(), skills: ['Docker'] } })
    expect(empty.items[0].status).toBe('missing')
    const specific = await match(['Strong written communication skills in Spanish', 'Ability to present to executive teams'])
    expect(specific.items.map(item => item.status)).toEqual(['missing', 'missing'])
  })

  it('needs explicit team leadership for a lead or manager job', async () => {
    const job = { title: 'Engineering Manager' }
    expect((await match([teamwork], { job })).items[0].status).toBe('missing')
    const resume = { ...career, experience: [{ ...career.experience[0], highlights: ['Led a team of six engineers through a platform migration.'] }] }
    const { items } = await match([teamwork], { job, resume })
    expect(items[0]).toMatchObject({ status: 'met', resumeEvidence: [{ quote: 'Led a team of six engineers through a platform migration.' }] })
    expect(items[0].basis).toBeUndefined()
  })

  it('supports general concepts with concrete tools and durations with job dates', async () => {
    const { items } = await match([infrastructure, production, production.replace('2+', '6+')])
    expect(items[0]).toMatchObject({ status: 'met', basis: ['implied'] })
    expect(items[0].resumeEvidence[0].quote).toContain('Terraform modules and Docker images')
    expect(items[1]).toMatchObject({ status: 'met', basis: ['implied', 'duration'], years: 2.5 })
    expect(items[2].status).toBe('missing')
    const denied = await match([infrastructure], { resume: { summary: 'No experience with Terraform or Docker.' } })
    expect(denied.items[0].status).toBe('missing')
  })

  it('calculates a demanded duration for evidence the model cites, but keeps a shorter stated one', async () => {
    const decide: Decide = (_requirement, resume) => {
      const source = resume.find(({ text }) => /Python/.test(text) && text.length > 10) ?? resume.find(({ text }) => text.includes('Jenkins'))!
      return { status: 'met', evidence: [{ sourceId: source.id, quote: source.text }] }
    }
    const years = await match(['4 years of Jenkins experience', '5 years of Jenkins experience'], { decide })
    expect(years.items.map(item => [item.status, item.years])).toEqual([['met', 5], ['met', 5]])
    expect((await match(['6 years of Jenkins experience'], { decide })).items[0].status).toBe('missing')
    const stated = { ...career, experience: [{ ...career.experience[1], highlights: ['Used Python for 1 year.'] }] }
    expect((await match(['3 years of Python experience'], { decide, resume: stated })).items[0].status).toBe('missing')
  })

  it('lets the model imply a general capability but never a different named product', async () => {
    const decide: Decide = (_requirement, resume) => {
      const source = resume.find(({ text }) => text.includes('Docker images'))!
      return { status: 'met', basis: 'implied', evidence: [{ sourceId: source.id, quote: source.text }] }
    }
    const { items } = await match(['Experience packaging software for release', 'Experience with Kubernetes release services'], { decide })
    expect(items.map(item => [item.status, item.basis])).toEqual([['met', ['implied']], ['missing', undefined]])
    expect((await match(['Certified release professional'], { decide, category: 'qualification' })).items[0].status).toBe('missing')
  })

  it('reads eligibility from the profile without sending it to the model', async () => {
    const profile = { authorized: 'Yes', sponsorship: 'No', residency: 'Permanent Resident', age18: 'Yes', state: 'Washington' }
    const { items, payloads } = await match([authorization, 'Must be at least 18 years of age', 'US based applicants only', 'U.S. citizen or permanent resident required', 'U.S. citizenship is required'], { profile, category: 'qualification' })
    expect(items.map(item => item.status)).toEqual(['met', 'met', 'met', 'met', 'contradicted'])
    expect(items[0]).toMatchObject({ basis: ['profile'], resumeEvidence: [{ origin: 'profile', quote: 'Authorized to work in the US: Yes \u00b7 Require visa sponsorship: No' }] })
    expect(payloads.join()).not.toMatch(/Permanent Resident|sponsorship: No|"authorized"/)
    const needs = await match([authorization], { profile: { authorized: 'Yes', sponsorship: 'Yes' } })
    expect(needs.items[0].status).toBe('contradicted')
    expect((await match([authorization], { profile: { authorized: 'Yes' } })).items[0].status).toBe('missing')
    expect((await match([authorization])).items[0].status).toBe('missing')
    const abroad = await match(['Must be authorized to work in Canada', 'Active security clearance and U.S. citizenship'], { profile: { residency: 'U.S. Citizen' } })
    expect(abroad.items.map(item => item.status)).toEqual(['missing', 'missing'])
  })
})
