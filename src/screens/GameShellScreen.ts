import { CLASSES } from '../data/classes'
import { purseArclight, purseCopper } from '../data/currency'
import { GameSession } from '../game/GameSession'
import { escapeHtml, navigate } from '../router'
import { canOpenMapEditor } from '../storage/admin'
import { actionForCode, isTypingTarget, loadBindings, PANEL_ACTIONS } from '../storage/keybindings'
import {
  getSessionAccount,
  logout,
  updateCharacter,
  type Character,
} from '../storage/auth'
import { bagCapacity, describeDrop, removeQty } from '../data/items/inventory'
import { getItem } from '../data/items/catalog'
import { describeUse, itemRestore, restoreLine } from '../data/items/use'
import { currentHp, currentSp } from '../data/vitals'
import { equipFromBag, unequipToBag, type Equipment } from '../data/items/equipment'
import type { EquipSlot, InventoryEntry, ItemDef } from '../data/items/types'
import { openDialogue } from '../game/dialogue'
import { characterPanelDefinition, CharacterView } from '../ui/CharacterPanel'
import { bagPanelDefinition, BagView } from '../ui/BagPanel'
import { equipmentPanelDefinition, EquipmentView } from '../ui/EquipmentPanel'
import { logPanelDefinition, MessageLog } from '../ui/MessageLog'
import { optionsPanelDefinition, OptionsView } from '../ui/OptionsPanel'
import { PanelManager } from '../ui/PanelManager'
import { questLogPanelDefinition, QuestLogView } from '../ui/QuestLogPanel'
import { naturaMark, railIcon } from '../ui/railMark'
import type { Screen } from './screenUtils'

/** Panels a new character starts with. Everything else opens from the rail. */
const DEFAULT_OPEN = ['character', 'log']
const RAIL_FOLD_KEY = 'rpg-natura-rail-folded'

function navItem(id: string, label: string, disabled = false): string {
  return `
    <button type="button" class="nav-item" data-panel="${id}" ${disabled ? 'disabled' : ''} title="${label}">
      <span class="nav-icon">${railIcon(id)}</span>
      <span class="nav-label">${label}</span>
    </button>
  `
}

export class GameShellScreen implements Screen {
  private session: GameSession | null = null
  private panels: PanelManager | null = null
  private log: MessageLog | null = null
  private bag: BagView | null = null
  private equipment: EquipmentView | null = null
  private characterView: CharacterView | null = null
  private questLog: QuestLogView | null = null
  private options: OptionsView | null = null
  private handlePanelKeys: ((event: KeyboardEvent) => void) | null = null

  mount(container: HTMLElement): void {
    const account = getSessionAccount()
    if (!account?.character) {
      navigate('login')
      return
    }

    const { character } = account
    const gameClass = CLASSES[character.classId]
    const showAdminLink = canOpenMapEditor()

    container.innerHTML = `
      <div class="game-shell">
        <aside class="game-sidebar" id="game-sidebar">
          <button type="button" class="sidebar-logo" id="sidebar-fold-btn" title="Fold sidebar" aria-label="Fold sidebar" aria-expanded="true">
            ${naturaMark()}
          </button>

          <nav class="sidebar-menu" aria-label="Game panels">
            ${navItem('options', 'Options')}
            ${navItem('character', 'Character')}
            ${navItem('log', 'Log')}
            ${navItem('bag', 'Bag')}
            ${navItem('equipment', 'Equipment')}
            ${navItem('quests', 'Quests')}
            ${navItem('actions', 'Actions', true)}
            ${navItem('collection', 'Collection', true)}
          </nav>

          <div class="sidebar-identity">
            <h2>${escapeHtml(character.name)}</h2>
            <p class="sidebar-class">${gameClass.name} · Lv ${character.level}</p>
          </div>

          <button type="button" class="nav-item sidebar-logout" id="logout-btn" title="Log out">
            <span class="nav-icon">${railIcon('logout')}</span>
            <span class="nav-label">Log Out</span>
          </button>
          ${
            showAdminLink
              ? `<div class="sidebar-dev">
                   <button type="button" class="btn btn-secondary btn-block" id="map-editor-btn">Map Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="item-editor-btn">Item Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="monster-editor-btn">Monster Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="shop-editor-btn">Shop Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="npc-editor-btn">NPC Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="quest-editor-btn">Quest Editor (Dev)</button>
                   <button type="button" class="btn btn-secondary btn-block" id="encounter-editor-btn">Encounter Editor (Dev)</button>
                 </div>`
              : ''
          }
        </aside>

        <main class="game-main">
          <section class="game-viewport">
            <div class="viewport-stage">
              <canvas id="world-canvas" class="world-canvas"></canvas>
            </div>
            <footer class="viewport-status">
              <span class="status-location" id="status-location"></span>
              <span class="status-facing" id="status-facing"></span>
              <span class="status-hint">WASD or arrows · E interact · Q quests · O options</span>
            </footer>
          </section>

          <div class="panel-layer" id="panel-layer"></div>
        </main>
      </div>
    `

    container.querySelector('#logout-btn')?.addEventListener('click', () => {
      logout()
      navigate('landing')
    })

    container.querySelector('#map-editor-btn')?.addEventListener('click', () => {
      navigate('admin-map-editor')
    })
    container.querySelector('#item-editor-btn')?.addEventListener('click', () => {
      navigate('admin-item-editor')
    })
    container.querySelector('#monster-editor-btn')?.addEventListener('click', () => {
      navigate('admin-monster-editor')
    })
    container.querySelector('#shop-editor-btn')?.addEventListener('click', () => {
      navigate('admin-shop-editor')
    })
    container.querySelector('#npc-editor-btn')?.addEventListener('click', () => {
      navigate('admin-npc-editor')
    })
    container.querySelector('#quest-editor-btn')?.addEventListener('click', () => {
      navigate('admin-quest-editor')
    })
    container.querySelector('#encounter-editor-btn')?.addEventListener('click', () => {
      navigate('admin-encounter-editor')
    })

    this.startPanels(container, account.id, character)
    this.startSession(container, account.id, character)
    this.bindRailFold(container)
  }

  unmount(): void {
    if (this.handlePanelKeys) {
      window.removeEventListener('keydown', this.handlePanelKeys)
      this.handlePanelKeys = null
    }
    this.session?.destroy()
    this.session = null
    this.panels?.destroy()
    this.panels = null
    this.bag?.destroy()
    this.bag = null
    this.equipment?.destroy()
    this.equipment = null
    this.options?.destroy()
    this.options = null
    this.characterView = null
    this.questLog = null
    this.log = null
  }

  private startPanels(container: HTMLElement, accountId: string, character: Character): void {
    const layer = container.querySelector<HTMLElement>('#panel-layer')
    if (!layer) return

    const railButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-panel]'),
    )
    const syncRail = (panels: PanelManager) => {
      for (const button of railButtons) {
        const id = button.dataset.panel
        button.classList.toggle('is-open', id ? panels.isOpen(id) : false)
      }
    }

    const manager = new PanelManager({
      layer,
      onLayoutChange: (layout) => {
        updateCharacter(accountId, { panels: layout })
        syncRail(manager)
      },
    })
    this.panels = manager

    const log = new MessageLog()
    this.log = log

    const characterView = new CharacterView(character)
    this.characterView = characterView

    const persistLoadout = (inventory: Character['inventory'], equipment: Equipment) => {
      const latest = updateCharacter(accountId, { inventory, equipment })
      if (!latest) return
      bag.setState(latest.inventory ?? [], bagCapacity(latest.bagCapacity))
      bag.setPurse(purseCopper(latest), purseArclight(latest))
      gear.setState(latest.equipment ?? {})
      characterView.setCharacter(latest)
    }

    const bag = new BagView({
      onChange: (inventory) => {
        updateCharacter(accountId, { inventory })
      },
      onLog: (kind, text) => log.push(kind, text),
      onUse: (uid, item) => this.useFromBag(accountId, uid, item),
      onEquip: (uid) => {
        const latest = getSessionAccount()?.character
        if (!latest) return
        const result = equipFromBag(
          latest.inventory ?? [],
          latest.equipment ?? {},
          uid,
          bagCapacity(latest.bagCapacity),
        )
        if (result.error) {
          log.push('system', result.error)
          return
        }
        persistLoadout(result.inventory, result.equipment)
        manager.open('equipment')
        if (result.swappedName) {
          log.push('system', `You swap the ${result.swappedName} for the ${result.equippedName}.`)
        } else {
          log.push('system', `You equip the ${result.equippedName}.`)
        }
      },
      onDrop: (uid) => void this.dropFromBag(uid),
    })
    this.bag = bag
    bag.setState(character.inventory ?? [], bagCapacity(character.bagCapacity))
    bag.setPurse(purseCopper(character), purseArclight(character))

    const gear = new EquipmentView({
      onUnequip: (slot: EquipSlot) => {
        const latest = getSessionAccount()?.character
        if (!latest) return
        const result = unequipToBag(
          latest.inventory ?? [],
          latest.equipment ?? {},
          slot,
          bagCapacity(latest.bagCapacity),
        )
        if (result.error) {
          log.push('system', result.error)
          return
        }
        persistLoadout(result.inventory, result.equipment)
        log.push('system', `You put the ${result.equippedName} back in the bag.`)
      },
    })
    this.equipment = gear
    gear.setState(character.equipment ?? {})

    manager.register(characterPanelDefinition(characterView))
    manager.register(logPanelDefinition(log))
    manager.register(bagPanelDefinition(bag))
    manager.register(equipmentPanelDefinition(gear))
    const questLog = new QuestLogView(character)
    this.questLog = questLog
    manager.register(questLogPanelDefinition(questLog))
    const options = new OptionsView()
    this.options = options
    manager.register(optionsPanelDefinition(options))
    manager.applyLayout(character.panels)

    for (const button of railButtons) {
      button.addEventListener('click', () => {
        const id = button.dataset.panel
        if (id) manager.toggle(id)
      })
    }

    if (character.panels) {
      manager.openSaved()
      // First time this panel exists: open it at the default rect rather than
      // hiding it forever because the save predates the log.
      if (!character.panels.log) manager.open('log')
    } else {
      for (const id of DEFAULT_OPEN) manager.open(id)
    }

    syncRail(manager)
    this.bindPanelKeys(manager)
  }

  private startSession(container: HTMLElement, accountId: string, character: Character): void {
    const canvas = container.querySelector<HTMLCanvasElement>('#world-canvas')
    const locationEl = container.querySelector<HTMLElement>('#status-location')
    const facingEl = container.querySelector<HTMLElement>('#status-facing')
    if (!canvas) return

    try {
      this.session = new GameSession({
        canvas,
        accountId,
        character,
        onStatusChange: (status) => {
          if (locationEl) locationEl.textContent = status.location
          if (facingEl) facingEl.textContent = status.facing
        },
        onLog: (kind, text) => this.log?.push(kind, text),
        onFightRecap: (recap) => this.log?.setFightRecap(recap),
        onInventoryChange: (inventory) => {
          const latest = getSessionAccount()?.character
          this.bag?.setState(inventory, bagCapacity(latest?.bagCapacity))
          if (latest) this.bag?.setPurse(purseCopper(latest), purseArclight(latest))
        },
        onCharacterChange: (updated) => {
          this.characterView?.setCharacter(updated)
          this.questLog?.setCharacter(updated)
          this.bag?.setState(updated.inventory ?? [], bagCapacity(updated.bagCapacity))
          this.bag?.setPurse(purseCopper(updated), purseArclight(updated))
          this.equipment?.setState(updated.equipment ?? {})
          const classEl = container.querySelector('.sidebar-class')
          const gameClass = CLASSES[updated.classId]
          if (classEl) classEl.textContent = `${gameClass.name} · Lv ${updated.level}`
        },
      })
    } catch (error) {
      const stage = container.querySelector<HTMLElement>('.viewport-stage')
      if (stage) {
        stage.innerHTML = `<p class="viewport-error">${escapeHtml(
          error instanceof Error ? error.message : 'The world failed to load.',
        )}</p>`
      }
    }
  }

  private async dropFromBag(uid: string): Promise<void> {
    const account = getSessionAccount()
    const character = account?.character
    if (!account || !character) return

    if (document.querySelector('.combat-overlay')) {
      this.log?.push('system', 'You cannot drop items during a fight.')
      return
    }

    const entry = (character.inventory ?? []).find((pile) => pile.uid === uid)
    if (!entry) return

    const item = getItem(entry.itemId)
    const label = describeDrop(entry.itemId, entry.qty)
    const special = Boolean(item?.key || item?.quest)
    const specialKind =
      item?.key && item?.quest ? 'quest key' : item?.key ? 'key' : 'quest'

    const choice = await openDialogue({
      title: 'Drop',
      text: `Drop ${label}?`,
      warning: special
        ? `This is a ${specialKind} item. Dropping it deletes it forever. You cannot pick it back up.`
        : 'This item will be gone for good. You cannot pick it back up.',
      choices: ['Keep it', 'Drop it'],
      dangerIndex: 1,
      host: document.querySelector<HTMLElement>('.game-main') ?? undefined,
    })

    if (choice !== 1) return

    const latest = getSessionAccount()?.character
    if (!latest) return
    const still = (latest.inventory ?? []).find((pile) => pile.uid === uid)
    if (!still) return

    const updated = updateCharacter(account.id, {
      inventory: (latest.inventory ?? []).filter((pile) => pile.uid !== uid),
    })
    if (!updated) return
    this.bag?.setState(updated.inventory ?? [], bagCapacity(updated.bagCapacity))
    this.log?.push('system', `You drop ${describeDrop(still.itemId, still.qty)}. It is gone.`)
  }

  private useFromBag(accountId: string, uid: string, item: ItemDef): InventoryEntry[] | null {
    if (document.querySelector('.combat-overlay')) {
      this.log?.push('system', 'Use items from the fight commands during a battle.')
      return null
    }

    const latest = getSessionAccount()?.character
    if (!latest) return null
    if (!(latest.inventory ?? []).some((pile) => pile.uid === uid)) return null

    const restore = itemRestore(item)
    const maxHp = Math.max(1, latest.stats.hp)
    const maxSp = Math.max(0, latest.stats.sp)
    const beforeHp = currentHp(latest)
    const beforeSp = currentSp(latest)
    const hp = restore ? Math.min(maxHp, beforeHp + restore.hp) : beforeHp
    const sp = restore ? Math.min(maxSp, beforeSp + restore.sp) : beforeSp
    const inventory = removeQty(latest.inventory ?? [], uid, 1)
    const updated = updateCharacter(accountId, restore ? { inventory, hp, sp } : { inventory })
    if (!updated) return null

    this.characterView?.setCharacter(updated)
    this.questLog?.setCharacter(updated)
    this.bag?.setPurse(purseCopper(updated), purseArclight(updated))

    const gained = restoreLine(hp - beforeHp, sp - beforeSp)
    this.log?.push('system', [describeUse(item), gained].filter(Boolean).join(' '))
    return updated.inventory ?? []
  }

  private bindPanelKeys(manager: PanelManager): void {
    if (this.handlePanelKeys) window.removeEventListener('keydown', this.handlePanelKeys)
    this.handlePanelKeys = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (isTypingTarget(event.target)) return
      if (document.querySelector('[data-keybind-capture]')) return
      if (document.querySelector('.dialogue-overlay, .combat-overlay, .shop-overlay, .modal-overlay')) return
      const action = actionForCode(loadBindings(), event.code, [...PANEL_ACTIONS])
      if (!action) return
      event.preventDefault()
      manager.toggle(action)
    }
    window.addEventListener('keydown', this.handlePanelKeys)
  }

  private bindRailFold(container: HTMLElement): void {
    const shell = container.querySelector('.game-shell')
    const button = container.querySelector<HTMLButtonElement>('#sidebar-fold-btn')
    if (!shell || !button) return

    const apply = (folded: boolean) => {
      shell.classList.toggle('is-rail-folded', folded)
      button.setAttribute('aria-expanded', folded ? 'false' : 'true')
      button.title = folded ? 'Expand sidebar' : 'Fold sidebar'
      button.setAttribute('aria-label', button.title)
      localStorage.setItem(RAIL_FOLD_KEY, folded ? '1' : '0')
    }

    apply(localStorage.getItem(RAIL_FOLD_KEY) === '1')
    button.addEventListener('click', () => apply(!shell.classList.contains('is-rail-folded')))
  }
}
