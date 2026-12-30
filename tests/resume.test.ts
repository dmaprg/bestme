import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyResume, galleryTemplates, parseResumeText, previewField, previewLink, renderResumeHtml, renderResumePreview, resumeSchema, resumeTemplates, usesPortrait, withProfile } from '../src/core/resume'
import { parseRevision, revisionFields, type Revision } from '../src/core/resumeRevision'
import { answersFromResume } from '../src/core/settings'
import { applyImport, maskedLines } from '../src/core/resumeImport'

it('imports a headline and leading relocation field with a full US number and the document LinkedIn URL', () => {
  const title = 'DevOps/SRE/Build & Release/SCM Engineer | Automation, Dev Tooling & Distributed Systems Architect'
  const text = `${title}\nSeattle WA (Open to relocation) | Phone: (206) 555-0123 | Email: example@example.org | LinkedIn: www.linkedin.com/in/example`
  expect(parseResumeText(text)).toMatchObject({ title, location: 'Seattle WA (Open to relocation)',
    phone: '(206) 555-0123', email: 'example@example.org', linkedin: 'www.linkedin.com/in/example', sourceText: text })
})

it('separates wrapped or flattened technical highlights and location columns from document extraction', () => {
  const text = 'Experience\nEngineer\nExample Corp. Seattle WA\n2019 – Present\nEducation\nBS | Example University\nHonors  SPECIAL  TECHNICAL\nHIGHLIGHTS: Built platforms.'
  const resume = parseResumeText(text)
  expect(resume.experience[0]).toMatchObject({ role: 'Engineer', company: 'Example Corp.', location: 'Seattle WA' })
  expect(resume.education[0].details).toEqual(['Honors'])
  expect(resume.other).toBe('Special Technical Highlights\nBuilt platforms.')
  expect(resume.sourceText).toBe(text)
  expect(parseResumeText('Experience\nDeveloper\nExample, LLC, Seattle, Washington, USA').experience[0])
    .toMatchObject({ company: 'Example, LLC', location: 'Seattle, Washington, USA' })
})

it('does not mistake a surname that is also a state code for the location', () => {
  const title = 'DevOps/SRE/Build & Release/SCM Engineer | Automation, Dev Tooling & Distributed Systems Architect'
  const contact = 'Seattle WA (Open to relocation) | Phone: (206) 555-0123 | Email: Jane.Ma@example.org | LinkedIn: www.linkedin.com/in/JaneMa'
  const expected = { name: 'JANE MA', title, location: 'Seattle WA (Open to relocation)', summary: 'Builds automation.' }
  for (const header of [['JANE MA', title, contact], [title, contact, 'JANE MA']]) {
    expect(parseResumeText([...header, 'Professional Summary: Builds automation.'].join('\n'))).toMatchObject(expected)
  }
  const unrelated = contact.replace('Jane.Ma', 'me').replace('JaneMa', 'x1')
  expect(parseResumeText(`JANE MA\n${unrelated}`)).toMatchObject({ name: 'JANE MA', location: expected.location })
})

it('keeps dashes in titles, splits an unpunctuated city, and leaves wrapped prose with the previous job', () => {
  const resume = parseResumeText(`Work Experience
Senior Software Engineer - DevOps | Baxter Bellevue, WA | Aug 2023 – Present
Team Mentoring: Led the architectural evolution of the CI/CD Automation platform; mentored engineers on Design,
Implementation and Tech details.
Senior Software Release Engineer / Configuration Manager | Acxiom | Nantong | Nov 2010 - Oct 2015
• Released software.
Acme Corp
Build Engineer Sept. 2008 - 10/2010
• Built tools.`)
  expect(resume.experience).toEqual([
    { role: 'Senior Software Engineer - DevOps', company: 'Baxter', location: 'Bellevue, WA', startDate: 'Aug 2023', endDate: 'Present',
      highlights: ['Team Mentoring: Led the architectural evolution of the CI/CD Automation platform; mentored engineers on Design, Implementation and Tech details.'] },
    { role: 'Senior Software Release Engineer / Configuration Manager', company: 'Acxiom', location: 'Nantong',
      startDate: 'Nov 2010', endDate: 'Oct 2015', highlights: ['Released software.'] },
    { role: 'Build Engineer', company: 'Acme Corp', location: '', startDate: 'Sept. 2008', endDate: '10/2010', highlights: ['Built tools.'] }
  ])
  const heading = (text: string) => parseResumeText(`Experience\n${text}\n2020 – 2021\n• Built tools.`).experience[0]
  expect(heading('Engineer | Acme San Diego, CA')).toMatchObject({ company: 'Acme', location: 'San Diego, CA' })
  expect(heading('Engineer | Acme Seattle, WA, USA')).toMatchObject({ company: 'Acme', location: 'Seattle, WA, USA' })
  expect(heading('Acme | Data Analyst | Austin, TX')).toMatchObject({ role: 'Data Analyst', company: 'Acme', location: 'Austin, TX' })
})

it('separates DOCX paragraphs into jobs even though every line is followed by a blank', () => {
  const resume = parseResumeText(['Experience', 'Acme', 'Engineer', '2020 – 2022', 'Built tools for teams.',
    'Example', 'Developer', '2018 – 2019', 'Wrote tests.'].join('\n\n'))
  expect(resume.experience.map(({ highlights }) => highlights)).toEqual([['Built tools for teams.'], ['Wrote tests.']])
})

it('fills only blank application answers from a resume and maps the highest degree', () => {
  const resume = { experience: [{ role: 'Engineer', company: 'Acme' }], education: [
    { degree: 'B.S.', major: 'Physics', school: 'First College' }, { degree: 'M.S.', major: 'Computer Science', school: 'Second University' }] }
  expect(answersFromResume({ company: 'Kept Inc.', major: '' }, resume)).toEqual({
    company: 'Kept Inc.', jobTitle: 'Engineer', school: 'Second University', major: 'Computer Science', degree: "Master's Degree" })
  expect(answersFromResume({}, { experience: [], education: [] })).toEqual({})
})

it('collects concise skills from the tech stack and from the jobs without repeating covered ones', () => {
  const resume = parseResumeText(`Tech Stack
Cloud: Designed and operated multi-account AWS and Azure environments for product teams.
Containers: Docker, Kubernetes (EKS, Helm)
Experience
Engineer | Acme | Austin, TX | 2020 - 2023
Built Jenkins pipelines and a Python service; a chef visited github.com/example.
Tech Stack: Groovy, Artifactory
Engineer | Example | Austin, TX | 2018 - 2019
Wrote PowerShell tools.`)
  expect(resume.skills).toEqual(['Cloud', 'Docker', 'Kubernetes (EKS, Helm)', 'Groovy', 'Artifactory', 'AWS', 'Azure', 'Jenkins', 'Python', 'PowerShell'])
  expect(resume.experience).toHaveLength(2)
  expect(resume.experience[0].highlights).toContain('Tech Stack: Groovy, Artifactory')
})

it('keeps skill names without their descriptions and expands labelled skill lists', () => {
  const { skills } = parseResumeText(`Technical Skills
Agile Development Adaptive: Well-trained and good practices. Knowing the core of it.
Monitoring: Monitor anything deeply and freely
Languages: Python, Go, SQL.
AWS (EC2, S3, EKS), Node.js`)
  expect(skills).toEqual(['Agile Development Adaptive', 'Monitoring', 'Python', 'Go', 'SQL', 'AWS (EC2, S3, EKS)', 'Node.js'])
})

it('masks contact details for AI import and accepts only text and line ranges from the resume', () => {
  const source = `JANE MA
Build Engineer
Seattle WA | (206) 555-0123 | Jane.Ma@example.org | www.linkedin.com/in/JaneMa
Experience
Engineer - DevOps | Baxter Bellevue, WA | Aug 2023 – Present
• Built tools
for teams.
Awards
Innovation award for the internal release platform`
  const lines = maskedLines(source)
  expect(lines[0]).toBe('L1: [NAME]')
  expect(lines[2]).toBe('L3: Seattle WA | [PHONE] | [EMAIL] | [LINK]')
  expect(maskedLines('SAM LEE\nwriter@example.org')[0]).toBe('L1: SAM LEE')
  const job = { role: 'Engineer - DevOps', company: 'Baxter', location: 'Bellevue WA', startDate: 'Aug 2023', endDate: 'Present', highlights: [[6, 7]] }
  const output = { name: '', title: 'Build Engineer', location: 'Seattle WA', summary: [], skills: [], experience: [job], education: [], other: [] }
  const { resume, unassigned } = applyImport(source, output)
  expect(resume).toMatchObject({ name: 'JANE MA', phone: '(206) 555-0123', email: 'Jane.Ma@example.org', linkedin: 'www.linkedin.com/in/JaneMa',
    experience: [{ ...job, highlights: ['Built tools for teams.'] }], sourceText: source })
  expect(unassigned).toBe(1)
  expect(applyImport(source, { ...output, other: [[8, 8], [9, 9]] })).toMatchObject({ unassigned: 0,
    resume: { other: 'Awards\nInnovation award for the internal release platform' } })
  for (const invalid of [
    { ...output, experience: [{ ...job, company: 'Baxter International' }] }, { ...output, experience: [] },
    { ...output, other: [[7, 8]] }, { ...output, other: [[9, 12]] }
  ]) expect(() => applyImport(source, invalid)).toThrow()
  expect(applyImport(source, { ...output, skills: ['release platform', 'Invented tool'] }).resume.skills).toEqual(['release platform'])
})

it('keeps AI revisions scoped to prose and to the correct employment entry', () => {
  const job = { role: '', startDate: '', endDate: '', location: '', company: 'Private', highlights: ['Built', 'tools'] }
  const resume = { ...emptyResume(), email: 'private@example.org', sourceText: 'Private', experience: [job, { ...job }] }
  const fields = revisionFields(resume, 'Experience')
  expect(fields.map(({ text }) => text)).toEqual(['Built\ntools', 'Built\ntools'])
  fields[1].set('Built tools')
  expect(resume.experience.map(item => item.highlights)).toEqual([['Built', 'tools'], ['Built tools']])
})

it('rejects unsupported changes to metrics, indices and repeated edit targets', () => {
  const request: Revision = { section: 'Profile', mode: 'optimize', fields: [
    { label: 'Professional summary', text: 'Managed 3 teams' }, { label: 'Skills', text: 'Python' }
  ] }
  const valid = { index: 0, text: 'Managed 3 teams.' }
  expect(parseRevision(request, { changes: [valid] })).toEqual([valid])
  const wordy: Revision = { ...request, fields: [{ label: 'Skills', text: 'Kubernetes: ran 3 clusters' }] }
  expect(parseRevision(wordy, { changes: [{ index: 0, text: 'Kubernetes' }] })).toHaveLength(1)
  for (const changes of [[valid, valid], [{ index: 2, text: 'Other' }], [{ index: 0, text: 'Managed 30 teams' }]]) {
    expect(() => parseRevision(request, { changes })).toThrow()
  }
})

it('repairs wrapped sentences without joining independent bullets or replacing the original', () => {
  const raw = 'Sam Green\nSummary\nDesigned tools for\nCloud teams.\nExperience\nEngineer\n2020 - Present\n• Built services\nacross regions.\n• Maintained CI.'
  const resume = parseResumeText(raw)
  expect(resume.summary).toBe('Designed tools for Cloud teams.')
  expect(resume.experience[0].highlights).toEqual(['Built services across regions.', 'Maintained CI.'])
  expect(resume.sourceText).toBe(raw)
})

it('targets repeated evidence by field and excludes markers from export', () => {
  const entry = { company: '', role: '', location: '', startDate: '', endDate: '', highlights: ['Same'] }
  const resume = { ...emptyResume(), experience: [entry, { ...entry, highlights: ['', 'Same'] }] }
  const edited = previewField(resume, 1).apply('Different <&>')
  expect(edited.experience.map(e => e.highlights)).toEqual([['Same'], ['', 'Different <&>']])
  expect(renderResumeHtml(edited)).not.toContain(previewLink)
  expect(renderResumeHtml(edited)).toContain('Different &lt;&amp;&gt;')
})
import { resumeSources } from '../src/core/matching/sources'
import { templateSample } from '../src/core/templateSamples'

describe('resume documents', () => {
  it('adds only resume contacts locally and renders localized sections', () => {
    const draft = withProfile({ ...emptyResume(), language: 'ar', skills: ['Kubernetes'] }, {
      firstName: 'Pat', lastName: 'Lee', suffix: 'Jr.', city: 'Miami', state: 'FL', phone: '3605550100',
      linkedin: 'https://www.linkedin.com/in/example', street: 'Private Road', residency: 'Permanent Resident'
    })
    expect(draft).toMatchObject({ name: 'Pat Lee Jr.', location: 'Miami, FL', phone: '+1 (360) 555-0100' })
    expect(JSON.stringify(draft)).not.toMatch(/Private Road|Permanent Resident/)
    expect(JSON.stringify(resumeSources(draft))).not.toMatch(/linkedin|Pat Lee|Miami|555-0100/)
    const html = renderResumeHtml(draft)
    expect(html).toContain('dir="rtl"')
    expect(html).toContain('المهارات')
    expect(html).toContain('linkedin.com/in/example')
  })
  it('renders distinct fictional examples and keeps user content separate', () => {
    expect(new Set(resumeTemplates.map(t => t.id)).size).toBe(18)
    const samples = galleryTemplates.map(({ id }) => resumeSchema.parse(templateSample(id)))
    expect(galleryTemplates).toEqual(resumeTemplates)
    const labels = galleryTemplates.map(t => t.label)
    const ordered = labels.filter(label => label !== 'Modern')
    expect(ordered).toEqual([...ordered].sort())
    expect(labels).toEqual(expect.arrayContaining(['Classic', 'Modern']))
    expect(new Set(samples.map(sample => sample.name)).size).toBe(18)
    expect(new Set(samples.map(sample => sample.title)).size).toBe(18)
    expect(new Set(samples.map(sample => sample.education[0].school)).size).toBe(18)
    for (const sample of samples) {
      expect(sample.experience).toHaveLength(3)
      expect(sample.experience.flatMap(entry => entry.highlights)).toHaveLength(10)
      expect(sample.skills.length).toBeGreaterThanOrEqual(7)
      expect(sample.experience.every(entry => entry.highlights.length >= 2)).toBe(true)
      expect(sample.email).toMatch(/@example\.com$/)
      expect(renderResumePreview(sample)).toContain(sample.name)
      const html = renderResumeHtml({ ...emptyResume(), template: sample.template, name: '李明', language: 'zh' })
      expect(html).toContain(`<body class="${sample.template} resume-document">`)
      expect(html).toContain('李明')
      expect(html).not.toContain(sample.name)
      expect(html).not.toContain('<img')
      expect(html).toContain('size: Letter')
      if (usesPortrait(sample.template)) {
        expect(renderResumePreview(sample, 'sample.jpg')).toContain('src="sample.jpg"')
        expect(renderResumeHtml(sample)).not.toContain('<img')
        expect(html).toContain('>李</span>')
      }
    }
  })

  it('keeps personal photos local and shows them only on spaced portrait layouts', () => {
    const photo = `data:image/jpeg;base64,${readFileSync('resources/templates/atlas.jpg').toString('base64')}`
    const resume = resumeSchema.parse({ ...emptyResume(), title: 'Designer', photo })
    for (const full of [false, true]) {
      expect(resumeSources(resume, full).map(source => source.text)).toEqual(['Designer'])
    }
    const positions: number[] = []
    for (const [index, { id: template }] of resumeTemplates.entries()) {
      const document = { ...resume, template }
      if (usesPortrait(template)) positions.push(index)
      for (const render of [renderResumeHtml, renderResumePreview]) {
        expect(render(document).includes(photo)).toBe(usesPortrait(template))
      }
    }
    expect(positions).toHaveLength(6)
    expect(renderResumePreview({ ...resume, template: 'mosaic' })).toContain(photo)
    expect(positions[0]).toBe(0)
    expect(positions.slice(1).every((pos, i) => pos - positions[i] > 1)).toBe(true)
    for (const invalid of ['https://example.com/avatar.jpg', 'data:image/svg+xml,<svg/>', photo.repeat(4)]) {
      expect(resumeSchema.safeParse({ ...resume, photo: invalid }).success).toBe(false)
    }
  })

  it('escapes portrait attributes, initials and example text without sharing mutable data', () => {
    const sample = templateSample('atlas')
    sample.name = '<Ada & Co'
    sample.experience[0].highlights.push('<script>')
    sample.education[0].details.push('<iframe>')
    const preview = renderResumePreview(sample, 'photo.jpg" onload="x')
    expect(preview).toContain('src="photo.jpg&quot; onload=&quot;x"')
    expect(preview).toContain('&lt;script&gt;')
    expect(preview).toContain('&lt;iframe&gt;')
    expect(renderResumeHtml(sample)).toContain('>&lt;&amp;</span>')
    expect(renderResumePreview(templateSample('atlas'))).not.toContain('&lt;')
  })

  it('creates independent valid drafts and rejects invalid settings or unstructured entries', () => {
    const first = emptyResume()
    first.skills.push('Writing')
    expect(resumeSchema.parse(first).skills).toEqual(['Writing'])
    expect(emptyResume().skills).toEqual([])
    expect(resumeSchema.safeParse({ ...first, template: '<script>', language: 'ar' }).success).toBe(false)
    expect(resumeSchema.safeParse({ ...first, experience: ['Intern'] }).success).toBe(false)
  })

  it('maps common English headers, dates, roles and bullet points from pasted text', () => {
    const text = `Taylor Brooks
Software Engineer
taylor@example.com · +1 415 555 0138 · Oakland, CA

Summary: Delivers developer tools.
Skills: TypeScript, SQL; Technical writing
Work Experience
Software Engineer | Example Co.
Mar 2020 – Present · Oakland, CA
• Built release tooling.
• Documented incident workflows.

Intern at Acme
2018 – 2019
- Implemented scripts.

Education
BS in Computer Science | Example University
2014 – 2018

Projects
An extra project not represented in the form.`
    const resume = parseResumeText(text)

    expect(resumeSchema.parse(resume)).toMatchObject({
      name: 'Taylor Brooks', title: 'Software Engineer', email: 'taylor@example.com',
      phone: '+1 415 555 0138', location: 'Oakland, CA', summary: 'Delivers developer tools.',
      skills: ['TypeScript', 'SQL', 'Technical writing'],
      experience: [
        {
          role: 'Software Engineer', company: 'Example Co.', location: 'Oakland, CA',
          startDate: 'Mar 2020', endDate: 'Present',
          highlights: ['Built release tooling.', 'Documented incident workflows.']
        },
        { role: 'Intern', company: 'Acme', startDate: '2018', endDate: '2019', highlights: ['Implemented scripts.'] }
      ],
      education: [{ degree: 'BS', major: 'Computer Science', school: 'Example University' }],
      language: 'en',
      sourceText: text
    })
  })

  it('splits education, company locations and trailing technical highlights', () => {
    const resume = parseResumeText(`Experience
Engineer
Example, Inc., Seattle, WA
2019 – Present
• Delivered upgrades.
Education
Bachelor of Science in Computer Science, Example University, Toronto, Canada
2014 – 2018
• Dean's list
Special Technical Highlights
• Automated deployment & monitoring.`)
    expect(resume.experience[0]).toMatchObject({ company: 'Example, Inc.', location: 'Seattle, WA' })
    expect(resume.education).toEqual([{
      degree: 'Bachelor of Science', major: 'Computer Science', school: 'Example University',
      location: 'Toronto, Canada', startDate: '2014', endDate: '2018', details: ["Dean's list"]
    }])
    expect(resume.other).toBe('Special Technical Highlights\n• Automated deployment & monitoring.')
    expect(renderResumeHtml(resumeSchema.parse(resume))).toContain('<h2>Other</h2><p>Special Technical Highlights\n• Automated deployment &amp; monitoring.')
    expect(revisionFields(resume, 'Education').at(-1)?.text).toBe(resume.other)
  })

  it('supports explicit columns, company suffixes and degrees with a separate major', () => {
    const resume = parseResumeText(`Experience
Engineer | Example, Inc. | Vancouver, BC
Education
M.S.
Major: Data Science
Example University | Vancouver, Canada`)
    expect(resume.experience[0]).toMatchObject({ company: 'Example, Inc.', location: 'Vancouver, BC' })
    expect(resume.education[0]).toMatchObject({ degree: 'M.S.', major: 'Data Science', school: 'Example University', location: 'Vancouver, Canada' })
  })

  it('recognizes organization-first headings and keeps institution names with commas', () => {
    const resume = parseResumeText(`Experience
Example Inc. (Chicago, IL)
Developer
Education
University of California, Berkeley
B.S. Computer Science`)
    expect(resume.experience[0]).toMatchObject({ role: 'Developer', company: 'Example Inc.', location: 'Chicago, IL' })
    expect(resume.education[0]).toMatchObject({ degree: 'B.S.', major: 'Computer Science', school: 'University of California, Berkeley' })
  })

  it('recognizes Chinese headers and defaults an empty extraction to a new draft', () => {
    const resume = parseResumeText(`姓名：李明
数据分析师
个人简介：熟悉数据可视化。
专业技能：SQL、统计分析
工作经历
数据分析师｜示例科技
2022年6月 至今
• 开发数据看板。
教育背景
统计学学士｜示例大学`)
    expect(resume).toMatchObject({
      name: '李明', title: '数据分析师', language: 'zh',
      skills: ['SQL', '统计分析'],
      experience: [{ company: '示例科技', startDate: '2022年6月', endDate: '至今', highlights: ['开发数据看板。'] }],
      education: [{ school: '示例大学' }]
    })
    expect(parseResumeText('\n  \r\n')).toEqual({ ...emptyResume(), sourceText: '' })
  })

  it('renders two self-contained templates and treats imported or edited fields as text', () => {
    const content = {
      ...emptyResume(),
      name: `Name <script>alert("x")</script>`,
      summary: 'Café & résumé',
      sourceText: 'Private unparsed content',
      experience: [{
        role: 'Researcher', company: 'R&D', location: '', startDate: '', endDate: '',
        highlights: ['<img src=x onerror=alert(1)>']
      }]
    }

    const classic = renderResumeHtml(content)
    expect(classic).toContain('<body class="classic resume-document">')
    expect(classic).toContain('Name &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    expect(classic).toContain('Café &amp; résumé')
    expect(classic).toContain('<li>&lt;img src=x onerror=alert(1)&gt;</li>')
    expect(classic).not.toContain('<script>')
    expect(classic).not.toContain('<img')
    expect(classic).not.toContain(content.sourceText)

    const modern = renderResumeHtml({ ...content, template: 'modern', language: 'zh' })
    expect(modern).toContain('<html lang="zh">')
    expect(modern).toContain('<body class="modern resume-document">')
    expect(modern).toContain('<h2>工作经历</h2>')
    expect(renderResumePreview({ ...content, template: 'modern', language: 'zh' })).toContain('<h2>工作经历</h2>')
  })
})
