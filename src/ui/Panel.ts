export interface PanelRect {
  x: number
  y: number
  width: number
  height: number
}

export type PanelAction = 'collapse' | 'maximise' | 'close'

export interface PanelOptions {
  id: string
  title: string
  rect: PanelRect
  minWidth?: number
  minHeight?: number
  resizable?: boolean
}

const DEFAULT_MIN_WIDTH = 220
const DEFAULT_MIN_HEIGHT = 90

/**
 * A single window: Carved Bark frame, Bar title, glyph controls, corner grip.
 *
 * The panel owns its DOM and its geometry but no interaction — dragging,
 * resizing, focus and persistence all live in PanelManager, so a panel can be
 * rendered standalone (in tests, or the map editor) without dragging the whole
 * window system along with it.
 */
export class Panel {
  readonly id: string
  readonly element: HTMLElement
  readonly body: HTMLElement
  readonly titleBar: HTMLElement
  readonly grip: HTMLElement | null
  readonly minWidth: number
  readonly minHeight: number

  /** Fires for the three title-bar buttons. PanelManager decides what they mean. */
  onAction: ((action: PanelAction, panel: Panel) => void) | null = null

  private rect: PanelRect
  private collapsed = false
  private maximised = false
  private restoreRect: PanelRect | null = null

  constructor(options: PanelOptions) {
    this.id = options.id
    this.minWidth = options.minWidth ?? DEFAULT_MIN_WIDTH
    this.minHeight = options.minHeight ?? DEFAULT_MIN_HEIGHT
    this.rect = { ...options.rect }

    this.element = document.createElement('section')
    this.element.className = 'panel'
    this.element.dataset.panelId = this.id
    this.element.setAttribute('role', 'dialog')
    this.element.setAttribute('aria-label', options.title)

    const inner = document.createElement('div')
    inner.className = 'panel-inner'

    this.titleBar = document.createElement('header')
    this.titleBar.className = 'panel-title'

    const mark = document.createElement('span')
    mark.className = 'panel-title-mark'

    const titleText = document.createElement('span')
    titleText.className = 'panel-title-text'
    titleText.textContent = options.title

    const controls = document.createElement('div')
    controls.className = 'panel-controls'
    controls.append(
      this.createControl('collapse', '\u2212', 'Collapse'),
      this.createControl('maximise', '\u25A2', 'Maximise'),
      this.createControl('close', '\u00D7', 'Close'),
    )

    this.titleBar.append(mark, titleText, controls)

    this.body = document.createElement('div')
    this.body.className = 'panel-body'

    inner.append(this.titleBar, this.body)
    this.element.append(inner)

    if (options.resizable === false) {
      this.grip = null
    } else {
      this.grip = document.createElement('div')
      this.grip.className = 'panel-grip'
      this.element.append(this.grip)
    }

    this.applyRect()
  }

  getRect(): PanelRect {
    return { ...this.rect }
  }

  setRect(rect: Partial<PanelRect>): void {
    this.rect = { ...this.rect, ...rect }
    this.applyRect()
  }

  isCollapsed(): boolean {
    return this.collapsed
  }

  setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed
    this.element.classList.toggle('is-collapsed', collapsed)
  }

  isMaximised(): boolean {
    return this.maximised
  }

  /**
   * Maximising stashes the current rect so restoring puts the panel back where
   * the player left it rather than at some default.
   */
  setMaximised(maximised: boolean, bounds?: PanelRect): void {
    if (maximised === this.maximised) return

    if (maximised) {
      if (!bounds) return
      this.restoreRect = { ...this.rect }
      this.setRect(bounds)
    } else if (this.restoreRect) {
      this.setRect(this.restoreRect)
      this.restoreRect = null
    }

    this.maximised = maximised
    this.element.classList.toggle('is-maximised', maximised)
  }

  setFocused(focused: boolean): void {
    this.element.classList.toggle('is-focused', focused)
  }

  setDragging(dragging: boolean): void {
    this.element.classList.toggle('is-dragging', dragging)
  }

  setZIndex(z: number): void {
    this.element.style.zIndex = String(z)
  }

  setTitle(title: string): void {
    const text = this.titleBar.querySelector('.panel-title-text')
    if (text) text.textContent = title
    this.element.setAttribute('aria-label', title)
  }

  destroy(): void {
    this.onAction = null
    this.element.remove()
  }

  private createControl(action: PanelAction, glyph: string, label: string): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'panel-control'
    button.dataset.action = action
    button.textContent = glyph
    button.title = label
    button.setAttribute('aria-label', label)
    // Stop the press from reaching the title bar, or every click starts a drag.
    button.addEventListener('pointerdown', (event) => event.stopPropagation())
    button.addEventListener('click', () => this.onAction?.(action, this))
    return button
  }

  private applyRect(): void {
    const { x, y, width, height } = this.rect
    this.element.style.left = `${x}px`
    this.element.style.top = `${y}px`
    this.element.style.width = `${width}px`
    this.element.style.height = `${height}px`
  }
}
