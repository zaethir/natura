/**
 * Exilus calendar and settlement history. Year 0 is the striking of the
 * Exilian Arc, not the founding of Renessa and not the age of the ruins.
 */
export const ERA_BEFORE = 'BA'
export const ERA_AFTER = 'AA'

/** Current campaign year: twenty years after the Arc was struck. */
export const CURRENT_YEAR_AA = 20

/** Archaeologists land on the abandoned continent and find the first hoards. */
export const ARRIVAL_YEAR_AA = 0

/** Renessa is founded two years after arrival. */
export const RENESSA_FOUNDED_YEAR_AA = 2

export const NEAR_RUIN_AGE_YEARS = 300
export const DEEP_RUIN_AGE_YEARS_MIN = 2000

export type EraYear = { year: number; era: typeof ERA_BEFORE | typeof ERA_AFTER }

export function yearsAgoToCalendar(yearsAgo: number): EraYear {
  const offset = CURRENT_YEAR_AA - yearsAgo
  if (offset >= 0) return { year: offset, era: ERA_AFTER }
  return { year: -offset, era: ERA_BEFORE }
}

export function formatCalendarYear(value: EraYear): string {
  return `${value.year} ${value.era}`
}

export function yearsBeforePresent(value: EraYear): number {
  if (value.era === ERA_AFTER) return CURRENT_YEAR_AA - value.year
  return CURRENT_YEAR_AA + value.year
}

export const LORE = {
  continent: 'Exilus',
  capital: 'Renessa',
  currency: 'Exilian Arc',
  premium: 'Arclight crystal',
  now: `${CURRENT_YEAR_AA} ${ERA_AFTER}`,
  arrival: `${ARRIVAL_YEAR_AA} ${ERA_AFTER}`,
  renessaFounded: `${RENESSA_FOUNDED_YEAR_AA} ${ERA_AFTER}`,
  nearRuins: formatCalendarYear(yearsAgoToCalendar(NEAR_RUIN_AGE_YEARS)),
} as const
