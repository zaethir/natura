import {
  ATTRIBUTIONS,
  PIXABAY_HOME,
  PIXABAY_LICENSE,
} from '../data/attributions'
import { escapeHtml } from '../router'
import { authShell, bindNavigation, linkButton, type Screen } from './screenUtils'

export class AttributionsScreen implements Screen {
  mount(container: HTMLElement): void {
    container.innerHTML = authShell({
      title: 'Attributions',
      subtitle: 'Sound effects used in Natura, credited to their Pixabay authors.',
      body: `
        <p class="credit-note">
          These clips are used under the
          <a href="${PIXABAY_LICENSE}" target="_blank" rel="noopener noreferrer">Pixabay Content License</a>.
          Thank you to the people who published them.
        </p>
        <ul class="credit-list">
          ${ATTRIBUTIONS.map((row) => creditRow(row)).join('')}
        </ul>
      `,
      footer: `
        <p>${linkButton('Back to landing', 'landing')}</p>
      `,
    })
    bindNavigation(container)
  }

  unmount(): void {}
}

function creditRow(row: (typeof ATTRIBUTIONS)[number]): string {
  return `
    <li class="credit-item">
      <p class="credit-use">${escapeHtml(row.usedFor)}</p>
      <p>
        <a href="${row.workUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.title)}</a>
        — Sound Effect by
        <a href="${row.authorUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.author)}</a>
        from
        <a href="${PIXABAY_HOME}" target="_blank" rel="noopener noreferrer">Pixabay</a>
      </p>
    </li>
  `
}
