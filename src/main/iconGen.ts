import { NativeImage, nativeImage } from 'electron'
import { deflateSync } from 'zlib'

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

/**
 * Generates a crisp RGBA PNG buffer of a concentric glowing emerald/indigo Flow emblem.
 * Works identically on Windows and macOS without external binary assets.
 */
export function generateFlowIconPng(size = 64, active = false): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const outerR = size * 0.44
  const ringInnerR = size * 0.28
  const dotR = size * 0.14

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1)
    raw[rowOffset] = 0 // filter none
    for (let x = 0; x < size; x++) {
      const px = rowOffset + 1 + x * 4
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy)

      let r = 0
      let g = 0
      let b = 0
      let a = 0

      if (dist <= outerR + 1.0) {
        const edgeAlpha = Math.max(0, Math.min(1, outerR + 1.0 - dist))
        // Clean Apple squircle/disc gradient base (#0A84FF -> #0062CC, or #34C759 when active)
        const grad = y / size
        if (active) {
          r = Math.round(48 - grad * 14)
          g = Math.round(209 - grad * 28)
          b = Math.round(88 - grad * 18)
        } else {
          r = Math.round(18 - grad * 12)
          g = Math.round(138 - grad * 42)
          b = Math.round(255 - grad * 32)
        }
        a = Math.round(edgeAlpha * 255)

        // Crisp white inner focus ring
        if (dist >= ringInnerR - 0.8 && dist <= outerR - size * 0.12) {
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
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const compressed = deflateSync(raw)
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

export function createAppIcon(size = 64, active = false): NativeImage {
  const buf = generateFlowIconPng(size, active)
  return nativeImage.createFromBuffer(buf)
}
