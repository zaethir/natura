import {
  duplicateItem,
  itemFromTemplate,
  ITEM_ID_PATTERN,
  ITEM_TEMPLATES,
  slugifyItemId,
  type ItemTemplateId,
} from '../data/items/schema'
import { RARITY_LABELS, type ItemDef } from '../data/items/types'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import { editorNavButtons } from './editorNav'
import { deleteItem, editorHealthCheck, loadItems, saveItem } from './editorApi'
import { bindItemForm, readItemForm, renderItemFields } from './itemForm'
import { openConfirmModal, openFormModal } from './modal'

export class ItemEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private items: ItemDef[] = []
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
      this.items = await loadItems()
      this.selectedId = this.items[0]?.id ?? null
      this.bindUi()
      this.refreshUi()
      this.setStatus('Each save writes one JSON file. The rest of the catalog is left alone.')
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
            ${editorNavButtons('items')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-item-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-item-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-item-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-item-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Catalog</h3>
              <span class="muted" data-item-count></span>
            </div>
            <input type="search" id="item-search" class="palette-search" placeholder="Search items…" />
            <div class="palette-list" id="item-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading items…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="item-form"></form>
          </section>
        </div>
      </div>
    `
  }

  private bindUi(): void {
    const root = this.root
    if (!root) return

    this.on(root.querySelector('#goto-maps-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-map-editor')
    })
    this.on(root.querySelector('#goto-monsters-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-monster-editor')
    })
    this.on(root.querySelector('#goto-shops-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-shop-editor')
    })
    this.on(root.querySelector('#goto-npcs-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-npc-editor')
    })
    this.on(root.querySelector('#goto-quests-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-quest-editor')
    })
    this.on(root.querySelector('#goto-encounters-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-encounter-editor')
    })
    this.on(root.querySelector('#back-game-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('game')
    })
    this.on(root.querySelector('#new-item-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-item-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-item-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-item-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#item-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#item-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-item-id]')
      if (row?.dataset.itemId) void this.selectItem(row.dataset.itemId)
    })
    this.on(root.querySelector('#item-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#item-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#item-form'), 'submit', (event: Event) => {
      event.preventDefault()
      void this.handleSave()
    })
  }

  private refreshUi(): void {
    this.paintList()
    this.paintForm()
    this.paintDirty()
  }

  private paintList(): void {
    const list = this.root?.querySelector('#item-list')
    const count = this.root?.querySelector('[data-item-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.items.filter((item) => {
      if (!query) return true
      return `${item.name} ${item.id} ${item.rarity}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.items.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No items match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (item) => `
          <button
            type="button"
            class="palette-item ${item.id === this.selectedId ? 'is-selected' : ''}"
            data-item-id="${escapeHtml(item.id)}"
          >
            <span class="palette-swatch palette-swatch-emoji">${escapeHtml(item.glyph)}</span>
            <span class="palette-name">${escapeHtml(item.name)}</span>
            <span class="muted">${RARITY_LABELS[item.rarity]}</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#item-form')
    if (!form) return

    const item = this.currentItem()
    if (!item) {
      form.innerHTML = `<p class="palette-empty">No item selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderItemFields(item, { lockId: !this.isNew })
    bindItemForm(form, { lockId: !this.isNew })
  }

  private currentItem(): ItemDef | null {
    if (this.isNew) {
      return this.items.find((item) => item.id === this.selectedId) ?? this.items[0] ?? null
    }
    return this.items.find((item) => item.id === this.selectedId) ?? null
  }

  private async selectItem(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.items = this.items.filter((item) => item.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.items = this.items.filter((item) => item.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New item',
      description: 'Pick a template. You can still change every field before saving.',
      submitLabel: 'Start',
      fields: [
        {
          name: 'template',
          label: 'Template',
          type: 'select',
          value: 'blank',
          options: ITEM_TEMPLATES.map((template) => ({
            value: template.id,
            label: `${template.label} — ${template.hint}`,
          })),
        },
        { name: 'name', label: 'Name', value: '' },
      ],
    })
    if (!result) return

    const draft = itemFromTemplate(result.template as ItemTemplateId)
    draft.name = result.name.trim()
    draft.id = slugifyItemId(draft.name || 'new_item')
    if (this.items.some((item) => item.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.items = [draft, ...this.items]
    this.selectedId = draft.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${draft.id}. Save writes ${draft.id}.json only.`)
    this.root?.querySelector<HTMLInputElement>('input[name="name"]')?.focus()
  }

  private async handleDuplicate(): Promise<void> {
    const source = this.readDraftOrSelected()
    if (!source) {
      this.setStatus('Select an item to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate item',
      description: `Copies "${source.name}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New item id', value: `${source.id}_copy` },
        { name: 'name', label: 'Name', value: `${source.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!ITEM_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.items.some((item) => item.id === id)) {
      this.setStatus(`Item "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateItem(source, id, result.name.trim() || id)
    if (this.isNew && this.selectedId) {
      this.items = this.items.filter((item) => item.id !== this.selectedId)
    }
    this.items = [copy, ...this.items]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#item-form')
    if (!form) return

    try {
      const item = readItemForm(form)
      if (this.isNew && this.items.some((existing) => existing.id === item.id && existing !== this.currentItem())) {
        this.setStatus(`Item "${item.id}" already exists.`, 'error')
        return
      }
      const saved = await saveItem(item)
      this.items = this.items
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.name.localeCompare(b.name))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/items/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const item = this.currentItem()
    if (!item) return

    if (this.isNew) {
      this.items = this.items.filter((entry) => entry.id !== item.id)
      this.selectedId = this.items[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${item.name}"?`,
      `Removes only ${item.id}.json. Other item files are not touched.`,
    )
    if (!confirmed) return

    try {
      await deleteItem(item.id)
      this.items = this.items.filter((entry) => entry.id !== item.id)
      this.selectedId = this.items[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${item.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private readDraftOrSelected(): ItemDef | null {
    const form = this.root?.querySelector<HTMLFormElement>('#item-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readItemForm(form)
      } catch {
        return this.currentItem()
      }
    }
    return this.currentItem()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This item has unsaved changes. Leave anyway?')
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
