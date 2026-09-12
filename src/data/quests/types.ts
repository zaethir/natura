export const QUEST_ID_PATTERN = /^[a-z][a-z0-9_]*$/

export type QuestObjectiveKind = 'talk' | 'defeat' | 'gather' | 'deliver' | 'flag'

export const OBJECTIVE_LABELS: Record<QuestObjectiveKind, string> = {
  talk: 'Talk — speak to an NPC (use their NPC id)',
  defeat: 'Defeat — kill a monster (scripted or random)',
  gather: 'Gather — hold N of an item',
  deliver: 'Deliver — turn in N of an item (removed on advance)',
  flag: 'Flag — wait until a world flag is set',
}

export interface QuestReward {
  xp?: number
  /** Arc reward in copper. JSON may still use `gold` as the old key. */
  copper?: number
  items?: Array<{ itemId: string; qty: number }>
}

export interface QuestObjective {
  kind: QuestObjectiveKind
  /** Event id, monster id, item id, or flag name depending on kind. */
  targetId: string
  count?: number
}

export interface QuestStage {
  id: string
  label: string
  logText: string
  objective: QuestObjective
  reward?: QuestReward
}

export type QuestTrack = 'main' | 'side' | 'errand'

export const QUEST_TRACKS: QuestTrack[] = ['main', 'side', 'errand']

export const QUEST_TRACK_LABELS: Record<QuestTrack, string> = {
  main: 'Main',
  side: 'Side',
  errand: 'Errand',
}

export interface QuestDef {
  id: string
  title: string
  giver: string
  summary: string
  track: QuestTrack
  /** If true, starting the quest also completes the first talk stage when the giver is used. */
  autoAccept?: boolean
  stages: QuestStage[]
}

export interface QuestProgress {
  stageId: string
  done?: boolean
  /** Kill / gather counters keyed by target id. */
  counts?: Record<string, number>
}

function slugify(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return fallback
  if (/^[0-9]/.test(slug)) return `${fallback}_${slug}`
  return slug
}

export function slugifyQuestId(name: string): string {
  return slugify(name, 'quest')
}

export function slugifyStageId(name: string): string {
  return slugify(name, 'stage')
}

function asTrack(raw: unknown): QuestTrack {
  const value = String(raw ?? '')
  if (value === 'main' || value === 'side' || value === 'errand') return value
  return 'errand'
}

function asKind(raw: unknown): QuestObjectiveKind {
  const value = String(raw ?? '')
  if (value === 'talk' || value === 'defeat' || value === 'gather' || value === 'deliver' || value === 'flag') {
    return value
  }
  return 'talk'
}

function normalizeReward(raw: unknown): QuestReward | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const data = raw as Record<string, unknown>
  const xp = Math.max(0, Math.floor(Number(data.xp) || 0))
  const copper = Math.max(0, Math.floor(Number(data.copper ?? data.gold) || 0))
  const itemsRaw = Array.isArray(data.items) ? data.items : []
  const items = itemsRaw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const row = entry as Record<string, unknown>
    const itemId = String(row.itemId ?? '').trim()
    const qty = Math.max(1, Math.floor(Number(row.qty) || 1))
    return itemId ? [{ itemId, qty }] : []
  })
  if (!xp && !copper && items.length === 0) return undefined
  return {
    xp: xp || undefined,
    copper: copper || undefined,
    items: items.length ? items : undefined,
  }
}

function normalizeStage(raw: unknown, index: number): QuestStage | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const objectiveRaw =
    data.objective && typeof data.objective === 'object'
      ? (data.objective as Record<string, unknown>)
      : {}
  const kind = asKind(objectiveRaw.kind ?? data.kind)
  const targetId = String(objectiveRaw.targetId ?? data.targetId ?? '').trim()
  const id = String(data.id ?? '').trim() || `stage_${index + 1}`
  return {
    id,
    label: String(data.label ?? id).trim() || id,
    logText: String(data.logText ?? '').trim(),
    objective: {
      kind,
      targetId,
      count: Math.max(1, Math.floor(Number(objectiveRaw.count ?? data.count) || 1)),
    },
    reward: normalizeReward(data.reward),
  }
}

export function blankQuest(): QuestDef {
  return {
    id: '',
    title: '',
    giver: '',
    summary: '',
    track: 'errand',
    autoAccept: true,
    stages: [
      {
        id: 'accepted',
        label: 'Speak with the giver',
        logText: 'Accept the task.',
        objective: { kind: 'talk', targetId: '', count: 1 },
      },
    ],
  }
}

export function duplicateQuest(source: QuestDef, id: string, title: string): QuestDef {
  return {
    ...structuredClone(source),
    id,
    title,
  }
}

export function normalizeQuest(raw: unknown): QuestDef {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Quest file is not an object.')
  }
  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!QUEST_ID_PATTERN.test(id)) {
    throw new Error(`Invalid quest id "${id}".`)
  }
  const stages = (Array.isArray(data.stages) ? data.stages : [])
    .map((stage, index) => normalizeStage(stage, index))
    .filter((stage): stage is QuestStage => stage !== null)

  if (stages.length === 0) {
    throw new Error(`Quest "${id}" needs at least one stage.`)
  }

  return {
    id,
    title: String(data.title ?? id).trim() || id,
    giver: String(data.giver ?? '').trim(),
    summary: String(data.summary ?? '').trim(),
    track: asTrack(data.track),
    autoAccept: data.autoAccept !== false,
    stages,
  }
}

export function serializeQuest(quest: QuestDef): QuestDef {
  const normalized = normalizeQuest(quest)
  return {
    id: normalized.id,
    title: normalized.title,
    giver: normalized.giver,
    summary: normalized.summary,
    track: normalized.track,
    autoAccept: normalized.autoAccept,
    stages: normalized.stages.map((stage) => {
      const row: QuestStage = {
        id: stage.id,
        label: stage.label,
        logText: stage.logText,
        objective: {
          kind: stage.objective.kind,
          targetId: stage.objective.targetId,
          count: stage.objective.count ?? 1,
        },
      }
      if (stage.reward) row.reward = stage.reward
      return row
    }),
  }
}

export function stageIndex(quest: QuestDef, stageId: string): number {
  return quest.stages.findIndex((stage) => stage.id === stageId)
}

export function currentStage(quest: QuestDef, progress: QuestProgress | undefined): QuestStage | undefined {
  if (!progress || progress.done) return undefined
  return quest.stages.find((stage) => stage.id === progress.stageId) ?? quest.stages[0]
}
