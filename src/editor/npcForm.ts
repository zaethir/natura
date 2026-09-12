import { DAY_PHASES, type DayPhase } from '../game/time'
import { NPC_SPRITES } from '../data/world/builtinAssets'
import { listQuests } from '../data/quests/catalog'
import { listShops } from '../data/shops/catalog'
import {
  DAY_PHASE_LABELS,
  NPC_ID_PATTERN,
  slugifyNpcId,
  type NpcDef,
  type NpcLine,
} from '../data/npcs/types'
import { escapeHtml } from '../router'
import { CHOICE_HINT, parseChoices, serializeChoices } from './eventForms'
import { questStageSelectHtml } from './questStageOptions'

export { NPC_ID_PATTERN, slugifyNpcId }

function spriteOptions(selected: string): string {
  return NPC_SPRITES.map(
    (asset) =>
      `<option value="${escapeHtml(asset.id)}" ${asset.id === selected ? 'selected' : ''}>${escapeHtml(asset.name)} (${escapeHtml(asset.id)})</option>`,
  ).join('')
}

function shopOptions(selected: string): string {
  const shops = listShops()
  return [
    `<option value="" ${selected ? '' : 'selected'}>None</option>`,
    ...shops.map(
      (shop) =>
        `<option value="${escapeHtml(shop.id)}" ${shop.id === selected ? 'selected' : ''}>${escapeHtml(shop.merchantName)} — ${escapeHtml(shop.name)}</option>`,
    ),
  ].join('')
}

function phaseBoxes(selected: string[] | undefined): string {
  return DAY_PHASES.map((phase) => {
    const checked = !selected?.length || selected.includes(phase)
    return `<label class="toggle-field"><input type="checkbox" data-field="phase" data-phase="${phase}" ${checked ? 'checked' : ''} /><span>${escapeHtml(DAY_PHASE_LABELS[phase])}</span></label>`
  }).join('')
}

function lineRow(line: NpcLine, index: number): string {
  const allPhases = !line.phases?.length
  return `
    <fieldset class="item-bonuses editor-stage" data-npc-line>
      <legend>Line ${index + 1}</legend>
      <div class="item-form-grid">
        <label class="field item-form-wide">
          <span>Spoken text</span>
          <textarea data-field="text" rows="4">${escapeHtml(line.text)}</textarea>
          <small class="muted">First matching line wins. Put time-of-day lines above the all-hours fallback.</small>
        </label>
        <fieldset class="item-flags item-form-wide">
          <legend>Time of day</legend>
          <label class="toggle-field"><input type="checkbox" data-field="allPhases" ${allPhases ? 'checked' : ''} /><span>Any hour</span></label>
          <div class="npc-phase-grid" data-phase-grid ${allPhases ? 'hidden' : ''}>
            ${phaseBoxes(line.phases)}
          </div>
        </fieldset>
        <label class="field">
          <span>Require quest stage</span>
          <select data-field="requireQuestStage">${questStageSelectHtml(line.requireQuestStage ?? '')}</select>
          <small class="muted">Line stays silent until this journal point.</small>
        </label>
        <label class="field">
          <span>Hide when quest stage</span>
          <select data-field="hideWhenQuestStage">${questStageSelectHtml(line.hideWhenQuestStage ?? '')}</select>
        </label>
        <label class="field">
          <span>Require flag</span>
          <input data-field="requireFlag" type="text" value="${escapeHtml(line.requireFlag ?? '')}" />
        </label>
        <label class="field">
          <span>Hide when flag</span>
          <input data-field="hideWhenFlag" type="text" value="${escapeHtml(line.hideWhenFlag ?? '')}" />
        </label>
        <label class="field item-form-wide">
          <span>Choices</span>
          <textarea data-field="choices" rows="5">${escapeHtml(serializeChoices(line.choices))}</textarea>
          <small class="muted">${escapeHtml(CHOICE_HINT)}</small>
        </label>
      </div>
      <button type="button" class="btn btn-secondary btn-small" data-remove-line>Remove line</button>
    </fieldset>
  `
}

function questBoxes(selected: string[] | undefined): string {
  const quests = listQuests()
  if (quests.length === 0) {
    return `<p class="muted">No quests yet. Make one in the Quest editor, then come back.</p>`
  }
  return quests
    .map((quest) => {
      const checked = selected?.includes(quest.id)
      return `<label class="toggle-field"><input type="checkbox" name="questIds" value="${escapeHtml(quest.id)}" ${checked ? 'checked' : ''} /><span>${escapeHtml(quest.title)} <span class="muted">(${escapeHtml(quest.id)})</span></span></label>`
    })
    .join('')
}

export function renderNpcFields(npc: NpcDef, options: { lockId: boolean }): string {
  return `
    <div class="item-form-grid">
      <label class="field">
        <span>Id</span>
        <input name="id" type="text" value="${escapeHtml(npc.id)}" ${options.lockId ? 'readonly' : ''} placeholder="lindon_forrest" />
        <small class="muted">${options.lockId ? 'Locked after the first save — the filename is the id. Map events and talk-quest targets use this.' : 'Lowercase letters, numbers, underscores. Becomes the JSON filename and the talk-quest target.'}</small>
      </label>
      <label class="field">
        <span>Name</span>
        <input name="name" type="text" value="${escapeHtml(npc.name)}" placeholder="Lindon Forrest" data-npc-name />
      </label>
      <label class="field">
        <span>Title</span>
        <input name="title" type="text" value="${escapeHtml(npc.title ?? '')}" placeholder="Captain" />
        <small class="muted">Shown under the name in the talk box.</small>
      </label>
      <label class="field">
        <span>Portrait glyph</span>
        <div class="item-glyph-row">
          <span class="item-glyph-preview" data-portrait-preview>${escapeHtml(npc.portrait)}</span>
          <input name="portrait" type="text" value="${escapeHtml(npc.portrait)}" maxlength="8" data-portrait-input />
        </div>
        <small class="muted">Talk box and shop stall share this face.</small>
      </label>
      <label class="field">
        <span>World sprite</span>
        <select name="spriteId">${spriteOptions(npc.spriteId)}</select>
        <small class="muted">Every placement of this person uses this sprite.</small>
      </label>
      <label class="field">
        <span>Linked shop</span>
        <select name="shopId">${shopOptions(npc.shopId ?? '')}</select>
        <small class="muted">Adds a Trade choice automatically if the line does not already open a stall.</small>
      </label>
      <fieldset class="item-flags item-form-wide">
        <legend>Linked quests</legend>
        <small class="muted">Talking to this person counts as the talk target for these quest ids. Use the same id in a quest stage’s Talk target.</small>
        ${questBoxes(npc.questIds)}
      </fieldset>
    </div>
    <div data-line-rows>
      ${npc.lines.map((line, index) => lineRow(line, index)).join('')}
    </div>
    <button type="button" class="btn btn-secondary btn-small" data-add-line>Add dialogue line</button>
  `
}

export function bindNpcForm(form: HTMLFormElement, options: { lockId: boolean }): void {
  const idInput = form.querySelector<HTMLInputElement>('input[name="id"]')
  const nameInput = form.querySelector<HTMLInputElement>('[data-npc-name]')
  const portraitInput = form.querySelector<HTMLInputElement>('[data-portrait-input]')
  const portraitPreview = form.querySelector<HTMLElement>('[data-portrait-preview]')

  form.querySelector('[data-add-line]')?.addEventListener('click', () => {
    const wrap = form.querySelector('[data-line-rows]')
    if (!wrap) return
    const index = wrap.querySelectorAll('[data-npc-line]').length
    wrap.insertAdjacentHTML(
      'beforeend',
      lineRow(
        {
          text: 'They look at you, waiting.',
          choices: [{ label: 'Leave', action: { kind: 'close' } }],
        },
        index,
      ),
    )
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-line]')
    if (!button) return
    const wrap = form.querySelector('[data-line-rows]')
    if ((wrap?.querySelectorAll('[data-npc-line]').length ?? 0) <= 1) return
    button.closest('[data-npc-line]')?.remove()
    form.dispatchEvent(new Event('input', { bubbles: true }))
  })

  form.addEventListener('change', (event) => {
    const all = (event.target as HTMLElement).closest<HTMLInputElement>('[data-field="allPhases"]')
    if (!all) return
    const line = all.closest('[data-npc-line]')
    const grid = line?.querySelector<HTMLElement>('[data-phase-grid]')
    if (grid) grid.hidden = all.checked
  })

  portraitInput?.addEventListener('input', () => {
    if (portraitPreview) portraitPreview.textContent = portraitInput.value || '·'
  })

  if (options.lockId || !idInput || !nameInput) return
  let idTouched = Boolean(idInput.value)
  idInput.addEventListener('input', () => {
    idTouched = true
  })
  nameInput.addEventListener('input', () => {
    if (idTouched && idInput.value) return
    idInput.value = slugifyNpcId(nameInput.value)
    idTouched = false
  })
}

function readLines(form: HTMLFormElement): NpcLine[] {
  return [...form.querySelectorAll<HTMLElement>('[data-npc-line]')].map((row) => {
    const allPhases = row.querySelector<HTMLInputElement>('[data-field="allPhases"]')?.checked !== false
    const phases = allPhases
      ? undefined
      : [...row.querySelectorAll<HTMLInputElement>('[data-field="phase"]:checked')]
          .map((input) => input.dataset.phase)
          .filter((phase): phase is DayPhase => (DAY_PHASES as string[]).includes(phase ?? ''))
    const text = row.querySelector<HTMLTextAreaElement>('[data-field="text"]')?.value.trim() ?? ''
    const choices = parseChoices(row.querySelector<HTMLTextAreaElement>('[data-field="choices"]')?.value ?? '')
    return {
      text: text || 'They look at you, waiting.',
      phases: phases?.length ? phases : undefined,
      requireFlag: row.querySelector<HTMLInputElement>('[data-field="requireFlag"]')?.value.trim() || undefined,
      hideWhenFlag: row.querySelector<HTMLInputElement>('[data-field="hideWhenFlag"]')?.value.trim() || undefined,
      requireQuestStage:
        row.querySelector<HTMLSelectElement>('[data-field="requireQuestStage"]')?.value.trim() || undefined,
      hideWhenQuestStage:
        row.querySelector<HTMLSelectElement>('[data-field="hideWhenQuestStage"]')?.value.trim() || undefined,
      choices: choices.length ? choices : [{ label: 'Leave', action: { kind: 'close' } }],
    }
  })
}

export function readNpcForm(form: HTMLFormElement): NpcDef {
  const data = new FormData(form)
  const id = String(data.get('id') ?? '').trim()
  if (!NPC_ID_PATTERN.test(id)) {
    throw new Error('Id must start with a letter and use only lowercase letters, numbers, and underscores.')
  }
  const lines = readLines(form)
  if (!lines.length) throw new Error('An NPC needs at least one dialogue line.')
  const questIds = [...form.querySelectorAll<HTMLInputElement>('input[name="questIds"]:checked')].map(
    (input) => input.value,
  )
  return {
    id,
    name: String(data.get('name') ?? '').trim() || id,
    title: String(data.get('title') ?? '').trim() || undefined,
    portrait: String(data.get('portrait') ?? '').trim() || '🧑',
    spriteId: String(data.get('spriteId') ?? '').trim() || 'npc:villager',
    shopId: String(data.get('shopId') ?? '').trim() || undefined,
    questIds: questIds.length ? questIds : undefined,
    lines,
  }
}
