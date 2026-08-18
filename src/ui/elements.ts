/** Shared panel content elements. See the panel style guide for the choices. */

/** Notches in a segmented resource bar. Twelve reads as countable, not smooth. */
const RESOURCE_NOTCHES = 12

export function panelDivider(): HTMLElement {
  const divider = document.createElement('div')
  divider.className = 'panel-divider'
  return divider
}

export function panelNote(text: string): HTMLElement {
  const note = document.createElement('p')
  note.className = 'panel-note'
  note.textContent = text
  return note
}

export function panelSection(children: HTMLElement[]): HTMLElement {
  const section = document.createElement('div')
  section.className = 'panel-section'
  section.append(...children)
  return section
}

export function panelIdentity(options: {
  glyph: string
  name: string
  meta: string
}): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'panel-identity'

  const portrait = document.createElement('div')
  portrait.className = 'panel-portrait'
  portrait.textContent = options.glyph

  const text = document.createElement('div')

  const name = document.createElement('div')
  name.className = 'panel-identity-name'
  name.textContent = options.name

  const meta = document.createElement('div')
  meta.className = 'panel-identity-meta'
  meta.textContent = options.meta

  text.append(name, meta)
  wrap.append(portrait, text)
  return wrap
}

/**
 * Micro meter: the number carries precision, the fill carries the shape of the
 * build. Filled against the level's soft cap rather than a fixed ceiling, so
 * the bar means something from level 1.
 */
export function statMeter(label: string, value: number, cap: number): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'stat-meter'

  const labelRow = document.createElement('div')
  labelRow.className = 'stat-meter-label'

  const name = document.createElement('span')
  name.textContent = label

  const amount = document.createElement('span')
  amount.className = 'stat-meter-value'
  amount.textContent = String(value)

  labelRow.append(name, amount)

  const track = document.createElement('div')
  track.className = 'stat-meter-track'

  const fill = document.createElement('div')
  fill.className = 'stat-meter-fill'
  // Clamped so a stat past the cap reads as full rather than overflowing.
  fill.style.width = `${Math.min(100, cap > 0 ? (value / cap) * 100 : 0)}%`

  track.append(fill)
  wrap.append(labelRow, track)
  return wrap
}

export function spriteWell(): HTMLElement {
  const well = document.createElement('div')
  well.className = 'sprite-well'
  well.setAttribute('aria-hidden', 'true')
  well.innerHTML = '<span class="sprite-well-head"></span><span class="sprite-well-body"></span>'
  return well
}

export function resourceBar(options: {
  kind: 'hp' | 'sp' | 'xp'
  label: string
  current: number
  max: number
  compact?: boolean
}): HTMLElement {
  const { kind, label, current, max, compact } = options
  const notches = compact ? 8 : RESOURCE_NOTCHES

  const wrap = document.createElement('div')
  wrap.className = `res-bar is-${kind}${compact ? ' is-compact' : ''}`

  const labelRow = document.createElement('div')
  labelRow.className = 'res-bar-label'

  const name = document.createElement('span')
  name.textContent = label

  const amount = document.createElement('span')
  amount.className = 'res-bar-value'
  amount.textContent = `${current}/${max}`

  labelRow.append(name, amount)

  const track = document.createElement('div')
  track.className = 'res-bar-track'

  const filled = max > 0 ? Math.round((current / max) * notches) : 0
  for (let i = 0; i < notches; i++) {
    const notch = document.createElement('span')
    notch.className = 'res-bar-notch'
    if (i < filled) notch.classList.add('is-filled')
    track.append(notch)
  }

  wrap.append(labelRow, track)
  return wrap
}
