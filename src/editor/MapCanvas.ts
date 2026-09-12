import { resolveObjectSpriteId } from '../data/npcs/catalog'
import { eventZone, type MapScreen, type WorldAsset } from '../data/world/types'
import { EVENT_TYPE_TAGS } from './eventForms'
import { TilePainter } from '../render/TilePainter'

export type EditorTool = 'paint' | 'sprite' | 'erase' | 'collision' | 'event' | 'pick' | 'clone'

export interface MapCanvasView {
  showGrid: boolean
  showCollision: boolean
  showRaised: boolean
  showEdges: boolean
  showEvents: boolean
}

export interface MapCanvasOptions {
  canvas: HTMLCanvasElement
  map: MapScreen
  assets: Map<string, WorldAsset>
  view?: Partial<MapCanvasView>
  onHoverCell?: (cell: { x: number; y: number } | null) => void
}

export class MapCanvas {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private painter: TilePainter
  private map: MapScreen
  private view: MapCanvasView
  private onHoverCell?: (cell: { x: number; y: number } | null) => void
  private hover: { x: number; y: number } | null = null
  private zoom = 2
  private readonly handleMouseMove: (event: MouseEvent) => void
  private readonly handleMouseLeave: () => void

  constructor(options: MapCanvasOptions) {
    this.canvas = options.canvas
    this.ctx = options.canvas.getContext('2d')!
    this.painter = new TilePainter(this.ctx, options.assets)
    this.map = options.map
    this.view = {
      showGrid: true,
      showCollision: true,
      showRaised: true,
      showEdges: true,
      showEvents: true,
      ...options.view,
    }
    this.onHoverCell = options.onHoverCell

    this.handleMouseMove = (event: MouseEvent) => {
      const cell = this.eventToCell(event)
      const changed = cell?.x !== this.hover?.x || cell?.y !== this.hover?.y
      this.hover = cell
      if (changed) {
        this.onHoverCell?.(cell)
        this.render()
      }
    }

    this.handleMouseLeave = () => {
      this.hover = null
      this.onHoverCell?.(null)
      this.render()
    }

    this.canvas.addEventListener('mousemove', this.handleMouseMove)
    this.canvas.addEventListener('mouseleave', this.handleMouseLeave)

    void this.painter.preloadImages().then(() => this.render())
  }

  destroy(): void {
    this.canvas.removeEventListener('mousemove', this.handleMouseMove)
    this.canvas.removeEventListener('mouseleave', this.handleMouseLeave)
  }

  /** Swaps the map and reloads any new imagery. Use render() for plain edits. */
  setMap(map: MapScreen): void {
    this.map = map
    void this.painter.preloadImages().then(() => this.render())
  }

  setAssets(assets: Map<string, WorldAsset>): void {
    this.painter.setAssets(assets)
    void this.painter.preloadImages().then(() => this.render())
  }

  setView(view: Partial<MapCanvasView>): void {
    this.view = { ...this.view, ...view }
    this.render()
  }

  setZoom(zoom: number): void {
    this.zoom = zoom
    this.render()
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
    this.painter.drawObjects(this.map, scale, undefined, (object) => resolveObjectSpriteId(this.map, object))

    if (this.view.showCollision) this.drawCollision(scale)
    if (this.view.showRaised) this.drawRaised(scale)
    if (this.view.showGrid) this.drawGrid(scale)
    if (this.view.showEvents) this.drawEvents(scale)
    if (this.view.showEdges) this.drawEdgeMarkers(scale)
    this.drawHover(scale)
  }

  /** Events are invisible in game, so the editor tags each tile that carries one. */
  private drawEvents(scale: number): void {
    const tilePx = this.map.tileSize * scale
    const fontSize = Math.max(7, Math.round(tilePx * 0.24))
    const seen = new Map<string, number>()

    for (const event of this.map.events) {
      const key = `${event.x},${event.y}`
      const index = seen.get(key) ?? 0
      seen.set(key, index + 1)
      if (index > 1) continue

      const zone = eventZone(event)
      const px = zone.x * tilePx
      const py = zone.y * tilePx
      const tag = EVENT_TYPE_TAGS[event.type]

      if (index === 0) {
        this.ctx.fillStyle =
          event.type === 'encounter' ? 'rgba(168, 72, 60, 0.28)' : 'rgba(96, 168, 214, 0.26)'
        this.ctx.fillRect(px, py, zone.w * tilePx, zone.h * tilePx)
        this.ctx.strokeStyle =
          event.type === 'encounter' ? 'rgba(200, 120, 90, 0.9)' : 'rgba(140, 205, 245, 0.9)'
        this.ctx.lineWidth = 1
        this.ctx.strokeRect(px + 0.5, py + 0.5, zone.w * tilePx - 1, zone.h * tilePx - 1)
      }

      this.ctx.font = `bold ${fontSize}px monospace`
      this.ctx.textAlign = 'left'
      this.ctx.textBaseline = 'top'
      const textY = py + 2 + index * (fontSize + 1)
      const textWidth = this.ctx.measureText(tag).width

      this.ctx.fillStyle = 'rgba(10, 20, 28, 0.82)'
      this.ctx.fillRect(px + 1, textY - 1, textWidth + 4, fontSize + 2)
      this.ctx.fillStyle = '#bfe4fb'
      this.ctx.fillText(tag, px + 3, textY)
    }
  }

  private drawCollision(scale: number): void {
    const tilePx = this.map.tileSize * scale

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (!this.map.collision[y]?.[x]) continue
        const px = x * tilePx
        const py = y * tilePx

        this.ctx.fillStyle = 'rgba(214, 78, 78, 0.32)'
        this.ctx.fillRect(px, py, tilePx, tilePx)

        this.ctx.strokeStyle = 'rgba(255, 120, 120, 0.65)'
        this.ctx.lineWidth = 1
        this.ctx.beginPath()
        this.ctx.moveTo(px, py + tilePx)
        this.ctx.lineTo(px + tilePx, py)
        this.ctx.moveTo(px, py)
        this.ctx.lineTo(px + tilePx, py + tilePx)
        this.ctx.stroke()
      }
    }
  }

  private drawRaised(scale: number): void {
    const tilePx = this.map.tileSize * scale

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (!this.map.raised?.[y]?.[x]) continue
        const px = x * tilePx
        const py = y * tilePx
        this.ctx.strokeStyle = 'rgba(201, 168, 76, 0.85)'
        this.ctx.lineWidth = 2
        this.ctx.strokeRect(px + 2, py + 2, tilePx - 4, tilePx - 4)
      }
    }
  }

  private drawGrid(scale: number): void {
    const { tileSize, width, height } = this.map
    this.ctx.strokeStyle = 'rgba(255,255,255,0.09)'
    this.ctx.lineWidth = 1

    for (let x = 0; x <= width; x++) {
      const px = Math.floor(x * tileSize * scale) + 0.5
      this.ctx.beginPath()
      this.ctx.moveTo(px, 0)
      this.ctx.lineTo(px, height * tileSize * scale)
      this.ctx.stroke()
    }

    for (let y = 0; y <= height; y++) {
      const py = Math.floor(y * tileSize * scale) + 0.5
      this.ctx.beginPath()
      this.ctx.moveTo(0, py)
      this.ctx.lineTo(width * tileSize * scale, py)
      this.ctx.stroke()
    }
  }

  private drawEdgeMarkers(scale: number): void {
    const { tileSize, width, height, edges } = this.map
    const mapWidth = width * tileSize * scale
    const mapHeight = height * tileSize * scale
    const thickness = Math.max(3, 2 * scale)

    const drawEdge = (side: keyof typeof edges, x: number, y: number, w: number, h: number) => {
      const edge = edges[side]
      if (!edge.mapId && !edge.blocked) return
      this.ctx.fillStyle = edge.blocked ? 'rgba(206, 86, 86, 0.85)' : 'rgba(120, 190, 100, 0.85)'
      this.ctx.fillRect(x, y, w, h)
    }

    drawEdge('north', 0, 0, mapWidth, thickness)
    drawEdge('south', 0, mapHeight - thickness, mapWidth, thickness)
    drawEdge('west', 0, 0, thickness, mapHeight)
    drawEdge('east', mapWidth - thickness, 0, thickness, mapHeight)
  }

  private drawHover(scale: number): void {
    if (!this.hover) return
    const tilePx = this.map.tileSize * scale
    this.ctx.strokeStyle = 'rgba(255, 226, 150, 0.9)'
    this.ctx.lineWidth = 2
    this.ctx.strokeRect(this.hover.x * tilePx + 1, this.hover.y * tilePx + 1, tilePx - 2, tilePx - 2)
  }

  eventToCell(event: MouseEvent): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null

    const scaleX = this.canvas.width / rect.width
    const scaleY = this.canvas.height / rect.height
    const px = (event.clientX - rect.left) * scaleX
    const py = (event.clientY - rect.top) * scaleY
    const x = Math.floor(px / (this.map.tileSize * this.zoom))
    const y = Math.floor(py / (this.map.tileSize * this.zoom))

    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return null
    return { x, y }
  }
}
