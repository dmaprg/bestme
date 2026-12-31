import { BrowserWindow, dialog, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { parseResumeText, renderResumeHtml, resumeSchema, resumeTemplates, type Resume } from '../../core/resume'
import type { PageLayout, PaperSize } from '../../core/settings'

async function extractText(path: string): Promise<string> {
  const extension = extname(path).toLowerCase()
  if (extension === '.pdf') {
    const [{ PDFParse }, file] = await Promise.all([import('pdf-parse'), readFile(path)])
    const pdf = new PDFParse({ data: new Uint8Array(file) })
    try {
      return (await pdf.getText({ pageJoiner: '\n' })).text
    } finally {
      await pdf.destroy()
    }
  }
  if (extension === '.docx') {
    const [{ default: mammoth }, buffer] = await Promise.all([import('mammoth'), readFile(path)])
    return (await mammoth.extractRawText({ buffer })).value
  }
  throw new Error('Choose a PDF or DOCX file.')
}

export async function importResume(): Promise<Resume | null> {
  const options: OpenDialogOptions = {
    title: 'Import a resume',
    properties: ['openFile'],
    filters: [{ name: 'Resume files', extensions: ['pdf', 'docx'] }]
  }
  const parent = BrowserWindow.getFocusedWindow()
  const selection = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
  if (selection.canceled || !selection.filePaths[0]) return null

  try {
    return parseResumeText(await extractText(selection.filePaths[0]))
  } catch (error) {
    throw new Error('BestMe could not read this file. You can paste the text or enter the resume manually.', { cause: error })
  }
}

async function exportPath(resume: Resume, extension: 'pdf' | 'docx', customTemplate?: string) {
  const template = (resume.pdfLayout && customTemplate?.trim().slice(0, 60)) || resumeTemplates.find(item => item.id === resume.template)!.label
  const heading = [resume.name.trim().slice(0, 50), resume.title.trim().slice(0, 150)].filter(Boolean).join(' - ') || 'Resume'
  const label = `${heading}-${template}`.replace(/[<>:"/\\|?*\p{Cc}\p{Cs}]/gu, '_')
  const format = extension === 'pdf' ? 'PDF' : 'Word'
  const options: SaveDialogOptions = {
    title: `Export resume as ${format}`,
    defaultPath: `BestMe - ${label}.${extension}`,
    filters: [{ name: `${format} document`, extensions: [extension] }]
  }
  const parent = BrowserWindow.getFocusedWindow()
  const selection = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  return selection.canceled ? undefined : selection.filePath
}

export async function exportWord(input: Resume, paper: PaperSize = 'Letter', layout: PageLayout = 'Normal', customTemplate?: string): Promise<boolean> {
  const resume = resumeSchema.parse(input)
  const filePath = await exportPath(resume, 'docx', customTemplate)
  if (!filePath) return false
  const { renderResumeWord } = await import('./word')
  await writeFile(filePath, await renderResumeWord(resume, paper, layout))
  return true
}

export async function exportResume(input: Resume, paper: PaperSize = 'Letter', layout: PageLayout = 'Normal', customTemplate?: string): Promise<boolean> {
  const resume = resumeSchema.parse(input)
  const filePath = await exportPath(resume, 'pdf', customTemplate)
  if (!filePath) return false
  await writeFile(filePath, await resumePdf(resume, paper, false, layout))
  return true
}

export async function resumePdf(resume: Resume, paper: PaperSize = 'Letter', interactive = false, layout: PageLayout = 'Normal'): Promise<Uint8Array> {
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  try {
    const document = Buffer.from(renderResumeHtml(resume, paper, interactive, layout)).toString('base64')
    await printWindow.loadURL(`data:text/html;charset=utf-8;base64,${document}`)
    return await printWindow.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy()
  }
}
