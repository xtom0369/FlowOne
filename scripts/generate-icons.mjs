import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { deflateSync } from 'zlib'

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function renderIconPng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const outerR = size * 0.45
  const ringOuterR = size * 0.36
  const ringInnerR = size * 0.24
  const dotR = size * 0.12

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1)
    raw[rowOffset] = 0
    for (let x = 0; x < size; x++) {
      const px = rowOffset + 1 + x * 4
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy)

      let r = 0, g = 0, b = 0, a = 0
      if (dist <= outerR + 1.2) {
        const edgeAlpha = Math.max(0, Math.min(1, outerR + 1.2 - dist))
        const grad = y / size
        r = Math.round(18 - grad * 12)
        g = Math.round(138 - grad * 42)
        b = Math.round(255 - grad * 32)
        a = Math.round(edgeAlpha * 255)

        if (dist >= ringInnerR - 1.0 && dist <= ringOuterR - size * 0.03) {
          r = 255
          g = 255
          b = 255
        }
      }

      raw[px] = r
      raw[px + 1] = g
      raw[px + 2] = b
      raw[px + 3] = a
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const compressed = deflateSync(raw)
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))])
}

function buildIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // ICO
  header.writeUInt16LE(count, 4)

  const dirEntries = []
  let offset = 6 + count * 16

  for (const { size, buf } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry[2] = 0
    entry[3] = 0
    entry.writeUInt16LE(1, 4) // color planes
    entry.writeUInt16LE(32, 6) // bpp
    entry.writeUInt32LE(buf.length, 8)
    entry.writeUInt32LE(offset, 12)
    dirEntries.push(entry)
    offset += buf.length
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffersWithSizes.map((x) => x.buf)])
}

const outDir = join(process.cwd(), 'resources')
mkdirSync(outDir, { recursive: true })

const png512 = renderIconPng(512)
const png256 = renderIconPng(256)
const png64 = renderIconPng(64)
const png32 = renderIconPng(32)
const png16 = renderIconPng(16)

writeFileSync(join(outDir, 'icon.png'), png512)
writeFileSync(
  join(outDir, 'icon.ico'),
  buildIco([
    { size: 256, buf: png256 },
    { size: 64, buf: png64 },
    { size: 32, buf: png32 },
    { size: 16, buf: png16 }
  ])
)
console.log('Generated resources/icon.png (512x512) and resources/icon.ico successfully.')
