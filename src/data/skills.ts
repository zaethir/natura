import { rollD20 } from './dice'

export type SkillId = 'forage' | 'woodcut' | 'mine' | 'fish'

export const SKILL_LABELS: Record<SkillId, string> = {
  forage: 'Forage',
  woodcut: 'Woodcut',
  mine: 'Mine',
  fish: 'Fish',
}

export const SKILL_IDS: SkillId[] = ['forage', 'woodcut', 'mine', 'fish']

export function skillRank(skills: Partial<Record<SkillId, number>> | undefined, skill: SkillId): number {
  return Math.max(0, Math.floor(Number(skills?.[skill]) || 0))
}

export interface SkillCheck {
  skill: SkillId
  difficulty: number
  roll: number
  total: number
  success: boolean
}

export function performSkillCheck(
  skills: Partial<Record<SkillId, number>> | undefined,
  skill: SkillId,
  difficulty: number,
): SkillCheck {
  const roll = rollD20()
  const rank = skillRank(skills, skill)
  const total = roll + rank
  return {
    skill,
    difficulty,
    roll,
    total,
    success: total >= difficulty,
  }
}
