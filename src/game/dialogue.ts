import { escapeHtml } from '../router'

export interface DialogueOptions {
  title?: string
  /** Line under the title, e.g. Registrar. */
  subtitle?: string
  /** Glyph in the talk portrait well. */
  portrait?: string
  /** Blank lines split the body into paragraphs. */
  text: string
  /** Defaults to a single dismiss button. */
  choices?: string[]
  /** Prefer the map host so the box sits over the world, not the page. */
  host?: HTMLElement
  /** Shown in red under the body. Use for irreversible actions. */
  warning?: string
  /** Choice index styled as a dangerous confirm. */
  dangerIndex?: number
}

const DEFAULT_CHOICES = ['Close']

function renderBody(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

/**
 * Blocking message panel with optional choices. Resolves with the index of the
 * chosen button, or -1 when dismissed with Escape.
 */
export function openDialogue(options: DialogueOptions): Promise<number> {
  return new Promise((resolve) => {
    const choices = options.choices?.length ? options.choices : DEFAULT_CHOICES

    const overlay = document.createElement('div')
    overlay.className = 'dialogue-overlay'
    overlay.innerHTML = `
      <div class="dialogue-panel" role="dialog" aria-modal="true">
        ${
          options.portrait || options.title || options.subtitle
            ? `<div class="dialogue-head">
          ${
            options.portrait
              ? `<div class="dialogue-portrait">
                  <span class="dialogue-portrait-glyph">${escapeHtml(options.portrait)}</span>
                </div>`
              : ''
          }
          ${
            options.title || options.subtitle
              ? `<div class="dialogue-heading">
                  ${options.title ? `<h2 class="dialogue-title">${escapeHtml(options.title)}</h2>` : ''}
                  ${options.subtitle ? `<p class="dialogue-subtitle">${escapeHtml(options.subtitle)}</p>` : ''}
                </div>`
              : ''
          }
        </div>`
            : ''
        }
        <div class="dialogue-body">${renderBody(options.text)}</div>
        ${options.warning ? `<p class="dialogue-warning">${escapeHtml(options.warning)}</p>` : ''}
        <div class="dialogue-choices">
          ${choices
            .map((label, index) => {
              const kind =
                index === options.dangerIndex
                  ? 'btn-danger'
                  : index === 0
                    ? 'btn-primary'
                    : 'btn-secondary'
              return `<button type="button" class="btn ${kind} dialogue-choice" data-choice="${index}">
                  ${escapeHtml(label)}
                </button>`
            })
            .join('')}
        </div>
      </div>
    `

    const close = (index: number) => {
      document.removeEventListener('keydown', onKeyDown, true)
      overlay.remove()
      resolve(index)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      // Captured so movement keys never leak through to the world while open.
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        close(-1)
        return
      }
      const digit = Number(event.key)
      if (digit >= 1 && digit <= choices.length) {
        event.preventDefault()
        close(digit - 1)
      }
    }

    overlay.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-choice]')
      if (button) close(Number(button.dataset.choice))
    })

    document.addEventListener('keydown', onKeyDown, true)
    const host = options.host ?? document.querySelector<HTMLElement>('.game-main') ?? document.body
    host.appendChild(overlay)
    overlay.querySelector<HTMLButtonElement>('.dialogue-choice')?.focus()
  })
}
