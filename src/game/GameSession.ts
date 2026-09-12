import manifest from '../data/world/manifest.json'
import { buildAssetIndex } from '../data/world/assetIndex'
import {
  findEventsAt,
  findObjectAt,
  getMapSpawn,
  isTileBlocked,
  resolveWarpTarget,
  standBeside,
  type ChoiceAction,
  type EventTrigger,
  type MapEvent,
  type MapScreen,
  type TilePoint,
  type WarpTarget,
  type WorldManifest,
} from '../data/world/types'
import { rollEncounterTable } from '../data/encounters/catalog'
import { applyEquipmentBonuses } from '../data/items/equipment'
import { addToInventory, bagCapacity, describeDrop, rollLootTable } from '../data/items/inventory'
import type { InventoryEntry } from '../data/items/types'
import { formatArc, purseCopper } from '../data/currency'
import { LANDING_STORAGE_KEY } from '../data/lore/prologue'
import { getMonster } from '../data/monsters/catalog'
import { applyVariant, rollVariant, VARIANT_LABELS, type VariantResult } from '../data/monsters/variants'
import {
  handleQuestFlags,
  handleQuestInventory,
  handleQuestKill,
  handleQuestTalk,
  questStageReached,
  type QuestMutation,
} from '../data/quests/progress'
import { getNpc } from '../data/npcs/catalog'
import { pickNpcLine, withShopChoice } from '../data/npcs/talk'
import { getShop } from '../data/shops/catalog'
import { performSkillCheck, SKILL_LABELS } from '../data/skills'
import { applyXp, describeLevelGrowth, luckXp } from '../data/vitals'
import { openBattle, openSpoils } from './combat/battle'
import { CombatEngine } from './combat/engine'
import { rollPercent } from './combat/math'
import { updateCharacter, getSessionAccount, type Character, type CharacterPosition, type WarpExit } from '../storage/auth'
import { openDialogue, type DialogueOptions } from './dialogue'
import type { FightRecap, LogKind, LogWriter } from './log'
import { getDefaultMapId, getGameMap } from './mapRegistry'
import { FACING_VECTORS, WorldView, type Facing } from './WorldView'
import { openShop } from '../ui/ShopModal'
import { canCampRest, ticksAfterRest } from './time'
import { actionForCode, isTypingTarget, loadBindings } from '../storage/keybindings'

const MOVE_ACTIONS: Array<'north' | 'south' | 'west' | 'east'> = ['north', 'south', 'west', 'east']
const MOVE_FACING: Record<'north' | 'south' | 'west' | 'east', Facing> = {
  north: 'north',
  south: 'south',
  west: 'west',
  east: 'east',
}

const PERSIST_DELAY_MS = 300

export interface GameStatus {
  location: string
  facing: string
}

export interface GameSessionOptions {
  canvas: HTMLCanvasElement
  accountId: string
  character: Character
  onStatusChange: (status: GameStatus) => void
  onLog?: LogWriter
  onFightRecap?: (recap: FightRecap) => void
  onInventoryChange?: (inventory: InventoryEntry[]) => void
  onCharacterChange?: (character: Character) => void
}

/**
 * Owns the player's position on the current map: keyboard input, collision
 * rules, rendering, and writing the position back to the account.
 */
export class GameSession {
  private accountId: string
  private onStatusChange: (status: GameStatus) => void
  private onLog: LogWriter | null
  private onFightRecap: ((recap: FightRecap) => void) | null
  private onInventoryChange: ((inventory: InventoryEntry[]) => void) | null
  private onCharacterChange: ((character: Character) => void) | null
  private canvas: HTMLCanvasElement
  private assets = buildAssetIndex(manifest as WorldManifest)
  private view: WorldView
  private map: MapScreen
  private x = 0
  private y = 0
  private facing: Facing = 'south'
  private persistTimer: number | null = null
  /** Set while a dialogue is open so the world ignores input behind it. */
  private busy = false
  /** After a fight, skip this zone until the player steps off it. */
  private encounterGraceId: string | null = null
  private readonly handleKeyDown: (event: KeyboardEvent) => void

  constructor(options: GameSessionOptions) {
    this.accountId = options.accountId
    this.onStatusChange = options.onStatusChange
    this.onLog = options.onLog ?? null
    this.onFightRecap = options.onFightRecap ?? null
    this.onInventoryChange = options.onInventoryChange ?? null
    this.onCharacterChange = options.onCharacterChange ?? null
    this.canvas = options.canvas

    const start = resolveStartPosition(options.character)
    this.map = start.map
    this.x = start.x
    this.y = start.y

    this.view = new WorldView({
      canvas: options.canvas,
      map: this.map,
      assets: this.assets,
    })

    this.handleKeyDown = (event: KeyboardEvent) => {
      if (this.busy || event.ctrlKey || event.altKey || event.metaKey) return
      if (isTypingTarget(event.target)) return
      if (document.querySelector('[data-keybind-capture]')) return

      const bindings = loadBindings()
      if (actionForCode(bindings, event.code, ['interact'])) {
        event.preventDefault()
        void this.interact()
        return
      }

      const move = actionForCode(bindings, event.code, MOVE_ACTIONS)
      if (!move) return
      event.preventDefault()
      void this.step(MOVE_FACING[move])
    }

    window.addEventListener('keydown', this.handleKeyDown)

    this.syncView()
    // The stored position may have been repaired or backfilled during resolve.
    this.persistNow()
    this.logArrival()
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown)
    this.view.destroy()
    if (this.persistTimer !== null) {
      window.clearTimeout(this.persistTimer)
      this.persistTimer = null
      this.persistNow()
    }
  }

  private async step(facing: Facing): Promise<void> {
    const [dx, dy] = FACING_VECTORS[facing]
    const nextX = this.x + dx
    const nextY = this.y + dy

    this.facing = facing

    if (isOutOfBounds(this.map, nextX, nextY)) {
      this.crossEdge(facing)
      this.syncView()
      return
    }

    if (isTileBlocked(this.map, nextX, nextY)) {
      this.syncView()
      await this.runEvents(this.eventsAt(nextX, nextY, 'bump'))
      return
    }

    this.x = nextX
    this.y = nextY
    this.clearEncounterGraceIfLeft()
    this.schedulePersist()
    this.syncView()
    await this.runEvents(this.eventsAt(this.x, this.y, 'enter'))
  }

  /** Interact reaches the tile ahead first, so signs and doors work from beside them. */
  private async interact(): Promise<void> {
    const [dx, dy] = FACING_VECTORS[this.facing]
    const ahead = this.eventsAt(this.x + dx, this.y + dy, 'interact')
    const events = ahead.length ? ahead : this.eventsAt(this.x, this.y, 'interact')
    await this.runEvents(events)
  }

  private async runEvents(events: MapEvent[]): Promise<void> {
    if (events.length === 0 || this.busy) return

    this.busy = true
    try {
      for (const event of events) {
        const stop = await this.runEvent(event)
        if (stop) break
      }
    } finally {
      this.busy = false
    }
    this.syncView()
  }

  /** Returns true when the event moved the player, so queued events are dropped. */
  private async runEvent(event: MapEvent): Promise<boolean> {
    switch (event.type) {
      case 'arrival':
        return false

      case 'warp':
        return this.warp(event)

      case 'respawn':
        this.setRespawn()
        await this.talk({
          title: event.label,
          text: event.text ?? 'You make camp here. This is where you will return.',
        })
        this.log('system', 'You make camp. This is where you will return.')
        return false

      case 'sign':
        await this.talk({ title: event.title ?? event.label, text: event.text })
        this.log('examine', `You read ${event.title ?? event.label ?? 'the sign'}.`)
        return false

      case 'examine':
        this.log('examine', event.text ?? event.label ?? 'You look closer.')
        return false

      case 'blocked_message':
        this.log('system', event.text ?? 'The way is blocked.')
        return false

      case 'loot':
        this.openLoot(event)
        return false

      case 'gather':
        this.tryGather(event)
        return false

      case 'encounter':
        return this.tryEncounter(event)

      case 'battle':
        return this.tryScriptedBattle(event)

      case 'shop':
        return this.openMerchant(event)

      case 'npc':
        return this.talkToNpc(event)

      case 'quest':
        return this.runQuest(event)

      case 'choice': {
        const picked = await this.talk({
          title: event.title ?? event.label,
          text: event.text,
          choices: event.choices.map((choice) => choice.label),
        })
        const chosen = event.choices[picked]
        if (!chosen) return false
        return this.runChoiceAction(chosen.action)
      }
    }
  }

  private async talkToNpc(event: Extract<MapEvent, { type: 'npc' }>): Promise<boolean> {
    const npc = getNpc(event.npcId)
    if (!npc) {
      this.log('system', 'They are not here.')
      return false
    }
    const character = getSessionAccount()?.character
    if (!character) return false

    let live = character
    for (const questId of npc.questIds ?? [undefined]) {
      const mutation = handleQuestTalk(live, npc.id, questId)
      if (mutation) {
        this.persistQuestMutation(mutation)
        live = getSessionAccount()?.character ?? live
      }
    }

    const latest = getSessionAccount()?.character ?? live
    const line = pickNpcLine(npc, latest)
    const choices = withShopChoice(npc, line.choices)
    const picked = await this.talk({
      title: npc.name,
      subtitle: npc.title,
      portrait: npc.portrait,
      text: line.text,
      choices: choices.map((choice) => choice.label),
    })
    const chosen = choices[picked]
    if (!chosen) return false
    this.log('examine', `You speak with ${npc.name}.`)
    return this.runChoiceAction(chosen.action, npc.id)
  }

  private async runChoiceAction(action: ChoiceAction, talkId?: string): Promise<boolean> {
    switch (action.kind) {
      case 'close':
        return false
      case 'message':
        await this.talk({ text: action.text })
        return false
      case 'respawn':
        this.setRespawn()
        await this.talk({ text: action.text ?? 'This is where you will return.' })
        this.log('system', 'You make camp. This is where you will return.')
        return false
      case 'rest':
        return this.restAtCamp(action.text, action.setSpawn !== false)
      case 'warp':
        return this.warp(action)
      case 'battle':
        return this.startFight({
          monsterId: action.monsterId,
          variants: false,
          setFlag: action.setFlag,
        })
      case 'shop':
        return this.openMerchant({
          id: 'choice-shop',
          type: 'shop',
          x: this.x,
          y: this.y,
          trigger: 'interact',
          shopId: action.shopId,
        })
      case 'quest':
        return this.runQuest({
          id: talkId ?? 'choice-quest',
          type: 'quest',
          x: this.x,
          y: this.y,
          trigger: 'interact',
          questId: action.questId,
        })
    }
  }

  private warp(target: WarpTarget): boolean {
    const destination = getGameMap(target.mapId)
    if (!destination) return false

    const origin: WarpExit = {
      mapId: this.map.id,
      x: this.x,
      y: this.y,
      facing: this.facing,
    }

    const trail = [...(getSessionAccount()?.character?.warpTrail ?? [])]
    const returnAt = lastTrailIndex(trail, destination.id)

    let landing
    let facing = this.facing

    if (returnAt >= 0) {
      const back = trail[returnAt]
      trail.length = returnAt
      if (!isTileBlocked(destination, back.x, back.y)) {
        landing = { x: back.x, y: back.y }
      } else {
        landing =
          standBeside(destination, { x: back.x, y: back.y }, back.facing) ??
          resolveWarpTarget(target, destination)
      }
      facing = back.facing
    } else {
      trail.push(origin)
      landing = resolveWarpTarget(target, destination)
      if (target.facing) facing = target.facing
    }

    this.map = destination
    this.x = landing.x
    this.y = landing.y
    this.facing = facing
    this.view.setMap(destination)
    this.view.setFlags(this.flags())
    updateCharacter(this.accountId, {
      position: { mapId: destination.id, x: landing.x, y: landing.y },
      warpTrail: trail,
    })
    this.log('travel', `You enter ${destination.name}.`)
    return true
  }

  private async restAtCamp(text?: string, setSpawn = true): Promise<boolean> {
    if (!canCampRest()) {
      await this.talk({ text: 'The sun is still up. Rest here after dark.' })
      return false
    }
    const character = getSessionAccount()?.character
    if (!character) return false
    if (setSpawn) this.setRespawn()
    const maxHp = character.stats.hp
    const maxSp = character.stats.sp
    const latest = updateCharacter(this.accountId, {
      hp: maxHp,
      sp: maxSp,
      ticks: ticksAfterRest(character.ticks ?? 0),
    })
    if (latest) this.onCharacterChange?.(latest)
    await this.talk({
      text: text ?? 'You sleep. When you wake, the ache is gone and this is where you will return.',
    })
    this.log('system', 'You rest. HP and SP are full.')
    return false
  }

  private setRespawn(): void {
    updateCharacter(this.accountId, {
      respawn: { mapId: this.map.id, x: this.x, y: this.y },
    })
  }

  private openLoot(event: Extract<MapEvent, { type: 'loot' }>): void {
    const character = getSessionAccount()?.character
    if (!character) return

    const flag = `loot:${event.id}`
    const once = event.once !== false
    if (once && character.flags?.[flag]) {
      this.log('system', event.emptyText ?? 'Nothing left inside.')
      return
    }

    const drops = rollLootTable(event.entries, characterLuck(character))
    if (drops.length === 0) {
      this.log('loot', event.emptyText ?? 'The container is empty.')
      if (once) this.setFlag(character, flag)
      return
    }

    const capacity = bagCapacity(character.bagCapacity)
    let inventory = character.inventory ?? []
    const taken: string[] = []
    const left: string[] = []
    for (const drop of drops) {
      const result = addToInventory(inventory, drop.itemId, drop.qty, capacity)
      inventory = result.inventory
      if (result.added) taken.push(describeDrop(drop.itemId, result.added))
      if (result.leftover) left.push(describeDrop(drop.itemId, result.leftover))
    }

    if (taken.length) {
      updateCharacter(this.accountId, {
        inventory,
        flags: once ? { ...character.flags, [flag]: true } : character.flags,
      })
      this.onInventoryChange?.(inventory)
      this.log('loot', `You find ${joinList(taken)}.`)
      this.applyQuestHooks({ inventory: true, flags: once })
    }

    if (left.length) {
      this.log(
        'system',
        taken.length
          ? `The satchel is full (${inventory.length}/${capacity}). Left behind: ${joinList(left)}.`
          : `The satchel is full (${inventory.length}/${capacity}). Nothing will fit.`,
      )
    }

    if (once && taken.length === 0 && left.length === 0) {
      this.setFlag(character, flag)
    }
  }

  private tryGather(event: Extract<MapEvent, { type: 'gather' }>): void {
    const character = getSessionAccount()?.character
    if (!character) return

    const cooldownMs = event.cooldownMs ?? 30_000
    const readyAt = character.nodeReady?.[event.id] ?? 0
    const now = Date.now()
    if (now < readyAt) {
      const wait = Math.max(1, Math.ceil((readyAt - now) / 1000))
      const busy = event.busyText ?? `Not yet. ${wait}s.`
      this.view.addFloat(event.x, event.y, `${wait}s`)
      this.log('system', busy)
      return
    }

    const check = performSkillCheck(character.skills, event.skill, event.difficulty)
    const nodeReady = { ...character.nodeReady, [event.id]: now + cooldownMs }

    if (!check.success) {
      updateCharacter(this.accountId, { nodeReady })
      const fail = event.failText ?? `The ${SKILL_LABELS[event.skill].toLowerCase()} comes to nothing.`
      this.view.addFloat(event.x, event.y, '—')
      this.log('system', fail)
      return
    }

    const drops = rollLootTable(event.entries, characterLuck(character))
    const capacity = bagCapacity(character.bagCapacity)
    let inventory = character.inventory ?? []
    const taken: string[] = []
    const left: string[] = []
    for (const drop of drops) {
      const result = addToInventory(inventory, drop.itemId, drop.qty, capacity)
      inventory = result.inventory
      if (result.added) taken.push(describeDrop(drop.itemId, result.added))
      if (result.leftover) left.push(describeDrop(drop.itemId, result.leftover))
    }

    updateCharacter(this.accountId, { inventory, nodeReady })
    this.onInventoryChange?.(inventory)
    this.applyQuestHooks({ inventory: true })

    if (taken.length) {
      const names = joinList(taken)
      const line = fillItemPlaceholder(event.successText ?? 'You gather {item}.', names)
      this.view.addFloat(event.x, event.y, `+${taken[0]}`)
      this.log('loot', line)
    } else {
      this.view.addFloat(event.x, event.y, '—')
      this.log('system', 'You find nothing you can carry.')
    }

    if (left.length) {
      this.log(
        'system',
        `The satchel is full (${inventory.length}/${capacity}). Left behind: ${joinList(left)}.`,
      )
    }
  }

  private async tryEncounter(event: Extract<MapEvent, { type: 'encounter' }>): Promise<boolean> {
    if (this.encounterGraceId === event.id) return false
    if (!rollPercent(event.chance)) return false
    const monsterId = this.pickEncounterMonster(event)
    if (!monsterId) {
      this.log('system', 'The grass is quiet.')
      return false
    }
    const started = await this.startFight({ monsterId, variants: true })
    if (started) this.encounterGraceId = event.id
    return started
  }

  private pickEncounterMonster(event: Extract<MapEvent, { type: 'encounter' }>): string | null {
    if (event.focus && rollPercent(event.focus.chance)) return event.focus.monsterId
    const fromTable = rollEncounterTable(event.tableId || this.map.encounterTableId)
    if (fromTable) return fromTable
    return event.monsterId ?? null
  }

  private async tryScriptedBattle(event: Extract<MapEvent, { type: 'battle' }>): Promise<boolean> {
    if (event.text) {
      const picked = await this.talk({ title: event.label, text: event.text, choices: ['Fight'] })
      if (picked < 0) return false
    }
    return this.startFight({
      monsterId: event.monsterId,
      variants: false,
      setFlag: event.setFlag,
    })
  }

  private async startFight(options: {
    monsterId: string
    variants: boolean
    setFlag?: string
  }): Promise<boolean> {
    const base = getMonster(options.monsterId)
    if (!base) {
      this.log('system', 'Something stirs, then settles.')
      return false
    }

    const character = getSessionAccount()?.character
    if (!character) return false

    const luck = characterLuck(character)
    const variant: VariantResult = options.variants
      ? applyVariant(base, rollVariant(luck))
      : applyVariant(base, 'normal')

    const engine = new CombatEngine(character, variant.monster)
    const host = this.overlayHost()
    const { outcome } = await openBattle({
      engine,
      classId: character.classId,
      host,
      tint: variant.tint,
    })

    const vitals = engine.getVitals()
    const inventory = engine.getInventory()

    if (outcome === 'dead') {
      await this.dieAndRespawn(inventory)
      return true
    }

    const latest = updateCharacter(this.accountId, {
      hp: vitals.hp,
      sp: vitals.sp,
      inventory,
    })
    if (latest) {
      this.onInventoryChange?.(latest.inventory ?? [])
      this.onCharacterChange?.(latest)
    }

    if (outcome === 'fled') {
      this.log('combat', `You break away from the ${variant.name}.`)
      this.onFightRecap?.({ foe: variant.name, result: 'flee', line: 'Fled the fight.' })
      return true
    }

    if (options.setFlag) this.setFlag(getSessionAccount()?.character ?? character, options.setFlag)

    await this.awardSpoils(variant, vitals.hp, vitals.sp, inventory, host)
    this.applyQuestHooks({ monsterId: variant.monster.id, inventory: true, flags: true })
    return true
  }

  private async awardSpoils(
    variant: VariantResult,
    hp: number,
    sp: number,
    inventory: InventoryEntry[],
    host: HTMLElement | undefined,
  ): Promise<void> {
    const character = getSessionAccount()?.character
    if (!character) return

    const luck = characterLuck(character)
    const monster = variant.monster
    const rolls: Array<{ itemId: string; qty: number }> = []
    for (let i = 0; i < variant.dropRolls; i++) {
      rolls.push(...rollLootTable(monster.drops, luck))
    }
    if (variant.guaranteeDrop && rolls.length === 0 && monster.drops[0]) {
      const row = monster.drops[0]
      rolls.push({ itemId: row.itemId, qty: 1 })
    }

    const merged = new Map<string, number>()
    for (const drop of rolls) {
      merged.set(drop.itemId, (merged.get(drop.itemId) ?? 0) + drop.qty)
    }
    const drops = [...merged.entries()].map(([itemId, qty]) => ({ itemId, qty }))

    const capacity = bagCapacity(character.bagCapacity)
    let bag = inventory
    const taken: string[] = []
    const left: string[] = []
    for (const drop of drops) {
      const result = addToInventory(bag, drop.itemId, drop.qty, capacity)
      bag = result.inventory
      if (result.added) taken.push(describeDrop(drop.itemId, result.added))
      if (result.leftover) left.push(describeDrop(drop.itemId, result.leftover))
    }

    const xpGain = luckXp(Math.round(monster.xp * variant.xpMult), luck)
    const copperGain = Math.round((monster.copper ?? 0) * variant.goldMult)
    const leveled = applyXp({ ...character, hp, sp, inventory: bag }, xpGain)
    const latest = updateCharacter(this.accountId, {
      inventory: bag,
      hp: leveled.hp,
      sp: leveled.sp,
      xp: leveled.xp,
      level: leveled.level,
      stats: leveled.stats,
      copper: purseCopper(character) + copperGain,
      gold: undefined,
    })
    if (latest) {
      this.onInventoryChange?.(latest.inventory ?? [])
      this.onCharacterChange?.(latest)
    }

    const lines: Array<{ label: string; detail?: string }> = [
      { label: `${xpGain} experience`, detail: leveled.gained ? `Level ${leveled.level}` : undefined },
    ]
    if (copperGain > 0) lines.push({ label: formatArc(copperGain) })
    lines.push(...taken.map((line) => ({ label: line })))
    if (left.length) lines.push({ label: `Left behind: ${joinList(left)}` })
    if (leveled.gained) {
      lines.push({
        label: `You reach level ${leveled.level}.`,
        detail: describeLevelGrowth(character.classId),
      })
    }

    await openSpoils({
      kicker: variant.id === 'normal' ? 'Victory' : VARIANT_LABELS[variant.id],
      title: variant.name,
      lines: lines.length ? lines : [{ label: 'Nothing but the quiet.' }],
      host,
    })
    this.log('combat', `The ${variant.name} collapses.`)
    this.onFightRecap?.({
      foe: variant.name,
      result: 'victory',
      line: lines.map((row) => [row.label, row.detail].filter(Boolean).join(' · ')).join(' · '),
    })
  }

  private async dieAndRespawn(inventory: InventoryEntry[]): Promise<void> {
    const character = getSessionAccount()?.character
    if (!character) return

    const latest = updateCharacter(this.accountId, {
      hp: character.stats.hp,
      sp: character.stats.sp,
      inventory,
    })

    await this.talk({
      title: 'Defeat',
      text: 'The moss comes up to meet you. When you wake, you are back where you last made camp.',
    })

    this.returnToSpawn()
    if (latest) {
      this.onInventoryChange?.(latest.inventory ?? [])
      this.onCharacterChange?.(latest)
    }
    this.log('combat', 'You fall, and wake at camp.')
    this.onFightRecap?.({ foe: 'Defeat', result: 'defeat', line: 'You fell, and woke at camp.' })
  }

  private returnToSpawn(): void {
    const character = getSessionAccount()?.character
    const saved = character?.respawn
    const map = saved ? getGameMap(saved.mapId) : null
    if (map && saved) {
      this.map = map
      this.x = saved.x
      this.y = saved.y
    } else {
      const spawn = getMapSpawn(this.map)
      this.x = spawn.x
      this.y = spawn.y
    }
    this.view.setMap(this.map)
    this.persistNow()
    this.syncView()
  }

  private flags(): Record<string, boolean> {
    return getSessionAccount()?.character?.flags ?? {}
  }

  private eventsAt(x: number, y: number, trigger: EventTrigger): MapEvent[] {
    const quests = getSessionAccount()?.character?.quests
    return findEventsAt(this.map, x, y, trigger, this.flags()).filter((event) => {
      if (event.hideWhenQuestStage && questStageReached(quests, event.hideWhenQuestStage)) return false
      if (event.requireQuestStage && !questStageReached(quests, event.requireQuestStage)) return false
      return true
    })
  }

  private clearEncounterGraceIfLeft(): void {
    if (!this.encounterGraceId) return
    const still = this.eventsAt(this.x, this.y, 'enter').some(
      (event) => event.type === 'encounter' && event.id === this.encounterGraceId,
    )
    if (!still) this.encounterGraceId = null
  }

  private overlayHost(): HTMLElement | undefined {
    return this.canvas.closest<HTMLElement>('.game-main') ?? undefined
  }

  private talk(options: Omit<DialogueOptions, 'host'>): Promise<number> {
    return openDialogue({ ...options, host: this.overlayHost() })
  }

  private setFlag(character: Character, flag: string): void {
    const latest = updateCharacter(this.accountId, {
      flags: { ...character.flags, [flag]: true },
    })
    if (latest) this.onCharacterChange?.(latest)
    this.applyQuestHooks({ flags: true })
  }

  private async openMerchant(event: Extract<MapEvent, { type: 'shop' }>): Promise<boolean> {
    const shop = getShop(event.shopId)
    if (!shop) {
      this.log('system', 'The stall is empty.')
      return false
    }
    if (shop.requireFlag && !this.flags()[shop.requireFlag]) {
      await this.talk({
        title: event.label ?? shop.name,
        text: shop.closedText ?? 'The stall is shuttered.',
      })
      return false
    }
    if (event.text) {
      await this.talk({ title: event.label ?? shop.name, text: event.text })
    }
    await openShop({
      shop,
      host: this.overlayHost(),
      getCharacter: () => getSessionAccount()?.character as Character,
      onChange: (character) => {
        const latest = updateCharacter(this.accountId, {
          copper: character.copper,
          gold: undefined,
          inventory: character.inventory,
          shopStock: character.shopStock,
        })
        if (latest) {
          this.onInventoryChange?.(latest.inventory ?? [])
          this.onCharacterChange?.(latest)
        }
        this.applyQuestHooks({ inventory: true })
      },
      onLog: (text) => this.log('system', text),
    })
    return false
  }

  private async runQuest(event: Extract<MapEvent, { type: 'quest' }>): Promise<boolean> {
    const character = getSessionAccount()?.character
    if (!character) return false
    if (event.text) {
      await this.talk({ title: event.label, text: event.text })
    }
    const mutation = handleQuestTalk(character, event.id, event.questId)
    if (!mutation) {
      this.log('system', 'Nothing new to report.')
      return false
    }
    this.persistQuestMutation(mutation)
    return false
  }

  private applyQuestHooks(options: { monsterId?: string; inventory?: boolean; flags?: boolean }): void {
    let character = getSessionAccount()?.character
    if (!character) return
    if (options.monsterId) {
      const mutation = handleQuestKill(character, options.monsterId)
      if (mutation) this.persistQuestMutation(mutation)
      character = getSessionAccount()?.character ?? character
    }
    if (options.inventory && character) {
      const mutation = handleQuestInventory(character)
      if (mutation) this.persistQuestMutation(mutation)
      character = getSessionAccount()?.character ?? character
    }
    if (options.flags && character) {
      const mutation = handleQuestFlags(character)
      if (mutation) this.persistQuestMutation(mutation)
    }
  }

  private persistQuestMutation(mutation: QuestMutation): void {
    const patch: Partial<Character> = { quests: mutation.quests }
    if (mutation.inventory) patch.inventory = mutation.inventory
    if (mutation.copper !== undefined) {
      patch.copper = mutation.copper
      patch.gold = undefined
    }
    if (mutation.xpPatch) Object.assign(patch, mutation.xpPatch)
    const latest = updateCharacter(this.accountId, patch)
    if (latest) {
      this.onInventoryChange?.(latest.inventory ?? [])
      this.onCharacterChange?.(latest)
    }
    for (const message of mutation.messages) this.log('system', message)
  }

  /** Walking off an open edge moves to the neighbouring map at the matching offset. */
  private crossEdge(facing: Facing): void {
    const target = this.edgeTarget(facing)
    if (!target) return

    const arrival = resolveArrival(this.map, target, facing, this.x, this.y)
    this.map = target
    this.x = arrival.x
    this.y = arrival.y
    this.view.setMap(target)
    this.view.setFlags(this.flags())
    this.persistNow()
    this.log('travel', `You enter ${target.name}.`)
  }

  private edgeTarget(facing: Facing): MapScreen | null {
    const edge = this.map.edges[facing]
    if (edge.blocked || !edge.mapId) return null
    return getGameMap(edge.mapId)
  }

  private syncView(): void {
    this.view.setFlags(this.flags())
    this.view.setPlayer(this.x, this.y, this.facing)
    this.view.render()
    this.onStatusChange({
      location: this.describeLocation(),
      facing: this.describeFacing(),
    })
  }

  private describeLocation(): string {
    const groundId = this.map.ground[this.y]?.[this.x]
    const terrain = groundId ? this.assets.get(groundId)?.name : undefined
    const parts = [this.map.name, `${this.x}, ${this.y}`]
    if (terrain) parts.push(terrain)
    return parts.join(' · ')
  }

  private describeFacing(): string {
    const [dx, dy] = FACING_VECTORS[this.facing]
    const aheadX = this.x + dx
    const aheadY = this.y + dy

    if (isOutOfBounds(this.map, aheadX, aheadY)) {
      const edge = this.map.edges[this.facing]
      if (edge.blocked) return 'The way out is walled off'
      if (!edge.mapId) return 'The edge of the map'
      const target = getGameMap(edge.mapId)
      return target ? `Onward to ${target.name}` : `${edge.mapId} is missing`
    }

    const interactable =
      this.eventsAt(aheadX, aheadY, 'interact')[0] ??
      this.eventsAt(this.x, this.y, 'interact')[0]
    if (interactable) return `Press E — ${eventPrompt(interactable)}`

    const object = findObjectAt(this.map, aheadX, aheadY, this.flags())
    if (object) {
      const name = this.assets.get(object.assetId)?.name ?? object.assetId
      return `Facing ${name}`
    }

    return isTileBlocked(this.map, aheadX, aheadY) ? 'Blocked' : ''
  }

  private schedulePersist(): void {
    if (this.persistTimer !== null) window.clearTimeout(this.persistTimer)
    this.persistTimer = window.setTimeout(() => {
      this.persistTimer = null
      this.persistNow()
    }, PERSIST_DELAY_MS)
  }

  private persistNow(): void {
    const position: CharacterPosition = { mapId: this.map.id, x: this.x, y: this.y }
    updateCharacter(this.accountId, { position })
  }

  private logArrival(): void {
    if (sessionStorage.getItem(LANDING_STORAGE_KEY)) {
      sessionStorage.removeItem(LANDING_STORAGE_KEY)
      this.log('travel', 'Lindon Forrest: “The ship is behind you. Walk.”')
    }
    this.log('system', `You stand in ${this.map.name}.`)
  }

  private log(kind: LogKind, text: string): void {
    this.onLog?.(kind, text)
  }
}

function isOutOfBounds(map: MapScreen, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= map.width || y >= map.height
}

function lastTrailIndex(trail: WarpExit[], mapId: string): number {
  for (let i = trail.length - 1; i >= 0; i--) {
    if (trail[i].mapId === mapId) return i
  }
  return -1
}

/** Short verb for the status bar so the player knows E will do something. */
function eventPrompt(event: MapEvent): string {
  if (event.label) return event.label
  switch (event.type) {
    case 'sign':
      return 'Read'
    case 'examine':
      return 'Look closer'
    case 'warp':
      return 'Enter'
    case 'respawn':
      return 'Make camp'
    case 'loot':
      return 'Open'
    case 'gather':
      return 'Harvest'
    case 'encounter':
      return 'Something moves'
    case 'battle':
      return 'Fight'
    case 'shop':
      return 'Shop'
    case 'npc':
      return 'Talk'
    case 'quest':
      return 'Talk'
    case 'choice':
      return 'Look'
    default:
      return 'Interact'
  }
}

/**
 * Keeps the player's offset along the shared border when changing maps, so
 * stepping off at the top-left corner lands near the bottom-left of the map
 * above. Offsets are proportional in case the two maps are different sizes.
 */
function resolveArrival(
  from: MapScreen,
  to: MapScreen,
  facing: Facing,
  x: number,
  y: number,
): TilePoint {
  if (facing === 'north' || facing === 'south') {
    const arrivalY = facing === 'north' ? to.height - 1 : 0
    const preferred = scaleOffset(x, from.width, to.width)
    const free = nearestFree(preferred, to.width, (candidate) => !isTileBlocked(to, candidate, arrivalY))
    if (free !== null) return { x: free, y: arrivalY }
  } else {
    const arrivalX = facing === 'west' ? to.width - 1 : 0
    const preferred = scaleOffset(y, from.height, to.height)
    const free = nearestFree(preferred, to.height, (candidate) => !isTileBlocked(to, arrivalX, candidate))
    if (free !== null) return { x: arrivalX, y: free }
  }

  return getMapSpawn(to)
}

function scaleOffset(value: number, fromSize: number, toSize: number): number {
  if (fromSize <= 1 || toSize <= 1) return 0
  return Math.round((value / (fromSize - 1)) * (toSize - 1))
}

/** Walks outward from `preferred` so the player slides along the border rather than teleporting. */
function nearestFree(preferred: number, size: number, isFree: (value: number) => boolean): number | null {
  for (let offset = 0; offset < size; offset++) {
    for (const candidate of offset === 0 ? [preferred] : [preferred - offset, preferred + offset]) {
      if (candidate < 0 || candidate >= size) continue
      if (isFree(candidate)) return candidate
    }
  }
  return null
}

/**
 * Falls back to the default map's spawn when a character has never moved, when
 * its saved map no longer exists, or when the tile it saved has since been
 * walled off in the editor.
 */
function resolveStartPosition(character: Character): { map: MapScreen; x: number; y: number } {
  const saved = character.position
  if (saved) {
    const map = getGameMap(saved.mapId)
    if (map && !isTileBlocked(map, saved.x, saved.y)) {
      return { map, x: saved.x, y: saved.y }
    }
    if (map) {
      const spawn = getMapSpawn(map)
      return { map, x: spawn.x, y: spawn.y }
    }
  }

  const defaultId = getDefaultMapId()
  const map = getGameMap(defaultId)
  if (!map) throw new Error(`No playable maps found (looked for "${defaultId}").`)

  const spawn = getMapSpawn(map)
  return { map, x: spawn.x, y: spawn.y }
}

function joinList(parts: string[]): string {
  if (parts.length === 0) return 'nothing'
  if (parts.length === 1) return parts[0]
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

function fillItemPlaceholder(template: string, items: string): string {
  return template.replaceAll('{item}', items).replaceAll('{items}', items)
}

function characterLuck(character: Character): number {
  return applyEquipmentBonuses(character.stats, character.equipment).luk
}
