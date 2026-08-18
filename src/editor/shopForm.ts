import { listItems } from '../data/items/catalog'
import { escapeHtml } from '../router'
import {
  SHOP_ID_PATTERN,
  slugifyShopId,
  type ShopDef,
  type ShopStockRow,
} from '../data/shops/types'

export { SHOP_ID_PATTERN, slugifyShopId }

function itemOptions(selected: string): string {
  return listItems()
    .map(
      (item) =>
        `<option value="${escapeHtml(item.id)}" ${item.id === selected ? 'selected' : ''}>${escapeHtml(item.name)} (${escapeHtml(item.id)})</option>`,
    )
    .join('')
}

function stockRow(row: ShopStockRow, index: number): string {
  return `
    <div class="editor-row" data-shop-row>
      <label class="field">
        <span>Item</span>
        <select data-field="itemId">${itemOptions(row.itemId)}</select>
      </label>
      <label class="field">
        <span>Stock</span>
        <input data-field="stock" type="number" min="0" value="${row.stock ?? ''}" placeholder="∞" />
        <small class="muted">Blank = infinite.</small>
      </label>
      <label class="field">
        <span>Price override (copper)</span>
        <input data-field="price" type="number" min="1" value="${row.price ?? ''}" placeholder="catalog" />
        <small class="muted">Blank uses item value. 10c = 1s, 10s = 1g.</small>
      </label>
      <label class="toggle-field"><input data-field="canBuy" type="checkbox" ${row.canBuy === false ? '' : 'checked'} /><span>Sold to player</span></label>
      <label class="toggle-field"><input data-field="canSell" type="checkbox" ${row.canSell ? 'checked' : ''} /><span>Buys this item even if unlisted</span></label>
      <button type="button" class="btn btn-secondary btn-small" data-remove-row data-index="${index}">Remove</button>
    </div>
  `
}

export function renderShopFields(shop: ShopDef, options: { lockId: boolean }): string {
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(shop.id)}" ${options.lockId ? 'readonly' : ''} placeholder="tongs_and_hammer" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename.'}</small>
      </label>
      <label class="field">
        <span>Shop name</span>
        <input name="name" type="text" value="${escapeHtml(shop.name)}" placeholder="Tongs and Hammer" data-shop-name />
      </label>
      <label class="field">
        <span>Merchant</span>
        <input name="merchantName" type="text" value="${escapeHtml(shop.merchantName)}" placeholder="Greta Mansell" />
      </label>
      <label class="field">
        <span>Portrait glyph</span>
        <input name="portrait" type="text" value="${escapeHtml(shop.portrait ?? '')}" placeholder="optional" />
        <small class="muted">Shown in the shop stall. Leave blank for a sprite well. Later NPCs can share this face.</small>
      </label>
      <label class="field">
        <span>Require flag</span>
        <input name="requireFlag" type="text" value="${escapeHtml(shop.requireFlag ?? '')}" placeholder="optional" />
        <small class="muted">Shop stays closed until this world flag is set.</small>
      </label>
      <label class="field item-form-wide">
        <span>Greeting</span>
        <textarea name="greeting" rows="3">${escapeHtml(shop.greeting)}</textarea>
      </label>
      <label class="field">
        <span>Farewell</span>
        <input name="farewell" type="text" value="${escapeHtml(shop.farewell ?? '')}" />
      </label>
      <label class="field">
        <span>Closed text</span>
        <input name="closedText" type="text" value="${escapeHtml(shop.closedText ?? '')}" placeholder="Come back later." />
      </label>
      <label class="field">
        <span>Buy multiplier</span>
        <input name="buyMultiplier" type="number" min="0.1" step="0.05" value="${shop.buyMultiplier}" />
        <small class="muted">1.0 is listed price. 1.6 is a gouger like Ducat.</small>
      </label>
      <label class="field">
        <span>Sell multiplier</span>
        <input name="sellMultiplier" type="number" min="0" max="1" step="0.05" value="${shop.sellMultiplier}" />
        <small class="muted">Fraction of the buy price paid to the player. 0.5 is standard.</small>
      </label>
      <fieldset class="item-flags item-form-wide">
        <legend>Counters</legend>
        <label class="toggle-field"><input type="checkbox" name="allowBuy" ${shop.allowBuy ? 'checked' : ''} /><span>Player can buy</span></label>
        <label class="toggle-field"><input type="checkbox" name="allowSell" ${shop.allowSell ? 'checked' : ''} /><span>Player can sell</span></label>
      </fieldset>
      <fieldset class="item-bonuses item-form-wide">
        <legend>Inventory</legend>
        <p class="muted">Each row is a shelf. Infinite stock restocks every visit. Limited stock is remembered per character.</p>
        <div data-inventory-rows>
          ${shop.inventory.map((row, index) => stockRow(row, index)).join('') || '<p class="palette-empty">No goods yet.</p>'}
        </div>
        <button type="button" class="btn btn-secondary btn-small" data-add-row>Add item</button>
      </fieldset>
    </div>
  `
}

export function bindShopForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const nameInput = form.querySelector<HTMLInputElement>('[data-shop-name]')

  form.querySelector('[data-add-row]')?.addEventListener('click', () => {
    const first = listItems()[0]
    if (!first) return
    const wrap = form.querySelector('[data-inventory-rows]')
    if (!wrap) return
    if (wrap.querySelector('.palette-empty')) wrap.innerHTML = ''
    wrap.insertAdjacentHTML('beforeend', stockRow({ itemId: first.id }, wrap.children.length))
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-row]')
    if (!button) return
    button.closest('[data-shop-row]')?.remove()
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  if (options.lockId || !idInput || !nameInput) return
  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  nameInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyShopId(nameInput.value)
    idTouched = false
  })
}

function readRows(form: HTMLFormElement): ShopStockRow[] {
  return [...form.querySelectorAll<HTMLElement>('[data-shop-row]')].flatMap((row) => {
    const itemId = row.querySelector<HTMLSelectElement>('[data-field="itemId"]')?.value.trim() ?? ''
    if (!itemId) return []
    const stock = Math.floor(Number(row.querySelector<HTMLInputElement>('[data-field="stock"]')?.value) || 0)
    const price = Math.floor(Number(row.querySelector<HTMLInputElement>('[data-field="price"]')?.value) || 0)
    const canBuy = row.querySelector<HTMLInputElement>('[data-field="canBuy"]')?.checked !== false
    const canSell = row.querySelector<HTMLInputElement>('[data-field="canSell"]')?.checked === true
    return [
      {
        itemId,
        stock: stock > 0 ? stock : undefined,
        price: price > 0 ? price : undefined,
        canBuy: canBuy ? undefined : false,
        canSell: canSell ? true : undefined,
      },
    ]
  })
}

export function readShopForm(form: HTMLFormElement): ShopDef {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!SHOP_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }
  return {
    id,
    name: String(data.get('name') ?? '').trim() || id,
    merchantName: String(data.get('merchantName') ?? '').trim() || 'Merchant',
    greeting: String(data.get('greeting') ?? '').trim() || 'Take a look.',
    farewell: String(data.get('farewell') ?? '').trim() || undefined,
    closedText: String(data.get('closedText') ?? '').trim() || undefined,
    buyMultiplier: Math.max(0.1, Number(data.get('buyMultiplier')) || 1),
    sellMultiplier: Math.max(0, Math.min(1, Number(data.get('sellMultiplier')) || 0.5)),
    allowBuy: form.querySelector<HTMLInputElement>('input[name="allowBuy"]')?.checked !== false,
    allowSell: form.querySelector<HTMLInputElement>('input[name="allowSell"]')?.checked !== false,
    requireFlag: String(data.get('requireFlag') ?? '').trim() || undefined,
    portrait: String(data.get('portrait') ?? '').trim() || undefined,
    inventory: readRows(form),
  }
}
