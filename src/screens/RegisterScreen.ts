import { registerAccount } from '../storage/auth'
import { navigate } from '../router'
import {
  authShell,
  bindNavigation,
  clearError,
  linkButton,
  showError,
  type Screen,
} from './screenUtils'

export class RegisterScreen implements Screen {
  mount(container: HTMLElement): void {
    container.innerHTML = authShell({
      title: 'Register',
      subtitle: 'Carve your name into the traveler’s ledger.',
      body: `
        <form class="auth-form" id="register-form" novalidate>
          <div class="form-error" hidden></div>
          <label class="field">
            <span>Username</span>
            <input name="username" type="text" autocomplete="username" minlength="3" maxlength="20" required />
          </label>
          <label class="field">
            <span>Email</span>
            <input name="email" type="email" autocomplete="email" required />
          </label>
          <label class="field">
            <span>Password</span>
            <input name="password" type="password" autocomplete="new-password" minlength="6" required />
          </label>
          <label class="field">
            <span>Confirm Password</span>
            <input name="confirmPassword" type="password" autocomplete="new-password" minlength="6" required />
          </label>
          <button type="submit" class="btn btn-primary btn-block">Continue to Character</button>
        </form>
      `,
      footer: `
        <p>Already registered? ${linkButton('Sign in', 'login')}</p>
        <p>${linkButton('Back to landing', 'landing')}</p>
        <p>${linkButton('Attributions', 'attributions')}</p>
      `,
    })

    bindNavigation(container)

    const form = container.querySelector<HTMLFormElement>('#register-form')
    form?.addEventListener('submit', async (event) => {
      event.preventDefault()
      clearError(container)

      const data = new FormData(form)
      const username = String(data.get('username') ?? '').trim()
      const email = String(data.get('email') ?? '').trim()
      const password = String(data.get('password') ?? '')
      const confirmPassword = String(data.get('confirmPassword') ?? '')

      if (username.length < 3) {
        showError(container, 'Username must be at least 3 characters.')
        return
      }
      if (password.length < 6) {
        showError(container, 'Password must be at least 6 characters.')
        return
      }
      if (password !== confirmPassword) {
        showError(container, 'Passwords do not match.')
        return
      }

      const result = await registerAccount(username, email, password)
      if (!result.ok) {
        showError(container, result.error)
        return
      }

      navigate('character-create')
    })
  }

  unmount(): void {}
}
