import { blankShop, duplicateShop, SHOP_ID_PATTERN, slugifyShopId, type ShopDef } from '../data/shops/types'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import { deleteShop, editorHealthCheck, loadShops, saveShop } from './editorApi'
import { editorNavButtons } from './editorNav'
import { bindShopForm, readShopForm, renderShopFields } from './shopForm'
import { openConfirmModal, openFormModal } from './modal'

export class ShopEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private shops: ShopDef[] = []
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
      this.shops = await loadShops()
      this.selectedId = this.shops[0]?.id ?? null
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
            ${editorNavButtons('shops')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-shop-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-shop-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-shop-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-shop-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Shops</h3>
              <span class="muted" data-shop-count></span>
            </div>
            <input type="search" id="shop-search" class="palette-search" placeholder="Search shops…" />
            <div class="palette-list" id="shop-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading shops…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="shop-form"></form>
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
    this.on(root.querySelector('#goto-npcs-btn'), 'click', () => this.leave('admin-npc-editor'))
    this.on(root.querySelector('#goto-quests-btn'), 'click', () => this.leave('admin-quest-editor'))
    this.on(root.querySelector('#goto-encounters-btn'), 'click', () => this.leave('admin-encounter-editor'))
    this.on(root.querySelector('#back-game-btn'), 'click', () => this.leave('game'))
    this.on(root.querySelector('#new-shop-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-shop-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-shop-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-shop-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#shop-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#shop-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-shop-id]')
      if (row?.dataset.shopId) void this.selectShop(row.dataset.shopId)
    })
    this.on(root.querySelector('#shop-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#shop-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#shop-form'), 'submit', (event: Event) => {
      event.preventDefault()
      void this.handleSave()
    })
  }

  private leave(route: 'admin-map-editor' | 'admin-item-editor' | 'admin-monster-editor' | 'admin-npc-editor' | 'admin-quest-editor' | 'admin-encounter-editor' | 'game'): void {
    if (!this.confirmLeave()) return
    navigate(route)
  }

  private refreshUi(): void {
    this.paintList()
    this.paintForm()
    this.paintDirty()
  }

  private paintList(): void {
    const list = this.root?.querySelector('#shop-list')
    const count = this.root?.querySelector('[data-shop-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.shops.filter((shop) => {
      if (!query) return true
      return `${shop.name} ${shop.id} ${shop.merchantName}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.shops.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No shops match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (shop) => `
          <button
            type="button"
            class="palette-item ${shop.id === this.selectedId ? 'is-selected' : ''}"
            data-shop-id="${escapeHtml(shop.id)}"
          >
            <span class="palette-name">${escapeHtml(shop.name)}</span>
            <span class="muted">${escapeHtml(shop.merchantName)}</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#shop-form')
    if (!form) return

    const shop = this.currentShop()
    if (!shop) {
      form.innerHTML = `<p class="palette-empty">No shop selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderShopFields(shop, { lockId: !this.isNew })
    bindShopForm(form, { lockId: !this.isNew })
  }

  private currentShop(): ShopDef | null {
    return this.shops.find((shop) => shop.id === this.selectedId) ?? null
  }

  private async selectShop(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.shops = this.shops.filter((shop) => shop.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.shops = this.shops.filter((shop) => shop.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New shop',
      description: 'Name the stall. Stock and prices can be changed before saving.',
      submitLabel: 'Start',
      fields: [
        { name: 'name', label: 'Shop name', value: '' },
        { name: 'merchantName', label: 'Merchant', value: '' },
      ],
    })
    if (!result) return

    const draft = blankShop()
    draft.name = result.name.trim()
    draft.merchantName = result.merchantName.trim() || 'Merchant'
    draft.id = slugifyShopId(draft.name || 'new_shop')
    if (this.shops.some((shop) => shop.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.shops = [draft, ...this.shops]
    this.selectedId = draft.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${draft.id}. Save writes ${draft.id}.json only.`)
  }

  private async handleDuplicate(): Promise<void> {
    const source = this.readDraftOrSelected()
    if (!source) {
      this.setStatus('Select a shop to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate shop',
      description: `Copies "${source.name}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New shop id', value: `${source.id}_copy` },
        { name: 'name', label: 'Name', value: `${source.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!SHOP_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.shops.some((shop) => shop.id === id)) {
      this.setStatus(`Shop "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateShop(source, id, result.name.trim() || id)
    if (this.isNew && this.selectedId) {
      this.shops = this.shops.filter((shop) => shop.id !== this.selectedId)
    }
    this.shops = [copy, ...this.shops]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#shop-form')
    if (!form) return

    try {
      const shop = readShopForm(form)
      if (this.isNew && this.shops.some((existing) => existing.id === shop.id && existing !== this.currentShop())) {
        this.setStatus(`Shop "${shop.id}" already exists.`, 'error')
        return
      }
      const saved = await saveShop(shop)
      this.shops = this.shops
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.name.localeCompare(b.name))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/shops/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const shop = this.currentShop()
    if (!shop) return

    if (this.isNew) {
      this.shops = this.shops.filter((entry) => entry.id !== shop.id)
      this.selectedId = this.shops[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${shop.name}"?`,
      `Removes only ${shop.id}.json. Other shop files are not touched.`,
    )
    if (!confirmed) return

    try {
      await deleteShop(shop.id)
      this.shops = this.shops.filter((entry) => entry.id !== shop.id)
      this.selectedId = this.shops[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${shop.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private readDraftOrSelected(): ShopDef | null {
    const form = this.root?.querySelector<HTMLFormElement>('#shop-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readShopForm(form)
      } catch {
        return this.currentShop()
      }
    }
    return this.currentShop()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This shop has unsaved changes. Leave anyway?')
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
