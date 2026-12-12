import { mkdir, writeFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'

// Generate the small geometric BestMe brand mark without a platform-specific graphics tool.
const size = 512
const data = Buffer.alloc((size * 4 + 1) * size)
const circle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) < r
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const bg = Math.hypot(Math.max(0, Math.abs(x - 256) - 170), Math.max(0, Math.abs(y - 256) - 170)) < 65
    const stem = x >= 145 && x < 198 && y > 115 && y < 397
    const upper = (x >= 198 && x <= 267 && y > 115 && y < 255) || (x > 267 && circle(x, y, 267, 185, 70))
    const lower = (x >= 198 && x <= 280 && y >= 255 && y < 397) || (x > 280 && circle(x, y, 280, 326, 71))
    const hole1 = x >= 198 && ((x < 260 && y > 156 && y < 222) || (x >= 260 && circle(x, y, 260, 189, 33)))
    const hole2 = x >= 198 && ((x < 277 && y > 280 && y < 354) || (x >= 277 && circle(x, y, 277, 317, 37)))
    const mark = (stem || upper || lower) && !(hole1 || hole2)
    if (bg) data.set(mark ? [29, 52, 40, 255] : [242, 203, 120, 255], y * (size * 4 + 1) + 1 + x * 4)
  }
}
function chunk(name, body) {
  const content = Buffer.concat([Buffer.from(name), body])
  let crc = -1
  for (const byte of content) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  const output = Buffer.alloc(8 + content.length)
  output.writeUInt32BE(body.length)
  content.copy(output, 4)
  output.writeUInt32BE((crc ^ -1) >>> 0, output.length - 4)
  return output
}
const header = Buffer.alloc(13)
header.writeUInt32BE(size, 0)
header.writeUInt32BE(size, 4)
header[8] = 8
header[9] = 6
const image = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
  chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0))])
await mkdir(new URL('../resources/', import.meta.url), { recursive: true })
await writeFile(new URL('../resources/icon.png', import.meta.url), image)
