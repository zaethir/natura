import { normalizeQuest, type QuestDef } from './types'

const QUEST_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, QuestDef>()

for (const [path, module] of Object.entries(QUEST_MODULES)) {
  try {
    const quest = normalizeQuest(module.default)
    FROM_DISK.set(quest.id, quest)
  } catch (error) {
    console.warn(`Skipped quest file ${path}:`, error)
  }
}

const overlay = new Map<string, QuestDef>()

function merged(): Map<string, QuestDef> {
  const byId = new Map(FROM_DISK)
  for (const [id, quest] of overlay) byId.set(id, quest)
  return byId
}

export function getQuest(id: string): QuestDef | undefined {
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listQuests(): QuestDef[] {
  return [...merged().values()].sort((a, b) => a.title.localeCompare(b.title))
}

export function rememberQuest(quest: QuestDef): void {
  overlay.set(quest.id, quest)
}

export function forgetQuest(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}
