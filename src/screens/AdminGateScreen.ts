import { ADMIN_USERNAME } from '../config/admin'
import { navigate } from '../router'
import { grantAdminSession, isAdminUser, isDevEnvironment } from '../storage/admin'
import { login } from '../storage/auth'
import { authShell, bindNavigation, clearError, linkButton, showError, type Screen } from './screenUtils'

export class AdminGateScreen implements Screen {
  mount(container: HTMLElement): void {
    if (isAdminUser() && isDevEnvironment()) {
      grantAdminSession()
      navigate('admin-map-editor')
      return
    }

    const devOnlyNotice = isDevEnvironment()
      ? ''
      : `<div class="form-error">The map editor is only available while running the local dev server.</div>`

    container.innerHTML = authShell({
      title: 'Cartographer Access',
      subtitle: 'The map editor writes directly to project files and is restricted to the admin account.',
      body: `
        <form class="auth-form" id="admin-form" novalidate>
          <div class="form-error" hidden></div>
          ${devOnlyNotice}
          <label class="field">
            <span>Username</span>
            <input name="username" type="text" autocomplete="username" value="${ADMIN_USERNAME}" required />
          </label>
          <label class="field">
            <span>Password</span>
            <input name="password" type="password" autocomplete="current-password" required />
          </label>
          <button type="submit" class="btn btn-primary btn-block" ${isDevEnvironment() ? '' : 'disabled'}>
            Open Map Editor
          </button>
        </form>
      `,
      footer: `
        <p>${linkButton('Back to game', 'game')}</p>
        <p>${linkButton('Back to landing', 'landing')}</p>
      `,
    })

    bindNavigation(container)

    container.querySelector<HTMLFormElement>('#admin-form')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      clearError(container)

      const data = new FormData(event.currentTarget as HTMLFormElement)
      const username = String(data.get('username') ?? '')
      const password = String(data.get('password') ?? '')

      if (username.trim().toLowerCase() !== ADMIN_USERNAME) {
        showError(container, 'Only the admin account may open the map editor.')
        return
      }

      const result = await login(username, password)
      if (!result.ok) {
        showError(container, result.error)
        return
      }

      grantAdminSession()
      navigate('admin-map-editor')
    })
  }

  unmount(): void {}
}
