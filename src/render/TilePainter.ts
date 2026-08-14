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

  drawObjects(map: MapScreen, scale: number, visible?: (object: MapScreen['objects'][number]) => boolean): void {
    const tilePx = map.tileSize * scale

    for (const object of [...map.objects].sort((a, b) => a.layer - b.layer)) {
      if (visible && !visible(object)) continue
      const asset = this.assets.get(object.assetId)
      const overhang = asset ? Math.max(0, asset.height - map.tileSize) * scale : 0
      this.drawAsset(object.assetId, object.x * tilePx, object.y * tilePx - overhang, scale, object.x, object.y)
    }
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
    }
  }
}
