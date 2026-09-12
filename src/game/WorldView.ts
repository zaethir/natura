import { resolveObjectSpriteId } from '../data/npcs/catalog'
import {
  FACING_VECTORS,
  eventIsActive,
  isTileBlocked,
  objectIsVisible,
  type Facing,
  type MapScreen,
  type WorldAsset,
} from '../data/world/types'
import { TilePainter } from '../render/TilePainter'

export { FACING_VECTORS, type Facing }

const MARKER_BODY = '#c9a84c'
const MARKER_HIGHLIGHT = '#f2e2a8'
const MARKER_OUTLINE = '#1b1408'

export interface WorldViewOptions {
  canvas: HTMLCanvasElement
  map: MapScreen
  assets: Map<string, WorldAsset>
  zoom?: number
}

/**
 * Read-only view of a map with the player marker on top. Ground and sprites
 * share TilePainter with the editor; the raised collision cues are gameplay-only.
 */
export class WorldView {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private painter: TilePainter
  private map: MapScreen
  private assets: Map<string, WorldAsset>
  private zoom: number
  private playerX = 0
  private playerY = 0
  private facing: Facing = 'south'
  private flags: Record<string, boolean> = {}
  private floats: Array<{ x: number; y: number; text: string; born: number; life: number }> = []
  private raf: number | null = null

  constructor(options: WorldViewOptions) {
    this.canvas = options.canvas
    this.ctx = options.canvas.getContext('2d')!
    this.painter = new TilePainter(this.ctx, options.assets)
    this.map = options.map
    this.assets = options.assets
    this.zoom = options.zoom ?? 2

    void this.painter.preloadImages().then(() => this.render())
  }

  setFlags(flags: Record<string, boolean> | undefined): void {
    this.flags = flags ?? {}
  }

  setMap(map: MapScreen): void {
    this.map = map
  }

  setPlayer(x: number, y: number, facing: Facing): void {
    this.playerX = x
    this.playerY = y
    this.facing = facing
    if (this.hasFacingEventMark()) this.ensureTick()
  }

  render(): void {
    const scale = this.zoom
    const { tileSize, width, height } = this.map
    const pixelWidth = width * tileSize * scale
    const pixelHeight = height * tileSize * scale

    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth
      this.canvas.height = pixelHeight
    }

    this.ctx.clearRect(0, 0, pixelWidth, pixelHeight)
    this.ctx.imageSmoothingEnabled = false

    this.painter.drawGround(this.map, scale)
    this.drawRaisedCollision(scale)
    this.drawEventObjectHalos(scale)
    this.painter.drawObjects(this.map, scale, (object) => objectIsVisible(object, this.flags), (object) =>
      resolveObjectSpriteId(this.map, object),
    )
    this.drawPlayer(scale)
    this.drawFloats(scale)
  }

  /**
   * Gameplay-only raised lip. Autodraw covers blocked ground; the `raised`
   * overlay can force the same box on any tile, including under sprites.
   */
  private drawRaisedCollision(scale: number): void {
    const ctx = this.ctx
    const tilePx = this.map.tileSize * scale
    const inset = Math.max(1.5, scale * 0.85)
    const blur = Math.max(1.2, scale * 0.9)

    ctx.save()
    ctx.filter = `blur(${blur}px)`
    ctx.strokeStyle = 'rgba(10, 7, 4, 0.42)'
    ctx.lineWidth = Math.max(2, scale * 1.15)
    ctx.lineJoin = 'miter'

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (!this.shouldDrawRaisedBox(x, y)) continue
        const px = x * tilePx + inset
        const py = y * tilePx + inset
        const size = tilePx - inset * 2
        ctx.strokeRect(px, py, size, size)
      }
    }

    ctx.filter = 'none'
    ctx.lineWidth = Math.max(1, scale * 0.7)

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (!this.shouldDrawRaisedBox(x, y)) continue
        const px = x * tilePx
        const py = y * tilePx
        const x1 = px + inset
        const y1 = py + inset
        const x2 = px + tilePx - inset
        const y2 = py + tilePx - inset

        ctx.strokeStyle = 'rgba(255, 244, 214, 0.28)'
        ctx.beginPath()
        ctx.moveTo(x1, y2)
        ctx.lineTo(x1, y1)
        ctx.lineTo(x2, y1)
        ctx.stroke()

        ctx.strokeStyle = 'rgba(8, 6, 4, 0.38)'
        ctx.beginPath()
        ctx.moveTo(x2, y1)
        ctx.lineTo(x2, y2)
        ctx.lineTo(x1, y2)
        ctx.stroke()
      }
    }

    ctx.restore()
  }

  /**
   * Soft silhouette shadow around event sprites. Throbs gold when the player
   * is facing that tile, like a selection cursor.
   */
  private drawEventObjectHalos(scale: number): void {
    const tilePx = this.map.tileSize * scale
    const seen = new Set<string>()
    const facing = this.facingEventCell()
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 420)

    for (const object of this.map.objects) {
      if (!objectIsVisible(object, this.flags)) continue
      if (!this.hasAttachedEvent(object.x, object.y)) continue
      const key = `${object.x},${object.y}`
      if (seen.has(key)) continue
      seen.add(key)

      const assetId = resolveObjectSpriteId(this.map, object)
      const asset = this.assets.get(assetId)
      const overhang = asset ? Math.max(0, asset.height - this.map.tileSize) * scale : 0
      const selected = facing?.x === object.x && facing?.y === object.y
      const gold = { r: 201, g: 168, b: 76 }
      const halo = selected
        ? {
            r: 232,
            g: 208,
            b: 140,
            a: 0.42 + pulse * 0.38,
            blur: (4.2 + pulse * 3.4) * scale,
            outline: { ...gold, a: 0.5 + pulse * 0.35, spread: 2.6 * scale, blur: 1.15 * scale },
          }
        : {
            r: 10,
            g: 7,
            b: 4,
            a: 0.58,
            blur: 4.4 * scale,
            outline: { ...gold, a: 0.36, spread: 2.4 * scale, blur: 1.05 * scale },
          }

      this.painter.drawSilhouetteHalo(
        assetId,
        object.x * tilePx,
        object.y * tilePx - overhang,
        scale,
        object.x,
        object.y,
        halo,
      )
    }
  }

  private hasAttachedEvent(x: number, y: number): boolean {
    return this.map.events.some((event) => {
      if (event.x !== x || event.y !== y) return false
      if (event.type === 'arrival' || event.type === 'encounter') return false
      return eventIsActive(event, this.flags)
    })
  }

  private facingEventCell(): { x: number; y: number } | null {
    const [dx, dy] = FACING_VECTORS[this.facing]
    const x = this.playerX + dx
    const y = this.playerY + dy
    if (!this.hasAttachedEvent(x, y)) return null
    const hasObject = this.map.objects.some(
      (object) => object.x === x && object.y === y && objectIsVisible(object, this.flags),
    )
    return hasObject ? { x, y } : null
  }

  private hasFacingEventMark(): boolean {
    return this.facingEventCell() !== null
  }

  /** Autodraw for blocked ground, plus any tile authored on the raised overlay. */
  private shouldDrawRaisedBox(x: number, y: number): boolean {
    if (this.map.raised?.[y]?.[x]) return true
    return this.isRaisedGroundTile(x, y)
  }
  private isRaisedGroundTile(x: number, y: number): boolean {
    if (!isTileBlocked(this.map, x, y)) return false
    return !this.hasBlockingObject(x, y)
  }

  private hasBlockingObject(x: number, y: number): boolean {
    return this.map.objects.some(
      (object) => object.x === x && object.y === y && objectIsVisible(object, this.flags) && this.objectBlocks(object),
    )
  }

  /**
   * True when this sprite is why you cannot walk the cell, or when the asset is
   * marked solid (warehouses on wall tiles, NPCs on cobble, barrels on planks).
   */
  private objectBlocks(object: MapScreen['objects'][number]): boolean {
    const asset = this.assets.get(object.assetId)
    if (asset?.solid) return true
    if (!isTileBlocked(this.map, object.x, object.y)) return false
    const groundId = this.map.ground[object.y]?.[object.x]
    return groundId ? this.assets.get(groundId)?.solid !== true : true
  }

  addFloat(x: number, y: number, text: string): void {
    this.floats.push({ x, y, text, born: performance.now(), life: 1400 })
    this.ensureTick()
  }

  destroy(): void {
    if (this.raf !== null) cancelAnimationFrame(this.raf)
    this.raf = null
    this.floats = []
  }

  private drawPlayer(scale: number): void {
    const ctx = this.ctx
    const tilePx = this.map.tileSize * scale
    const cx = this.playerX * tilePx + tilePx / 2
    const cy = this.playerY * tilePx + tilePx / 2
    const radius = tilePx * 0.3

    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
    ctx.beginPath()
    ctx.ellipse(cx, cy + radius * 0.9, radius * 0.8, radius * 0.32, 0, 0, Math.PI * 2)
    ctx.fill()

    const diamond = (halfWidth: number, halfHeight: number) => {
      ctx.beginPath()
      ctx.moveTo(cx, cy - halfHeight)
      ctx.lineTo(cx + halfWidth, cy)
      ctx.lineTo(cx, cy + halfHeight)
      ctx.lineTo(cx - halfWidth, cy)
      ctx.closePath()
    }

    diamond(radius * 0.72, radius)
    ctx.fillStyle = MARKER_BODY
    ctx.fill()
    ctx.lineWidth = Math.max(1, scale)
    ctx.strokeStyle = MARKER_OUTLINE
    ctx.stroke()

    diamond(radius * 0.32, radius * 0.46)
    ctx.fillStyle = MARKER_HIGHLIGHT
    ctx.fill()

    const [dx, dy] = FACING_VECTORS[this.facing]
    ctx.beginPath()
    ctx.arc(cx + dx * radius * 1.1, cy + dy * radius * 1.1, Math.max(1.5, radius * 0.18), 0, Math.PI * 2)
    ctx.fillStyle = MARKER_HIGHLIGHT
    ctx.fill()
    ctx.strokeStyle = MARKER_OUTLINE
    ctx.stroke()
  }

  private drawFloats(scale: number): void {
    const now = performance.now()
    const tilePx = this.map.tileSize * scale
    const ctx = this.ctx
    ctx.save()
    ctx.font = `${Math.max(12, 7 * scale)}px "Source Serif 4", Georgia, serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (const float of this.floats) {
      const t = Math.min(1, (now - float.born) / float.life)
      const cx = float.x * tilePx + tilePx / 2
      const cy = float.y * tilePx + tilePx / 2 - t * tilePx * 0.7
      ctx.globalAlpha = 1 - t
      ctx.fillStyle = '#e8efe3'
      ctx.strokeStyle = '#1b1408'
      ctx.lineWidth = 3
      ctx.strokeText(float.text, cx, cy)
      ctx.fillText(float.text, cx, cy)
    }

    ctx.restore()
  }

  private ensureTick(): void {
    if (this.raf !== null) return
    const tick = () => {
      const now = performance.now()
      this.floats = this.floats.filter((float) => now - float.born < float.life)
      this.render()
      if (this.floats.length || this.hasFacingEventMark()) this.raf = requestAnimationFrame(tick)
      else this.raf = null
    }
    this.raf = requestAnimationFrame(tick)
  }
}
