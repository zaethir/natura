/**
 * Day/night clock. Ticks will advance per step later (step 19). Rest can
 * already ask `canCampRest` so the tent can be gated to night without a
 * second rest path.
 */

export type DayPhase = 'dawn' | 'morning' | 'noon' | 'golden' | 'dusk' | 'night'

export const DAY_PHASES: DayPhase[] = ['dawn', 'morning', 'noon', 'golden', 'dusk', 'night']

/** Steps that make a full day once walking starts feeding the clock. */
export const STEPS_PER_DAY = 600

export function phaseForTicks(ticks: number): DayPhase {
  const span = Math.max(1, STEPS_PER_DAY)
  const day = ((Math.floor(ticks) % span) + span) % span
  const index = Math.min(DAY_PHASES.length - 1, Math.floor((day / span) * DAY_PHASES.length))
  return DAY_PHASES[index]
}

export function isNight(ticks: number): boolean {
  const phase = phaseForTicks(ticks)
  return phase === 'dusk' || phase === 'night'
}

/**
 * Tent rest is open until the clock exists. Flip this to `isNight(ticks)`
 * when walking advances the day.
 */
export function canCampRest(_ticks = 0): boolean {
  return true
}

/** Inn / camp rest moves the clock one phase so time-of-day lines can change. */
export function ticksAfterRest(current: number): number {
  const span = Math.max(1, STEPS_PER_DAY)
  const slot = span / DAY_PHASES.length
  return Math.floor(Math.max(0, current) + slot)
}
