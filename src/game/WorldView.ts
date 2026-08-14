import { FACING_VECTORS, objectIsVisible, type Facing, type MapScreen, type WorldAsset } from '../data/world/types'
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
 * Read-only view of a map with the player marker on top. Shares its tile
 * drawing with the editor so authored maps look the same in both.
 */
export class WorldView {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private painter: TilePainter
  private map: MapScreen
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
    this.painter.drawObjects(this.map, scale, (object) => objectIsVisible(object, this.flags))
    this.drawPlayer(scale)
    this.drawFloats(scale)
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
      if (this.floats.length) this.raf = requestAnimationFrame(tick)
      else this.raf = null
    }
    this.raf = requestAnimationFrame(tick)
  }
}
