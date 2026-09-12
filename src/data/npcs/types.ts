import type { ChoiceAction, EventChoice } from '../world/types'
import { DAY_PHASES, type DayPhase } from '../../game/time'

export const NPC_ID_PATTERN = /^[a-z][a-z0-9_]*$/
export type { DayPhase }

export const DAY_PHASE_LABELS: Record<DayPhase, string> = {
  dawn: 'Dawn',
  morning: 'Morning',
  noon: 'Noon',
  golden: 'Golden hour',
  dusk: 'Dusk',
  night: 'Night',
}

/** First matching line wins. Leave phases blank for any hour. */
export interface NpcLine {
  text: string
  /** Empty / omitted = any time of day. */
  phases?: DayPhase[]
  requireFlag?: string
  hideWhenFlag?: string
  /** `questId`, `questId:stageId`, or `questId:done`. */
  requireQuestStage?: string
  hideWhenQuestStage?: string
  choices: EventChoice[]
}

export interface NpcDef {
  id: string
  name: string
  /** Short line under the name, e.g. Registrar. */
  title?: string
  /** Glyph in the talk / shop portrait well. */
  portrait: string
  /** World sprite id, e.g. npc:captain. Used on every placement. */
  spriteId: string
  /** If set, a Trade choice is offered unless a shop choice already exists. */
  shopId?: string
  /** Talking to this person counts as these quest talk targets. */
  questIds?: string[]
  lines: NpcLine[]
}

export function slugifyNpcId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return 'npc'
  if (/^[0-9]/.test(slug)) return `npc_${slug}`
  return slug
}

export function blankNpc(): NpcDef {
  return {
    id: '',
    name: '',
    portrait: '🧑',
    spriteId: 'npc:villager',
    lines: [
      {
        text: 'They look at you, waiting.',
        choices: [{ label: 'Leave', action: { kind: 'close' } }],
      },
    ],
  }
}

export function duplicateNpc(source: NpcDef, id: string, name: string): NpcDef {
  return {
    ...structuredClone(source),
    id,
    name,
  }
}

function normalizeAction(raw: unknown): ChoiceAction {
  if (!raw || typeof raw !== 'object') return { kind: 'close' }
  const data = raw as Record<string, unknown>
  const kind = String(data.kind ?? 'close').trim()
  if (kind === 'message') return { kind: 'message', text: String(data.text ?? '').trim() }
  if (kind === 'respawn') {
    const text = String(data.text ?? '').trim()
    return text ? { kind: 'respawn', text } : { kind: 'respawn' }
  }
  if (kind === 'rest') {
    const text = String(data.text ?? '').trim()
    return {
      kind: 'rest',
      text: text || undefined,
      setSpawn: data.setSpawn === false ? false : undefined,
    }
  }
  if (kind === 'warp') {
    return {
      kind: 'warp',
      mapId: String(data.mapId ?? '').trim(),
      arrival: String(data.arrival ?? '').trim() || undefined,
      toX: Number(data.toX) || 0,
      toY: Number(data.toY) || 0,
      facing: data.facing === 'north' || data.facing === 'south' || data.facing === 'east' || data.facing === 'west'
        ? data.facing
        : undefined,
    }
  }
  if (kind === 'battle') {
    return {
      kind: 'battle',
      monsterId: String(data.monsterId ?? '').trim() || 'slime',
      setFlag: String(data.setFlag ?? '').trim() || undefined,
    }
  }
  if (kind === 'shop') return { kind: 'shop', shopId: String(data.shopId ?? '').trim() || 'moss_pack' }
  if (kind === 'quest') return { kind: 'quest', questId: String(data.questId ?? '').trim() || 'clearing_errand' }
  return { kind: 'close' }
}

function normalizeChoice(raw: unknown): EventChoice | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const label = String(data.label ?? '').trim()
  if (!label) return null
  return { label, action: normalizeAction(data.action) }
}

function normalizePhases(raw: unknown): DayPhase[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const phases = raw
    .map((entry) => String(entry).trim())
    .filter((entry): entry is DayPhase => (DAY_PHASES as string[]).includes(entry))
  return phases.length ? phases : undefined
}

function normalizeLine(raw: unknown): NpcLine | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const text = String(data.text ?? '').trim()
  if (!text) return null
  const choices = (Array.isArray(data.choices) ? data.choices : [])
    .map(normalizeChoice)
    .filter((choice): choice is EventChoice => Boolean(choice))
  return {
    text,
    phases: normalizePhases(data.phases),
    requireFlag: String(data.requireFlag ?? '').trim() || undefined,
    hideWhenFlag: String(data.hideWhenFlag ?? '').trim() || undefined,
    requireQuestStage: String(data.requireQuestStage ?? '').trim() || undefined,
    hideWhenQuestStage: String(data.hideWhenQuestStage ?? '').trim() || undefined,
    choices: choices.length ? choices : [{ label: 'Leave', action: { kind: 'close' } }],
  }
}

export function normalizeNpc(raw: unknown): NpcDef {
  if (!raw || typeof raw !== 'object') {
    throw new Error('NPC file is not an object.')
  }
  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!NPC_ID_PATTERN.test(id)) {
    throw new Error(`Invalid NPC id "${id}".`)
  }
  const lines = (Array.isArray(data.lines) ? data.lines : [])
    .map(normalizeLine)
    .filter((line): line is NpcLine => Boolean(line))
  const questIds = (Array.isArray(data.questIds) ? data.questIds : [])
    .map((entry) => String(entry).trim())
    .filter((entry) => NPC_ID_PATTERN.test(entry) || /^[a-z][a-z0-9_]*$/.test(entry))

  return {
    id,
    name: String(data.name ?? id).trim() || id,
    title: String(data.title ?? '').trim() || undefined,
    portrait: String(data.portrait ?? '').trim() || '🧑',
    spriteId: String(data.spriteId ?? '').trim() || 'npc:villager',
    shopId: String(data.shopId ?? '').trim() || undefined,
    questIds: questIds.length ? questIds : undefined,
    lines: lines.length ? lines : blankNpc().lines,
  }
}

function serializeAction(action: ChoiceAction): ChoiceAction {
  if (action.kind === 'rest' && action.setSpawn !== false && !action.text) return { kind: 'rest' }
  return action
}

export function serializeNpc(npc: NpcDef): NpcDef {
  const normalized = normalizeNpc(npc)
  const out: NpcDef = {
    id: normalized.id,
    name: normalized.name,
    portrait: normalized.portrait,
    spriteId: normalized.spriteId,
    lines: normalized.lines.map((line) => {
      const next: NpcLine = {
        text: line.text,
        choices: line.choices.map((choice) => ({
          label: choice.label,
          action: serializeAction(choice.action),
        })),
      }
      if (line.phases?.length) next.phases = line.phases
      if (line.requireFlag) next.requireFlag = line.requireFlag
      if (line.hideWhenFlag) next.hideWhenFlag = line.hideWhenFlag
      if (line.requireQuestStage) next.requireQuestStage = line.requireQuestStage
      if (line.hideWhenQuestStage) next.hideWhenQuestStage = line.hideWhenQuestStage
      return next
    }),
  }
  if (normalized.title) out.title = normalized.title
  if (normalized.shopId) out.shopId = normalized.shopId
  if (normalized.questIds?.length) out.questIds = normalized.questIds
  return out
}
