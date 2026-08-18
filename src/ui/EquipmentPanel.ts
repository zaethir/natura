import { getItem } from '../data/items/catalog'
import { wornBonusLine, type Equipment } from '../data/items/equipment'
import { EQUIP_SLOT_LABELS, EQUIP_SLOT_ORDER, type EquipSlot, type InventoryEntry, type ItemDef } from '../data/items/types'
import { STAT_LABELS } from '../data/stats'
import { escapeHtml } from '../router'
import type { PanelDefinition } from './PanelManager'

export class EquipmentView {
  private equipment: Equipment = {}
  private body: HTMLElement | null = null
  private grid: HTMLElement | null = null
  private wornEl: HTMLElement | null = null
  private tooltip: HTMLElement | null = null
  private doll = false
  private lastTap: { slot: EquipSlot; at: number } | null = null
  private readonly onUnequip: (slot: EquipSlot) => void

  constructor(options: { onUnequip: (slot: EquipSlot) => void }) {
    this.onUnequip = options.onUnequip
  }

  attach(body: HTMLElement): void {
    body.classList.add('is-equipment')
    body.innerHTML = `
      <div class="equip-toolbar">
        <button type="button" class="panel-chip" data-equip-doll>Doll</button>
      </div>
      <div class="equip-grid" data-equip-grid></div>
      <p class="equip-worn" data-equip-worn></p>
    `
    this.body = body
    this.grid = body.querySelector('[data-equip-grid]')
    this.wornEl = body.querySelector('[data-equip-worn]')
    body.querySelector('[data-equip-doll]')?.addEventListener('click', () => {
      this.doll = !this.doll
      this.paint()
    })
    this.ensureTooltip()
    this.paint()
  }

  setState(equipment: Equipment): void {
    this.equipment = { ...equipment }
    this.paint()
  }

  destroy(): void {
    this.hideTooltip()
    this.tooltip?.remove()
    this.tooltip = null
    this.body = null
    this.grid = null
    this.wornEl = null
  }

  private paint(): void {
    const grid = this.grid
    const body = this.body
    if (!grid || !body) return
    const dollBtn = body.querySelector('[data-equip-doll]')
    dollBtn?.classList.toggle('is-active', this.doll)
    grid.className = this.doll ? 'equip-doll' : 'equip-grid'
    grid.replaceChildren()
    for (const slot of EQUIP_SLOT_ORDER) {
      grid.append(this.renderSlot(slot, this.equipment[slot]))
    }
    if (this.wornEl) {
      const line = wornBonusLine(this.equipment)
      this.wornEl.innerHTML = line
        ? `<span class="panel-kicker">Worn</span> ${escapeHtml(line)}`
        : `<span class="panel-kicker">Worn</span> <span class="panel-note">Nothing extra.</span>`
    }
  }

  private renderSlot(slot: EquipSlot, worn: InventoryEntry | undefined): HTMLElement {
    const item = worn ? getItem(worn.itemId) : undefined
    const cell = document.createElement('button')
    cell.type = 'button'
    cell.className = `equip-slot ${item ? `is-${item.rarity}` : 'is-empty'}${this.doll ? ` is-doll is-${slot}` : ''}`
    cell.dataset.equipSlot = slot
    cell.innerHTML = `
      <span class="equip-glyph">${item ? escapeHtml(item.glyph) : ''}</span>
      <span class="equip-label">${escapeHtml(EQUIP_SLOT_LABELS[slot])}</span>
    `

    if (item && worn) {
      cell.addEventListener('pointerup', () => {
        const now = performance.now()
        if (this.lastTap && this.lastTap.slot === slot && now - this.lastTap.at < 400) {
          this.lastTap = null
          this.hideTooltip()
          this.onUnequip(slot)
          return
        }
        this.lastTap = { slot, at: now }
      })
      cell.addEventListener('pointerenter', () => this.showTooltip(item, cell))
      cell.addEventListener('pointerleave', () => this.hideTooltip())
    }

    return cell
  }

  private ensureTooltip(): void {
    if (this.tooltip) return
    const tip = document.createElement('div')
    tip.className = 'item-tooltip'
    tip.hidden = true
    document.body.append(tip)
    this.tooltip = tip
  }

  private showTooltip(item: ItemDef, token: HTMLElement): void {
    const tip = this.tooltip
    if (!tip) return
    const bonuses = item.bonuses
      ? Object.entries(item.bonuses)
          .filter(([, value]) => value)
          .map(([stat, value]) => `${STAT_LABELS[stat as keyof typeof STAT_LABELS]} ${value! > 0 ? '+' : ''}${value}`)
          .join(' · ')
      : ''
    tip.innerHTML = `
      <strong class="is-${item.rarity}">${escapeHtml(item.glyph)} ${escapeHtml(item.name)}</strong>
      <span class="item-tooltip-meta">${EQUIP_SLOT_LABELS[item.slot!]}</span>
      ${bonuses ? `<span class="item-tooltip-stats">${escapeHtml(bonuses)}</span>` : ''}
      <em>${escapeHtml(item.description)}</em>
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

export function equipmentPanelDefinition(view: EquipmentView): PanelDefinition {
  return {
    id: 'equipment',
    title: 'Equipment',
    defaultRect: { x: 596, y: 16, width: 280, height: 320 },
    minWidth: 220,
    minHeight: 200,
    render: (body) => view.attach(body),
  }
}
