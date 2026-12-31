import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFParse } from 'pdf-parse'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyResume } from '../src/core/resume'
import { exportResume, exportWord, importResume } from '../src/main/resume'

const dialogs = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }))
const printer = vi.hoisted(() => ({ create: vi.fn(), load: vi.fn(), print: vi.fn(), destroy: vi.fn() }))

vi.mock('electron', () => ({
  dialog: { showOpenDialog: dialogs.open, showSaveDialog: dialogs.save },
  BrowserWindow: class {
    static getFocusedWindow() { return null }
    constructor(options: unknown) { printer.create(options) }
    loadURL = printer.load
    webContents = { printToPDF: printer.print }
    isDestroyed() { return false }
    destroy = printer.destroy
  }
}))

const samplePath = (filename: string) => fileURLToPath(new URL(`../resources/templates/${filename}`, import.meta.url))
// Minimal DOCX ZIP with a content-types manifest and three paragraphs in word/document.xml.
const docx = Buffer.from('UEsDBAoAAAAIAH2jjF2sbhJangAAANwAAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbF2PsQ7CMBBDf6XKitqrGBhQ24UdGPiBU3JtI5pLlBwF/p4EpA6Mlu1nubu9A6Xq5RZOvZpFwhEg6ZkcpsYH4uyMPjqULOMEAfUdJ4J92x5AexZiqaUw1NBdVorRGqquGOWMjnoFTx8NGK8fLiebTFPV6Vcry73CEBarUaxnWNn8bdZ+HK2mrV9oIXpNKVme3NJsjkPLu4KHoYPvqeEDUEsDBAoAAAAIAH2jjF3uANN4nwAAAAgBAAARAAAAd29yZC9kb2N1bWVudC54bWyFj80KAjEMhF+l7FnM4sFDWfeg+AIqeK5t3C32j6RS9+3dCiKI4OUbkszApCvSRH33GLJ4eBdYlk0z5pwkAOsRveJlTBjm2zWSV3keaYASySSKGpltGLyDVduuwSsbmr4r8hLNVDVVUEXud4pxElunbthBXVTSi+nbe0I9BquVE2eyGelv4HizzrEUe2PzXGghDsioSI8/kvDuB5/f+ydQSwECFAAKAAAACAB9o4xdrG4SWp4AAADcAAAAEwAAAAAAAAAAAAAAAAAAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAAoAAAAIAH2jjF3uANN4nwAAAAgBAAARAAAAAAAAAAAAAAAAAM8AAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAgACAIAAAACdAQAAAAA=', 'base64')

function imageOnlyPdf() {
  const contents = 'q 100 0 0 100 10 10 cm /Image Do Q\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /XObject << /Image 5 0 R >> >> >>',
    `<< /Length ${contents.length} >>\nstream\n${contents}endstream`,
    '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\nA\nendstream'
  ]
  let document = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = document.length
    document += `${index + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  return `${document}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${document.length}\n%%EOF\n`
}

describe('resume files', () => {
  let temp: string
  beforeEach(async () => {
    vi.resetAllMocks()
    temp = await mkdtemp(join(tmpdir(), 'bestme-resume-'))
  })
  afterEach(async () => {
    await rm(temp, { recursive: true, force: true })
  })

  it('distinguishes canceling a chooser from an import/export operation', async () => {
    dialogs.open.mockResolvedValue({ canceled: true, filePaths: [] })
    dialogs.save.mockResolvedValue({ canceled: true })
    await expect(importResume()).resolves.toBeNull()
    await expect(exportResume(emptyResume())).resolves.toBe(false)
    await expect(exportWord(emptyResume())).resolves.toBe(false)
    expect(printer.create).not.toHaveBeenCalled()
  })

  it('includes the sanitized headline even when the resume has a name', async () => {
    dialogs.save.mockResolvedValue({ canceled: true })
    await exportResume({ ...emptyResume(), name: 'Lee', title: 'SRE/DevOps | QA: Engineer' })
    expect(dialogs.save).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: 'BestMe - Lee - SRE_DevOps _ QA_ Engineer-Classic.pdf'
    }))
    const pdfLayout = { id: '7d4b1f3e-3f0b-4c1e-9a53-3f2f4d0c1a11', base: 'classic' as const, align: 'left' as const, serif: false, accent: '112233', nameSize: 24 }
    await exportWord({ ...emptyResume(), pdfLayout }, 'Letter', 'Normal', 'My: layout')
    expect(dialogs.save).toHaveBeenLastCalledWith(expect.objectContaining({ defaultPath: 'BestMe - Resume-My_ layout.docx' }))
  })

  it('saves editable DOCX through the Word chooser and reads it back without printing', async () => {
    const path = join(temp, 'export.docx')
    dialogs.save.mockResolvedValue({ canceled: false, filePath: path })
    await expect(exportWord({
      ...emptyResume(), title: 'Writer: R&D', name: '林晓宁', language: 'zh',
      template: 'modern', skills: ['编辑', '研究'], sourceText: 'private import notes'
    })).resolves.toBe(true)
    expect(dialogs.save).toHaveBeenCalledWith({
      title: 'Export resume as Word', defaultPath: 'BestMe - 林晓宁 - Writer_ R&D-Modern.docx',
      filters: [{ name: 'Word document', extensions: ['docx'] }]
    })
    expect(printer.create).not.toHaveBeenCalled()
    dialogs.open.mockResolvedValue({ canceled: false, filePaths: [path] })
    await expect(importResume()).resolves.toMatchObject({
      name: '林晓宁', title: 'Writer: R&D', skills: ['编辑', '研究'],
      sourceText: expect.not.stringContaining('private import notes')
    })
  })

  it.each([
    ['classic-en.pdf', 'Jordan Lee', 'Product Operations Manager', 'en', 'SQL'],
    ['modern-zh.pdf', '林晓宁', '数据分析师', 'zh', '数据可视化']
  ])('imports selectable text from %s', async (file, name, title, language, skill) => {
    dialogs.open.mockResolvedValue({ canceled: false, filePaths: [samplePath(file)] })
    await expect(importResume()).resolves.toMatchObject({
      name, title, language, skills: expect.arrayContaining([skill])
    })
  })

  it('returns a blank editable resume when a scanned PDF has no text layer', async () => {
    const path = join(temp, 'scanned.pdf')
    await writeFile(path, imageOnlyPdf())
    dialogs.open.mockResolvedValue({ canceled: false, filePaths: [path] })
    await expect(importResume()).resolves.toEqual({ ...emptyResume(), sourceText: '' })
  })

  it('extracts DOCX paragraphs and surfaces a paste fallback on unreadable files', async () => {
    const path = join(temp, 'fixture.docx')
    await writeFile(path, docx)
    dialogs.open.mockResolvedValue({ canceled: false, filePaths: [path] })
    await expect(importResume()).resolves.toMatchObject({
      name: 'Casey Blake', title: 'Technical Writer', skills: ['Editing', 'Research']
    })
    await writeFile(path, 'not a Word file')
    await expect(importResume()).rejects.toThrow('paste the text')
  })

  it('prints the selected template in an isolated window and writes the returned PDF bytes', async () => {
    const path = join(temp, 'export.pdf')
    const bytes = await readFile(samplePath('classic-en.pdf'))
    dialogs.save.mockResolvedValue({ canceled: false, filePath: path })
    printer.print.mockResolvedValue(bytes)
    await expect(exportResume({ ...emptyResume(), name: 'Casey Blake', template: 'modern' })).resolves.toBe(true)
    expect(printer.create).toHaveBeenCalledWith({
      show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
    })
    const url = printer.load.mock.calls[0][0]
    const html = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64').toString('utf8')
    expect(html).toContain('<body class="modern resume-document">')
    expect(html).toContain('<h1>Casey Blake</h1>')
    expect(printer.print).toHaveBeenCalledWith({ printBackground: true, preferCSSPageSize: true })
    expect(printer.destroy).toHaveBeenCalledOnce()

    const pdf = new PDFParse({ data: new Uint8Array(await readFile(path)) })
    try {
      await expect(pdf.getText()).resolves.toMatchObject({ text: expect.stringContaining('Jordan Lee') })
    } finally {
      await pdf.destroy()
    }
  })

  it('closes the render window if printing fails', async () => {
    dialogs.save.mockResolvedValue({ canceled: false, filePath: join(temp, 'failed.pdf') })
    printer.print.mockRejectedValue(new Error('Print failed'))
    await expect(exportResume(emptyResume())).rejects.toThrow('Print failed')
    expect(printer.destroy).toHaveBeenCalledOnce()
  })
})
