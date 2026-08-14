import { Panel, type PanelAction, type PanelRect } from './Panel'

export interface PanelState {
  x: number
  y: number
  width: number
  height: number
  open: boolean
  collapsed: boolean
}

export type PanelLayout = Record<string, PanelState>

export interface PanelDefinition {
  id: string
  title: string
  defaultRect: PanelRect
  minWidth?: number
  minHeight?: number
  resizable?: boolean
  /** Fills the panel body. Runs once, when the panel is opened. */
  render: (body: HTMLElement) => void
}

/** Panels land on this grid unless an edge snap wins. */
const GRID = 16
/** How close an edge has to be before it snaps to a neighbour. */
const SNAP_THRESHOLD = 8
const BASE_Z = 10

interface DragState {
  panel: Panel
  pointerId: number
  mode: 'move' | 'resize'
  offsetX: number
  offsetY: number
  startWidth: number
  startHeight: number
}

/**
 * Owns the window behaviour for every panel: dragging, resizing, focus order,
 * snapping and layout persistence.
 *
 * Panels are clamped inside the layer, so one can never be dragged somewhere
 * the player cannot grab it back from and no recovery command is needed.
 */
export class PanelManager {
  private readonly layer: HTMLElement
  private readonly definitions = new Map<string, PanelDefinition>()
  private readonly panels = new Map<string, Panel>()
  private readonly states = new Map<string, PanelState>()
  private readonly onLayoutChange: ((layout: PanelLayout) => void) | null

  private drag: DragState | null = null
  private focusedId: string | null = null
  private nextZ = BASE_Z

  private readonly handlePointerMove = (event: PointerEvent) => this.onPointerMove(event)
  private readonly handlePointerUp = (event: PointerEvent) => this.onPointerUp(event)
  private readonly handleWindowResize = () => this.clampAll()

  constructor(options: {
    layer: HTMLElement
    onLayoutChange?: (layout: PanelLayout) => void
  }) {
    this.layer = options.layer
    this.onLayoutChange = options.onLayoutChange ?? null

    window.addEventListener('pointermove', this.handlePointerMove)
    window.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('pointercancel', this.handlePointerUp)
    window.addEventListener('resize', this.handleWindowResize)
  }

  register(definition: PanelDefinition): void {
    this.definitions.set(definition.id, definition)
    if (!this.states.has(definition.id)) {
      this.states.set(definition.id, {
        ...definition.defaultRect,
        open: false,
        collapsed: false,
      })
    }
  }

  /**
   * Seeds saved geometry. Call after registering and before opening, so a
   * restored panel opens where the player left it. Unknown ids are ignored so
   * a removed panel cannot poison the save.
   */
  applyLayout(layout: PanelLayout | undefined): void {
    if (!layout) return
    for (const [id, saved] of Object.entries(layout)) {
      const definition = this.definitions.get(id)
      if (!definition) continue
      this.states.set(id, {
        x: Number.isFinite(saved.x) ? saved.x : definition.defaultRect.x,
        y: Number.isFinite(saved.y) ? saved.y : definition.defaultRect.y,
        width: Math.max(
          definition.minWidth ?? 0,
          Number.isFinite(saved.width) ? saved.width : definition.defaultRect.width,
        ),
        height: Math.max(
          definition.minHeight ?? 0,
          Number.isFinite(saved.height) ? saved.height : definition.defaultRect.height,
        ),
        open: saved.open === true,
        collapsed: saved.collapsed === true,
      })
    }
  }

  getLayout(): PanelLayout {
    const layout: PanelLayout = {}
    for (const [id, state] of this.states) layout[id] = { ...state }
    return layout
  }

  /** Opens every panel whose saved state says it was open. */
  openSaved(): void {
    for (const [id, state] of this.states) {
      if (state.open) this.open(id)
    }
  }

  isOpen(id: string): boolean {
    return this.panels.has(id)
  }

  toggle(id: string): void {
    if (this.isOpen(id)) this.close(id)
    else this.open(id)
  }

  open(id: string): void {
    const definition = this.definitions.get(id)
    if (!definition || this.panels.has(id)) {
      if (this.panels.has(id)) this.focus(id)
      return
    }

    const state = this.states.get(id) ?? {
      ...definition.defaultRect,
      open: true,
      collapsed: false,
    }

    const panel = new Panel({
      id,
      title: definition.title,
      rect: { x: state.x, y: state.y, width: state.width, height: state.height },
      minWidth: definition.minWidth,
      minHeight: definition.minHeight,
      resizable: definition.resizable,
    })

    panel.onAction = (action, target) => this.handleAction(action, target)
    panel.element.addEventListener('pointerdown', () => this.focus(id))
    panel.titleBar.addEventListener('pointerdown', (event) =>
      this.beginDrag(event, panel, 'move'),
    )
    panel.grip?.addEventListener('pointerdown', (event) =>
      this.beginDrag(event, panel, 'resize'),
    )

    definition.render(panel.body)
    this.layer.append(panel.element)
    this.panels.set(id, panel)

    panel.setCollapsed(state.collapsed)
    this.states.set(id, { ...state, open: true })
    this.clampToBounds(panel)
    this.focus(id)
    this.emitLayout()
  }

  close(id: string): void {
    const panel = this.panels.get(id)
    if (!panel) return

    this.commitRect(panel)
    panel.destroy()
    this.panels.delete(id)

    const state = this.states.get(id)
    if (state) this.states.set(id, { ...state, open: false })

    if (this.focusedId === id) {
      this.focusedId = null
      const next = Array.from(this.panels.keys()).pop()
      if (next) this.focus(next)
    }

    this.emitLayout()
  }

  focus(id: string): void {
    if (this.focusedId === id) return
    this.focusedId = id
    for (const [panelId, panel] of this.panels) {
      panel.setFocused(panelId === id)
    }
    const panel = this.panels.get(id)
    if (panel) panel.setZIndex(++this.nextZ)
  }

  destroy(): void {
    window.removeEventListener('pointermove', this.handlePointerMove)
    window.removeEventListener('pointerup', this.handlePointerUp)
    window.removeEventListener('pointercancel', this.handlePointerUp)
    window.removeEventListener('resize', this.handleWindowResize)
    for (const panel of this.panels.values()) panel.destroy()
    this.panels.clear()
    this.drag = null
  }

  // ---------------------------------------------------------------- actions

  private handleAction(action: PanelAction, panel: Panel): void {
    if (action === 'close') {
      this.close(panel.id)
      return
    }

    if (action === 'collapse') {
      panel.setCollapsed(!panel.isCollapsed())
      const state = this.states.get(panel.id)
      if (state) this.states.set(panel.id, { ...state, collapsed: panel.isCollapsed() })
      this.emitLayout()
      return
    }

    if (panel.isMaximised()) {
      panel.setMaximised(false)
    } else {
      const bounds = this.bounds()
      panel.setMaximised(true, { x: 0, y: 0, width: bounds.width, height: bounds.height })
    }
    this.commitRect(panel)
    this.emitLayout()
  }

  // ------------------------------------------------------------ interaction

  private beginDrag(event: PointerEvent, panel: Panel, mode: 'move' | 'resize'): void {
    if (event.button !== 0) return
    if (mode === 'move' && panel.isMaximised()) return
    event.preventDefault()

    const rect = panel.getRect()
    this.drag = {
      panel,
      pointerId: event.pointerId,
      mode,
      offsetX: event.clientX - rect.x,
      offsetY: event.clientY - rect.y,
      startWidth: rect.width,
      startHeight: rect.height,
    }

    if (mode === 'move') panel.setDragging(true)
    this.focus(panel.id)
  }

  private onPointerMove(event: PointerEvent): void {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointerId) return
    event.preventDefault()

    const bounds = this.bounds()
    const rect = drag.panel.getRect()

    if (drag.mode === 'move') {
      const rawX = event.clientX - drag.offsetX - bounds.left
      const rawY = event.clientY - drag.offsetY - bounds.top
      const x = this.snap(rawX, this.edgeCandidates(drag.panel, 'x', rect.width))
      const y = this.snap(rawY, this.edgeCandidates(drag.panel, 'y', rect.height))
      drag.panel.setRect({
        x: clampValue(x, 0, Math.max(0, bounds.width - rect.width)),
        y: clampValue(y, 0, Math.max(0, bounds.height - rect.height)),
      })
      return
    }

    const rawWidth = event.clientX - bounds.left - rect.x
    const rawHeight = event.clientY - bounds.top - rect.y
    const width = clampValue(
      Math.round(rawWidth / GRID) * GRID,
      drag.panel.minWidth,
      Math.max(drag.panel.minWidth, bounds.width - rect.x),
    )
    const height = clampValue(
      Math.round(rawHeight / GRID) * GRID,
      drag.panel.minHeight,
      Math.max(drag.panel.minHeight, bounds.height - rect.y),
    )
    drag.panel.setRect({ width, height })
  }

  private onPointerUp(event: PointerEvent): void {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointerId) return

    drag.panel.setDragging(false)
    this.commitRect(drag.panel)
    this.drag = null
    this.emitLayout()
  }

  // ---------------------------------------------------------------- geometry

  private bounds(): { left: number; top: number; width: number; height: number } {
    const box = this.layer.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  }

  /**
   * Positions this panel's leading edge could take to line up with a
   * neighbour: flush left, flush right, or butted against either side.
   */
  private edgeCandidates(panel: Panel, axis: 'x' | 'y', size: number): number[] {
    const candidates: number[] = []
    for (const [id, other] of this.panels) {
      if (id === panel.id) continue
      const rect = other.getRect()
      const start = axis === 'x' ? rect.x : rect.y
      const extent = axis === 'x' ? rect.width : rect.height
      candidates.push(start, start + extent, start - size, start + extent - size)
    }
    return candidates
  }

  private snap(value: number, candidates: number[]): number {
    let best = value
    let bestDistance = SNAP_THRESHOLD + 1

    for (const candidate of candidates) {
      const distance = Math.abs(value - candidate)
      if (distance < bestDistance) {
        bestDistance = distance
        best = candidate
      }
    }

    if (bestDistance <= SNAP_THRESHOLD) return best
    return Math.round(value / GRID) * GRID
  }

  private clampToBounds(panel: Panel): void {
    const bounds = this.bounds()
    if (bounds.width === 0 || bounds.height === 0) return

    const rect = panel.getRect()
    const width = Math.min(rect.width, Math.max(panel.minWidth, bounds.width))
    const height = Math.min(rect.height, Math.max(panel.minHeight, bounds.height))

    panel.setRect({
      width,
      height,
      x: clampValue(rect.x, 0, Math.max(0, bounds.width - width)),
      y: clampValue(rect.y, 0, Math.max(0, bounds.height - height)),
    })
    this.commitRect(panel)
  }

  private clampAll(): void {
    for (const panel of this.panels.values()) this.clampToBounds(panel)
    this.emitLayout()
  }

  private commitRect(panel: Panel): void {
    const state = this.states.get(panel.id)
    if (!state) return
    // A maximised panel keeps its restore geometry in the save, not the
    // full-screen rect, or unmaximising after a reload would do nothing.
    if (panel.isMaximised()) return
    this.states.set(panel.id, { ...state, ...panel.getRect() })
  }

  private emitLayout(): void {
    this.onLayoutChange?.(this.getLayout())
  }
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
