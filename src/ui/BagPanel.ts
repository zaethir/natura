import { getItem } from '../data/items/catalog'
import {
  bagCapacity,
  DEFAULT_BAG_CAPACITY,
  movePileToFront,
  removeQty,
  SATCHEL_TOKEN,
  tidySatchel,
  updatePilePose,
} from '../data/items/inventory'
import { RARITY_LABELS, EQUIP_SLOT_LABELS, type InventoryEntry, type ItemDef } from '../data/items/types'
import { canConsume, describeUse, itemRestore } from '../data/items/use'
import { STAT_LABELS } from '../data/stats'
import type { LogWriter } from '../game/log'
import { escapeHtml } from '../router'
import { purseCoinsHtml } from './coins'
import type { PanelDefinition } from './PanelManager'

type BagFilter = 'all' | 'gear' | 'mats' | 'quest'

const FILTERS: BagFilter[] = ['all', 'gear', 'mats', 'quest']

const FILTER_LABELS: Record<BagFilter, string> = {
  all: 'All',
  gear: 'Gear',
  mats: 'Mats',
  quest: 'Quest',
}

export class BagView {
  private entries: InventoryEntry[] = []
  private capacity = DEFAULT_BAG_CAPACITY
  private canvas: HTMLElement | null = null
  private countEl: HTMLElement | null = null
  private purseEl: HTMLElement | null = null
  private actionsEl: HTMLElement | null = null
  private tooltip: HTMLElement | null = null
  private copper = 0
  private arclight = 0
  private filter: BagFilter = 'all'
  private selected: string | null = null
  private drag: {
    uid: string
    pointerId: number
    offsetX: number
    offsetY: number
    startX: number
    startY: number
    moved: boolean
  } | null = null
  private lastTap: { uid: string; at: number } | null = null
  private readonly onChange: (inventory: InventoryEntry[]) => void
  private readonly onLog: LogWriter
  private readonly onEquip: (uid: string) => void
  private readonly onDrop: (uid: string) => void
  private readonly onUse: ((uid: string, item: ItemDef) => InventoryEntry[] | null) | null

  constructor(options: {
    onChange: (inventory: InventoryEntry[]) => void
    onLog: LogWriter
    onEquip: (uid: string) => void
    onDrop: (uid: string) => void
    onUse?: (uid: string, item: ItemDef) => InventoryEntry[] | null
  }) {
    this.onChange = options.onChange
    this.onLog = options.onLog
    this.onEquip = options.onEquip
    this.onDrop = options.onDrop
    this.onUse = options.onUse ?? null
  }

  attach(body: HTMLElement): void {
    body.classList.add('is-bag')
    body.innerHTML = `
      <div class="satchel-tabs" data-satchel-tabs></div>
      <div class="satchel-canvas" data-satchel></div>
      <div class="satchel-actions" data-satchel-actions hidden></div>
      <footer class="satchel-footer">
        <div class="satchel-purse" data-satchel-purse></div>
        <span class="satchel-count" data-satchel-count></span>
        <button type="button" class="btn btn-secondary btn-small" data-satchel-tidy>Tidy</button>
      </footer>
    `
    this.canvas = body.querySelector('[data-satchel]')
    this.countEl = body.querySelector('[data-satchel-count]')
    this.purseEl = body.querySelector('[data-satchel-purse]')
    this.actionsEl = body.querySelector('[data-satchel-actions]')
    body.querySelector('[data-satchel-tidy]')?.addEventListener('click', () => this.tidy())
    this.paintTabs(body.querySelector('[data-satchel-tabs]'))
    this.ensureTooltip()
    this.paint()
  }

  setState(entries: InventoryEntry[], capacity = DEFAULT_BAG_CAPACITY): void {
    this.entries = entries.map((entry) => ({ ...entry }))
    this.capacity = bagCapacity(capacity)
    if (this.selected && !this.entries.some((entry) => entry.uid === this.selected)) this.selected = null
    this.paint()
  }

  setPurse(copper: number, arclight = 0): void {
    this.copper = Math.max(0, Math.floor(copper))
    this.arclight = Math.max(0, Math.floor(arclight))
    this.paintPurse()
  }

  destroy(): void {
    this.hideTooltip()
    this.tooltip?.remove()
    this.tooltip = null
    this.canvas = null
    this.countEl = null
    this.purseEl = null
    this.actionsEl = null
    this.drag = null
    this.lastTap = null
  }

  private paintTabs(host: HTMLElement | null): void {
    if (!host) return
    host.innerHTML = FILTERS.map(
      (tab) =>
        `<button type="button" class="panel-chip ${this.filter === tab ? 'is-active' : ''}" data-bag-filter="${tab}">${FILTER_LABELS[tab]}</button>`,
    ).join('')
    host.querySelectorAll<HTMLButtonElement>('[data-bag-filter]').forEach((button) => {
      button.addEventListener('click', () => {
        this.filter = (button.dataset.bagFilter as BagFilter) ?? 'all'
        this.paintTabs(host)
        this.paint()
      })
    })
  }

  private commit(next: InventoryEntry[]): void {
    this.entries = next
    this.onChange(next)
    this.paint()
  }

  private tidy(): void {
    const canvas = this.canvas
    if (!canvas) return
    const next = tidySatchel(this.entries, canvas.clientWidth, canvas.clientHeight)
    this.commit(next)
  }

  private matchesFilter(item: ItemDef): boolean {
    if (this.filter === 'all') return true
    if (this.filter === 'gear') return Boolean(item.slot)
    if (this.filter === 'mats') return Boolean(item.material)
    return Boolean(item.quest || item.key)
  }

  private paint(): void {
    const canvas = this.canvas
    if (!canvas) return

    if (this.countEl) {
      this.countEl.textContent = `${this.entries.length} / ${this.capacity}`
      this.countEl.classList.toggle('is-full', this.entries.length >= this.capacity)
    }
    this.paintPurse()
    this.paintActions()

    canvas.replaceChildren()
    this.entries.forEach((entry, index) => {
      const item = getItem(entry.itemId)
      if (!item || !this.matchesFilter(item)) return
      canvas.append(this.renderToken(entry, item, index))
    })
  }

  private paintPurse(): void {
    if (!this.purseEl) return
    this.purseEl.innerHTML = purseCoinsHtml(this.copper, this.arclight)
  }

  private paintActions(): void {
    const host = this.actionsEl
    if (!host) return
    const entry = this.entries.find((pile) => pile.uid === this.selected)
    const item = entry ? getItem(entry.itemId) : undefined
    if (!entry || !item || !this.matchesFilter(item)) {
      host.hidden = true
      host.replaceChildren()
      return
    }

    const actions: Array<{ id: string; label: string }> = []
    if (item.slot) actions.push({ id: 'equip', label: 'Equip' })
    if (canConsume(entry.itemId)) actions.push({ id: 'use', label: 'Use' })
    if (item.material) actions.push({ id: 'cook', label: 'Cook' })
    actions.push({ id: 'examine', label: 'Examine' }, { id: 'drop', label: 'Drop' })

    host.hidden = false
    host.innerHTML = `
      <div class="satchel-actions-name">${escapeHtml(item.glyph)} ${escapeHtml(item.name)}</div>
      <div class="satchel-actions-row">
        ${actions.map((action) => `<button type="button" class="panel-chip" data-bag-act="${action.id}">${action.label}</button>`).join('')}
      </div>
    `
    host.querySelectorAll<HTMLButtonElement>('[data-bag-act]').forEach((button) => {
      button.addEventListener('click', () => this.runAction(entry.uid, button.dataset.bagAct ?? ''))
    })
  }

  private runAction(uid: string, action: string): void {
    const entry = this.entries.find((pile) => pile.uid === uid)
    const item = entry ? getItem(entry.itemId) : undefined
    if (!entry || !item) return
    if (action === 'equip') {
      this.onEquip(uid)
      return
    }
    if (action === 'use') {
      this.activate(uid)
      return
    }
    if (action === 'cook') {
      this.onLog('system', 'You need a campfire to cook that.')
      return
    }
    if (action === 'examine') {
      this.onLog('examine', item.description)
      return
    }
    if (action === 'drop') {
      this.hideTooltip()
      this.onDrop(uid)
    }
  }

  private renderToken(entry: InventoryEntry, item: ItemDef, index: number): HTMLElement {
    const token = document.createElement('button')
    token.type = 'button'
    token.className = `satchel-token is-${item.rarity}${this.selected === entry.uid ? ' is-selected' : ''}`
    token.style.left = `${entry.x}px`
    token.style.top = `${entry.y}px`
    token.style.transform = `rotate(${entry.rotation}deg)`
    token.style.zIndex = String(index + 1)
    token.dataset.uid = entry.uid
    token.innerHTML = `
      <span class="satchel-glyph">${escapeHtml(item.glyph)}</span>
      ${entry.qty > 1 ? `<span class="satchel-badge">${entry.qty}</span>` : ''}
    `

    token.addEventListener('pointerdown', (event) => this.beginDrag(event, entry.uid, token))
    token.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      if (this.drag) return
      this.hideTooltip()
      this.onDrop(entry.uid)
    })
    token.addEventListener('pointerenter', () => this.showTooltip(item, entry, token))
    token.addEventListener('pointerleave', () => {
      if (!this.drag) this.hideTooltip()
    })

    return token
  }

  private beginDrag(event: PointerEvent, uid: string, token: HTMLElement): void {
    if (event.button !== 0) return

    const canvas = this.canvas
    if (!canvas) return

    const originX = Number.parseFloat(token.style.left) || 0
    const originY = Number.parseFloat(token.style.top) || 0
    const rect = token.getBoundingClientRect()
    this.drag = {
      uid,
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      startX: originX,
      startY: originY,
      moved: false,
    }

    const onMove = (move: PointerEvent) => {
      if (!this.drag || move.pointerId !== this.drag.pointerId) return
      const bounds = canvas.getBoundingClientRect()
      const x = move.clientX - bounds.left - this.drag.offsetX
      const y = move.clientY - bounds.top - this.drag.offsetY
      const maxX = Math.max(0, canvas.clientWidth - SATCHEL_TOKEN)
      const maxY = Math.max(0, canvas.clientHeight - SATCHEL_TOKEN)
      const nextX = Math.min(maxX, Math.max(0, x))
      const nextY = Math.min(maxY, Math.max(0, y))
      if (!this.drag.moved) {
        const dist = Math.hypot(nextX - this.drag.startX, nextY - this.drag.startY)
        if (dist < 6) return
        this.drag.moved = true
        this.entries = movePileToFront(this.entries, uid)
        canvas.append(token)
        token.style.zIndex = String(this.entries.length)
        token.classList.add('is-dragging')
        this.hideTooltip()
      }
      token.style.left = `${nextX}px`
      token.style.top = `${nextY}px`
    }

    const onUp = (up: PointerEvent) => {
      if (!this.drag || up.pointerId !== this.drag.pointerId) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      const dragged = this.drag.moved
      token.classList.remove('is-dragging')

      if (dragged) {
        token.style.pointerEvents = 'none'
        const drop = document.elementFromPoint(up.clientX, up.clientY)?.closest<HTMLElement>('[data-equip-slot]')
        token.style.pointerEvents = ''
        const item = getItem(this.entries.find((pile) => pile.uid === uid)?.itemId ?? '')
        if (drop && item?.slot && drop.dataset.equipSlot === item.slot) {
          this.drag = null
          this.lastTap = null
          this.onEquip(uid)
          return
        }
        const x = Number.parseFloat(token.style.left) || 0
        const y = Number.parseFloat(token.style.top) || 0
        const next = updatePilePose(this.entries, uid, { x: Math.round(x), y: Math.round(y) })
        this.drag = null
        this.lastTap = null
        this.commit(next)
        return
      }

      this.drag = null
      const now = performance.now()
      this.selected = uid
      this.paint()
      if (this.lastTap && this.lastTap.uid === uid && now - this.lastTap.at < 400) {
        this.lastTap = null
        this.activate(uid)
      } else {
        this.lastTap = { uid, at: now }
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  private activate(uid: string): void {
    const entry = this.entries.find((pile) => pile.uid === uid)
    if (!entry) return
    const item = getItem(entry.itemId)
    if (!item) return

    if (item.slot) {
      this.onEquip(uid)
      return
    }

    if (!canConsume(entry.itemId)) {
      this.onLog('system', `The ${item.name} is not something you use from the bag.`)
      return
    }

    if (this.onUse) {
      const next = this.onUse(uid, item)
      if (next) {
        this.entries = next.map((pile) => ({ ...pile }))
        if (this.selected && !this.entries.some((pile) => pile.uid === this.selected)) this.selected = null
        this.paint()
        return
      }
    }

    this.onLog('system', describeUse(item))
    this.commit(removeQty(this.entries, uid, 1))
  }

  private ensureTooltip(): void {
    if (this.tooltip) return
    const tip = document.createElement('div')
    tip.className = 'item-tooltip'
    tip.hidden = true
    document.body.append(tip)
    this.tooltip = tip
  }

  private showTooltip(item: ItemDef, entry: InventoryEntry, token: HTMLElement): void {
    const tip = this.tooltip
    if (!tip) return

    const bonuses = item.bonuses
      ? Object.entries(item.bonuses)
          .filter(([, value]) => value)
          .map(([stat, value]) => `${STAT_LABELS[stat as keyof typeof STAT_LABELS]} ${value! > 0 ? '+' : ''}${value}`)
          .join(' · ')
      : ''

    const flags = [
      item.slot ? EQUIP_SLOT_LABELS[item.slot] : '',
      item.consumable ? 'Consumable' : '',
      item.material ? 'Material' : '',
      item.key ? 'Key' : '',
      item.quest ? 'Quest' : '',
    ].filter(Boolean)

    const restore = itemRestore(item)
    const restoreText = restore
      ? [restore.hp > 0 ? `+${restore.hp} HP` : '', restore.sp > 0 ? `+${restore.sp} SP` : ''].filter(Boolean).join(' · ')
      : ''

    tip.innerHTML = `
      <strong class="is-${item.rarity}">${escapeHtml(item.glyph)} ${escapeHtml(item.name)}</strong>
      <span class="item-tooltip-meta">${RARITY_LABELS[item.rarity]}${entry.qty > 1 ? ` · ×${entry.qty}` : ''}${flags.length ? ` · ${flags.join(' · ')}` : ''}</span>
      ${restoreText ? `<span class="item-tooltip-stats">${escapeHtml(restoreText)}</span>` : ''}
      ${bonuses ? `<span class="item-tooltip-stats">${escapeHtml(bonuses)}</span>` : ''}
      <em>${escapeHtml(item.description)}</em>
      <span class="item-tooltip-hint">Click for actions · Right-click to drop</span>
    `
    tip.hidden = false

    const rect = token.getBoundingClientRect()
    const tipRect = tip.getBoundingClientRect()
    let left = rect.right + 8
    let top = rect.top
    if (left + tipRect.width > window.innerWidth - 8) left = rect.left - tipRect.width - 8
    if (top + tipRect.height > window.innerHeight - 8) top = window.innerHeight - tipRect.height - 8
    tip.style.left = `${Math.max(8, left)}px`
    tip.style.top = `${Math.max(8, top)}px`
  }

  private hideTooltip(): void {
    if (this.tooltip) this.tooltip.hidden = true
  }
}

export function bagPanelDefinition(bag: BagView): PanelDefinition {
  return {
    id: 'bag',
    title: 'Bag',
    defaultRect: { x: 300, y: 16, width: 280, height: 360 },
    minWidth: 220,
    minHeight: 220,
    render: (body) => bag.attach(body),
  }
}
