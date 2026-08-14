/**
 * Tiny dice helper. Combat will reuse this; keep it free of item knowledge.
 *
 * Accepted forms: `3`, `d6`, `1d4`, `2d3+1`, `2d6-1`. Whitespace is ignored.
 */

export interface DiceTerm {
  count: number
  sides: number
  bonus: number
}

export function rollDie(sides: number): number {
  return 1 + Math.floor(Math.random() * Math.max(1, sides))
}

export function rollD20(): number {
  return rollDie(20)
}

export function parseDice(expr: string): DiceTerm | { constant: number } | null {
  const trimmed = expr.trim().toLowerCase().replace(/\s+/g, '')
  if (!trimmed) return null

  if (/^\d+$/.test(trimmed)) {
    return { constant: Number(trimmed) }
  }

  const match = trimmed.match(/^(\d*)d(\d+)([+-]\d+)?$/)
  if (!match) return null

  const count = match[1] ? Number(match[1]) : 1
  const sides = Number(match[2])
  const bonus = match[3] ? Number(match[3]) : 0
  if (count < 1 || count > 99 || sides < 1 || sides > 1000) return null
  return { count, sides, bonus }
}

export function isDiceExpr(expr: string): boolean {
  return parseDice(expr) !== null
}

export function rollDice(expr: string): number {
  const parsed = parseDice(expr)
  if (!parsed) return 0
  if ('constant' in parsed) return parsed.constant

  let total = parsed.bonus
  for (let i = 0; i < parsed.count; i++) total += rollDie(parsed.sides)
  return Math.max(0, total)
}

/** Inclusive d20 faces from a 0–100 chance, rare extras sitting on the high end. */
export function chanceToFaces(chance: number): { faceMin: number; faceMax: number } {
  const clamped = Math.min(100, Math.max(0, chance))
  if (clamped >= 100) return { faceMin: 1, faceMax: 20 }
  if (clamped <= 0) return { faceMin: 20, faceMax: 19 }
  const faces = Math.max(1, Math.round((clamped / 100) * 20))
  return { faceMin: 21 - faces, faceMax: 20 }
}
