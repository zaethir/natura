const STORAGE_KEY = 'rpg-natura-keybindings'

export type KeyAction =
  | 'north'
  | 'south'
  | 'west'
  | 'east'
  | 'interact'
  | 'character'
  | 'log'
  | 'bag'
  | 'equipment'
  | 'quests'
  | 'options'

export interface KeyBinding {
  /** KeyboardEvent.code, e.g. KeyQ */
  code: string
  /** Optional second code. Movement keeps the arrows here. */
  alt?: string
}

export const ACTION_LABELS: Record<KeyAction, string> = {
  north: 'Move north',
  south: 'Move south',
  west: 'Move west',
  east: 'Move east',
  interact: 'Interact',
  character: 'Character panel',
  log: 'Log panel',
  bag: 'Bag panel',
  equipment: 'Equipment panel',
  quests: 'Quest log',
  options: 'Options',
}

export const ACTION_ORDER: KeyAction[] = [
  'north',
  'south',
  'west',
  'east',
  'interact',
  'character',
  'log',
  'bag',
  'equipment',
  'quests',
  'options',
]

export const PANEL_ACTIONS: Array<Extract<KeyAction, 'character' | 'log' | 'bag' | 'equipment' | 'quests' | 'options'>> = [
  'character',
  'log',
  'bag',
  'equipment',
  'quests',
  'options',
]

export const DEFAULT_BINDINGS: Record<KeyAction, KeyBinding> = {
  north: { code: 'KeyW', alt: 'ArrowUp' },
  south: { code: 'KeyS', alt: 'ArrowDown' },
  west: { code: 'KeyA', alt: 'ArrowLeft' },
  east: { code: 'KeyD', alt: 'ArrowRight' },
  interact: { code: 'KeyE', alt: 'Space' },
  character: { code: 'KeyC' },
  log: { code: 'KeyL' },
  bag: { code: 'KeyB' },
  equipment: { code: 'KeyI' },
  quests: { code: 'KeyQ' },
  options: { code: 'KeyO' },
}

export const KEYBOARD_ROWS: string[][] = [
  ['Escape', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'],
  ['Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM'],
  ['Space', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'],
]

const SHORT_LABELS: Record<string, string> = {
  Escape: 'Esc',
  Tab: 'Tab',
  Space: 'Space',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowRight: '→',
  Digit0: '0',
  Digit1: '1',
  Digit2: '2',
  Digit3: '3',
  Digit4: '4',
  Digit5: '5',
  Digit6: '6',
  Digit7: '7',
  Digit8: '8',
  Digit9: '9',
  Enter: 'Enter',
}

export function codeLabel(code: string): string {
  if (SHORT_LABELS[code]) return SHORT_LABELS[code]
  if (code.startsWith('Key') && code.length === 4) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return code
}

export function bindingLabel(binding: KeyBinding): string {
  return binding.alt ? `${codeLabel(binding.code)} / ${codeLabel(binding.alt)}` : codeLabel(binding.code)
}

function readStore(): Partial<Record<KeyAction, KeyBinding>> {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Partial<Record<KeyAction, KeyBinding>>
  } catch {
    return {}
  }
}

export function loadBindings(): Record<KeyAction, KeyBinding> {
  const saved = readStore()
  const next = { ...DEFAULT_BINDINGS }
  for (const action of Object.keys(DEFAULT_BINDINGS) as KeyAction[]) {
    const row = saved[action]
    if (!row || typeof row.code !== 'string' || !row.code) continue
    next[action] = {
      code: row.code,
      alt: typeof row.alt === 'string' && row.alt ? row.alt : DEFAULT_BINDINGS[action].alt,
    }
  }
  return next
}

export function saveBindings(bindings: Record<KeyAction, KeyBinding>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings))
}

export function resetBindings(): Record<KeyAction, KeyBinding> {
  localStorage.removeItem(STORAGE_KEY)
  return { ...DEFAULT_BINDINGS }
}

export function matchesBinding(binding: KeyBinding, code: string): boolean {
  return binding.code === code || binding.alt === code
}

export function findAction(bindings: Record<KeyAction, KeyBinding>, code: string): KeyAction | null {
  for (const action of Object.keys(bindings) as KeyAction[]) {
    if (matchesBinding(bindings[action], code)) return action
  }
  return null
}

export function actionForCode<T extends KeyAction>(
  bindings: Record<KeyAction, KeyBinding>,
  code: string,
  group: readonly T[],
): T | null {
  for (const action of group) {
    if (matchesBinding(bindings[action], code)) return action
  }
  return null
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
}

export function conflictFor(
  bindings: Record<KeyAction, KeyBinding>,
  action: KeyAction,
  code: string,
): KeyAction | null {
  for (const other of Object.keys(bindings) as KeyAction[]) {
    if (other === action) continue
    if (matchesBinding(bindings[other], code)) return other
  }
  return null
}
