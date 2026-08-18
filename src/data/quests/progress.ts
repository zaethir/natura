import { formatArc, purseCopper } from '../currency'
import { getItem } from '../items/catalog'
import { addToInventory, bagCapacity, countItem, removeItemQty } from '../items/inventory'
import type { InventoryEntry } from '../items/types'
import { applyXp } from '../vitals'
import type { Character } from '../../storage/auth'
import { getQuest, listQuests } from './catalog'
import {
  currentStage,
  type QuestDef,
  type QuestProgress,
  type QuestReward,
  type QuestStage,
} from './types'

export interface QuestMutation {
  quests: Record<string, QuestProgress>
  inventory?: InventoryEntry[]
  copper?: number
  xpPatch?: Pick<Character, 'xp' | 'level' | 'stats' | 'hp' | 'sp'>
  messages: string[]
}

function cloneQuests(character: Character): Record<string, QuestProgress> {
  const source = character.quests ?? {}
  const next: Record<string, QuestProgress> = {}
  for (const [id, progress] of Object.entries(source)) {
    next[id] = {
      stageId: progress.stageId,
      done: progress.done,
      counts: progress.counts ? { ...progress.counts } : undefined,
    }
  }
  return next
}

function applyReward(
  character: Character,
  reward: QuestReward | undefined,
  inventory: InventoryEntry[] | undefined,
): Pick<QuestMutation, 'inventory' | 'copper' | 'xpPatch' | 'messages'> {
  if (!reward) return { messages: [] }
  const messages: string[] = []
  let bag = inventory ?? character.inventory ?? []
  let copper: number | undefined

  if (reward.copper) {
    copper = purseCopper(character) + reward.copper
    messages.push(`Quest reward: ${formatArc(reward.copper)}.`)
  }

  if (reward.items) {
    const capacity = bagCapacity(character.bagCapacity)
    for (const row of reward.items) {
      const result = addToInventory(bag, row.itemId, row.qty, capacity)
      bag = result.inventory
      const item = getItem(row.itemId)
      if (result.added) messages.push(`Quest reward: ${item?.name ?? row.itemId} ×${result.added}.`)
      if (result.leftover) messages.push(`No bag space for ${item?.name ?? row.itemId}.`)
    }
  }

  let xpPatch: QuestMutation['xpPatch']
  if (reward.xp) {
    const leveled = applyXp(character, reward.xp)
    xpPatch = {
      xp: leveled.xp,
      level: leveled.level,
      stats: leveled.stats,
      hp: leveled.hp,
      sp: leveled.sp,
    }
    messages.push(
      leveled.gained
        ? `Quest reward: ${reward.xp} experience. You reach level ${leveled.level}.`
        : `Quest reward: ${reward.xp} experience.`,
    )
  }

  return {
    inventory: reward.items ? bag : undefined,
    copper,
    xpPatch,
    messages,
  }
}

function completeStage(
  character: Character,
  quest: QuestDef,
  progress: QuestProgress,
  inventory: InventoryEntry[] | undefined,
): QuestMutation {
  const stage = currentStage(quest, progress)
  const quests = cloneQuests(character)
  const live = quests[quest.id] ?? progress
  const rewardBits = applyReward(character, stage?.reward, inventory)
  const index = quest.stages.findIndex((entry) => entry.id === live.stageId)
  const next = quest.stages[index + 1]
  if (next) {
    live.stageId = next.id
    live.counts = undefined
    live.done = undefined
  } else {
    live.done = true
  }
  quests[quest.id] = live
  const messages = [
    stage ? `Quest updated: ${quest.title} — ${next ? next.label : 'complete'}.` : `Quest complete: ${quest.title}.`,
    ...rewardBits.messages,
  ]
  if (!next) messages.unshift(`You finish ${quest.title}.`)
  return { quests, ...rewardBits, messages }
}

function objectiveMet(
  character: Character,
  stage: QuestStage,
  progress: QuestProgress,
  inventory: InventoryEntry[],
  context: { eventId?: string; monsterId?: string; questBound?: boolean },
): { met: boolean; consume?: number } {
  const { objective } = stage
  const need = objective.count ?? 1
  switch (objective.kind) {
    case 'talk':
      return { met: Boolean(context.eventId) && context.eventId === objective.targetId }
    case 'defeat':
      return {
        met:
          Boolean(context.monsterId) &&
          context.monsterId === objective.targetId &&
          (progress.counts?.[objective.targetId] ?? 0) >= need,
      }
    case 'gather':
      return { met: countItem(inventory, objective.targetId) >= need }
    case 'deliver':
      return {
        met: Boolean(context.questBound) && countItem(inventory, objective.targetId) >= need,
        consume: need,
      }
    case 'flag':
      return { met: character.flags?.[objective.targetId] === true }
    default:
      return { met: false }
  }
}

function bumpKill(progress: QuestProgress, monsterId: string): void {
  const counts = { ...(progress.counts ?? {}) }
  counts[monsterId] = (counts[monsterId] ?? 0) + 1
  progress.counts = counts
}

function mergeMutation(base: QuestMutation, extra: QuestMutation): QuestMutation {
  return {
    quests: extra.quests,
    inventory: extra.inventory ?? base.inventory,
    copper: extra.copper ?? base.copper,
    xpPatch: extra.xpPatch ?? base.xpPatch,
    messages: [...base.messages, ...extra.messages],
  }
}

export function handleQuestTalk(character: Character, eventId: string, questId?: string): QuestMutation | null {
  let working = character
  let result: QuestMutation | null = null
  const pool = (questId ? [getQuest(questId)] : listQuests()).filter((quest): quest is QuestDef => Boolean(quest))

  for (const quest of pool) {
    const snapshot = cloneQuests(working)
    let progress = snapshot[quest.id]
    if (!progress) {
      const first = quest.stages[0]
      if (first.objective.kind !== 'talk' || first.objective.targetId !== eventId) continue
      progress = { stageId: first.id }
      snapshot[quest.id] = progress
      working = { ...working, quests: snapshot }
      result = result
        ? mergeMutation(result, { quests: snapshot, messages: [`Quest started: ${quest.title}.`] })
        : { quests: snapshot, messages: [`Quest started: ${quest.title}.`] }
      if (!quest.autoAccept) continue
    }
    if (progress.done) continue
    const stage = currentStage(quest, progress)
    if (!stage) continue
    const bag = working.inventory ?? []
    const check = objectiveMet(working, stage, progress, bag, {
      eventId,
      questBound: Boolean(questId),
    })
    if (!check.met) continue
    const nextBag = check.consume ? removeItemQty(bag, stage.objective.targetId, check.consume) : bag
    const completed = completeStage({ ...working, quests: snapshot }, quest, progress, nextBag)
    if (check.consume) completed.inventory = nextBag
    result = result ? mergeMutation(result, completed) : completed
    working = { ...working, quests: completed.quests, inventory: completed.inventory ?? nextBag }
  }

  return result
}

export function handleQuestKill(character: Character, monsterId: string): QuestMutation | null {
  const quests = cloneQuests(character)
  let changed = false
  let result: QuestMutation | null = null
  let working: Character = { ...character, quests }

  for (const quest of listQuests()) {
    const progress = quests[quest.id]
    if (!progress || progress.done) continue
    const stage = currentStage(quest, progress)
    if (!stage || stage.objective.kind !== 'defeat' || stage.objective.targetId !== monsterId) continue
    bumpKill(progress, monsterId)
    changed = true
    const check = objectiveMet(working, stage, progress, working.inventory ?? [], { monsterId })
    if (!check.met) continue
    const completed = completeStage(working, quest, progress, working.inventory)
    result = result ? mergeMutation(result, completed) : completed
    working = { ...working, quests: completed.quests }
    Object.assign(quests, completed.quests)
  }

  if (result) return result
  if (changed) return { quests, messages: [] }
  return null
}

export function handleQuestInventory(character: Character): QuestMutation | null {
  const inventory = character.inventory ?? []
  let result: QuestMutation | null = null
  let working = character

  for (const quest of listQuests()) {
    const progress = (working.quests ?? {})[quest.id]
    if (!progress || progress.done) continue
    const stage = currentStage(quest, progress)
    if (!stage || stage.objective.kind !== 'gather') continue
    const check = objectiveMet(working, stage, progress, inventory, {})
    if (!check.met) continue
    const completed = completeStage(working, quest, progress, inventory)
    result = result ? mergeMutation(result, completed) : completed
    working = { ...working, quests: completed.quests }
  }

  return result
}

export function handleQuestFlags(character: Character): QuestMutation | null {
  let result: QuestMutation | null = null
  let working = character

  for (const quest of listQuests()) {
    const progress = (working.quests ?? {})[quest.id]
    if (!progress || progress.done) continue
    const stage = currentStage(quest, progress)
    if (!stage || stage.objective.kind !== 'flag') continue
    if (character.flags?.[stage.objective.targetId] !== true) continue
    const completed = completeStage(working, quest, progress, working.inventory)
    result = result ? mergeMutation(result, completed) : completed
    working = { ...working, quests: completed.quests }
  }

  return result
}

export function questStatusLine(quest: QuestDef, progress: QuestProgress | undefined): string {
  if (!progress) return 'Not started'
  if (progress.done) return 'Complete'
  const stage = currentStage(quest, progress)
  return stage?.label ?? progress.stageId
}

/** Spec: `questId`, `questId:stageId`, or `questId:done`. */
export function questStageReached(
  quests: Record<string, QuestProgress> | undefined,
  spec: string | undefined,
): boolean {
  if (!spec) return false
  const [questId, stageId] = spec.split(':').map((part) => part.trim())
  const progress = quests?.[questId]
  if (!progress) return false
  if (!stageId) return true
  if (stageId === 'done') return progress.done === true
  if (progress.done) return true
  const quest = getQuest(questId)
  if (!quest) return progress.stageId === stageId
  const want = quest.stages.findIndex((stage) => stage.id === stageId)
  const have = quest.stages.findIndex((stage) => stage.id === progress.stageId)
  if (want < 0) return progress.stageId === stageId
  return have >= want
}
