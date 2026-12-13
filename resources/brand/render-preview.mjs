import { createCanvas, loadImage } from '@napi-rs/canvas'
import { readFile, writeFile } from 'node:fs/promises'

const concepts = [
  ['../BestMe-original.png', 'Original', 'Historical sidebar mark'],
  ['01-rise.svg', 'A · Rise', 'Smooth takeoff arc'],
  ['02-renew.svg', 'B \u00b7 Renew', 'Autumn leaf']
]
const art = createCanvas(45 + 365 * concepts.length, 496)
const ctx = art.getContext('2d')
ctx.fillStyle = '#eeeee8'
ctx.fillRect(0, 0, art.width, art.height)
ctx.fillStyle = '#1c2822'
ctx.font = 'bold 34px sans-serif'
ctx.fillText('BestMe  /  Icon directions', 45, 59)
for (const [i, [file, name, reason]] of concepts.entries()) {
  const image = await loadImage(await readFile(new URL(file, import.meta.url)))
  if (file.endsWith('.svg')) {
    const icon = createCanvas(512, 512)
    icon.getContext('2d').drawImage(image, 0, 0, icon.width, icon.height)
    await writeFile(new URL(`../BestMe-${file.replace(/\.svg$/, '.png')}`, import.meta.url), icon.toBuffer('image/png'))
  }
  const x = 43 + i * 365
  ctx.fillStyle = '#fffefa'
  ctx.beginPath()
  ctx.roundRect(x, 86, 324, 369, 16)
  ctx.fill()
  ctx.drawImage(image, x + 51, 101, 222, 222)
  ctx.fillStyle = '#212d25'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText(name, x + 24, 355)
  ctx.fillStyle = '#54625a'
  ctx.font = '17px sans-serif'
  ctx.fillText(reason, x + 24, 386)
  ctx.drawImage(image, x + 24, 405, 32, 32)
  ctx.drawImage(image, x + 64, 413, 16, 16)
  ctx.font = '13px sans-serif'
  ctx.fillText('32 / 16 px', x + 95, 427)
}
await writeFile(new URL('../BestMe-rise-renew-comparison.png', import.meta.url), art.toBuffer('image/png'))
