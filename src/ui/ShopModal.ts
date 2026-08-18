import { getItem } from '../data/items/catalog'
import type { InventoryEntry } from '../data/items/types'
import { buyPrice, sellPrice, type ShopDef } from '../data/shops/types'
import { buyFromShop, canBuyRow, canSellItem, remainingStock, sellToShop } from '../data/shops/trade'
import { escapeHtml } from '../router'
import type { Character } from '../storage/auth'

export interface ShopModalOptions {
  shop: ShopDef
  host?: HTMLElement
  getCharacter: () => Character
  onChange: (character: Character) => void
  onLog?: (text: string) => void
}

export function openShop(options: ShopModalOptions): Promise<void> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'dialogue-overlay shop-overlay'
    overlay.innerHTML = `<div class="dialogue-panel shop-panel" role="dialog" aria-modal="true"></div>`
    const panel = overlay.querySelector<HTMLElement>('.shop-panel')!
    const host = options.host ?? document.body
    host.append(overlay)

    let tab: 'buy' | 'sell' = options.shop.allowBuy ? 'buy' : 'sell'
    let message = options.shop.greeting

    const close = () => {
      window.removeEventListener('keydown', onKey)
      overlay.remove()
      if (options.shop.farewell) options.onLog?.(options.shop.farewell)
      resolve()
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)

    const paint = () => {
      const character = options.getCharacter()
      const gold = character.gold ?? 0
      panel.innerHTML = `
        <h2 class="dialogue-title">${escapeHtml(options.shop.name)}</h2>
        <p class="shop-merchant">${escapeHtml(options.shop.merchantName)}</p>
        <p class="shop-greeting">${escapeHtml(message)}</p>
        <div class="shop-tabs">
          ${options.shop.allowBuy ? `<button type="button" class="btn btn-secondary btn-small ${tab === 'buy' ? 'is-active' : ''}" data-tab="buy">Buy</button>` : ''}
          ${options.shop.allowSell ? `<button type="button" class="btn btn-secondary btn-small ${tab === 'sell' ? 'is-active' : ''}" data-tab="sell">Sell</button>` : ''}
          <span class="shop-gold">${gold} gold</span>
        </div>
        <div class="shop-list">
          ${tab === 'buy' ? renderBuy(options.shop, character) : renderSell(options.shop, character.inventory ?? [])}
        </div>
        <div class="dialogue-choices">
          <button type="button" class="btn btn-secondary dialogue-choice" data-close>Leave</button>
        </div>
      `

      panel.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) => {
        button.addEventListener('click', () => {
          tab = button.dataset.tab === 'sell' ? 'sell' : 'buy'
          paint()
        })
      })
      panel.querySelector('[data-close]')?.addEventListener('click', close)
      panel.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((button) => {
        button.addEventListener('click', () => {
          const result = buyFromShop(options.getCharacter(), options.shop, button.dataset.buy ?? '')
          if ('error' in result) {
            message = result.error
            paint()
            return
          }
          options.onChange(result.character)
          message = `${result.name} for ${result.price} gold.`
          options.onLog?.(`You buy ${result.name} for ${result.price} gold.`)
          paint()
        })
      })
      panel.querySelectorAll<HTMLButtonElement>('[data-sell]').forEach((button) => {
        button.addEventListener('click', () => {
          const result = sellToShop(options.getCharacter(), options.shop, button.dataset.sell ?? '')
          if ('error' in result) {
            message = result.error
            paint()
            return
          }
          options.onChange(result.character)
          message = `Sold ${result.name} for ${result.price} gold.`
          options.onLog?.(`You sell ${result.name} for ${result.price} gold.`)
          paint()
        })
      })
    }

    paint()
  })
}

function renderBuy(shop: ShopDef, character: Character): string {
  const rows = shop.inventory.filter((row) => canBuyRow(shop, row))
  if (!rows.length) return `<p class="muted">Nothing for sale.</p>`
  return rows
    .map((row) => {
      const item = getItem(row.itemId)
      if (!item) return ''
      const stock = remainingStock(character, shop, row)
      const price = buyPrice(shop, row)
      const soldOut = stock === 0
      return `
        <button type="button" class="shop-row" data-buy="${escapeHtml(row.itemId)}" ${soldOut ? 'disabled' : ''}>
          <span class="shop-glyph">${escapeHtml(item.glyph)}</span>
          <span class="shop-name">${escapeHtml(item.name)}</span>
          <span class="muted">${stock === null ? '∞' : `${stock} left`}</span>
          <span class="shop-price">${price}g</span>
        </button>
      `
    })
    .join('')
}

function renderSell(shop: ShopDef, inventory: InventoryEntry[]): string {
  const rows = inventory.filter((entry) => canSellItem(shop, entry.itemId))
  if (!rows.length) return `<p class="muted">Nothing they will buy.</p>`
  return rows
    .map((entry) => {
      const item = getItem(entry.itemId)
      if (!item) return ''
      const price = sellPrice(shop, item, shop.inventory.find((row) => row.itemId === entry.itemId))
      return `
        <button type="button" class="shop-row" data-sell="${escapeHtml(entry.uid)}">
          <span class="shop-glyph">${escapeHtml(item.glyph)}</span>
          <span class="shop-name">${escapeHtml(item.name)}${entry.qty > 1 ? ` ×${entry.qty}` : ''}</span>
          <span class="shop-price">${price}g</span>
        </button>
      `
    })
    .join('')
}
