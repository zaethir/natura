import { escapeHtml } from '../router'
import {
  ACTION_LABELS,
  ACTION_ORDER,
  KEYBOARD_ROWS,
  codeLabel,
  conflictFor,
  loadBindings,
  resetBindings,
  saveBindings,
  type KeyAction,
  type KeyBinding,
} from '../storage/keybindings'
import type { PanelDefinition } from './PanelManager'

const BLOCKED_CODES = new Set(['Escape', 'Tab'])

export class OptionsView {
  private body: HTMLElement | null = null
  private bindings = loadBindings()
  private capturing: KeyAction | null = null
  private warning = ''
  private readonly onKeyDown = (event: KeyboardEvent) => this.capture(event)

  attach(body: HTMLElement): void {
    this.stopCapture()
    this.body = body
    body.classList.add('is-options')
    this.bindings = loadBindings()
    this.warning = ''
    this.paint()
  }

  destroy(): void {
    this.stopCapture()
    this.body?.removeAttribute('data-keybind-capture')
    this.body = null
  }

  private paint(): void {
    if (!this.body) return
    const boundByCode = new Map<string, KeyAction>()
    for (const action of ACTION_ORDER) {
      const binding = this.bindings[action]
      boundByCode.set(binding.code, action)
      if (binding.alt) boundByCode.set(binding.alt, action)
    }

    this.body.toggleAttribute('data-keybind-capture', this.capturing !== null)
    this.body.innerHTML = `
      <p class="panel-note">${
        this.capturing
          ? `Press a key for ${escapeHtml(ACTION_LABELS[this.capturing])}. Esc cancels.`
          : 'Click a command, then press a key.'
      }</p>
      ${this.warning ? `<p class="keymap-warning">${escapeHtml(this.warning)}</p>` : ''}
      <div class="keymap-board" aria-hidden="true">
        ${KEYBOARD_ROWS.map(
          (row) =>
            `<div class="keymap-row">${row
              .map((code) => {
                const action = boundByCode.get(code)
                const listening = this.capturing !== null && this.bindings[this.capturing].code === code
                const wide = code === 'Space' || code === 'Tab' || code === 'Escape'
                return `<span class="keymap-key ${action ? 'is-bound' : ''} ${listening ? 'is-listening' : ''} ${wide ? 'is-wide' : ''}" data-code="${escapeHtml(code)}" title="${action ? escapeHtml(ACTION_LABELS[action]) : ''}">${escapeHtml(codeLabel(code))}</span>`
              })
              .join('')}</div>`,
        ).join('')}
      </div>
      <div class="keymap-list">
        ${ACTION_ORDER.map((action) => {
          const binding = this.bindings[action]
          const active = this.capturing === action
          return `
            <button type="button" class="keymap-row-btn ${active ? 'is-listening' : ''}" data-action="${action}">
              <span>${escapeHtml(ACTION_LABELS[action])}</span>
              <span class="keymap-chips">
                <kbd>${escapeHtml(codeLabel(binding.code))}</kbd>
                ${binding.alt ? `<kbd class="is-alt">${escapeHtml(codeLabel(binding.alt))}</kbd>` : ''}
              </span>
            </button>
          `
        }).join('')}
      </div>
      <footer class="keymap-footer">
        <button type="button" class="btn btn-secondary btn-small" data-keymap-reset>Reset defaults</button>
      </footer>
    `

    this.body.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.action as KeyAction | undefined
        if (action) this.beginCapture(action)
      })
    })
    this.body.querySelectorAll<HTMLElement>('[data-code]').forEach((key) => {
      key.addEventListener('click', () => {
        const code = key.dataset.code
        if (!code) return
        const action = boundByCode.get(code)
        if (this.capturing) {
          this.assign(this.capturing, code)
          return
        }
        if (action) this.beginCapture(action)
      })
    })
    this.body.querySelector('[data-keymap-reset]')?.addEventListener('click', () => {
      this.stopCapture()
      this.bindings = resetBindings()
      this.warning = 'Restored the default keys.'
      this.paint()
    })
  }

  private beginCapture(action: KeyAction): void {
    this.capturing = action
    this.warning = ''
    window.addEventListener('keydown', this.onKeyDown, true)
    this.paint()
  }

  private stopCapture(): void {
    window.removeEventListener('keydown', this.onKeyDown, true)
    this.capturing = null
    this.body?.removeAttribute('data-keybind-capture')
  }

  private capture(event: KeyboardEvent): void {
    if (!this.body?.isConnected) {
      this.destroy()
      return
    }
    if (!this.capturing) return
    event.preventDefault()
    event.stopPropagation()
    if (event.code === 'Escape') {
      this.stopCapture()
      this.warning = ''
      this.paint()
      return
    }
    this.assign(this.capturing, event.code)
  }

  private assign(action: KeyAction, code: string): void {
    if (BLOCKED_CODES.has(code) || eventIsModifier(code)) {
      this.warning = 'That key cannot be bound.'
      this.paint()
      return
    }

    const conflict = conflictFor(this.bindings, action, code)
    if (conflict) {
      this.warning = `${codeLabel(code)} is already ${ACTION_LABELS[conflict]}.`
      this.paint()
      return
    }

    const next: Record<KeyAction, KeyBinding> = { ...this.bindings }
    next[action] = { ...next[action], code }
    this.bindings = next
    saveBindings(next)
    this.stopCapture()
    this.warning = ''
    this.paint()
  }
}

function eventIsModifier(code: string): boolean {
  return code.startsWith('Shift') || code.startsWith('Control') || code.startsWith('Alt') || code.startsWith('Meta')
}

export function optionsPanelDefinition(view: OptionsView): PanelDefinition {
  return {
    id: 'options',
    title: 'Options',
    defaultRect: { x: 40, y: 40, width: 420, height: 460 },
    minWidth: 320,
    minHeight: 320,
    render: (body) => view.attach(body),
  }
}
