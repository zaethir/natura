import { getNpc } from '../data/npcs/catalog'
import { CATEGORY_LABELS } from '../data/world/builtinAssets'
import {
  createMapScreen,
  normalizeMap,
  resizeMap,
  type AssetCategory,
  type MapEvent,
  type MapObject,
  type MapScreen,
  type WorldAsset,
  type WorldManifest,
} from '../data/world/types'
import { listEncounterTables } from '../data/encounters/catalog'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import {
  buildAssetIndex,
  createObjectId,
  deleteMap,
  editorHealthCheck,
  importAsset,
  loadManifest,
  loadMap,
  saveManifest,
  saveMap,
} from './editorApi'
import { editorNavButtons } from './editorNav'
import {
  describeEvent,
  EVENT_TYPE_TAGS,
  promptEditEvent,
  promptNewEvent,
} from './eventForms'
import { MapCanvas, type EditorTool } from './MapCanvas'
import { openConfirmModal, openFormModal } from './modal'

const CATEGORY_ORDER: AssetCategory[] = ['terrain', 'prop', 'location', 'monster', 'npc', 'imported']

const TOOL_LABELS: Record<EditorTool, string> = {
  paint: 'Paint',
  sprite: 'Sprite',
  collision: 'Collision',
  erase: 'Erase',
  event: 'Events',
  pick: 'Pick',
  clone: 'Clone',
}

const TOOL_ORDER: EditorTool[] = ['paint', 'sprite', 'collision', 'erase', 'event', 'pick', 'clone']

export class MapEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private manifest: WorldManifest | null = null
  private assets = new Map<string, WorldAsset>()
  private map: MapScreen | null = null
  private canvas: MapCanvas | null = null

  private tool: EditorTool = 'paint'
  private selectedAssetId = 'tile:plains'
  private activeCategory: AssetCategory = 'terrain'
  private paletteFilter = ''
  private brush = 1
  private zoom = 2
  private view = { showGrid: true, showCollision: true, showRaised: true, showEdges: true, showEvents: true }
  private paintLiveRaised = false

  private dirty = false
  private painting: 'apply' | 'remove' | null = null
  private stamp: { events: MapEvent[]; object: MapObject | null } | null = null
  private disposers: (() => void)[] = []

  async mount(container: HTMLElement): Promise<void> {
    if (!canOpenMapEditor()) {
      navigate('admin')
      return
    }

    grantAdminSession()
    this.root = container
    this.renderShell()

    if (!(await editorHealthCheck())) {
      this.setStatus('Dev editor API unavailable — run "npm.cmd run dev" and reload.', 'error')
      return
    }

    try {
      this.manifest = await loadManifest()
      this.assets = buildAssetIndex(this.manifest)

      const mapId = this.manifest.defaultMapId || this.manifest.maps[0]
      if (!mapId) {
        this.setStatus('No maps found. Use "New" to create one.', 'error')
        this.bindUi()
        return
      }

      this.map = await loadMap(mapId)
      this.mountCanvas()
      this.bindUi()
      this.refreshUi()
      this.setStatus(`Editing ${this.map.name}. Saves write straight to project files.`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  unmount(): void {
    this.canvas?.destroy()
    this.canvas = null
    for (const dispose of this.disposers) dispose()
    this.disposers = []
    this.root = null
  }

  // ---------------------------------------------------------------- rendering

  private renderShell(): void {
    if (!this.root) return

    this.root.innerHTML = `
      <div class="map-editor">
        <header class="editor-toolbar">
          <div class="toolbar-group" id="tool-group">
            ${TOOL_ORDER
              .map(
                (tool, index) => `
                  <button
                    type="button"
                    class="btn btn-secondary tool-btn ${tool === this.tool ? 'is-active' : ''}"
                    data-tool="${tool}"
                    title="Shortcut: ${index + 1}"
                  >${TOOL_LABELS[tool]}</button>`,
              )
              .join('')}
          </div>

          <div class="toolbar-group">
            <label class="inline-field">
              <span>Brush</span>
              <select id="brush-select">
                <option value="1">1×1</option>
                <option value="2">2×2</option>
                <option value="3">3×3</option>
                <option value="5">5×5</option>
              </select>
            </label>
            <label class="inline-field">
              <span>Zoom</span>
              <select id="zoom-select">
                <option value="1">1×</option>
                <option value="1.5">1.5×</option>
                <option value="2" selected>2×</option>
                <option value="3">3×</option>
                <option value="4">4×</option>
              </select>
            </label>
            <label class="toggle-field"><input type="checkbox" id="view-grid" checked /><span>Grid</span></label>
            <label class="toggle-field"><input type="checkbox" id="view-collision" checked /><span>Collision</span></label>
            <label class="toggle-field"><input type="checkbox" id="view-raised" checked /><span>Live box</span></label>
            <label class="toggle-field"><input type="checkbox" id="view-events" checked /><span>Events</span></label>
            <label class="toggle-field"><input type="checkbox" id="view-edges" checked /><span>Edges</span></label>
          </div>

          <div class="toolbar-group">
            <label class="inline-field">
              <span>Map</span>
              <select id="map-select"></select>
            </label>
            <button type="button" class="btn btn-secondary btn-small" id="new-map-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-map-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-map-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-map-btn">Save</button>
            ${editorNavButtons('maps')}
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>

        <div class="editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Assets</h3>
              <button type="button" class="btn btn-secondary btn-small" id="import-asset-btn">Import</button>
            </div>
            <input type="file" id="asset-file-input" accept="image/png,image/webp,image/gif" hidden />
            <input type="search" id="palette-search" class="palette-search" placeholder="Search assets…" />
            <div class="palette-tabs" id="palette-tabs">
              ${CATEGORY_ORDER.map(
                (category) => `
                  <button
                    type="button"
                    class="palette-tab ${category === this.activeCategory ? 'is-active' : ''}"
                    data-category="${category}"
                  >${CATEGORY_LABELS[category]}</button>`,
              ).join('')}
            </div>
            <div class="palette-list" id="palette-list"></div>
          </aside>

          <section class="editor-canvas-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading editor…</span>
              <span class="canvas-meta-right">
                <span id="dirty-flag" class="dirty-flag" hidden>● unsaved</span>
                <span id="hover-cell"></span>
              </span>
            </div>
            <div class="canvas-scroll">
              <canvas id="map-canvas"></canvas>
            </div>
          </section>

          <aside class="editor-inspector">
            <h3>Map</h3>
            <label class="field">
              <span>Map ID</span>
              <input id="map-id" type="text" readonly />
            </label>
            <label class="field">
              <span>Display Name</span>
              <input id="map-name" type="text" />
            </label>
            <label class="field">
              <span class="field-head">
                <span>Area table</span>
                <button type="button" class="icon-btn" id="edit-area-table-btn" title="Edit area tables">
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <rect x="1.5" y="1.5" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" />
                    <path d="M1.5 6h13M1.5 10.5h13M6 1.5v13" fill="none" stroke="currentColor" stroke-width="1.4" />
                  </svg>
                </button>
              </span>
              <select id="map-encounter-table"></select>
              <small class="muted">Wilds on this map roll this table. Use the grid to add or edit tables. A tile can still add a frequent or infrequent special. Bosses stay Battle events.</small>
            </label>
            <div class="inspector-row">
              <span class="muted" id="map-size-label">—</span>
              <button type="button" class="btn btn-secondary btn-small" id="resize-map-btn">Resize</button>
            </div>

            <h4>Exits</h4>
            <datalist id="map-id-list"></datalist>
            <div class="edge-grid" id="edge-grid">
              ${(['north', 'south', 'east', 'west'] as const)
                .map(
                  (side) => `
                    <div class="edge-row">
                      <label class="field">
                        <span>${side[0].toUpperCase()}${side.slice(1)} →</span>
                        <input id="edge-${side}-map" type="text" list="map-id-list" placeholder="map id" />
                      </label>
                      <label class="toggle-field">
                        <input id="edge-${side}-blocked" type="checkbox" />
                        <span>Blocked</span>
                      </label>
                    </div>`,
                )
                .join('')}
            </div>
            <p class="muted inspector-note">
              Green bar = open exit, red bar = blocked. Collision still blocks in game. Gold live-box overlay is a gameplay cue only.
            </p>

            <h4>Events</h4>
            <p class="muted inspector-note">
              Events tool: left click to add or edit, right click to delete. Clone tool: left click to copy a tile (event, sprite, or both), click again to stamp it. Clone on a list row copies that event only.
            </p>
            <div class="event-list" id="event-list"></div>

            <h4>Collision</h4>
            <label class="toggle-field">
              <input type="checkbox" id="paint-live-raised" />
              <span>Paint live-view box</span>
            </label>
            <div class="inspector-buttons">
              <button type="button" class="btn btn-secondary btn-small" id="autofill-collision-btn">Auto-fill from solid</button>
              <button type="button" class="btn btn-secondary btn-small" id="clear-collision-btn">Clear collision</button>
              <button type="button" class="btn btn-secondary btn-small" id="clear-raised-btn">Clear live boxes</button>
            </div>
            <p class="muted" id="collision-count">—</p>

            <h4>Selected</h4>
            <div class="selected-asset" id="selected-asset"></div>
            <p class="muted inspector-note">
              Left click applies the tool, right click removes. Shortcuts: 1–6 tools, G grid, C collision, Ctrl+S save.
            </p>
          </aside>
        </div>
      </div>
    `
  }

  private mountCanvas(): void {
    if (!this.root || !this.map) return
    const canvasEl = this.root.querySelector<HTMLCanvasElement>('#map-canvas')
    if (!canvasEl) return

    this.canvas?.destroy()
    this.canvas = new MapCanvas({
      canvas: canvasEl,
      map: this.map,
      assets: this.assets,
      view: this.view,
      onHoverCell: (cell) => {
        const el = this.root?.querySelector('#hover-cell')
        if (el) el.textContent = cell ? `${cell.x}, ${cell.y}` : ''
      },
    })
    this.canvas.setZoom(this.zoom)
  }

  // ----------------------------------------------------------------- bindings

  private on<K extends keyof HTMLElementEventMap>(
    target: EventTarget | null | undefined,
    type: K | string,
    handler: (event: never) => void,
  ): void {
    if (!target) return
    const listener = handler as EventListener
    target.addEventListener(type as string, listener)
    this.disposers.push(() => target.removeEventListener(type as string, listener))
  }

  private bindUi(): void {
    if (!this.root) return
    const root = this.root

    this.on(root.querySelector('#tool-group'), 'click', (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-tool]')
      if (button) this.setTool(button.dataset.tool as EditorTool)
    })

    this.on(root.querySelector('#brush-select'), 'change', (event: Event) => {
      this.brush = Number((event.target as HTMLSelectElement).value)
    })

    this.on(root.querySelector('#zoom-select'), 'change', (event: Event) => {
      this.zoom = Number((event.target as HTMLSelectElement).value)
      this.canvas?.setZoom(this.zoom)
    })

    const bindToggle = (id: string, key: keyof typeof this.view) => {
      this.on(root.querySelector(`#${id}`), 'change', (event: Event) => {
        this.view[key] = (event.target as HTMLInputElement).checked
        this.canvas?.setView(this.view)
      })
    }
    bindToggle('view-grid', 'showGrid')
    bindToggle('view-collision', 'showCollision')
    bindToggle('view-raised', 'showRaised')
    bindToggle('view-edges', 'showEdges')
    bindToggle('view-events', 'showEvents')

    this.on(root.querySelector('#event-list'), 'click', (event: MouseEvent) => {
      const cloneBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-clone-event-id]')
      if (cloneBtn?.dataset.cloneEventId) {
        event.preventDefault()
        this.copyEventById(cloneBtn.dataset.cloneEventId)
        return
      }
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-event-id]')
      if (row) void this.editEventById(row.dataset.eventId!)
    })

    this.on(root.querySelector('#map-select'), 'change', (event: Event) => {
      void this.switchMap((event.target as HTMLSelectElement).value)
    })

    this.on(root.querySelector('#save-map-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#new-map-btn'), 'click', () => void this.handleNewMap())
    this.on(root.querySelector('#duplicate-map-btn'), 'click', () => void this.handleDuplicateMap())
    this.on(root.querySelector('#delete-map-btn'), 'click', () => void this.handleDeleteMap())
    this.on(root.querySelector('#resize-map-btn'), 'click', () => void this.handleResizeMap())
    this.on(root.querySelector('#goto-items-btn'), 'click', () => void this.handleGotoItems())
    this.on(root.querySelector('#goto-monsters-btn'), 'click', () => void this.handleGotoMonsters())
    this.on(root.querySelector('#goto-shops-btn'), 'click', () => void this.handleGotoShops())
    this.on(root.querySelector('#goto-npcs-btn'), 'click', () => void this.handleGotoNpcs())
    this.on(root.querySelector('#goto-quests-btn'), 'click', () => void this.handleGotoQuests())
    this.on(root.querySelector('#goto-encounters-btn'), 'click', () => void this.handleGotoEncounters())
    this.on(root.querySelector('#edit-area-table-btn'), 'click', () => void this.handleGotoEncounters())
    this.on(root.querySelector('#back-game-btn'), 'click', () => void this.handleExit())

    this.on(root.querySelector('#map-name'), 'input', (event: Event) => {
      if (!this.map) return
      this.map.name = (event.target as HTMLInputElement).value
      this.markDirty()
    })

    this.on(root.querySelector('#map-encounter-table'), 'change', (event: Event) => {
      if (!this.map) return
      this.map.encounterTableId = (event.target as HTMLSelectElement).value.trim() || undefined
      this.markDirty()
    })

    for (const side of ['north', 'south', 'east', 'west'] as const) {
      this.on(root.querySelector(`#edge-${side}-map`), 'input', (event: Event) => {
        if (!this.map) return
        this.map.edges[side].mapId = (event.target as HTMLInputElement).value.trim() || null
        this.markDirty()
        this.canvas?.render()
      })
      this.on(root.querySelector(`#edge-${side}-blocked`), 'change', (event: Event) => {
        if (!this.map) return
        this.map.edges[side].blocked = (event.target as HTMLInputElement).checked
        this.markDirty()
        this.canvas?.render()
      })
    }

    this.on(root.querySelector('#autofill-collision-btn'), 'click', () => void this.handleAutofillCollision())
    this.on(root.querySelector('#clear-collision-btn'), 'click', () => this.handleClearCollision())
    this.on(root.querySelector('#clear-raised-btn'), 'click', () => this.handleClearRaised())
    this.on(root.querySelector('#paint-live-raised'), 'change', (event: Event) => {
      this.paintLiveRaised = (event.target as HTMLInputElement).checked
      this.setStatus(
        this.paintLiveRaised
          ? 'Collision tool now paints live-view boxes (gold). Uncheck to paint real collision.'
          : 'Collision tool paints blocking tiles again.',
      )
    })

    this.on(root.querySelector('#import-asset-btn'), 'click', () => {
      root.querySelector<HTMLInputElement>('#asset-file-input')?.click()
    })

    this.on(root.querySelector('#asset-file-input'), 'change', (event: Event) => {
      const input = event.target as HTMLInputElement
      const file = input.files?.[0]
      input.value = ''
      if (file) void this.handleImportAsset(file)
    })

    this.on(root.querySelector('#palette-search'), 'input', (event: Event) => {
      this.paletteFilter = (event.target as HTMLInputElement).value.trim().toLowerCase()
      this.renderPalette()
    })

    this.on(root.querySelector('#palette-tabs'), 'click', (event: MouseEvent) => {
      const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-category]')
      if (!tab) return
      this.activeCategory = tab.dataset.category as AssetCategory
      this.syncPaletteTabs()
      this.renderPalette()
    })

    this.on(root.querySelector('#palette-list'), 'click', (event: MouseEvent) => {
      const item = (event.target as HTMLElement).closest<HTMLElement>('[data-asset-id]')
      if (!item) return
      this.selectAsset(item.dataset.assetId!)
    })

    const canvasEl = root.querySelector<HTMLCanvasElement>('#map-canvas')
    this.on(canvasEl, 'contextmenu', (event: MouseEvent) => event.preventDefault())
    this.on(canvasEl, 'mousedown', (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 2) return
      this.painting = event.button === 2 ? 'remove' : 'apply'
      this.applyToolAtEvent(event)
    })
    this.on(canvasEl, 'mousemove', (event: MouseEvent) => {
      if (this.painting) this.applyToolAtEvent(event)
    })
    this.on(window, 'mouseup', () => {
      this.painting = null
    })

    this.on(document, 'keydown', (event: KeyboardEvent) => this.handleKeyDown(event))
    this.on(window, 'beforeunload', (event: BeforeUnloadEvent) => {
      if (!this.dirty) return
      event.preventDefault()
      event.returnValue = ''
    })
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return

    if (event.key.toLowerCase() === 's' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void this.handleSave()
      return
    }

    const index = Number(event.key) - 1
    if (index >= 0 && index < TOOL_ORDER.length) {
      this.setTool(TOOL_ORDER[index])
      return
    }

    if (event.key.toLowerCase() === 'g') this.toggleView('showGrid', 'view-grid')
    if (event.key.toLowerCase() === 'c') this.toggleView('showCollision', 'view-collision')
    if (event.key.toLowerCase() === 'e') this.toggleView('showEdges', 'view-edges')
    if (event.key.toLowerCase() === 'd') this.setTool('clone')
    if (event.key === 'Escape' && this.tool === 'clone') {
      this.clearStamp()
      this.setStatus('Clone clipboard cleared.')
    }
  }

  private toggleView(key: keyof typeof this.view, checkboxId: string): void {
    this.view[key] = !this.view[key]
    const checkbox = this.root?.querySelector<HTMLInputElement>(`#${checkboxId}`)
    if (checkbox) checkbox.checked = this.view[key]
    this.canvas?.setView(this.view)
  }

  // ------------------------------------------------------------------- state

  private setTool(tool: EditorTool): void {
    this.tool = tool
    this.root?.querySelectorAll<HTMLElement>('[data-tool]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.tool === tool)
    })
    this.renderSelectedAsset()
  }

  private selectAsset(assetId: string): void {
    this.selectedAssetId = assetId
    const asset = this.assets.get(assetId)
    if (asset) this.setTool(asset.kind === 'tile' ? 'paint' : 'sprite')
    this.renderPalette()
    this.renderSelectedAsset()
  }

  private markDirty(): void {
    this.dirty = true
    const flag = this.root?.querySelector<HTMLElement>('#dirty-flag')
    if (flag) flag.hidden = false
  }

  private clearDirty(): void {
    this.dirty = false
    const flag = this.root?.querySelector<HTMLElement>('#dirty-flag')
    if (flag) flag.hidden = true
  }

  private setStatus(message: string, kind: 'info' | 'error' = 'info'): void {
    const el = this.root?.querySelector<HTMLElement>('#editor-status')
    if (!el) return
    el.textContent = message
    el.classList.toggle('is-error', kind === 'error')
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.message : 'Unexpected editor error.'
  }

  // --------------------------------------------------------------- ui refresh

  private refreshUi(): void {
    if (!this.root || !this.map || !this.manifest) return

    const mapSelect = this.root.querySelector<HTMLSelectElement>('#map-select')
    if (mapSelect) {
      mapSelect.innerHTML = this.manifest.maps
        .map(
          (id) => `<option value="${id}" ${id === this.map!.id ? 'selected' : ''}>${escapeHtml(id)}</option>`,
        )
        .join('')
    }

    const mapIdList = this.root.querySelector('#map-id-list')
    if (mapIdList) {
      mapIdList.innerHTML = this.manifest.maps.map((id) => `<option value="${id}"></option>`).join('')
    }

    this.setInputValue('#map-id', this.map.id)
    this.setInputValue('#map-name', this.map.name)

    const tableSelect = this.root.querySelector<HTMLSelectElement>('#map-encounter-table')
    if (tableSelect) {
      const current = this.map.encounterTableId ?? ''
      tableSelect.innerHTML = `<option value="">None</option>${listEncounterTables()
        .map(
          (table) =>
            `<option value="${escapeHtml(table.id)}" ${table.id === current ? 'selected' : ''}>${escapeHtml(table.name)}</option>`,
        )
        .join('')}`
    }

    const sizeLabel = this.root.querySelector('#map-size-label')
    if (sizeLabel) sizeLabel.textContent = `${this.map.width} × ${this.map.height} tiles`

    for (const side of ['north', 'south', 'east', 'west'] as const) {
      this.setInputValue(`#edge-${side}-map`, this.map.edges[side].mapId ?? '')
      const blocked = this.root.querySelector<HTMLInputElement>(`#edge-${side}-blocked`)
      if (blocked) blocked.checked = this.map.edges[side].blocked
    }

    this.syncPaletteTabs()
    this.renderPalette()
    this.renderSelectedAsset()
    this.renderEventList()
    this.updateCollisionCount()
  }

  private setInputValue(selector: string, value: string): void {
    const input = this.root?.querySelector<HTMLInputElement>(selector)
    if (input) input.value = value
  }

  private syncPaletteTabs(): void {
    this.root?.querySelectorAll<HTMLElement>('[data-category]').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.category === this.activeCategory)
    })
  }

  private renderPalette(): void {
    const list = this.root?.querySelector('#palette-list')
    if (!list) return

    const items = [...this.assets.values()].filter((asset) => {
      if (asset.category !== this.activeCategory) return false
      if (!this.paletteFilter) return true
      return asset.name.toLowerCase().includes(this.paletteFilter) || asset.id.includes(this.paletteFilter)
    })

    if (items.length === 0) {
      list.innerHTML = `<p class="muted palette-empty">No assets here yet.</p>`
      return
    }

    list.innerHTML = items
      .map(
        (asset) => `
          <button
            type="button"
            class="palette-item ${this.selectedAssetId === asset.id ? 'is-selected' : ''}"
            data-asset-id="${asset.id}"
            title="${escapeHtml(asset.id)}"
          >
            ${this.renderSwatch(asset)}
            <span class="palette-name">${escapeHtml(asset.name)}</span>
            ${asset.solid ? '<span class="palette-solid" title="Solid by default">■</span>' : ''}
          </button>`,
      )
      .join('')
  }

  private renderSwatch(asset: WorldAsset): string {
    if (asset.source === 'emoji') {
      return `<span class="palette-swatch palette-swatch-emoji">${asset.glyph ?? '?'}</span>`
    }
    if (asset.source === 'file') {
      return `<img class="palette-swatch" src="${asset.path}" alt="" />`
    }
    return `<span class="palette-swatch" style="background:${asset.color};box-shadow:inset 0 0 0 2px ${asset.accent ?? 'transparent'}"></span>`
  }

  private renderSelectedAsset(): void {
    const el = this.root?.querySelector('#selected-asset')
    if (!el) return

    if (this.tool === 'clone') {
      if (this.stamp) {
        el.innerHTML = `
          <div>
            <strong>Clone clipboard</strong>
            <span class="muted">${escapeHtml(this.describeStamp())}</span>
            <span class="muted">Click a tile to place. Right click a tile to recopy. Esc clears.</span>
          </div>
        `
        return
      }
      el.innerHTML = `
        <div>
          <strong>Clone</strong>
          <span class="muted">Click a sprite or event to copy it, then click another tile to place an exact copy.</span>
        </div>
      `
      return
    }

    const asset = this.assets.get(this.selectedAssetId)
    if (!asset) {
      el.innerHTML = '<p class="muted">None</p>'
      return
    }

    el.innerHTML = `
      ${this.renderSwatch(asset)}
      <div>
        <strong>${escapeHtml(asset.name)}</strong>
        <span class="muted">${escapeHtml(asset.id)}</span>
        <span class="muted">${asset.kind} · ${asset.width}×${asset.height}${asset.solid ? ' · solid' : ''}</span>
      </div>
    `
  }

  private updateCollisionCount(): void {
    const el = this.root?.querySelector('#collision-count')
    if (!el || !this.map) return
    const blocked = this.map.collision.flat().filter(Boolean).length
    const raised = this.map.raised?.flat().filter(Boolean).length ?? 0
    const total = this.map.width * this.map.height
    el.textContent = `${blocked} of ${total} blocked · ${raised} live boxes`
  }

  // -------------------------------------------------------------- map editing

  private applyToolAtEvent(event: MouseEvent): void {
    if (!this.canvas || !this.map) return
    const cell = this.canvas.eventToCell(event)
    if (!cell) return

    const removing = this.painting === 'remove'
    let changed = false

    if (this.tool === 'pick') {
      this.pickAt(cell.x, cell.y)
      return
    }

    if (this.tool === 'event') {
      // One-shot: a modal opens, so dragging must not re-fire it.
      this.painting = null
      void this.handleEventTool(cell.x, cell.y, removing)
      return
    }

    if (this.tool === 'clone') {
      this.painting = null
      this.handleCloneTool(cell.x, cell.y, removing)
      return
    }

    for (const { x, y } of this.brushCells(cell.x, cell.y)) {
      if (this.tool === 'paint') {
        const next = removing ? null : this.selectedAssetId
        if (this.map.ground[y][x] !== next) {
          this.map.ground[y][x] = next
          changed = true
        }
      } else if (this.tool === 'collision') {
        const next = !removing
        if (this.paintLiveRaised) {
          this.ensureRaisedLayer()
          if (this.map.raised[y][x] !== next) {
            this.map.raised[y][x] = next
            changed = true
          }
        } else if (this.map.collision[y][x] !== next) {
          this.map.collision[y][x] = next
          changed = true
        }
      } else if (this.tool === 'erase') {
        if (this.map.ground[y][x] !== null) {
          this.map.ground[y][x] = null
          changed = true
        }
        const before = this.map.objects.length
        this.map.objects = this.map.objects.filter((object) => !(object.x === x && object.y === y))
        if (this.map.objects.length !== before) changed = true
      } else if (this.tool === 'sprite') {
        if (!removing && this.map) {
          const existing = this.map.objects.find((object) => object.x === x && object.y === y)
          if (existing && existing.assetId === this.selectedAssetId) {
            this.painting = null
            void this.editObjectFlags(existing)
            return
          }
        }
        changed = this.applySpriteAt(x, y, removing) || changed
      }
    }

    if (!changed) return
    this.markDirty()
    this.canvas.render()
    if (this.tool === 'collision' || this.tool === 'erase') this.updateCollisionCount()
  }

  /** Sprite tool only ever touches the hovered tile, even with a large brush. */
  private applySpriteAt(x: number, y: number, removing: boolean): boolean {
    if (!this.map) return false

    const existingIndex = this.map.objects.findIndex((object) => object.x === x && object.y === y)

    if (removing) {
      if (existingIndex < 0) return false
      this.map.objects.splice(existingIndex, 1)
      return true
    }

    const asset = this.assets.get(this.selectedAssetId)
    if (!asset || asset.kind !== 'sprite') {
      this.setStatus('Select a sprite from Props, Places, Monsters, or NPCs first.', 'error')
      return false
    }

    if (existingIndex >= 0) {
      if (this.map.objects[existingIndex].assetId === this.selectedAssetId) return false
      this.map.objects.splice(existingIndex, 1)
    }

    this.map.objects.push({
      id: createObjectId(),
      assetId: this.selectedAssetId,
      x,
      y,
      layer: asset.category === 'monster' || asset.category === 'npc' ? 2 : 1,
    })
    return true
  }

  /** Clicking a sprite that is already placed opens visibility flags instead of replacing it. */
  private async editObjectFlags(object: MapObject): Promise<void> {
    const result = await openFormModal({
      title: 'Sprite visibility',
      description: 'Always shown in the editor. In game, flags hide or reveal this sprite.',
      submitLabel: 'Apply',
      fields: [
        {
          name: 'hideWhen',
          label: 'Hide when flag',
          value: typeof object.meta?.hideWhen === 'string' ? object.meta.hideWhen : '',
          hint: 'Sprite vanishes once this world flag is set.',
        },
        {
          name: 'showWhen',
          label: 'Show when flag',
          value: typeof object.meta?.showWhen === 'string' ? object.meta.showWhen : '',
          hint: 'Sprite stays hidden until this world flag is set.',
        },
      ],
    })
    if (!result || !this.map) return

    const hideWhen = result.hideWhen.trim() || undefined
    const showWhen = result.showWhen.trim() || undefined
    const meta: Record<string, unknown> = { ...(object.meta ?? {}) }
    if (hideWhen) meta.hideWhen = hideWhen
    else delete meta.hideWhen
    if (showWhen) meta.showWhen = showWhen
    else delete meta.showWhen
    object.meta = Object.keys(meta).length ? meta : undefined
    this.markDirty()
    this.canvas?.render()
    this.setStatus('Updated sprite visibility flags.')
  }

  private brushCells(centerX: number, centerY: number): { x: number; y: number }[] {
    if (!this.map) return []
    const size = this.tool === 'sprite' ? 1 : this.brush
    const offset = Math.floor(size / 2)
    const cells: { x: number; y: number }[] = []

    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = centerX - offset + dx
        const y = centerY - offset + dy
        if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) continue
        cells.push({ x, y })
      }
    }

    return cells
  }

  // ----------------------------------------------------------------- events

  private async handleEventTool(x: number, y: number, removing: boolean): Promise<void> {
    if (!this.map) return

    const existing = this.map.events.filter((event) => event.x === x && event.y === y)

    if (removing) {
      if (existing.length === 0) return
      const removed = existing[existing.length - 1]
      this.map.events = this.map.events.filter((event) => event !== removed)
      this.afterEventChange(`Removed ${EVENT_TYPE_TAGS[removed.type]} event at ${x}, ${y}.`)
      return
    }

    if (existing.length > 0) {
      await this.editEventById(existing[existing.length - 1].id)
      return
    }

    const created = await promptNewEvent(createObjectId(), x, y, this.mapIds())
    if (!created) return
    this.map.events.push(created)
    this.bindNpcToTile(created)
    this.afterEventChange(`Added ${EVENT_TYPE_TAGS[created.type]} event at ${x}, ${y}.`)
  }

  private async editEventById(eventId: string): Promise<void> {
    if (!this.map) return
    const index = this.map.events.findIndex((event) => event.id === eventId)
    if (index < 0) return

    const updated = await promptEditEvent(this.map.events[index], this.mapIds())
    if (!updated) return

    this.map.events[index] = updated
    this.bindNpcToTile(updated)
    this.afterEventChange(`Updated ${EVENT_TYPE_TAGS[updated.type]} event.`)
  }

  private handleCloneTool(x: number, y: number, picking: boolean): void {
    if (!this.map) return
    if (picking || !this.stamp) {
      this.copyTile(x, y)
      return
    }
    this.placeStamp(x, y)
  }

  private copyEventById(eventId: string): void {
    if (!this.map) return
    const event = this.map.events.find((entry) => entry.id === eventId)
    if (!event) return
    this.stamp = { events: [structuredClone(event)], object: null }
    this.setTool('clone')
    this.renderSelectedAsset()
    this.setStatus(`Copied ${this.describeStamp()}. Click a tile to place it.`)
  }

  private copyTile(x: number, y: number): void {
    if (!this.map) return
    const events = this.map.events.filter((event) => event.x === x && event.y === y).map((event) => structuredClone(event))
    const object = this.map.objects.find((entry) => entry.x === x && entry.y === y)
    if (events.length === 0 && !object) {
      this.setStatus('Nothing to copy on that tile.', 'error')
      return
    }
    this.stamp = { events, object: object ? structuredClone(object) : null }
    this.renderSelectedAsset()
    this.setStatus(`Copied ${this.describeStamp()} from ${x}, ${y}. Click a tile to place it.`)
  }

  private placeStamp(x: number, y: number): void {
    if (!this.map || !this.stamp) return

    if (this.stamp.object) {
      const existingIndex = this.map.objects.findIndex((object) => object.x === x && object.y === y)
      if (existingIndex >= 0) this.map.objects.splice(existingIndex, 1)
      const copy = structuredClone(this.stamp.object)
      copy.id = createObjectId()
      copy.x = x
      copy.y = y
      this.map.objects.push(copy)
    }

    for (const event of this.stamp.events) {
      const placed = { ...structuredClone(event), id: createObjectId(), x, y }
      this.map.events.push(placed)
      this.bindNpcToTile(placed)
    }

    this.markDirty()
    this.canvas?.render()
    this.renderEventList()
    this.setStatus(`Placed ${this.describeStamp()} at ${x}, ${y}.`)
  }

  private clearStamp(): void {
    this.stamp = null
    this.renderSelectedAsset()
  }

  private describeStamp(): string {
    if (!this.stamp) return 'nothing'
    const parts: string[] = []
    for (const event of this.stamp.events) {
      parts.push(event.label ?? `${EVENT_TYPE_TAGS[event.type]} ${describeEvent(event)}`)
    }
    if (this.stamp.object) {
      const name = this.assets.get(this.stamp.object.assetId)?.name ?? this.stamp.object.assetId
      parts.push(name)
    }
    return parts.join(' + ') || 'nothing'
  }

  private bindNpcToTile(event: MapEvent): void {
    if (!this.map || event.type !== 'npc') return
    const object = this.map.objects.find((entry) => entry.x === event.x && entry.y === event.y)
    if (!object) return
    object.meta = { ...object.meta, npcId: event.npcId }
    const npc = getNpc(event.npcId)
    if (npc?.spriteId) object.assetId = npc.spriteId
  }

  private afterEventChange(message: string): void {
    this.markDirty()
    this.canvas?.render()
    this.renderEventList()
    this.setStatus(message)
  }

  private mapIds(): string[] {
    return this.manifest?.maps ?? []
  }

  private renderEventList(): void {
    const list = this.root?.querySelector('#event-list')
    if (!list || !this.map) return

    if (this.map.events.length === 0) {
      list.innerHTML = '<p class="muted palette-empty">No events on this map yet.</p>'
      return
    }

    list.innerHTML = [...this.map.events]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map(
        (event) => `
          <div class="event-row-wrap">
            <button type="button" class="event-row" data-event-id="${event.id}">
              <span class="event-tag">${EVENT_TYPE_TAGS[event.type]}</span>
              <span class="event-where">${event.x}, ${event.y}</span>
              <span class="event-detail">${escapeHtml(event.label ?? describeEvent(event))}</span>
            </button>
            <button type="button" class="btn btn-secondary btn-small event-clone-btn" data-clone-event-id="${event.id}" title="Clone this event and place it">Clone</button>
          </div>`,
      )
      .join('')
  }

  private pickAt(x: number, y: number): void {
    if (!this.map) return
    const object = this.map.objects.find((entry) => entry.x === x && entry.y === y)
    const assetId = object?.assetId ?? this.map.ground[y][x]
    if (!assetId) return

    const asset = this.assets.get(assetId)
    if (asset) {
      this.activeCategory = asset.category
      this.syncPaletteTabs()
    }

    this.selectedAssetId = assetId
    this.renderPalette()
    this.renderSelectedAsset()
  }

  // ------------------------------------------------------------------ actions

  private async handleSave(): Promise<void> {
    if (!this.map || !this.manifest) return
    try {
      await saveMap(this.map)
      if (!this.manifest.maps.includes(this.map.id)) {
        this.manifest.maps.push(this.map.id)
        await saveManifest(this.manifest)
        this.refreshUi()
      }
      this.clearDirty()
      this.setStatus(`Saved src/data/world/maps/${this.map.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async confirmDiscard(): Promise<boolean> {
    if (!this.dirty) return true
    return openConfirmModal(
      'Discard unsaved changes?',
      'This map has edits that have not been written to disk yet.',
    )
  }

  private async switchMap(mapId: string): Promise<void> {
    if (!(await this.confirmDiscard())) {
      this.refreshUi()
      return
    }

    try {
      this.map = await loadMap(mapId)
      this.canvas?.setMap(this.map)
      this.clearDirty()
      this.refreshUi()
      this.setStatus(`Editing ${this.map.name}`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleNewMap(): Promise<void> {
    if (!(await this.confirmDiscard())) return

    const result = await openFormModal({
      title: 'New Map',
      description: 'Creates a JSON file under src/data/world/maps/.',
      submitLabel: 'Create',
      fields: [
        { name: 'id', label: 'Map ID', value: 'new_map', hint: 'lowercase letters, numbers, underscores' },
        { name: 'name', label: 'Display Name', value: 'New Map' },
        { name: 'width', label: 'Width (tiles)', type: 'number', value: '16', min: 4, max: 128 },
        { name: 'height', label: 'Height (tiles)', type: 'number', value: '12', min: 4, max: 128 },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!/^[a-z0-9_]+$/.test(id)) {
      this.setStatus('Map ID must use lowercase letters, numbers, and underscores only.', 'error')
      return
    }
    if (this.manifest?.maps.includes(id)) {
      this.setStatus(`Map "${id}" already exists.`, 'error')
      return
    }

    const width = this.clampSize(result.width)
    const height = this.clampSize(result.height)

    await this.persistNewMap(
      createMapScreen({ id, name: result.name.trim() || id, width, height }),
      `Created ${id}.`,
    )
  }

  private async handleDuplicateMap(): Promise<void> {
    if (!this.map) return

    const result = await openFormModal({
      title: 'Duplicate Map',
      description: `Copies "${this.map.name}" including collision and objects.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New Map ID', value: `${this.map.id}_copy` },
        { name: 'name', label: 'Display Name', value: `${this.map.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!/^[a-z0-9_]+$/.test(id)) {
      this.setStatus('Map ID must use lowercase letters, numbers, and underscores only.', 'error')
      return
    }
    if (this.manifest?.maps.includes(id)) {
      this.setStatus(`Map "${id}" already exists.`, 'error')
      return
    }

    const copy = normalizeMap({
      ...structuredClone(this.map),
      id,
      name: result.name.trim() || id,
    })
    copy.objects = copy.objects.map((object) => ({ ...object, id: createObjectId() }))
    copy.events = copy.events.map((event) => ({ ...event, id: createObjectId() }))

    await this.persistNewMap(copy, `Duplicated to ${id}.`)
  }

  private async persistNewMap(map: MapScreen, successMessage: string): Promise<void> {
    try {
      await saveMap(map)
      this.map = map
      if (this.manifest && !this.manifest.maps.includes(map.id)) {
        this.manifest.maps.push(map.id)
        await saveManifest(this.manifest)
      }
      this.canvas?.setMap(map)
      this.clearDirty()
      this.refreshUi()
      this.setStatus(successMessage)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDeleteMap(): Promise<void> {
    if (!this.map || !this.manifest) return

    if (this.manifest.maps.length <= 1) {
      this.setStatus('Cannot delete the last remaining map.', 'error')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${this.map.name}"?`,
      `This permanently removes ${this.map.id}.json from the project.`,
    )
    if (!confirmed) return

    const deletedId = this.map.id
    try {
      await deleteMap(deletedId)
      this.manifest.maps = this.manifest.maps.filter((id) => id !== deletedId)
      if (this.manifest.defaultMapId === deletedId) {
        this.manifest.defaultMapId = this.manifest.maps[0]
      }
      await saveManifest(this.manifest)

      this.map = await loadMap(this.manifest.maps[0])
      this.canvas?.setMap(this.map)
      this.clearDirty()
      this.refreshUi()
      this.setStatus(`Deleted ${deletedId}.`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleResizeMap(): Promise<void> {
    if (!this.map) return

    const result = await openFormModal({
      title: 'Resize Map',
      description: 'Content outside the new bounds is discarded.',
      submitLabel: 'Resize',
      fields: [
        { name: 'width', label: 'Width (tiles)', type: 'number', value: String(this.map.width), min: 4, max: 128 },
        { name: 'height', label: 'Height (tiles)', type: 'number', value: String(this.map.height), min: 4, max: 128 },
      ],
    })
    if (!result) return

    this.map = resizeMap(this.map, this.clampSize(result.width), this.clampSize(result.height))
    this.canvas?.setMap(this.map)
    this.markDirty()
    this.refreshUi()
    this.setStatus(`Resized to ${this.map.width} × ${this.map.height}. Save to keep it.`)
  }

  private clampSize(value: string): number {
    const parsed = Math.floor(Number(value))
    if (!Number.isFinite(parsed)) return 16
    return Math.min(128, Math.max(4, parsed))
  }

  private async handleAutofillCollision(): Promise<void> {
    if (!this.map) return

    const confirmed = await openConfirmModal(
      'Auto-fill collision?',
      'Replaces the collision layer using every asset marked solid (water, trees, rocks, buildings).',
    )
    if (!confirmed) return

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const groundId = this.map.ground[y][x]
        this.map.collision[y][x] = groundId ? this.assets.get(groundId)?.solid === true : false
      }
    }

    for (const object of this.map.objects) {
      if (this.assets.get(object.assetId)?.solid) {
        this.map.collision[object.y][object.x] = true
      }
    }

    this.markDirty()
    this.canvas?.render()
    this.updateCollisionCount()
    this.setStatus('Collision auto-filled from solid assets.')
  }

  private handleClearCollision(): void {
    if (!this.map) return
    for (const row of this.map.collision) row.fill(false)
    this.markDirty()
    this.canvas?.render()
    this.updateCollisionCount()
    this.setStatus('Collision cleared.')
  }

  private handleClearRaised(): void {
    if (!this.map) return
    this.ensureRaisedLayer()
    for (const row of this.map.raised) row.fill(false)
    this.markDirty()
    this.canvas?.render()
    this.updateCollisionCount()
    this.setStatus('Live-view boxes cleared.')
  }

  private ensureRaisedLayer(): void {
    const map = this.map
    if (!map) return
    if (map.raised?.length === map.height && map.raised[0]?.length === map.width) return
    map.raised = Array.from({ length: map.height }, () => Array.from({ length: map.width }, () => false))
  }

  private async handleImportAsset(file: File): Promise<void> {
    const result = await openFormModal({
      title: 'Import Asset',
      description: `Saves ${file.name} to public/assets/world/ and adds it to the palette.`,
      submitLabel: 'Import',
      fields: [
        { name: 'name', label: 'Display Name', value: file.name.replace(/\.[^.]+$/, '') },
        {
          name: 'kind',
          label: 'Kind',
          type: 'select',
          value: 'tile',
          options: [
            { value: 'tile', label: 'Tile (ground layer)' },
            { value: 'sprite', label: 'Sprite (placed object)' },
          ],
        },
        { name: 'width', label: 'Width (px)', type: 'number', value: '32', min: 1, max: 512 },
        { name: 'height', label: 'Height (px)', type: 'number', value: '32', min: 1, max: 512 },
        {
          name: 'solid',
          label: 'Blocks movement by default',
          type: 'select',
          value: 'no',
          options: [
            { value: 'no', label: 'No' },
            { value: 'yes', label: 'Yes' },
          ],
        },
      ],
    })
    if (!result) return

    try {
      const asset = await importAsset({
        file,
        name: result.name.trim() || file.name,
        kind: result.kind === 'sprite' ? 'sprite' : 'tile',
        width: Math.max(1, Number(result.width) || 32),
        height: Math.max(1, Number(result.height) || 32),
        solid: result.solid === 'yes',
        existingIds: new Set(this.assets.keys()),
      })

      this.manifest = await loadManifest()
      this.manifest.assets = this.manifest.assets.filter((entry) => entry.id !== asset.id)
      this.manifest.assets.push(asset)
      await saveManifest(this.manifest)

      this.assets = buildAssetIndex(this.manifest)
      this.canvas?.setAssets(this.assets)
      this.activeCategory = 'imported'
      this.syncPaletteTabs()
      this.selectAsset(asset.id)
      this.setStatus(`Imported ${asset.name}.`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleGotoItems(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-item-editor')
  }

  private async handleGotoMonsters(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-monster-editor')
  }

  private async handleGotoShops(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-shop-editor')
  }

  private async handleGotoNpcs(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-npc-editor')
  }

  private async handleGotoQuests(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-quest-editor')
  }

  private async handleGotoEncounters(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('admin-encounter-editor')
  }

  private async handleExit(): Promise<void> {
    if (!(await this.confirmDiscard())) return
    this.clearDirty()
    navigate('game')
  }
}
