import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import type { MonsterDef } from '../data/monsters/types'
import { SPAWN_RARITY_LABELS } from '../data/monsters/types'
import { rememberEncounterTable } from '../data/encounters/catalog'
import { editorNavButtons } from './editorNav'
import { deleteMonster, editorHealthCheck, loadEncounterTables, loadMonsters, saveEncounterTable, saveMonster } from './editorApi'
import {
  blankMonster,
  bindMonsterForm,
  duplicateMonster,
  MONSTER_ID_PATTERN,
  readMonsterForm,
  renderMonsterFields,
  slugifyMonsterId,
} from './monsterForm'
import { openConfirmModal, openFormModal } from './modal'

export class MonsterEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private monsters: MonsterDef[] = []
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
      this.monsters = await loadMonsters()
      const tables = await loadEncounterTables()
      for (const table of tables) rememberEncounterTable(table)
      this.selectedId = this.monsters[0]?.id ?? null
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
            ${editorNavButtons('monsters')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-monster-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-monster-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-monster-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-monster-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Bestiary</h3>
              <span class="muted" data-monster-count></span>
            </div>
            <input type="search" id="monster-search" class="palette-search" placeholder="Search monsters…" />
            <div class="palette-list" id="monster-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading monsters…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="monster-form"></form>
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
    this.on(root.querySelector('#goto-items-btn'), 'click', () => {
      if (!this.confirmLeave()) return
      navigate('admin-item-editor')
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
    this.on(root.querySelector('#new-monster-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-monster-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-monster-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-monster-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#monster-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#monster-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-monster-id]')
      if (row?.dataset.monsterId) void this.selectMonster(row.dataset.monsterId)
    })
    this.on(root.querySelector('#monster-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#monster-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#monster-form'), 'submit', (event: Event) => {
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
    const list = this.root?.querySelector('#monster-list')
    const count = this.root?.querySelector('[data-monster-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.monsters.filter((monster) => {
      if (!query) return true
      return `${monster.name} ${monster.id}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.monsters.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No monsters match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (monster) => `
          <button
            type="button"
            class="palette-item ${monster.id === this.selectedId ? 'is-selected' : ''}"
            data-monster-id="${escapeHtml(monster.id)}"
          >
            <span class="palette-swatch palette-swatch-emoji">${escapeHtml(monster.glyph)}</span>
            <span class="palette-name">${escapeHtml(monster.name)}</span>
            <span class="muted">${SPAWN_RARITY_LABELS[monster.rarity]} · ${monster.hp} HP</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#monster-form')
    if (!form) return

    const monster = this.currentMonster()
    if (!monster) {
      form.innerHTML = `<p class="palette-empty">No monster selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderMonsterFields(monster, { lockId: !this.isNew })
    bindMonsterForm(form, { lockId: !this.isNew })
  }

  private currentMonster(): MonsterDef | null {
    if (this.isNew) {
      return this.monsters.find((monster) => monster.id === this.selectedId) ?? this.monsters[0] ?? null
    }
    return this.monsters.find((monster) => monster.id === this.selectedId) ?? null
  }

  private async selectMonster(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.monsters = this.monsters.filter((monster) => monster.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.monsters = this.monsters.filter((monster) => monster.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New monster',
      description: 'Name it first. Stats can be changed before saving.',
      submitLabel: 'Start',
      fields: [{ name: 'name', label: 'Name', value: '' }],
    })
    if (!result) return

    const draft = blankMonster()
    draft.name = result.name.trim()
    draft.id = slugifyMonsterId(draft.name || 'new_monster')
    if (this.monsters.some((monster) => monster.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.monsters = [draft, ...this.monsters]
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
      this.setStatus('Select a monster to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate monster',
      description: `Copies "${source.name}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New monster id', value: `${source.id}_copy` },
        { name: 'name', label: 'Name', value: `${source.name} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!MONSTER_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.monsters.some((monster) => monster.id === id)) {
      this.setStatus(`Monster "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateMonster(source, id, result.name.trim() || id)
    if (this.isNew && this.selectedId) {
      this.monsters = this.monsters.filter((monster) => monster.id !== this.selectedId)
    }
    this.monsters = [copy, ...this.monsters]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#monster-form')
    if (!form) return

    try {
      const monster = readMonsterForm(form)
      if (
        this.isNew &&
        this.monsters.some((existing) => existing.id === monster.id && existing !== this.currentMonster())
      ) {
        this.setStatus(`Monster "${monster.id}" already exists.`, 'error')
        return
      }
      const saved = await saveMonster(monster)
      await this.syncAreas(form, saved.id)
      this.monsters = this.monsters
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.name.localeCompare(b.name))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/monsters/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const monster = this.currentMonster()
    if (!monster) return

    if (this.isNew) {
      this.monsters = this.monsters.filter((entry) => entry.id !== monster.id)
      this.selectedId = this.monsters[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${monster.name}"?`,
      `Removes only ${monster.id}.json. Other monster files are not touched.`,
    )
    if (!confirmed) return

    try {
      await deleteMonster(monster.id)
      this.monsters = this.monsters.filter((entry) => entry.id !== monster.id)
      this.selectedId = this.monsters[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${monster.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async syncAreas(form: HTMLFormElement, monsterId: string): Promise<void> {
    const selected = new Set(
      [...form.querySelectorAll<HTMLInputElement>('[data-area-table]:checked')].map((input) => input.value),
    )
    const tables = await loadEncounterTables()
    for (const table of tables) {
      const has = table.rows.some((row) => row.monsterId === monsterId)
      const should = selected.has(table.id)
      if (has === should) continue
      const rows = should
        ? [...table.rows, { monsterId }]
        : table.rows.filter((row) => row.monsterId !== monsterId)
      if (rows.length === 0) continue
      await saveEncounterTable({ ...table, rows })
    }
  }

  private readDraftOrSelected(): MonsterDef | null {
    const form = this.root?.querySelector<HTMLFormElement>('#monster-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readMonsterForm(form)
      } catch {
        return this.currentMonster()
      }
    }
    return this.currentMonster()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This monster has unsaved changes. Leave anyway?')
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
