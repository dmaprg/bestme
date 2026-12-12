import { expect, it } from 'vitest'
import { defaultSources, discoverBoard, importJob } from '../src/main/jobs'

// These public endpoints are intentionally not a dependency of the offline build.
for (const source of defaultSources) {
  it.skipIf(process.env.BESTME_LIVE_CHECKS !== '1')(`reads the public ${source.kind} board for ${source.company}`, async () => {
    const jobs = await discoverBoard(source)
    const posting = jobs.find(job => job.country === 'US' || job.country === 'CA')
    expect(posting?.description.length).toBeGreaterThan(50)
    const imported = await importJob(posting!.url)
    expect(imported.id).toBe(posting!.id)
    expect(imported.description.length).toBeGreaterThan(50)
  }, 35_000)
}
