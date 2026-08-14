import { CLASSES, type ClassId } from '../data/classes'
import { applyEquipmentBonuses } from '../data/items/equipment'
import { CORE_STATS, STAT_LABELS, statSoftCap } from '../data/stats'
import { currentHp, currentSp } from '../data/vitals'
import type { Character } from '../storage/auth'
import type { PanelDefinition } from './PanelManager'
import {
  panelDivider,
  panelIdentity,
  panelNote,
  panelSection,
  resourceBar,
  statMeter,
} from './elements'

const CLASS_GLYPHS: Record<ClassId, string> = {
  peddler: '\u{1F9FA}',
  troubadour: '\u{1F3B5}',
  bandit: '\u{1F5E1}',
}

export class CharacterView {
  private character: Character
  private body: HTMLElement | null = null

  constructor(character: Character) {
    this.character = character
  }

  attach(body: HTMLElement): void {
    this.body = body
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
    defaultRect: { x: 16, y: 16, width: 264, height: 420 },
    minWidth: 220,
    minHeight: 200,
    render: (body) => view.attach(body),
  }
}

function renderCharacterPanel(body: HTMLElement, character: Character): void {
  const gameClass = CLASSES[character.classId]
  const cap = statSoftCap(character.level)
  const stats = applyEquipmentBonuses(character.stats, character.equipment)

  body.append(
    panelIdentity({
      glyph: CLASS_GLYPHS[character.classId],
      name: character.name,
      meta: `${gameClass.name} \u00B7 Level ${character.level} \u00B7 ${character.gold ?? 0}g`,
    }),
  )

  body.append(
    panelSection([
      resourceBar({
        kind: 'hp',
        label: 'HP',
        current: currentHp(character),
        max: stats.hp,
      }),
      resourceBar({
        kind: 'sp',
        label: 'SP',
        current: currentSp(character),
        max: stats.sp,
      }),
    ]),
  )

  body.append(panelDivider())

  body.append(
    panelSection(
      CORE_STATS.map((id) => statMeter(STAT_LABELS[id], stats[id], cap)),
    ),
  )

  body.append(panelDivider())

  body.append(
    panelSection(gameClass.advantages.map((advantage) => panelNote(advantage))),
  )
}
