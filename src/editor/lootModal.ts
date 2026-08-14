import { getItem, listItems } from '../data/items/catalog'
import { RARITY_LABELS, type ItemDef, type LootEntry } from '../data/items/types'
import { isDiceExpr } from '../data/dice'
import { escapeHtml } from '../router'
import type { EventTrigger, LootEvent, MapEvent } from '../data/world/types'
import { loadItems } from './editorApi'
import { openCreateItemModal } from './itemModal'

const TRIGGER_OPTIONS: { value: EventTrigger; label: string }[] = [
  { value: 'interact', label: 'Interact — player presses E' },
  { value: 'enter', label: 'Enter — player steps on the tile' },
  { value: 'bump', label: 'Bump — player walks into a blocked tile' },
]

interface DraftRow {
  key: string
  itemId: string
  query: string
  faceMin: number
  faceMax: number
  qty: string
}

function newRow(entry?: LootEntry): DraftRow {
  const item = entry ? getItem(entry.itemId) : undefined
  return {
    key: crypto.randomUUID(),
    itemId: entry?.itemId ?? '',
    query: item?.name ?? '',
    faceMin: entry?.faceMin ?? 1,
    faceMax: entry?.faceMax ?? 20,
    qty: entry?.qty ?? '1',
  }
}

function matchesQuery(query: string, item: ItemDef): boolean {
  const hay = `${item.name} ${item.id} ${item.rarity}`.toLowerCase()
  return hay.includes(query.trim().toLowerCase())
}

/**
 * Loot events get their own modal so the contents table can add and remove
 * rows live. Other event types keep using the generic field form.
 */
export function openLootModal(
  event: MapEvent | { id: string; type: 'loot'; x: number; y: number },
): Promise<LootEvent | null> {
  const existing = 'trigger' in event && event.type === 'loot' ? event : null
  const rows: DraftRow[] = (existing?.entries ?? []).map((entry) => newRow(entry))
  if (rows.length === 0) rows.push(newRow())
  let catalog = listItems()

  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.innerHTML = `
      <div class="modal-card is-wide" role="dialog" aria-modal="true">
        <h3>Loot</h3>
        <p class="muted">Tile ${event.x}, ${event.y}. Each row rolls its own d20.</p>
        <form class="modal-form">
          <label class="field">
            <span>Fires on</span>
            <select name="trigger">${TRIGGER_OPTIONS.map(
              (option) =>
                `<option value="${option.value}" ${option.value === (existing?.trigger ?? 'bump') ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
            ).join('')}</select>
          </label>
          <label class="field">
            <span>Label</span>
            <input name="label" type="text" value="${escapeHtml(existing?.label ?? 'Open the crate')}" />
          </label>
          <label class="field">
            <span>Once per character</span>
            <select name="once">
              <option value="yes" ${existing?.once === false ? '' : 'selected'}>Yes — empty after the first open</option>
              <option value="no" ${existing?.once === false ? 'selected' : ''}>No — can be farmed</option>
            </select>
          </label>
          <label class="field">
            <span>Empty text</span>
            <input name="emptyText" type="text" value="${escapeHtml(existing?.emptyText ?? 'The crate is empty.')}" />
          </label>
          <label class="field">
            <span>Require flag</span>
            <input name="requireFlag" type="text" value="${escapeHtml(existing?.requireFlag ?? '')}" />
            <small class="muted">Optional. Event does nothing until this world flag is set.</small>
          </label>
          <label class="field">
            <span>Hide when flag</span>
            <input name="hideWhenFlag" type="text" value="${escapeHtml(existing?.hideWhenFlag ?? '')}" />
            <small class="muted">Optional. Event disappears once this world flag is set.</small>
          </label>
          <div class="loot-table">
            <div class="loot-table-head">
              <span>Contents</span>
              <span class="loot-table-actions">
                <button type="button" class="btn btn-secondary btn-small" data-loot-new>New item…</button>
                <button type="button" class="btn btn-secondary btn-small" data-loot-add>Add row</button>
              </span>
            </div>
            <div class="loot-rows" data-loot-rows></div>
          </div>
          <p class="form-error" data-loot-error hidden></p>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">Apply</button>
          </div>
        </form>
      </div>
    `

    const close = (result: LootEvent | null) => {
      document.removeEventListener('keydown', onKeyDown)
      overlay.remove()
      resolve(result)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelectorAll('.modal-overlay').length > 1) return
      close(null)
    }

    const setError = (message: string) => {
      const el = overlay.querySelector<HTMLElement>('[data-loot-error]')
      if (!el) return
      el.textContent = message
      el.hidden = !message
    }

    const createItemForRow = async (row?: DraftRow) => {
      const created = await openCreateItemModal()
      if (!created) return
      catalog = catalog.filter((item) => item.id !== created.id).concat(created)
      catalog.sort((a, b) => a.name.localeCompare(b.name))
      const target = row ?? rows[rows.length - 1]
      if (target) {
        target.itemId = created.id
        target.query = created.name
        paintRows(target.key)
      } else {
        paintRows()
      }
    }

    const paintRows = (focusKey?: string) => {
      const host = overlay.querySelector<HTMLElement>('[data-loot-rows]')
      if (!host) return
      host.replaceChildren(
        ...rows.map((row) =>
          renderRow(row, catalog, {
            onChange: () => paintRows(row.key),
            onRemove: () => {
              const index = rows.indexOf(row)
              if (index >= 0) rows.splice(index, 1)
              if (rows.length === 0) rows.push(newRow())
              paintRows()
            },
            onCreate: () => void createItemForRow(row),
          }),
        ),
      )
      if (focusKey) {
        const input = host.querySelector<HTMLInputElement>(`.loot-row[data-key="${focusKey}"] .loot-search`)
        input?.focus()
        input?.setSelectionRange(input.value.length, input.value.length)
      }
    }

    const submit = () => {
      const form = overlay.querySelector<HTMLFormElement>('.modal-form')
      if (!form) return
      const data = new FormData(form)
      const entries: LootEntry[] = []

      for (const row of rows) {
        if (!row.itemId) continue
        if (!isDiceExpr(row.qty)) {
          setError(`Quantity "${row.qty}" is not dice. Use 3, 1d4, or 2d3+1.`)
          return
        }
        let faceMin = clampFace(row.faceMin)
        let faceMax = clampFace(row.faceMax)
        if (faceMin > faceMax) {
          const swap = faceMin
          faceMin = faceMax
          faceMax = swap
        }
        entries.push({ itemId: row.itemId, faceMin, faceMax, qty: row.qty.trim() })
      }

      close({
        id: event.id,
        type: 'loot',
        x: event.x,
        y: event.y,
        trigger: (String(data.get('trigger') || 'bump') as EventTrigger) || 'bump',
        label: String(data.get('label') ?? '').trim() || undefined,
        once: String(data.get('once')) !== 'no',
        emptyText: String(data.get('emptyText') ?? '').trim() || undefined,
        requireFlag: String(data.get('requireFlag') ?? '').trim() || undefined,
        hideWhenFlag: String(data.get('hideWhenFlag') ?? '').trim() || undefined,
        entries,
      })
    }

    overlay.querySelector('[data-modal-cancel]')?.addEventListener('click', () => close(null))
    overlay.querySelector('[data-loot-add]')?.addEventListener('click', () => {
      rows.push(newRow())
      paintRows()
    })
    overlay.querySelector('[data-loot-new]')?.addEventListener('click', () => void createItemForRow())
    overlay.querySelector('form')?.addEventListener('submit', (submitEvent) => {
      submitEvent.preventDefault()
      submit()
    })
    overlay.addEventListener('mousedown', (click) => {
      if (click.target === overlay) close(null)
    })
    document.addEventListener('keydown', onKeyDown)

    document.body.appendChild(overlay)
    paintRows()
    overlay.querySelector<HTMLInputElement>('input, select')?.focus()
    void loadItems().then((items) => {
      catalog = items
      paintRows()
    })
  })
}

function renderRow(
  row: DraftRow,
  catalog: ItemDef[],
  handlers: { onChange: () => void; onRemove: () => void; onCreate: () => void },
): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'loot-row'
  wrap.dataset.key = row.key

  const item = catalog.find((candidate) => candidate.id === row.itemId)
  const locked = Boolean(item && row.query === item.name)
  const results = locked
    ? []
    : catalog
        .filter((candidate) => !row.query.trim() || matchesQuery(row.query, candidate))
        .slice(0, 8)

  wrap.innerHTML = `
    <div class="loot-row-pick">
      <div class="loot-selected">
        <span class="loot-glyph">${item ? escapeHtml(item.glyph) : '·'}</span>
        <span class="loot-selected-text">
          <strong>${item ? escapeHtml(item.name) : 'No item'}</strong>
          <em>${item ? RARITY_LABELS[item.rarity] : 'Search below'}</em>
        </span>
        <button type="button" class="loot-remove" data-loot-remove title="Remove row" aria-label="Remove row">×</button>
      </div>
      <input class="loot-search" type="search" placeholder="Search items…" value="${escapeHtml(row.query)}" autocomplete="off" />
      ${
        locked
          ? ''
          : `<ul class="loot-results">${results
              .map(
                (candidate) =>
                  `<li><button type="button" data-pick="${escapeHtml(candidate.id)}">${escapeHtml(candidate.glyph)} ${escapeHtml(candidate.name)} <span class="muted">${RARITY_LABELS[candidate.rarity]}</span></button></li>`,
              )
              .join('')}
              <li><button type="button" data-new-item>＋ New item…</button></li>
            </ul>`
      }
    </div>
    <label class="field loot-face">
      <span>d20</span>
      <span class="loot-face-pair">
        <input type="number" min="1" max="20" data-face="min" value="${row.faceMin}" />
        <span class="muted">–</span>
        <input type="number" min="1" max="20" data-face="max" value="${row.faceMax}" />
        <button type="button" class="btn btn-secondary btn-small" data-always>Always</button>
      </span>
    </label>
    <label class="field">
      <span>Qty</span>
      <input type="text" data-qty value="${escapeHtml(row.qty)}" placeholder="1d2" />
    </label>
  `

  wrap.querySelector('[data-loot-remove]')?.addEventListener('click', handlers.onRemove)
  wrap.querySelector('[data-new-item]')?.addEventListener('click', handlers.onCreate)

  const search = wrap.querySelector<HTMLInputElement>('.loot-search')
  search?.addEventListener('input', () => {
    row.query = search.value
    handlers.onChange()
  })

  wrap.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.pick ?? ''
      const picked = catalog.find((candidate) => candidate.id === id)
      row.itemId = id
      row.query = picked?.name ?? id
      handlers.onChange()
    })
  })

  wrap.querySelector<HTMLInputElement>('[data-face="min"]')?.addEventListener('input', (change) => {
    row.faceMin = Number((change.currentTarget as HTMLInputElement).value) || 1
  })
  wrap.querySelector<HTMLInputElement>('[data-face="max"]')?.addEventListener('input', (change) => {
    row.faceMax = Number((change.currentTarget as HTMLInputElement).value) || 20
  })
  wrap.querySelector('[data-always]')?.addEventListener('click', () => {
    row.faceMin = 1
    row.faceMax = 20
    handlers.onChange()
  })
  wrap.querySelector<HTMLInputElement>('[data-qty]')?.addEventListener('input', (change) => {
    row.qty = (change.currentTarget as HTMLInputElement).value
  })

  return wrap
}

function clampFace(value: number): number {
  return Math.min(20, Math.max(1, Math.round(value)))
}
