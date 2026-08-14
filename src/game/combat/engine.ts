import { CLASSES } from '../../data/classes'
import { applyEquipmentBonuses } from '../../data/items/equipment'
import { removeQty } from '../../data/items/inventory'
import type { InventoryEntry } from '../../data/items/types'
import type { EnemyMoveId, MonsterDef } from '../../data/monsters/types'
import { currentHp, currentSp } from '../../data/vitals'
import type { Character } from '../../storage/auth'
import { buildTimeline, playerEvade, pickWeighted, rollAttack, rollDamage, type HitResult, type TimelineEntry } from './math'

export const QUEUE_LENGTH = 3

export type QueuedPlayerAction =
  | { kind: 'attack' }
  | { kind: 'item'; uid: string; itemId: string }
  | { kind: 'flee' }

export type CombatOutcome = 'won' | 'fled' | 'dead'

export interface CombatantView {
  name: string
  glyph: string
  hp: number
  maxHp: number
  sp: number
  maxSp: number
}

export interface ResolveBeat {
  target: 'player' | 'enemy'
  text: string
  playerHp: number
  enemyHp: number
  slot: number
  timelineIndex: number
}

export interface CombatSnapshot {
  round: number
  phase: 'queue' | 'resolve'
  player: CombatantView
  enemy: CombatantView
  playerQueue: Array<QueuedPlayerAction | null>
  /** Only the next unresolved enemy slot is a move id; the rest are hidden. */
  enemyTelegraph: Array<EnemyMoveId | null>
  resolvingSlot: number | null
}

const ITEM_HEAL: Record<string, { hp?: number; sp?: number }> = {
  field_bandage: { hp: 10 },
  trail_ration: { hp: 6 },
  cap_mushroom: { hp: 4 },
  brook_chub: { hp: 5 },
}

export function combatHealFor(itemId: string): { hp?: number; sp?: number } | null {
  return ITEM_HEAL[itemId] ?? null
}

export function playerDamageDice(character: Character): string {
  return character.equipment?.weapon ? '1d6' : '1d3'
}

export class CombatEngine {
  readonly monster: MonsterDef
  private inventory: InventoryEntry[]
  private player: CombatantView & {
    str: number
    agi: number
    toughness: number
    speed: number
    evade: number
    damage: string
  }
  private enemy: CombatantView & {
    str: number
    agi: number
    toughness: number
    speed: number
    evade: number
    damage: string
    spitDamage: string
  }
  private round = 1
  private playerQueue: Array<QueuedPlayerAction | null> = [null, null, null]
  private enemyQueue: EnemyMoveId[] = []
  private timeline: TimelineEntry[] = []
  private timelineIndex = 0
  private resolvingSlot: number | null = null
  private fled = false

  constructor(character: Character, monster: MonsterDef) {
    this.monster = monster
    this.inventory = (character.inventory ?? []).map((entry) => ({ ...entry }))

    const stats = applyEquipmentBonuses(character.stats, character.equipment)
    const gameClass = CLASSES[character.classId]
    this.player = {
      name: character.name,
      glyph: gameClass.name.slice(0, 1),
      hp: currentHp(character),
      maxHp: stats.hp,
      sp: currentSp(character),
      maxSp: stats.sp,
      str: stats.str,
      agi: stats.agi,
      toughness: stats.toughness,
      speed: stats.speed,
      evade: playerEvade(stats.agi),
      damage: playerDamageDice(character),
    }

    this.enemy = {
      name: monster.name,
      glyph: monster.glyph,
      hp: monster.hp,
      maxHp: monster.hp,
      sp: 0,
      maxSp: 0,
      str: monster.str,
      agi: monster.agi,
      toughness: monster.toughness,
      speed: monster.speed,
      evade: monster.evade,
      damage: monster.damage,
      spitDamage: monster.spitDamage ?? '1d3',
    }

    this.rollEnemyQueue()
    this.rollTimeline()
  }

  snapshot(): CombatSnapshot {
    const nextEnemy = this.timeline.slice(this.timelineIndex).find((entry) => entry.actor === 'enemy')
    const telegraph = this.enemyQueue.map((move, index) =>
      nextEnemy && nextEnemy.slot === index ? move : null,
    )

    return {
      round: this.round,
      phase: this.resolvingSlot === null ? 'queue' : 'resolve',
      player: {
        name: this.player.name,
        glyph: this.player.glyph,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        sp: this.player.sp,
        maxSp: this.player.maxSp,
      },
      enemy: {
        name: this.enemy.name,
        glyph: this.enemy.glyph,
        hp: this.enemy.hp,
        maxHp: this.enemy.maxHp,
        sp: this.enemy.sp,
        maxSp: this.enemy.maxSp,
      },
      playerQueue: [...this.playerQueue],
      enemyTelegraph: telegraph,
      resolvingSlot: this.resolvingSlot,
    }
  }

  getInventory(): InventoryEntry[] {
    return this.inventory.map((entry) => ({ ...entry }))
  }

  getVitals(): { hp: number; sp: number } {
    return { hp: this.player.hp, sp: this.player.sp }
  }

  queue(action: QueuedPlayerAction): boolean {
    const index = this.playerQueue.findIndex((slot) => slot === null)
    if (index < 0) return false
    this.playerQueue[index] = action
    return true
  }

  clearFrom(index: number): void {
    for (let i = index; i < QUEUE_LENGTH; i++) this.playerQueue[i] = null
  }

  canConfirm(): boolean {
    return this.playerQueue.every((slot) => slot !== null)
  }

  usableItems(): InventoryEntry[] {
    const seen = new Set<string>()
    const piles: InventoryEntry[] = []
    for (const entry of this.inventory) {
      if (!combatHealFor(entry.itemId)) continue
      if (seen.has(entry.itemId)) continue
      seen.add(entry.itemId)
      piles.push(entry)
    }
    return piles
  }

  resolveRound(): { beats: ResolveBeat[]; outcome: CombatOutcome | null } {
    const beats: ResolveBeat[] = []

    for (let i = 0; i < this.timeline.length; i++) {
      const entry = this.timeline[i]
      this.timelineIndex = i
      this.resolvingSlot = entry.slot
      if (this.fled || this.player.hp <= 0 || this.enemy.hp <= 0) break
      const beat = entry.actor === 'player' ? this.actPlayer(entry.slot) : this.actEnemy(entry.slot)
      if (beat) beats.push(beat)
    }

    let outcome: CombatOutcome | null = null
    if (this.fled) outcome = 'fled'
    else if (this.player.hp <= 0) outcome = 'dead'
    else if (this.enemy.hp <= 0) outcome = 'won'

    return { beats, outcome }
  }

  previewBeat(index: number): void {
    const entry = this.timeline[index]
    this.timelineIndex = index
    this.resolvingSlot = entry?.slot ?? null
  }

  beginNextRound(): void {
    this.resolvingSlot = null
    this.timelineIndex = 0
    if (this.fled || this.player.hp <= 0 || this.enemy.hp <= 0) return
    this.round += 1
    this.playerQueue = [null, null, null]
    this.rollEnemyQueue()
    this.rollTimeline()
  }

  private rollEnemyQueue(): void {
    this.enemyQueue = Array.from({ length: QUEUE_LENGTH }, () => pickWeighted(this.monster.moves).id)
  }

  private rollTimeline(): void {
    this.timeline = buildTimeline(this.player.speed, this.enemy.speed, QUEUE_LENGTH)
    this.timelineIndex = 0
  }

  private actPlayer(slot: number): ResolveBeat | null {
    const action = this.playerQueue[slot]
    if (!action) return this.beat('player', '—', slot)

    if (action.kind === 'flee') {
      if (this.round === 1) {
        this.fled = true
        return this.beat('player', 'Flee', slot)
      }
      const roll = rollAttack(this.player.speed, 8 + this.enemy.speed)
      // Reuse hit math as a check: treat speed vs 8+enemy speed. Nat 1 fails, nat 20 always.
      if (roll === 'miss') return this.beat('player', 'Fail', slot)
      this.fled = true
      return this.beat('player', 'Flee', slot)
    }

    if (action.kind === 'item') {
      return this.useItem(action.uid, slot)
    }

    return this.strike(
      'player',
      this.player.damage,
      this.player.str,
      this.player.agi,
      this.enemy.evade,
      this.enemy.toughness,
      slot,
    )
  }

  private actEnemy(slot: number): ResolveBeat | null {
    const move = this.enemyQueue[slot] ?? 'strike'
    if (move === 'idle') return this.beat('enemy', '…', slot)
    const dice = move === 'spit' ? this.enemy.spitDamage : this.enemy.damage
    return this.strike(
      'enemy',
      dice,
      this.enemy.str,
      this.enemy.agi,
      this.player.evade,
      this.player.toughness,
      slot,
    )
  }

  private useItem(uid: string, slot: number): ResolveBeat {
    const pile = this.inventory.find((entry) => entry.uid === uid)
    if (!pile) return this.beat('player', '—', slot)
    const heal = combatHealFor(pile.itemId)
    if (!heal) return this.beat('player', '—', slot)

    this.inventory = removeQty(this.inventory, uid, 1)
    const hpGain = heal.hp ?? 0
    const spGain = heal.sp ?? 0
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + hpGain)
    this.player.sp = Math.min(this.player.maxSp, this.player.sp + spGain)

    if (hpGain > 0) return this.beat('player', `+${hpGain}`, slot)
    if (spGain > 0) return this.beat('player', `+${spGain} SP`, slot)
    return this.beat('player', '+0', slot)
  }

  private strike(
    actor: 'player' | 'enemy',
    dice: string,
    str: number,
    agi: number,
    evade: number,
    toughness: number,
    slot: number,
  ): ResolveBeat {
    const hit: HitResult = rollAttack(agi, evade)
    const target: 'player' | 'enemy' = actor === 'player' ? 'enemy' : 'player'
    if (hit === 'miss') return this.beat(target, 'Miss', slot)

    const amount = rollDamage(dice, str, toughness, hit === 'crit')
    if (target === 'enemy') this.enemy.hp = Math.max(0, this.enemy.hp - amount)
    else this.player.hp = Math.max(0, this.player.hp - amount)

    return this.beat(target, hit === 'crit' ? 'Crit' : String(amount), slot)
  }

  private beat(target: 'player' | 'enemy', text: string, slot: number): ResolveBeat {
    return {
      target,
      text,
      playerHp: this.player.hp,
      enemyHp: this.enemy.hp,
      slot,
      timelineIndex: this.timelineIndex,
    }
  }
}
