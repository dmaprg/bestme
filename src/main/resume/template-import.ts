import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import type { CheerioAPI } from 'cheerio'
import { importedTemplateSchema, type ImportedTemplate, type ResumeDesign } from '../../core/resume-designs'
import { loadHtml } from '../jobs/parse'

const maximumFileBytes = 20 * 1024 * 1024
const maximumXmlBytes = 5 * 1024 * 1024
const defaultAccent = '#384857'
const xmlName = (name: string) => `w\\:${name}`

function accent(value?: string) {
  const hex = value?.replace(/^#/, '')
  if (!hex || !/^[0-9a-f]{6}$/iu.test(hex)) return undefined
  const rgb = hex.match(/../gu)!.map(channel => Number.parseInt(channel, 16))
  const max = Math.max(...rgb)
  if (max < 30 || max - Math.min(...rgb) < 14) return undefined
  const multiplier = Math.min(1, 150 / max)
  return `#${rgb.map(channel => Math.round(channel * multiplier).toString(16).padStart(2, '0')).join('')}`
}

function typeface(hint: string): ResumeDesign['font'] {
  if (/mono|courier|consolas|menlo|typewriter/iu.test(hint)) return 'mono'
  if (/times|georgia|garamond|cambria|palatino|baskerville|liberation serif|noto serif/iu.test(hint) ||
      /(?:^|[\s,])serif(?:[\s,]|$)/iu.test(hint)) return 'serif'
  return 'sans'
}

async function pdfDesign(bytes: Buffer): Promise<ResumeDesign> {
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, maxImageSize: 1_000_000, verbosity: 0 })
  try {
    const pdf = await task.promise
    const page = await pdf.getPage(1)
    const view = page.getViewport({ scale: 1 })
    const text = await page.getTextContent()
    const runs = text.items.slice(0, 4000).flatMap(item => {
      if (!('str' in item) || item.str.trim().length < 2) return []
      const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5])
      return [{ x, y, width: item.width, size: item.height, font: text.styles[item.fontName]?.fontFamily ?? '' }]
    })
    if (!runs.length) throw new Error('No selectable text was found on the first PDF page. Use a text-based PDF or DOCX.')
    const sizes = runs.map(run => run.size).filter(size => size > 1).sort((a, b) => a - b)
    const bodySize = sizes[Math.floor(sizes.length / 2)] ?? 10.5
    const top = runs.filter(run => run.y < view.height * .28).sort((a, b) => b.size - a.size)[0]
    const firstX = Math.min(...runs.map(run => run.x))
    const nearLeft = runs.filter(run => run.x < firstX + view.width * .1)
    const right = runs.filter(run => run.x > firstX + view.width * .28 && run.x < firstX + view.width * .64)
    const paired = new Set(right.filter(run => nearLeft.some(left => Math.abs(left.y - run.y) < 18 && left.x + left.width < run.x - 12))
      .map(run => Math.round(run.y / 12)))
    const ops = await page.getOperatorList()
    const colours = ops.fnArray.flatMap((op, index) => {
      if (op !== OPS.setFillRGBColor && op !== OPS.setStrokeRGBColor) return []
      const [first, green, blue] = ops.argsArray[index] ?? []
      if (typeof first === 'string') return [first]
      return [typeof first === 'number' && [first, green, blue].every(n => Number.isInteger(n) && n >= 0 && n <= 255)
        ? `#${[first, green, blue].map(n => n.toString(16).padStart(2, '0')).join('')}` : '']
    })
    const tint = colours.map(accent).find(Boolean)
    const centered = top && Math.abs(top.x + top.width / 2 - view.width / 2) < view.width * .085 && top.x > firstX + view.width * .035
    const secondColumnX = right.map(run => run.x).sort((a, b) => a - b)[0] ?? 0
    return {
      layout: paired.size >= 3 ? (secondColumnX < view.width * .48 ? 'left' : 'right') : 'linear',
      header: centered ? 'center' : top && top.size >= bodySize * 2 ? 'stripe' : 'plain',
      accent: tint ?? defaultAccent,
      font: typeface(top?.font || nearLeft[0]?.font || ''),
      density: bodySize < 10 ? 'compact' : bodySize >= 12 ? 'airy' : 'standard',
      headings: tint ? 'rule' : 'caps'
    }
  } finally { await task.destroy() }
}

const wordAttribute = ($: CheerioAPI, name: string, attribute = 'val') =>
  $(xmlName(name)).first().attr(`w:${attribute}`)

async function docxDesign(bytes: Buffer): Promise<ResumeDesign> {
  const { default: JSZip } = await import('jszip')
  const archive = await JSZip.loadAsync(bytes)
  async function part(path: string) {
    const file = archive.file(path)
    if (!file) return ''
    const chunks: Buffer[] = []
    let size = 0
    const stream = file.nodeStream('nodebuffer')
    try {
      for await (const chunk of new Readable().wrap(stream)) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += buffer.length
        if (size > maximumXmlBytes) throw new Error('The Word document is too complex to use as a template.')
        chunks.push(buffer)
      }
    } finally {
      stream.pause()
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  const [document, styles] = await Promise.all([part('word/document.xml'), part('word/styles.xml')])
  if (!document) throw new Error('This file is not a readable DOCX document.')
  const $ = loadHtml(document, { xml: true })
  if (!$(xmlName('body')).length) throw new Error('This file has no readable Word document body.')
  const $styles = loadHtml(styles, { xml: true })
  const title = $(xmlName('p')).filter((_, node) => $(node).find(xmlName('t')).text().trim().length > 0).first()
  const titleStyleId = title.find(xmlName('pStyle')).first().attr('w:val')
  const titleStyle = $styles(xmlName('style')).filter((_, node) => $styles(node).attr('w:styleId') === titleStyleId).first()
  const alignment = title.find(xmlName('jc')).first().attr('w:val') ?? titleStyle.find(xmlName('jc')).first().attr('w:val')
  const paint = title.find(xmlName('shd')).first().attr('w:fill') ?? titleStyle.find(xmlName('shd')).first().attr('w:fill')
  const colour = accent(title.find(xmlName('color')).first().attr('w:val')) ??
    accent(titleStyle.find(xmlName('color')).first().attr('w:val')) ?? accent(wordAttribute($, 'color')) ??
    accent(wordAttribute($styles, 'color'))
  const row = $(xmlName('tr')).filter((_, node) => $(node).children(xmlName('tc')).length === 2).first()
  const cellWidths = row.children(xmlName('tc')).map((_, cell) => Number($(cell).find(xmlName('tcW')).first().attr('w:w')) || 0).get()
  const layout = cellWidths[0] > cellWidths[1] * 1.4 ? 'right' : cellWidths[1] > cellWidths[0] * 1.4 ? 'left'
    : cellWidths.length || Number(wordAttribute($, 'cols', 'num')) > 1 ? 'columns' : 'linear'
  const font = title.find(xmlName('rFonts')).first().attr('w:ascii') ?? titleStyle.find(xmlName('rFonts')).first().attr('w:ascii') ??
    wordAttribute($, 'rFonts', 'ascii') ?? wordAttribute($styles, 'rFonts', 'ascii') ?? ''
  const bodySize = Number(wordAttribute($styles, 'sz')) / 2
  return {
    layout, header: accent(paint) ? 'band' : alignment === 'center' ? 'center' : title.find(xmlName('pBdr')).length ? 'frame' : 'plain',
    accent: accent(paint) ?? colour ?? defaultAccent, font: typeface(font),
    density: bodySize > 0 && bodySize < 10 ? 'compact' : bodySize >= 12 ? 'airy' : 'standard',
    headings: colour ? 'rule' : 'caps'
  }
}

export async function inferTemplateFile(path: string, label: string): Promise<ImportedTemplate> {
  const extension = extname(path).toLowerCase()
  if (extension !== '.pdf' && extension !== '.docx') throw new Error('Choose a PDF or DOCX file.')
  const info = await stat(path)
  if (!info.isFile() || info.size === 0 || info.size > maximumFileBytes) throw new Error('Choose a readable file up to 20 MB.')
  const bytes = await readFile(path)
  if (bytes.length > maximumFileBytes) throw new Error('Choose a file up to 20 MB.')
  const design = await (extension === '.pdf' ? pdfDesign(bytes) : docxDesign(bytes))
  return importedTemplateSchema.parse({ id: randomUUID(), label, design })
}
