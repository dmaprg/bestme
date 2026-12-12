import { app, BrowserWindow, dialog, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { parseResumeText, renderResumeHtml, resumeSchema, type Resume } from '../../core/resume'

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

function suggestedFilename(resume: Resume): string {
  const label = (resume.name.trim() || resume.title.trim()).replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
  return label ? `BestMe - ${label.slice(0, 100)}.pdf` : 'BestMe - Resume.pdf'
}

export async function saveTemplateSample(template: Resume['template']): Promise<boolean> {
  const filename = template === 'modern' ? 'modern-zh.pdf' : 'classic-en.pdf'
  const options: SaveDialogOptions = { title: 'Save the sample resume', defaultPath: `BestMe-${filename}`,
    filters: [{ name: 'PDF document', extensions: ['pdf'] }] }
  const parent = BrowserWindow.getFocusedWindow()
  const selection = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (selection.canceled || !selection.filePath) return false
  await writeFile(selection.filePath, await readFile(join(app.getAppPath(), 'resources', 'templates', filename)))
  return true
}

export async function exportResume(input: Resume): Promise<boolean> {
  const resume = resumeSchema.parse(input)
  const options: SaveDialogOptions = {
    title: 'Export resume as PDF',
    defaultPath: suggestedFilename(resume),
    filters: [{ name: 'PDF document', extensions: ['pdf'] }]
  }
  const parent = BrowserWindow.getFocusedWindow()
  const selection = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (selection.canceled || !selection.filePath) return false

  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  try {
    const document = Buffer.from(renderResumeHtml(resume)).toString('base64')
    await printWindow.loadURL(`data:text/html;charset=utf-8;base64,${document}`)
    const pdf = await printWindow.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
    await writeFile(selection.filePath, pdf)
    return true
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy()
  }
}
