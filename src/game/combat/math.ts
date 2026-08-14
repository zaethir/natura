import { rollD20, rollDice, rollDie } from '../../data/dice'

export type HitResult = 'hit' | 'miss' | 'crit'

export type TimelineActor = 'player' | 'enemy'

export interface TimelineEntry {
  actor: TimelineActor
  slot: number
  init: number
}

/** Player evade is 10 + half agility, so a level-1 Bandit sits around 14. */
export function playerEvade(agi: number): number {
  return 10 + Math.floor(Math.max(0, agi) / 2)
}

export function rollAttack(agi: number, evade: number): HitResult {
  const roll = rollD20()
  if (roll === 1) return 'miss'
  if (roll === 20) return 'crit'
  return roll + agi >= evade ? 'hit' : 'miss'
}

/**
 * Toughness at which incoming damage is about half. More still helps, but
 * each extra point soaks less — a thicker coat, not a brick wall.
 */
export const TOUGHNESS_HALF = 12

/**
 * Dice + half of strength, then Toughness soaks a fraction of that.
 * Crits double the dice only. Floor of 1 so a hide never turns a hit into nothing.
 */
export function rollDamage(dice: string, str: number, toughness: number, crit: boolean): number {
  const rawDice = rollDice(dice)
  const raw = (crit ? rawDice * 2 : rawDice) + Math.floor(Math.max(0, str) / 2)
  const taken = TOUGHNESS_HALF / (TOUGHNESS_HALF + Math.max(0, toughness))
  return Math.max(1, Math.round(raw * taken))
}

/** One action's ticket: speed plus a d6 so identical speeds do not always tie. */
export function rollActionInitiative(speed: number): number {
  return speed + rollDie(6)
}

/**
 * Six tickets — three player, three enemy — sorted high to low. A fast
 * character can dump several actions before the foe, but a lucky d6 can
 * still sneak one of the slower side in between.
 */
export function buildTimeline(playerSpeed: number, enemySpeed: number, length = 3): TimelineEntry[] {
  const entries: TimelineEntry[] = []
  for (let slot = 0; slot < length; slot++) {
    entries.push({ actor: 'player', slot, init: rollActionInitiative(playerSpeed) })
    entries.push({ actor: 'enemy', slot, init: rollActionInitiative(enemySpeed) })
  }
  entries.sort((a, b) => b.init - a.init || (a.actor === 'player' ? -1 : 1))
  return entries
}

export function pickWeighted<T extends { weight: number }>(entries: T[]): T {
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0)
  if (total <= 0) return entries[0]
  let ticket = Math.floor(Math.random() * total)
  for (const entry of entries) {
    ticket -= Math.max(0, entry.weight)
    if (ticket < 0) return entry
  }
  return entries[entries.length - 1]
}

export function rollPercent(chance: number): boolean {
  const clamped = Math.max(0, Math.min(100, Math.floor(chance)))
  if (clamped <= 0) return false
  if (clamped >= 100) return true
  return rollDie(100) <= clamped
}
