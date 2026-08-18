import { listQuests } from '../data/quests/catalog'
import { currentStage, type QuestDef, type QuestProgress } from '../data/quests/types'
import { questStatusLine } from '../data/quests/progress'
import { escapeHtml } from '../router'
import type { Character } from '../storage/auth'
import type { PanelDefinition } from './PanelManager'

export class QuestLogView {
  private character: Character
  private body: HTMLElement | null = null

  constructor(character: Character) {
    this.character = character
  }

  attach(body: HTMLElement): void {
    this.body = body
    this.paint()
  }

  setCharacter(character: Character): void {
    this.character = character
    this.paint()
  }

  private paint(): void {
    if (!this.body) return
    const progress = this.character.quests ?? {}
    const quests = listQuests()
    const active = quests.filter((quest) => progress[quest.id] && !progress[quest.id].done)
    const done = quests.filter((quest) => progress[quest.id]?.done)
    const idle = quests.filter((quest) => !progress[quest.id])

    this.body.innerHTML = `
      ${section('Active', active, progress)}
      ${section('Complete', done, progress)}
      ${idle.length ? `<p class="panel-note">${idle.length} unstarted in the catalog.</p>` : ''}
    `
  }
}

function section(title: string, quests: QuestDef[], progress: Record<string, QuestProgress>): string {
  if (!quests.length) {
    return `<section class="panel-section"><h3 class="panel-kicker">${escapeHtml(title)}</h3><p class="panel-note">None.</p></section>`
  }
  return `
    <section class="panel-section">
      <h3 class="panel-kicker">${escapeHtml(title)}</h3>
      <div class="panel-list">
        ${quests
          .map((quest) => {
            const state = progress[quest.id]
            const stage = currentStage(quest, state)
            return `
              <div class="panel-row" style="cursor:default">
                <span>
                  <strong>${escapeHtml(quest.title)}</strong>
                  <span class="panel-note">${escapeHtml(stage?.logText || quest.summary || quest.giver)}</span>
                </span>
                <span class="panel-row-trail">${escapeHtml(questStatusLine(quest, state))}</span>
              </div>
            `
          })
          .join('')}
      </div>
    </section>
  `
}

export function questLogPanelDefinition(view: QuestLogView): PanelDefinition {
  return {
    id: 'quests',
    title: 'Quests',
    defaultRect: { x: 16, y: 220, width: 280, height: 220 },
    minWidth: 220,
    minHeight: 140,
    render: (body) => view.attach(body),
  }
}
