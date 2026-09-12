import { login } from '../storage/auth'
import { navigate } from '../router'
import {
  authShell,
  bindNavigation,
  clearError,
  linkButton,
  showError,
  type Screen,
} from './screenUtils'

export class LoginScreen implements Screen {
  mount(container: HTMLElement): void {
    container.innerHTML = authShell({
      title: 'Return Traveler',
      subtitle: 'The forest remembers those who walked its paths before.',
      body: `
        <form class="auth-form" id="login-form" novalidate>
          <div class="form-error" hidden></div>
          <label class="field">
            <span>Username or Email</span>
            <input name="identifier" type="text" autocomplete="username" required />
          </label>
          <label class="field">
            <span>Password</span>
            <input name="password" type="password" autocomplete="current-password" required />
          </label>
          <button type="submit" class="btn btn-primary btn-block">Enter the Wood</button>
        </form>
      `,
      footer: `
        <p>New to these trails? ${linkButton('Create an account', 'register')}</p>
        <p>${linkButton('Back to landing', 'landing')}</p>
        <p>${linkButton('Attributions', 'attributions')}</p>
      `,
    })

    bindNavigation(container)

    const form = container.querySelector<HTMLFormElement>('#login-form')
    form?.addEventListener('submit', async (event) => {
      event.preventDefault()
      clearError(container)

      const data = new FormData(form)
      const identifier = String(data.get('identifier') ?? '')
      const password = String(data.get('password') ?? '')

      if (!identifier.trim() || !password) {
        showError(container, 'Please enter your credentials.')
        return
      }

      const result = await login(identifier, password)
      if (!result.ok) {
        showError(container, result.error)
        return
      }

      navigate('game')
    })
  }

  unmount(): void {}
}
