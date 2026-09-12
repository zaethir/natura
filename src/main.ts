import './styles/global.css'
import './styles/auth.css'
import './styles/game.css'
import './styles/panel.css'
import './styles/combat.css'
import './styles/dialogue.css'
import './styles/shop.css'
import './styles/editor.css'
import './styles/prologue.css'

import { EncounterEditorScreen } from './editor/EncounterEditorScreen'
import { ItemEditorScreen } from './editor/ItemEditorScreen'
import { MapEditorScreen } from './editor/MapEditorScreen'
import { MonsterEditorScreen } from './editor/MonsterEditorScreen'
import { NpcEditorScreen } from './editor/NpcEditorScreen'
import { QuestEditorScreen } from './editor/QuestEditorScreen'
import { ShopEditorScreen } from './editor/ShopEditorScreen'
import { navigate, onRoute, startRouter } from './router'
import { AdminGateScreen } from './screens/AdminGateScreen'
import { CharacterCreationScreen } from './screens/CharacterCreationScreen'
import { GameShellScreen } from './screens/GameShellScreen'
import { PrologueScreen } from './screens/PrologueScreen'
import { AttributionsScreen } from './screens/AttributionsScreen'
import { LandingScreen } from './screens/LandingScreen'
import { LoginScreen } from './screens/LoginScreen'
import { RegisterScreen } from './screens/RegisterScreen'
import type { Screen } from './screens/screenUtils'
import { prologueIsPending } from './data/lore/prologue'
import { ensureAdminAccount, getSessionAccount } from './storage/auth'

const app = document.querySelector<HTMLDivElement>('#app')!

let currentScreen: Screen | null = null

function show(screen: Screen): void {
  currentScreen?.unmount()
  currentScreen = screen
  void screen.mount(app)
}

onRoute('landing', () => show(new LandingScreen()))

onRoute('login', () => show(new LoginScreen()))

onRoute('register', () => show(new RegisterScreen()))

onRoute('character-create', () => show(new CharacterCreationScreen()))

onRoute('attributions', () => show(new AttributionsScreen()))

onRoute('prologue', () => {
  const account = getSessionAccount()
  if (!account?.character) {
    navigate('login')
    return
  }
  show(new PrologueScreen())
})

onRoute('game', () => {
  const account = getSessionAccount()
  if (!account?.character) {
    navigate('login')
    return
  }
  if (prologueIsPending(account.character.flags)) {
    navigate('prologue')
    return
  }
  show(new GameShellScreen())
})

onRoute('admin', () => show(new AdminGateScreen()))

onRoute('admin-map-editor', () => show(new MapEditorScreen()))

onRoute('admin-item-editor', () => show(new ItemEditorScreen()))

onRoute('admin-monster-editor', () => show(new MonsterEditorScreen()))

onRoute('admin-shop-editor', () => show(new ShopEditorScreen()))

onRoute('admin-npc-editor', () => show(new NpcEditorScreen()))

onRoute('admin-quest-editor', () => show(new QuestEditorScreen()))

onRoute('admin-encounter-editor', () => show(new EncounterEditorScreen()))

await ensureAdminAccount()

startRouter()

if (!window.location.hash) {
  const account = getSessionAccount()
  navigate(account?.character ? 'game' : 'landing')
}
