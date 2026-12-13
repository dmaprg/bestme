import { access, readFile, writeFile } from 'node:fs/promises'

const icon = new URL('../resources/icon.png', import.meta.url)
const original = new URL('../resources/BestMe-original.png', import.meta.url)
const selected = await readFile(new URL('../resources/BestMe-07-gold-green-deep-bowls.png', import.meta.url))

// Archive the prior icon once, before replacing the packaged icon with Deep Green.
try {
  await access(original)
} catch (error) {
  if (error.code !== 'ENOENT') throw error
  const previous = await readFile(icon)
  if (previous.equals(selected)) throw new Error('The previous app icon must be restored before it can be archived.')
  await writeFile(original, previous, { flag: 'wx' })
}
await writeFile(icon, selected)
