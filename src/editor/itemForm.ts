import { STAT_LABELS } from '../data/stats'
import {
  BONUS_STATS,
  ITEM_ID_PATTERN,
  RARITY_OPTIONS,
  SLOT_OPTIONS,
  slugifyItemId,
} from '../data/items/schema'
import { EQUIP_SLOT_LABELS, RARITY_LABELS, type EquipSlot, type ItemDef, type Rarity } from '../data/items/types'
import { escapeHtml } from '../router'

export function renderItemFields(item: ItemDef, options: { lockId: boolean }): string {
  const bonuses = item.bonuses ?? {}
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(item.id)}" ${options.lockId ? 'readonly' : ''} placeholder="moss_tuft" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename.'}</small>
      </label>
      <label class="field">
        <span>Name</span>
        <input name="name" type="text" value="${escapeHtml(item.name)}" placeholder="Moss Tuft" data-item-name />
      </label>
      <label class="field">
        <span>Glyph</span>
        <span class="item-glyph-row">
          <span class="item-glyph-preview" data-glyph-preview>${escapeHtml(item.glyph)}</span>
          <input name="glyph" type="text" value="${escapeHtml(item.glyph)}" maxlength="8" data-item-glyph />
        </span>
        <small class="muted">Type or paste any emoji.</small>
      </label>
      <label class="field">
        <span>Rarity</span>
        <select name="rarity">
          ${RARITY_OPTIONS.map(
            (rarity) =>
              `<option value="${rarity}" ${item.rarity === rarity ? 'selected' : ''}>${RARITY_LABELS[rarity]}</option>`,
          ).join('')}
        </select>
      </label>
      <label class="field item-form-wide">
        <span>Description</span>
        <textarea name="description" rows="3">${escapeHtml(item.description)}</textarea>
      </label>
      <label class="field">
        <span>Stack</span>
        <input name="stack" type="number" min="1" max="999" value="${item.stack}" />
      </label>
      <label class="field">
        <span>Equip slot</span>
        <select name="slot">
          ${SLOT_OPTIONS.map(
            (option) =>
              `<option value="${escapeHtml(option.value)}" ${ (item.slot ?? '') === option.value ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
          ).join('')}
        </select>
      </label>
      <label class="field">
        <span>Satchel width</span>
        <input name="satchelW" type="number" min="1" max="8" value="${item.satchelW ?? 1}" />
      </label>
      <label class="field">
        <span>Satchel height</span>
        <input name="satchelH" type="number" min="1" max="8" value="${item.satchelH ?? 1}" />
      </label>
      <label class="field">
        <span>Value (copper)</span>
        <input name="value" type="number" min="0" value="${item.value ?? ''}" placeholder="rarity default" />
        <small class="muted">Listed shop price in copper. Blank falls back to rarity. 10c = 1s, 10s = 1g.</small>
      </label>
      <label class="field">
        <span>Restore HP</span>
        <input name="healHp" type="number" min="0" value="${item.healHp ?? ''}" placeholder="0" />
        <small class="muted">Used from the bag and in combat. 0 does nothing.</small>
      </label>
      <label class="field">
        <span>Restore SP</span>
        <input name="healSp" type="number" min="0" value="${item.healSp ?? ''}" placeholder="0" />
      </label>
      <fieldset class="item-flags item-form-wide">
        <legend>Flags</legend>
        <label class="toggle-field"><input type="checkbox" name="consumable" ${item.consumable ? 'checked' : ''} /><span>Consumable</span></label>
        <label class="toggle-field"><input type="checkbox" name="material" ${item.material ? 'checked' : ''} /><span>Material</span></label>
        <label class="toggle-field"><input type="checkbox" name="quest" ${item.quest ? 'checked' : ''} /><span>Quest</span></label>
        <label class="toggle-field"><input type="checkbox" name="key" ${item.key ? 'checked' : ''} /><span>Key</span></label>
      </fieldset>
      <fieldset class="item-bonuses item-form-wide">
        <legend>Bonuses</legend>
        <div class="item-bonus-grid">
          ${BONUS_STATS.map((stat) => {
            const value = bonuses[stat]
            return `
              <label class="field">
                <span>${STAT_LABELS[stat]}</span>
                <input name="bonus_${stat}" type="number" step="1" value="${value ?? ''}" placeholder="0" />
              </label>
            `
          }).join('')}
        </div>
      </fieldset>
    </div>
  `
}

export function bindItemForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const nameInput = form.querySelector<HTMLInputElement>('[data-item-name]')
  const glyphInput = form.querySelector<HTMLInputElement>('[data-item-glyph]')
  const preview = form.querySelector<HTMLElement>('[data-glyph-preview]')

  glyphInput?.addEventListener('input', () => {
    if (preview) preview.textContent = glyphInput.value || '·'
  })

  if (options.lockId || !idInput || !nameInput) return

  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  nameInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyItemId(nameInput.value)
    idTouched = false
  })
}

export function readItemForm(form: HTMLFormElement): ItemDef {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!ITEM_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }

  const bonuses: NonNullable<ItemDef['bonuses']> = {}
  for (const stat of BONUS_STATS) {
    const raw = String(data.get(`bonus_${stat}`) ?? '').trim()
    if (!raw) continue
    const value = Number(raw)
    if (!Number.isFinite(value) || value === 0) continue
    bonuses[stat] = value
  }

  const satchelW = Math.max(1, Math.floor(Number(data.get('satchelW')) || 1))
  const satchelH = Math.max(1, Math.floor(Number(data.get('satchelH')) || 1))
  const stack = Math.max(1, Math.floor(Number(data.get('stack')) || 1))
  const slotRaw = String(data.get('slot') ?? '').trim()
  const slot = slotRaw in EQUIP_SLOT_LABELS ? (slotRaw as EquipSlot) : undefined
  const rarityRaw = String(data.get('rarity') ?? 'common')
  const rarity = RARITY_OPTIONS.includes(rarityRaw as Rarity) ? (rarityRaw as Rarity) : 'common'

  return {
    id,
    name: String(data.get('name') ?? '').trim() || id,
    description: String(data.get('description') ?? '').trim(),
    glyph: String(data.get('glyph') ?? '').trim() || '·',
    rarity,
    stack,
    slot,
    bonuses: Object.keys(bonuses).length ? bonuses : undefined,
    consumable: form.querySelector<HTMLInputElement>('input[name="consumable"]')?.checked || undefined,
    material: form.querySelector<HTMLInputElement>('input[name="material"]')?.checked || undefined,
    quest: form.querySelector<HTMLInputElement>('input[name="quest"]')?.checked || undefined,
    key: form.querySelector<HTMLInputElement>('input[name="key"]')?.checked || undefined,
    satchelW: satchelW > 1 ? satchelW : undefined,
    satchelH: satchelH > 1 ? satchelH : undefined,
    value: Math.max(0, Math.floor(Number(data.get('value')) || 0)) || undefined,
    healHp: Math.max(0, Math.floor(Number(data.get('healHp')) || 0)) || undefined,
    healSp: Math.max(0, Math.floor(Number(data.get('healSp')) || 0)) || undefined,
  }
}
