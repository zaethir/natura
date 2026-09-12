import { formatArc } from '../data/currency'
import { listNpcs } from '../data/npcs/catalog'
import { listItems } from '../data/items/catalog'
import { listMonsters } from '../data/monsters/catalog'
import { escapeHtml } from '../router'
import {
  OBJECTIVE_LABELS,
  QUEST_ID_PATTERN,
  QUEST_TRACK_LABELS,
  QUEST_TRACKS,
  slugifyQuestId,
  slugifyStageId,
  type QuestDef,
  type QuestObjectiveKind,
  type QuestStage,
  type QuestTrack,
} from '../data/quests/types'

export { QUEST_ID_PATTERN, slugifyQuestId }

const KINDS = Object.keys(OBJECTIVE_LABELS) as QuestObjectiveKind[]

function kindOptions(selected: QuestObjectiveKind): string {
  return KINDS.map(
    (kind) =>
      `<option value="${kind}" ${kind === selected ? 'selected' : ''}>${escapeHtml(OBJECTIVE_LABELS[kind])}</option>`,
  ).join('')
}

function targetList(kind: QuestObjectiveKind): string {
  if (kind === 'talk') {
    return listNpcs()
      .map((npc) => `<option value="${escapeHtml(npc.id)}">${escapeHtml(npc.name)} (${escapeHtml(npc.id)})</option>`)
      .join('')
  }
  if (kind === 'defeat') {
    return listMonsters()
      .map((monster) => `<option value="${escapeHtml(monster.id)}">${escapeHtml(monster.name)}</option>`)
      .join('')
  }
  if (kind === 'gather' || kind === 'deliver') {
    return listItems()
      .map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`)
      .join('')
  }
  return ''
}

function targetHint(kind: QuestObjectiveKind): string {
  switch (kind) {
    case 'talk':
      return 'NPC id from the NPC editor (preferred), or a map event id.'
    case 'defeat':
      return 'Monster id. Counts kills from scripted battles and random encounters.'
    case 'gather':
      return 'Item id. Advances automatically once the bag holds enough.'
    case 'deliver':
      return 'Item id to take from the bag. Completes when the player uses this quest event while holding enough.'
    case 'flag':
      return 'World flag name. Advances the moment the flag is set.'
  }
}

function stageRow(stage: QuestStage, index: number): string {
  const reward = stage.reward
  const rewardItems = (reward?.items ?? []).map((row) => `${row.itemId} | ${row.qty}`).join('\n')
  return `
    <fieldset class="item-bonuses editor-stage" data-quest-stage>
      <legend>Stage ${index + 1}</legend>
      <div class="item-form-grid">
        <label class="field">
          <span>Stage id</span>
          <input data-field="id" type="text" value="${escapeHtml(stage.id)}" />
        </label>
        <label class="field">
          <span>Label</span>
          <input data-field="label" type="text" value="${escapeHtml(stage.label)}" data-stage-label />
        </label>
        <label class="field item-form-wide">
          <span>Journal text</span>
          <textarea data-field="logText" rows="2">${escapeHtml(stage.logText)}</textarea>
        </label>
        <label class="field item-form-wide">
          <span>Objective</span>
          <select data-field="kind">${kindOptions(stage.objective.kind)}</select>
        </label>
        <label class="field">
          <span>Target id</span>
          <input data-field="targetId" type="text" value="${escapeHtml(stage.objective.targetId)}" list="target-list-${index}" />
          <datalist id="target-list-${index}">${targetList(stage.objective.kind)}</datalist>
          <small class="muted" data-target-hint>${escapeHtml(targetHint(stage.objective.kind))}</small>
        </label>
        <label class="field">
          <span>Count</span>
          <input data-field="count" type="number" min="1" value="${stage.objective.count ?? 1}" />
        </label>
        <label class="field">
          <span>Reward XP</span>
          <input data-field="xp" type="number" min="0" value="${reward?.xp ?? ''}" placeholder="0" />
        </label>
        <label class="field">
          <span>Reward copper</span>
          <input data-field="copper" type="number" min="0" value="${reward?.copper ?? ''}" placeholder="0" />
          <small class="muted">${escapeHtml(formatArc(reward?.copper ?? 0))} — 10c = 1s, 10s = 1g</small>
        </label>
        <label class="field item-form-wide">
          <span>Reward items</span>
          <textarea data-field="rewardItems" rows="2" placeholder="item_id | qty">${escapeHtml(rewardItems)}</textarea>
          <small class="muted">One per line. Paid when this stage completes.</small>
        </label>
      </div>
      <button type="button" class="btn btn-secondary btn-small" data-remove-stage>Remove stage</button>
    </fieldset>
  `
}

export function renderQuestFields(quest: QuestDef, options: { lockId: boolean }): string {
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(quest.id)}" ${options.lockId ? 'readonly' : ''} placeholder="rats_in_cellar" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename.'}</small>
      </label>
      <label class="field">
        <span>Title</span>
        <input name="title" type="text" value="${escapeHtml(quest.title)}" data-quest-title />
      </label>
      <label class="field">
        <span>Giver</span>
        <input name="giver" type="text" value="${escapeHtml(quest.giver)}" placeholder="Seymour Heerlez" />
      </label>
      <label class="field">
        <span>Track</span>
        <select name="track">
          ${QUEST_TRACKS.map(
            (track) =>
              `<option value="${track}" ${quest.track === track ? 'selected' : ''}>${escapeHtml(QUEST_TRACK_LABELS[track])}</option>`,
          ).join('')}
        </select>
      </label>
      <fieldset class="item-flags">
        <legend>Start</legend>
        <label class="toggle-field"><input type="checkbox" name="autoAccept" ${quest.autoAccept !== false ? 'checked' : ''} /><span>Talking to the first-stage NPC starts and completes that talk</span></label>
      </fieldset>
      <label class="field item-form-wide">
        <span>Summary</span>
        <textarea name="summary" rows="3">${escapeHtml(quest.summary)}</textarea>
      </label>
    </div>
    <div data-stage-rows>
      ${quest.stages.map((stage, index) => stageRow(stage, index)).join('')}
    </div>
    <button type="button" class="btn btn-secondary btn-small" data-add-stage>Add stage</button>
  `
}

export function bindQuestForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const titleInput = form.querySelector<HTMLInputElement>('[data-quest-title]')

  form.querySelector('[data-add-stage]')?.addEventListener('click', () => {
    const wrap = form.querySelector('[data-stage-rows]')
    if (!wrap) return
    const index = wrap.querySelectorAll('[data-quest-stage]').length
    wrap.insertAdjacentHTML(
      'beforeend',
      stageRow(
        {
          id: `stage_${index + 1}`,
          label: 'New stage',
          logText: '',
          objective: { kind: 'talk', targetId: '', count: 1 },
        },
        index,
      ),
    )
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-stage]')
    if (!button) return
    const wrap = form.querySelector('[data-stage-rows]')
    if ((wrap?.querySelectorAll('[data-quest-stage]').length ?? 0) <= 1) return
    button.closest('[data-quest-stage]')?.remove()
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('change', (event) => {
    const select = (event.target as HTMLElement).closest<HTMLSelectElement>('[data-field="kind"]')
    if (!select) return
    const stage = select.closest('[data-quest-stage]')
    const hint = stage?.querySelector('[data-target-hint]')
    const list = stage?.querySelector('datalist')
    const kind = select.value as QuestObjectiveKind
    if (hint) hint.textContent = targetHint(kind)
    if (list) list.innerHTML = targetList(kind)
  })

  if (options.lockId || !idInput || !titleInput) return
  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  titleInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyQuestId(titleInput.value)
    idTouched = false
  })

  form.addEventListener('input', (event) => {
    const label = (event.target as HTMLElement).closest<HTMLInputElement>('[data-stage-label]')
    if (!label) return
    const stage = label.closest('[data-quest-stage]')
    const idField = stage?.querySelector<HTMLInputElement>('[data-field="id"]')
    if (!idField || idField.dataset.touched === '1') return
    if (idField.value && idField.dataset.seeded === '1') return
    idField.value = slugifyStageId(label.value)
  })
  form.addEventListener('input', (event) => {
    const idField = (event.target as HTMLElement).closest<HTMLInputElement>('[data-field="id"]')
    if (idField) idField.dataset.touched = '1'
  })
}

function parseRewardItems(raw: string): Array<{ itemId: string; qty: number }> {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [itemId, qty] = line.split('|').map((part) => part.trim())
      return { itemId: itemId || 'trail_ration', qty: Math.max(1, Math.floor(Number(qty) || 1)) }
    })
}

function readStages(form: HTMLFormElement): QuestStage[] {
  return [...form.querySelectorAll<HTMLElement>('[data-quest-stage]')].map((row, index) => {
    const id = row.querySelector<HTMLInputElement>('[data-field="id"]')?.value.trim() || `stage_${index + 1}`
    const xp = Math.max(0, Math.floor(Number(row.querySelector<HTMLInputElement>('[data-field="xp"]')?.value) || 0))
    const copper = Math.max(0, Math.floor(Number(row.querySelector<HTMLInputElement>('[data-field="copper"]')?.value) || 0))
    const items = parseRewardItems(row.querySelector<HTMLTextAreaElement>('[data-field="rewardItems"]')?.value ?? '')
    const reward = xp || copper || items.length ? { xp: xp || undefined, copper: copper || undefined, items: items.length ? items : undefined } : undefined
    return {
      id,
      label: row.querySelector<HTMLInputElement>('[data-field="label"]')?.value.trim() || id,
      logText: row.querySelector<HTMLTextAreaElement>('[data-field="logText"]')?.value.trim() ?? '',
      objective: {
        kind: (row.querySelector<HTMLSelectElement>('[data-field="kind"]')?.value as QuestObjectiveKind) || 'talk',
        targetId: row.querySelector<HTMLInputElement>('[data-field="targetId"]')?.value.trim() ?? '',
        count: Math.max(1, Math.floor(Number(row.querySelector<HTMLInputElement>('[data-field="count"]')?.value) || 1)),
      },
      reward,
    }
  })
}

export function readQuestForm(form: HTMLFormElement): QuestDef {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!QUEST_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }
  const stages = readStages(form)
  if (!stages.length) throw new Error('A quest needs at least one stage.')
  return {
    id,
    title: String(data.get('title') ?? '').trim() || id,
    giver: String(data.get('giver') ?? '').trim(),
    summary: String(data.get('summary') ?? '').trim(),
    track: (String(data.get('track') ?? 'errand') as QuestTrack) || 'errand',
    autoAccept: form.querySelector<HTMLInputElement>('input[name="autoAccept"]')?.checked !== false,
    stages,
  }
}
