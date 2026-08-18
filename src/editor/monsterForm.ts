import { formatArc } from '../data/currency'
import { isDiceExpr } from '../data/dice'
import { listEncounterTables } from '../data/encounters/catalog'
import {
  ENEMY_MOVE_LABELS,
  SPAWN_RARITIES,
  SPAWN_RARITY_HINT,
  SPAWN_RARITY_LABELS,
  type EnemyMoveId,
  type MonsterDef,
  type MonsterMove,
  type SpawnRarity,
} from '../data/monsters/types'
import type { LootEntry } from '../data/items/types'
import { escapeHtml } from '../router'

export const MONSTER_ID_PATTERN = /^[a-z][a-z0-9_]*$/

const MOVE_IDS: EnemyMoveId[] = ['strike', 'spit', 'idle']

export function slugifyMonsterId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return 'monster'
  if (/^[0-9]/.test(slug)) return `monster_${slug}`
  return slug
}

export function blankMonster(): MonsterDef {
  return {
    id: '',
    name: '',
    glyph: '💀',
    rarity: 'common',
    hp: 16,
    str: 4,
    agi: 5,
    toughness: 3,
    will: 2,
    speed: 4,
    evade: 12,
    xp: 12,
    copper: 2,
    damage: '1d4',
    moves: [{ id: 'strike', weight: 1 }],
    drops: [],
  }
}

export function duplicateMonster(source: MonsterDef, id: string, name: string): MonsterDef {
  return {
    ...structuredClone(source),
    id,
    name,
  }
}

function serializeDrops(drops: LootEntry[]): string {
  return drops.map((row) => `${row.itemId} | ${row.faceMin}-${row.faceMax} | ${row.qty}`).join('\n')
}

function parseDrops(raw: string): LootEntry[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [itemId, faces, qty] = line.split('|').map((part) => part.trim())
      const [minRaw, maxRaw] = (faces ?? '1-20').split('-').map((part) => part.trim())
      let faceMin = Math.max(1, Math.min(20, Math.floor(Number(minRaw) || 1)))
      let faceMax = Math.max(1, Math.min(20, Math.floor(Number(maxRaw) || 20)))
      if (faceMin > faceMax) {
        const swap = faceMin
        faceMin = faceMax
        faceMax = swap
      }
      const quantity = qty || '1'
      return {
        itemId: itemId || 'old_bone',
        faceMin,
        faceMax,
        qty: isDiceExpr(quantity) ? quantity : '1',
      }
    })
}

function moveWeight(moves: MonsterMove[], id: EnemyMoveId): number {
  return moves.find((move) => move.id === id)?.weight ?? 0
}

export function renderMonsterFields(monster: MonsterDef, options: { lockId: boolean }): string {
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(monster.id)}" ${options.lockId ? 'readonly' : ''} placeholder="skeleton" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename.'}</small>
      </label>
      <label class="field">
        <span>Name</span>
        <input name="name" type="text" value="${escapeHtml(monster.name)}" placeholder="Skeleton" data-monster-name />
      </label>
      <label class="field">
        <span>Glyph</span>
        <span class="item-glyph-row">
          <span class="item-glyph-preview" data-glyph-preview>${escapeHtml(monster.glyph)}</span>
          <input name="glyph" type="text" value="${escapeHtml(monster.glyph)}" maxlength="8" data-monster-glyph />
        </span>
        <small class="muted">Type or paste any emoji.</small>
      </label>
      <label class="field">
        <span>Spawn rarity</span>
        <select name="rarity">
          ${SPAWN_RARITIES.map(
            (rarity) =>
              `<option value="${rarity}" ${monster.rarity === rarity ? 'selected' : ''}>${SPAWN_RARITY_LABELS[rarity]} — ${SPAWN_RARITY_HINT[rarity]}</option>`,
          ).join('')}
        </select>
        <small class="muted">Area tables use this unless a table row overrides it. Mythic is four d20s: 20, 20, 20, then 5+ (1 in 10,000).</small>
      </label>
      <fieldset class="item-flags item-form-wide">
        <legend>Appears in</legend>
        <div class="item-bonus-grid">
          ${
            listEncounterTables()
              .map((table) => {
                const checked = table.rows.some((row) => row.monsterId === monster.id)
                return `<label class="toggle-field"><input type="checkbox" data-area-table value="${escapeHtml(table.id)}" ${checked ? 'checked' : ''} /><span>${escapeHtml(table.name)}</span></label>`
              })
              .join('') || '<p class="muted">No area tables yet. Add one in the Encounter editor.</p>'
          }
        </div>
        <small class="muted">Checking a table adds this monster to it. Spawn rate still comes from rarity.</small>
      </fieldset>
      <label class="field">
        <span>HP</span>
        <input name="hp" type="number" min="1" value="${monster.hp}" />
      </label>
      <label class="field">
        <span>Strength</span>
        <input name="str" type="number" min="0" value="${monster.str}" />
      </label>
      <label class="field">
        <span>Agility</span>
        <input name="agi" type="number" min="0" value="${monster.agi}" />
      </label>
      <label class="field">
        <span>Toughness</span>
        <input name="toughness" type="number" min="0" value="${monster.toughness}" />
      </label>
      <label class="field">
        <span>Will</span>
        <input name="will" type="number" min="0" value="${monster.will}" />
      </label>
      <label class="field">
        <span>Speed</span>
        <input name="speed" type="number" min="0" value="${monster.speed}" />
      </label>
      <label class="field">
        <span>Evade</span>
        <input name="evade" type="number" min="1" value="${monster.evade}" />
        <small class="muted">Hit DC for d20 + agility.</small>
      </label>
      <label class="field">
        <span>XP</span>
        <input name="xp" type="number" min="0" value="${monster.xp}" />
      </label>
      <label class="field">
        <span>Copper drop</span>
        <input name="copper" type="number" min="0" value="${monster.copper ?? 0}" data-copper-drop />
        <small class="muted" data-copper-preview>${escapeHtml(formatArc(monster.copper ?? 0))} — 10c = 1s, 10s = 1g</small>
      </label>
      <label class="field">
        <span>Damage</span>
        <input name="damage" type="text" value="${escapeHtml(monster.damage)}" placeholder="1d6" />
      </label>
      <label class="field">
        <span>Spit damage</span>
        <input name="spitDamage" type="text" value="${escapeHtml(monster.spitDamage ?? '')}" placeholder="1d3" />
        <small class="muted">Only used if spit weight is above 0.</small>
      </label>
      <fieldset class="item-flags item-form-wide">
        <legend>Move weights</legend>
        <div class="item-bonus-grid">
          ${MOVE_IDS.map(
            (id) => `
              <label class="field">
                <span>${ENEMY_MOVE_LABELS[id]}</span>
                <input name="move_${id}" type="number" min="0" value="${moveWeight(monster.moves, id)}" />
              </label>
            `,
          ).join('')}
        </div>
        <small class="muted">Weight 0 omits the move. Higher weights are more likely.</small>
      </fieldset>
      <label class="field item-form-wide">
        <span>Drops</span>
        <textarea name="drops" rows="5">${escapeHtml(serializeDrops(monster.drops))}</textarea>
        <small class="muted">One per line: item_id | faceMin-faceMax | qty. Qty can be 1 or 1d3.</small>
      </label>
    </div>
  `
}

export function bindMonsterForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const nameInput = form.querySelector<HTMLInputElement>('[data-monster-name]')
  const glyphInput = form.querySelector<HTMLInputElement>('[data-monster-glyph]')
  const preview = form.querySelector<HTMLElement>('[data-glyph-preview]')

  glyphInput?.addEventListener('input', () => {
    if (preview) preview.textContent = glyphInput.value || '·'
  })

  const copperInput = form.querySelector<HTMLInputElement>('[data-copper-drop]')
  const copperPreview = form.querySelector<HTMLElement>('[data-copper-preview]')
  copperInput?.addEventListener('input', () => {
    if (copperPreview) copperPreview.textContent = `${formatArc(Number(copperInput.value) || 0)} — 10c = 1s, 10s = 1g`
  })

  if (options.lockId || !idInput || !nameInput) return

  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  nameInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyMonsterId(nameInput.value)
    idTouched = false
  })
}

export function readMonsterForm(form: HTMLFormElement): MonsterDef {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!MONSTER_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }

  const moves: MonsterMove[] = MOVE_IDS.flatMap((moveId) => {
    const weight = Math.max(0, Math.floor(Number(data.get(`move_${moveId}`)) || 0))
    return weight > 0 ? [{ id: moveId, weight }] : []
  })

  const spitDamage = String(data.get('spitDamage') ?? '').trim()

  return {
    id,
    name: String(data.get('name') ?? '').trim() || id,
    glyph: String(data.get('glyph') ?? '').trim() || '·',
    rarity: (SPAWN_RARITIES.includes(String(data.get('rarity') ?? '') as SpawnRarity)
      ? (String(data.get('rarity')) as SpawnRarity)
      : 'common'),
    hp: Math.max(1, Math.floor(Number(data.get('hp')) || 1)),
    str: Math.max(0, Math.floor(Number(data.get('str')) || 0)),
    agi: Math.max(0, Math.floor(Number(data.get('agi')) || 0)),
    toughness: Math.max(0, Math.floor(Number(data.get('toughness')) || 0)),
    will: Math.max(0, Math.floor(Number(data.get('will')) || 0)),
    speed: Math.max(0, Math.floor(Number(data.get('speed')) || 0)),
    evade: Math.max(1, Math.floor(Number(data.get('evade')) || 10)),
    xp: Math.max(0, Math.floor(Number(data.get('xp')) || 0)),
    copper: Math.max(0, Math.floor(Number(data.get('copper')) || 0)) || undefined,
    damage: String(data.get('damage') ?? '').trim() || '1d4',
    spitDamage: spitDamage || undefined,
    moves: moves.length ? moves : [{ id: 'strike', weight: 1 }],
    drops: parseDrops(String(data.get('drops') ?? '')),
  }
}
