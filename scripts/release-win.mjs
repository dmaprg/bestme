import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const sideBySide = process.argv[2] === '--side-by-side'
const notes = process.argv.slice(sideBySide ? 3 : 2).map(line => line.trim()).filter(Boolean)
if (!notes.length) throw new Error('Pass release notes after npm run release:win --')
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' })
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args])
if (process.platform !== 'win32' || process.env.CI) throw new Error('Run this release locally on Windows.')
if (!git('diff', '--cached', '--name-only') || git('diff', '--name-only')) {
  throw new Error('Stage the intended project changes first. Do not leave unstaged tracked changes.')
}
if (git('rev-parse', 'HEAD') !== git('rev-parse', '@{upstream}')) {
  throw new Error('Synchronize the branch with its upstream before releasing.')
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const [major, minor, patch] = pkg.version.split('.').map(Number)
const next = `${major}.${minor}.${patch + 1}`
const output = sideBySide ? resolve('release', next) : resolve('release')
const file = `docs/releases/v${next}.md`
if (existsSync(file)) throw new Error(`Release notes already exist: ${file}`)
const timestamp = new Date().toISOString()
npm('version', next, '--no-git-tag-version', '--ignore-scripts')
const updated = JSON.parse(readFileSync('package.json', 'utf8'))
updated.releasedAt = timestamp
writeFileSync('package.json', JSON.stringify(updated, null, 2) + '\n')
writeFileSync(file, `# BestMe ${next}\n\n${timestamp}\n\n${notes.map(line => `- ${line}`).join('\n')}\n`, { flag: 'wx' })
npm('run', 'package:win', '--', `--config.directories.output=${output}`)
run(process.execPath, ['scripts/windows-portable-smoke.mjs', resolve(output, 'BestMe.exe')])
process.env.BESTME_EXECUTABLE = resolve(output, 'win-unpacked', 'BestMe.exe')
npm('run', 'smoke')
run(process.execPath, ['node_modules/electron/cli.js', 'scripts/render-smoke.mjs'])
run('git', ['add', '--', 'package.json', 'package-lock.json', file])
run('git', ['diff', '--cached', '--check'])
run('git', ['commit', '-m', `Release BestMe ${next}`, '-m', notes.join('\n'),
  '-m', 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>'])
run('git', ['push'])
