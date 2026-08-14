import { itemFromTemplate, ITEM_TEMPLATES, type ItemTemplateId } from '../data/items/schema'
import type { ItemDef } from '../data/items/types'
import { escapeHtml } from '../router'
import { saveItem } from './editorApi'
import { bindItemForm, readItemForm, renderItemFields } from './itemForm'

/**
 * Compact create flow used from the loot search. Saves one JSON file, then
 * returns the new item so the loot row can select it without leaving the chest.
 */
export function openCreateItemModal(): Promise<ItemDef | null> {
  let draft = itemFromTemplate('blank')

  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.innerHTML = `
      <div class="modal-card is-wide" role="dialog" aria-modal="true">
        <h3>New item</h3>
        <p class="muted">Saves as its own JSON file. The rest of the catalog is left alone.</p>
        <form class="modal-form" data-item-form>
          <div class="item-template-row">
            ${ITEM_TEMPLATES.map(
              (template) =>
                `<button type="button" class="btn btn-secondary btn-small" data-template="${template.id}" title="${escapeHtml(template.hint)}">${escapeHtml(template.label)}</button>`,
            ).join('')}
          </div>
          <div data-item-fields></div>
          <p class="form-error" data-item-error hidden></p>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">Create</button>
          </div>
        </form>
      </div>
    `

    const close = (result: ItemDef | null) => {
      document.removeEventListener('keydown', onKeyDown)
      overlay.remove()
      resolve(result)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(null)
    }

    const setError = (message: string) => {
      const el = overlay.querySelector<HTMLElement>('[data-item-error]')
      if (!el) return
      el.textContent = message
      el.hidden = !message
    }

    const paintFields = () => {
      const host = overlay.querySelector<HTMLElement>('[data-item-fields]')
      const form = overlay.querySelector<HTMLFormElement>('[data-item-form]')
      if (!host || !form) return
      host.innerHTML = renderItemFields(draft, { lockId: false })
      bindItemForm(form, { lockId: false })
    }

    overlay.querySelector('[data-modal-cancel]')?.addEventListener('click', () => close(null))
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) close(null)
    })

    overlay.querySelectorAll<HTMLButtonElement>('[data-template]').forEach((button) => {
      button.addEventListener('click', () => {
        const kind = (button.dataset.template ?? 'blank') as ItemTemplateId
        const form = overlay.querySelector<HTMLFormElement>('[data-item-form]')
        const current = form ? safeRead(form) : null
        draft = {
          ...itemFromTemplate(kind),
          id: current?.id ?? '',
          name: current?.name ?? '',
          description: current?.description ?? '',
        }
        if (kind !== 'blank' && !draft.glyph) draft.glyph = itemFromTemplate(kind).glyph
        paintFields()
      })
    })

    overlay.querySelector('form')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      setError('')
      try {
        const item = readItemForm(event.currentTarget as HTMLFormElement)
        const saved = await saveItem(item)
        close(saved)
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Could not create the item.')
      }
    })

    document.addEventListener('keydown', onKeyDown)
    document.body.appendChild(overlay)
    paintFields()
    overlay.querySelector<HTMLInputElement>('input[name="name"]')?.focus()
  })
}

function safeRead(form: HTMLFormElement): ItemDef | null {
  try {
    return readItemForm(form)
  } catch {
    return null
  }
}
