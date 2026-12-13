import { createCanvas, loadImage } from '@napi-rs/canvas'
import { load } from 'cheerio'
import { readFile, writeFile } from 'node:fs/promises'

const source = await readFile(new URL('02-renew.svg', import.meta.url), 'utf8')
const original = await loadImage(await readFile(new URL('../BestMe-original.png', import.meta.url)))
const size = 512
const tileRadius = 96
const leafGreen = '#508149'
// Match the unoccluded B in Renew; preserve the serif glyph's natural proportions.
const renewLetter = { centerX: 231, top: 98, height: 309 }

function layer(id, { green = false, gold = false } = {}) {
  const $ = load(source, { xml: true })
  if ($(`#${id}`).length !== 1) throw new Error(`Missing Renew layer: ${id}`)
  $('svg > *').not(`title, defs, #${id}`).remove()
  if (id === 'tile') {
    const tile = $('#tile rect').attr('rx', String(tileRadius))
    if (gold) {
      tile.attr('fill', '#f2cb78')
      $('#tile path').remove()
    } else {
      const innerRadius = tileRadius - 17
      $('#tile path').attr('d', `M37 316V${37 + innerRadius}a${innerRadius} ${innerRadius} 0 0 1 ${innerRadius}-${innerRadius}h${278 - innerRadius}`)
    }
  } else {
    // Both halves of the leaf share the same continuous right-hand edge.
    $('#leaf path').each((_, node) => {
      const path = $(node).attr('d')
      $(node).attr('d', path.replace('L422 336L425 337', ''))
    })
  }
  if (green) {
    const palette = {
      '#542a28': '#29432b', '#913e32': leafGreen, '#c3654e': '#87a45f',
      '#58282a': '#26432f', '#a94237': '#416c3d', '#bd6f55': '#688f54', '#efac85': '#c5d99b'
    }
    for (const attr of ['fill', 'stroke', 'stop-color']) {
      $(`[${attr}]`).each((_, node) => {
        const color = palette[$(node).attr(attr)]
        if (color) $(node).attr(attr, color)
      })
    }
  }
  return loadImage(Buffer.from($.xml()))
}

function serifLetter([red, green, blue], bowlColor, placement = renewLetter) {
  const art = createCanvas(size, size)
  const ctx = art.getContext('2d')
  ctx.drawImage(original, 0, 0)
  const image = ctx.getImageData(0, 0, size, size)
  const { data } = image
  // Recover the exact antialiased glyph from the solid gold tile, so no font installation is needed.
  const gold = data[(256 * size + 96) * 4]
  const ink = data[(256 * size + 185) * 4]
  if (gold !== 242 || ink !== 37) throw new Error('Original icon no longer uses the expected gold tile and serif letter.')
  let left = size, top = size, right = -1, bottom = -1
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] === 255 ? Math.round((gold - data[i]) * 255 / (gold - ink)) : 0
    data[i] = red
    data[i + 1] = green
    data[i + 2] = blue
    data[i + 3] = alpha
    // Fit the visible ink, ignoring the faint antialias fringe.
    if (alpha >= 224) {
      const x = (i / 4) % size
      const y = Math.floor(i / (size * 4))
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < left || bottom < top) throw new Error('Could not extract the Original serif B.')
  ctx.putImageData(image, 0, 0)
  const width = right - left + 1
  const height = bottom - top + 1
  const scale = placement.height / height
  const letter = createCanvas(size, size)
  const letterCtx = letter.getContext('2d')
  letterCtx.drawImage(art,
    placement.centerX - (left + width / 2) * scale, placement.top - top * scale,
    size * scale, size * scale)
  if (bowlColor) {
    // At this size the inner edge of the vertical stem ends at x=201.
    // Recolor the part to its right while retaining the whole glyph's antialiased edge.
    letterCtx.globalCompositeOperation = 'source-atop'
    letterCtx.fillStyle = bowlColor
    letterCtx.fillRect(201, 0, size - 201, size)
  }
  return letter
}

async function writeComparison(title, file, reference, candidates) {
  const art = createCanvas(44 + 279 * (candidates.length + 1), 396)
  const ctx = art.getContext('2d')
  ctx.fillStyle = '#eeeee8'
  ctx.fillRect(0, 0, art.width, art.height)
  ctx.fillStyle = '#212d25'
  ctx.font = 'bold 29px sans-serif'
  ctx.fillText(title, 28, 47)
  const cards = [reference]
  for (const [label, caption, output, base, leaf, letter, leafOffset = 0] of candidates) {
    const icon = createCanvas(size, size)
    const iconCtx = icon.getContext('2d')
    iconCtx.drawImage(base, 0, 0)
    iconCtx.drawImage(letter, 0, 0)
    iconCtx.drawImage(leaf, leafOffset, 0)
    await writeFile(new URL(`../${output}`, import.meta.url), icon.toBuffer('image/png'))
    cards.push([label, caption, icon])
  }
  for (const [i, [label, caption, image]] of cards.entries()) {
    const x = 28 + i * 279
    ctx.fillStyle = '#fffefa'
    ctx.beginPath()
    ctx.roundRect(x, 68, 267, 300, 14)
    ctx.fill()
    ctx.drawImage(image, x + 43, 82, 181, 181)
    ctx.fillStyle = '#212d25'
    ctx.font = 'bold 20px sans-serif'
    ctx.fillText(label, x + 18, 286)
    ctx.fillStyle = '#54625a'
    ctx.font = '15px sans-serif'
    ctx.fillText(caption, x + 18, 310)
    ctx.drawImage(image, x + 18, 324, 32, 32)
    ctx.drawImage(image, x + 56, 332, 16, 16)
    ctx.font = '12px sans-serif'
    ctx.fillText('32 / 16 px', x + 85, 344)
  }
  await writeFile(new URL(`../${file}`, import.meta.url), art.toBuffer('image/png'))
}

const darkInk = [37, 55, 42]
const spring = await layer('leaf', { green: true })
if (process.argv.includes('--interface')) {
  const icon = createCanvas(size, size)
  const ctx = icon.getContext('2d')
  // Keep the archived Original's tile and corners; clear only the old glyph's opaque gold interior.
  ctx.drawImage(original, 0, 0)
  ctx.fillStyle = '#f2cb78'
  ctx.fillRect(64, 110, 384, 292)
  ctx.drawImage(serifLetter(darkInk, undefined, { centerX: 244, top: 125, height: 260 }), 0, 0)
  const leafScale = .83
  ctx.drawImage(spring, 107, 73, size * leafScale, size * leafScale)
  await writeFile(new URL('../BestMe-interface.png', import.meta.url), icon.toBuffer('image/png'))
} else if (process.argv.includes('--gold-green-study')) {
  const gold = await layer('tile', { gold: true })
  const darkSerif = serifLetter(darkInk)
  const reference = await loadImage(await readFile(new URL('../BestMe-05-renew-gold-green.png', import.meta.url)))
  const shift = 16
  await writeComparison('BestMe  /  Gold Green variants', 'BestMe-gold-green-variants.png',
    ['Gold Green', 'Unchanged reference', reference], [
      ['1 / Leaf right', 'Letter unchanged', 'BestMe-06-gold-green-leaf-right.png', gold, spring, darkSerif, shift],
      ['2 / Deep green', 'Darker than leaf midtone', 'BestMe-07-gold-green-deep-bowls.png', gold, spring, serifLetter(darkInk, '#315a34'), shift],
      ['3 / Leaf green', 'Matches leaf midtone', 'BestMe-08-gold-green-matched-bowls.png', gold, spring, serifLetter(darkInk, leafGreen), shift],
      ['4 / Navy', 'Navy blue bowls', 'BestMe-09-gold-green-navy-bowls.png', gold, spring, serifLetter(darkInk, '#193653'), shift]
    ])
} else {
  const [renew, forest, gold, autumn] = await Promise.all([
    loadImage(Buffer.from(source)), layer('tile'), layer('tile', { gold: true }), layer('leaf')
  ])
  const darkSerif = serifLetter(darkInk)
  await writeComparison('BestMe  /  Renew variants', 'BestMe-renew-variants.png',
    ['Renew', 'Size reference', renew], [
      ['1 / Forest Serif', 'Ivory serif B, autumn leaf', 'BestMe-03-renew-serif.png', forest, autumn, serifLetter([243, 245, 233])],
      ['2 / Gold Autumn', 'Gold tile, autumn leaf', 'BestMe-04-renew-gold.png', gold, autumn, darkSerif],
      ['3 / Gold Green', 'Gold tile, green leaf', 'BestMe-05-renew-gold-green.png', gold, spring, darkSerif]
    ])
}
