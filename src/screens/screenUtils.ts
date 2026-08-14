import { navigate } from '../router'

export interface Screen {
  mount(container: HTMLElement): void | Promise<void>
  unmount(): void
}

export function authShell(options: {
  title: string
  subtitle?: string
  body: string
  footer?: string
}): string {
  return `
    <div class="auth-page">
      <div class="auth-bg" aria-hidden="true"></div>
      <div class="auth-frame">
        <header class="auth-header">
          <p class="auth-kicker">RPG Natura</p>
          <h1>${options.title}</h1>
          ${options.subtitle ? `<p class="auth-subtitle">${options.subtitle}</p>` : ''}
        </header>
        <div class="auth-body">
          ${options.body}
        </div>
        ${options.footer ? `<footer class="auth-footer">${options.footer}</footer>` : ''}
      </div>
    </div>
  `
}

export function linkButton(label: string, route: Parameters<typeof navigate>[0]): string {
  return `<button type="button" class="link-button" data-nav="${route}">${label}</button>`
}

export function bindNavigation(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const route = el.dataset.nav as Parameters<typeof navigate>[0]
      navigate(route)
    })
  })
}

export function showError(root: HTMLElement, message: string): void {
  const el = root.querySelector<HTMLElement>('.form-error')
  if (!el) return
  el.textContent = message
  el.hidden = false
}

export function clearError(root: HTMLElement): void {
  const el = root.querySelector<HTMLElement>('.form-error')
  if (!el) return
  el.textContent = ''
  el.hidden = true
}
