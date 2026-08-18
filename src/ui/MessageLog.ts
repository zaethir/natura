import type { FightRecap, LogKind } from '../game/log'
import { escapeHtml } from '../router'
import type { PanelDefinition } from './PanelManager'

const MAX_LINES = 80
const KINDS: Array<LogKind | 'all'> = ['all', 'combat', 'loot', 'travel', 'examine', 'system']

export interface LogLine {
  kind: LogKind
  text: string
}

export class MessageLog {
  private lines: LogLine[] = []
  private filter: LogKind | 'all' = 'all'
  private fight: FightRecap | null = null
  private body: HTMLElement | null = null
  private list: HTMLOListElement | null = null
  private fightEl: HTMLElement | null = null

  attach(body: HTMLElement): void {
    body.classList.add('is-log')
    body.innerHTML = `
      <div class="log-fight" data-log-fight hidden></div>
      <div class="log-filters" data-log-filters></div>
      <ol class="log-list" data-log-list aria-live="polite" aria-relevant="additions"></ol>
    `
    this.body = body
    this.list = body.querySelector('[data-log-list]')
    this.fightEl = body.querySelector('[data-log-fight]')
    this.paintFilters()
    this.paintFight()
    this.paintLines()
    this.scrollToEnd()
  }

  push(kind: LogKind, text: string): void {
    const trimmed = text.trim()
    if (!trimmed) return
    this.lines.push({ kind, text: trimmed })
    if (this.lines.length > MAX_LINES) this.lines.shift()
    this.paintLines()
    this.scrollToEnd()
  }

  setFightRecap(recap: FightRecap): void {
    this.fight = recap
    this.paintFight()
  }

  private paintFilters(): void {
    const host = this.body?.querySelector('[data-log-filters]')
    if (!host) return
    host.innerHTML = KINDS.map(
      (kind) =>
        `<button type="button" class="panel-chip ${this.filter === kind ? 'is-active' : ''}" data-log-filter="${kind}">${kind}</button>`,
    ).join('')
    host.querySelectorAll<HTMLButtonElement>('[data-log-filter]').forEach((button) => {
      button.addEventListener('click', () => {
        this.filter = (button.dataset.logFilter as LogKind | 'all') ?? 'all'
        this.paintFilters()
        this.paintLines()
      })
    })
  }

  private paintFight(): void {
    const el = this.fightEl
    if (!el) return
    if (!this.fight) {
      el.hidden = true
      return
    }
    el.hidden = false
    el.innerHTML = `
      <h3 class="panel-kicker">Last fight</h3>
      <div class="log-fight-name">${escapeHtml(this.fight.foe)}</div>
      <p class="panel-note">${escapeHtml(this.fight.line)}</p>
    `
  }

  private paintLines(): void {
    if (!this.list) return
    const visible =
      this.filter === 'all' ? this.lines : this.lines.filter((line) => line.kind === this.filter)
    this.list.replaceChildren()
    for (const line of visible.slice(-MAX_LINES)) this.appendRow(line)
  }

  private appendRow(line: LogLine): void {
    if (!this.list) return
    const row = document.createElement('li')
    row.className = `log-line is-${line.kind}`
    row.innerHTML = `<span class="log-kind">${escapeHtml(line.kind)}</span><span>${escapeHtml(line.text)}</span>`
    this.list.append(row)
  }

  private scrollToEnd(): void {
    const list = this.list
    if (!list) return
    list.scrollTop = list.scrollHeight
  }
}

export function logPanelDefinition(log: MessageLog): PanelDefinition {
  return {
    id: 'log',
    title: 'Log',
    defaultRect: { x: 16, y: 448, width: 420, height: 220 },
    minWidth: 240,
    minHeight: 140,
    render: (body) => log.attach(body),
  }
}
