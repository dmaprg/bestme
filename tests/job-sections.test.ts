import { describe, expect, it } from 'vitest'
import { jobFacts, jobLines, statedPay } from '../src/core/jobSections'

const titles = (text: string) => jobLines(text).flatMap(line => line.title ?? [])

describe('job posting display', () => {
  it('finds section titles in plain text without treating sentences or bullets as titles', () => {
    expect(titles([
      'Key Responsibilities', 'Lead the release process for every product team.', '- Experience with Kubernetes', 'Experience with Terraform',
      'Required Qualifications:', '5+ years of experience', 'Preferred Qualifications', 'What You’ll Do', 'About the Role', 'About us:', 'Who you are',
      'Benefits & Perks', 'Education and Experience', 'Nice to have', 'JOB SUMMARY', 'AWS', 'Location:', 'Seattle, WA',
      'Python', 'We value ownership.', '岗位职责', '任职要求：', '负责平台建设', 'Aufgaben', 'Profil recherché'
    ].join('\n'))).toEqual(['Key Responsibilities', 'Required Qualifications:', 'Preferred Qualifications', 'What You’ll Do', 'About the Role', 'About us:', 'Who you are',
      'Benefits & Perks', 'Education and Experience', 'Nice to have', 'JOB SUMMARY', 'Location:', '岗位职责', '任职要求：', 'Aufgaben', 'Profil recherché'])
    expect(jobLines('Minimum Requirements: Five years of Java.\nNote: this is optional')).toEqual([
      { title: 'Minimum Requirements:', text: 'Five years of Java.' }, { text: 'Note: this is optional' }])
  })

  it('quotes stated pay and skips other amounts', () => {
    expect(statedPay('We raised $50,000,000 to $90,000,000 in funding.\nThe hiring range is $212,700 to $285,200 per year.')).toBe('$212,700 to $285,200 per year')
    expect(statedPay('Pay: $62K - $141K (Employer provided)')).toBe('$62K - $141K')
    expect(statedPay('187,500 USD – 364,000 USD for Level 4; and 232,500 USD – 442,000 USD for Level 5.')).toBe('187,500 USD – 364,000 USD; 232,500 USD – 442,000 USD')
    expect(statedPay('The hiring range for this position in Seattle, WA and in New York, NY is $243,300.00 - $326,200.00 per year, and in San Francisco, CA is $254,200.00 - $341,000.00 per year. A bonus may be provided.'))
      .toBe('$243,300.00 - $326,200.00 per year; $254,200.00 - $341,000.00 per year')
    expect(statedPay('Rate: $45.50 per hour')).toBe('$45.50 per hour')
    expect(statedPay('A signing bonus of $10,000 - $20,000 applies.\nLunch costs $5 to $10.')).toBeUndefined()
  })

  it('reports location with remote work, and leaves missing facts undefined', () => {
    const job = { description: 'Build things.', location: '' }
    expect(jobFacts(job)).toEqual({ location: undefined, pay: undefined })
    expect(jobFacts({ ...job, location: 'Seattle, WA', workMode: 'TELECOMMUTE', payText: 'USD 120,000 - 150,000 / year' })).toEqual({ location: 'Seattle, WA · Remote', pay: 'USD 120,000 - 150,000 / year' })
    expect(jobFacts({ ...job, location: 'Remote (US)', workMode: 'remote' }).location).toBe('Remote (US)')
    expect(jobFacts({ ...job, description: 'Location:\nAustin, TX\nBuild things.' }).location).toBe('Austin, TX')
    expect(jobFacts({ ...job, description: 'This role is remote.' }).location).toBe('Remote')
  })
})
