import { CLASSES } from '../../data/classes'
import { getItem } from '../../data/items/catalog'
import { ENEMY_MOVE_LABELS } from '../../data/monsters/types'
import { escapeHtml } from '../../router'
import { resourceBar } from '../../ui/elements'
import {
  CombatEngine,
  combatHealFor,
  type CombatOutcome,
  type QueuedPlayerAction,
} from './engine'

export interface BattleOpenOptions {
  engine: CombatEngine
  classId: keyof typeof CLASSES
  host?: HTMLElement
  tint?: string | null
}

export interface BattleClose {
  outcome: CombatOutcome
}

type Menu = 'commands' | 'skills' | 'items'

const ACTION_LABEL: Record<QueuedPlayerAction['kind'], string> = {
  attack: 'Atk',
  item: 'Item',
  flee: 'Flee',
}

const WAIT_MS = 700

/**
 * Player-strip battle popup. Other layouts (Borrow Character first) stay as
 * later visual-style options — do not fork this into those here.
 */
export function openBattle(options: BattleOpenOptions): Promise<BattleClose> {
  const { engine } = options
  const skills = CLASSES[options.classId].skills

  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'combat-overlay'
    overlay.innerHTML = `
      <div class="combat-panel" role="dialog" aria-modal="true" aria-label="Battle">
        <header class="combat-title">
          <span class="combat-title-mark"></span>
          <span class="combat-title-text">Battle</span>
        </header>
        <div class="combat-body">
          <div class="combat-strip" data-player-strip>
            <span class="combat-strip-name" data-player-name></span>
            <div class="combat-strip-bars">
              <div data-player-hp></div>
              <div data-player-sp></div>
            </div>
            <div class="combat-float-host" data-float-player></div>
          </div>
          <div class="combat-stage">
            <div data-enemy-hp></div>
            <div class="combat-sprite" data-enemy-sprite>
              <span class="combat-sprite-glyph" data-enemy-glyph></span>
              <span class="combat-sprite-name" data-enemy-name></span>
              <div class="combat-float-host" data-float-enemy></div>
            </div>
          </div>
          <div class="combat-queues">
            <div>
              <div class="combat-queue-label">You</div>
              <div class="combat-queue" data-player-queue></div>
            </div>
            <div>
              <div class="combat-queue-label">Foe</div>
              <div class="combat-queue" data-enemy-queue></div>
            </div>
          </div>
          <div class="combat-menu" data-menu></div>
        </div>
      </div>
    `

    let menu: Menu = 'commands'
    let locked = false
    let closed = false

    const close = (outcome: CombatOutcome) => {
      if (closed) return
      closed = true
      document.removeEventListener('keydown', onKeyDown, true)
      overlay.remove()
      resolve({ outcome })
    }

    const paint = () => {
      const snap = engine.snapshot()
      overlay.querySelector('[data-player-name]')!.textContent = snap.player.name
      overlay.querySelector('[data-enemy-name]')!.textContent = snap.enemy.name
      overlay.querySelector('[data-enemy-glyph]')!.textContent = snap.enemy.glyph
      const sprite = overlay.querySelector('[data-enemy-sprite]')
      if (sprite) {
        sprite.className = `combat-sprite${options.tint ? ` is-${options.tint}` : ''}`
      }

      mountBar(overlay.querySelector('[data-player-hp]')!, {
        kind: 'hp',
        label: 'HP',
        current: snap.player.hp,
        max: snap.player.maxHp,
        compact: true,
      })
      mountBar(overlay.querySelector('[data-player-sp]')!, {
        kind: 'sp',
        label: 'SP',
        current: snap.player.sp,
        max: snap.player.maxSp,
        compact: true,
      })
      mountBar(overlay.querySelector('[data-enemy-hp]')!, {
        kind: 'hp',
        label: 'HP',
        current: snap.enemy.hp,
        max: snap.enemy.maxHp,
      })

      const playerQueue = overlay.querySelector('[data-player-queue]')!
      playerQueue.replaceChildren(
        ...snap.playerQueue.map((action, index) => {
          const slot = document.createElement('button')
          slot.type = 'button'
          slot.className = 'combat-slot'
          slot.disabled = locked || action === null
          slot.dataset.clear = String(index)
          if (action) {
            slot.classList.add('is-filled')
            slot.textContent =
              action.kind === 'item' ? getItem(action.itemId)?.glyph ?? 'Item' : ACTION_LABEL[action.kind]
          } else {
            slot.textContent = String(index + 1)
          }
          if (snap.resolvingSlot === index) slot.classList.add('is-active')
          return slot
        }),
      )

      const enemyQueue = overlay.querySelector('[data-enemy-queue]')!
      enemyQueue.replaceChildren(
        ...snap.enemyTelegraph.map((move, index) => {
          const slot = document.createElement('div')
          slot.className = 'combat-slot'
          if (move) {
            slot.classList.add('is-filled', 'is-telegraph')
            slot.textContent = ENEMY_MOVE_LABELS[move]
          } else {
            slot.textContent = '?'
          }
          if (snap.resolvingSlot === index) slot.classList.add('is-active')
          return slot
        }),
      )

      paintMenu()
    }

    const paintMenu = () => {
      const host = overlay.querySelector('[data-menu]')!
      if (locked) {
        host.replaceChildren()
        return
      }

      if (menu === 'skills') {
        host.innerHTML = `
          <p class="combat-hint">No combat skills yet. They will land with the Skills panel.</p>
          ${skills.map((skill) => `<button type="button" class="combat-cmd" disabled>${escapeHtml(skill.name)}</button>`).join('')}
          <button type="button" class="combat-cmd" data-back>Back</button>
        `
        return
      }

      if (menu === 'items') {
        const piles = engine.usableItems()
        if (piles.length === 0) {
          host.innerHTML = `
            <p class="combat-hint">Nothing here that would help in a fight.</p>
            <button type="button" class="combat-cmd" data-back>Back</button>
          `
          return
        }
        host.replaceChildren(
          ...piles.map((pile) => {
            const item = getItem(pile.itemId)
            const heal = combatHealFor(pile.itemId)
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'combat-cmd'
            button.dataset.itemUid = pile.uid
            button.dataset.itemId = pile.itemId
            button.textContent = `${item?.glyph ?? '·'} ${item?.name ?? pile.itemId} ×${pile.qty}${heal?.hp ? `  +${heal.hp} HP` : ''}${heal?.sp ? `  +${heal.sp} SP` : ''}`
            return button
          }),
          backButton(),
        )
        return
      }

      const confirm = engine.canConfirm()
      host.innerHTML = `
        <div class="combat-commands">
          <button type="button" class="combat-cmd" data-cmd="attack">Attack</button>
          <button type="button" class="combat-cmd" data-cmd="skills">Skills</button>
          <button type="button" class="combat-cmd" data-cmd="items">Items</button>
          <button type="button" class="combat-cmd" data-cmd="flee">Flee</button>
        </div>
        <button type="button" class="combat-confirm" data-confirm ${confirm ? '' : 'disabled'}>
          Confirm
        </button>
      `
    }

    const spawnFloat = (target: 'player' | 'enemy', text: string) => {
      const host = overlay.querySelector(`[data-float-${target}]`)
      if (!host) return
      const el = document.createElement('span')
      el.className = 'combat-float'
      if (text === 'Miss' || text === 'Fail' || text === '…') el.classList.add('is-miss')
      else if (text === 'Crit') el.classList.add('is-crit')
      else if (text.startsWith('+') || text === 'Flee') el.classList.add('is-heal')
      el.textContent = text
      host.append(el)
      window.setTimeout(() => el.remove(), 900)
    }

    const runRound = async () => {
      locked = true
      menu = 'commands'
      paint()
      const { beats, outcome } = engine.resolveRound()
      for (const beat of beats) {
        engine.previewBeat(beat.timelineIndex)
        paint()
        mountBar(overlay.querySelector('[data-player-hp]')!, {
          kind: 'hp',
          label: 'HP',
          current: beat.playerHp,
          max: engine.snapshot().player.maxHp,
          compact: true,
        })
        mountBar(overlay.querySelector('[data-enemy-hp]')!, {
          kind: 'hp',
          label: 'HP',
          current: beat.enemyHp,
          max: engine.snapshot().enemy.maxHp,
        })
        spawnFloat(beat.target, beat.text)
        await wait(WAIT_MS)
      }
      if (outcome) {
        close(outcome)
        return
      }
      engine.beginNextRound()
      locked = false
      paint()
    }

    const onClick = (event: MouseEvent) => {
      if (locked) return
      const target = (event.target as HTMLElement).closest<HTMLElement>('button')
      if (!target) return

      if (target.dataset.clear) {
        engine.clearFrom(Number(target.dataset.clear))
        paint()
        return
      }
      if (target.dataset.back !== undefined) {
        menu = 'commands'
        paint()
        return
      }
      if (target.dataset.confirm !== undefined) {
        if (engine.canConfirm()) void runRound()
        return
      }
      if (target.dataset.itemUid && target.dataset.itemId) {
        engine.queue({ kind: 'item', uid: target.dataset.itemUid, itemId: target.dataset.itemId })
        menu = 'commands'
        paint()
        return
      }
      const cmd = target.dataset.cmd
      if (cmd === 'attack') {
        engine.queue({ kind: 'attack' })
        paint()
        return
      }
      if (cmd === 'flee') {
        engine.queue({ kind: 'flee' })
        paint()
        return
      }
      if (cmd === 'skills') {
        menu = 'skills'
        paint()
        return
      }
      if (cmd === 'items') {
        menu = 'items'
        paint()
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (locked) {
        event.preventDefault()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (menu !== 'commands') {
          menu = 'commands'
          paint()
          return
        }
        const filled = engine.snapshot().playerQueue.findLastIndex((slot) => slot !== null)
        if (filled >= 0) {
          engine.clearFrom(filled)
          paint()
        }
        return
      }
      if (event.key === 'Enter' && engine.canConfirm() && menu === 'commands') {
        event.preventDefault()
        void runRound()
      }
    }

    overlay.addEventListener('click', onClick)
    document.addEventListener('keydown', onKeyDown, true)
    const host = options.host ?? document.body
    host.append(overlay)
    paint()
  })
}

function mountBar(
  host: Element,
  options: { kind: 'hp' | 'sp'; label: string; current: number; max: number; compact?: boolean },
): void {
  host.replaceChildren(resourceBar(options))
}

function backButton(): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'combat-cmd'
  button.dataset.back = ''
  button.textContent = 'Back'
  return button
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export interface SpoilsLine {
  label: string
  detail?: string
}

export function openSpoils(options: {
  title: string
  kicker?: string
  lines: SpoilsLine[]
  host?: HTMLElement
}): Promise<void> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'spoils-overlay'
    overlay.innerHTML = `
      <div class="spoils-card" role="dialog" aria-modal="true">
        <div class="spoils-inner">
          <p class="spoils-kicker">${escapeHtml(options.kicker ?? 'Spoils')}</p>
          <h2 class="spoils-title">${escapeHtml(options.title)}</h2>
          <ul class="spoils-list">
            ${options.lines
              .map(
                (line) =>
                  `<li><span>${escapeHtml(line.label)}</span>${
                    line.detail ? `<span class="muted">${escapeHtml(line.detail)}</span>` : ''
                  }</li>`,
              )
              .join('')}
          </ul>
          <button type="button" class="btn btn-primary btn-block" data-spoils-close>Take them</button>
        </div>
      </div>
    `

    const close = () => {
      document.removeEventListener('keydown', onKeyDown, true)
      overlay.remove()
      resolve()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (event.key === 'Escape' || event.key === 'Enter') {
        event.preventDefault()
        close()
      }
    }

    overlay.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('[data-spoils-close]')) close()
    })

    document.addEventListener('keydown', onKeyDown, true)
    ;(options.host ?? document.body).append(overlay)
    overlay.querySelector<HTMLButtonElement>('[data-spoils-close]')?.focus()
  })
}
