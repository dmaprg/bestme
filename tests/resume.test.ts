import { describe, expect, it } from 'vitest'
import { defaultTemplateCards, emptyResume, parseResumeText, renderResumeHtml, renderResumePreview, resumeSchema, resumeTemplates, resumeTemplateSample } from '../src/core/resume'
import { builtInDesigns } from '../src/core/resume-designs'

describe('resume documents', () => {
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
      education: [{ degree: 'BS in Computer Science', school: 'Example University' }],
      language: 'en',
      sourceText: text
    })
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

  it('renders self-contained templates and treats imported or edited fields as text', () => {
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

  it('keeps legacy layouts and supplies 12 new templates with seven layout structures', () => {
    expect(new Set(resumeTemplates.map(item => item.id)).size).toBe(22)
    expect(new Set(resumeTemplates.map(item => item.filename)).size).toBe(22)
    expect(defaultTemplateCards).toHaveLength(12)
    expect(new Set(builtInDesigns.map(item => item.design.layout)).size).toBe(7)
    for (const { id } of resumeTemplates) {
      const sample = resumeSchema.parse(resumeTemplateSample(id))
      const html = renderResumeHtml(sample)
      expect(html).toContain(`<body class="${id} resume-document`)
      expect(html).toContain('<h1>Jordan Lee</h1>')
      expect(renderResumePreview(sample, true)).toContain(`class="${id} resume-document thumbnail`)
    }
    const graduate = renderResumeHtml(resumeTemplateSample('graduate'))
    expect(graduate.indexOf('<h2>Education</h2>')).toBeLessThan(graduate.indexOf('<h2>Experience</h2>'))
    expect(renderResumeHtml(resumeTemplateSample('canopy'))).toMatch(/design-sidebar-grid"><div class="design-sidebar"/)
    expect(renderResumeHtml(resumeTemplateSample('summit'))).toMatch(/design-sidebar-grid"><div class="design-career"/)
    expect(renderResumeHtml(resumeTemplateSample('folio'))).toContain('class="design-columns"')
  })

  it.each([
    ['ja', '職務要約'], ['ar', 'الملخص المهني'], ['fr', 'Profil professionnel'], ['de', 'Kurzprofil']
  ])('renders the %s resume headings and document direction', (language, heading) => {
    const resume = resumeSchema.parse({ ...emptyResume(), language, summary: 'Test' })
    for (const html of [renderResumeHtml(resume), renderResumePreview(resume)]) {
      expect(html).toContain(`lang="${language}"${language === 'ar' ? ' dir="rtl"' : ''}`)
      expect(html).toContain(`<h2>${heading}</h2>`)
    }
  })
})
