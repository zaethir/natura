import {
  blankEncounterTable,
  duplicateEncounterTable,
  ENCOUNTER_ID_PATTERN,
  slugifyEncounterId,
  type EncounterTable,
} from '../data/encounters/types'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import {
  deleteEncounterTable,
  editorHealthCheck,
  loadEncounterTables,
  saveEncounterTable,
} from './editorApi'
import { editorNavButtons } from './editorNav'
import { bindEncounterForm, readEncounterForm, renderEncounterFields } from './encounterForm'
import { openConfirmModal, openFormModal } from './modal'

type EditorLeave =
  | 'admin-map-editor'
  | 'admin-item-editor'
  | 'admin-monster-editor'
  | 'admin-shop-editor'
  | 'admin-npc-editor'
  | 'admin-quest-editor'
  | 'game'

export class EncounterEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private tables: EncounterTable[] = []
  private selectedId: string | null = null
  private isNew = false
  private dirty = false
  private filter = ''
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
      this.tables = await loadEncounterTables()
      this.selectedId = this.tables[0]?.id ?? null
      this.bindUi()
      this.refreshUi()
      this.setStatus('Each save writes one JSON file. Maps pick a table; encounter tiles can add a special.')
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  unmount(): void {
    for (const dispose of this.disposers) dispose()
    this.disposers = []
    this.root = null
  }

  private renderShell(): void {
    if (!this.root) return
    this.root.innerHTML = `
      <div class="map-editor item-editor">
        <header class="editor-toolbar">
          <div class="toolbar-group">
            ${editorNavButtons('encounters')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-encounter-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-encounter-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-encounter-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-encounter-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Tables</h3>
              <span class="muted" data-encounter-count></span>
            </div>
            <input type="search" id="encounter-search" class="palette-search" placeholder="Search tables…" />
            <div class="palette-list" id="encounter-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading tables…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="encounter-form"></form>
          </section>
        </div>
      </div>
    `
  }

  private bindUi(): void {
    const root = this.root
    if (!root) return

    this.on(root.querySelector('#goto-maps-btn'), 'click', () => this.leave('admin-map-editor'))
    this.on(root.querySelector('#goto-items-btn'), 'click', () => this.leave('admin-item-editor'))
    this.on(root.querySelector('#goto-monsters-btn'), 'click', () => this.leave('admin-monster-editor'))
    this.on(root.querySelector('#goto-shops-btn'), 'click', () => this.leave('admin-shop-editor'))
    this.on(root.querySelector('#goto-npcs-btn'), 'click', () => this.leave('admin-npc-editor'))
    this.on(root.querySelector('#goto-quests-btn'), 'click', () => this.leave('admin-quest-editor'))
    this.on(root.querySelector('#back-game-btn'), 'click', () => this.leave('game'))
    this.on(root.querySelector('#new-encounter-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-encounter-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-encounter-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-encounter-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#encounter-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#encounter-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-encounter-id]')
      if (row?.dataset.encounterId) void this.selectTable(row.dataset.encounterId)
    })
    this.on(root.querySelector('#encounter-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#encounter-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#encounter-form'), 'submit', (event: Event) => {
      event.preventDefault()
      void this.handleSave()
    })
  }

  private leave(route: EditorLeave): void {
    if (!this.confirmLeave()) return
    navigate(route)
  }

  private refreshUi(): void {
    this.paintList()
    this.paintForm()
    this.paintDirty()
  }

  private paintList(): void {
    const list = this.root?.querySelector('#encounter-list')
    const count = this.root?.querySelector('[data-encounter-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.tables.filter((table) => {
      if (!query) return true
      return `${table.name} ${table.id} ${table.summary ?? ''}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.tables.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No tables match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (table) => `
          <button
            type="button"
            class="palette-item ${table.id === this.selectedId ? 'is-selected' : ''}"
            data-encounter-id="${escapeHtml(table.id)}"
          >
            <span class="palette-name">${escapeHtml(table.name)}</span>
            <span class="muted">${table.rows.length} faces</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#encounter-form')
    if (!form) return

    const table = this.currentTable()
    if (!table) {
      form.innerHTML = `<p class="palette-empty">No table selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderEncounterFields(table, { lockId: !this.isNew })
    bindEncounterForm(form, { lockId: !this.isNew })
  }

  private currentTable(): EncounterTable | null {
    return this.tables.find((table) => table.id === this.selectedId) ?? null
  }

  private async selectTable(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.tables = this.tables.filter((table) => table.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.tables = this.tables.filter((table) => table.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New encounter table',
      description: 'Name the area. Faces can be changed before saving.',
      submitLabel: 'Start',
      fields: [{ name: 'name', label: 'Table name', value: '' }],
    })
    if (!result) return

    const draft = blankEncounterTable()
    draft.name = result.name.trim()
    draft.id = slugifyEncounterId(draft.name || 'encounters')
    if (this.tables.some((table) => table.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.tables = [draft, ...this.tables]
    this.selectedId = draft.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${draft.id}. Save writes ${draft.id}.json only.`)
  }

  private async handleDuplicate(): Promise<void> {
    const source = this.readDraftOrSelected()
    if (!source) {
      this.setStatus('Select a table to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate table',
      description: `Copies "${source.name}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New table id', value: `${source.id}_copy` },
        { name: 'name', label: 'Name', value: `${source.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!ENCOUNTER_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.tables.some((table) => table.id === id)) {
      this.setStatus(`Table "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateEncounterTable(source, id, result.name.trim() || id)
    if (this.isNew && this.selectedId) {
      this.tables = this.tables.filter((table) => table.id !== this.selectedId)
    }
    this.tables = [copy, ...this.tables]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#encounter-form')
    if (!form) return

    try {
      const table = readEncounterForm(form)
      if (this.isNew && this.tables.some((existing) => existing.id === table.id && existing !== this.currentTable())) {
        this.setStatus(`Table "${table.id}" already exists.`, 'error')
        return
      }
      const saved = await saveEncounterTable(table)
      this.tables = this.tables
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.name.localeCompare(b.name))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/encounters/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const table = this.currentTable()
    if (!table) return

    if (this.isNew) {
      this.tables = this.tables.filter((entry) => entry.id !== table.id)
      this.selectedId = this.tables[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${table.name}"?`,
      `Removes only ${table.id}.json. Maps still pointing at it will roll nothing.`,
    )
    if (!confirmed) return

    try {
      await deleteEncounterTable(table.id)
      this.tables = this.tables.filter((entry) => entry.id !== table.id)
      this.selectedId = this.tables[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${table.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private readDraftOrSelected(): EncounterTable | null {
    const form = this.root?.querySelector<HTMLFormElement>('#encounter-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readEncounterForm(form)
      } catch {
        return this.currentTable()
      }
    }
    return this.currentTable()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This table has unsaved changes. Leave anyway?')
  }

  private markDirty(): void {
    this.dirty = true
    this.paintDirty()
  }

  private paintDirty(): void {
    const flag = this.root?.querySelector<HTMLElement>('[data-dirty]')
    if (flag) flag.hidden = !this.dirty
  }

  private setStatus(message: string, kind: 'ok' | 'error' = 'ok'): void {
    const el = this.root?.querySelector<HTMLElement>('#editor-status')
    if (!el) return
    el.textContent = message
    el.classList.toggle('is-error', kind === 'error')
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.message : 'Unexpected editor error.'
  }

  private on<K extends keyof HTMLElementEventMap>(
    el: Element | null,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void {
    if (!el) return
    const listener = handler as EventListener
    el.addEventListener(type, listener)
    this.disposers.push(() => el.removeEventListener(type, listener))
  }
}
