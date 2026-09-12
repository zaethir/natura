import type { Character } from '../../storage/auth'
import { phaseForTicks } from '../../game/time'
import { questStageReached } from '../quests/progress'
import type { EventChoice } from '../world/types'
import type { NpcDef, NpcLine } from './types'

export function pickNpcLine(npc: NpcDef, character: Character): NpcLine {
  const phase = phaseForTicks(character.ticks ?? 0)
  const flags = character.flags
  const quests = character.quests

  for (const line of npc.lines) {
    if (line.phases?.length && !line.phases.includes(phase)) continue
    if (line.requireFlag && !flags?.[line.requireFlag]) continue
    if (line.hideWhenFlag && flags?.[line.hideWhenFlag]) continue
    if (line.requireQuestStage && !questStageReached(quests, line.requireQuestStage)) continue
    if (line.hideWhenQuestStage && questStageReached(quests, line.hideWhenQuestStage)) continue
    return line
  }

  return {
    text: `${npc.name} has nothing to say just now.`,
    choices: [{ label: 'Leave', action: { kind: 'close' } }],
  }
}

/** Adds Trade when the NPC owns a shop and the line does not already open one. */
export function withShopChoice(npc: NpcDef, choices: EventChoice[]): EventChoice[] {
  if (!npc.shopId) return choices
  if (choices.some((choice) => choice.action.kind === 'shop')) return choices
  return [...choices, { label: 'Trade', action: { kind: 'shop', shopId: npc.shopId } }]
}
