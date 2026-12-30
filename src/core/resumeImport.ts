import { z } from 'zod'
import { bulletPattern, emailPattern, linkedinPattern, matchesContact, parseResumeText, phonePattern, uniqueSkills, type Resume } from './resume'

export type ImportAnalysis = { resume: Resume; unassigned: number }

export const importPrompt = `Classify the text of an existing resume into fields. This is extraction, not writing.
Input lines are prefixed "L1: ", "L2: " and so on. Lines may be wrapped, out of order or missing their bullets. [EMAIL], [PHONE], [LINK] and [NAME] replace private details; never return them.
Copy every text value exactly from the lines, without the prefix. Never correct, translate, complete, summarize or invent. Use "" or [] when something is absent.
Decide by meaning, not position:
- name: the person's full name. A surname can look like a state code ("JANE MA" is a person, "Seattle WA" is a place). Use "" if it is shown as [NAME].
- title: the professional headline, which may contain | and /. location: where the person lives, with any relocation note.
- skills: every distinct skill the resume shows, as short names of at most five words. Include each tool, technology, platform, language, method and professional skill from the skills or tech stack section AND from the summary, jobs, projects and highlights. Do not drop any skill that is listed. For "Agile Development: Well-trained and good practices" return "Agile Development". For "Languages: Python, Go" return "Python" and "Go".
- experience: one item per job, in the original order. A role may contain a dash ("Senior Software Engineer - DevOps"). Separate company and city ("Baxter Bellevue, WA" is company "Baxter", location "Bellevue, WA"). Sentences above a heading belong to the previous job.
- education: separate degree, major, school and location.
- other: everything else worth keeping, such as Special Technical Highlights, projects, certifications and awards, including their headings.
summary, highlights, details and other are lists of [first line number, last line number], one pair per paragraph or bullet including its wrapped lines. Never use a line twice.
Return only {"name":"","title":"","location":"","summary":[[1,2]],"skills":[""],"experience":[{"role":"","company":"","location":"","startDate":"","endDate":"","highlights":[[3,4]]}],"education":[{"degree":"","major":"","school":"","location":"","startDate":"","endDate":"","details":[[5,5]]}],"other":[[6,6]]}.`

const all = (pattern: RegExp) => new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g')
const splitLines = (text: string) => text.replace(/\r\n?/gu, '\n').split('\n').map(line => line.trim())
  .filter(line => line && !/^--\s+\d+\s+of\s+\d+\s+--$/u.test(line))

/** Contact details are mapped locally, so the AI only sees placeholders for them. */
export function maskedLines(text: string): string[] {
  const { name, email, linkedin } = parseResumeText(text)
  // A name the local rules cannot confirm stays visible: identifying it is part of the task.
  const known = matchesContact(name, email, linkedin) ? name.toLowerCase() : ''
  return splitLines(text).map((line, index) => {
    let masked = line.replace(all(emailPattern), '[EMAIL]').replace(all(linkedinPattern), '[LINK]')
      .replace(/(?:https?:\/\/|www\.)[^\s|｜·]+/giu, '[LINK]')
      .replace(all(phonePattern), (match, phone: string) => match.replace(phone, '[PHONE]'))
    for (let at = known ? masked.toLowerCase().indexOf(known) : -1; at >= 0; at = masked.toLowerCase().indexOf(known)) {
      masked = masked.slice(0, at) + '[NAME]' + masked.slice(at + known.length)
    }
    return `L${index + 1}: ${masked}`
  })
}

const text = z.string().trim().max(400)
const ranges = z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])).max(400)
const period = { location: text, startDate: text, endDate: text }
const resultSchema = z.object({
  name: text, title: text, location: text, summary: ranges, skills: z.array(text).max(300),
  experience: z.array(z.object({ role: text, company: text, ...period, highlights: ranges })).max(60),
  education: z.array(z.object({ degree: text, major: text.default(''), school: text, ...period, details: ranges })).max(30),
  other: ranges
})

// Compare letters and digits only: spacing, dashes and line breaks differ harmlessly.
const comparable = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, '')

export function applyImport(source: string, output: unknown): ImportAnalysis {
  const base = parseResumeText(source)
  const lines = splitLines(source)
  const document = comparable(lines.join(' '))
  const result = resultSchema.parse(output)
  const used = new Set<number>()
  const values: string[] = []

  function verbatim(value: string) {
    if (value && !(comparable(value) && document.includes(comparable(value)))) {
      throw new Error('AI returned text that is not in the resume.')
    }
    if (value) values.push(comparable(value))
    return value
  }
  function passage([first, last]: [number, number]) {
    if (last < first || last > lines.length) throw new Error('AI returned invalid line numbers.')
    let joined = ''
    for (let index = first; index <= last; index++) {
      if (used.has(index)) throw new Error('AI assigned the same line twice.')
      used.add(index)
      const line = lines[index - 1].replace(bulletPattern, '')
      const tight = !joined || /[-\u00ad]$/u.test(joined) || (/[\p{Script=Han}，、]$/u.test(joined) && /^\p{Script=Han}/u.test(line))
      joined = joined.replace(/\u00ad$/u, '') + (tight ? '' : ' ') + line
    }
    return joined
  }
  const passages = (items: [number, number][]) => items.map(passage).filter(Boolean)
  const place = (entry: { location: string; startDate: string; endDate: string }) => ({
    location: verbatim(entry.location), startDate: verbatim(entry.startDate), endDate: verbatim(entry.endDate)
  })

  const experience = result.experience.map(entry => ({
    role: verbatim(entry.role), company: verbatim(entry.company), ...place(entry), highlights: passages(entry.highlights)
  }))
  const education = result.education.map(entry => ({
    degree: verbatim(entry.degree), ...(entry.major && { major: verbatim(entry.major) }), school: verbatim(entry.school),
    ...place(entry), details: passages(entry.details)
  }))
  if ((!experience.length && base.experience.length) || (!education.length && base.education.length)) {
    throw new Error('AI left out a section of the resume.')
  }
  // One paraphrased skill should not discard the whole analysis, and the AI must not lose skills found locally.
  const quoted = result.skills.filter(skill => skill && skill.split(/\s+/u).length <= 8 && comparable(skill) && document.includes(comparable(skill)))
  const skills = uniqueSkills([...base.skills.filter(skill => !quoted.length || skill.split(/\s+/u).length <= 4), ...quoted])
  values.push(...skills.map(comparable))
  const summary = passages(result.summary).join('\n')
  const other = passages(result.other).join('\n')
  const confirmed = matchesContact(base.name, base.email, base.linkedin)
  const resume: Resume = {
    ...base,
    name: confirmed ? base.name : verbatim(result.name) || base.name,
    title: verbatim(result.title) || base.title,
    location: verbatim(result.location) || base.location,
    summary: summary || base.summary,
    skills,
    experience, education, ...((other || base.other) && { other: other || base.other })
  }
  values.push(comparable(resume.name))
  // Headings and contact rows are short or already mapped; longer leftovers deserve a look.
  const unassigned = lines.filter((line, index) => {
    const value = comparable(line)
    return !used.has(index + 1) && line.split(/\s+/u).length > 4 && !emailPattern.test(line)
      && !values.some(item => item.length > 1 && (value.includes(item) || item.includes(value)))
  }).length
  return { resume, unassigned }
}
