import { escapeHtml } from '../router'

export interface ModalField {
  name: string
  label: string
  type?: 'text' | 'number' | 'select' | 'textarea'
  value?: string
  options?: { value: string; label: string }[]
  hint?: string
  min?: number
  max?: number
  rows?: number
}

export interface ModalOptions {
  title: string
  description?: string
  fields: ModalField[]
  submitLabel?: string
}

function renderField(field: ModalField): string {
  const value = escapeHtml(field.value ?? '')

  if (field.type === 'select') {
    const options = (field.options ?? [])
      .map(
        (option) =>
          `<option value="${escapeHtml(option.value)}" ${option.value === field.value ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
      )
      .join('')
    return `
      <label class="field">
        <span>${escapeHtml(field.label)}</span>
        <select name="${field.name}">${options}</select>
        ${field.hint ? `<small class="muted">${escapeHtml(field.hint)}</small>` : ''}
      </label>
    `
  }

  if (field.type === 'textarea') {
    return `
      <label class="field">
        <span>${escapeHtml(field.label)}</span>
        <textarea name="${field.name}" rows="${field.rows ?? 4}">${value}</textarea>
        ${field.hint ? `<small class="muted">${escapeHtml(field.hint)}</small>` : ''}
      </label>
    `
  }

  const bounds = [
    field.min === undefined ? '' : `min="${field.min}"`,
    field.max === undefined ? '' : `max="${field.max}"`,
  ].join(' ')

  return `
    <label class="field">
      <span>${escapeHtml(field.label)}</span>
      <input name="${field.name}" type="${field.type ?? 'text'}" value="${value}" ${bounds} />
      ${field.hint ? `<small class="muted">${escapeHtml(field.hint)}</small>` : ''}
    </label>
  `
}

/** Replaces prompt() chains with a single cancellable form. Resolves null on cancel. */
export function openFormModal(options: ModalOptions): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <h3>${escapeHtml(options.title)}</h3>
        ${options.description ? `<p class="muted">${escapeHtml(options.description)}</p>` : ''}
        <form class="modal-form">
          ${options.fields.map(renderField).join('')}
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(options.submitLabel ?? 'Confirm')}</button>
          </div>
        </form>
      </div>
    `

    const close = (result: Record<string, string> | null) => {
      document.removeEventListener('keydown', onKeyDown)
      overlay.remove()
      resolve(result)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(null)
    }

    overlay.querySelector('[data-modal-cancel]')?.addEventListener('click', () => close(null))
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) close(null)
    })

    overlay.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget as HTMLFormElement)
      const result: Record<string, string> = {}
      data.forEach((value, key) => {
        result[key] = String(value)
      })
      close(result)
    })

    document.addEventListener('keydown', onKeyDown)
    document.body.appendChild(overlay)
    overlay.querySelector<HTMLInputElement>('input, select, textarea')?.focus()
  })
}

export function openConfirmModal(title: string, description: string): Promise<boolean> {
  return openFormModal({ title, description, fields: [], submitLabel: 'Continue' }).then(
    (result) => result !== null,
  )
}
