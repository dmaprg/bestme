import { spawn } from 'node:child_process'
import { access, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { retrySharingViolation, updateLatestShortcut, windowsOutputDir } from './windows-latest.mjs'

if (process.platform !== 'win32') throw new Error('Run the Windows portable build on Windows.')
const root = fileURLToPath(new URL('../', import.meta.url))
const release = join(root, 'release')
const cli = join(root, 'node_modules', 'electron-builder', 'cli.js')
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const artifact = `BestMe-${version}-Windows-x64-portable.exe`

async function build(output) {
  const child = spawn(process.execPath, [cli, '--win', 'portable', '--x64', '--publish', 'never',
    ...process.argv.slice(2), `--config.directories.output=${output}`], { cwd: root, stdio: 'inherit' })
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
}

// Build out of sight, then replace the one published directory. If anything
// fails before the new shortcut is published, restore the previous build.
const output = join(release, windowsOutputDir)
await mkdir(release, { recursive: true })
const staging = await mkdtemp(join(release, '.bestme-win-stage-'))
const fresh = join(staging, 'package')
const backup = join(staging, 'previous')
const remove = path => retrySharingViolation(() => rm(path, { recursive: true, force: true, maxRetries: 2 }))
const move = (from, to) => retrySharingViolation(() => rename(from, to))
let restoreNeeded = false
try {
  const code = await build(fresh)
  if (code !== 0) throw new Error(`Windows portable build failed (exit ${code ?? 'unknown'}). The previous release was not replaced.`)
  await Promise.all([access(join(fresh, artifact)), access(join(fresh, 'win-unpacked', 'BestMe.exe'))])
  const previous = await lstat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (previous) {
    if (!previous.isDirectory() || previous.isSymbolicLink()) throw new Error(`Not a build directory: ${output}`)
    await move(output, backup)
    restoreNeeded = true
  }
  let published = false
  try {
    await move(fresh, output)
    published = true
    await updateLatestShortcut(join(output, 'win-unpacked', 'BestMe.exe'), release)
    restoreNeeded = false
  } catch (error) {
    if (published) await move(output, fresh)
    if (restoreNeeded) {
      await move(backup, output)
      restoreNeeded = false
    }
    throw error
  }
  console.log(`Standalone portable executable: ${join(output, artifact)}`)

  // Migrate old versioned outputs only after the new executable is in place.
  for (const entry of await readdir(release, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^pc-v\d+\.\d+(?:\.\d+)?(?:-[\w.-]+)?$/i.test(entry.name)) continue
    const old = join(release, entry.name)
    const contents = await readdir(old)
    if (contents.some(name => /^BestMe-.+-Windows-x64-portable\.exe$/i.test(name))) await remove(old)
  }
} finally {
  if (restoreNeeded) console.error(`The previous build was retained at ${backup}`)
  else await remove(staging)
}
