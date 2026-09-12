import type { LootEntry } from '../items/types'
import type { SkillId } from '../skills'
import { normalizeLootEntries } from '../items/inventory'

export type AssetKind = 'tile' | 'sprite'

export type AssetCategory = 'terrain' | 'prop' | 'location' | 'monster' | 'npc' | 'imported'

/** Simple procedural detail drawn over a tile's base colour. */
export type TileTexture =
  | 'flat'
  | 'noise'
  | 'grass'
  | 'waves'
  | 'dots'
  | 'rocks'
  | 'dunes'
  | 'planks'
  | 'tiles'
  | 'bricks'
  | 'carpet'
  | 'shells'
  | 'books'

export interface WorldAsset {
  id: string
  name: string
  kind: AssetKind
  category: AssetCategory
  /** builtin = colour + texture, emoji = glyph, file = imported image */
  source: 'builtin' | 'emoji' | 'file'
  color?: string
  accent?: string
  texture?: TileTexture
  glyph?: string
  path?: string
  width: number
  height: number
  /** Suggested default for collision auto-fill; not enforced by the editor. */
  solid?: boolean
}

export interface MapConnection {
  /** Target map id when crossing this edge */
  mapId: string | null
  /** If true, the edge cannot be crossed even when mapId is set */
  blocked: boolean
}

export interface MapEdges {
  north: MapConnection
  south: MapConnection
  east: MapConnection
  west: MapConnection
}

export interface TilePoint {
  x: number
  y: number
}

export type Facing = 'north' | 'south' | 'east' | 'west'

export const FACING_VECTORS: Record<Facing, readonly [number, number]> = {
  north: [0, -1],
  south: [0, 1],
  east: [1, 0],
  west: [-1, 0],
}

/** How a player action reaches an event. */
export type EventTrigger =
  /** Stepping onto the tile. */
  | 'enter'
  /** Pressing the interact key while facing or standing on the tile. */
  | 'interact'
  /** Trying to walk into the tile while it is blocked. */
  | 'bump'

export type EventType =
  | 'warp'
  | 'arrival'
  | 'respawn'
  | 'sign'
  | 'examine'
  | 'blocked_message'
  | 'choice'
  | 'loot'
  | 'gather'
  | 'encounter'
  | 'battle'
  | 'shop'
  | 'npc'
  | 'quest'

interface MapEventBase {
  id: string
  x: number
  y: number
  trigger: EventTrigger
  /** Free-text name shown in the editor's event list. */
  label?: string
  /** Event is inert unless this world flag is set. */
  requireFlag?: string
  /** Event is inert once this world flag is set. */
  hideWhenFlag?: string
  /** Event is inert until this quest/stage is reached. `questId` or `questId:stageId` or `questId:done`. */
  requireQuestStage?: string
  /** Event is inert once this quest/stage is reached. */
  hideWhenQuestStage?: string
}

/** Where a warp puts the player. Shared by warp events and warp choices. */
export interface WarpTarget {
  mapId: string
  /** Name of an arrival event on the target map. Wins over toX/toY when it resolves. */
  arrival?: string
  toX?: number
  toY?: number
  facing?: Facing
}

export interface WarpEvent extends MapEventBase, WarpTarget {
  type: 'warp'
}

export interface ArrivalEvent extends MapEventBase {
  type: 'arrival'
  /** Referenced by warps on other maps, e.g. "cave_mouth". */
  name: string
}

export interface RespawnEvent extends MapEventBase {
  type: 'respawn'
  text?: string
}

export interface SignEvent extends MapEventBase {
  type: 'sign'
  title?: string
  text: string
}

export interface ExamineEvent extends MapEventBase {
  type: 'examine'
  text: string
}

export interface BlockedMessageEvent extends MapEventBase {
  type: 'blocked_message'
  text: string
}

export type ChoiceAction =
  | { kind: 'close' }
  | { kind: 'message'; text: string }
  | { kind: 'respawn'; text?: string }
  | { kind: 'rest'; text?: string; setSpawn?: boolean }
  | ({ kind: 'warp' } & WarpTarget)
  | { kind: 'battle'; monsterId: string; setFlag?: string }
  | { kind: 'shop'; shopId: string }
  | { kind: 'quest'; questId: string }

export interface EventChoice {
  label: string
  action: ChoiceAction
}

export interface ChoiceEvent extends MapEventBase {
  type: 'choice'
  title?: string
  text: string
  choices: EventChoice[]
}

export interface LootEvent extends MapEventBase {
  type: 'loot'
  entries: LootEntry[]
  /** When true (the default), the table rolls once per character. */
  once?: boolean
  emptyText?: string
}

export interface GatherEvent extends MapEventBase {
  type: 'gather'
  skill: SkillId
  /** Succeed when d20 + skill is at least this. */
  difficulty: number
  /** Real-time wait after a gather, success or fail. Default 30000. */
  cooldownMs?: number
  entries: LootEntry[]
  busyText?: string
  failText?: string
  /** Shown on a successful pick. `{item}` becomes the gathered name. */
  successText?: string
}

export interface EncounterFocus {
  monsterId: string
  /** 0–100. After the zone chance hits, this roll can steal the spawn from the table. */
  chance: number
}

export interface EncounterEvent extends MapEventBase {
  type: 'encounter'
  /** Percent chance per step on any tile of the zone. */
  chance: number
  /** Zone width in tiles. Default 1. */
  w?: number
  /** Zone height in tiles. Default 1. */
  h?: number
  /** Overrides the map's encounterTableId for this zone. */
  tableId?: string
  /** Optional extra spawn on this tile — frequent, infrequent, or always. */
  focus?: EncounterFocus
  /**
   * @deprecated Old single-monster zones. Still rolls if no table resolves.
   * Prefer `focus` plus an area table.
   */
  monsterId?: string
}

/** A specific monster, not a random zone. Used for graves, bosses, and choice-led fights. */
export interface BattleEvent extends MapEventBase {
  type: 'battle'
  monsterId: string
  /** Optional line shown before the fight. */
  text?: string
  /** Set this world flag after a win. */
  setFlag?: string
}

export interface ShopEvent extends MapEventBase {
  type: 'shop'
  shopId: string
  text?: string
}

export interface NpcEvent extends MapEventBase {
  type: 'npc'
  npcId: string
}

export interface QuestEvent extends MapEventBase {
  type: 'quest'
  questId: string
  text?: string
}

export type MapEvent =
  | WarpEvent
  | ArrivalEvent
  | RespawnEvent
  | SignEvent
  | ExamineEvent
  | BlockedMessageEvent
  | ChoiceEvent
  | LootEvent
  | GatherEvent
  | EncounterEvent
  | BattleEvent
  | ShopEvent
  | NpcEvent
  | QuestEvent

export interface MapObject {
  id: string
  assetId: string
  x: number
  y: number
  layer: number
  meta?: Record<string, unknown>
}

export interface MapScreen {
  id: string
  name: string
  width: number
  height: number
  tileSize: number
  edges: MapEdges
  /** Row-major ground layer: ground[y][x] */
  ground: (string | null)[][]
  /** Row-major blocked flags: collision[y][x]. Invisible in the editor overlay sense; live view may cue it. */
  collision: boolean[][]
  /**
   * Gameplay-only raised-box overlay, painted by hand. Drawn in live view even when
   * autodraw would skip the tile (objects, walkable ground, etc.).
   */
  raised: boolean[][]
  objects: MapObject[]
  /** Tile-anchored triggers: warps, signs, prompts. */
  events: MapEvent[]
  /** Where a player lands with no other arrival rule. Falls back to map centre. */
  spawn?: TilePoint
  /** Default d20 table for generic encounter zones on this map. */
  encounterTableId?: string
}

export interface WorldManifest {
  version: number
  defaultMapId: string
  tileSize: number
  /** Only imported file assets are persisted; builtins live in builtinAssets.ts */
  assets: WorldAsset[]
  maps: string[]
}

export function createEmptyConnection(): MapConnection {
  return { mapId: null, blocked: false }
}

export function createDefaultEdges(): MapEdges {
  return {
    north: createEmptyConnection(),
    south: createEmptyConnection(),
    east: createEmptyConnection(),
    west: createEmptyConnection(),
  }
}

export function createGrid<T>(width: number, height: number, fill: T): T[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => fill))
}

export function createMapScreen(options: {
  id: string
  name: string
  width: number
  height: number
  tileSize?: number
  defaultGroundId?: string | null
}): MapScreen {
  const { width, height } = options
  return {
    id: options.id,
    name: options.name,
    width,
    height,
    tileSize: options.tileSize ?? 32,
    edges: createDefaultEdges(),
    ground: createGrid<string | null>(width, height, options.defaultGroundId ?? 'tile:plains'),
    collision: createGrid(width, height, false),
    raised: createGrid(width, height, false),
    objects: [],
    events: [],
  }
}

/**
 * Repairs maps loaded from disk: fills in missing collision data, pads ragged
 * rows, and drops objects that fell outside the map bounds after a resize.
 */
export function normalizeMap(raw: MapScreen): MapScreen {
  const width = Math.max(1, Math.floor(raw.width))
  const height = Math.max(1, Math.floor(raw.height))

  const ground: (string | null)[][] = []
  const collision: boolean[][] = []
  const raised: boolean[][] = []

  for (let y = 0; y < height; y++) {
    const groundRow = raw.ground?.[y] ?? []
    const collisionRow = raw.collision?.[y] ?? []
    const raisedRow = raw.raised?.[y] ?? []
    ground.push(Array.from({ length: width }, (_, x) => groundRow[x] ?? null))
    collision.push(Array.from({ length: width }, (_, x) => collisionRow[x] === true))
    raised.push(Array.from({ length: width }, (_, x) => raisedRow[x] === true))
  }

  return {
    ...raw,
    width,
    height,
    tileSize: raw.tileSize || 32,
    edges: { ...createDefaultEdges(), ...raw.edges },
    ground,
    collision,
    raised,
    objects: (raw.objects ?? []).filter(
      (object) => object.x >= 0 && object.y >= 0 && object.x < width && object.y < height,
    ),
    events: (raw.events ?? [])
      .filter((event) => event.x >= 0 && event.y >= 0 && event.x < width && event.y < height)
      .map((event) => {
        if (event.type === 'loot' || event.type === 'gather') {
          return { ...event, entries: normalizeLootEntries(event.entries) }
        }
        if (event.type === 'encounter') return normalizeEncounterEvent(event)
        return event
      }),
    encounterTableId: String(raw.encounterTableId ?? '').trim() || undefined,
  }
}

function normalizeEncounterEvent(event: EncounterEvent): EncounterEvent {
  const chance = Math.max(1, Math.min(100, Math.floor(Number(event.chance) || 30)))
  const w = Math.max(1, Math.floor(event.w ?? 1))
  const h = Math.max(1, Math.floor(event.h ?? 1))
  const tableId = String(event.tableId ?? '').trim() || undefined
  const focusRaw = event.focus
  const focusMonster = String(focusRaw?.monsterId ?? '').trim()
  const focusChance = Math.max(0, Math.min(100, Math.floor(Number(focusRaw?.chance) || 0)))
  const focus =
    focusMonster && focusChance > 0 ? { monsterId: focusMonster, chance: focusChance } : undefined
  const monsterId = String(event.monsterId ?? '').trim() || undefined
  return {
    ...event,
    chance,
    w,
    h,
    tableId,
    focus,
    monsterId: focus ? undefined : monsterId,
  }
}

/** Resizes a map in place-safe fashion, preserving overlapping content. */
export function resizeMap(map: MapScreen, width: number, height: number): MapScreen {
  return normalizeMap({ ...map, width, height })
}

export function isTileBlocked(map: MapScreen, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true
  return map.collision[y]?.[x] === true
}

export function findObjectAt(
  map: MapScreen,
  x: number,
  y: number,
  flags?: Record<string, boolean>,
): MapObject | undefined {
  let found: MapObject | undefined
  for (const object of map.objects) {
    if (object.x !== x || object.y !== y) continue
    if (!objectIsVisible(object, flags)) continue
    if (!found || object.layer >= found.layer) found = object
  }
  return found
}

/**
 * Resolves where a player should stand on arrival. Uses the authored spawn when
 * it is usable, otherwise the walkable tile closest to the centre of the map.
 */
export function getMapSpawn(map: MapScreen): TilePoint {
  const authored = map.spawn
  if (authored && !isTileBlocked(map, authored.x, authored.y)) {
    return { x: authored.x, y: authored.y }
  }

  const centreX = (map.width - 1) / 2
  const centreY = (map.height - 1) / 2
  let best: TilePoint | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (isTileBlocked(map, x, y)) continue
      const distance = (x - centreX) ** 2 + (y - centreY) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = { x, y }
      }
    }
  }

  return best ?? { x: 0, y: 0 }
}

export function eventZone(event: MapEvent): { x: number; y: number; w: number; h: number } {
  if (event.type === 'encounter') {
    return {
      x: event.x,
      y: event.y,
      w: Math.max(1, Math.floor(event.w ?? 1)),
      h: Math.max(1, Math.floor(event.h ?? 1)),
    }
  }
  return { x: event.x, y: event.y, w: 1, h: 1 }
}

export function eventCoversTile(event: MapEvent, x: number, y: number): boolean {
  const zone = eventZone(event)
  return x >= zone.x && x < zone.x + zone.w && y >= zone.y && y < zone.y + zone.h
}

export function flagOn(flags: Record<string, boolean> | undefined, name: string | undefined): boolean {
  if (!name) return false
  return flags?.[name] === true
}

export function eventIsActive(event: MapEvent, flags?: Record<string, boolean>): boolean {
  if (flagOn(flags, event.hideWhenFlag)) return false
  if (event.requireFlag && !flagOn(flags, event.requireFlag)) return false
  return true
}

export function objectIsVisible(object: MapObject, flags?: Record<string, boolean>): boolean {
  const hideWhen = typeof object.meta?.hideWhen === 'string' ? object.meta.hideWhen : undefined
  const showWhen = typeof object.meta?.showWhen === 'string' ? object.meta.showWhen : undefined
  if (flagOn(flags, hideWhen)) return false
  if (showWhen && !flagOn(flags, showWhen)) return false
  return true
}

export function findEventsAt(
  map: MapScreen,
  x: number,
  y: number,
  trigger: EventTrigger,
  flags?: Record<string, boolean>,
): MapEvent[] {
  return map.events.filter(
    (event) => event.trigger === trigger && eventCoversTile(event, x, y) && eventIsActive(event, flags),
  )
}

/** Resolves where a warp puts the player, preferring a named arrival over raw coordinates. */
export function resolveWarpTarget(target: WarpTarget, destination: MapScreen): TilePoint {
  const door = authoredDoor(target, destination)
  if (door && !isTileBlocked(destination, door.x, door.y)) {
    return door
  }
  if (door) {
    const beside = standBeside(destination, door, target.facing)
    if (beside) return beside
  }
  return getMapSpawn(destination)
}

function authoredDoor(target: WarpTarget, destination: MapScreen): TilePoint | null {
  if (target.arrival) {
    const named = destination.events.find(
      (event): event is ArrivalEvent => event.type === 'arrival' && event.name === target.arrival,
    )
    if (named) return { x: named.x, y: named.y }
  }

  if (typeof target.toX === 'number' && typeof target.toY === 'number') {
    return { x: target.toX, y: target.toY }
  }

  return null
}

const CARDINAL_ORDER: Facing[] = ['south', 'west', 'east', 'north']

function oppositeFacing(facing: Facing): Facing {
  if (facing === 'north') return 'south'
  if (facing === 'south') return 'north'
  if (facing === 'east') return 'west'
  return 'east'
}

/**
 * Walkable tile next to `origin`. Prefers the facing direction (in front of a
 * door), then the other cardinals, then diagonals.
 */
export function standBeside(
  map: MapScreen,
  origin: TilePoint,
  prefer?: Facing,
): TilePoint | null {
  const order: Facing[] = prefer
    ? [
        prefer,
        oppositeFacing(prefer),
        ...CARDINAL_ORDER.filter((facing) => facing !== prefer && facing !== oppositeFacing(prefer)),
      ]
    : CARDINAL_ORDER

  for (const facing of order) {
    const [dx, dy] = FACING_VECTORS[facing]
    const x = origin.x + dx
    const y = origin.y + dy
    if (!isTileBlocked(map, x, y)) return { x, y }
  }

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue
      const x = origin.x + dx
      const y = origin.y + dy
      if (!isTileBlocked(map, x, y)) return { x, y }
    }
  }

  return null
}
