import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { parse } from 'node:path'
import { pdfTemplateSchema, type PdfTemplate } from '../../core/resume'

type Run = { x: number; y: number; width: number; size: number; family: string }

export function inferLayout(runs: Run[], colors: string[]): PdfTemplate['layout'] {
  if (!runs.length) throw new Error('Choose a PDF with selectable text.')
  const first = Math.min(...runs.map(run => run.y))
  const heading = runs.filter(run => run.y < first + 0.19).reduce((a, b) => a.size >= b.size ? a : b)
  const body = runs.filter(run => run.y > first + 0.14 && run.width > 0.045)
  // A persistent gutter must have substantial text on both sides at overlapping heights.
  let base: PdfTemplate['layout']['base'] = 'classic'
  let best = 0
  for (let i = 26; i <= 74; i++) {
    const x = i / 100
    const left = body.filter(run => run.x + run.width <= x)
    const right = body.filter(run => run.x >= x)
    const crossing = body.length - left.length - right.length
    if (Math.min(left.length, right.length) < 4 || crossing > body.length * 0.08) continue
    const overlap = Math.min(Math.max(...left.map(r => r.y)), Math.max(...right.map(r => r.y))) -
      Math.max(Math.min(...left.map(r => r.y)), Math.min(...right.map(r => r.y)))
    const score = overlap - crossing / body.length
    if (overlap > 0.14 && score > best) {
      best = score
      base = x < 0.5 ? 'grove' : 'harbor'
    }
  }
  const center = heading.x + heading.width / 2
  const serif = runs.filter(run => /^(serif|times|georgia|garamond)/i.test(run.family)).length > runs.length / 2
  const counts = new Map<string, number>()
  for (const color of colors) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) continue
    const values = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16))
    if (Math.max(...values) - Math.min(...values) < 20 || values.reduce((a, b) => a + b) > 510) continue
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  const accent = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].slice(1).toUpperCase() ?? '253141'
  return {
    id: randomUUID(), base, serif, accent,
    align: Math.abs(center - 0.5) < 0.055 ? 'center' : heading.x > 0.4 ? 'right' : 'left',
    nameSize: Math.max(15, Math.min(36, Math.round(heading.size)))
  }
}

export async function extractTemplate(file: string): Promise<PdfTemplate> {
  if ((await stat(file)).size > 25 * 1024 * 1024) throw new Error('Choose a PDF smaller than 25 MB.')
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({ data: new Uint8Array(await readFile(file)), isEvalSupported: false })
  try {
    const page = await (await task.promise).getPage(1)
    const viewport = page.getViewport({ scale: 1 })
    const { items, styles } = await page.getTextContent()
    const runs: Run[] = []
    for (const item of items) {
      if (!('str' in item) || !item.str.trim()) continue
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      runs.push({ x: x / viewport.width, y: y / viewport.height, width: item.width / viewport.width,
        size: item.height, family: styles[item.fontName]?.fontFamily ?? '' })
      if (runs.length >= 5000) break
    }
    const ops = await page.getOperatorList()
    const colors: string[] = []
    ops.fnArray.forEach((op, index) => {
      if (op === OPS.setFillRGBColor || op === OPS.setStrokeRGBColor) colors.push(ops.argsArray[index][0])
    })
    return pdfTemplateSchema.parse({ label: parse(file).name, layout: inferLayout(runs, colors) })
  } finally {
    await task.destroy()
  }
}
