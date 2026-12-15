import { app, BrowserWindow } from 'electron'
import { writeFile } from 'node:fs/promises'
import { emptyResume, renderResumeHtml, resumeTemplates, resumeTemplateSample } from '../../src/core/resume.ts'

const originalSamples = [
  ['classic-en.pdf', {
    ...emptyResume(),
    title: 'Product Operations Manager',
    name: 'Jordan Lee',
    email: 'jordan.lee@example.com',
    phone: '+1 415 555 0138',
    location: 'Oakland, CA',
    summary: 'Product operations manager who helps cross-functional teams launch reliable customer-facing products and measure adoption.',
    skills: ['Process design', 'Product analytics', 'Stakeholder management', 'SQL'],
    experience: [{
      role: 'Product Operations Manager',
      company: 'Harbor Studio',
      location: 'Oakland, CA',
      startDate: 'Mar 2022',
      endDate: 'Present',
      highlights: [
        'Established launch readiness reviews for three product teams.',
        'Built a shared adoption dashboard and reduced weekly reporting time by 40%.'
      ]
    }],
    education: [{
      degree: 'BS, Information Systems',
      school: 'Cedar State University',
      location: '',
      startDate: '2014',
      endDate: '2018',
      details: []
    }]
  }],
  ['modern-zh.pdf', {
    ...emptyResume(),
    template: 'modern',
    language: 'zh',
    title: '数据分析师',
    name: '林晓宁',
    email: 'xiaoning.lin@example.com',
    phone: '+86 138 5555 0138',
    location: '上海',
    summary: '三年业务数据分析经验，擅长将复杂的业务问题转化为清晰、可衡量的分析目标。',
    skills: ['数据可视化', '统计分析', 'SQL', '跨团队协作'],
    experience: [{
      role: '数据分析师',
      company: '远帆科技',
      location: '上海',
      startDate: '2022.06',
      endDate: '至今',
      highlights: ['搭建产品数据看板，统一核心指标口径。', '分析新用户转化路径，支持产品团队优化关键流程。']
    }],
    education: [{
      degree: '统计学学士',
      school: '海岚大学',
      location: '',
      startDate: '2018',
      endDate: '2022',
      details: []
    }]
  }]
]
const newSamples = resumeTemplates.slice(2).map(({ id, filename }) => [filename, resumeTemplateSample(id)])
const samples = process.argv.includes('--designs-only')
  ? resumeTemplates.filter(template => 'design' in template).map(({ id, filename }) => [filename, resumeTemplateSample(id)])
  : process.argv.includes('--new-only') ? newSamples : [...originalSamples, ...newSamples]

void app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  try {
    for (const [filename, resume] of samples) {
      const encoded = Buffer.from(renderResumeHtml(resume)).toString('base64')
      await window.loadURL(`data:text/html;charset=utf-8;base64,${encoded}`)
      const pdf = await window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
      await writeFile(new URL(filename, import.meta.url), pdf)
      console.log(`Generated ${filename}`)
    }
  } finally {
    window.destroy()
  }
  app.exit(0)
}).catch((error) => {
  console.error(error)
  app.exit(1)
})
