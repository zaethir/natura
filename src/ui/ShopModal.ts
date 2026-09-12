import { findNpcByShop } from '../data/npcs/catalog'
import { formatArc, purseArclight, purseCopper } from '../data/currency'
import { getItem } from '../data/items/catalog'
import type { ItemDef } from '../data/items/types'
import { buyPrice, sellPrice, type ShopDef, type ShopStockRow } from '../data/shops/types'
import { buyQtyFromShop, canBuyRow, canSellItem, remainingStock, sellToShop } from '../data/shops/trade'
import { escapeHtml } from '../router'
import type { Character } from '../storage/auth'
import { purseCoinsHtml } from './coins'
import { hexCellPosition, packHexes } from './honeycomb'

export interface ShopModalOptions {
  shop: ShopDef
  host?: HTMLElement
  getCharacter: () => Character
  onChange: (character: Character) => void
  onLog?: (text: string) => void
}

type ShopTab = 'buy' | 'sell'

interface WareCell {
  key: string
  item: ItemDef
  glyph: string
  name: string
  price: string
  stock: string
  disabled: boolean
  buyId?: string
  sellUid?: string
}

export function openShop(options: ShopModalOptions): Promise<void> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'dialogue-overlay shop-overlay'
    overlay.innerHTML = `<div class="dialogue-panel shop-panel" role="dialog" aria-modal="true"></div>`
    const panel = overlay.querySelector<HTMLElement>('.shop-panel')!
    const host = options.host ?? document.body
    host.append(overlay)

    let tab: ShopTab = options.shop.allowBuy ? 'buy' : 'sell'
    let message = options.shop.greeting
    let selected: string | null = null
    let qtyMode = false
    let qty = '1'
    let hexObserver: ResizeObserver | null = null

    const close = () => {
      hexObserver?.disconnect()
      hexObserver = null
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

    const listWares = (): WareCell[] => {
      const character = options.getCharacter()
      if (tab === 'buy') {
        return options.shop.inventory.filter((row) => canBuyRow(options.shop, row)).flatMap((row) => {
          const item = getItem(row.itemId)
          if (!item) return []
          const stock = remainingStock(character, options.shop, row)
          return [
            {
              key: `buy:${row.itemId}`,
              item,
              glyph: item.glyph,
              name: item.name,
              price: formatArc(buyPrice(options.shop, row)),
              stock: stock === null ? '∞' : String(stock),
              disabled: stock === 0,
              buyId: row.itemId,
            },
          ]
        })
      }
      return (character.inventory ?? [])
        .filter((entry) => canSellItem(options.shop, entry.itemId))
        .flatMap((entry) => {
          const item = getItem(entry.itemId)
          if (!item) return []
          const row: ShopStockRow | undefined = options.shop.inventory.find((listed) => listed.itemId === entry.itemId)
          return [
            {
              key: `sell:${entry.uid}`,
              item,
              glyph: item.glyph,
              name: item.name,
              price: formatArc(sellPrice(options.shop, item, row)),
              stock: String(entry.qty),
              disabled: false,
              sellUid: entry.uid,
            },
          ]
        })
    }

    const buy = (count: number) => {
      const current = listWares().find((cell) => cell.key === selected)
      if (!current?.buyId) return
      const result = buyQtyFromShop(options.getCharacter(), options.shop, current.buyId, count)
      if ('error' in result) {
        message = result.error
        paint()
        return
      }
      options.onChange(result.character)
      const label = result.qty > 1 ? `${result.name} ×${result.qty}` : result.name
      message = `${label} for ${formatArc(result.price)}.`
      options.onLog?.(`You buy ${label} for ${formatArc(result.price)}.`)
      qtyMode = false
      paint()
    }

    const paint = () => {
      const character = options.getCharacter()
      const cells = listWares()
      if (selected && !cells.some((cell) => cell.key === selected)) {
        selected = cells[0]?.key ?? null
        qtyMode = false
      }
      if (!selected) selected = cells[0]?.key ?? null
      const current = cells.find((cell) => cell.key === selected)

      panel.innerHTML = `
        <div class="shop-head">
          <h2 class="dialogue-title">${escapeHtml(options.shop.name)}</h2>
          <p class="shop-merchant">${escapeHtml(options.shop.merchantName)}</p>
        </div>
        <p class="shop-greeting">${escapeHtml(message)}</p>
        <div class="shop-tabs">
          ${options.shop.allowBuy ? `<button type="button" class="panel-chip ${tab === 'buy' ? 'is-active' : ''}" data-tab="buy">Buy</button>` : ''}
          ${options.shop.allowSell ? `<button type="button" class="panel-chip ${tab === 'sell' ? 'is-active' : ''}" data-tab="sell">Sell</button>` : ''}
          <span class="shop-purse">${purseCoinsHtml(purseCopper(character), purseArclight(character), true)}</span>
        </div>
        <div class="shop-stall">
          <div class="shop-portrait">
            ${
              portraitFor(options.shop)
                ? `<span class="shop-portrait-glyph">${escapeHtml(portraitFor(options.shop)!)}</span>`
                : `<span class="sprite-well" aria-hidden="true"><span class="sprite-well-head"></span><span class="sprite-well-body"></span></span>`
            }
            <span class="shop-portrait-name">${escapeHtml(shortMerchant(options.shop.merchantName))}</span>
          </div>
          <div class="shop-honeycomb" data-honeycomb></div>
        </div>
        <p class="shop-hover" data-shop-hover>Hover a ware for name and price.</p>
        <div class="shop-selected">
          ${
            current
              ? `<div>${escapeHtml(current.name)} · ${escapeHtml(current.price)} · ${escapeHtml(current.stock)}</div>
                 ${tab === 'buy' ? buyControls(current.disabled, qtyMode, qty) : `<div class="shop-qty"><button type="button" class="panel-chip is-active" data-sell-one>Sell 1</button></div>`}`
              : `<p class="muted">${tab === 'buy' ? 'Nothing for sale.' : 'Nothing they will buy.'}</p>`
          }
        </div>
        <div class="dialogue-choices">
          <button type="button" class="btn btn-secondary dialogue-choice" data-close>Leave</button>
        </div>
      `

      hexObserver?.disconnect()
      const well = panel.querySelector<HTMLElement>('[data-honeycomb]')
      const hover = panel.querySelector<HTMLElement>('[data-shop-hover]')
      if (well) {
        const layout = () =>
          paintHoneycomb(well, hover, cells, selected, (key) => {
            selected = key
            qtyMode = false
            paint()
          })
        hexObserver = new ResizeObserver(layout)
        hexObserver.observe(well)
        layout()
      }

      panel.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) => {
        button.addEventListener('click', () => {
          tab = button.dataset.tab === 'sell' ? 'sell' : 'buy'
          selected = null
          qtyMode = false
          paint()
        })
      })
      panel.querySelector('[data-close]')?.addEventListener('click', close)
      panel.querySelector('[data-buy-one]')?.addEventListener('click', () => buy(1))
      panel.querySelector('[data-buy-x]')?.addEventListener('click', () => {
        qtyMode = true
        qty = '1'
        paint()
      })
      panel.querySelector('[data-qty-ok]')?.addEventListener('click', () => {
        const input = panel.querySelector<HTMLInputElement>('[data-qty-input]')
        buy(Math.max(1, Math.floor(Number(input?.value) || 1)))
      })
      panel.querySelector('[data-qty-cancel]')?.addEventListener('click', () => {
        qtyMode = false
        paint()
      })
      panel.querySelector('[data-qty-input]')?.addEventListener('input', (event) => {
        qty = (event.target as HTMLInputElement).value
      })
      panel.querySelector('[data-sell-one]')?.addEventListener('click', () => {
        if (!current?.sellUid) return
        const result = sellToShop(options.getCharacter(), options.shop, current.sellUid)
        if ('error' in result) {
          message = result.error
          paint()
          return
        }
        options.onChange(result.character)
        message = `Sold ${result.name} for ${formatArc(result.price)}.`
        options.onLog?.(`You sell ${result.name} for ${formatArc(result.price)}.`)
        qtyMode = false
        paint()
      })
    }

    paint()
  })
}

function buyControls(disabled: boolean, qtyMode: boolean, qty: string): string {
  if (qtyMode) {
    return `<div class="shop-qty">
      <span>Qty</span>
      <input type="number" min="1" value="${escapeHtml(qty)}" data-qty-input />
      <button type="button" class="panel-chip is-active" data-qty-ok>Ok</button>
      <button type="button" class="panel-chip" data-qty-cancel>Cancel</button>
    </div>`
  }
  return `<div class="shop-qty">
    <button type="button" class="panel-chip is-active" data-buy-one ${disabled ? 'disabled' : ''}>Buy 1</button>
    <button type="button" class="panel-chip" data-buy-x ${disabled ? 'disabled' : ''}>Buy X</button>
  </div>`
}

function paintHoneycomb(
  well: HTMLElement,
  hover: HTMLElement | null,
  cells: WareCell[],
  selected: string | null,
  onSel: (key: string) => void,
): void {
  const width = well.clientWidth
  const height = well.clientHeight || 126
  if (width < 40) return
  const pack = packHexes(width, height, cells.length)
  const slots = pack.cols * pack.rows
  const key = `${width}|${height}|${slots}|${cells.map((cell) => cell.key).join(',')}|${selected}`
  if (well.dataset.hexKey === key) return
  well.dataset.hexKey = key
  const html: string[] = []
  for (let index = 0; index < slots; index++) {
    const cell = cells[index]
    const pos = hexCellPosition(pack, index)
    const box = `left:${pos.x}px;top:${pos.y}px;width:${pack.hexW}px;height:${pack.hexH}px`
    if (!cell) {
      html.push(`<span class="shop-hex is-empty" style="${box}"><span></span></span>`)
      continue
    }
    html.push(`
      <button type="button" class="shop-hex ${selected === cell.key ? 'is-selected' : ''}"
        data-ware="${escapeHtml(cell.key)}" title="${escapeHtml(`${cell.name} · ${cell.price}`)}"
        style="${box}" ${cell.disabled ? 'disabled' : ''}>
        <span>${escapeHtml(cell.glyph)}</span>
        <em>${escapeHtml(cell.stock)}</em>
      </button>
    `)
  }
  well.innerHTML = html.join('')
  well.querySelectorAll<HTMLButtonElement>('[data-ware]').forEach((button) => {
    const cell = cells.find((ware) => ware.key === button.dataset.ware)
    button.addEventListener('click', () => onSel(button.dataset.ware ?? ''))
    button.addEventListener('pointerenter', () => {
      if (hover && cell) hover.textContent = `${cell.name} · ${cell.price}`
    })
  })
}

function portraitFor(shop: ShopDef): string | undefined {
  return shop.portrait || findNpcByShop(shop.id)?.portrait
}

function shortMerchant(name: string): string {
  const part = name.split(/\s+/)[0] ?? name
  return part.length > 12 ? part.slice(0, 12) : part
}
