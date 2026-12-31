import { load } from 'cheerio'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { emptyResume, photoTemplates, resumeTemplates } from '../src/core/resume'
import { renderResumeWord } from '../src/main/resume/word'

describe('native Word layouts', () => {
  it('fits the template tables to the selected ISO B5 sheet', async () => {
    const zip = await JSZip.loadAsync(await renderResumeWord({ ...emptyResume(), template: 'atlas', name: 'Test' }, 'B5'))
    const $ = load(await zip.file('word/document.xml')!.async('string'), { xml: true })
    expect($('w\\:pgSz').attr()).toMatchObject({ 'w:w': '9978', 'w:h': '14173' })
    expect($('w\\:tblW').first().attr('w:w')).toBe('7098')
    const narrow = await JSZip.loadAsync(await renderResumeWord({ ...emptyResume(), template: 'atlas', name: 'Test' }, 'Letter', 'Narrow'))
    expect(load(await narrow.file('word/document.xml')!.async('string'), { xml: true })('w\\:pgMar').attr()).toMatchObject({ 'w:top': '720', 'w:left': '720' })
  })
  it('lets a long column start below the header instead of moving the whole table row to the next page', async () => {
    const job = { role: 'Engineer', company: 'Acme', location: '', startDate: '2020', endDate: '2021', highlights: ['Built tools.'] }
    for (const template of ['atlas', 'harbor', 'grove', 'mosaic', 'ember'] as const) {
      const zip = await JSZip.loadAsync(await renderResumeWord({ ...emptyResume(), template, name: 'Test', summary: 'Summary', skills: ['SQL'], experience: [job, job] }))
      const $ = load(await zip.file('word/document.xml')!.async('string'), { xml: true })
      const first = $('w\\:tc').toArray().map(cell => $(cell).find('w\\:p').first().find('w\\:keepNext').not('[w\\:val="false"]').length)
      expect(first.every(count => count === 0), template).toBe(true)
    }
  })
  it('embeds the original user JPEG only for portrait layouts', async () => {
    const jpeg = readFileSync('resources/templates/folio.jpg')
    const photo = `data:image/jpeg;base64,${jpeg.toString('base64')}`
    for (const template of [...photoTemplates, 'classic'] as const) {
      const zip = await JSZip.loadAsync(await renderResumeWord({ ...emptyResume(), name: 'Person', template, photo }))
      const images = zip.file(/^word\/media\/.*\.jpg$/)
      expect(images).toHaveLength(template === 'classic' ? 0 : 1)
      if (images.length) expect((await images[0].async('nodebuffer')).equals(jpeg)).toBe(true)
    }
  })

  it.each(resumeTemplates)('exports $label with Letter geometry and editable multilingual content', async ({ id }) => {
    const dates = { startDate: '2020', endDate: '至今', location: '上海' }
    const buffer = await renderResumeWord({
      ...emptyResume(), template: id, language: 'zh', name: '李 Chen', email: 'me@example.org',
      summary: '資料 <研究> & 분석\r\n東京\u0000', skills: ['SQL', '简体中文'],
      experience: [{ ...dates, role: '运营', company: 'A&B', highlights: ['增长 40%', '  '] }],
      education: [{ ...dates, degree: '学士', major: '统计', school: '大学', details: ['数学'] }],
      other: '专项技术亮点'
    })
    const zip = await JSZip.loadAsync(buffer)
    const xml = await zip.file('word/document.xml')!.async('string')
    const $ = load(xml, { xml: true })
    const text = $('w\\:t').text()
    for (const value of ['李 Chen', 'me@example.org', '个人简介', '資料 <研究> & 분석', '東京',
      '专业技能', '简体中文', '工作经历', '运营 · A&B', '2020 – 至今 · 上海', '增长 40%', '教育背景', '学士, 统计 · 大学', '数学', '其他', '专项技术亮点']) {
      expect(text).toContain(value)
    }
    expect($('w\\:pgSz').attr()).toMatchObject({ 'w:w': '12240', 'w:h': '15840' })
    expect($('w\\:br')).toHaveLength(1)
    expect($('w\\:numPr')).toHaveLength(2)
    expect($('w\\:altChunk, w\\:drawing')).toHaveLength(0)
    const styles = await zip.file('word/styles.xml')!.async('string')
    expect(styles).toContain('w:eastAsia="zh-CN"')
    expect(styles).toMatch(/w:eastAsia="(Microsoft YaHei|SimSun)"/)
    if (['grove', 'mosaic', 'harbor', 'atlas'].includes(id)) {
      const cells = $('w\\:tbl').last().find('w\\:tc')
      expect(cells).toHaveLength(3)
      expect(cells.eq(id === 'grove' ? 0 : 2).text()).toContain('专业技能')
      expect(cells.eq(id === 'grove' ? 2 : 0).text()).toContain('工作经历')
    }
    if (id === 'modern') expect(styles).toContain('136B68')
    if (id === 'ember') expect($('w\\:tbl').last().find('w\\:tc')).toHaveLength(2)
  })
})
