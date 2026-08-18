import { listMonsters } from '../data/monsters/catalog'
import { SPAWN_RARITIES, SPAWN_RARITY_LABELS, type SpawnRarity } from '../data/monsters/types'
import { escapeHtml } from '../router'
import {
  ENCOUNTER_ID_PATTERN,
  slugifyEncounterId,
  type EncounterRow,
  type EncounterTable,
} from '../data/encounters/types'

export { ENCOUNTER_ID_PATTERN, slugifyEncounterId }

function monsterOptions(selected: string): string {
  return listMonsters()
    .map((monster) => {
      const tag = SPAWN_RARITY_LABELS[monster.rarity]
      return `<option value="${escapeHtml(monster.id)}" ${monster.id === selected ? 'selected' : ''}>${escapeHtml(monster.name)} (${tag})</option>`
    })
    .join('')
}

function rowHtml(row: EncounterRow, index: number): string {
  return `
    <div class="editor-row" data-encounter-row>
      <label class="field">
        <span>Monster</span>
        <select data-field="monsterId">${monsterOptions(row.monsterId)}</select>
      </label>
      <label class="field">
        <span>Rarity in this area</span>
        <select data-field="rarity">
          <option value="">Use monster rarity</option>
          ${SPAWN_RARITIES.map(
            (rarity) =>
              `<option value="${rarity}" ${row.rarity === rarity ? 'selected' : ''}>${SPAWN_RARITY_LABELS[rarity]}</option>`,
          ).join('')}
        </select>
        <small class="muted">Blank keeps the monster’s own rarity. Override when this area should see them more or less.</small>
      </label>
      <button type="button" class="btn btn-secondary btn-small" data-remove-row data-index="${index}">Remove</button>
    </div>
  `
}

export function renderEncounterFields(table: EncounterTable, options: { lockId: boolean }): string {
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(table.id)}" ${options.lockId ? 'readonly' : ''} placeholder="moss_clearing" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename.'}</small>
      </label>
      <label class="field">
        <span>Name</span>
        <input name="name" type="text" value="${escapeHtml(table.name)}" placeholder="Moss Clearing" data-encounter-name />
      </label>
      <label class="field item-form-wide">
        <span>Summary</span>
        <textarea name="summary" rows="2">${escapeHtml(table.summary ?? '')}</textarea>
      </label>
      <fieldset class="item-bonuses item-form-wide">
        <legend>Monsters in this area</legend>
        <p class="muted">The table is a membership list. Each fight rolls rarity (d20 cascade, mythic is 1 in 10,000) then picks among monsters of that band. Missing bands fall through to the next commoner.</p>
        <div data-encounter-rows>
          ${table.rows.map((row, index) => rowHtml(row, index)).join('') || '<p class="palette-empty">No monsters yet.</p>'}
        </div>
        <button type="button" class="btn btn-secondary btn-small" data-add-row>Add monster</button>
      </fieldset>
    </div>
  `
}

export function bindEncounterForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const nameInput = form.querySelector<HTMLInputElement>('[data-encounter-name]')

  form.querySelector('[data-add-row]')?.addEventListener('click', () => {
    const first = listMonsters()[0]
    if (!first) return
    const wrap = form.querySelector('[data-encounter-rows]')
    if (!wrap) return
    if (wrap.querySelector('.palette-empty')) wrap.innerHTML = ''
    wrap.insertAdjacentHTML('beforeend', rowHtml({ monsterId: first.id }, wrap.children.length))
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-row]')
    if (!button) return
    button.closest('[data-encounter-row]')?.remove()
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  if (options.lockId || !idInput || !nameInput) return
  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  nameInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyEncounterId(nameInput.value)
    idTouched = false
  })
}

function readRows(form: HTMLFormElement): EncounterRow[] {
  return [...form.querySelectorAll<HTMLElement>('[data-encounter-row]')].flatMap((row) => {
    const monsterId = row.querySelector<HTMLSelectElement>('[data-field="monsterId"]')?.value.trim() ?? ''
    if (!monsterId) return []
    const rarityRaw = row.querySelector<HTMLSelectElement>('[data-field="rarity"]')?.value.trim() ?? ''
    const rarity = (SPAWN_RARITIES as readonly string[]).includes(rarityRaw) ? (rarityRaw as SpawnRarity) : undefined
    return [{ monsterId, rarity }]
  })
}

export function readEncounterForm(form: HTMLFormElement): EncounterTable {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!ENCOUNTER_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }
  const rows = readRows(form)
  if (rows.length === 0) {
    throw new Error('Add at least one monster.')
  }
  return {
    id,
    name: String(data.get('name') ?? '').trim() || id,
    summary: String(data.get('summary') ?? '').trim() || undefined,
    rows,
  }
}
