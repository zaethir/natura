import {
  CODEX_TITLE,
  hasExilusCodex,
  PROLOGUE_PLATES,
} from '../data/lore/prologue'
import { listQuests } from '../data/quests/catalog'
import {
  currentStage,
  QUEST_TRACK_LABELS,
  QUEST_TRACKS,
  type QuestDef,
  type QuestProgress,
  type QuestTrack,
} from '../data/quests/types'
import { questStatusLine } from '../data/quests/progress'
import { escapeHtml } from '../router'
import type { Character } from '../storage/auth'
import type { PanelDefinition } from './PanelManager'

export class QuestLogView {
  private character: Character
  private body: HTMLElement | null = null
  private tab: QuestTrack = 'errand'
  private codexOpen = false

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
    const quests = listQuests().filter((quest) => quest.track === this.tab)
    const active = quests.filter((quest) => progress[quest.id] && !progress[quest.id].done)
    const idle = quests.filter((quest) => !progress[quest.id])
    const done = quests.filter((quest) => progress[quest.id]?.done)

    this.body.innerHTML = `
      <div class="quest-tabs">
        ${QUEST_TRACKS.map(
          (track) =>
            `<button type="button" class="panel-chip ${this.tab === track ? 'is-active' : ''}" data-quest-tab="${track}">${QUEST_TRACK_LABELS[track]}</button>`,
        ).join('')}
      </div>
      ${this.tab === 'main' ? this.codexBlock() : ''}
      ${
        quests.length
          ? `${section(active, progress)}${idle.map((quest) => idleRow(quest)).join('')}${done.length ? `<p class="panel-note">${done.length} complete.</p>` : ''}`
          : this.tab === 'main' && hasExilusCodex(this.character.flags)
            ? ''
            : `<p class="panel-note">None on this track.</p>`
      }
    `
    this.body.querySelectorAll<HTMLButtonElement>('[data-quest-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        this.tab = (button.dataset.questTab as QuestTrack) ?? 'errand'
        this.paint()
      })
    })
    this.body.querySelector('[data-codex-toggle]')?.addEventListener('click', () => {
      this.codexOpen = !this.codexOpen
      this.paint()
    })
  }

  private codexBlock(): string {
    if (!hasExilusCodex(this.character.flags)) return ''
    return `
      <div class="panel-row" data-codex-toggle>
        <span>
          <strong>${escapeHtml(CODEX_TITLE)}</strong>
          <span class="panel-note">Chronicle · ${this.codexOpen ? 'hide' : 'read again'}</span>
        </span>
      </div>
      ${
        this.codexOpen
          ? `<div class="panel-list">${PROLOGUE_PLATES.map(
              (plate) => `
                <div class="panel-row" style="cursor:default">
                  <span>
                    <strong>${escapeHtml(plate.roman)} · ${escapeHtml(plate.title)}</strong>
                    <span class="panel-note">${escapeHtml(plate.body)}</span>
                  </span>
                </div>
              `,
            ).join('')}</div>`
          : ''
      }
    `
  }
}

function section(quests: QuestDef[], progress: Record<string, QuestProgress>): string {
  if (!quests.length) return ''
  return `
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
  `
}

function idleRow(quest: QuestDef): string {
  return `<p class="panel-note">${escapeHtml(quest.title)} — not started. ${escapeHtml(quest.giver)}</p>`
}

export function questLogPanelDefinition(view: QuestLogView): PanelDefinition {
  return {
    id: 'quests',
    title: 'Quests',
    defaultRect: { x: 16, y: 220, width: 280, height: 240 },
    minWidth: 220,
    minHeight: 160,
    render: (body) => view.attach(body),
  }
}
