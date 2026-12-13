// Renders every FastDownload app, tray, store, and installer icon from the
// vector source in build/brand/fastdownload-icon.svg.
//
//   node scripts/render-app-icons.mjs
//
// The source keeps the white glyph in its first <g fill="#FFFFFF"> group so
// monochrome tray and macOS foreground variants can reuse it. After a run,
// execute `pnpm run build:installer-images` to refresh the NSIS bitmaps and
// update the Motrix.icon digests in scripts/release-signing-input.mjs.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { initWasm, Resvg } from '@resvg/resvg-wasm'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const WASM_PATH = require.resolve('@resvg/resvg-wasm/index_bg.wasm')

const ACTIVE_GREEN = '#28CE42'
const BRAND_BLUE = '#2563EB'

const iconSource = await readFile(
  path.join(ROOT, 'build/brand/fastdownload-icon.svg'),
  'utf8'
)
const glyphMatch = iconSource.match(/<g fill="#FFFFFF">([\s\S]*?)<\/g>/)
if (!glyphMatch) throw new Error('Icon source is missing its glyph group')
const GLYPH = glyphMatch[1]
// Bounding box of the glyph inside the 1024 source canvas.
const GLYPH_BOX = { x: 282, y: 200, width: 460, height: 668 }

function stripRoot(svg) {
  return svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
}

const ICON_BODY = stripRoot(iconSource)

function svgDoc(width, height, body, viewBox = `0 0 ${width} ${height}`) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">${body}</svg>`
}

/** Places the glyph so its bounding box fits a square of `size` at (x, y). */
function glyphAt(x, y, size, fill) {
  const scale = size / GLYPH_BOX.height
  const offsetX = x + (size - GLYPH_BOX.width * scale) / 2
  const tx = offsetX - GLYPH_BOX.x * scale
  const ty = y - GLYPH_BOX.y * scale
  return `<g fill="${fill}" transform="translate(${tx} ${ty}) scale(${scale})">${GLYPH}</g>`
}

/** Places the full app icon (1024 canvas) as a square of `size` at (x, y). */
function iconAt(x, y, size, idSuffix = '') {
  const body = idSuffix
    ? ICON_BODY.replaceAll('fd-bg', `fd-bg${idSuffix}`).replaceAll(
        'fd-shine',
        `fd-shine${idSuffix}`
      )
    : ICON_BODY
  return `<g transform="translate(${x} ${y}) scale(${size / 1024})">${body}</g>`
}

function render(svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
  })
  try {
    return Buffer.from(resvg.render().asPng())
  } finally {
    resvg.free()
  }
}

function buildIco(entries) {
  const header = Buffer.alloc(6 + 16 * entries.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  let offset = header.length
  entries.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index
    header[at] = size >= 256 ? 0 : size
    header[at + 1] = size >= 256 ? 0 : size
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(png.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...entries.map((entry) => entry.png)])
}

function buildIcns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const head = Buffer.alloc(8)
    head.write(type, 0, 'latin1')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const body = Buffer.concat(chunks)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'latin1')
  head.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([head, body])
}

async function write(relativePath, data) {
  const target = path.join(ROOT, relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, data)
  console.log(`wrote ${relativePath}`)
}

await initWasm(await readFile(WASM_PATH))

const appIcon = svgDoc(1024, 1024, ICON_BODY)
const appPng = (size) => render(appIcon, size)

// ─── Windows / macOS application icons ─────────────────────
await write(
  'build/icon.ico',
  buildIco(
    [16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: appPng(size) }))
  )
)
await write(
  'build/icon.icns',
  buildIcns([
    { type: 'ic11', png: appPng(32) },
    { type: 'ic12', png: appPng(64) },
    { type: 'ic07', png: appPng(128) },
    { type: 'ic13', png: appPng(256) },
    { type: 'ic08', png: appPng(256) },
    { type: 'ic14', png: appPng(512) },
    { type: 'ic09', png: appPng(512) },
    { type: 'ic10', png: appPng(1024) },
  ])
)
await write('build/256x256.png', appPng(256))

// ─── macOS Icon Composer document (keeps its existing file names) ──
await write(
  'build/Motrix.icon/Assets/MO-solid-1024.png',
  render(svgDoc(1024, 1024, glyphAt(212, 212, 600, '#FFFFFF')), 1024)
)
await write(
  'build/Motrix.icon/Assets/Glass-WhiteRim-1024.png',
  render(
    svgDoc(
      1024,
      1024,
      `${ICON_BODY.match(/<defs>[\s\S]*?<\/defs>/)[0]}<rect width="1024" height="1024" fill="url(#fd-bg)"/><rect width="1024" height="1024" fill="url(#fd-shine)"/>`
    ),
    1024
  )
)

// ─── Web and renderer assets ───────────────────────────────
await write('public/app-icon.png', appPng(512))
await write('public/apple-touch-icon.png', appPng(256))
await write(
  'public/favicon.ico',
  buildIco([16, 32, 48].map((size) => ({ size, png: appPng(size) })))
)

// ─── Windows Store tiles ───────────────────────────────────
await write('build/appx/Square150x150Logo.png', appPng(300))
await write('build/appx/Square44x44Logo.png', appPng(88))
await write('build/appx/StoreLogo.png', appPng(100))
await write(
  'build/appx/Wide310x150Logo.png',
  render(svgDoc(620, 300, iconAt(190, 20, 260)), 620)
)

// ─── Tray icons ────────────────────────────────────────────
const activeDot = (cx, cy, r, ring) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ACTIVE_GREEN}"${ring ? ` stroke="#FFFFFF" stroke-width="${ring}"` : ''}/>`

const colorfulNormal = svgDoc(512, 512, iconAt(0, 0, 512))
const colorfulActive = svgDoc(
  512,
  512,
  `${iconAt(0, 0, 512)}${activeDot(424, 88, 72, 16)}`
)
for (const [name, svg] of [
  ['normal', colorfulNormal],
  ['active', colorfulActive],
]) {
  await write(`extra/tray/mo-tray-colorful-${name}.png`, render(svg, 512))
  await write(
    `extra/tray/mo-tray-colorful-${name}.ico`,
    buildIco(
      [16, 20, 24, 32, 48, 64, 128, 256].map((size) => ({
        size,
        png: render(svg, size),
      }))
    )
  )
}

// Asset names describe the background: dark uses white artwork, light uses black.
const monoTray = (fill, active) =>
  svgDoc(
    32,
    32,
    `${glyphAt(2, 2, 28, fill)}${active ? activeDot(26, 26, 5, 0) : ''}`
  )
for (const [theme, fill] of [
  ['dark', '#FFFFFF'],
  ['light', '#000000'],
]) {
  for (const state of ['normal', 'active']) {
    const png = render(monoTray(fill, state === 'active'), 32)
    await write(`extra/tray/mo-tray-${theme}-${state}@1x.png`, png)
    await write(`extra/tray/mo-tray-${theme}-${state}@2x.png`, png)
  }
}
// Speedometer composition source (macOS template image, alpha only).
await write(
  'extra/tray/tray.svg',
  `<svg width="32" height="32" xmlns="http://www.w3.org/2000/svg">
    <title>FastDownload tray icon</title>
    ${glyphAt(2, 2, 28, '#000')}
</svg>
`
)

// ─── .torrent file association icon ────────────────────────
const torrentIcon = svgDoc(
  256,
  256,
  `<defs><linearGradient id="band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1D4ED8"/><stop offset="1" stop-color="#06B6D4"/></linearGradient></defs>
<path d="M64 16 H168 L216 64 V216 Q216 240 192 240 H64 Q40 240 40 216 V40 Q40 16 64 16 Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="4"/>
<path d="M168 16 V48 Q168 64 184 64 H216 Z" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="4" stroke-linejoin="round"/>
<rect x="42" y="106" width="172" height="72" fill="url(#band)"/>
<g transform="translate(98 124) scale(0.6)" fill="none" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
  <path d="M0 0 V60 M0 0 H22 A14 14 0 0 1 22 28 H0 M0 28 H25 A16 16 0 0 1 25 60 H0"/>
  <path d="M58 0 H100 M79 0 V60"/>
</g>
${glyphAt(110, 192, 36, BRAND_BLUE)}`
)
await write(
  'build/torrent.ico',
  buildIco(
    [16, 24, 32, 48, 64, 128, 256].map((size) => ({
      size,
      png: render(torrentIcon, size),
    }))
  )
)
await write(
  'build/torrent.icns',
  buildIcns(
    [
      ['ic11', 32],
      ['ic12', 64],
      ['ic07', 128],
      ['ic13', 256],
      ['ic08', 256],
      ['ic14', 512],
      ['ic09', 512],
      ['ic10', 1024],
    ].map(([type, size]) => ({ type, png: render(torrentIcon, size) }))
  )
)

// ─── NSIS installer design sources ─────────────────────────
await write(
  'build/installer-header.png',
  render(
    svgDoc(
      150,
      57,
      `<rect width="150" height="57" fill="#FFFFFF"/>${iconAt(97, 5, 47)}`
    ),
    150
  )
)
await write(
  'build/installer-sidebar.png',
  render(
    svgDoc(
      164,
      314,
      `<defs><linearGradient id="sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#FFFFFF"/><stop offset="1" stop-color="#CFF4FC"/></linearGradient></defs>
<rect width="164" height="314" fill="url(#sb)"/>
${glyphAt(30, 150, 150, BRAND_BLUE).replace('<g ', '<g opacity="0.08" ')}
${iconAt(36, 36, 92)}`
    ),
    164
  )
)

// Report the Icon Composer digests that the release signing input pins.
for (const file of [
  'build/Motrix.icon/icon.json',
  'build/Motrix.icon/Assets/Glass-WhiteRim-1024.png',
  'build/Motrix.icon/Assets/MO-solid-1024.png',
]) {
  const digest = createHash('sha256')
    .update(await readFile(path.join(ROOT, file)))
    .digest('hex')
  console.log(`sha256 ${digest}  ${file}`)
}
