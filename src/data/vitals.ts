import type { ClassId } from './classes'
import type { Character } from '../storage/auth'

/** Current HP. Absent on older saves means the bar is full. */
export function currentHp(character: Character): number {
  const max = Math.max(1, character.stats.hp)
  if (typeof character.hp !== 'number' || !Number.isFinite(character.hp)) return max
  return Math.max(0, Math.min(max, Math.floor(character.hp)))
}

export function currentSp(character: Character): number {
  const max = Math.max(0, character.stats.sp)
  if (typeof character.sp !== 'number' || !Number.isFinite(character.sp)) return max
  return Math.max(0, Math.min(max, Math.floor(character.sp)))
}

export function currentXp(character: Character): number {
  if (typeof character.xp !== 'number' || !Number.isFinite(character.xp)) return 0
  return Math.max(0, Math.floor(character.xp))
}

export function xpToNext(level: number): number {
  return Math.max(1, Math.floor(level)) * 20
}

/** HP and SP gained on each level, by class. */
export const LEVEL_GROWTH: Record<ClassId, { hp: number; sp: number }> = {
  peddler: { hp: 4, sp: 2 },
  troubadour: { hp: 3, sp: 4 },
  bandit: { hp: 6, sp: 1 },
}

export function describeLevelGrowth(classId: ClassId): string {
  const growth = LEVEL_GROWTH[classId]
  return `+${growth.hp} HP, +${growth.sp} SP`
}

/** +1% experience per Luck. Peddler at 12 Luk takes 12% more. */
export function luckXp(base: number, luk: number): number {
  const luck = Math.max(0, Math.floor(luk))
  return Math.max(0, Math.round(Math.max(0, base) * (100 + luck) / 100))
}

export interface LevelUpResult {
  level: number
  stats: Character['stats']
  hp: number
  sp: number
  xp: number
  gained: number
}

/** Applies XP and any level-ups. HP and SP refill on a level. */
export function applyXp(character: Character, amount: number): LevelUpResult {
  let level = Math.max(1, character.level)
  const stats = { ...character.stats }
  let xp = currentXp(character) + Math.max(0, Math.floor(amount))
  let gained = 0
  const growth = LEVEL_GROWTH[character.classId]

  while (xp >= xpToNext(level)) {
    xp -= xpToNext(level)
    level += 1
    gained += 1
    stats.hp += growth.hp
    stats.sp += growth.sp
  }

  const hp = gained > 0 ? stats.hp : currentHp({ ...character, stats })
  const sp = gained > 0 ? stats.sp : currentSp({ ...character, stats })

  return { level, stats, hp, sp, xp, gained }
}
