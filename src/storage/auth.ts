import { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_USERNAME } from '../config/admin'
import { CLASSES, type ClassId } from '../data/classes'
import type { InventoryEntry } from '../data/items/types'
import type { Equipment } from '../data/items/equipment'
import type { SkillId } from '../data/skills'
import type { QuestProgress } from '../data/quests/types'
import type { Stats } from '../data/stats'
import type { PanelLayout } from '../ui/PanelManager'

const STORAGE_KEY = 'rpg-natura-accounts'
const SESSION_KEY = 'rpg-natura-session'
const PENDING_REGISTRATION_KEY = 'rpg-natura-pending-registration'

export interface CharacterPosition {
  mapId: string
  x: number
  y: number
}

/** Tile you were standing on when you entered a map. Coming back out pops this. */
export interface WarpExit {
  mapId: string
  x: number
  y: number
  facing: 'north' | 'south' | 'east' | 'west'
}

export interface Character {
  name: string
  classId: ClassId
  level: number
  stats: Stats
  /** Absent on characters created before movement existed; backfilled on first load. */
  position?: CharacterPosition
  /** Where the player reappears. Set by camps and inns. */
  respawn?: CharacterPosition
  /** Nested map exits: the tile you left from, so leaving a cave puts you back beside the mouth. */
  warpTrail?: WarpExit[]
  /** Panel geometry and open state, keyed by panel id. Absent until first drag. */
  panels?: PanelLayout
  /** Bag contents. Absent on characters created before items existed. */
  inventory?: InventoryEntry[]
  /** How many piles the satchel can hold. Absent means the default of 12. */
  bagCapacity?: number
  /** Worn gear, keyed by slot. Double-click in the bag puts an item here. */
  equipment?: Equipment
  /** Gathering and lockpicking ranks. Absent skills count as 0. */
  skills?: Partial<Record<SkillId, number>>
  /** Epoch ms when a gather node is ready again, keyed by event id. */
  nodeReady?: Record<string, number>
  /** Current HP. Absent means full (equal to stats.hp). */
  hp?: number
  /** Current SP. Absent means full (equal to stats.sp). */
  sp?: number
  /** Unspent experience toward the next level. */
  xp?: number
  /**
   * Purse in copper, the smallest Exilian Arc. Display as gold/silver/copper.
   * Old saves used `gold` for this number; `purseCopper()` still reads it.
   */
  copper?: number
  /** @deprecated Old single-unit purse. Treated as copper when `copper` is absent. */
  gold?: number
  /** Premium currency. Never mixed into the copper purse. */
  arclight?: number
  /** Named world flags: opened crates, dead bosses, and the like. */
  flags?: Record<string, boolean>
  /** Quest journal, keyed by quest id. */
  quests?: Record<string, QuestProgress>
  /** Day clock. Rest jumps this forward; walking will feed it in step 19. */
  ticks?: number
  /** Remaining limited shop stock, keyed by shop id then item id. */
  shopStock?: Record<string, Record<string, number>>
}

export interface Account {
  id: string
  username: string
  email: string
  passwordHash: string
  character: Character | null
  createdAt: string
}

export interface PendingRegistration {
  username: string
  email: string
  passwordHash: string
}

interface AccountStore {
  accounts: Account[]
}

function readStore(): AccountStore {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return { accounts: [] }
  try {
    return JSON.parse(raw) as AccountStore
  } catch {
    return { accounts: [] }
  }
}

function writeStore(store: AccountStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(password)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function createId(): string {
  return crypto.randomUUID()
}

export function getPendingRegistration(): PendingRegistration | null {
  const raw = sessionStorage.getItem(PENDING_REGISTRATION_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as PendingRegistration
  } catch {
    return null
  }
}

export function setPendingRegistration(data: PendingRegistration): void {
  sessionStorage.setItem(PENDING_REGISTRATION_KEY, JSON.stringify(data))
}

export function clearPendingRegistration(): void {
  sessionStorage.removeItem(PENDING_REGISTRATION_KEY)
}

export async function registerAccount(
  username: string,
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const store = readStore()
  const normalizedUsername = username.trim().toLowerCase()
  const normalizedEmail = email.trim().toLowerCase()

  if (normalizedUsername === ADMIN_USERNAME) {
    return { ok: false, error: 'That username is reserved.' }
  }
  if (store.accounts.some((a) => a.username.toLowerCase() === normalizedUsername)) {
    return { ok: false, error: 'That username is already taken.' }
  }
  if (store.accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
    return { ok: false, error: 'An account with that email already exists.' }
  }

  setPendingRegistration({
    username: username.trim(),
    email: normalizedEmail,
    passwordHash: await hashPassword(password),
  })

  return { ok: true }
}

export async function finalizeRegistration(
  character: Character,
): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const pending = getPendingRegistration()
  if (!pending) {
    return { ok: false, error: 'Registration session expired. Please sign up again.' }
  }

  const store = readStore()
  const account: Account = {
    id: createId(),
    username: pending.username,
    email: pending.email,
    passwordHash: pending.passwordHash,
    character,
    createdAt: new Date().toISOString(),
  }

  store.accounts.push(account)
  writeStore(store)
  clearPendingRegistration()
  setSession(account.id)

  return { ok: true, account }
}

export async function login(
  identifier: string,
  password: string,
): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const store = readStore()
  const normalized = identifier.trim().toLowerCase()
  const passwordHash = await hashPassword(password)

  const account = store.accounts.find(
    (a) =>
      a.username.toLowerCase() === normalized || a.email.toLowerCase() === normalized,
  )

  if (!account || account.passwordHash !== passwordHash) {
    return { ok: false, error: 'Invalid username/email or password.' }
  }

  if (!account.character) {
    return { ok: false, error: 'This account has no character yet. Please complete registration.' }
  }

  setSession(account.id)
  return { ok: true, account }
}

export function setSession(accountId: string): void {
  sessionStorage.setItem(SESSION_KEY, accountId)
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY)
}

export function getSessionAccount(): Account | null {
  const accountId = sessionStorage.getItem(SESSION_KEY)
  if (!accountId) return null

  const store = readStore()
  return store.accounts.find((a) => a.id === accountId) ?? null
}

export function logout(): void {
  clearSession()
}

/** Writes a partial character update back to the signed-in account. */
export function updateCharacter(accountId: string, patch: Partial<Character>): Character | null {
  const store = readStore()
  const account = store.accounts.find((a) => a.id === accountId)
  if (!account?.character) return null

  account.character = { ...account.character, ...patch }
  writeStore(store)
  return account.character
}

/**
 * Creates the reserved admin account on first run so the map editor is reachable
 * on a fresh browser profile. Password is intentionally trivial: dev-only tooling.
 */
export async function ensureAdminAccount(): Promise<void> {
  const store = readStore()
  const existing = store.accounts.find((a) => a.username.toLowerCase() === ADMIN_USERNAME)
  const passwordHash = await hashPassword(ADMIN_PASSWORD)

  if (existing) {
    if (existing.passwordHash !== passwordHash || !existing.character) {
      existing.passwordHash = passwordHash
      existing.character ??= createAdminCharacter()
      writeStore(store)
    }
    return
  }

  store.accounts.push({
    id: createId(),
    username: ADMIN_USERNAME,
    email: ADMIN_EMAIL,
    passwordHash,
    character: createAdminCharacter(),
    createdAt: new Date().toISOString(),
  })

  writeStore(store)
}

function createAdminCharacter(): Character {
  return {
    name: 'Cartographer',
    classId: 'peddler',
    level: 1,
    stats: { ...CLASSES.peddler.baseStats },
    inventory: [],
    flags: {},
  }
}
