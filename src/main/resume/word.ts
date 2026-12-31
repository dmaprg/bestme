import {
  AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableBorders,
  TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
  type IParagraphOptions, type IRunPropertiesOptions, type ITableCellOptions
} from 'docx'
import { otherLabels, resumeLabels, usesPortrait, type Resume } from '../../core/resume'
import { pageMargins, paperDimensions, type PageLayout, type PaperSize } from '../../core/settings'

// Word uses twips for page geometry, half-points for type and eighth-points for rules.
const twips = (mm: number) => Math.round(mm * 1440 / 25.4)
const ink = '172033'
const muted = '46536B'
const white = 'FFFFFF'
const rule = (color: string, size = 6, style: typeof BorderStyle[keyof typeof BorderStyle] = BorderStyle.SINGLE) => ({ color, size, style })
const font = (family: string) => ({
  ascii: family, hAnsi: family, eastAsia: family === 'Georgia' ? 'SimSun' : 'Microsoft YaHei'
})
const serif = font('Georgia')
const mono = font('Consolas')
const caps = { allCaps: true, size: 20, characterSpacing: 24 }
const center = AlignmentType.CENTER
const right = AlignmentType.RIGHT
const double = BorderStyle.DOUBLE

type Theme = {
  serif?: boolean
  align?: IParagraphOptions['alignment']
  banner?: string
  padding?: number
  borders?: ITableCellOptions['borders']
  name?: IRunPropertiesOptions
  title?: IRunPropertiesOptions
  contact?: string
  heading?: IRunPropertiesOptions
  underline?: string
  sidebar?: string
  chip?: string
}

const themes: Record<Resume['template'], Theme> = {
  classic: { borders: { bottom: rule('8A93A3') } },
  modern: {
    borders: { bottom: rule('136B68', 18) }, name: { color: '136B68' },
    heading: { color: '136B68' }, underline: 'C1D9D7'
  },
  harbor: {
    banner: '193854', padding: 360, name: { color: white }, title: { color: '9EE3EE' },
    contact: white, heading: { ...caps, color: '193854' }, sidebar: 'EAF2F7'
  },
  muse: {
    banner: 'FAECEB', padding: 240, align: right, name: { font: serif, color: '782E48' },
    heading: { font: serif, color: '782E48' }, underline: 'C998A4'
  },
  folio: {
    serif: true, align: center, padding: 240,
    borders: { top: rule('482337', 8, double), bottom: rule('482337', 8, double) },
    name: { color: '662746', characterSpacing: 30 },
    heading: { smallCaps: true, characterSpacing: 15, color: '662746' }, underline: 'CCB7C1'
  },
  relay: { borders: { left: rule('135C8A', 48) }, heading: { ...caps, color: '135C8A' } },
  mosaic: {
    banner: 'FFF1D3', padding: 210, borders: { left: rule('F9B632', 96) },
    sidebar: 'FBE4DA', chip: white
  },
  orbit: {
    banner: 'EEEAFF', padding: 330, align: center, name: { size: 58, color: '503B97' },
    heading: { ...caps, color: '503B97' }, chip: 'EEEAFF'
  },
  quartz: {
    borders: { bottom: rule('24282D', 12) }, heading: { ...caps, font: mono, characterSpacing: 15 }
  },
  atlas: {
    banner: '133E52', padding: 240, name: { color: white }, title: { color: white },
    contact: 'C9F0F6', heading: { color: '096977', allCaps: true }, sidebar: '133E52'
  },
  grove: {
    borders: { top: rule('245544', 36) }, padding: 225,
    name: { font: serif, color: '245544', size: 60, bold: false },
    heading: { ...caps, color: '245544' }, sidebar: 'E4EFE5'
  },
  ledger: {
    serif: true, borders: { bottom: rule('253141', 6, double) },
    name: { allCaps: true, size: 42, characterSpacing: 30 }
  },
  pulse: {
    borders: { bottom: rule('18A19B', 24) }, name: { color: '085751' },
    title: { color: '085751' }, heading: { color: '085751' }, chip: 'EAFFFA'
  },
  ember: {
    borders: { bottom: rule('DD6336', 30) }, name: { size: 64, characterSpacing: -15 },
    title: { color: 'A33E21', size: 28 }, heading: { ...caps, color: 'A33E21' }
  },
  summit: {
    banner: '293442', padding: 360, align: right, borders: { bottom: rule('CAA25C', 36) },
    name: { color: white }, title: { color: white }, contact: white,
    heading: { ...caps, color: '293442' }, underline: 'CAA25C'
  },
  prism: {
    banner: '3C2362', padding: 300, name: { color: white }, title: { color: white },
    contact: white, heading: { color: white, shading: { fill: '3C2362' } }
  },
  index: { name: { font: mono, size: 52 }, heading: { allCaps: true, characterSpacing: 30 } },
  linen: {
    serif: true, banner: 'F6EFE6', padding: 270, name: { color: '76472C', bold: false },
    heading: { color: '76472C', bold: false, italics: true, size: 30 }, underline: 'C7A590'
  }
}

function clean(value: string) {
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').trim()
}

function join(values: string[], separator = ' · ') {
  return values.map(clean).filter(Boolean).join(separator)
}

function runs(value: string, style: IRunPropertiesOptions = {}) {
  return value.split(/\r\n?|\n/u).map((text, i) => new TextRun({ ...style, text, break: i ? 1 : undefined }))
}

type Column = ITableCellOptions & { twips: number }

function columns(cells: Column[]) {
  return new Table({
    layout: TableLayoutType.FIXED, borders: TableBorders.NONE,
    width: { size: cells.reduce((sum, cell) => sum + cell.twips, 0), type: WidthType.DXA }, columnWidths: cells.map(cell => cell.twips),
    margins: { left: 0, right: 0, top: 0, bottom: 0 },
    rows: [new TableRow({
      children: cells.map(({ twips, ...cell }) => new TableCell({
        ...cell, width: { size: twips, type: WidthType.DXA }
      }))
    })]
  })
}

function header(resume: Resume, theme: Theme, width: number): Table[] {
  const { template } = resume
  const lines: Paragraph[] = []
  function line(value: string, style: IRunPropertiesOptions) {
    if (value) lines.push(new Paragraph({
      alignment: theme.align, spacing: { before: lines.length ? 70 : 0, line: 250 },
      children: runs(value, style)
    }))
  }
  line(clean(resume.name), { size: 48, bold: true, ...theme.name })
  line(clean(resume.title), { bold: true, ...theme.title })
  line(join([resume.email, resume.phone, resume.location, resume.linkedin || '']), { size: 19, color: theme.contact ?? muted })
  if (!lines.length) {
    if (!usesPortrait(template) || !resume.photo) return []
    lines.push(new Paragraph(''))
  }

  const padding = theme.padding ?? 0
  const initials = clean(resume.name).split(/\s+/u).slice(0, 2).map(part => Array.from(part)[0]).join('')
  const extras: Column[] = []
  if (usesPortrait(template) && (resume.photo || initials)) {
    const size = template === 'muse' ? 102 : 84
    const portrait = resume.photo
      ? [new ImageRun({
        type: 'jpg', data: Buffer.from(resume.photo.split(',')[1], 'base64'),
        transformation: { width: size, height: size }
      })]
      : runs(initials, { font: serif, size: 44, bold: true, color: '23424C' })
    extras.push({
      twips: size * 15 + 120, shading: { fill: resume.photo ? theme.banner ?? white : template === 'muse' ? 'FFFCFB' : 'E2EBE9' },
      verticalAlign: VerticalAlign.CENTER,
      children: [new Paragraph({ alignment: center, children: portrait })]
    })
  } else if (template === 'prism') {
    for (const fill of ['A03972', 'A84A34']) {
      extras.push({ twips: 1547, shading: { fill }, children: [new Paragraph('')] })
    }
  }
  const main: Column = {
    twips: width - extras.reduce((total, cell) => total + cell.twips, 0), children: lines,
    shading: theme.banner ? { fill: theme.banner } : undefined, borders: theme.borders,
    margins: { top: padding, bottom: padding || 180, left: template === 'relay' ? 240 : padding, right: padding }
  }
  return [columns(template === 'atlas' ? [...extras, main] : [main, ...extras])]
}

type Line = { kind: 'title' | 'meta' | 'bullet' | 'body' | 'skills'; text: string; first?: boolean }

function entry(title: string, org: string, dates: { startDate: string; endDate: string; location: string }, items: string[]) {
  const lines: Line[] = []
  const heading = join([title, org])
  const meta = join([join([dates.startDate, dates.endDate], ' – '), dates.location])
  if (heading) lines.push({ kind: 'title', text: heading })
  if (meta) lines.push({ kind: 'meta', text: meta })
  for (const text of items.map(clean).filter(Boolean)) lines.push({ kind: 'bullet', text })
  if (lines.length) lines[0].first = true
  return lines
}

function body(resume: Resume, theme: Theme, width: number): (Paragraph | Table)[] {
  const { template: t } = resume
  const words = resumeLabels[resume.language]
  const labels = [words.summary, words.skills, words.experience, words.education, otherLabels[resume.language]]
  const skills = resume.skills.map(clean).filter(Boolean)
  const sections: Line[][] = [
    clean(resume.summary) ? [{ kind: 'body', text: clean(resume.summary) }] : [],
    skills.length ? [{ kind: 'skills', text: join(skills) }] : [],
    resume.experience.flatMap(e => entry(e.role, e.company, e, e.highlights)),
    resume.education.flatMap(e => entry(join([e.degree, e.major ?? ''], ', '), e.school, e, e.details)),
    resume.other?.trim() ? [{ kind: 'body', text: clean(resume.other) }] : []
  ]
  const split = theme.sidebar && (sections[0].length || sections[2].length) && (sections[1].length || sections[3].length || sections[4].length)
  const main: Paragraph[] = []
  const aside: Paragraph[] = []
  const rows: Table[] = []
  // Word applies "keep with next" to a whole table row, which moved a long body to the next page.
  const keep = !split && t !== 'ember'
  let chapter = 0
  sections.forEach((lines, index) => {
    if (!lines.length) return
    const side = !!split && (index === 1 || index >= 3)
    const dark = side && t === 'atlas'
    const fill = t === 'mosaic' ? { fill: side ? 'FBE4DA' : 'E1F3EF' } : undefined
    const left = t === 'summit' ? rule('CAA25C', 12) : t === 'index' ? rule('272727') : undefined
    const inset = t === 'linen' ? 270 : left || fill ? 220 : 0
    const prefix = t === 'index' ? ` ${String(++chapter).padStart(2, '0')} ` : t === 'pulse' ? ' + ' : ''
    const title = new Paragraph({
      heading: HeadingLevel.HEADING_1, keepNext: keep || (!!split && (side ? aside : main).length > 0), alignment: t === 'linen' ? center : undefined,
      spacing: { before: 210, after: 90, line: 280 }, indent: { left: inset, right: inset },
      shading: t === 'ledger' ? { fill: 'EDF0F3' } : fill,
      border: {
        left: t === 'ledger' ? rule('253141', 18) : left,
        bottom: t === 'muse' ? rule('C998A4', 12, BorderStyle.DOTTED)
          : theme.underline ? rule(theme.underline) : undefined
      },
      children: [
        ...prefix ? [...runs(prefix, { color: white, font: mono, shading: { fill: t === 'index' ? '252525' : '085751' } }), new TextRun('  ')] : [],
        ...runs(t === 'prism' ? ` ${labels[index]} ` : labels[index], dark ? { color: 'C9F0F6' } : {})
      ]
    })
    const content = lines.map(({ text, kind, first }, i) => {
      const isEntry = kind !== 'body' && kind !== 'skills'
      const rail = isEntry && (t === 'relay' || t === 'orbit')
      const offset = rail ? 250 : inset
      const bullet = kind === 'bullet'
      const style: IRunPropertiesOptions = kind === 'meta'
        ? { size: 19, color: dark ? 'C9F0F6' : muted, ...(t === 'quartz' && { font: mono }) }
        : { color: dark ? white : ink, ...(kind === 'title' && { bold: true, size: side ? 20 : 21 }) }
      return new Paragraph({
        widowControl: true, wordWrap: true,
        heading: kind === 'title' ? HeadingLevel.HEADING_2 : undefined,
        keepNext: (keep || !!split) && (kind === 'title' || kind === 'meta') && !!lines[i + 1] && !lines[i + 1].first,
        spacing: { before: first && i ? 180 : 0, after: 20, line: theme.chip && kind === 'skills' ? 370 : 290 },
        indent: { left: offset + (bullet ? 270 : 0), hanging: bullet ? 270 : 0, right: inset },
        bullet: bullet ? { level: 0 } : undefined,
        shading: rail && t === 'orbit' ? { fill: 'F8F6FF' } : fill,
        border: {
          left: rail ? (t === 'relay' ? rule('94C6E5', 12) : rule('503B97', 24)) : left,
          bottom: t === 'quartz' && i === lines.length - 1 ? rule('D5D8DF') : undefined
        },
        children: kind === 'skills' && theme.chip
          ? skills.flatMap(skill => [...runs(` ${skill} `, { shading: { fill: theme.chip } }), new TextRun('  ')])
          : runs(text, style)
      })
    })
    if (t === 'ember') {
      rows.push(columns([
        { twips: 2578, children: [title] },
        { twips: width - 2578, margins: { top: 210, left: 120 }, children: content }
      ]))
    } else {
      const target = side ? aside : main
      target.push(title, ...content)
    }
  })
  if (rows.length) return rows
  if (!split) return main
  const narrow = Math.round((width - 270) * (t === 'mosaic' ? 0.4 : 1 / 3))
  const cells: Column[] = [
    { twips: width - narrow - 270, children: main },
    { twips: 270, children: [new Paragraph('')] },
    {
      twips: narrow, children: aside, shading: { fill: theme.sidebar },
      margins: { left: 180, right: 180, bottom: 210 },
      borders: t === 'harbor' ? { top: rule('258394', 24) } : undefined
    }
  ]
  return [columns(t === 'grove' ? cells.reverse() : cells)]
}

export function renderResumeWord(resume: Resume, paper: PaperSize = 'Letter', page: PageLayout = 'Normal'): Promise<Buffer> {
  const [vertical, horizontal] = pageMargins[page].map(twips)
  const margin = { top: vertical, bottom: vertical, left: horizontal, right: horizontal }
  const layout = resume.pdfLayout
  const theme: Theme = layout ? {
    serif: layout.serif, align: layout.align, name: { size: layout.nameSize * 2, color: layout.accent },
    heading: { color: layout.accent }, borders: { bottom: rule(layout.accent, 16) },
    sidebar: themes[layout.base].sidebar
  } : themes[resume.template]
  const base = {
    font: theme.serif ? serif : font('Arial'), size: 21, color: ink,
    rightToLeft: resume.language === 'ar',
    language: { value: { en: 'en-US', zh: 'zh-CN', es: 'es-ES', ja: 'ja-JP', ar: 'ar-SA', fr: 'fr-FR', de: 'de-DE' }[resume.language],
      eastAsia: resume.language === 'ja' ? 'ja-JP' : 'zh-CN' }
  }
  const [pageWidth, pageHeight] = paperDimensions[paper].map(twips)
  const width = pageWidth - margin.left - margin.right
  const children = [...header(resume, theme, width), ...body(resume, theme, width)]
  return Packer.toBuffer(new Document({
    creator: 'BestMe',
    styles: {
      default: {
        document: { run: base, paragraph: { spacing: { after: 0 } } },
        heading1: { run: { ...base, bold: true, size: 24, ...theme.heading } },
        heading2: { run: { ...base, bold: true } }
      }
    },
    sections: [{
      properties: { page: { size: { width: pageWidth, height: pageHeight }, margin } },
      children: children.length ? children : [new Paragraph('')]
    }]
  }))
}
