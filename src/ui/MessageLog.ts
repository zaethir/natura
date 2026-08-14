import type { LogKind } from '../game/log'
import { escapeHtml } from '../router'
import type { PanelDefinition } from './PanelManager'

const MAX_LINES = 80

export interface LogLine {
  kind: LogKind
  text: string
}

/**
 * Owns the log buffer. The panel is just a view of it — closing the window
 * does not throw the lines away, and a push still lands while it is closed.
 */
export class MessageLog {
  private lines: LogLine[] = []
  private list: HTMLOListElement | null = null

  attach(body: HTMLElement): void {
    body.classList.add('is-log')
    const list = document.createElement('ol')
    list.className = 'log-list'
    list.setAttribute('aria-live', 'polite')
    list.setAttribute('aria-relevant', 'additions')
    this.list = list
    body.replaceChildren(list)
    for (const line of this.lines) this.appendRow(line)
    this.scrollToEnd()
  }

  push(kind: LogKind, text: string): void {
    const trimmed = text.trim()
    if (!trimmed) return

    const line: LogLine = { kind, text: trimmed }
    this.lines.push(line)
    if (this.lines.length > MAX_LINES) this.lines.shift()

    if (!this.list) return
    if (this.list.childElementCount >= MAX_LINES) {
      this.list.firstElementChild?.remove()
    }
    this.appendRow(line)
    this.scrollToEnd()
  }

  private appendRow(line: LogLine): void {
    if (!this.list) return
    const row = document.createElement('li')
    row.className = `log-line is-${line.kind}`
    row.innerHTML = escapeHtml(line.text)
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
    defaultRect: { x: 16, y: 448, width: 420, height: 176 },
    minWidth: 240,
    minHeight: 96,
    render: (body) => log.attach(body),
  }
}
