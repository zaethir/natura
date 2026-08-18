import { CLASS_LIST, CLASSES, type ClassId } from '../data/classes'
import { FLAG_PROLOGUE_PENDING } from '../data/lore/prologue'
import {
  CORE_STATS,
  RESOURCE_STATS,
  STAT_DESCRIPTIONS,
  STAT_LABELS,
} from '../data/stats'
import { escapeHtml, navigate } from '../router'
import { finalizeRegistration, getPendingRegistration } from '../storage/auth'
import {
  authShell,
  bindNavigation,
  clearError,
  linkButton,
  showError,
  type Screen,
} from './screenUtils'

function renderClassCard(classId: ClassId, selected: ClassId): string {
  const gameClass = CLASSES[classId]
  return `
    <button
      type="button"
      class="class-card ${selected === classId ? 'is-selected' : ''}"
      data-class="${classId}"
      aria-pressed="${selected === classId}"
    >
      <span class="class-card-type">${gameClass.damageType}</span>
      <h3>${gameClass.name}</h3>
      <p class="class-card-tagline">${gameClass.tagline}</p>
      <p class="class-card-playstyle">${gameClass.playstyle}</p>
    </button>
  `
}

function renderStatGrid(classId: ClassId): string {
  const stats = CLASSES[classId].baseStats
  const allStats = [...CORE_STATS, ...RESOURCE_STATS]

  return `
    <div class="stat-grid">
      ${allStats
        .map(
          (id) => `
        <div class="stat-cell" title="${STAT_DESCRIPTIONS[id]}">
          <span class="stat-label">${STAT_LABELS[id]}</span>
          <span class="stat-value">${stats[id]}</span>
        </div>
      `,
        )
        .join('')}
    </div>
  `
}

function renderClassDetails(classId: ClassId): string {
  const gameClass = CLASSES[classId]

  return `
    <section class="class-details">
      <div class="class-details-header">
        <h3>${gameClass.name}</h3>
        <span class="pill">${gameClass.damageType} type</span>
      </div>
      <p class="class-details-playstyle">${gameClass.playstyle}</p>

      <h4>Starting Stats</h4>
      ${renderStatGrid(classId)}

      <h4>Class Advantages</h4>
      <ul class="advantage-list">
        ${gameClass.advantages.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
      </ul>

      <h4>Starting Skills</h4>
      <ul class="skill-list">
        ${gameClass.skills
          .map(
            (skill) => `
          <li>
            <strong>${escapeHtml(skill.name)}</strong>
            <span>${escapeHtml(skill.description)}</span>
          </li>
        `,
          )
          .join('')}
      </ul>
    </section>
  `
}

export class CharacterCreationScreen implements Screen {
  private selectedClass: ClassId = 'peddler'

  mount(container: HTMLElement): void {
    const pending = getPendingRegistration()
    if (!pending) {
      navigate('register')
      return
    }

    this.render(container, pending.username)
    bindNavigation(container)
  }

  private render(container: HTMLElement, username: string): void {
    container.innerHTML = authShell({
      title: 'Create Your Character',
      subtitle: `Welcome, ${escapeHtml(username)}. Choose the path you will walk beneath the canopy.`,
      body: `
        <form class="auth-form character-form" id="character-form" novalidate>
          <div class="form-error" hidden></div>

          <label class="field">
            <span>Character Name</span>
            <input
              name="characterName"
              type="text"
              maxlength="16"
              placeholder="e.g. Mosswick"
              required
            />
          </label>

          <div class="class-picker">
            <p class="section-label">Choose a Class</p>
            <div class="class-card-grid">
              ${CLASS_LIST.map((gameClass) => renderClassCard(gameClass.id, this.selectedClass)).join('')}
            </div>
          </div>

          <div id="class-details-panel">
            ${renderClassDetails(this.selectedClass)}
          </div>

          <button type="submit" class="btn btn-primary btn-block">Enter the Greenwood</button>
        </form>
      `,
      footer: `
        <p>${linkButton('Back to registration', 'register')}</p>
      `,
    })

    container.querySelectorAll<HTMLButtonElement>('[data-class]').forEach((button) => {
      button.addEventListener('click', () => {
        this.selectedClass = button.dataset.class as ClassId
        this.render(container, username)
        bindNavigation(container)
      })
    })

    const form = container.querySelector<HTMLFormElement>('#character-form')
    form?.addEventListener('submit', async (event) => {
      event.preventDefault()
      clearError(container)

      const data = new FormData(form)
      const characterName = String(data.get('characterName') ?? '').trim()

      if (characterName.length < 2) {
        showError(container, 'Character name must be at least 2 characters.')
        return
      }

      const gameClass = CLASSES[this.selectedClass]
      const result = await finalizeRegistration({
        name: characterName,
        classId: this.selectedClass,
        level: 1,
        stats: { ...gameClass.baseStats },
        inventory: [],
        flags: { [FLAG_PROLOGUE_PENDING]: true },
      })

      if (!result.ok) {
        showError(container, result.error)
        return
      }

      navigate('prologue')
    })
  }

  unmount(): void {}
}
