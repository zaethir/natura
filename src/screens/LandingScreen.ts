import { authShell, bindNavigation, linkButton, type Screen } from './screenUtils'

export class LandingScreen implements Screen {
  mount(container: HTMLElement): void {
    container.innerHTML = authShell({
      title: 'Whispers of the Greenwood',
      subtitle: 'A woodland grinding adventure — walk the moss-roads, hunt rare beasts, fill your collector’s book.',
      body: `
        <div class="landing-hero">
          <div class="landing-emblem" aria-hidden="true">🌿</div>
          <p class="landing-copy">
            Turn-based combat, ticking wilderness, and treasures hidden beneath ancient bark.
            Begin your journey beneath the canopy.
          </p>
        </div>
        <div class="button-row landing-actions">
          <button type="button" class="btn btn-primary" data-nav="register">Begin Journey</button>
          <button type="button" class="btn btn-secondary" data-nav="login">Return Traveler</button>
        </div>
      `,
      footer: `
        <p class="muted">Early woodland prototype · saves locally in your browser</p>
        <p>${linkButton('Attributions', 'attributions')}</p>
      `,
    })

    bindNavigation(container)
  }

  unmount(): void {}
}
