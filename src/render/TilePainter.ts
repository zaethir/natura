import type { MapScreen, WorldAsset } from '../data/world/types'

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'

/** Deterministic 0..1 value so tile detail never flickers between renders. */
export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Draws ground tiles and sprite objects. Shared by the map editor and the game
 * viewport so a map looks identical in both.
 */
export class TilePainter {
  private ctx: CanvasRenderingContext2D
  private assets: Map<string, WorldAsset>
  private imageCache = new Map<string, HTMLImageElement>()
  private haloCanvas?: HTMLCanvasElement

  constructor(ctx: CanvasRenderingContext2D, assets: Map<string, WorldAsset>) {
    this.ctx = ctx
    this.assets = assets
  }

  setAssets(assets: Map<string, WorldAsset>): void {
    this.assets = assets
  }

  async preloadImages(): Promise<void> {
    const loads: Promise<void>[] = []

    for (const asset of this.assets.values()) {
      if (asset.source !== 'file' || !asset.path || this.imageCache.has(asset.path)) continue
      const path = asset.path
      loads.push(
        new Promise((resolve) => {
          const img = new Image()
          img.onload = () => resolve()
          img.onerror = () => resolve()
          img.src = path
          this.imageCache.set(path, img)
        }),
      )
    }

    await Promise.all(loads)
  }

  drawGround(map: MapScreen, scale: number): void {
    const tilePx = map.tileSize * scale

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const assetId = map.ground[y]?.[x]
        if (!assetId) {
          this.drawVoid(x * tilePx, y * tilePx, tilePx)
          continue
        }
        this.drawAsset(assetId, x * tilePx, y * tilePx, scale, x, y)
      }
    }
  }

  drawObjects(
    map: MapScreen,
    scale: number,
    visible?: (object: MapScreen['objects'][number]) => boolean,
    spriteId?: (object: MapScreen['objects'][number]) => string,
  ): void {
    const tilePx = map.tileSize * scale

    for (const object of [...map.objects].sort((a, b) => a.layer - b.layer)) {
      if (visible && !visible(object)) continue
      const assetId = spriteId?.(object) ?? object.assetId
      const asset = this.assets.get(assetId)
      const overhang = asset ? Math.max(0, asset.height - map.tileSize) * scale : 0
      this.drawAsset(assetId, object.x * tilePx, object.y * tilePx - overhang, scale, object.x, object.y)
    }
  }

  /**
   * Soft coloured halo that follows the sprite's opaque pixels, plus an optional
   * gold ring a few pixels outside the silhouette. Live view only.
   */
  drawSilhouetteHalo(
    assetId: string,
    px: number,
    py: number,
    scale: number,
    tileX: number,
    tileY: number,
    halo: {
      r: number
      g: number
      b: number
      a: number
      blur: number
      outline?: { r: number; g: number; b: number; a: number; spread: number; blur: number }
    },
  ): void {
    const asset = this.assets.get(assetId)
    const w = (asset?.width ?? 32) * scale
    const h = (asset?.height ?? 32) * scale
    const blur = Math.max(1, halo.blur)
    const spread = Math.max(0, halo.outline?.spread ?? 0)
    const outlineBlur = Math.max(0, halo.outline?.blur ?? 0)
    const pad = Math.ceil(Math.max(blur, outlineBlur) * 2 + spread) + 4
    const bw = Math.ceil(w + pad * 2)
    const bh = Math.ceil(h + pad * 2)
    const buf = this.ensureHaloBuffer(bw, bh)
    const bctx = buf.getContext('2d', { willReadFrequently: true })
    if (!bctx) return

    bctx.clearRect(0, 0, buf.width, buf.height)
    const previous = this.ctx
    this.ctx = bctx
    this.drawAsset(assetId, pad, pad, scale, tileX, tileY)
    this.ctx = previous

    let pixels: ImageData
    try {
      pixels = bctx.getImageData(0, 0, bw, bh)
    } catch {
      this.ctx.save()
      this.ctx.shadowColor = `rgba(${halo.r}, ${halo.g}, ${halo.b}, ${halo.a})`
      this.ctx.shadowBlur = blur
      this.drawAsset(assetId, px, py, scale, tileX, tileY)
      this.ctx.restore()
      return
    }

    const data = pixels.data
    const count = bw * bh
    const opaque = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
      opaque[i] = data[i * 4 + 3] >= 28 ? 1 : 0
    }

    for (let i = 0; i < count; i++) {
      const p = i * 4
      if (!opaque[i]) {
        data[p + 3] = 0
        continue
      }
      data[p] = halo.r
      data[p + 1] = halo.g
      data[p + 2] = halo.b
      data[p + 3] = 255
    }
    bctx.putImageData(pixels, 0, 0)

    this.ctx.save()
    this.ctx.imageSmoothingEnabled = true
    this.ctx.filter = `blur(${blur}px)`
    this.ctx.globalAlpha = halo.a
    this.ctx.drawImage(buf, 0, 0, bw, bh, px - pad, py - pad, bw, bh)
    this.ctx.restore()

    const outline = halo.outline
    if (!outline || spread < 1) return

    const radius = Math.max(1, Math.round(spread))
    const radiusSq = radius * radius
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x
        const p = i * 4
        if (opaque[i]) {
          data[p + 3] = 0
          continue
        }
        let near = false
        for (let dy = -radius; dy <= radius && !near; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= bh) continue
          for (let dx = -radius; dx <= radius; dx++) {
            if (dx * dx + dy * dy > radiusSq) continue
            const nx = x + dx
            if (nx < 0 || nx >= bw) continue
            if (opaque[ny * bw + nx]) {
              near = true
              break
            }
          }
        }
        if (!near) {
          data[p + 3] = 0
          continue
        }
        data[p] = outline.r
        data[p + 1] = outline.g
        data[p + 2] = outline.b
        data[p + 3] = 255
      }
    }
    bctx.putImageData(pixels, 0, 0)

    this.ctx.save()
    this.ctx.imageSmoothingEnabled = true
    this.ctx.filter = `blur(${Math.max(0.6, outlineBlur)}px)`
    this.ctx.globalAlpha = outline.a
    this.ctx.drawImage(buf, 0, 0, bw, bh, px - pad, py - pad, bw, bh)
    this.ctx.restore()
  }

  private ensureHaloBuffer(width: number, height: number): HTMLCanvasElement {
    if (!this.haloCanvas) this.haloCanvas = document.createElement('canvas')
    if (this.haloCanvas.width < width) this.haloCanvas.width = width
    if (this.haloCanvas.height < height) this.haloCanvas.height = height
    return this.haloCanvas
  }

  drawAsset(assetId: string, px: number, py: number, scale: number, tileX = 0, tileY = 0): void {
    const asset = this.assets.get(assetId)
    if (!asset) {
      this.drawMissing(px, py, 32 * scale)
      return
    }

    const w = asset.width * scale
    const h = asset.height * scale

    if (asset.source === 'builtin') {
      this.ctx.fillStyle = asset.color ?? '#444'
      this.ctx.fillRect(px, py, w, h)
      this.drawTexture(asset, px, py, w, h, tileX, tileY)
      return
    }

    if (asset.source === 'emoji') {
      const size = Math.min(w, h) * 0.82
      this.ctx.font = `${size}px ${EMOJI_FONT}`
      this.ctx.textAlign = 'center'
      this.ctx.textBaseline = 'middle'
      this.ctx.fillText(asset.glyph ?? '?', px + w / 2, py + h / 2 + size * 0.05)
      return
    }

    const image = asset.path ? this.imageCache.get(asset.path) : undefined
    if (image?.complete && image.naturalWidth > 0) {
      this.ctx.drawImage(image, px, py, w, h)
    } else {
      this.drawMissing(px, py, Math.min(w, h))
    }
  }

  drawVoid(px: number, py: number, size: number): void {
    this.ctx.fillStyle = '#14100f'
    this.ctx.fillRect(px, py, size, size)
    this.ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    this.ctx.beginPath()
    this.ctx.moveTo(px, py)
    this.ctx.lineTo(px + size, py + size)
    this.ctx.stroke()
  }

  private drawMissing(px: number, py: number, size: number): void {
    this.ctx.fillStyle = '#5a2540'
    this.ctx.fillRect(px, py, size, size)
    this.ctx.fillStyle = '#e089b8'
    this.ctx.font = `${Math.max(8, size * 0.5)}px sans-serif`
    this.ctx.textAlign = 'center'
    this.ctx.textBaseline = 'middle'
    this.ctx.fillText('?', px + size / 2, py + size / 2)
  }

  private drawTexture(
    asset: WorldAsset,
    px: number,
    py: number,
    w: number,
    h: number,
    tileX: number,
    tileY: number,
  ): void {
    const texture = asset.texture ?? 'flat'
    if (texture === 'flat') return

    const accent = asset.accent ?? 'rgba(255,255,255,0.12)'
    this.ctx.fillStyle = accent
    this.ctx.strokeStyle = accent
    this.ctx.lineWidth = Math.max(1, w / 32)

    const unit = w / 32

    switch (texture) {
      case 'noise': {
        for (let i = 0; i < 10; i++) {
          const rx = hash2(tileX, tileY, i) * (w - 3 * unit)
          const ry = hash2(tileX, tileY, i + 50) * (h - 3 * unit)
          this.ctx.fillRect(px + rx, py + ry, 2 * unit, 2 * unit)
        }
        break
      }
      case 'grass': {
        for (let i = 0; i < 7; i++) {
          const rx = hash2(tileX, tileY, i) * (w - 2 * unit)
          const ry = hash2(tileX, tileY, i + 90) * (h - 5 * unit)
          this.ctx.fillRect(px + rx, py + ry, unit, 4 * unit)
        }
        break
      }
      case 'dots': {
        for (let i = 0; i < 8; i++) {
          const rx = hash2(tileX, tileY, i + 7) * (w - 2 * unit)
          const ry = hash2(tileX, tileY, i + 31) * (h - 2 * unit)
          this.ctx.fillRect(px + rx, py + ry, unit, unit)
        }
        break
      }
      case 'waves': {
        for (let row = 0; row < 3; row++) {
          const offset = hash2(tileX, tileY, row) * 8 * unit
          const y = py + (row + 0.5) * (h / 3)
          this.ctx.beginPath()
          this.ctx.moveTo(px + (offset % (w - 10 * unit)), y)
          this.ctx.lineTo(px + (offset % (w - 10 * unit)) + 8 * unit, y)
          this.ctx.stroke()
        }
        break
      }
      case 'rocks': {
        for (let i = 0; i < 4; i++) {
          const rx = hash2(tileX, tileY, i + 3) * (w - 9 * unit)
          const ry = hash2(tileX, tileY, i + 17) * (h - 7 * unit)
          this.ctx.fillRect(px + rx, py + ry, 7 * unit, 5 * unit)
        }
        break
      }
      case 'dunes': {
        for (let row = 0; row < 4; row++) {
          const y = py + (row + 0.5) * (h / 4)
          const offset = hash2(tileX, tileY, row + 11) * (w / 2)
          this.ctx.fillRect(px + offset, y, w / 2.5, unit)
        }
        break
      }
      case 'planks': {
        const boards = 4
        for (let row = 0; row < boards; row++) {
          const y = py + ((row + 0.5) * h) / boards
          this.ctx.fillRect(px, y, w, Math.max(1, unit * 0.7))
          const seam = hash2(tileX, tileY, row + 21) * (w * 0.6) + w * 0.15
          this.ctx.fillRect(px + seam, py + (row * h) / boards, unit, h / boards)
        }
        break
      }
      case 'tiles': {
        this.ctx.strokeRect(px + unit, py + unit, w / 2 - unit * 1.5, h / 2 - unit * 1.5)
        this.ctx.strokeRect(px + w / 2 + unit * 0.5, py + unit, w / 2 - unit * 1.5, h / 2 - unit * 1.5)
        this.ctx.strokeRect(px + unit, py + h / 2 + unit * 0.5, w / 2 - unit * 1.5, h / 2 - unit * 1.5)
        this.ctx.strokeRect(
          px + w / 2 + unit * 0.5,
          py + h / 2 + unit * 0.5,
          w / 2 - unit * 1.5,
          h / 2 - unit * 1.5,
        )
        break
      }
      case 'bricks': {
        const rows = 4
        const brickH = h / rows
        for (let row = 0; row < rows; row++) {
          const offset = row % 2 === 0 ? 0 : w / 4
          const y = py + row * brickH
          this.ctx.fillRect(px, y, w, unit * 0.6)
          for (let col = 0; col < 3; col++) {
            const x = px + ((col * w) / 2 + offset) % w
            this.ctx.fillRect(x, y, unit * 0.6, brickH)
          }
        }
        break
      }
      case 'carpet': {
        this.ctx.strokeRect(px + 2 * unit, py + 2 * unit, w - 4 * unit, h - 4 * unit)
        this.ctx.fillRect(px + w / 2 - unit, py + 3 * unit, 2 * unit, h - 6 * unit)
        this.ctx.fillRect(px + 3 * unit, py + h / 2 - unit, w - 6 * unit, 2 * unit)
        break
      }
      case 'shells': {
        for (let i = 0; i < 5; i++) {
          const rx = hash2(tileX, tileY, i + 40) * (w - 5 * unit)
          const ry = hash2(tileX, tileY, i + 61) * (h - 4 * unit)
          this.ctx.beginPath()
          this.ctx.ellipse(px + rx + 2 * unit, py + ry + 2 * unit, 2.2 * unit, 1.4 * unit, 0, 0, Math.PI * 2)
          this.ctx.stroke()
        }
        break
      }
      case 'books': {
        for (let i = 0; i < 5; i++) {
          const x = px + (i + 0.35) * (w / 5)
          const bh = h * (0.45 + hash2(tileX, tileY, i + 8) * 0.4)
          this.ctx.fillRect(x, py + h - bh - unit, 2.2 * unit, bh)
        }
        this.ctx.fillRect(px, py + h - unit * 1.4, w, unit * 1.4)
        break
      }
    }
  }
}
