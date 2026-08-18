import { CLASSES } from '../data/classes'
import { purseArclight, purseCopper } from '../data/currency'
import { applyEquipmentBonuses } from '../data/items/equipment'
import { SKILL_IDS, SKILL_LABELS, skillRank } from '../data/skills'
import { CORE_STATS, STAT_LABELS, statSoftCap } from '../data/stats'
import { currentHp, currentSp, currentXp, xpToNext } from '../data/vitals'
import { getGameMap } from '../game/mapRegistry'
import type { Character } from '../storage/auth'
import { purseCoinsHtml } from './coins'
import type { PanelDefinition } from './PanelManager'
import { panelDivider, panelSection, resourceBar, spriteWell, statMeter } from './elements'

export class CharacterView {
  private character: Character
  private body: HTMLElement | null = null

  constructor(character: Character) {
    this.character = character
  }

  attach(body: HTMLElement): void {
    this.body = body
    body.classList.add('is-character')
    this.paint()
  }

  setCharacter(character: Character): void {
    this.character = character
    this.paint()
  }

  private paint(): void {
    if (!this.body) return
    this.body.replaceChildren()
    renderCharacterPanel(this.body, this.character)
  }
}

export function characterPanelDefinition(view: CharacterView): PanelDefinition {
  return {
    id: 'character',
    title: 'Character',
    defaultRect: { x: 16, y: 16, width: 264, height: 460 },
    minWidth: 220,
    minHeight: 200,
    render: (body) => view.attach(body),
  }
}

function renderCharacterPanel(body: HTMLElement, character: Character): void {
  const gameClass = CLASSES[character.classId]
  const cap = statSoftCap(character.level)
  const stats = applyEquipmentBonuses(character.stats, character.equipment)
  const location = getGameMap(character.position?.mapId ?? '')?.name ?? 'Moss Clearing'
  const ranks = SKILL_IDS.map((id) => `${SKILL_LABELS[id]} ${skillRank(character.skills, id)}`).join(' · ')

  const identity = document.createElement('div')
  identity.className = 'panel-identity'
  const text = document.createElement('div')
  const name = document.createElement('div')
  name.className = 'panel-identity-name'
  name.textContent = character.name
  const meta = document.createElement('div')
  meta.className = 'panel-identity-meta'
  meta.textContent = `${gameClass.name} · Level ${character.level}`
  const place = document.createElement('div')
  place.className = 'panel-identity-place'
  place.textContent = location
  text.append(name, meta, place)
  identity.append(spriteWell(), text)
  body.append(identity)

  body.append(
    panelSection([
      resourceBar({ kind: 'hp', label: 'HP', current: currentHp(character), max: stats.hp }),
      resourceBar({ kind: 'sp', label: 'SP', current: currentSp(character), max: stats.sp }),
      resourceBar({ kind: 'xp', label: 'XP', current: currentXp(character), max: xpToNext(character.level) }),
    ]),
  )

  body.append(panelDivider())

  const rankBlock = document.createElement('div')
  rankBlock.className = 'panel-section'
  const kicker = document.createElement('h3')
  kicker.className = 'panel-kicker'
  kicker.textContent = 'Ranks'
  const rankLine = document.createElement('p')
  rankLine.className = 'panel-note'
  rankLine.textContent = ranks
  rankBlock.append(kicker, rankLine)
  body.append(rankBlock)

  body.append(panelDivider())

  body.append(panelSection(CORE_STATS.map((id) => statMeter(STAT_LABELS[id], stats[id], cap))))

  body.append(panelDivider())

  const purse = document.createElement('div')
  purse.className = 'character-purse'
  purse.innerHTML = purseCoinsHtml(purseCopper(character), purseArclight(character))
  body.append(purse)
}
