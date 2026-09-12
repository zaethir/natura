import { blankQuest, duplicateQuest, QUEST_ID_PATTERN, slugifyQuestId, type QuestDef } from '../data/quests/types'
import { escapeHtml, navigate } from '../router'
import type { Screen } from '../screens/screenUtils'
import { canOpenMapEditor, grantAdminSession } from '../storage/admin'
import { deleteQuest, editorHealthCheck, loadQuests, saveQuest } from './editorApi'
import { editorNavButtons } from './editorNav'
import { bindQuestForm, readQuestForm, renderQuestFields } from './questForm'
import { openConfirmModal, openFormModal } from './modal'

export class QuestEditorScreen implements Screen {
  private root: HTMLElement | null = null
  private quests: QuestDef[] = []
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
      this.quests = await loadQuests()
      this.selectedId = this.quests[0]?.id ?? null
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
            ${editorNavButtons('quests')}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-small" id="new-quest-btn">New</button>
            <button type="button" class="btn btn-secondary btn-small" id="duplicate-quest-btn">Duplicate</button>
            <button type="button" class="btn btn-secondary btn-small" id="delete-quest-btn">Delete</button>
            <button type="button" class="btn btn-primary" id="save-quest-btn">Save</button>
            <button type="button" class="btn btn-secondary btn-small" id="back-game-btn">Exit</button>
          </div>
        </header>
        <div class="editor-body item-editor-body">
          <aside class="editor-palette">
            <div class="palette-header">
              <h3>Quests</h3>
              <span class="muted" data-quest-count></span>
            </div>
            <input type="search" id="quest-search" class="palette-search" placeholder="Search quests…" />
            <div class="palette-list" id="quest-list"></div>
          </aside>
          <section class="item-editor-form-wrap">
            <div class="canvas-meta">
              <span id="editor-status">Loading quests…</span>
              <span class="dirty-flag" data-dirty hidden>Unsaved</span>
            </div>
            <form class="modal-form item-editor-form" id="quest-form"></form>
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
    this.on(root.querySelector('#goto-encounters-btn'), 'click', () => this.leave('admin-encounter-editor'))
    this.on(root.querySelector('#back-game-btn'), 'click', () => this.leave('game'))
    this.on(root.querySelector('#new-quest-btn'), 'click', () => void this.handleNew())
    this.on(root.querySelector('#duplicate-quest-btn'), 'click', () => void this.handleDuplicate())
    this.on(root.querySelector('#delete-quest-btn'), 'click', () => void this.handleDelete())
    this.on(root.querySelector('#save-quest-btn'), 'click', () => void this.handleSave())
    this.on(root.querySelector('#quest-search'), 'input', (event: Event) => {
      this.filter = (event.target as HTMLInputElement).value
      this.paintList()
    })
    this.on(root.querySelector('#quest-list'), 'click', (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-quest-id]')
      if (row?.dataset.questId) void this.selectQuest(row.dataset.questId)
    })
    this.on(root.querySelector('#quest-form'), 'input', () => this.markDirty())
    this.on(root.querySelector('#quest-form'), 'change', () => this.markDirty())
    this.on(root.querySelector('#quest-form'), 'submit', (event: Event) => {
      event.preventDefault()
      void this.handleSave()
    })
  }

  private leave(route: 'admin-map-editor' | 'admin-item-editor' | 'admin-monster-editor' | 'admin-shop-editor' | 'admin-npc-editor' | 'admin-encounter-editor' | 'game'): void {
    if (!this.confirmLeave()) return
    navigate(route)
  }

  private refreshUi(): void {
    this.paintList()
    this.paintForm()
    this.paintDirty()
  }

  private paintList(): void {
    const list = this.root?.querySelector('#quest-list')
    const count = this.root?.querySelector('[data-quest-count]')
    if (!list) return

    const query = this.filter.trim().toLowerCase()
    const visible = this.quests.filter((quest) => {
      if (!query) return true
      return `${quest.title} ${quest.id} ${quest.giver}`.toLowerCase().includes(query)
    })

    if (count) count.textContent = String(this.quests.length)

    if (visible.length === 0) {
      list.innerHTML = `<p class="palette-empty">No quests match.</p>`
      return
    }

    list.innerHTML = visible
      .map(
        (quest) => `
          <button
            type="button"
            class="palette-item ${quest.id === this.selectedId ? 'is-selected' : ''}"
            data-quest-id="${escapeHtml(quest.id)}"
          >
            <span class="palette-name">${escapeHtml(quest.title)}</span>
            <span class="muted">${quest.stages.length} stage${quest.stages.length === 1 ? '' : 's'}</span>
          </button>
        `,
      )
      .join('')
  }

  private paintForm(): void {
    const form = this.root?.querySelector<HTMLFormElement>('#quest-form')
    if (!form) return

    const quest = this.currentQuest()
    if (!quest) {
      form.innerHTML = `<p class="palette-empty">No quest selected. Use New to create one.</p>`
      return
    }

    form.innerHTML = renderQuestFields(quest, { lockId: !this.isNew })
    bindQuestForm(form, { lockId: !this.isNew })
  }

  private currentQuest(): QuestDef | null {
    return this.quests.find((quest) => quest.id === this.selectedId) ?? null
  }

  private async selectQuest(id: string): Promise<void> {
    if (id === this.selectedId) return
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.quests = this.quests.filter((quest) => quest.id !== this.selectedId)
    }
    this.isNew = false
    this.selectedId = id
    this.dirty = false
    this.refreshUi()
  }

  private async handleNew(): Promise<void> {
    if (!this.confirmLeave()) return
    if (this.isNew && this.selectedId) {
      this.quests = this.quests.filter((quest) => quest.id !== this.selectedId)
    }

    const result = await openFormModal({
      title: 'New quest',
      description: 'Name it first. Stages can be changed before saving.',
      submitLabel: 'Start',
      fields: [
        { name: 'title', label: 'Title', value: '' },
        { name: 'giver', label: 'Giver', value: '' },
      ],
    })
    if (!result) return

    const draft = blankQuest()
    draft.title = result.title.trim()
    draft.giver = result.giver.trim()
    draft.id = slugifyQuestId(draft.title || 'new_quest')
    if (this.quests.some((quest) => quest.id === draft.id)) {
      draft.id = `${draft.id}_${crypto.randomUUID().slice(0, 4)}`
    }

    this.quests = [draft, ...this.quests]
    this.selectedId = draft.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${draft.id}. Save writes ${draft.id}.json only.`)
  }

  private async handleDuplicate(): Promise<void> {
    const source = this.readDraftOrSelected()
    if (!source) {
      this.setStatus('Select a quest to duplicate.', 'error')
      return
    }
    if (!this.confirmLeave()) return

    const result = await openFormModal({
      title: 'Duplicate quest',
      description: `Copies "${source.title}" into a new JSON file.`,
      submitLabel: 'Duplicate',
      fields: [
        { name: 'id', label: 'New quest id', value: `${source.id}_copy` },
        { name: 'title', label: 'Title', value: `${source.title} Copy` },
      ],
    })
    if (!result) return

    const id = result.id.trim()
    if (!QUEST_ID_PATTERN.test(id)) {
      this.setStatus('Id must start with a letter and use only lowercase letters, numbers, and underscores.', 'error')
      return
    }
    if (this.quests.some((quest) => quest.id === id)) {
      this.setStatus(`Quest "${id}" already exists.`, 'error')
      return
    }

    const copy = duplicateQuest(source, id, result.title.trim() || id)
    if (this.isNew && this.selectedId) {
      this.quests = this.quests.filter((quest) => quest.id !== this.selectedId)
    }
    this.quests = [copy, ...this.quests]
    this.selectedId = copy.id
    this.isNew = true
    this.dirty = true
    this.refreshUi()
    this.setStatus(`Draft ${copy.id}. Save writes ${copy.id}.json only.`)
  }

  private async handleSave(): Promise<void> {
    const form = this.root?.querySelector<HTMLFormElement>('#quest-form')
    if (!form) return

    try {
      const quest = readQuestForm(form)
      if (this.isNew && this.quests.some((existing) => existing.id === quest.id && existing !== this.currentQuest())) {
        this.setStatus(`Quest "${quest.id}" already exists.`, 'error')
        return
      }
      const saved = await saveQuest(quest)
      this.quests = this.quests
        .filter((existing) => existing.id !== this.selectedId)
        .concat(saved)
        .sort((a, b) => a.title.localeCompare(b.title))
      this.selectedId = saved.id
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Saved src/data/quests/defs/${saved.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private async handleDelete(): Promise<void> {
    const quest = this.currentQuest()
    if (!quest) return

    if (this.isNew) {
      this.quests = this.quests.filter((entry) => entry.id !== quest.id)
      this.selectedId = this.quests[0]?.id ?? null
      this.isNew = false
      this.dirty = false
      this.refreshUi()
      this.setStatus('Discarded draft.')
      return
    }

    const confirmed = await openConfirmModal(
      `Delete "${quest.title}"?`,
      `Removes only ${quest.id}.json. Other quest files are not touched.`,
    )
    if (!confirmed) return

    try {
      await deleteQuest(quest.id)
      this.quests = this.quests.filter((entry) => entry.id !== quest.id)
      this.selectedId = this.quests[0]?.id ?? null
      this.dirty = false
      this.refreshUi()
      this.setStatus(`Deleted ${quest.id}.json`)
    } catch (error) {
      this.setStatus(this.errorText(error), 'error')
    }
  }

  private readDraftOrSelected(): QuestDef | null {
    const form = this.root?.querySelector<HTMLFormElement>('#quest-form')
    if (form && form.querySelector('input[name="id"]')) {
      try {
        return readQuestForm(form)
      } catch {
        return this.currentQuest()
      }
    }
    return this.currentQuest()
  }

  private confirmLeave(): boolean {
    if (!this.dirty) return true
    return window.confirm('This quest has unsaved changes. Leave anyway?')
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
