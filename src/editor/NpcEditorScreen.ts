import { blankNpc, duplicateNpc, NPC_ID_PATTERN, slugifyNpcId, type NpcDef } from '../data/npcs/types'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import { deleteNpc, editorHealthCheck, loadNpcs, saveNpc } from './editorApi'
import { editorNavButtons } from './editorNav'
import { bindNpcForm, readNpcForm, renderNpcFields } from './npcForm'
import { openConfirmModal, openFormModal } from './modal'

type EditorLeave =
  | 'admin-map-editor'
  | 'admin-item-editor'
  | 'admin-monster-editor'
  | 'admin-shop-editor'
  | 'admin-quest-editor'
  | 'admin-encounter-editor'
  | 'game'

export class NpcEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private npcs: NpcDef[] = []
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
      this.npcs = await loadNpcs()
      this.selectedId = this.npcs[0]?.id ?? null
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
            ${editorNavButtons('npcs')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-npc-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-npc-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-npc-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-npc-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>NPCs</h3>
              <span class="muted" data-npc-count></span>
            </div>
            <input type="search" id="npc-search" class="palette-search" placeholder="Search people…" />
            <div class="palette-list" id="npc-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading NPCs…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="npc-form"></form>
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
    this.on(root.querySelector('#goto-quests-btn'), 'click', () => this.leave('admin-quest-editor'))
    this.on(root.querySelector('#goto-encounters-btn'), 'click', () => this.leave('admin-encounter-editor'))
    this.on(root.querySelector('#back-game-btn'), 'click', () => this.leave('game'))
    this.on(root.querySelector('#new-npc-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-npc-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-npc-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-npc-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#npc-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#npc-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-npc-id]')
      if (row?.dataset.npcId) void this.selectNpc(row.dataset.npcId)
    })
    this.on(root.querySelector('#npc-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#npc-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#npc-form'), 'submit', (event: Event) => {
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
    const list = this.root?.querySelector('#npc-list')
    const count = this.root?.querySelector('[data-npc-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.npcs.filter((npc) => {
      if (!query) return true
      return `${npc.name} ${npc.id} ${npc.title ?? ''}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.npcs.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No NPCs match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (npc) => `
          <button
            type="button"
            class="palette-item ${npc.id === this.selectedId ? 'is-selected' : ''}"
            data-npc-id="${escapeHtml(npc.id)}"
          >
            <span class="palette-glyph">${escapeHtml(npc.portrait)}</span>
            <span class="palette-name">${escapeHtml(npc.name)}</span>
            <span class="muted">${escapeHtml(npc.title ?? npc.id)}</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#npc-form')
    if (!form) return

    const npc = this.currentNpc()
    if (!npc) {
      form.innerHTML = `<p class="palette-empty">No NPC selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderNpcFields(npc, { lockId: !this.isNew })
    bindNpcForm(form, { lockId: !this.isNew })
  }

  private currentNpc(): NpcDef | null {
    return this.npcs.find((npc) => npc.id === this.selectedId) ?? null
  }

  private async selectNpc(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.npcs = this.npcs.filter((npc) => npc.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.npcs = this.npcs.filter((npc) => npc.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New NPC',
      description: 'Name the person. Portrait, sprite, and dialogue can be changed before saving.',
      submitLabel: 'Start',
      fields: [{ name: 'name', label: 'Name', value: '' }],
    })
    if (!result) return

    const draft = blankNpc()
    draft.name = result.name.trim()
    draft.id = slugifyNpcId(draft.name || 'new_npc')
    if (this.npcs.some((npc) => npc.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.npcs = [draft, ...this.npcs]
    this.selectedId = draft.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${draft.id}. Save writes ${draft.id}.json only.`)
  }

  private async handleDuplicate(): Promise<void> {
    const source = this.readDraftOrSelected()
    if (!source) {
      this.setStatus('Select an NPC to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate NPC',
      description: `Copies "${source.name}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New NPC id', value: `${source.id}_copy` },
        { name: 'name', label: 'Name', value: `${source.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!NPC_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.npcs.some((npc) => npc.id === id)) {
      this.setStatus(`NPC "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateNpc(source, id, result.name.trim() || id)
    if (this.isNew && this.selectedId) {
      this.npcs = this.npcs.filter((npc) => npc.id !== this.selectedId)
    }
    this.npcs = [copy, ...this.npcs]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#npc-form')
    if (!form) return

    try {
      const npc = readNpcForm(form)
      if (this.isNew && this.npcs.some((existing) => existing.id === npc.id && existing !== this.currentNpc())) {
        this.setStatus(`NPC "${npc.id}" already exists.`, 'error')
        return
      }
      const saved = await saveNpc(npc)
      this.npcs = this.npcs
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.name.localeCompare(b.name))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/npcs/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const npc = this.currentNpc()
    if (!npc) return

    if (this.isNew) {
      this.npcs = this.npcs.filter((entry) => entry.id !== npc.id)
      this.selectedId = this.npcs[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${npc.name}"?`,
      `Removes only ${npc.id}.json. Map tiles that still point at this id will have nothing to say.`,
    )
    if (!confirmed) return

    try {
      await deleteNpc(npc.id)
      this.npcs = this.npcs.filter((entry) => entry.id !== npc.id)
      this.selectedId = this.npcs[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${npc.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private readDraftOrSelected(): NpcDef | null {
    const form = this.root?.querySelector<HTMLFormElement>('#npc-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readNpcForm(form)
      } catch {
        return this.currentNpc()
      }
    }
    return this.currentNpc()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This NPC has unsaved changes. Leave anyway?')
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
